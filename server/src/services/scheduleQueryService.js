import { getHorarios as getSpreadsheetSchedules } from "./spreadsheetService.js";
import { findSupabaseSchedules } from "./supabaseScheduleService.js";

export async function querySchedules(filters = {}, metrics) {
  const hasSupabaseUrl = Boolean(process.env.SUPABASE_URL);
  const hasSupabaseKey = Boolean(process.env.SUPABASE_ANON_KEY);

  if (hasSupabaseUrl !== hasSupabaseKey) {
    throw Object.assign(
      new Error("Configure SUPABASE_URL e SUPABASE_ANON_KEY juntos para consultar os horários."),
      { status: 503, code: "supabase_schedule_not_configured" }
    );
  }

  if (hasSupabaseUrl) return findSupabaseSchedules(filters);

  return getSpreadsheetSchedules(filters, metrics).map(
    ({ turma, dia, inicio, fim, disciplina, professor, sala }) => ({
      turma,
      dia,
      inicio,
      fim,
      disciplina,
      professor,
      sala,
    })
  );
}
