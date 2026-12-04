import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const source = await readFile(
  new URL("../src/data/appData.js", import.meta.url),
  "utf8",
);
const context = { window: { Nativo: null } };
vm.runInNewContext(`${source}\nglobalThis.mapData = exemplo();`, context);
const mapData = context.mapData;
const { arestas, nos } = mapData.rede;
const edgeKey = (from, to) => [from, to].sort().join("|");
const edgeKeys = new Set(arestas.map(([from, to]) => edgeKey(from, to)));

function caminhoExiste(origem, destino) {
  const visitados = new Set([origem]);
  const fila = [origem];
  while (fila.length) {
    const atual = fila.shift();
    if (atual === destino) return true;
    arestas.forEach(([a, b]) => {
      const proximo = a === atual ? b : b === atual ? a : null;
      if (proximo && !visitados.has(proximo)) {
        visitados.add(proximo);
        fila.push(proximo);
      }
    });
  }
  return false;
}

test("grafo de navegação não contém arestas para nós inexistentes", () => {
  assert.equal(edgeKeys.size, arestas.length, "arestas duplicadas no grafo");
  arestas.forEach(([from, to]) => {
    assert.ok(nos[from], `nó ausente na aresta ${from} -> ${to}`);
    assert.ok(nos[to], `nó ausente na aresta ${from} -> ${to}`);
  });
});

test("passagem contorna os sanitários e chega à lateral do refeitório", () => {
  [
    ["d0", "sanW"],
    ["sanW", "d1"],
    ["d1", "d2"],
    ["d2", "d3"],
    ["d3", "refW"],
    ["refW", "e2"],
  ].forEach(([from, to]) => assert.ok(edgeKeys.has(edgeKey(from, to))));
  [
    ["d0", "d1"],
    ["d0", "e1"],
    ["c2", "d2"],
    ["c3", "d3"],
    ["d3", "d4"],
  ].forEach(([from, to]) => assert.ok(!edgeKeys.has(edgeKey(from, to))));
});

test("a recepção mantém acesso aos laboratórios do subsolo pela escada", () => {
  ["lab16", "lab17", "lab18"].forEach((id) => {
    const destino = mapData.salas.find((sala) => sala.id === id);
    assert.ok(destino && caminhoExiste("entrada", destino.no), `${id} sem rota`);
  });
});

test("sanitários e refeitório continuam alcançáveis pela nova passagem", () => {
  ["sanmasc", "sanpne", "banfem", "refeitorio"].forEach((id) => {
    const destino = mapData.salas.find((sala) => sala.id === id);
    assert.ok(destino && caminhoExiste("entrada", destino.no), `${id} sem rota`);
  });
});

test("escada do fundo ocupa o X laranja nos três pavimentos e na maquete", () => {
  const escadas = [nos.escadaLab, nos.escadaLab_1, nos.escadaLab_s];
  escadas.forEach((escada) =>
    assert.deepEqual(Array.from(escada.slice(0, 2)), [568, 458]),
  );
  const escadaMaquete = mapData.cena.escadas.find(({ id }) => id === "escadaLab");
  assert.deepEqual(
    [
      escadaMaquete.r[0] + escadaMaquete.r[2] / 2,
      escadaMaquete.r[1] + escadaMaquete.r[3] / 2,
    ],
    [568, 458],
  );
  assert.ok(edgeKeys.has(edgeKey("escadaLab_s", "sb3")));
  assert.ok(edgeKeys.has(edgeKey("sb3", "sb2")));
});