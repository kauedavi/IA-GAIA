import { querySchedules } from "../services/scheduleQueryService.js";

export async function scheduleListController(req, res, next) {
  try {
    const filters = {
      turma: readOptionalFilter(req.query.turma, "turma"),
      dia: readOptionalFilter(req.query.dia, "dia"),
      sala: readOptionalFilter(req.query.sala, "sala"),
    };
    const horarios = await querySchedules(filters);
    return res.json({
      success: true,
      data: { encontrados: horarios.length, horarios },
    });
  } catch (error) {
    return next(error);
  }
}

function readOptionalFilter(value, name) {
  if (value === undefined) return undefined;
  if (typeof value === "string") return value;
  throw Object.assign(new Error(`O filtro ${name} deve ser texto.`), {
    status: 400,
    code: "invalid_schedule_filter",
  });
}
