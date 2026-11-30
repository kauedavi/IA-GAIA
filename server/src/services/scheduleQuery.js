// Regras de busca de horários compartilhadas entre a planilha (spreadsheetService,
// usada pelo chat) e o banco SQLite (horariosService). Só funções puras: nada aqui
// abre arquivo ou banco.

export const WEEKDAY_NAMES = {
  0: "Domingo",
  1: "Segunda-feira",
  2: "Terça-feira",
  3: "Quarta-feira",
  4: "Quinta-feira",
  5: "Sexta-feira",
  6: "Sábado"
};

export function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

// "Lab.05", "lab 5" e "laboratório 5" viram a mesma chave: "lab5"
function normalizeRoomName(value) {
  return normalizeText(value)
    .replace("laboratorio", "lab")
    .replace(/(^|\D)0+(?=\d)/g, "$1");
}

// Se existir correspondência exata, usa só ela; senão, aceita "contém"
export function filterByText({ schedules, readValues, query }) {
  const normalizedQuery = normalizeText(query);

  if (!normalizedQuery) return schedules;

  const matches = (schedule, compare) =>
    readValues(schedule).some((value) => compare(normalizeText(value)));

  const exactMatches = schedules.filter((schedule) =>
    matches(schedule, (value) => value === normalizedQuery)
  );

  if (exactMatches.length > 0) return exactMatches;

  return schedules.filter((schedule) =>
    matches(schedule, (value) => value.includes(normalizedQuery))
  );
}

// Só número ("5") casa com "lab5", mas nunca com "lab15"
export function isSameRoom({ roomName, query }) {
  const roomKey = normalizeRoomName(roomName);
  const queryKey = normalizeRoomName(query);

  if (!queryKey) return true;
  if (roomKey === queryKey) return true;

  return /^\d+$/.test(queryKey) && new RegExp(`\\D${queryKey}$`).test(roomKey);
}