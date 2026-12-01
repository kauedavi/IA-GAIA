import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import XLSX from "xlsx";
import { createGridImporter } from "../src/services/gridImportService.js";
import {
  getSpreadsheetData,
  reloadSpreadsheet,
  saveSpreadsheetFromUpload,
} from "../src/services/spreadsheetService.js";

// Banco e planilha temporários: o teste nunca toca no gaia.db nem no gaia.xlsx reais
const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_PATH = path.resolve(testDirectory, "../src/database/schema.sql");
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "gaia-grid-"));
const currentPath = path.join(tempDir, "gaia.xlsx");

test.after(() => fs.rmSync(tempDir, { recursive: true, force: true }));

function createTestDatabase() {
  const database = new Database(":memory:");
  database.pragma("foreign_keys = ON");
  database.exec(fs.readFileSync(SCHEMA_PATH, "utf8"));
  return database;
}

function writeWorkbook(filePath, sheets) {
  const workbook = XLSX.utils.book_new();

  for (const [sheetName, rows] of Object.entries(sheets)) {
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), sheetName);
  }

  XLSX.writeFile(workbook, filePath);
}

// Uma turma com 2 aulas na segunda (T1 e T2), no mesmo layout da planilha real:
// linha da disciplina, linha do professor e linha do ambiente
function gridRows({ time = "13h-13h50" } = {}) {
  const subjectRow = ["Técnico em Teste (1TST-A)", "Aula1", time, "", "ARI", "DPC"];
  const teacherRow = ["", "", "", "", "Elias", "Cláudio"];
  const roomRow = ["", "", "", "", "Lab.05", "Lab.06"];
  return [subjectRow, teacherRow, roomRow];
}

function writeGridSpreadsheet(filePath, options) {
  writeWorkbook(filePath, {
    HorárioTARDE: gridRows(options),
    Listas: [["Ambientes", "Docentes"], ["Lab.05", "Elias"], ["Lab.12", "Kleber"]],
  });
}

// Planilha atual no formato do app, com uma aba "salas" que precisa ser mantida
function prepareCurrentSpreadsheet() {
  writeWorkbook(currentPath, {
    horarios: [
      ["turma", "dia", "inicio", "fim", "disciplina", "professor", "sala"],
      ["ANTIGA", 1, "08:00", "09:00", "XYZ", "Fulano", "Sala 1"],
    ],
    salas: [["id", "nome", "x", "y"], ["L5", "Lab.05", 10, 20]],
  });
  reloadSpreadsheet(currentPath);
  return fs.readFileSync(currentPath);
}

function createUpload(write) {
  const uploadPath = path.join(tempDir, `upload-${Date.now()}.xlsx`);
  write(uploadPath);
  return uploadPath;
}

function countRows(database, tableName) {
  return database.prepare(`SELECT COUNT(*) AS total FROM ${tableName}`).get().total;
}

test("imports the grid spreadsheet into the database and regenerates the app spreadsheet", () => {
  prepareCurrentSpreadsheet();
  const database = createTestDatabase();
  const uploadPath = createUpload((filePath) => writeGridSpreadsheet(filePath));

  const data = saveSpreadsheetFromUpload(uploadPath, "Horários Tarde.xlsx", {
    importGrid: createGridImporter(database),
  });

  assert.equal(countRows(database, "horarios"), 2);
  assert.equal(countRows(database, "ambientes"), 3, "Lab.05, Lab.06 e Lab.12 (só da aba Listas)");
  assert.equal(countRows(database, "professores"), 3, "Elias, Cláudio e Kleber (só da aba Listas)");

  assert.deepEqual(
    data.horarios.map(({ turma, dia, inicio, fim, disciplina, professor, sala }) =>
      [turma, dia, inicio, fim, disciplina, professor, sala]),
    [
      ["Técnico em Teste (1TST-A) T1", 1, "13:00", "13:50", "ARI", "Elias", "Lab.05"],
      ["Técnico em Teste (1TST-A) T2", 1, "13:00", "13:50", "DPC", "Cláudio", "Lab.06"],
    ]
  );
  assert.deepEqual(data.salas.map(({ id }) => id), ["L5"], "a aba salas deve ser mantida");
  assert.equal(fs.existsSync(uploadPath), false);
});

test("keeps the database and the spreadsheet when the grid spreadsheet is invalid", () => {
  const database = createTestDatabase();
  const importGrid = createGridImporter(database);

  // Primeiro uma importação válida, para ter o que preservar
  prepareCurrentSpreadsheet();
  saveSpreadsheetFromUpload(createUpload((filePath) => writeGridSpreadsheet(filePath)), "grade.xlsx", { importGrid });
  const bytesAfterFirstImport = fs.readFileSync(currentPath);

  const invalidUpload = createUpload((filePath) => writeGridSpreadsheet(filePath, { time: "13h-25h" }));

  assert.throws(
    () => saveSpreadsheetFromUpload(invalidUpload, "grade.xlsx", { importGrid }),
    (error) => error.status === 400 && /Horário inválido/.test(error.message)
  );

  assert.equal(countRows(database, "horarios"), 2, "o banco volta ao estado anterior");
  assert.deepEqual(fs.readFileSync(currentPath), bytesAfterFirstImport, "a planilha não muda");
  assert.equal(getSpreadsheetData().horarios.length, 2);
  assert.equal(fs.existsSync(invalidUpload), false);
});

test("rolls back the database when the new spreadsheet cannot be written", () => {
  const database = createTestDatabase();
  const importGrid = createGridImporter(database);
  const blockedPath = path.join(tempDir, "bloqueado");

  // Uma pasta no lugar do arquivo de destino faz a troca do arquivo falhar
  fs.mkdirSync(blockedPath, { recursive: true });
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(gridRows()), "HorárioTARDE");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["Ambientes", "Docentes"]]), "Listas");

  assert.throws(() => importGrid({ workbook, targetPath: blockedPath }));
  assert.equal(countRows(database, "horarios"), 0);
  assert.equal(countRows(database, "turmas"), 0);
});
