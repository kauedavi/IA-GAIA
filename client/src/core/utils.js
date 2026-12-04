// ── utilitários ──
function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
    return {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[c];
  });
}
function norm(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
function min(h) {
  var p = String(h || "0:0").split(":");
  return +p[0] * 60 + (+p[1] || 0);
}
function novoId(p) {
  return (
    p + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36)
  );
}
// Compacta um texto de sala: sem acentos, "laboratorio" vira "lab" e os zeros
// a esquerda somem, de forma que "Lab.05", "lab 5", "LAB05" e "l5" virem "lab5".
function chaveSala(v) {
  return norm(v)
    .replace(/\blaboratorios?\b/g, "lab")
    .replace(/\b0+(\d)/g, "$1")
    .replace(/\s+/g, "");
}
// Codigo canonico de laboratorio ("lab7") ou de sala de aula ("sala4"), ou null.
function codigoSala(v) {
  var c = chaveSala(v);
  var lab = c.match(/^(?:l|lab)0*(\d+)$/);
  if (lab) return "lab" + Number(lab[1]);
  var aula = c.match(/^(?:sala(?:deaula)?|sa)0*(\d+)$/);
  if (aula) return "sala" + Number(aula[1]);
  return null;
}
// Codigos que identificam um comodo do mapa. Usa id, nome e codigo_porta sem
// alterar nenhum deles: o que o usuario ve no mapa continua igual.
function codigosDoComodo(s) {
  var out = [];
  [s.id, s.nome, s.codigo_porta].forEach(function (v) {
    var c = v && codigoSala(v);
    if (c && out.indexOf(c) < 0) out.push(c);
  });
  // Ids como "L9 (Laboratório de Redes 1)" ou "lab17" trazem o codigo no inicio.
  var p = chaveSala(s.id).match(/^(?:l|lab)0*(\d+)(?:\D|$)/);
  if (p && out.indexOf("lab" + Number(p[1])) < 0) out.push("lab" + Number(p[1]));
  return out;
}
function sala(id) {
  if (!id) return null;
  var chave = String(id).trim();
  for (var i = 0; i < D.salas.length; i++)
    if (D.salas[i].id === chave) return D.salas[i];
  var alvo = chaveSala(chave);
  var codigo = codigoSala(chave);
  for (var j = 0; j < D.salas.length; j++) {
    var s = D.salas[j];
    if (s.codigo_porta && chaveSala(s.codigo_porta) === alvo) return s;
    if (chaveSala(s.nome) === alvo) return s;
    if (chaveSala(s.id) === alvo) return s;
    if (codigo && codigosDoComodo(s).indexOf(codigo) >= 0) return s;
  }
  return null;
}
function bloco(id) {
  for (var i = 0; i < D.blocos.length; i++)
    if (D.blocos[i].id === id) return D.blocos[i];
  return null;
}
function nomeAndar(a) {
  a = +a || 0;
  return a === 0
    ? "pavimento térreo"
    : a < 0
      ? "subsolo"
      : a === 1
        ? "pavimento superior"
        : a + "º andar";
}
function ondeFica(s) {
  if (!s) return "";
  var b = bloco(s.bloco);
  return (b ? b.nome : "área externa") + ", " + nomeAndar(s.andar);
}
function toast(t, persistente) {
  var e = $("toast");
  e.textContent = t;
  e.classList.add("on");
  clearTimeout(toast.t);
  if (persistente) return;
  toast.t = setTimeout(function () {
    e.classList.remove("on");
  }, 2600);
}
toast.limpar = function () {
  var e = $("toast");
  clearTimeout(toast.t);
  e.classList.remove("on");
};
function agoraData() {
  return window.__agora ? new Date(window.__agora) : new Date();
}
function fmtDur(m) {
  if (m < 60) return m + " min";
  var h = Math.floor(m / 60),
    r = m % 60;
  return h + "h" + (r ? String(r).padStart(2, "0") : "");
}
function aulasDoDia(d) {
  var aulas =
    typeof horariosSelecionados === "function"
      ? horariosSelecionados()
      : D.aulas;
  return aulas
    .filter(function (a) {
      return +a.dia === d;
    })
    .sort(function (a, b) {
      return min(a.inicio) - min(b.inicio);
    });
}

// agora / próxima aula
function situacao() {
  var n = agoraData(),
    d = n.getDay(),
    m = n.getHours() * 60 + n.getMinutes(),
    hoje = aulasDoDia(d),
    atual = null,
    prox = null,
    i;
  for (i = 0; i < hoje.length; i++) {
    var a = hoje[i];
    if (min(a.inicio) <= m && m < min(a.fim) && !atual) atual = a;
    else if (min(a.inicio) > m && !prox && a.tipo !== "intervalo")
      prox = { a: a, dias: 0, falta: min(a.inicio) - m };
  }
  if (!prox) {
    for (var k = 1; k <= 7 && !prox; k++) {
      var dd = (d + k) % 7,
        l = aulasDoDia(dd).filter(function (x) {
          return x.tipo !== "intervalo";
        });
      if (l.length)
        prox = { a: l[0], dias: k, falta: k * 1440 - m + min(l[0].inicio) };
    }
  }
  return { atual: atual, prox: prox, hoje: hoje, dia: d, m: m };
}
