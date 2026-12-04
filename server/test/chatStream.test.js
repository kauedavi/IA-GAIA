import assert from "node:assert/strict";
import { after, before, test, beforeEach } from "node:test";

process.env.GEMINI_API_KEY = "test-gemini-api-key";
process.env.GEMINI_MODEL = "test-primary-model";
process.env.GEMINI_FALLBACK_MODEL = "test-fallback-model";

const [{ app }, { gemini }, { toolHandlers }, { resetGeminiModelHealth }] = await Promise.all([
  import("../app.js"),
  import("../src/config/gemini.js"),
  import("../src/agent/tools/index.js"),
  import("../src/services/chatService.js"),
]);

let server;
let apiUrl;

// O cooldown dos modelos (circuit breaker) é global ao processo.
beforeEach(() => resetGeminiModelHealth());

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  apiUrl = `http://127.0.0.1:${server.address().port}/api/chat/stream`;
});

after(async () => {
  if (server) {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
  }
});

test("sends text chunks before the Gemini stream completes", async () => {
  const originalStream = gemini.models.generateContentStream;
  const originalLog = console.log;
  const logLines = [];
  console.log = (line) => logLines.push(line);
  let releaseStream;
  const continueStream = new Promise((resolve) => {
    releaseStream = resolve;
  });
  gemini.models.generateContentStream = async function* () {
    yield { text: "Bom " };
    await continueStream;
    yield { text: "dia." };
  };

  try {
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "Saudação" }),
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /text\/event-stream/);
    const reader = response.body.getReader();
    let firstChunk = "";
    while (!/event: chunk\ndata: {"text":"Bom "}/.test(firstChunk)) {
      const { done, value } = await reader.read();
      assert.equal(done, false);
      firstChunk += new TextDecoder().decode(value);
    }
    releaseStream();

    let remaining = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      remaining += new TextDecoder().decode(value);
    }
    assert.match(remaining, /event: chunk\ndata: {"text":"dia."}/);
    assert.match(remaining, /event: done/);
  } finally {
    releaseStream();
    gemini.models.generateContentStream = originalStream;
    console.log = originalLog;
  }

  const metrics = logLines.map((line) => JSON.parse(line)).find((line) => line.event === "api_latency");
  assert.equal(metrics.route, "/api/chat/stream");
  assert.ok(metrics.response_bytes > 0);
  assert.equal(metrics.http_status, 200);
  assert.equal(metrics.logical_result, "success");
});

test("validates and limits history to the seven latest messages plus the current one", async () => {
  const originalStream = gemini.models.generateContentStream;
  const history = Array.from({ length: 11 }, (_, index) => ({
    role: index % 2 === 0 ? "user" : "model",
    parts: [{ text: `mensagem ${index}` }],
  }));
  let receivedContents;
  gemini.models.generateContentStream = async function* ({ contents }) {
    receivedContents = contents;
    yield { text: "Resposta" };
  };

  try {
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "pergunta atual", history }),
    });
    assert.equal(response.status, 200);
    await response.text();
    assert.deepEqual(
      receivedContents.map(({ role, parts }) => [role, parts[0].text]),
      [
        ["user", "mensagem 4"],
        ["model", "mensagem 5"],
        ["user", "mensagem 6"],
        ["model", "mensagem 7"],
        ["user", "mensagem 8"],
        ["model", "mensagem 9"],
        ["user", "mensagem 10"],
        ["user", "pergunta atual"],
      ]
    );
    assert.equal(receivedContents.length, 8);
  } finally {
    gemini.models.generateContentStream = originalStream;
  }
});

test("rejects malformed history before calling Gemini", async () => {
  const originalStream = gemini.models.generateContentStream;
  let called = false;
  gemini.models.generateContentStream = async function* () {
    called = true;
    yield { text: "Não deveria ser chamado" };
  };

  try {
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        message: "pergunta",
        history: [{ role: "assistant", parts: [{ text: "inválida" }] }],
      }),
    });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).success, false);
    assert.equal(called, false);
  } finally {
    gemini.models.generateContentStream = originalStream;
  }
});

