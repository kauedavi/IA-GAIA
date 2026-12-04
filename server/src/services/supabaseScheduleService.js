const PAGE_SIZE = 500;
const REQUEST_TIMEOUT_MS = 5_000;
const SELECT_SCHEDULES = [
  "dia_semana",
  "grupo",
  "inicio",
  "fim",
  "turmas(codigo,nome)",
  "disciplinas(codigo,nome)",
  "professores(nome)",
  "ambientes(nome)",
].join(",");

const WEEKDAY_NAMES = [
  "Domingo",
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
];

const WEEKDAY_ALIASES = {
  domingo: 0,
  dom: 0,
  segunda: 1,
  segundafeira: 1,
  seg: 1,
  "2feira": 1,
  terca: 2,
  tercafeira: 2,
  ter: 2,
  "3feira": 2,
  quarta: 3,
  quartafeira: 3,
  qua: 3,
  "4feira": 3,
  quinta: 4,
  quintafeira: 4,
  qui: 4,
  "5feira": 4,
  sexta: 5,
  sextafeira: 5,
  sex: 5,
  "6feira": 5,
  sabado: 6,
  sab: 6,
};

function createServiceError(message, code, cause) {
  return Object.assign(new Error(message), {
    status: 503,
    code,
    ...(cause ? { cause } : {}),
  });
}

function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

function normalizeRoomName(value) {
  return normalizeText(value)
    .replace("laboratorio", "lab")
    .replace(/(^|\D)0+(?=\d)/g, "$1");
}

function weekdayFilter(value) {
  if (value === undefined || value === null || value === "") return null;

  const normalized = normalizeText(value);
  if (WEEKDAY_ALIASES[normalized] !== undefined) return WEEKDAY_ALIASES[normalized];

  if (/^\d+$/.test(normalized)) {
    const weekday = Number(normalized);
    if (weekday >= 0 && weekday <= 6) return weekday;
  }

  return -1;
}

function parseTime(value) {
  const match = /^(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(String(value ?? ""));
  if (!match) {
    throw createServiceError("O Supabase retornou um horário inválido.", "supabase_schedule_invalid_data");
  }

  return `${match[1].padStart(2, "0")}:${match[2]}`;
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function toSchedule(row) {
  if (!isRecord(row) || !isRecord(row.turmas) || typeof row.turmas.nome !== "string") {
    throw createServiceError("O Supabase retornou uma turma inválida.", "supabase_schedule_invalid_data");
  }

  const day = Number(row.dia_semana);
  if (!Number.isInteger(day) || WEEKDAY_NAMES[day] === undefined || typeof row.grupo !== "string") {
    throw createServiceError("O Supabase retornou uma aula inválida.", "supabase_schedule_invalid_data");
  }

  const group = row.grupo === "ALL" ? "" : ` ${row.grupo}`;
  return {
    turma: `${row.turmas.nome}${group}`,
    dia: WEEKDAY_NAMES[day],
    inicio: parseTime(row.inicio),
    fim: parseTime(row.fim),
    disciplina: row.disciplinas?.codigo || row.disciplinas?.nome || "",
    professor: row.professores?.nome || "",
    sala: row.ambientes?.nome || "",
  };
}

function matchesRoom(room, query) {
  const normalizedRoom = normalizeRoomName(room);
  const normalizedQuery = normalizeRoomName(query);

  if (!normalizedQuery) return true;
  if (normalizedRoom === normalizedQuery) return true;
  if (/^\d+$/.test(normalizedQuery)) {
    return new RegExp(`\\D${normalizedQuery}$`).test(normalizedRoom);
  }

  // Avoid matching Lab 1 against Lab 10 while retaining partial name searches.
  if (/\d$/.test(normalizedQuery)) return false;
  return normalizedRoom.includes(normalizedQuery);
}

function contentRangeTotal(response) {
  const match = /\/(\d+|\*)$/.exec(response.headers.get("content-range") || "");
  return match && match[1] !== "*" ? Number(match[1]) : null;
}

async function readPage(url, headers) {
  let response;
  try {
    response = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (cause) {
    throw createServiceError(
      "Não foi possível consultar os horários no Supabase.",
      "supabase_schedule_unreachable",
      cause
    );
  }

  if (!response.ok) {
    throw createServiceError(
      `A consulta de horários no Supabase falhou (HTTP ${response.status}).`,
      "supabase_schedule_http_error"
    );
  }

  let rows;
  try {
    rows = await response.json();
  } catch (cause) {
    throw createServiceError(
      "O Supabase retornou uma resposta inválida para os horários.",
      "supabase_schedule_invalid_response",
      cause
    );
  }

  if (!Array.isArray(rows)) {
    throw createServiceError(
      "O Supabase retornou uma resposta inválida para os horários.",
      "supabase_schedule_invalid_response"
    );
  }

  return { rows, total: contentRangeTotal(response) };
}

function supabaseHeaders(apiKey, start, end) {
  const headers = {
    apikey: apiKey,
    Prefer: "count=exact",
    Range: `${start}-${end}`,
  };

  // Legacy anon keys are JWTs; newer publishable keys are not.
  if (/^[^.]+\.[^.]+\.[^.]+$/.test(apiKey)) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  return headers;
}

export async function findSupabaseSchedules({ turma, dia, sala } = {}) {
  const baseUrl = String(process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const apiKey = String(process.env.SUPABASE_ANON_KEY || "").trim();

  if (!baseUrl || !apiKey) {
    throw createServiceError(
      "A consulta de horários no Supabase não está configurada.",
      "supabase_schedule_not_configured"
    );
  }

  const url = new URL(`${baseUrl}/rest/v1/horarios`);
  url.searchParams.set("select", SELECT_SCHEDULES);
  url.searchParams.set("order", "dia_semana.asc,inicio.asc,turma_id.asc,grupo.asc");

  const day = weekdayFilter(dia);
  if (day !== null) url.searchParams.set("dia_semana", `eq.${day}`);

  const rows = [];
  let offset = 0;
  let total = null;

  while (true) {
    const page = await readPage(
      url,
      supabaseHeaders(apiKey, offset, offset + PAGE_SIZE - 1)
    );

    if (page.total !== null) total = page.total;
    if (page.rows.length === 0) {
      if (total !== null && offset < total) {
        throw createServiceError(
          "A consulta de horários no Supabase retornou uma página incompleta.",
          "supabase_schedule_incomplete"
        );
      }
      break;
    }

    rows.push(...page.rows);
    offset += page.rows.length;

    if (total !== null) {
      if (offset >= total) break;
    } else if (page.rows.length < PAGE_SIZE) {
      break;
    }
  }

  const turmaQuery = normalizeText(turma);
  return rows
    .map(toSchedule)
    .filter((schedule) =>
      (!turmaQuery || normalizeText(schedule.turma).includes(turmaQuery)) &&
      (!sala || matchesRoom(schedule.sala, sala))
    );
}
