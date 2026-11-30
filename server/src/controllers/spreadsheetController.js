import {
  getSpreadsheetData,
  subscribeSpreadsheet,
} from "../services/spreadsheetService.js";

export function spreadsheetStatus(_req, res) {
  const data = getSpreadsheetData();
  res.json({
    success: true,
    data: {
      source: data.source,
      loadedAt: data.loadedAt,
      counts: {
        horarios: data.horarios.length,
        salas: data.salas.length,
        cursos: data.cursos.length,
      },
    },
  });
}

export function spreadsheetList(_req, res) {
  res.json({ success: true, data: getSpreadsheetData() });
}

export function spreadsheetEvents(req, res) {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const send = () => {
    const data = getSpreadsheetData();
    res.write(`data: ${JSON.stringify({ loadedAt: data.loadedAt, source: data.source, counts: { horarios: data.horarios.length, salas: data.salas.length, cursos: data.cursos.length } })}\n\n`);
  };
  send();
  const unsubscribe = subscribeSpreadsheet(send);
  req.on("close", unsubscribe);
}
