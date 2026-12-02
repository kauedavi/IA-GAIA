import assert from "node:assert/strict";
import { test } from "node:test";

import { findSala, findExactSala } from "../src/services/spreadsheetService.js";
import { fallbackSalas } from "../src/data/fallbackSalas.js";

// A planilha gaia.xlsx não tem aba "Salas", então estas buscas caem no catálogo
// de fallback — que é exatamente o cenário de produção hoje.

test("o mesmo laboratório é achado pelo número e pelo nome", () => {
  const esperado = "L9 (Laboratório de Redes 1)";
  for (const consulta of [
    "lab 9",
    "lab 09",
    "Lab.09",
    "LAB09",
    "l9",
    "laboratório 9",
    "laboratório 09",
    "Laboratório de Redes 1",
    "lab de redes 1",
  ]) {
    assert.equal(findSala(consulta)?.id, esperado, `findSala("${consulta}")`);
    assert.equal(findExactSala(consulta)?.id, esperado, `findExactSala("${consulta}")`);
  }
});

test("zeros à esquerda não impedem o match da sala de aula", () => {
  for (const consulta of ["sala 4", "sala 04", "Sala de Aula 4", "sa4"]) {
    assert.equal(findSala(consulta)?.id, "sa4", `findSala("${consulta}")`);
    assert.equal(findExactSala(consulta)?.id, "sa4", `findExactSala("${consulta}")`);
  }
});

test("todas as salas usadas na grade de horários resolvem para um cômodo", () => {
  const naGrade = {
    "Lab.01": "L1 (Laboratório de Robótica)",
    "Lab.02": "L2 (Laboratório de Automação Industrial)",
    "Lab.03": "L3 (Laboratório de Eletrônica de Potência)",
    "Lab.04": "L4 (Laboratório de Eletricidade)",
    "Lab.05": "L5 (Laboratório de Eletrônica de Analógica)",
    "Lab.06": "L6 (Laboratório de Eletrônica Digital)",
    "Lab.07": "L7 (Laboratório de Informática 1)",
    "Lab.08": "L8 (Laboratório de Informática 2)",
    "Lab.09": "L9 (Laboratório de Redes 1)",
    "Lab.10": "L10 (Laboratório de Manufatura Integrada)",
    "Lab.11": "L11 (Laboratório de Conectividade)",
    "Lab.17": "lab17",
    "Lab.18": "lab18",
    "Sala 1": "sa1",
    "Sala 3": "sa3",
  };
  for (const [consulta, esperado] of Object.entries(naGrade)) {
    assert.equal(findSala(consulta)?.id, esperado, `findSala("${consulta}")`);
  }
});

test("um número sem cômodo correspondente não vira outro laboratório", () => {
  // Antes, "lab 15" casava com "lab 1" por substring e levava o aluno ao L1.
  for (const consulta of ["lab 15", "laboratório 15", "lab 12", "lab 20"]) {
    assert.equal(findSala(consulta), null, `findSala("${consulta}")`);
  }
});

test("cada número de laboratório aponta para um cômodo só", () => {
  const semLab = [12]; // não existe L12 na unidade
  for (let numero = 1; numero <= 14; numero += 1) {
    if (semLab.includes(numero)) continue;
    const consulta = `lab ${numero}`;
    const achado = findExactSala(consulta);
    assert.ok(achado, `findExactSala("${consulta}") não deveria ser ambíguo nem vazio`);
  }
});

test("os cômodos renomeados do subsolo respondem pelo nome novo", () => {
  const renomeados = {
    "lab 13": "lab13",
    "Lab.13": "lab13",
    "laboratório 13": "lab13",
    "Laboratório de CNC": "lab13",
    "lab 14": "lab14",
    "Lab.14": "lab14",
    "Laboratório de Hidráulica e Pneumática": "lab14",
    "Laboratório de Hidrálica e Pneumática": "lab14",
    "Laboratório de Projetos": "labprojetos",
    "Lab de Projetos": "labprojetos",
    "Laboratório de Instalações Elétricas 2": "labinstel2",
    "Lab de Instalações Elétricas 2": "labinstel2",
    "DM LIMPADORA": "dmlimpadora",
    "Centro de Conectividade": "auditorio",
  };
  for (const [consulta, esperado] of Object.entries(renomeados)) {
    assert.equal(findSala(consulta)?.id, esperado, `findSala("${consulta}")`);
    assert.equal(findExactSala(consulta)?.id, esperado, `findExactSala("${consulta}")`);
  }
});

