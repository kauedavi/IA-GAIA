// Regras de correspondência de salas usadas pelo modo offline do assistente.
// Só funções puras: nada aqui toca no DOM, por isso dá para testar sem navegador.
//
// O problema que este módulo resolve: o appData.js nomeia os laboratórios com
// zero à esquerda ("LAB 06"), mas as pessoas escrevem "lab 6". Antes a
// comparação era feita contra codigo_porta, campo que o appData.js não tem,
// então "lab 6" não encontrava nada enquanto "laboratório 9" funcionava por
// acaso (o nome dele tem o dígito isolado).

// Captura o número de um laboratório em "LAB 06", "lab6", "laboratório 6" ou "l6".
// O 0* come os zeros à esquerda e \d{1,2} é guloso, então "lab 15" devolve "15",
// nunca "1".
const PADRAO_LAB = /\b(?:l|lab|laboratorio)\s*0*(\d{1,2})\b/;

export function normalizarTexto(valor) {
  return String(valor || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Devolve o número do laboratório como string sem zeros à esquerda, ou null.
export function numeroDeLab(texto) {
  const encontrado = normalizarTexto(texto).match(PADRAO_LAB);
  return encontrado ? encontrado[1] : null;
}

// true quando a pergunta e a sala falam do mesmo laboratório.
// "lab 6" casa com "LAB 06", mas "lab 1" nunca casa com "LAB 10".
export function mesmoLab(textoDaSala, pergunta) {
  const numeroPergunta = numeroDeLab(pergunta);
  if (!numeroPergunta) return false;
  return numeroDeLab(textoDaSala) === numeroPergunta;
}