test("resets provisional text before processing a tool call", async () => {
  const originalStream = gemini.models.generateContentStream;
  const originalRouteHandler = toolHandlers.consultar_rota;
  let calls = 0;
  toolHandlers.consultar_rota = async () => ({
    action: { type: "NAVIGATE_TO_ROOM", roomId: "sala-304" },
    result: "ok",
  });
  gemini.models.generateContentStream = async function* ({ contents }) {
    calls += 1;
    if (calls === 1) {
      yield { text: "rascunho" };
      yield {
        functionCalls: [{ name: "consultar_rota", args: { destino: "sala 304" } }],
        candidates: [{
          content: {
            parts: [{
              functionCall: { name: "consultar_rota", args: { destino: "sala 304" } },
            }],
          },
        }],
      };
      return;
    }
    assert.equal(contents.at(-1)?.parts?.[0]?.functionResponse?.response?.result, "ok");
    yield { text: "A sala fica no bloco A." };
  };

  try {
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "Onde fica a sala 304?" }),
    });
    const events = parseEvents(await response.text());
    assert.deepEqual(events.map(({ event }) => event), [
      "status",
      "status",
      "chunk",
      "reset",
      "status",
      "status",
      "status",
      "chunk",
      "done",
    ]);
    assert.deepEqual(
      events.filter(({ event }) => event === "status").map(({ data }) => data.text),
      [
        "G.A.I.A recebeu sua solicitação…",
        "G.A.I.A está pensando…",
        "Consultando os dados da sala…",
        "G.A.I.A está processando os dados consultados…",
        "G.A.I.A está pensando…",
      ]
    );
    assert.equal(events[7].data.text, "A sala fica no bloco A.");
    assert.deepEqual(events[8].data.data.action, {
      type: "NAVIGATE_TO_ROOM",
      roomId: "sala-304",
    });
    assert.equal(calls, 2);
  } finally {
    gemini.models.generateContentStream = originalStream;
    toolHandlers.consultar_rota = originalRouteHandler;
  }
});

test("propagates a disconnected client cancellation to the Gemini stream", async () => {
  const originalStream = gemini.models.generateContentStream;
  const originalLog = console.log;
  const logLines = [];
  console.log = (line) => logLines.push(line);
  let signal;
  let resolveAbort;
  const observedAbort = new Promise((resolve) => {
    resolveAbort = resolve;
  });
  gemini.models.generateContentStream = async function* ({ config }) {
    signal = config.abortSignal;
    try {
      yield { text: "Parcial" };
      await new Promise((resolve) => signal.addEventListener("abort", resolve, { once: true }));
    } finally {
      resolveAbort(signal.aborted);
    }
  };

  try {
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "Resposta longa" }),
    });
    const reader = response.body.getReader();
    await reader.read();
    await reader.cancel();
    assert.equal(await observedAbort, true);
    await new Promise((resolve) => setImmediate(resolve));
  } finally {
    gemini.models.generateContentStream = originalStream;
    console.log = originalLog;
  }

  const metrics = logLines.map((line) => JSON.parse(line)).find((line) => line.event === "api_latency");
  assert.equal(metrics.http_status, 200);
  assert.equal(metrics.logical_result, "cancelled");
  assert.equal(metrics.error_category, "client_cancelled");
  assert.equal(metrics.gemini_failures, 0);
});

test("sends a structured SSE error when Gemini rejects a streamed request", async () => {
  const originalStream = gemini.models.generateContentStream;
  const originalError = console.error;
  const originalLog = console.log;
  const logLines = [];
  gemini.models.generateContentStream = async () => {
    throw Object.assign(new Error("invalid provider request"), { status: 400 });
  };
  console.error = () => {};
  console.log = (line) => logLines.push(line);

  try {
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "Pergunta inválida" }),
    });
    const events = parseEvents(await response.text());
    assert.equal(response.status, 200);
    const errorEvent = events.find(({ event }) => event === "error");
    assert.equal(errorEvent.data.status, 400);
    assert.equal(errorEvent.data.error, "invalid provider request");
  } finally {
    gemini.models.generateContentStream = originalStream;
    console.error = originalError;
    console.log = originalLog;
  }

  const metrics = logLines.map((line) => JSON.parse(line)).find((line) => line.event === "api_latency");
  assert.equal(metrics.http_status, 200);
  assert.equal(metrics.logical_result, "failure");
  assert.equal(metrics.error_category, "gemini_failure");
  assert.equal(metrics.gemini_failures, 1);
  assert.equal(metrics.gemini_calls[0].outcome, "failure");
  assert.ok(!JSON.stringify(metrics).includes("invalid provider request"));
});

function parseEvents(streamText) {
  return streamText.trim().split(/\r?\n\r?\n/).map((frame) => {
    const lines = frame.split(/\r?\n/);
    return {
      event: lines.find((line) => line.startsWith("event: "))?.slice(7),
      data: JSON.parse(lines.find((line) => line.startsWith("data: "))?.slice(6) || "null"),
    };
  });
}
