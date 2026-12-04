import assert from "node:assert/strict";
import { test } from "node:test";
import {
  fetchSchedules,
  scheduleDayIndex,
  schedulesEndpoint,
} from "../src/features/scheduleApi.js";

test("normalizes the Portuguese weekday names returned by the schedule API", () => {
  assert.equal(scheduleDayIndex("Terça-feira"), 2);
  assert.equal(scheduleDayIndex("sabado"), 6);
  assert.equal(scheduleDayIndex("dia inválido"), -1);
});

test("requests schedules from the same API host as chat without client credentials", async () => {
  const requested = [];
  const rows = [{ turma: "Turma (1A) T1", dia: "Segunda-feira" }];
  const result = await fetchSchedules({
    chatUrl: "https://gaia.example/base/api/chat?old=1",
    fetchImpl: async (url, options) => {
      requested.push({ url: String(url), options });
      return new Response(JSON.stringify({
        success: true,
        data: { encontrados: rows.length, horarios: rows },
      }));
    },
  });

  assert.deepEqual(result, rows);
  assert.equal(requested[0].url, "https://gaia.example/base/api/horarios");
  assert.equal(requested[0].options.cache, "no-store");
  assert.equal(requested[0].options.headers.Accept, "application/json");
  assert.equal(requested[0].options.headers.Authorization, undefined);
});

test("reports invalid API URLs, HTTP failures, and malformed responses", async () => {
  assert.throws(() => schedulesEndpoint("https://gaia.example/not-chat"), /não permite localizar/);
  await assert.rejects(fetchSchedules({
    chatUrl: "https://gaia.example/api/chat",
    fetchImpl: async () => new Response(JSON.stringify({ error: "API indisponível" }), { status: 503 }),
  }), /API indisponível/);
  await assert.rejects(fetchSchedules({
    chatUrl: "https://gaia.example/api/chat",
    fetchImpl: async () => new Response(JSON.stringify({ success: true, data: {} })),
  }), /resposta inválida/);
});
