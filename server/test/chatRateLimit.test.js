import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import express from "express";

process.env.GEMINI_API_KEY = "test-gemini-api-key";
// Limite baixo só neste arquivo de teste (cada arquivo roda num processo separado)
process.env.GAIA_CHAT_LIMIT_VISITOR = "3";

const { app } = await import("../app.js");
const { createChatRateLimit } = await import("../src/middleware/chatRateLimit.js");

const servers = [];

async function listen(application) {
  const server = application.listen(0);
  servers.push(server);
  await new Promise((resolve) => server.once("listening", resolve));
  return `http://127.0.0.1:${server.address().port}`;
}

let baseUrl;

before(async () => {
  baseUrl = await listen(app);
});

after(async () => {
  await Promise.all(servers.map((server) => new Promise((resolve) => server.close(resolve))));
});

// Corpo vazio: o controller responde 400 sem chamar o Gemini, mas o limite já conta
function postChat(path, headers = {}) {
  return fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: "{}",
  });
}

test("blocks a visitor after the limit, counting /chat and /chat/stream together", async () => {
  // IP próprio deste teste (via proxy confiável), para não somar com os outros testes
  const visitor = { "X-Forwarded-For": "203.0.113.10" };

  assert.equal((await postChat("/api/chat", visitor)).status, 400);
  assert.equal((await postChat("/api/chat/stream", visitor)).status, 400);
  assert.equal((await postChat("/api/chat", visitor)).status, 400);

  const blocked = await postChat("/api/chat/stream", visitor);
  assert.equal(blocked.status, 429);
  assert.match((await blocked.json()).error, /Aguarde um minuto/);
  assert.ok(blocked.headers.get("ratelimit"), "deve informar o limite nos cabeçalhos");
});

test("each visitor IP has its own quota", async () => {
  const first = { "X-Forwarded-For": "203.0.113.20" };
  const second = { "X-Forwarded-For": "203.0.113.21" };

  for (let attempt = 0; attempt < 3; attempt += 1) await postChat("/api/chat", first);

  assert.equal((await postChat("/api/chat", first)).status, 429);
  assert.equal((await postChat("/api/chat", second)).status, 400);
});

test("does not limit routes outside the chat and sends security headers", async () => {
  const visitor = { "X-Forwarded-For": "203.0.113.30" };
  for (let attempt = 0; attempt < 4; attempt += 1) await postChat("/api/chat", visitor);

  const status = await fetch(`${baseUrl}/api/planilha/status`, { headers: visitor });
  assert.equal(status.status, 200);
  assert.equal(status.headers.get("x-content-type-options"), "nosniff");
  assert.equal(status.headers.get("cross-origin-resource-policy"), "cross-origin");
});

test("logged-in users are counted per account, not per IP", async () => {
  const limitedApp = express();
  // Simula o autenticacaoOpcional: o cabeçalho de teste vira req.usuario
  limitedApp.use((req, _res, next) => {
    const userId = req.get("x-test-user");
    if (userId) req.usuario = { id: userId };
    next();
  });
  limitedApp.post("/chat", createChatRateLimit({ userLimit: 2, visitorLimit: 5 }), (_req, res) => res.sendStatus(204));
  const url = `${await listen(limitedApp)}/chat`;
  const send = (userId) => fetch(url, { method: "POST", headers: userId ? { "x-test-user": userId } : {} });

  assert.equal((await send("ana")).status, 204);
  assert.equal((await send("ana")).status, 204);
  assert.equal((await send("ana")).status, 429, "Ana passou do limite da conta");
  assert.equal((await send("bruno")).status, 204, "Bruno, no mesmo IP, tem a própria cota");
  assert.equal((await send()).status, 204, "o visitante do mesmo IP também não é afetado");
});
