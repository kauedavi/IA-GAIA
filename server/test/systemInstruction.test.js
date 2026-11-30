import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildSystemInstruction,
  descreverAgora,
  instrucaoBase,
} from "../src/agent/systemInstruction.js";

test("descreve a data no fuso de São Paulo, não em UTC", () => {
  // 01/01/2026 às 02:00 UTC ainda é 31/12/2025, 23:00 em São Paulo (UTC-3).
  const agora = descreverAgora(new Date("2026-01-01T02:00:00Z"));
  assert.equal(agora.data, "31/12/2025");
  assert.equal(agora.hora, "23:00");
  assert.equal(agora.diaDaSemana, "quarta-feira");
});

test("acerta o dia da semana quando o fuso muda a data", () => {
  // Segunda 02:00 UTC ainda é domingo 23:00 em São Paulo.
  const agora = descreverAgora(new Date("2026-03-02T02:00:00Z"));
  assert.equal(agora.diaDaSemana, "domingo");
  assert.equal(agora.data, "01/03/2026");
});

test("a instrução carrega a data e mantém as regras originais", () => {
  const instrucao = buildSystemInstruction(new Date("2026-03-04T15:30:00Z"));
  assert.match(instrucao, /quarta-feira, 04\/03\/2026, 12:30/);
  assert.match(instrucao, /horário de Brasília/);
  assert.ok(instrucao.includes(instrucaoBase.trim()));
});

test("explica ao agente como usar hoje e amanhã", () => {
  const instrucao = buildSystemInstruction(new Date("2026-03-04T15:30:00Z"));
  assert.match(instrucao, /"hoje", "amanhã"/);
});
