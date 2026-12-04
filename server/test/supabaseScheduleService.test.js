import assert from "node:assert/strict";
import test from "node:test";
import { findSupabaseSchedules } from "../src/services/supabaseScheduleService.js";

test("paginates Supabase schedules and surfaces HTTP failures", async () => {
  const originalFetch = globalThis.fetch;
  const originalUrl = process.env.SUPABASE_URL;
  const originalKey = process.env.SUPABASE_ANON_KEY;
  process.env.SUPABASE_URL = "https://gaia-test.supabase.co";
  process.env.SUPABASE_ANON_KEY = "sb_publishable_test";

  try {
    const ranges = [];
    const row = (index) => ({
      dia_semana: 1,
      grupo: index % 2 ? "T2" : "T1",
      inicio: "13:25:00",
      fim: "14:10:00",
      turmas: { codigo: `T-${index}`, nome: `Turma ${index}` },
      disciplinas: null,
      professores: null,
      ambientes: null,
    });

    globalThis.fetch = async (_url, { headers }) => {
      ranges.push(headers.Range);
      const start = Number(headers.Range.split("-")[0]);
      const rows = start === 0
        ? Array.from({ length: 500 }, (_, index) => row(index))
        : [row(500)];
      const end = start + rows.length - 1;
      return {
        ok: true,
        status: 200,
        headers: { get: () => `items ${start}-${end}/501` },
        json: async () => rows,
      };
    };

    const schedules = await findSupabaseSchedules();
    assert.equal(schedules.length, 501);
    assert.deepEqual(ranges, ["0-499", "500-999"]);
    assert.deepEqual(schedules[500], {
      turma: "Turma 500 T1",
      dia: "Segunda-feira",
      inicio: "13:25",
      fim: "14:10",
      disciplina: "",
      professor: "",
      sala: "",
    });

    globalThis.fetch = async () => ({ ok: false, status: 403 });
    await assert.rejects(findSupabaseSchedules(), {
      status: 503,
      code: "supabase_schedule_http_error",
    });
  } finally {
    globalThis.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = originalUrl;
    if (originalKey === undefined) delete process.env.SUPABASE_ANON_KEY;
    else process.env.SUPABASE_ANON_KEY = originalKey;
  }
});
