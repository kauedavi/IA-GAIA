const WEEKDAYS = [
  "domingo",
  "segunda",
  "terca",
  "quarta",
  "quinta",
  "sexta",
  "sabado",
];

export function scheduleDayIndex(value) {
  const day = String(value ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\s*feira$/, "");
  return WEEKDAYS.indexOf(day);
}

export function schedulesEndpoint(chatUrl) {
  const endpoint = new URL(chatUrl, globalThis.location?.href || "http://localhost/");
  if (!/\/api\/chat\/?$/.test(endpoint.pathname)) {
    throw new Error("A URL da API do chat não permite localizar a API de horários.");
  }
  endpoint.pathname = endpoint.pathname.replace(/\/chat\/?$/, "/horarios");
  endpoint.search = "";
  endpoint.hash = "";
  return endpoint;
}

export async function fetchSchedules({
  chatUrl = globalThis.GAIA_API_URL,
  fetchImpl = globalThis.fetch,
} = {}) {
  if (typeof chatUrl !== "string" || !chatUrl) {
    throw new Error("A API de horários não está configurada.");
  }
  if (typeof fetchImpl !== "function") {
    throw new Error("A API de horários não está disponível neste dispositivo.");
  }

  const response = await fetchImpl(schedulesEndpoint(chatUrl), {
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error("O servidor retornou uma resposta inválida para os horários.");
  }

  if (!response.ok) {
    throw new Error(payload?.error || `A consulta de horários falhou (HTTP ${response.status}).`);
  }
  if (!payload?.success || !Array.isArray(payload.data?.horarios)) {
    throw new Error("O servidor retornou uma resposta inválida para os horários.");
  }
  return payload.data.horarios;
}
