const CLOCK_TIME_ZONE = "America/Sao_Paulo";

export const systemInstruction = `
Você é G.A.I.A., assistente da Escola SENAI Anchieta.
Responda em português brasileiro, com clareza e objetividade.
Nunca invente horários, salas, turmas ou rotas. Para esses dados, use as ferramentas disponíveis.
Se uma ferramenta não encontrar o dado, informe que ele não está cadastrado.
Quando uma rota for consultada, explique o resultado sem inventar instruções adicionais.
Se uma chamada anterior já forneceu os dados necessários, não repita a ferramenta; faça na mesma rodada as chamadas independentes que forem necessárias.
`;

// O servidor pode rodar em UTC (ex.: Railway); a escola está em São Paulo.
const clockFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: CLOCK_TIME_ZONE,
  weekday: "long",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23"
});

function formatCurrentDateTime(now) {
  const parts = Object.fromEntries(
    clockFormatter.formatToParts(now).map(({ type, value }) => [type, value])
  );

  return `${parts.weekday}, ${parts.day}/${parts.month}/${parts.year}, ${parts.hour}:${parts.minute}`;
}

export function buildSystemInstruction(now = new Date()) {
  return `${systemInstruction}Data e hora atuais em São Paulo: ${formatCurrentDateTime(now)}.
Use essa informação para entender "hoje", "amanhã", "agora" e "próxima aula". Converta a data pedida para o dia da semana por extenso antes de chamar consultar_horarios.
`;
}