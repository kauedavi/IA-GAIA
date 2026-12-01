// Gera server/src/data/gaia.xlsx (aba "Horarios") a partir do banco gaia.db.
// O chat lê os horários dessa planilha.
// Uso (na raiz do projeto): node server/imports/exportarPlanilha.js
// As outras abas que já existirem no gaia.xlsx (ex.: salas, cursos) são mantidas.
import XLSX from "xlsx";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const currentFile = fileURLToPath(import.meta.url);
export const DEFAULT_OUTPUT_PATH = path.resolve(path.dirname(currentFile), "../src/data/gaia.xlsx");
const SCHEDULE_SHEET = "Horarios";
const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
// Mesmos nomes que o spreadsheetService reconhece como aba de horários
const SCHEDULE_SHEET_KEYS = ["horarios", "horariosdeaula", "grade", "aulas"];

function normalizeSheetName(name) {
  return String(name).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function readScheduleRows(database) {
  const rows = database.prepare(`
    SELECT t.nome AS turma, h.grupo, h.dia_semana, h.numero_aula, h.inicio, h.fim,
           COALESCE(d.nome, d.codigo, '') AS disciplina,
           COALESCE(p.nome, '') AS professor,
           COALESCE(a.nome, '') AS sala
    FROM horarios h
    JOIN turmas t ON t.id = h.turma_id
    LEFT JOIN disciplinas d ON d.id = h.disciplina_id
    LEFT JOIN professores p ON p.id = h.professor_id
    LEFT JOIN ambientes a ON a.id = h.ambiente_id
    ORDER BY t.nome, h.dia_semana, h.numero_aula, h.grupo
  `).all();

  return rows.map((row) => ({
    Turma: row.grupo && row.grupo !== "ALL" ? `${row.turma} ${row.grupo}` : row.turma,
    Dia: DIAS[row.dia_semana] || String(row.dia_semana),
    "Início": row.inicio,
    Fim: row.fim,
    Disciplina: row.disciplina,
    Professor: row.professor,
    Sala: row.sala,
  }));
}

// Abas da planilha atual que não são de horários (salas com coordenadas, cursos...)
function readSheetsToKeep(previousPath) {
  if (!previousPath || !fs.existsSync(previousPath)) return [];

  const previous = XLSX.readFile(previousPath);

  return previous.SheetNames
    .filter((name) => !SCHEDULE_SHEET_KEYS.includes(normalizeSheetName(name)))
    .map((name) => ({ name, sheet: previous.Sheets[name] }));
}

export function buildAppWorkbook(database, { previousPath } = {}) {
  const horarios = readScheduleRows(database);
  const workbook = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(horarios), SCHEDULE_SHEET);

  for (const { name, sheet } of readSheetsToKeep(previousPath)) {
    XLSX.utils.book_append_sheet(workbook, sheet, name);
  }

  return { workbook, total: horarios.length };
}

// Grava num arquivo temporário e só depois troca, para nunca deixar a planilha pela metade
export function writeWorkbookSafely(workbook, outputPath) {
  const temporaryPath = `${outputPath}.export-tmp`;

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  XLSX.writeFile(workbook, temporaryPath, { bookType: "xlsx" });

  try {
    fs.renameSync(temporaryPath, outputPath);
  } catch (error) {
    fs.rmSync(temporaryPath, { force: true });
    throw error;
  }
}

const isRunDirectly = Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]).toLowerCase() === currentFile.toLowerCase();

if (isRunDirectly) {
  try {
    const { default: db } = await import("../src/database/database.js");
    const { workbook, total } = buildAppWorkbook(db, { previousPath: DEFAULT_OUTPUT_PATH });

    writeWorkbookSafely(workbook, DEFAULT_OUTPUT_PATH);
    console.log(`Planilha gerada: ${DEFAULT_OUTPUT_PATH} (${total} aulas)`);
  } catch (error) {
    console.error("Falha ao gerar a planilha:", error.message);
    process.exitCode = 1;
  }
}
