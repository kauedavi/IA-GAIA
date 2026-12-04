import { querySchedules } from "../../services/scheduleQueryService.js";

export const horariosDeclaration = {
  name: "consultar_horarios",
  description: "Consulta aulas por turma, dia ou sala no Supabase configurado ou na planilha local.",
  parametersJsonSchema: {
    type: "object",
    properties: {
      turma: { type: "string", description: "Código da turma, se informado." },
      dia: { type: "string", description: "Dia da semana em português, se informado." },
      sala: { type: "string", description: "Número ou nome da sala, se informado." }
    }
  }
};

export async function consultarHorarios({ turma, dia, sala } = {}, metrics) {
  const horarios = await querySchedules({ turma, dia, sala }, metrics);

  return {
    encontrados: horarios.length,
    horarios,
  };
}
