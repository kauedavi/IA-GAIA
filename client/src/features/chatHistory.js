const STORAGE_KEY = "gaia_visitante_historico_chat";
const MAX_MESSAGES = 8;

export function loadVisitorChatHistory(storage) {
  const target = getStorage(storage);
  if (!target) return [];

  let serialized;
  try {
    serialized = target.getItem(STORAGE_KEY);
  } catch {
    return [];
  }
  if (!serialized) return [];

  try {
    const history = normalizeHistory(JSON.parse(serialized));
    if (!history.length) target.removeItem(STORAGE_KEY);
    return history;
  } catch {
    try {
      target.removeItem(STORAGE_KEY);
    } catch {
      return [];
    }
    return [];
  }
}

export function saveVisitorChatHistory(history, storage) {
  const target = getStorage(storage);
  if (!target) return false;

  const recentHistory = normalizeHistory(history);
  try {
    if (recentHistory.length) {
      target.setItem(STORAGE_KEY, JSON.stringify(recentHistory));
    } else {
      target.removeItem(STORAGE_KEY);
    }
    return true;
  } catch {
    return false;
  }
}

export function clearVisitorChatHistory(storage) {
  const target = getStorage(storage);
  if (!target) return false;

  try {
    target.removeItem(STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

function getStorage(storage) {
  if (storage) return storage;
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

function normalizeHistory(history) {
  if (!Array.isArray(history)) return [];

  const normalized = history
    .slice(-MAX_MESSAGES)
    .map((item) => {
      if (
        !item ||
        typeof item !== "object" ||
        (item.role !== "user" && item.role !== "model") ||
        !Array.isArray(item.parts) ||
        item.parts.length !== 1 ||
        typeof item.parts[0]?.text !== "string"
      ) {
        return null;
      }

      const text = item.parts[0].text.trim();
      if (!text || text.length > 2000) return null;
      return { role: item.role, parts: [{ text }] };
    })
    .filter(Boolean);

  if (normalized[0]?.role === "model") normalized.shift();
  return normalized;
}
