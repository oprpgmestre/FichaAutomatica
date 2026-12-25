// Gerado a partir do Regras.gs da planilha (sem alterações).
// =========================================================================
// MOTOR DE REGRAS DAS HABILIDADES (JS puro: não usa SpreadsheetApp)
// =========================================================================
function rg_norm_(x) { return String(x == null ? "" : x).toLowerCase().replace(/[\s\-]/g, ""); }
function rg_num_(x) { var n = Number(x); return isNaN(n) || x === "" || x === null ? 0 : n; }

// Constrói a lista plana de habilidades a partir das tabelas db_* (linhas sem cabeçalho).
// t = { classe, menor, trilha, profissao, raca, truque, laco, hobs, harm, hcon, akuma }
function rg_montarBanco_(t) {
  var itens = [];
  function nz(v) { return v == null ? "" : v; }
  function comum(r, o) { return { nome: String(nz(r[o])).trim(), efeito: nz(r[o + 1]), extra: nz(r[o + 2]), acao: nz(r[o + 3]), custo: nz(r[o + 4]) }; }
  function add(base, extra) { for (var k in extra) base[k] = extra[k]; if (base.nome && base.nome !== "-") itens.push(base); }
  (t.classe || []).forEach(function (r) { var nv = r[6] === "" || r[6] == null ? null : Number(r[6]); add(comum(r, 1), { tipo: "Classe", det: String(r[0]), nivel: nv, origemTexto: "Classe (" + r[0] + ")" }); });
  (t.menor || []).forEach(function (r) { add(comum(r, 1), { tipo: "Classe menor", det: String(r[0]), nivel: null, origemTexto: "Classe menor (" + r[0] + ")" }); });
  (t.trilha || []).forEach(function (r) { add(comum(r, 1), { tipo: "Trilha", det: String(r[0]), nivel: r[6] === "" ? null : Number(r[6]), origemTexto: "Trilha (" + r[0] + ")" }); });
  (t.profissao || []).forEach(function (r) { add(comum(r, 1), { tipo: "Profissão", det: String(r[0]), nivel: null, origemTexto: "Profissão (" + r[0] + ")" }); });
  (t.raca || []).forEach(function (r) { add(comum(r, 1), { tipo: "Raça", det: String(r[0]), nivel: r[6] === "" ? null : Number(r[6]), origemTexto: "Raça (" + r[0] + ")" }); });
  (t.truque || []).forEach(function (r) { add(comum(r, 1), { tipo: "Truque", det: String(r[0]), nivel: null, origemTexto: "Truque (" + r[0] + ")" }); });
  (t.laco || []).forEach(function (r) { add(comum(r, 0), { tipo: "Laço de tripulação", det: "", nivel: null, origemTexto: "Laço de tripulação" }); });
  [["hobs", "observação"], ["harm", "armamento"], ["hcon", "conquistador"]].forEach(function (p) {
    (t[p[0]] || []).forEach(function (r) {
      var est = Number(r[0]) || 1;
      var txt = p[1] === "conquistador" ? "Haki (conquistador)" : "Haki (" + p[1] + ") - " + (est >= 4 ? "maestria" : "estágio " + est);
      add(comum(r, 1), { tipo: "Haki", det: p[1], estagio: est, nivel: null, origemTexto: txt });
    });
  });
  (t.akuma || []).forEach(function (r) {
    var slots = rg_num_(r[5]), pts = rg_num_(r[6]);
    add({ nome: String(nz(r[1])).trim(), efeito: nz(r[3]), extra: "Slots: " + slots, acao: nz(r[4]), custo: pts + " Ponto" + (pts > 1 ? "s" : ""), tipo: "Akuma no Mi", det: String(r[0]),
          pre: String(nz(r[2])).trim(), slots: slots, pontos: pts, nivel: null, origemTexto: "Akuma no Mi (" + r[0] + ")" }, {});
  });
  return itens;
}

