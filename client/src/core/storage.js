// ── armazenamento ──
function lerLS(k, p) {
  try {
    var v = localStorage.getItem(k);
    return v === null ? p : v;
  } catch (e) {
    return p;
  }
}
function gravarLS(k, v) {
  try {
    localStorage.setItem(k, v);
    return true;
  } catch (e) {
    return false;
  }
}
var D;
try {
  D = JSON.parse(lerLS("gaia_dados", "null"));
} catch (e) {
  D = null;
}
if (!D || !D.salas || !D.aulas || !D.blocos) D = exemplo();
if (!D.versao || D.versao < 2) {
  var nm0 = D.nome;
  if (/exemplo/i.test(D.unidade || "")) {
    D = exemplo();
    D.nome = nm0;
  } else {
    D.versao = 2;
    D.agenda = D.agenda || [];
    D.info = D.info || exemplo().info;
  }
}
if (!D.agenda) D.agenda = [];
if (!D.info) D.info = exemplo().info;
if (D.versao < 3) {
  D.info = exemplo().info;
  D.versao = 3;
}
if (D.versao < 4) {
  var EX = exemplo();
  if (D.mapaAproximado) {
    var MAP = {
      portaria: "entrada",
      professores: "saladocente",
      coordenacao: "coordtec",
      aee: "orientacao",
      banheiros: "sanmasc",
      piscina: "areacoberta",
      labanalog: "labeletronica",
      labdigital: "labmicro",
      labembarc: "lab16",
      labauto: "labrobotica",
      labpneu: "labhidpneu",
      labinfo: "labsoftware",
      s11: "sa4",
      s12: "sa3",
      s21: "sa2",
      s22: "sa1",
    };
    var troca = function (id) {
      return MAP[id] || id;
    };
    D.aulas.forEach(function (a) {
      a.sala = troca(a.sala);
    });
    (D.agenda || []).forEach(function (e) {
      e.sala = troca(e.sala);
    });
    D.blocos = EX.blocos;
    D.salas = EX.salas;
    D.rede = EX.rede;
    D.ruas = EX.ruas;
    D.mapaAproximado = false;
    D.mapaFonte = EX.mapaFonte;
  }
  D.versao = 4;
  try {
    localStorage.setItem("gaia_dados", JSON.stringify(D));
  } catch (e) {}
}
// 1.4: laboratórios com o número oficial (programa de necessidades da planta). Só troca se o nome ainda for o antigo.
if (D.versao < 5) {
  var NUM = {
    labprojetos: {
      de: "Laboratório de Projetos",
      nome: "LAB 01",
      apelidos: "lab01 lab 01 laboratorio 01",
      dica: "LAB 01. Térreo, primeira fileira.",
    },
    lab02: {
      de: "",
      nome: "LAB 02",
      apelidos: "lab02 lab 02 laboratorio 02",
      dica: "LAB 02. Térreo, primeira fileira.",
    },
    labhidpneu: {
      de: "Lab. de Hidráulica e Pneumática",
      nome: "LAB 03",
      apelidos: "lab03 lab 03 laboratorio 03",
      dica: "LAB 03. Térreo, primeira fileira.",
    },
    labcomandos: {
      de: "Lab. de Comandos Elétricos",
      nome: "LAB 04",
      apelidos: "lab04 lab 04 laboratorio 04",
      dica: "LAB 04. Térreo, primeira fileira.",
    },
    labeletronica: {
      de: "Laboratório de Eletrônica",
      nome: "LAB 05",
      apelidos: "lab05 lab 05 laboratorio 05",
      dica: "LAB 05. Térreo, primeira fileira.",
    },
    labmicro: {
      de: "Lab. de Microprocessadores",
      nome: "LAB 06",
      apelidos: "lab06 lab 06 laboratorio 06",
      dica: "LAB 06. Térreo, primeira fileira.",
    },
    labsoftware: {
      de: "Laboratório de Software",
      nome: "LAB 07",
      apelidos: "lab07 lab 07 laboratorio 07",
      dica: "LAB 07. Térreo, primeira fileira.",
    },
    labmetrologia: {
      de: "Laboratório de Metrologia",
      nome: "LAB 08",
      apelidos: "lab08 lab 08 laboratorio 08",
      dica: "LAB 08. Térreo, primeira fileira.",
    },
    labcadcam: {
      de: "Laboratório CAD/CAM",
      nome: "Nome a Modificar",
      apelidos: "labcadcam nome a modificar",
      dica: "Lab. 5 (na planta antiga: Laboratório CAD/CAM). Térreo, segunda fileira.",
    },
    labrobotica: {
      de: "Laboratório de Robótica",
      nome: "Nome a Modificar 1",
      apelidos: "labrobotica nome a modificar 1",
      dica: "Lab. 7 — Automação Industrial. Térreo, segunda fileira.",
    },
    labmanuf: {
      de: "Lab. de Manufatura Integrada por Computador",
      nome: "Laboratório 10",
      apelidos: "lab 10 laboratorio 10 manufatura integrada",
      dica: "Lab. 10 (na planta antiga: Lab. de Manufatura Integrada por Computador). Térreo, segunda fileira.",
    },
    lab19: {
      de: "Laboratório 19 — Pneumática e Hidráulica",
      nome: "Laboratório 19",
      apelidos: "lab 19 laboratorio 19 pneumatica hidraulica",
      dica: "Lab. 19 — Pneumática e Hidráulica. Subsolo, embaixo da área do auditório.",
    },
  };
  D.salas.forEach(function (x) {
    var t = NUM[x.id];
    if (t && x.nome === t.de) {
      x.nome = t.nome;
      x.apelidos = t.apelidos;
      x.dica = t.dica;
    }
  });
  D.versao = 5;
  try {
    localStorage.setItem("gaia_dados", JSON.stringify(D));
  } catch (e) {}
}
// 1.6: mapa 3D refeito (pavimento superior no lugar certo, corredores por andar, elevador, terreno). Mantém nomes editados e salas criadas.
if (D.versao < 6) {
  var EX6 = exemplo();
  if (D.rede) {
    var velho = {};
    D.salas.forEach(function (s) {
      velho[s.id] = s;
    });
    var ids = {};
    var DIC6 = [
      "biblioteca",
      "labei1",
      "labei2",
      "sa1",
      "sa2",
      "sa3",
      "sa4",
      "hall",
    ];
    var novas = EX6.salas.map(function (n) {
      ids[n.id] = 1;
      var v = velho[n.id];
      if (v) {
        n.nome = v.nome;
        n.apelidos = v.apelidos;
        if (DIC6.indexOf(n.id) < 0) n.dica = v.dica;
      }
      return n;
    });
    D.salas.forEach(function (s) {
      if (!ids[s.id]) novas.push(s);
    });
    D.salas = novas;
    D.blocos = EX6.blocos;
    D.rede = EX6.rede;
    D.ruas = EX6.ruas;
    D.cena = EX6.cena;
    D.mapaFonte = EX6.mapaFonte;
  }
  D.versao = 6;
  try {
    localStorage.setItem("gaia_dados", JSON.stringify(D));
  } catch (e) {}
}
// 2.0: nomenclatura oficial (mapa_escola.json), hierarquia de pavimentos (-1, 0, 1) e grafo multi-pavimento.
if (D.versao < 7) {
  var EX7 = exemplo();
  var MAP7 = {
    entrada: "recepcao",
    hall: "recepcao",
    diretoria: "nucleo_tic",
    coordtec: "coordenacao_pedagogica",
    apoiopedag: "coordenacao_pedagogica",
    coordestagio: "coordenacao_pedagogica",
    orientacao: "coordenacao_pedagogica",
    seguranca: "recepcao",
    saladocente: "sala_professores",
    sanfunc: "sanitarios_terreo",
    sanmasc: "sanitarios_terreo",
    banfem: "sanitarios_terreo",
    sanpne: "sanitarios_terreo",
    cantina: "refeitorio",
    recreacao: "area_de_convivencia",
    areacoberta: "area_de_convivencia",
    quadra: "quadra_poliesportiva",
    vestiarios: "sanitarios_terreo",
    vestsub: "sanitarios_terreo",
    leitura: "biblioteca",
    sa1: "sala_de_aula_1",
    sa2: "sala_de_aula_2",
    sa3: "sala_de_aula_3",
    labprojman: "L10_manufatura",
    labprojetos: "lab01",
    labhidpneu: "lab03",
    labcomandos: "lab04",
    labeletronica: "lab05",
    labmicro: "lab06",
    labsoftware: "lab07",
    labmetrologia: "lab08",
    labmaq: "L1_laboratorio_automacao",
    labcadcam: "L5_conectividade",
    labrobotica: "L7_informatica_1",
    labmanuf: "L10_manufatura",
    labei1: "L1_laboratorio_automacao",
    labei2: "L2_ensaios_conectividade_simulacoes",
    saladesenho: "sala_de_aula_3",
    lab16: "L6_eletronica_digital",
    lab17: "L7_informatica_1",
    lab18: "L18_laboratorio_automacao_industrial",
    lab19: "L18_laboratorio_automacao_industrial",
    labinstel: "L4_eletricidade",
    labmetro2: "L2_ensaios_conectividade_simulacoes",
    deposito5: "L10_manufatura",
    acessoOtonis: "recepcao",
    estacionamento: "recepcao",
  };
  var mapearId7 = function (id) {
    return MAP7[id] || id;
  };
  var idsOficiais = {};
  EX7.salas.forEach(function (s) {
    idsOficiais[s.id] = 1;
  });
  var extras = D.salas.filter(function (s) {
    return !MAP7[s.id] && !idsOficiais[s.id];
  });
  D.salas = EX7.salas.concat(extras);
  D.blocos = EX7.blocos;
  D.rede = EX7.rede;
  D.ruas = EX7.ruas;
  D.cena = EX7.cena;
  D.info = EX7.info;
  D.mapaFonte = EX7.mapaFonte;
  D.aulas.forEach(function (a) {
    a.sala = mapearId7(a.sala);
  });
  (D.agenda || []).forEach(function (e) {
    e.sala = mapearId7(e.sala);
  });
  D.versao = 7;
  try {
    localStorage.setItem("gaia_dados", JSON.stringify(D));
  } catch (e) {}
}
// 3.0: o mapa passa a ser o do H.A.R.I 2.1 (planta oficial de 2022 relida, 52 lugares, elevador).
// Troca blocos, salas, rede, ruas e cena; as aulas e a agenda apontam para as salas novas.
if (D.versao < 8) {
  var EX8 = exemplo();
  var MAP8 = {
    recepcao: "secretaria",
    secretaria: "secretaria",
    nucleo_tic: "diretoria",
    coordenacao_pedagogica: "coordtec",
    sala_professores: "saladocente",
    sanitarios_terreo: "sanfunc",
    area_de_convivencia: "areacoberta",
    quadra_poliesportiva: "quadra",
    sala_de_aula_1: "sa1",
    sala_de_aula_2: "sa2",
    sala_de_aula_3: "sa3",
    L1_laboratorio_automacao: "labmaq",
    L2_ensaios_conectividade_simulacoes: "lab08",
    L3_eletronica_potencia: "lab05",
    L4_eletricidade: "lab04",
    L5_conectividade: "labcadcam",
    L6_eletronica_digital: "lab06",
    L7_informatica_1: "lab07",
    L8_informatica_2: "labrobotica",
    L9_redes: "labrobotica",
    L10_manufatura: "labmanuf",
    L18_laboratorio_automacao_industrial: "lab18",
    saida_para_rampa: "lab19",
  };
  var mapearId8 = function (id) {
    return MAP8[id] || id;
  };
  var idsMapa8 = {};
  EX8.salas.forEach(function (s) {
    idsMapa8[s.id] = 1;
  });
  var extras8 = D.salas.filter(function (s) {
    return !MAP8[s.id] && !idsMapa8[s.id];
  });
  D.salas = EX8.salas.concat(extras8);
  D.blocos = EX8.blocos;
  D.rede = EX8.rede;
  D.ruas = EX8.ruas;
  D.cena = EX8.cena;
  D.mapaFonte = EX8.mapaFonte;
  D.mapaAproximado = EX8.mapaAproximado;
  D.aulas.forEach(function (a) {
    a.sala = mapearId8(a.sala);
  });
  (D.agenda || []).forEach(function (e) {
    e.sala = mapearId8(e.sala);
  });
  D.versao = 8;
  try {
    localStorage.setItem("gaia_dados", JSON.stringify(D));
  } catch (e) {}
}
// 3.1: renomeia os cômodos do subsolo do auditório, move o Lab. de Instalações
// Elétricas 2 para debaixo da escada, cria a DM Limpadora e o auditório vira
// Centro de Conectividade. Sem isto, quem já abriu o app continuaria com o
// mapa antigo guardado no localStorage.
var MAP9 = {
  labadefinir: "lab13",
  labmetro2: "labinstel2",
  labinstel: "labprojetos",
  lab19: "lab14",
};
if (D.versao < 9) {
  var EX9 = exemplo();
  var mapearId9 = function (id) {
    return MAP9[id] || id;
  };
  var idsMapa9 = {};
  EX9.salas.forEach(function (s) {
    idsMapa9[s.id] = 1;
  });
  var extras9 = D.salas.filter(function (s) {
    return !MAP9[s.id] && !idsMapa9[s.id];
  });
  D.salas = EX9.salas.concat(extras9);
  D.blocos = EX9.blocos;
  D.rede = EX9.rede;
  D.ruas = EX9.ruas;
  D.cena = EX9.cena;
  D.mapaFonte = EX9.mapaFonte;
  D.mapaAproximado = EX9.mapaAproximado;
  D.aulas.forEach(function (a) {
    a.sala = mapearId9(a.sala);
  });
  (D.agenda || []).forEach(function (e) {
    e.sala = mapearId9(e.sala);
  });
  D.versao = 9;
  try {
    localStorage.setItem("gaia_dados", JSON.stringify(D));
  } catch (e) {}
}
// 3.3: reposiciona a escada e cria a passagem abaixo dos sanitários.
if (D.versao < 11) {
  var EX11 = exemplo();
  D.rede = EX11.rede;
  D.cena = EX11.cena;
  D.versao = 11;
  try {
    localStorage.setItem("gaia_dados", JSON.stringify(D));
  } catch (e) {}
}
var CFG;
try {
  CFG = JSON.parse(lerLS("gaia_cfg", "{}")) || {};
} catch (e) {
  CFG = {};
}
if (CFG.voz === undefined) CFG.voz = true;
if (CFG.textoEscala === undefined) CFG.textoEscala = 1;
if (CFG.contraste === undefined) CFG.contraste = false;
if (CFG.acessivel === undefined) CFG.acessivel = false;
if (CFG.navVoz === undefined) CFG.navVoz = false;
if (CFG.som === undefined) CFG.som = false;
if (CFG.de && !sala(CFG.de) && typeof MAP8 !== "undefined" && MAP8[CFG.de])
  CFG.de = MAP8[CFG.de];
if (CFG.de && !sala(CFG.de) && MAP9[CFG.de]) CFG.de = MAP9[CFG.de];
if (!CFG.de || !sala(CFG.de))
  CFG.de = sala("entrada")
    ? "entrada"
    : (D.salas[0] || {}).id;
if (CFG.lembrete === undefined) CFG.lembrete = 10;
function salvar() {
  if (!gravarLS("gaia_dados", JSON.stringify(D)))
    toast("Não consegui salvar neste aparelho");
}
function salvarCfg() {
  gravarLS("gaia_cfg", JSON.stringify(CFG));
}
var PLANTA = lerLS("gaia_planta", "");