test("os nomes antigos do subsolo saíram do catálogo", () => {
  const antigos = ["Lab. a definir", "Lab. de Metrologia (subsolo)", "Laboratório 19", "lab 19"];
  for (const consulta of antigos) {
    assert.equal(findExactSala(consulta), null, `findExactSala("${consulta}")`);
  }
});

test("as frases que um aluno realmente digita acham o cômodo certo", () => {
  const frases = {
    "lab 16": "lab16",
    "laboratorio 16": "lab16",
    biblioteca: "biblioteca",
    "sala de leitura": "biblioteca",
    "lab de robotica": "L1 (Laboratório de Robótica)",
    robotica: "L1 (Laboratório de Robótica)",
    "automacao industrial": "L2 (Laboratório de Automação Industrial)",
    "eletronica de potencia": "L3 (Laboratório de Eletrônica de Potência)",
    eletricidade: "L4 (Laboratório de Eletricidade)",
    "eletronica analogica": "L5 (Laboratório de Eletrônica de Analógica)",
    "eletronica digital": "L6 (Laboratório de Eletrônica Digital)",
    "informatica 1": "L7 (Laboratório de Informática 1)",
    "informatica 2": "L8 (Laboratório de Informática 2)",
    "lab de redes": "L9 (Laboratório de Redes 1)",
    "manufatura integrada": "L10 (Laboratório de Manufatura Integrada)",
    "eletronica industrial 1": "labei1",
    "eletronica industrial 2": "labei2",
    cnc: "lab13",
    hidraulica: "lab14",
    pneumatica: "lab14",
    "sala de aula 1": "sa1",
    "sala dos professores": "saladocente",
    "apoio pedagogico": "apoiopedag",
    "coordenacao de estagio": "coordestagio",
    "area coberta": "areacoberta",
    "banheiro masculino": "sanmasc",
  };
  for (const [consulta, esperado] of Object.entries(frases)) {
    assert.equal(findSala(consulta)?.id, esperado, `findSala("${consulta}")`);
  }
});

test("palavras legitimamente ambíguas não escolhem um cômodo sozinhas", () => {
  // Há 4 banheiros e 3 salas com "conectividade" no nome: o GAIA deve perguntar
  // qual é, em vez de chutar. findExactSala devolver null é o que faz isso.
  for (const consulta of ["banheiro", "wc", "sanitario", "conectividade"]) {
    assert.equal(findExactSala(consulta), null, `findExactSala("${consulta}")`);
  }
});

test("os ids do servidor existem no mapa do app", async () => {
  // O app só mostra "Ver rota" se o roomId existir em client/src/data/appData.js.
  const { readFile } = await import("node:fs/promises");
  const appData = await readFile(new URL("../../client/src/data/appData.js", import.meta.url), "utf8");
  const inicio = appData.indexOf("    salas: [");
  const trecho = appData.slice(inicio, appData.indexOf("\n    ],", inicio));
  const idsDoMapa = new Set([...trecho.matchAll(/^\s{8}id: "([^"]+)"/gm)].map((m) => m[1]));

  const semRota = fallbackSalas
    .map((sala) => sala.id)
    .filter((id) => !idsDoMapa.has(id));

  assert.deepEqual(semRota, [], "todo cômodo do catálogo precisa existir no mapa");

  const foraDoCatalogo = [...idsDoMapa].filter(
    (id) => !fallbackSalas.some((sala) => sala.id === id)
  );
  assert.deepEqual(foraDoCatalogo, [], "todo cômodo do mapa precisa estar no catálogo");
});
