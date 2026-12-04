// ═════ HORÁRIOS ═════
var diaSel = null;
var HORARIOS_OFICIAIS = [];
var HORARIOS_STATUS = window.GAIA_DEMO_MODE === true ? "demo" : "idle";
var HORARIOS_ERRO = "";
var HORARIOS_PROMESSA = null;

function horariosDaFonte() {
  return window.GAIA_DEMO_MODE === true ? D.aulas : HORARIOS_OFICIAIS;
}

function horariosSelecionados() {
  var horarios = horariosDaFonte();
  if (
    perfil() === "professor" &&
    CFG.soMinhas !== false &&
    conta()
  ) {
    var meu = norm(conta().nome)
      .split(" ")
      .filter(function (word) {
        return word.length > 2;
      });
    return horarios.filter(function (a) {
      var professor = norm(a.professor);
      return meu.some(function (word) {
        return professor.indexOf(word) >= 0;
      });
    });
  }

  if (window.GAIA_DEMO_MODE === true) return horarios;
  if (perfil() !== "professor" || CFG.soMinhas === false || !conta()) {
    if (perfil() === "professor") return horarios;
    return CFG.horariosTurma
      ? horarios.filter(function (a) {
          return a.turma === CFG.horariosTurma;
        })
      : [];
  }
  return horarios;
}

function transformarHorarioOficial(horario, index) {
  if (
    !horario ||
    typeof horario.turma !== "string" ||
    typeof horario.dia !== "string" ||
    typeof horario.inicio !== "string" ||
    typeof horario.fim !== "string"
  ) {
    throw new Error("O servidor retornou um horário inválido.");
  }

  var dia = window.GAIA_SCHEDULE_DAY_INDEX(horario.dia);
  if (dia < 0) throw new Error("O servidor retornou um dia da semana inválido.");

  var nomeSala = typeof horario.sala === "string" ? horario.sala : "",
    salaDoMapa = sala(nomeSala);
  return {
    id: "oficial-" + index,
    turma: horario.turma,
    dia: dia,
    inicio: horario.inicio,
    fim: horario.fim,
    disciplina: String(horario.disciplina || ""),
    professor: String(horario.professor || ""),
    sala: salaDoMapa ? salaDoMapa.id : nomeSala,
    salaNome: nomeSala,
    tipo: "aula",
  };
}

function carregarHorariosOficiais() {
  if (window.GAIA_DEMO_MODE === true) return Promise.resolve(D.aulas);
  if (HORARIOS_STATUS === "ready") return Promise.resolve(HORARIOS_OFICIAIS);
  if (HORARIOS_PROMESSA) return HORARIOS_PROMESSA;

  var transport = window.GAIA_SCHEDULE_TRANSPORT;
  if (!transport || typeof transport.list !== "function") {
    HORARIOS_STATUS = "error";
    HORARIOS_ERRO = "A API de horários não está configurada.";
    return Promise.reject(new Error(HORARIOS_ERRO));
  }

  HORARIOS_STATUS = "loading";
  HORARIOS_ERRO = "";
  HORARIOS_PROMESSA = Promise.resolve()
    .then(function () {
      return transport.list();
    })
    .then(function (horarios) {
      if (!Array.isArray(horarios)) {
        throw new Error("O servidor retornou uma lista de horários inválida.");
      }
      HORARIOS_OFICIAIS = horarios.map(transformarHorarioOficial);
      HORARIOS_STATUS = "ready";
      return HORARIOS_OFICIAIS;
    })
    .catch(function (error) {
      HORARIOS_STATUS = "error";
      HORARIOS_ERRO = error.message || "Falha ao carregar os horários oficiais.";
      throw error;
    })
    .finally(function () {
      HORARIOS_PROMESSA = null;
    });
  return HORARIOS_PROMESSA;
}

function abrirSelecaoDeTurma(classes) {
  var options = classes
    .map(function (turma) {
      return (
        '<option value="' +
        esc(turma) +
        '"' +
        (turma === CFG.horariosTurma ? " selected" : "") +
        ">" +
        esc(turma) +
        "</option>"
      );
    })
    .join("");
  abrirFolha(
    "Escolha a turma e o grupo",
    '<div class="campo"><label for="fTurmaHorario">Turma</label><select id="fTurmaHorario"><option value="">Selecione</option>' +
      options +
      "</select></div>",
    function () {
      var turma = $("fTurmaHorario").value;
      if (!turma) {
        toast("Selecione uma turma");
        return false;
      }
      CFG.horariosTurma = turma;
      salvarCfg();
      diaSel = null;
      renderHorarios();
      renderAgora();
      agendarLembretes();
      return true;
    },
  );
}

function mostrarFalhaHorarios() {
  $("dias").innerHTML = "";
  $("resumoDia").textContent = "";
  $("listaAulas").innerHTML =
    '<div class="vazio">Não foi possível carregar a grade oficial.<br><button class="botao sec" id="btRecarregarHorarios" type="button">Tentar novamente</button></div>';
  $("btRecarregarHorarios").onclick = function () {
    HORARIOS_STATUS = "idle";
    HORARIOS_ERRO = "";
    renderHorarios();
  };
}