// ctx: { nivel, prof, cls, raca, tril, fruta, hobs, harm, hcon, attrs{nome->total}, pontosSobra,
//        r{ truque_min_atributo, faz_tudo_extras, trilha_nivel_min }, marcos{menor[],truque[],versatil[]},
//        exclusivas[[a,b]] }
// possuidas: [{nome, origemTexto}]
function rg_avaliar_(ctx, itens, possuidas) {
  var lvl = Math.max(1, rg_num_(ctx.nivel));
  var cls = rg_norm_(ctx.cls), prof = rg_norm_(ctx.prof), raca = rg_norm_(ctx.raca), fruta = rg_norm_(ctx.fruta);
  var trilMin = rg_num_(ctx.r.trilha_nivel_min) || 10;
  var tril = lvl >= trilMin ? rg_norm_(ctx.tril) : "";
  var hk = { "observação": rg_num_(ctx.hobs), "armamento": rg_num_(ctx.harm), "conquistador": rg_num_(ctx.hcon) };
  var cont = function (arr) { return (arr || []).filter(function (n) { return n <= lvl; }).length; };
  var qMenor = cont(ctx.marcos.menor), qTruque = cont(ctx.marcos.truque);
  var qExtra = (prof === rg_norm_("Faz Tudo") ? rg_num_(ctx.r.faz_tudo_extras) : 0) + (tril === rg_norm_("Versátil") ? cont(ctx.marcos.versatil) : 0);
  var minAttr = rg_num_(ctx.r.truque_min_atributo);

  var own = {}; possuidas.forEach(function (p) { own[p.nome + "|" + p.origemTexto] = true; });
  itens.forEach(function (it) { it.possuida = !!own[it.nome + "|" + it.origemTexto]; });
  var ownedNames = {}; itens.forEach(function (it) { if (it.possuida) ownedNames[it.nome] = true; });

  // "vale para o personagem" (ignora cotas, pré-requisitos e se já foi escolhida) -> habilidades fora das regras
  function vale(it) {
    var d = rg_norm_(it.det);
    switch (it.tipo) {
      case "Classe": return d === cls && (it.nivel == null || it.nivel <= lvl);
      case "Classe menor": return d === cls;
      case "Trilha": return tril !== "" && d === tril && (it.nivel == null || it.nivel <= lvl);
      case "Profissão": return d === prof || qExtra > 0;
      case "Raça": return raca !== "" && (d === raca || d === "geral");
      case "Laço de tripulação": return true;
      case "Truque": return rg_num_(ctx.attrs[it.det]) >= minAttr;
      case "Akuma no Mi": return fruta !== "" && d === fruta;
      case "Haki": return it.det === "conquistador" ? hk.conquistador >= 1 : hk[it.det] >= it.estagio;
    }
    return true;
  }
  // visível na tela de escolha (ignora nível / pontos / atributo: esses aparecem bloqueados)
  function visivel(it) {
    var d = rg_norm_(it.det);
    switch (it.tipo) {
      case "Classe": case "Classe menor": return d === cls;
      case "Trilha": return tril !== "" && d === tril;
      case "Profissão": return d === prof || qExtra > 0;
      case "Raça": return raca !== "" && (d === raca || d === "geral");
      case "Akuma no Mi": return fruta !== "" && d === fruta;
    }
    return true;
  }
  function requisito(it) {
    if (it.tipo === "Classe" || it.tipo === "Trilha") return "Requer nível " + it.nivel;
    if (it.tipo === "Haki") return it.det === "conquistador" ? "Requer 1 ponto de Haki do Conquistador" : "Requer " + it.estagio + " ponto(s) de Haki";
    if (it.tipo === "Truque") return "Requer " + it.det + " " + minAttr;
    return "Indisponível";
  }
  var uMenor = 0, uTruque = 0, uExtra = 0;
  itens.forEach(function (it) {
    if (!it.possuida) return;
    if (it.tipo === "Classe menor") uMenor++;
    if (it.tipo === "Truque") uTruque++;
    if (it.tipo === "Profissão" && rg_norm_(it.det) !== prof) uExtra++;
  });
  var excl = ctx.exclusivas || [];
  var classeNivelPos = {}; // origem|nivel -> possuída
  itens.forEach(function (it) { if (it.possuida && it.tipo === "Classe" && it.nivel != null) classeNivelPos[it.origemTexto + "|" + it.nivel] = true; });

  itens.forEach(function (it) {
    var d = rg_norm_(it.det);
    it.status = "fora"; it.motivo = "";
    if (it.possuida) { it.status = "possuida"; return; }
    if (!visivel(it)) return;
    if (!vale(it)) { it.status = "bloqueada"; it.motivo = requisito(it); it.faltaRequisito = true; return; }
    var st = "disponivel", mot = "";
    function bloq(m) { if (st === "disponivel") { st = "bloqueada"; mot = m; } }
    if (it.tipo === "Classe") {
      if (it.nivel == null) { it.legado = true; }
      else {
        if (classeNivelPos[it.origemTexto + "|" + it.nivel]) bloq("Já escolheu outra habilidade deste nível");
      }
    } else if (it.tipo === "Classe menor") { if (uMenor >= qMenor) bloq("Sem escolhas de classe menor disponíveis"); }
    else if (it.tipo === "Trilha") {
      var faltaAnt = itens.some(function (o) { return o.tipo === "Trilha" && o.origemTexto === it.origemTexto && o.nivel < it.nivel && !o.possuida; });
      if (faltaAnt) bloq("Escolha antes a habilidade anterior");
    } else if (it.tipo === "Profissão") { if (d !== prof && uExtra >= qExtra) bloq("Sem escolhas extras de profissão"); }
    else if (it.tipo === "Truque") { if (uTruque >= qTruque) bloq("Sem truques disponíveis"); }
    else if (it.tipo === "Akuma no Mi") {
      if (it.pre && !ownedNames[it.pre]) bloq("Requer: " + it.pre);
      else if (it.pontos > rg_num_(ctx.pontosSobra)) bloq("Pontos insuficientes");
    }
    if (st === "disponivel") excl.forEach(function (p) {
      if ((it.nome === p[0] && ownedNames[p[1]]) || (it.nome === p[1] && ownedNames[p[0]])) { st = "bloqueada"; mot = "Exclusiva com " + (it.nome === p[0] ? p[1] : p[0]); }
    });
    it.status = st; it.motivo = mot;
  });

  // ---- pendências / avisos (mesma lógica da planilha antiga)
  var nomesPos = function (f) { return itens.filter(function (it) { return it.possuida && f(it); }).length; };
  function niveisReq(origem) {
    var s = {}; itens.forEach(function (it) { if (it.origemTexto === origem && it.nivel != null && it.nivel <= lvl) s[it.nivel] = 1; });
    return Object.keys(s).length;
  }
  var oCls = ctx.cls ? "Classe (" + ctx.cls + ")" : null, oTr = tril && ctx.tril ? "Trilha (" + ctx.tril + ")" : null;
  var posCls = oCls ? nomesPos(function (it) { return it.origemTexto === oCls && it.nivel != null; }) : 0;
  var posTr = oTr ? nomesPos(function (it) { return it.origemTexto === oTr && it.nivel != null; }) : 0;
  var cnt = function (tipo) { return itens.filter(function (it) { return it.tipo === tipo && it.status === "disponivel"; }).length; };
  var penCl = oCls ? Math.max(0, niveisReq(oCls) - posCls) : 0;
  var penTr = oTr ? Math.max(0, niveisReq(oTr) - posTr) : 0;
  var penMe = ctx.cls ? Math.min(cnt("Classe menor"), Math.max(0, qMenor - uMenor)) : 0;
  var penTq = Math.min(cnt("Truque"), Math.max(0, qTruque - uTruque));
  var penRa = ctx.raca ? cnt("Raça") : 0;
  var oProf = ctx.prof ? "Profissão (" + ctx.prof + ")" : null;
  var penPr = oProf ? itens.filter(function (it) { return it.origemTexto === oProf && !it.possuida; }).length : 0;
  var penEx = qExtra === 0 ? 0 : Math.max(0, Math.min(cnt("Profissão") - penPr, qExtra - uExtra));
  var pv = [[penCl, " de classe"], [penTr, " de trilha"], [penMe, " menor(es) de classe"], [penTq, " truque(s)"], [penRa, " de raça"], [penPr, " de profissão"], [penEx, " de outra profissão"]]
    .filter(function (p) { return p[0] > 0; }).map(function (p) { return p[0] + p[1]; });
  var exCl = oCls ? Math.max(0, posCls - niveisReq(oCls)) : 0, exTr = oTr ? Math.max(0, posTr - niveisReq(oTr)) : 0;
  var exMe = Math.max(0, uMenor - qMenor), exTq = Math.max(0, uTruque - qTruque);
  var ev = [[exCl, " de classe"], [exTr, " de trilha"], [exMe, " menor(es) de classe"], [exTq, " truque(s)"]].filter(function (p) { return p[0] > 0; }).map(function (p) { return p[0] + p[1]; });
  var fora = itens.filter(function (it) { return it.possuida && !vale(it); }).map(function (it) { return it.nome; });
  return {
    pendencia: pv.length ? "Habilidades a escolher: " + pv.join(", ") : "",
    excesso: ev.length ? "Habilidades acima do limite: " + ev.join(", ") : "",
    fora: fora.length ? "Habilidades que não valem mais para este personagem: " + fora.join(", ") : "",
    cotas: { menor: [uMenor, qMenor], truque: [uTruque, qTruque], extra: [uExtra, qExtra] }
  };
}
export { rg_norm_, rg_num_, rg_montarBanco_, rg_avaliar_ };
