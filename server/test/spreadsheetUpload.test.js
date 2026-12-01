import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import XLSX from "xlsx";
import {
  getSpreadsheetData,
  reloadSpreadsheet,
  saveSpreadsheetFromUpload,
} from "../src/services/spreadsheetService.js";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "gaia-upload-"));
const currentPath = path.join(tempDir, "gaia.xlsx");

test.after(() => fs.rmSync(tempDir, { recursive: true, force: true }));

function writeWorkbook(filePath, sheets) {
  const workbook = XLSX.utils.book_new();

  for (const [sheetName, rows] of Object.entries(sheets)) {
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), sheetName);
  }

  XLSX.writeFile(workbook, filePath);
}

function writeFlatSpreadsheet(filePath, turma) {
  writeWorkbook(filePath, {
    horarios: [
      ["turma", "dia", "inicio", "fim", "disciplina", "professor", "sala"],
      [turma, 1, "13:00", "14:00", "ARI", "Elias", "Lab.05"],
    ],
  });
}

// Planilha atual válida antes de cada teste (reloadSpreadsheet também aponta o serviço para ela)
function prepareCurrentSpreadsheet() {
  writeFlatSpreadsheet(currentPath, "ATUAL");
  reloadSpreadsheet(currentPath);
  return fs.readFileSync(currentPath);
}

function createUpload(name, write) {
  const uploadPath = path.join(tempDir, `upload-${Date.now()}-${name}`);
  write(uploadPath);
  return uploadPath;
}

function assertRejectedWithoutChanges({ uploadPath, originalName, originalBytes, message }) {
  assert.throws(() => saveSpreadsheetFromUpload(uploadPath, originalName), (error) => {
    assert.equal(error.status, 400);
    assert.match(error.message, message);
    return true;
  });

  assert.deepEqual(fs.readFileSync(currentPath), originalBytes, "a planilha atual não pode mudar");
  assert.deepEqual(getSpreadsheetData().horarios.map(({ turma }) => turma), ["ATUAL"]);
  assert.equal(fs.existsSync(uploadPath), false, "o arquivo temporário do upload deve ser apagado");
}

test("accepts a spreadsheet in the app format and reloads the schedules", () => {
  prepareCurrentSpreadsheet();
  const uploadPath = createUpload("nova.xlsx", (filePath) => writeFlatSpreadsheet(filePath, "NOVA"));

  const data = saveSpreadsheetFromUpload(uploadPath, "nova.xlsx");

  assert.deepEqual(data.horarios.map(({ turma }) => turma), ["NOVA"]);
  assert.equal(fs.existsSync(uploadPath), false);
  assert.equal(fs.existsSync(`${currentPath}.upload-tmp`), false);
});

test("rejects the grid spreadsheet without erasing the current schedules", () => {
  const originalBytes = prepareCurrentSpreadsheet();
  const uploadPath = createUpload("grade.xlsx", (filePath) =>
    writeWorkbook(filePath, {
      HorárioTARDE: [["Técnico (1DEVM-A)", "Aula1", "13h-13h50", "", "ARI"]],
      Listas: [["Ambientes", "Docentes"], ["Lab.05", "Elias"]],
    })
  );

  assertRejectedWithoutChanges({ uploadPath, originalName: "Horários Tarde.xlsx", originalBytes, message: /grade/ });
});

test("rejects a spreadsheet without schedules", () => {
  const originalBytes = prepareCurrentSpreadsheet();
  const uploadPath = createUpload("vazia.xlsx", (filePath) => writeWorkbook(filePath, { Plan1: [["nada"]] }));

  assertRejectedWithoutChanges({ uploadPath, originalName: "vazia.xlsx", originalBytes, message: /aba horarios/ });
});

test("rejects an unsupported extension and still removes the uploaded file", () => {
  const originalBytes = prepareCurrentSpreadsheet();
  const uploadPath = createUpload("arquivo.pdf", (filePath) => fs.writeFileSync(filePath, "%PDF-1.4"));

  assertRejectedWithoutChanges({ uploadPath, originalName: "arquivo.pdf", originalBytes, message: /Formato/ });
});