function renderHorarios() {
  var modoDemo = window.GAIA_DEMO_MODE === true;
  if (!modoDemo && HORARIOS_STATUS === "idle") {
    $("dias").innerHTML = "";
    $("resumoDia").textContent = "Carregando a grade oficial…";
    $("listaAulas").innerHTML = "";
    carregarHorariosOficiais()
      .then(function () {
        if (telaAtual === "tHorarios") renderHorarios();
        if (telaAtual === "tGaia") renderAgora();
      })
      .catch(function () {
        if (telaAtual === "tHorarios") mostrarFalhaHorarios();
        if (telaAtual === "tGaia") renderAgora();
      });
    return;
  }
  if (!modoDemo && HORARIOS_STATUS === "loading") {
    $("dias").innerHTML = "";
    $("resumoDia").textContent = "Carregando a grade oficial…";
    $("listaAulas").innerHTML = "";
    return;
  }
  if (!modoDemo && HORARIOS_STATUS === "error") {
    mostrarFalhaHorarios();
    return;
  }

  var horarios = horariosDaFonte(),
    classes = [...new Set(horarios.map(function (a) { return a.turma; }).filter(Boolean))]
      .sort(function (a, b) { return a.localeCompare(b, "pt-BR"); });
  var s = situacao();
  if (diaSel === null) diaSel = s.dia === 0 ? 1 : s.dia;
  if (perfil() === "professor") {
    $("pilTurma").textContent =
      CFG.soMinhas !== false ? "Só minhas aulas" : "Todas as aulas";
    $("pilTurma").disabled = false;
    $("pilTurma").onclick = function () {
      CFG.soMinhas = CFG.soMinhas === false;
      salvarCfg();
      renderHorarios();
      renderAgora();
      agendarLembretes();
    };
  } else if (modoDemo) {
    $("pilTurma").textContent = D.turma || "Turma";
    $("pilTurma").disabled = false;
    $("pilTurma").onclick = null;
  } else {
    $("pilTurma").textContent =
      CFG.horariosTurma || (classes.length ? "Selecionar turma" : "Sem turmas cadastradas");
    $("pilTurma").disabled = classes.length === 0;
    $("pilTurma").onclick = function () {
      abrirSelecaoDeTurma(classes);
    };
  }

  var selecionados = horariosSelecionados(),
    semSelecao =
      !modoDemo &&
      perfil() !== "professor" &&
      !CFG.horariosTurma;
  var usados = {};
  selecionados.forEach(function (a) {
    usados[a.dia] = 1;
  });
  var dias = [1, 2, 3, 4, 5, 6];
  if (usados[0]) dias.unshift(0);
  $("dias").innerHTML = dias
    .map(function (d) {
      return (
        '<button class="chip' +
        (d === diaSel ? " on" : "") +
        '" data-d="' +
        d +
        '">' +
        DIAS_C[d] +
        (d === s.dia ? " •" : "") +
        "</button>"
      );
    })
    .join("");
  $("dias")
    .querySelectorAll(".chip")
    .forEach(function (b) {
      b.onclick = function () {
        diaSel = +b.dataset.d;
        renderHorarios();
      };
    });
  var l = aulasDoDia(diaSel);
  if (l.length) {
    var tot = l.filter(function (a) {
      return a.tipo !== "intervalo";
    }).length;
    $("resumoDia").textContent =
      DIAS[diaSel] +
      ": " +
      tot +
      " aula" +
      (tot === 1 ? "" : "s") +
      ", das " +
      l[0].inicio +
      " às " +
      l[l.length - 1].fim +
      "." +
      (modoDemo
        ? " Clique numa aula para editar, ou no pino para ver a rota."
        : " Use o pino para abrir uma rota no mapa.");
  } else if (semSelecao) {
    $("resumoDia").textContent = classes.length
      ? "Selecione a turma e o grupo para ver a grade oficial."
      : "Nenhum horário foi carregado da fonte oficial.";
  } else {
    $("resumoDia").textContent = "";
  }
  $("listaAulas").innerHTML = l.length
    ? l
        .map(function (a, i) {
          var sl = sala(a.sala),
            b = sl ? bloco(sl.bloco) : null,
            hoje = diaSel === s.dia,
            ag = hoje && s.atual && s.atual.id === a.id,
            ps = hoje && min(a.fim) <= s.m;
          var cor =
            a.tipo === "intervalo" ? "var(--tx3)" : CORES[i % CORES.length];
          return (
            '<div class="item' +
            (ag ? " agoraSim" : "") +
            (ps ? " passou" : "") +
            '" data-a="' +
            esc(a.id) +
            '"><span class="cor" style="background:' +
            (b && a.tipo !== "intervalo" ? b.cor : cor) +
            '"></span><span style="flex:1;min-width:0"><div class="tt">' +
            esc(a.disciplina) +
            (ag ? ' <span class="tag">· agora</span>' : "") +
            '</div><div class="ds">' +
            esc(a.salaNome || (sl ? sl.nome : "Sala não definida")) +
            (a.professor ? " · " + esc(a.professor) : "") +
            '</div></span><span class="hr">' +
            esc(a.inicio) +
            "<br>" +
            esc(a.fim) +
            "</span>" +
            (sl
              ? '<button class="redondo" style="width:40px;height:40px" data-rota="' +
                esc(sl.id) +
                '" aria-label="Rota">' +
                icone("pino") +
                "</button>"
              : "") +
            "</div>"
          );
        })
        .join("")
    : '<div class="vazio">' +
      (semSelecao
        ? "Selecione uma turma para consultar os horários."
        : "Nenhuma aula em " +
          DIAS[diaSel].toLowerCase() +
          (modoDemo ? ".<br>Clique no + para adicionar." : ".")) +
      "</div>";
  $("listaAulas")
    .querySelectorAll(".item")
    .forEach(function (it) {
      it.onclick = function (e) {
        var r = e.target.closest("[data-rota]");
        if (r) {
          mostrarRota(r.dataset.rota);
          return;
        }
        if (modoDemo) editarAula(it.dataset.a);
      };
    });
}
$("fab").onclick = function () {
  if (telaAtual === "tAgenda") editarEvento(null);
  else if (window.GAIA_DEMO_MODE === true) editarAula(null);
};
function opcoesSalas(sel) {
  return D.salas
    .map(function (s) {
      var label = (s.codigo_porta ? s.codigo_porta + " · " : "") + s.nome;
      return (
        '<option value="' +
        esc(s.id) +
        '"' +
        (s.id === sel ? " selected" : "") +
        ">" +
        esc(label) +
        "</option>"
      );
    })
    .join("");
}
function editarAula(id) {
  if (window.GAIA_DEMO_MODE !== true) return;
  var a = id
      ? D.aulas.filter(function (x) {
          return x.id === id;
        })[0]
      : null,
    nova = !a;
  if (nova) {
    var l = aulasDoDia(diaSel || 1),
      ult = l[l.length - 1];
    a = {
      id: novoId("a"),
      dia: diaSel || 1,
      inicio: ult ? ult.fim : "07:30",
      fim: "",
      disciplina: "",
      professor: "",
      sala: "",
      tipo: "aula",
    };
    if (!a.fim) {
      var mm = min(a.inicio) + 100;
      a.fim =
        String(Math.floor(mm / 60) % 24).padStart(2, "0") +
        ":" +
        String(mm % 60).padStart(2, "0");
    }
  }
  abrirFolha(
    nova ? "Nova aula" : "Editar aula",
    '<div class="campo"><label>Disciplina</label><input id="fDisc" value="' +
      esc(a.disciplina) +
      '" placeholder="Ex.: Lógica de Programação"></div>' +
      '<div class="campo"><label>Professor(a)</label><input id="fProf" value="' +
      esc(a.professor) +
      '"></div>' +
      '<div class="campo"><label>Sala</label><select id="fSala"><option value="">—</option>' +
      opcoesSalas(a.sala) +
      "</select></div>" +
      '<div class="campo"><label>Dia</label><select id="fDia">' +
      [1, 2, 3, 4, 5, 6, 0]
        .map(function (d) {
          return (
            '<option value="' +
            d +
            '"' +
            (+a.dia === d ? " selected" : "") +
            ">" +
            DIAS[d] +
            "</option>"
          );
        })
        .join("") +
      "</select></div>" +
      '<div class="duas"><div class="campo"><label>Início</label><input id="fIni" type="time" value="' +
      esc(a.inicio) +
      '"></div><div class="campo"><label>Fim</label><input id="fFim" type="time" value="' +
      esc(a.fim) +
      '"></div></div>' +
      '<div class="alternar"><span>É intervalo</span><button class="sw' +
      (a.tipo === "intervalo" ? " on" : "") +
      '" id="fInt"></button></div>',
    function () {
      var disc = $("fDisc").value.trim(),
        ini = $("fIni").value,
        fim = $("fFim").value,
        interv = $("fInt").classList.contains("on");
      if (!disc && !interv) {
        toast("Escreva o nome da disciplina");
        return false;
      }
      if (!ini || !fim || min(fim) <= min(ini)) {
        toast("Confira os horários de início e fim");
        return false;
      }
      a.disciplina = disc || "Intervalo";
      a.professor = $("fProf").value.trim();
      a.sala = $("fSala").value;
      a.dia = +$("fDia").value;
      a.inicio = ini;
      a.fim = fim;
      a.tipo = interv ? "intervalo" : "aula";
      if (nova) D.aulas.push(a);
      salvar();
      diaSel = a.dia;
      renderHorarios();
      agendarLembretes();
      toast("Aula salva");
      return true;
    },
    nova
      ? null
      : function () {
          D.aulas = D.aulas.filter(function (x) {
            return x.id !== a.id;
          });
          salvar();
          renderHorarios();
          toast("Aula apagada");
        },
  );
  $("fInt").onclick = function () {
    this.classList.toggle("on");
  };
}
