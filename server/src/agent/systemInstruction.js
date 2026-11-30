// O Railway roda em UTC, então a data precisa ser formatada explicitamente no
// fuso da escola. Sem isso o agente não tem como responder "hoje", "amanhã" ou
// "agora": a instrução era uma constante fixa, sem nenhuma noção de tempo.
const FUSO_DA_ESCOLA = "America/Sao_Paulo";

const DIAS_DA_SEMANA = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
];

export const instrucaoBase = `
Você é G.A.I.A., assistente da Escola SENAI Anchieta.
Responda em português brasileiro, com clareza e objetividade.
Nunca invente horários, salas, turmas ou rotas. Para esses dados, use as ferramentas disponíveis.
Se uma ferramenta não encontrar o dado, informe que ele não está cadastrado.
Quando uma rota for consultada, explique o resultado sem inventar instruções adicionais.
Se uma chamada anterior já forneceu os dados necessários, não repita a ferramenta; faça na mesma rodada as chamadas independentes que forem necessárias.
`;

// Intl devolve as partes já convertidas para o fuso pedido, sem depender do
// relógio do servidor estar em São Paulo.
function lerPartesDaData(data) {
  const formatador = new Intl.DateTimeFormat("pt-BR", {
    timeZone: FUSO_DA_ESCOLA,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hour12: false,
  });
  const partes = {};
  for (const parte of formatador.formatToParts(data)) {
    partes[parte.type] = parte.value;
  }
  return partes;
}

// O índice do dia da semana no fuso da escola, que pode diferir do UTC.
function lerDiaDaSemana(data) {
  const comoTexto = data.toLocaleString("en-US", { timeZone: FUSO_DA_ESCOLA });
  return new Date(comoTexto).getDay();
}

export function descreverAgora(data = new Date()) {
  const { year, month, day, hour, minute } = lerPartesDaData(data);
  const diaDaSemana = DIAS_DA_SEMANA[lerDiaDaSemana(data)];
  return {
    diaDaSemana,
    data: `${day}/${month}/${year}`,
    hora: `${hour}:${minute}`,
  };
}

export function buildSystemInstruction(data = new Date()) {
  const agora = descreverAgora(data);
  return `${instrucaoBase.trim()}

Agora é ${agora.diaDaSemana}, ${agora.data}, ${agora.hora} (horário de Brasília).
Use esta referência para entender "hoje", "amanhã", "ontem", "agora" e "esta semana".
Ao consultar horários, converta essas palavras para o dia da semana por extenso antes de chamar a ferramenta.
`;
}
