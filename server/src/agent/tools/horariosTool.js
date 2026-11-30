import { getHorarios } from "../../services/spreadsheetService.js";
import { WEEKDAY_NAMES, filterByText, isSameRoom } from "../../services/scheduleQuery.js";

export const horariosDeclaration = {
  name: "consultar_horarios",
  description: "Consulta aulas cadastradas por turma, dia, sala, professor ou disciplina na planilha atualizada.",
  parametersJsonSchema: {
    type: "object",
    properties: {
      turma: { type: "string", description: "Código da turma (ex.: 1DEVM-A) ou parte do nome do curso, se informado." },
      dia: { type: "string", description: "Dia da semana em português, se informado." },
      sala: { type: "string", description: "Número ou nome da sala ou laboratório (ex.: Lab.05), se informado." },
      professor: { type: "string", description: "Nome do professor como cadastrado (ex.: Elias, M. Elias), se informado." },
      disciplina: { type: "string", description: "Sigla da disciplina (ex.: ARI), se informada." }
    }
  }
};

// A planilha guarda o dia como número (1 = segunda); o modelo recebe o nome.
function formatWeekday(weekday) {
  return WEEKDAY_NAMES[weekday] ?? weekday;
}

export function consultarHorarios({ turma, dia, sala, professor, disciplina } = {}, metrics) {
  // Turma e dia passam pelo cache de consultas do spreadsheetService.
  let schedules = getHorarios({ turma, dia }, metrics);

  schedules = filterByText({ schedules, readValues: (item) => [item.professor], query: professor });
  schedules = filterByText({ schedules, readValues: (item) => [item.disciplina], query: disciplina });

  if (sala) {
    schedules = schedules.filter((item) => isSameRoom({ roomName: item.sala, query: sala }));
  }

  const horarios = schedules.map((item) => ({
    turma: item.turma,
    dia: formatWeekday(item.dia),
    inicio: item.inicio,
    fim: item.fim,
    disciplina: item.disciplina,
    professor: item.professor,
    sala: item.sala
  }));

  return { encontrados: horarios.length, horarios };
}