import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";
import XLSX from "xlsx";
import { fallbackSalas } from "../data/fallbackSalas.js";

const MAX_SCHEDULE_CACHE_ENTRIES = 128;
const currentDir = path.dirname(fileURLToPath(import.meta.url));
// O README e o .env.example indicam server/src/data/gaia.xlsx; antes o código procurava em server/data/gaia.xlsx.
const defaultPath = path.resolve(currentDir, "../data/gaia.xlsx");

let spreadsheetPath = process.env.GAIA_SPREADSHEET_PATH
  ? path.resolve(process.env.GAIA_SPREADSHEET_PATH)
  : defaultPath;
let state = { horarios: [], salas: [], cursos: [], loadedAt: null, source: null };
const listeners = new Set();
let watcher = null;
const scheduleCache = new Map();

function normalizeKey(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .trim();
}

function findValue(row, aliases) {
  const keys = new Map(Object.keys(row).map((key) => [normalizeKey(key), key]));
  for (const alias of aliases) {
    const key = keys.get(normalizeKey(alias));
    if (key !== undefined && row[key] !== undefined && row[key] !== null && String(row[key]).trim() !== "") {
      return row[key];
    }
  }
  return "";
}

function asText(value) {
  return String(value ?? "").trim();
}

function asNumber(value, fallback = null) {
  const number = Number(String(value ?? "").replace(",", "."));
  return Number.isFinite(number) ? number : fallback;
}

function normalizeDay(value) {
  const text = normalizeKey(value);
  const map = {
    domingo: 0, dom: 0,
    segunda: 1, seg: 1, "2feira": 1,
    terca: 2, ter: 2, "3feira": 2,
    quarta: 3, qua: 3, "4feira": 3,
    quinta: 4, qui: 4, "5feira": 4,
    sexta: 5, sex: 5, "6feira": 5,
    sabado: 6, sab: 6,
  };
  if (map[text] !== undefined) return map[text];
  const number = Number.parseInt(text, 10);
  return Number.isInteger(number) && number >= 0 && number <= 6 ? number : text;
}

