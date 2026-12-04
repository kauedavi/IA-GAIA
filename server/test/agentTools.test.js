import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import XLSX from "xlsx";
import { after, before, test } from "node:test";
import { consultarRota } from "../src/agent/tools/gpsTool.js";
import { consultarHorarios } from "../src/agent/tools/horariosTool.js";
import { reloadSpreadsheet } from "../src/services/spreadsheetService.js";

const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "gaia-agent-tools-"));
const spreadsheetPath = path.join(temporaryDirectory, "schedule.xlsx");
const originalSupabaseEnv = {
  url: process.env.SUPABASE_URL,
  anonKey: process.env.SUPABASE_ANON_KEY,
  serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
};

function restoreSupabaseEnv() {
  if (originalSupabaseEnv.url === undefined) delete process.env.SUPABASE_URL;
  else process.env.SUPABASE_URL = originalSupabaseEnv.url;
  if (originalSupabaseEnv.anonKey === undefined) delete process.env.SUPABASE_ANON_KEY;
  else process.env.SUPABASE_ANON_KEY = originalSupabaseEnv.anonKey;
  if (originalSupabaseEnv.serviceRoleKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  else process.env.SUPABASE_SERVICE_ROLE_KEY = originalSupabaseEnv.serviceRoleKey;
}

function writeSchedules(schedules) {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(schedules), "Horarios");
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet([{
      id: "S-404",
      nome: "Sala 404",
      bloco: "Bloco A",
      andar: 2,
      x: 120,
      y: 240,
      tipo: "laboratorio",
      dica: "Ao lado da biblioteca.",
    }]),
    "Salas"
  );
  XLSX.writeFile(workbook, spreadsheetPath);
  reloadSpreadsheet(spreadsheetPath);
}

before(() => {
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_ANON_KEY;
  const schedules = Array.from({ length: 40 }, (_, index) => ({
    turma: `T-${index + 1}`,
    dia: "Segunda",
    inicio: "08:00",
    fim: "09:00",
    disciplina: `Disciplina ${index + 1}`,
    professor: `Professor ${index + 1}`,
    sala: `Sala ${index + 1}`,
  }));
  writeSchedules(schedules);
});

after(() => {
  reloadSpreadsheet(path.join(temporaryDirectory, "missing.xlsx"));
  restoreSupabaseEnv();
  fs.rmSync(temporaryDirectory, { recursive: true, force: true });
});

test("returns every matching schedule with answer fields only", async () => {
  const result = await consultarHorarios();

  assert.equal(result.encontrados, 40);
  assert.equal(result.horarios.length, 40);
  assert.deepEqual(Object.keys(result.horarios[0]), [
    "turma",
    "dia",
    "inicio",
    "fim",
    "disciplina",
    "professor",
    "sala",
  ]);
  assert.equal(result.horarios[39].turma, "T-40");
  assert.ok(!("fonte" in result));

  const fullRowsPayload = JSON.stringify({
    encontrados: result.encontrados,
    horarios: result.horarios.map((horario, index) => ({
      id: `x-${index + 1}`,
      ...horario,
      tipo: "aula",
    })),
    fonte: "planilha_excel",
  });
  assert.ok(Buffer.byteLength(JSON.stringify(result)) < Buffer.byteLength(fullRowsPayload));
});

test("returns an explicit empty schedule result without truncation metadata", async () => {
  assert.deepEqual(await consultarHorarios({ turma: "inexistente" }), {
    encontrados: 0,
    horarios: [],
  });
});

test("reuses repeated schedule results and invalidates them after a spreadsheet reload", async () => {
  const metrics = {};
  const firstResult = await consultarHorarios({ turma: "T-1" }, metrics);
  const cachedResult = await consultarHorarios({ turma: "t-1" }, metrics);

  assert.deepEqual(cachedResult, firstResult);
  assert.equal(metrics.schedule_cache_misses, 1);
  assert.equal(metrics.schedule_cache_hits, 1);
  assert.ok(metrics.schedule_cache_miss_duration_ms >= 0);
  assert.ok(metrics.schedule_cache_hit_duration_ms >= 0);

  writeSchedules([{
    turma: "T-1",
    dia: "Segunda",
    inicio: "10:00",
    fim: "11:00",
    disciplina: "Disciplina atualizada",
    professor: "Professor atualizado",
    sala: "Sala 1",
  }]);

  const refreshedMetrics = {};
  const refreshedResult = await consultarHorarios({ turma: "T-1" }, refreshedMetrics);
  assert.equal(refreshedResult.horarios[0].disciplina, "Disciplina atualizada");
  assert.ok(!refreshedResult.horarios.some(({ disciplina }) => disciplina === "Disciplina 1"));
  assert.equal(refreshedMetrics.schedule_cache_misses, 1);
  assert.equal(refreshedMetrics.schedule_cache_hits || 0, 0);
});

