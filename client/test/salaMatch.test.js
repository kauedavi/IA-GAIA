import assert from "node:assert/strict";
import { test } from "node:test";
import { mesmoLab, numeroDeLab } from "../src/core/salaMatch.js";

test("lê o número do laboratório com e sem zero à esquerda", () => {
  assert.equal(numeroDeLab("LAB 06"), "6");
  assert.equal(numeroDeLab("lab 6"), "6");
  assert.equal(numeroDeLab("laboratório 6"), "6");
  assert.equal(numeroDeLab("lab06"), "6");
  assert.equal(numeroDeLab("l6"), "6");
});

test("não corta números de dois dígitos", () => {
  assert.equal(numeroDeLab("LAB 10"), "10");
  assert.equal(numeroDeLab("Laboratório 16"), "16");
  assert.equal(numeroDeLab("lab 15"), "15");
});

test("ignora texto que não nomeia um laboratório", () => {
  assert.equal(numeroDeLab("Biblioteca"), null);
  assert.equal(numeroDeLab("Sala de aula 6"), null);
  assert.equal(numeroDeLab(""), null);
  assert.equal(numeroDeLab(undefined), null);
});

test('"lab 6" encontra "LAB 06" — o caso que o chat errava', () => {
  assert.equal(mesmoLab("LAB 06", "me leve para o laboratório 6"), true);
  assert.equal(mesmoLab("LAB 06", "me leve para o lab 6"), true);
});

test('"lab 1" não casa com "LAB 10"', () => {
  assert.equal(mesmoLab("LAB 10", "onde fica o lab 1"), false);
  assert.equal(mesmoLab("LAB 01", "onde fica o lab 1"), true);
});

test("continua achando o laboratório que já funcionava", () => {
  assert.equal(mesmoLab("Laboratório 9(de Redes)", "laboratório 9"), true);
});

test("uma pergunta sem número de lab não casa com nada", () => {
  assert.equal(mesmoLab("LAB 06", "onde fica a biblioteca"), false);
});