function normalizeTime(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${String(value.getHours()).padStart(2, "0")}:${String(value.getMinutes()).padStart(2, "0")}`;
  }
  if (typeof value === "number") {
    const totalMinutes = Math.round(value * 24 * 60);
    return `${String(Math.floor(totalMinutes / 60)).padStart(2, "0")}:${String(totalMinutes % 60).padStart(2, "0")}`;
  }
  return asText(value).replace(".", ":").slice(0, 5);
}

function findSheet(workbook, names) {
  const wanted = names.map(normalizeKey);
  const name = workbook.SheetNames.find((sheetName) => wanted.includes(normalizeKey(sheetName)));
  return name ? workbook.Sheets[name] : null;
}

function parseHorarios(workbook) {
  const sheet = findSheet(workbook, ["horarios", "horarios de aula", "grade", "aulas"]);
  if (!sheet) return [];
  return XLSX.utils.sheet_to_json(sheet, { defval: "", raw: true }).map((row, index) => {
    const turma = asText(findValue(row, ["turma", "curso", "classe", "codigo turma"]));
    const dia = normalizeDay(findValue(row, ["dia", "dia da semana", "dia_semana"]));
    const inicio = normalizeTime(findValue(row, ["inicio", "hora inicio", "horario inicio", "inicio aula"]));
    const fim = normalizeTime(findValue(row, ["fim", "hora fim", "horario fim", "termino", "fim aula"]));
    const disciplina = asText(findValue(row, ["disciplina", "materia", "componente", "uc", "nome disciplina"]));
    const professor = asText(findValue(row, ["professor", "docente", "instrutor"]));
    const sala = asText(findValue(row, ["sala", "numero sala", "local", "ambiente"]));
    if (!turma && !disciplina && !sala) return null;
    return { id: `x-${index + 1}`, turma, dia, inicio, fim, disciplina, professor, sala, tipo: "aula" };
  }).filter(Boolean);
}

function parseSalas(workbook) {
  const sheet = findSheet(workbook, ["salas", "salas de aula", "ambientes", "locais"]);
  if (!sheet) return [];
  return XLSX.utils.sheet_to_json(sheet, { defval: "", raw: true }).map((row, index) => {
    const id = asText(findValue(row, ["id", "codigo", "sala", "numero", "codigo sala"]));
    if (!id) return null;
    const nome = asText(findValue(row, ["nome", "nome sala", "descricao", "ambiente"])) || `Sala ${id}`;
    return {
      id,
      nome,
      bloco: asText(findValue(row, ["bloco", "predio", "area"])),
      andar: asNumber(findValue(row, ["andar", "pavimento", "nivel"]), 0),
      x: asNumber(findValue(row, ["x", "posicao x", "coord x"]), null),
      y: asNumber(findValue(row, ["y", "posicao y", "coord y"]), null),
      tipo: asText(findValue(row, ["tipo"])) || "sala",
      dica: asText(findValue(row, ["dica", "referencia"])),
    };
  }).filter(Boolean);
}

function parseCursos(workbook) {
  const sheet = findSheet(workbook, ["cursos", "oferta", "turmas"]);
  if (!sheet) return [];
  return XLSX.utils.sheet_to_json(sheet, { defval: "", raw: true }).map((row) => {
    const nome = asText(findValue(row, ["curso", "nome", "nome curso", "descricao"]));
    if (!nome) return null;
    return {
      nome,
      codigo: asText(findValue(row, ["codigo", "codigo curso", "sigla"])),
      nivel: asText(findValue(row, ["nivel", "tipo curso"])),
      turma: asText(findValue(row, ["turma"])),
      turno: asText(findValue(row, ["turno"])),
      modalidade: asText(findValue(row, ["modalidade"])),
      descricao: asText(findValue(row, ["descricao", "detalhes", "ementa"])),
    };
  }).filter(Boolean);
}

export function reloadSpreadsheet(filePath = spreadsheetPath) {
  spreadsheetPath = path.resolve(filePath);
  if (!fs.existsSync(spreadsheetPath)) {
    state = { horarios: [], salas: [], cursos: [], loadedAt: new Date(), source: null };
    scheduleCache.clear();
    for (const listener of listeners) listener(getSpreadsheetData());
    return getSpreadsheetData();
  }

  // Sem cellDates: horas chegam como fração do dia e não sofrem com o fuso horário do servidor.
  const workbook = XLSX.readFile(spreadsheetPath);
  const next = {
    horarios: parseHorarios(workbook),
    salas: parseSalas(workbook),
    cursos: parseCursos(workbook),
    loadedAt: new Date(),
    source: path.basename(spreadsheetPath),
  };
  state = next;
  scheduleCache.clear();
  for (const listener of listeners) listener(getSpreadsheetData());
  return getSpreadsheetData();
}

export function getSpreadsheetData() {
  return {
    horarios: state.horarios,
    salas: state.salas,
    cursos: state.cursos,
    loadedAt: state.loadedAt,
    source: state.source,
  };
}

export function getHorarios({ turma, dia, sala } = {}, metrics) {
  const normalize = (value) => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const normalizeFilter = (value) => value ? normalize(value) : "";
  const normalizedDay = dia ? normalize(String(normalizeDay(dia))) : "";
  const cacheKey = JSON.stringify([
    normalizeFilter(turma),
    normalizedDay,
    dia ? normalize(dia) : "",
    normalizeFilter(sala),
  ]);
  const startedAt = performance.now();
  const cacheHit = scheduleCache.has(cacheKey);
  let matches;

  if (cacheHit) {
    matches = scheduleCache.get(cacheKey);
    scheduleCache.delete(cacheKey);
    scheduleCache.set(cacheKey, matches);
    if (metrics) {
      metrics.schedule_cache_hits = (metrics.schedule_cache_hits || 0) + 1;
    }
  } else {
    matches = state.horarios.filter((item) => {
      const dayMatches = !dia || normalize(String(normalizeDay(dia))) === normalize(String(item.dia)) || normalize(item.dia) === normalize(dia);
      return (!turma || normalize(item.turma).includes(normalize(turma))) &&
        dayMatches && (!sala || normalize(item.sala).includes(normalize(sala)));
    });
    if (scheduleCache.size >= MAX_SCHEDULE_CACHE_ENTRIES) {
      scheduleCache.delete(scheduleCache.keys().next().value);
    }
    scheduleCache.set(cacheKey, matches.slice());
    if (metrics) {
      metrics.schedule_cache_misses = (metrics.schedule_cache_misses || 0) + 1;
    }
  }

  const result = cacheHit ? matches.slice() : matches;
  if (metrics) {
    const duration = Math.round((performance.now() - startedAt) * 1000) / 1000;
    const durationKey = cacheHit
      ? "schedule_cache_hit_duration_ms"
      : "schedule_cache_miss_duration_ms";
    metrics[durationKey] = (metrics[durationKey] || 0) + duration;
  }
  return result;
}

export function getSalas() {
  return state.salas;
}

// Normaliza texto de sala: tira acentos, troca separadores por espaco,
// unifica "laboratorio" -> "lab" e remove zeros a esquerda ("Lab.05" -> "lab 5").
function normalizeSalaQuery(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\blaboratorios?\b/g, "lab")
    .replace(/\b0+(\d)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

// Comparacao por frase inteira: " lab 13 " nao casa com " lab 1 ".
function containsPhrase(haystack, needle) {
  if (!haystack || !needle) return false;
  return ` ${haystack} `.includes(` ${needle} `);
}

// Chave canonica de laboratorio: "LAB07", "lab 07", "Lab.7", "l7" -> "lab7".
function labKey(value) {
  const compact = normalizeSalaQuery(value).replace(/\s+/g, "");
  const match = compact.match(/^(?:l|lab)0*(\d+)$/);
  return match ? `lab${Number(match[1])}` : null;
}

// Chave canonica de sala de aula: "sala 04", "Sala de Aula 4", "sa4" -> "sala4".
function salaKey(value) {
  const compact = normalizeSalaQuery(value).replace(/\s+/g, "");
  const match = compact.match(/^(?:sala(?:deaula)?|sa)0*(\d+)$/);
  return match ? `sala${Number(match[1])}` : null;
}

// Todas as chaves canonicas de um comodo, vindas do id, nome, codigo de porta e apelidos.
// Nenhum desses campos e alterado: as chaves existem so para comparacao.
function salaKeys(sala) {
  const keys = new Set();
  const add = (value) => {
    const lab = labKey(value);
    if (lab) keys.add(lab);
    const aula = salaKey(value);
    if (aula) keys.add(aula);
  };
  add(sala.id);
  add(sala.nome);
  add(sala.codigo_porta);
  if (Array.isArray(sala.apelidos)) sala.apelidos.forEach(add);
  // Ids como "L9 (Laboratorio de Redes 1)" ou "lab17" carregam o codigo no inicio.
  const prefix = normalizeSalaQuery(sala.id).match(/^(?:l|lab)\s*0*(\d+)\b/);
  if (prefix) keys.add(`lab${Number(prefix[1])}`);
  return keys;
}

function queryKeys(query) {
  const keys = new Set();
  const lab = labKey(query);
  if (lab) keys.add(lab);
  const aula = salaKey(query);
  if (aula) keys.add(aula);
  return keys;
}

function isExactSalaMatch(sala, query) {
  if (normalizeSalaQuery(sala.id) === query || normalizeSalaQuery(sala.nome) === query) {
    return true;
  }
  if (sala.codigo_porta && normalizeSalaQuery(sala.codigo_porta) === query) {
    return true;
  }
  if (Array.isArray(sala.apelidos) && sala.apelidos.some((alias) => normalizeSalaQuery(alias) === query)) {
    return true;
  }
  const wanted = queryKeys(query);
  if (wanted.size) {
    const keys = salaKeys(sala);
    for (const key of wanted) {
      if (keys.has(key)) return true;
    }
  }
  return false;
}

export function findExactSala(destino) {
  const query = normalizeSalaQuery(destino);
  if (!query) return null;

  const matches = (salas) => salas.filter((sala) => isExactSalaMatch(sala, query));
  const spreadsheetMatches = matches(state.salas);
  if (spreadsheetMatches.length) {
    return spreadsheetMatches.length === 1 ? spreadsheetMatches[0] : null;
  }

  const fallbackMatches = matches(fallbackSalas);
  return fallbackMatches.length === 1 ? fallbackMatches[0] : null;
}

export function findSala(destino) {
  const query = normalizeSalaQuery(destino);
  if (!query) return null;
  const spreadsheetMatch = state.salas.find((item) =>
    normalizeSalaQuery(item.id) === query ||
    containsPhrase(normalizeSalaQuery(item.nome), query)
  );
  if (spreadsheetMatch) return spreadsheetMatch;

  const exactFallback = fallbackSalas.find((item) => isExactSalaMatch(item, query));
  if (exactFallback) return exactFallback;

  return fallbackSalas.find((item) =>
    containsPhrase(normalizeSalaQuery(item.nome), query) ||
    (Array.isArray(item.apelidos) && item.apelidos.some((alias) => {
      const normalizedAlias = normalizeSalaQuery(alias);
      return normalizedAlias.length >= 4 && containsPhrase(query, normalizedAlias);
    }))
  ) || null;
}

export function subscribeSpreadsheet(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function startSpreadsheetWatcher(filePath = spreadsheetPath) {
  spreadsheetPath = path.resolve(filePath);
  fs.mkdirSync(path.dirname(spreadsheetPath), { recursive: true });
  reloadSpreadsheet(spreadsheetPath);

  if (watcher) watcher.close();
  watcher = fs.watch(path.dirname(spreadsheetPath), (_event, filename) => {
    if (!filename || path.basename(filename) !== path.basename(spreadsheetPath)) return;
    setTimeout(() => {
      try { reloadSpreadsheet(spreadsheetPath); } catch (error) { console.error("Erro ao atualizar planilha:", error.message); }
    }, 150);
  });
  return spreadsheetPath;
}
