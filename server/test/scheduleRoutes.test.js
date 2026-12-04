import assert from "node:assert/strict";
import { after, before, test } from "node:test";

process.env.GEMINI_API_KEY = "test-gemini-api-key";
const [{ app }] = await Promise.all([import("../app.js")]);

const originalFetch = globalThis.fetch;
const originalSupabaseEnv = {
  url: process.env.SUPABASE_URL,
  anonKey: process.env.SUPABASE_ANON_KEY,
  serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
};
let server;
let apiUrl;

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  apiUrl = `http://127.0.0.1:${server.address().port}/api/horarios`;
});

after(async () => {
  globalThis.fetch = originalFetch;
  for (const [name, value] of [
    ["SUPABASE_URL", originalSupabaseEnv.url],
    ["SUPABASE_ANON_KEY", originalSupabaseEnv.anonKey],
    ["SUPABASE_SERVICE_ROLE_KEY", originalSupabaseEnv.serviceRoleKey],
  ]) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  if (server) {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
  }
});

test("GET /api/horarios returns the shared Supabase schedule source", async () => {
  process.env.SUPABASE_URL = "https://gaia-test.supabase.co";
  process.env.SUPABASE_ANON_KEY = "sb_publishable_test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "not-for-schedule-reads";
  let upstreamUrl;
  let upstreamHeaders;
  globalThis.fetch = async (input, options) => {
    const url = new URL(input);
    if (url.hostname === "127.0.0.1") return originalFetch(input, options);
    upstreamUrl = url;
    upstreamHeaders = options.headers;
    return new Response(
      JSON.stringify([{
        dia_semana: 2,
        grupo: "T1",
        inicio: "13:25:00",
        fim: "14:10:00",
        turmas: { codigo: "2EA", nome: "Eletrônica (2EA)" },
        disciplinas: { codigo: "ARI", nome: "Análise de Redes Industriais" },
        professores: { nome: "Professor Exemplo" },
        ambientes: { nome: "Lab.05" },
      }]),
      { headers: { "content-range": "0-0/1" } }
    );
  };

  const response = await originalFetch(
    `${apiUrl}?turma=2EA&dia=terça-feira&sala=Lab.5`
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    success: true,
    data: {
      encontrados: 1,
      horarios: [{
        turma: "Eletrônica (2EA) T1",
        dia: "Terça-feira",
        inicio: "13:25",
        fim: "14:10",
        disciplina: "ARI",
        professor: "Professor Exemplo",
        sala: "Lab.05",
      }],
    },
  });
  assert.equal(upstreamUrl.searchParams.get("dia_semana"), "eq.2");
  assert.equal(upstreamHeaders.apikey, "sb_publishable_test");
  assert.equal(upstreamHeaders.Authorization, undefined);
  assert.ok(!JSON.stringify(upstreamHeaders).includes("not-for-schedule-reads"));
});

test("GET /api/horarios rejects non-text filters", async () => {
  const response = await originalFetch(`${apiUrl}?turma[]=2EA`);
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), {
    success: false,
    error: "O filtro turma deve ser texto.",
  });
});
