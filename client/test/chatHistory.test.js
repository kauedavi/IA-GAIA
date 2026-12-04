import assert from "node:assert/strict";
import { test } from "node:test";
import {
  clearVisitorChatHistory,
  loadVisitorChatHistory,
  saveVisitorChatHistory,
} from "../src/features/chatHistory.js";

const STORAGE_KEY = "gaia_visitante_historico_chat";

test("stores and restores only the eight most recent valid messages", () => {
  const storage = createStorage();
  const history = Array.from({ length: 10 }, (_, index) => ({
    role: index % 2 === 0 ? "user" : "model",
    parts: [{ text: `mensagem ${index}` }],
  }));

  assert.equal(saveVisitorChatHistory(history, storage), true);
  assert.deepEqual(
    loadVisitorChatHistory(storage).map(({ parts }) => parts[0].text),
    [
      "mensagem 2",
      "mensagem 3",
      "mensagem 4",
      "mensagem 5",
      "mensagem 6",
      "mensagem 7",
      "mensagem 8",
      "mensagem 9",
    ]
  );
});

test("drops invalid or malformed stored history", () => {
  const storage = createStorage();
  storage.setItem(STORAGE_KEY, JSON.stringify([
    { role: "assistant", parts: [{ text: "papel não permitido" }] },
    { role: "user", parts: [{ text: "mensagem válida" }] },
  ]));
  assert.deepEqual(loadVisitorChatHistory(storage), [
    { role: "user", parts: [{ text: "mensagem válida" }] },
  ]);

  storage.setItem(STORAGE_KEY, "{");
  assert.deepEqual(loadVisitorChatHistory(storage), []);
  assert.equal(storage.getItem(STORAGE_KEY), null);
});

test("clears the visitor history without removing other app data", () => {
  const storage = createStorage();
  storage.setItem(STORAGE_KEY, "[]");
  storage.setItem("gaia_sessao", '{"perfil":"visitante"}');

  assert.equal(clearVisitorChatHistory(storage), true);
  assert.equal(storage.getItem(STORAGE_KEY), null);
  assert.equal(storage.getItem("gaia_sessao"), '{"perfil":"visitante"}');
});

function createStorage() {
  const values = new Map();
  return {
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      values.set(key, String(value));
    },
    removeItem(key) {
      values.delete(key);
    },
  };
}
