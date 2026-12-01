// Envio da planilha em grade (HorárioTARDE) pelo admin:
// importa para o gaia.db e gera o gaia.xlsx que o chat lê, tudo ou nada.
import { extractScheduleData, replaceAllData } from "../../imports/importarHorarios.js";
import { buildAppWorkbook, writeWorkbookSafely } from "../../imports/exportarPlanilha.js";

export function createGridImporter(database) {
  // A troca do arquivo é o último passo da transação: se ela falhar, o banco
  // volta ao estado anterior e a planilha antiga continua no lugar.
  return database.transaction(({ workbook, targetPath }) => {
    const scheduleData = extractScheduleData(workbook);

    replaceAllData(database, scheduleData);

    const { workbook: appWorkbook, total } = buildAppWorkbook(database, { previousPath: targetPath });

    writeWorkbookSafely(appWorkbook, targetPath);

    return { aulas: total };
  });
}
