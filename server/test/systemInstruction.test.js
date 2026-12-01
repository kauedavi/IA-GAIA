import assert from "node:assert/strict";
import { test } from "node:test";
import { buildSystemInstruction, systemInstruction } from "../src/agent/systemInstruction.js";

test("informs the current weekday, date and time in São Paulo", () => {
  const instruction = buildSystemInstruction(new Date("2026-11-30T17:35:00Z"));

  assert.ok(instruction.includes("segunda-feira, 30/11/2026, 14:35"));
});

test("uses São Paulo time even when UTC is already on the next day", () => {
  const instruction = buildSystemInstruction(new Date("2026-12-01T02:59:00Z"));

  assert.ok(instruction.includes("segunda-feira, 30/11/2026, 23:59"));
});

test("shows midnight as 00:00 instead of 24:00", () => {
  const instruction = buildSystemInstruction(new Date("2026-12-01T03:00:00Z"));

  assert.ok(instruction.includes("terça-feira, 01/12/2026, 00:00"));
});

test("keeps the base rules before the clock line", () => {
  const instruction = buildSystemInstruction(new Date("2026-11-30T17:35:00Z"));

  assert.ok(instruction.startsWith(systemInstruction));
});

test("uses the current time when no date is given", () => {
  const instruction = buildSystemInstruction();

  assert.match(instruction, /Data e hora atuais em São Paulo: \S+, \d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}\./);
});