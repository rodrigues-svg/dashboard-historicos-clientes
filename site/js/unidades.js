/* Unidades vendidas: quantas unidades saíram por produto, vendedor ou supervisor, mês a mês no ano ou num mês só,
   com o faturado (valor líquido) e o implantado (venda) em R$. Usa os filtros comuns de supervisor/RCA/laboratório.
   Unidades = "Faturamento - Quantidade de Itens Líquida" do analítico (já descontadas as devoluções). Se o relatório
   Unidades implantadas (rows.qv) = "Venda - Quantidade de Itens" do relatório "Analítico todos laboratórios" (gmail_unidades). */
(function () {
  const NV = window.NV;
  const { h, $, fmt } = NV;
  const money = (v) => fmt.plain(fmt.brl0(v));
  const U = { ano: 0, mes: -1, por: "prod", q: "" };
  let C = null;

  function calcular() {
    const { p, eng: e } = C, FP = NV.filtrosPainel, F = FP.F;
    const ok = FP.mascaraRca(), lab = F.lab, y0 = U.ano * 12;
    const q = NV.norm(U.q.trim());
    const prodOk = q.length >= 2 ? p.prod.map((x) => NV.norm(x.n).includes(q)) : null;
    const qv = e.qv;
    const chave = U.por === "prod" ? (i) => e.prod[i] : U.por === "rca" ? (i) => e.rca[i] : (i) => e.rcaSup[e.rca[i]];
    const grupos = new Map(), tot = novo();
    function novo() { return { un: new Float64Array(12), bon: new Float64Array(12), liq: new Float64Array(12), venda: new Float64Array(12), qv: new Float64Array(12) }; }
    function soma(o, m, i) {
      const un = e.qtd[i], bonif = Math.abs(e.venda[i]) < 0.005 && Math.abs(e.liq[i]) < 0.005 && un > 0;
      o.un[m] += un; if (bonif) o.bon[m] += un; o.liq[m] += e.liq[i]; o.venda[m] += e.venda[i]; if (qv) o.qv[m] += qv[i];
    }
    for (let i = 0; i < e.n; i++) {
      const m = e.ym[i] - y0;
      if (m < 0 || m > 11) continue;
      if (ok && !ok[e.rca[i]]) continue;
      if (lab >= 0 && e.prodForn[e.prod[i]] !== lab) continue;
      if (prodOk && !prodOk[e.prod[i]]) continue;
      const k = chave(i);
      let o = grupos.get(k); if (!o) grupos.set(k, (o = novo()));
      soma(o, m, i); soma(tot, m, i);
    }
    /* unidades implantadas só existem a partir do 1º mês coberto pelo relatório de unidades (meta.qvDe) */
    const de = p.meta && p.meta.qvDe, fimPer = U.mes >= 0 ? y0 + U.mes : y0 + 11;
    return { grupos, tot, temQv: !!qv && (de == null || fimPer >= de) };
  }

  const somaM = (arr) => (U.mes >= 0 ? arr[U.mes] : arr.reduce((a, b) => a + b, 0));

  function nomeGrupo(k) {
    const { p } = C;
    if (U.por === "prod") return p.prod[k].n;
    if (U.por === "rca") return p.rca[k].n.replace(/ \(carteira própria\)$/, "");
    return (p.sup[k] && p.sup[k].n) || "Supervisor " + k;
  }

  function linhas(r) {
    const { p, eng: e } = C;
    let l = [...r.grupos.entries()].map(([k, o]) => ({ k, o, n: nomeGrupo(k), un: somaM(o.un) }))
      .filter((x) => x.un !== 0 || somaM(x.o.liq) !== 0 || somaM(x.o.venda) !== 0);
    if (U.por === "rca") {
      /* vendedores agrupados por supervisor, com subtotal da equipe */
      const porSup = new Map();
      l.forEach((x) => { const s = e.rcaSup[x.k]; if (!porSup.has(s)) porSup.set(s, []); porSup.get(s).push(x); });
      const out = [];
      [...porSup.entries()].map(([s, xs]) => ({ s, xs: xs.sort((a, b) => b.un - a.un), un: xs.reduce((a, b) => a + b.un, 0) }))
        .sort((a, b) => b.un - a.un).forEach((g) => {
          if (porSup.size > 1) {
            const o = { un: new Float64Array(12), bon: new Float64Array(12), liq: new Float64Array(12), venda: new Float64Array(12), qv: new Float64Array(12) };
            g.xs.forEach((x) => ["un", "bon", "liq", "venda", "qv"].forEach((c) => x.o[c].forEach((v, m) => (o[c][m] += v))));
            out.push({ sub: true, n: "Equipe " + ((p.sup[g.s] && p.sup[g.s].n) || g.s), o, un: g.un });
          }
          out.push(...g.xs);
        });
      return out;
    }
    return l.sort((a, b) => b.un - a.un || a.n.localeCompare(b.n));
  }

  function colunas(temQv) {
    const meses = U.mes < 0;
    const c = [{ t: U.por === "prod" ? "Produto" : U.por === "rca" ? "Vendedor" : "Supervisor", f: (x) => x.n, txt: true }];
    if (meses) NV.MESES_ABR.forEach((m, i) => c.push({ t: m, f: (x) => x.o.un[i], un: true }));
    c.push({ t: meses ? "Total un." : "Unidades faturadas", f: (x) => somaM(x.o.un), un: true, b: true });
    if (temQv) c.push({ t: "Unidades implantadas", f: (x) => somaM(x.o.qv), un: true });
    if (!meses) c.push({ t: "Bonificadas", f: (x) => somaM(x.o.bon), un: true });
    c.push({ t: "R$ faturado", f: (x) => somaM(x.o.liq), rs: true }, { t: "R$ implantado", f: (x) => somaM(x.o.venda), rs: true });
    if (!meses) c.push({ t: "Preço médio", f: (x) => { const v = somaM(x.o.un) - somaM(x.o.bon); return v > 0 ? somaM(x.o.liq) / v : null; }, rs: true, dec: true });
    return c;
  }

  function celula(c, x) {
    const v = c.f(x);
    if (c.txt) return v;
    if (v == null) return "—";
    if (c.rs) return c.dec ? fmt.plain(fmt.brl(v)) : money(v);
    return v ? fmt.int(v) : "·";
  }

  function baixarCsv(cols, ls, tot) {
    const q = (s) => { let t = String(s == null ? "" : s); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; };
    const n = (c, x) => { const v = c.f(x); return c.txt ? q(v) : v == null ? "" : c.rs ? v.toFixed(2).replace(".", ",") : String(Math.round(v)); };
    const out = [cols.map((c) => q(c.t)).join(";")];
    ls.forEach((x) => out.push(cols.map((c) => n(c, x)).join(";")));
    out.push(cols.map((c) => n(c, tot)).join(";"));
    const per = U.mes >= 0 ? `${String(U.mes + 1).padStart(2, "0")}-${U.ano}` : String(U.ano);
    NV.download(new Blob(["﻿" + out.join("\r\n")], { type: "text/csv;charset=utf-8" }), `Unidades_${U.por}_${per}.csv`);
  }

  function render() {
    const { p, eng: e } = C, FP = NV.filtrosPainel, u = p.user, box = $("#unid-card");
    const anos = []; for (let y = Math.floor(e.ymMax / 12); y >= Math.floor(e.ymMin / 12); y--) anos.push(y);
    const r = calcular(), ls = linhas(r), cols = colunas(r.temQv);
    const tot = { n: "Total", o: r.tot, un: somaM(r.tot.un) };
    const per = U.mes >= 0 ? `${NV.MESES[U.mes]} de ${U.ano}` : `${U.ano}, mês a mês`;

    const campo = (rot, el) => h("label", { class: "home-lab" }, h("span", {}, rot), el);
    const selAno = h("select", { onchange: (ev) => { U.ano = +ev.target.value; render(); } }, anos.map((y) => h("option", { value: y, selected: y === U.ano }, y)));
    const ultimoMes = U.ano === Math.floor(e.ymMax / 12) ? e.ymMax % 12 : 11;
    const selMes = h("select", { onchange: (ev) => { U.mes = +ev.target.value; render(); } },
      h("option", { value: -1, selected: U.mes < 0 }, "Ano inteiro (mês a mês)"),
      NV.MESES.slice(0, ultimoMes + 1).map((m, i) => h("option", { value: i, selected: i === U.mes }, m)));
    const modos = [["prod", "Produto"]].concat(u.tipo !== "RCA" ? [["rca", "Vendedor"]] : []).concat(u.tipo === "Gerente" && p.sup.length > 1 ? [["sup", "Supervisor"]] : []);
    const seg = h("div", { class: "seg", role: "group", "aria-label": "Agrupar por" },
      modos.map(([k, t]) => h("button", { type: "button", "aria-pressed": String(U.por === k), onclick: () => { U.por = k; render(); } }, t)));
    const inp = h("input", { type: "search", value: U.q, placeholder: "Filtrar produto (ex.: Bravecto)", "aria-label": "Filtrar produto" });
    inp.addEventListener("input", NV.debounce(() => { U.q = inp.value; render(); const x = $("#unid-card input[type=search]"); x.focus(); x.setSelectionRange(x.value.length, x.value.length); }, 300));

    const kpi = (cls, rot, val, sub) => h("div", { class: "kpi " + cls }, h("div", { class: "k-label" }, h("i", {}), rot), h("div", { class: "k-value" }, val), sub ? h("div", { class: "k-delta" }, sub) : null);
    const bon = somaM(r.tot.bon);
    const tiles = h("div", { class: "mes-grid unid-grid" },
      kpi("k-main", "Unidades faturadas", fmt.int(tot.un), bon ? `${fmt.int(bon)} bonificadas · já sem devoluções` : "já sem devoluções"),
      r.temQv ? kpi("", "Unidades implantadas", fmt.int(somaM(r.tot.qv)), "pedidos transmitidos") : null,
      kpi("", "R$ faturado", money(somaM(r.tot.liq)), "valor líquido"),
      kpi("k-sec", "R$ implantado", money(somaM(r.tot.venda)), "venda transmitida"));

    const LIM = 400, vis = ls.slice(0, LIM);
    const tabela = ls.length ? h("div", { class: "table-wrap unid-wrap" }, h("table", { class: "tbl unid-tbl" },
      h("thead", {}, h("tr", {}, cols.map((c) => h("th", { class: c.txt ? "" : "num", style: "cursor:default" }, c.t)))),
      h("tbody", {}, vis.map((x) => h("tr", { class: x.sub ? "tot" : "" }, cols.map((c) => h("td", { class: c.txt ? "wrap" : "num" + (c.b ? " b" : "") }, celula(c, x))))),
        h("tr", { class: "tot" }, cols.map((c) => h("td", { class: c.txt ? "" : "num" }, celula(c, tot))))))) :
      h("p", { class: "note" }, "Nenhuma venda nesse filtro.");

    box.replaceChildren(
      h("div", { class: "card-head" }, h("div", {}, h("h2", {}, "Unidades vendidas"), h("p", {}, per + (U.q.trim().length >= 2 ? ` · produtos com "${U.q.trim()}"` : ""))),
        h("div", { class: "head-tools" }, campo("Ano", selAno), campo("Mês", selMes), FP.barraFiltros(render))),
      h("div", { class: "card-body" },
        h("div", { class: "val-tools unid-tools" }, seg, inp,
          ls.length ? h("button", { type: "button", class: "btn", onclick: () => baixarCsv(cols, ls, tot) }, NV.icon("i-download"), "Baixar planilha") : null),
        tiles, tabela,
        ls.length > LIM ? h("p", { class: "note" }, `Mostrando os ${LIM} primeiros de ${fmt.int(ls.length)}; use o filtro de produto ou baixe a planilha para ver todos.`) : null,
        h("p", { class: "note" }, "Unidades faturadas = quantidade faturada no mês, já descontadas as devoluções (relatório analítico). " +
          "R$ faturado = valor líquido; R$ implantado = venda transmitida (imputada) no mês. Bonificadas = unidades com valor R$ 0. " +
          (r.temQv ? "Unidades implantadas = quantidade da venda transmitida." : "Unidades implantadas não disponíveis para este período.") +
          (e.ymMax % 12 === U.mes && U.ano === Math.floor(e.ymMax / 12) ? " Mês em andamento: dados até a última atualização." : ""))));
  }

  NV.unid = {
    init(ctx) { C = ctx; U.ano = Math.floor(ctx.eng.ymMax / 12); U.mes = ctx.eng.ymMax % 12; U.por = "prod"; U.q = ""; },
    mostrar() { if (C) render(); },
  };
})();
