import assert from "node:assert/strict";
import { after, before, test } from "node:test";

process.env.GEMINI_API_KEY = "test-gemini-api-key";

const { app } = await import("../app.js");
const { reloadSpreadsheet, getHorarios } = await import("../src/services/spreadsheetService.js");

let server;
let baseUrl;

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
});

test("upload e recarga da planilha não são expostos pela API", async () => {
  const reload = await fetch(`${baseUrl}/api/planilha/recarregar`, { method: "POST" });
  assert.equal(reload.status, 404);
  const upload = await fetch(`${baseUrl}/api/planilha/upload`, { method: "POST" });
  assert.equal(upload.status, 404);
});

test("consulta de status continua pública", async () => {
  const response = await fetch(`${baseUrl}/api/planilha/status`);
  assert.equal(response.status, 200);
});

test("a planilha padrão server/src/data/gaia.xlsx tem a grade real da tarde", () => {
  const data = reloadSpreadsheet();
  assert.equal(data.source, "gaia.xlsx");
  assert.ok(data.horarios.length > 300);
  const segunda = getHorarios({ turma: "2EA", dia: "segunda" });
  assert.ok(segunda.length > 0);
  assert.match(segunda[0].inicio, /^\d{2}:\d{2}$/);
});