test("uses Supabase schedules when configured without sending an admin key", async () => {
  const originalFetch = globalThis.fetch;
  const originalEnv = {
    url: process.env.SUPABASE_URL,
    anonKey: process.env.SUPABASE_ANON_KEY,
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  };
  let requestUrl;
  let requestHeaders;
  process.env.SUPABASE_URL = "https://gaia-test.supabase.co";
  process.env.SUPABASE_ANON_KEY = "sb_publishable_test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-secret";
  globalThis.fetch = async (url, options) => {
    requestUrl = new URL(url);
    requestHeaders = options.headers;
    return {
      ok: true,
      status: 200,
      headers: { get: () => "0-1/2" },
      json: async () => [
        {
          dia_semana: 1,
          grupo: "T1",
          inicio: "13:25:00",
          fim: "14:10:00",
          turmas: { codigo: "1DEVM-A", nome: "Desenvolvimento de Sistemas (1DEVM-A)" },
          disciplinas: { codigo: "FEE", nome: "Fundamentos de Eletrônica" },
          professores: { nome: "Professora Exemplo" },
          ambientes: { nome: "Lab.05" },
        },
        {
          dia_semana: 1,
          grupo: "T2",
          inicio: "13:25:00",
          fim: "14:10:00",
          turmas: { codigo: "1DEVM-A", nome: "Desenvolvimento de Sistemas (1DEVM-A)" },
          disciplinas: { codigo: "FEE", nome: "Fundamentos de Eletrônica" },
          professores: { nome: "Professora Exemplo" },
          ambientes: { nome: "Lab.15" },
        },
      ],
    };
  };

  try {
    const result = await consultarHorarios({
      turma: "1devm-a",
      dia: "segunda-feira",
      sala: "Laboratório 5",
    });

    assert.deepEqual(result, {
      encontrados: 1,
      horarios: [{
        turma: "Desenvolvimento de Sistemas (1DEVM-A) T1",
        dia: "Segunda-feira",
        inicio: "13:25",
        fim: "14:10",
        disciplina: "FEE",
        professor: "Professora Exemplo",
        sala: "Lab.05",
      }],
    });
    assert.equal(requestUrl.pathname, "/rest/v1/horarios");
    assert.equal(requestUrl.searchParams.get("dia_semana"), "eq.1");
    assert.equal(requestHeaders.apikey, "sb_publishable_test");
    assert.equal(requestHeaders.Authorization, undefined);
    assert.ok(!JSON.stringify(requestHeaders).includes("service-role-secret"));

    globalThis.fetch = async () => ({ ok: false, status: 500 });
    await assert.rejects(consultarHorarios(), {
      code: "supabase_schedule_http_error",
    });
  } finally {
    globalThis.fetch = originalFetch;
    if (originalEnv.url === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = originalEnv.url;
    if (originalEnv.anonKey === undefined) delete process.env.SUPABASE_ANON_KEY;
    else process.env.SUPABASE_ANON_KEY = originalEnv.anonKey;
    if (originalEnv.serviceRoleKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = originalEnv.serviceRoleKey;
  }
});

test("keeps the navigation action while returning only route details for the model", () => {
  const result = consultarRota({ destino: "S-404" });

  assert.deepEqual(result, {
    encontrado: true,
    sala: {
      nome: "Sala 404",
      bloco: "Bloco A",
      andar: 2,
      dica: "Ao lado da biblioteca.",
    },
    action: { type: "NAVIGATE_TO_ROOM", roomId: "S-404" },
  });
  assert.ok(!("x" in result.sala));
  assert.ok(!("tipo" in result.sala));
});

test("reports when a requested room is not found", () => {
  assert.deepEqual(consultarRota({ destino: "sala inexistente" }), {
    encontrado: false,
    mensagem: "Sala não encontrada na planilha atual.",
  });
});
