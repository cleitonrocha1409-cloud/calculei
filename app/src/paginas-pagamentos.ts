// Tela de pagamentos previstos: totais, gráfico por semana ou mês e a agenda detalhada.
import { html, raw } from "hono/html";
import type { Usuario } from "./acesso";
import type { Empresa, PagamentoFeito } from "./dados";
import { dataBR, layout, moeda } from "./paginas";
import { CATEGORIAS, type Categoria, type Pagamento, agrupar, periodos, somarDias, totalEntre } from "./previsao";

const COR: Record<Categoria, string> = { salarios: "#1f3b7a", encargos: "#7d97cf", decimo: "#c99700", ferias: "#17734a" };
const ORIGEM: Record<Pagamento["origem"], [string, string]> = {
  calculado: ["Calculado", ""],
  informado: ["Valor médio informado", "selo--cinza"],
  "em-aberto": ["Folha aberta", "selo--amarelo"],
  estimado: ["Estimado", "selo--cinza"],
};
const DIA_SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const diaCurto = (iso: string) => `${DIA_SEMANA[new Date(`${iso}T12:00:00Z`).getUTCDay()]} ${iso.slice(8)}/${iso.slice(5, 7)}`;
const milhar = (v: number) => (v >= 1000 ? `${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: v >= 10000 ? 0 : 1 })} mil` : Math.round(v).toLocaleString("pt-BR"));

/** Barras empilhadas por período, desenhadas no servidor (funciona sem JavaScript). */
function grafico(grupos: ReturnType<typeof agrupar>, hoje: string, por: "semana" | "mes", W = 720, classe = "graf--largo") {
  const H = W < 500 ? 260 : 240, esq = W < 500 ? 44 : 56, dir = 8, topo = 16, base = 36;
  const max = Math.max(1, ...grupos.map((g) => g.total));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * 10 ** Math.floor(Math.log10(max / 4))).find((s) => max / s <= 5) ?? max / 4;
  const teto = Math.ceil(max / passo) * passo;
  const y = (v: number) => topo + (H - topo - base) * (1 - v / teto);
  const larg = (W - esq - dir) / grupos.length;
  const barra = Math.min(40, larg * 0.62);
  const linhas = Array.from({ length: Math.round(teto / passo) + 1 }, (_, i) => i * passo);
  const cats = Object.keys(CATEGORIAS) as Categoria[];
  const mostrarRotulo = (i: number) => grupos.length <= 6 || i % (W < 500 ? 3 : 2) === 0;
  return html`<figure class="graf ${classe}"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Pagamentos previstos por período">
${linhas.map((v) => html`<line x1="${esq}" x2="${W - dir}" y1="${y(v)}" y2="${y(v)}" stroke="#e3e7ec"/><text x="${esq - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#4a5866">${v ? milhar(v) : "0"}</text>`)}
${grupos.map((g, i) => {
  const x = esq + i * larg + (larg - barra) / 2;
  let acum = 0;
  const atual = hoje >= g.inicio && hoje <= g.fim;
  return html`<g><title>${g.rotulo}: ${moeda(g.total)}</title>${cats.map((c) => {
    const v = g.por[c];
    if (!v) return "";
    const y1 = y(acum + v), y0 = y(acum);
    acum += v;
    return html`<rect x="${x}" y="${y1}" width="${barra}" height="${Math.max(0, y0 - y1 - 1)}" fill="${COR[c]}" rx="2"/>`;
  })}
${mostrarRotulo(i) ? html`<text x="${x + barra / 2}" y="${H - base + 16}" text-anchor="middle" font-size="11" fill="${atual ? "#16202a" : "#4a5866"}" font-weight="${atual ? 700 : 400}">${por === "semana" ? g.rotulo.slice(0, 5) : g.rotulo.slice(0, 3)}</text>` : ""}</g>`;
})}
</svg><figcaption class="legenda">${cats.map((c) => html`<span><i style="background:${COR[c]}"></i>${CATEGORIAS[c]}</span>`)}</figcaption></figure>`;
}

export interface OpcoesPagamentos {
  hoje: string;
  ate: string;
  por: "semana" | "mes";
  feriasSemData: { funcionarios: number; valor: number };
  temDas: boolean;
  usaTabelas2026: boolean;
  feitos: Map<string, PagamentoFeito>;
  podeMarcar: boolean;
  podeAjustar: boolean;
  aviso?: string;
}

export function telaPagamentos(u: Usuario, emp: Empresa, pags: Pagamento[], o: OpcoesPagamentos) {
  const b = `/e/${emp.id}`;
  const pago = (p: Pagamento) => o.feitos.get(p.chave);
  const ordenar = (x: Pagamento, y: Pagamento) => x.data.localeCompare(y.data) || (y.valor ?? 0) - (x.valor ?? 0);
  const dated = pags.filter((p) => p.data >= o.hoje && p.data <= o.ate).sort(ordenar);
  const atrasados = pags.filter((p) => p.data < o.hoje && p.data >= somarDias(o.hoje, -30) && !pago(p) && (p.valor ?? 0) > 0).sort(ordenar);
  const aPagar = dated.filter((p) => !pago(p));
  const grupos = agrupar(dated, periodos(o.hoje, o.ate, o.por));
  const gruposGraf = agrupar(aPagar, periodos(o.hoje, o.ate, o.por));
  const tot = (dias: number) => totalEntre(aPagar, o.hoje, somarDias(o.hoje, dias));
  const totalAtraso = atrasados.reduce((t, p) => t + (p.valor ?? 0), 0);
  const volta = `${b}/pagamentos${o.por === "mes" ? "?por=mes" : ""}`;
  const aba = (k: "semana" | "mes", t: string) => html`<a class="aba" href="${b}/pagamentos${k === "mes" ? "?por=mes" : ""}" ${k === o.por ? raw('aria-current="page"') : ""}>${t}</a>`;

  const acao = (p: Pagamento) => {
    const portal = p.portal && !pago(p) ? html`<a class="link-sec" href="${p.portal.url}" target="_blank" rel="noopener">${p.portal.texto}</a> ` : "";
    if (!o.podeMarcar) return portal;
    const f = pago(p);
    return f
      ? html`<form method="post" action="${b}/pagamentos/pago" class="inline"><input type="hidden" name="chave" value="${p.chave}"><input type="hidden" name="acao" value="desfazer"><input type="hidden" name="volta" value="${volta}"><button class="link-sec" type="submit">Desfazer</button></form>`
      : html`${portal}<form method="post" action="${b}/pagamentos/pago" class="inline"><input type="hidden" name="chave" value="${p.chave}"><input type="hidden" name="valor" value="${p.valor ?? ""}"><input type="hidden" name="volta" value="${volta}"><button class="botao botao--sec botao--peq" type="submit">Marcar como pago</button></form>`;
  };
  const linha = (p: Pagamento) => {
    const f = pago(p);
    const desc = p.href ? html`<a href="${p.href}">${p.descricao}</a>` : p.descricao;
    const selo = f ? html`<span class="selo selo--verde">Pago em ${dataBR(f.pago_em)}</span>` : html`<span class="selo ${ORIGEM[p.origem][1]}">${ORIGEM[p.origem][0]}</span>`;
    return html`<li class="${f ? "pago" : ""}"><div class="item"><span class="agenda__d">${diaCurto(p.data)}</span><i class="agenda__c" style="background:${COR[p.categoria]}" title="${CATEGORIAS[p.categoria]}"></i><span class="item__t"><span class="item__n agenda__n">${desc}</span><span class="item__s"><span class="agenda__d2">${diaCurto(p.data)} · </span>${selo}</span></span><span class="item__v">${p.valor == null ? html`<span class="mini">conforme faturamento</span>` : moeda(p.valor)}</span><span class="agenda__a">${acao(p)}</span></div>${o.podeMarcar || p.portal ? html`<div class="item__acao agenda__a2">${acao(p)}</div>` : ""}</li>`;
  };

  return layout(
    "Pagamentos previstos",
    html`<h1>Pagamentos previstos</h1>
${o.aviso ? html`<p class="aviso aviso--ok" role="status">${o.aviso}</p>` : ""}
<p class="mini">Salários, adiantamentos, pró-labore, guias, 13º e férias até ${dataBR(o.ate)}. Folhas fechadas e férias registradas entram com o valor calculado; os demais meses são estimados com os salários de hoje, sem horas extras ou faltas. Os totais mostram só o que ainda não foi marcado como pago.</p>
<div class="totais">
<div class="total"><span>A pagar em 7 dias</span><strong>${moeda(tot(6))}</strong></div>
<div class="total"><span>A pagar em 30 dias</span><strong>${moeda(tot(29))}</strong></div>
<div class="total"><span>A pagar até ${dataBR(o.ate)}</span><strong>${moeda(tot(90))}</strong></div>
</div>
${
  atrasados.length
    ? html`<section class="agenda atraso"><h2><span>Vencidos sem marcação</span><span class="agenda__t">${moeda(totalAtraso)}</span></h2>
<p class="mini">Pagamentos dos últimos 30 dias que ainda não foram marcados como pagos. Se já pagou, marque para sair da lista.</p>
<ul class="lista">${atrasados.map(linha)}</ul></section>`
    : ""
}
<nav class="abas" aria-label="Agrupar">${aba("semana", "Por semana")}${aba("mes", "Por mês")}</nav>
${aPagar.length ? html`${grafico(gruposGraf, o.hoje, o.por)}${grafico(gruposGraf, o.hoje, o.por, 360, "graf--estreito")}` : ""}
${
  o.feriasSemData.funcionarios
    ? html`<p class="aviso">Férias ainda sem data: ${o.feriasSemData.funcionarios} ${o.feriasSemData.funcionarios === 1 ? "funcionário" : "funcionários"}, cerca de <strong>${moeda(o.feriasSemData.valor)}</strong> brutos. Entram na agenda quando forem programadas. <a href="${b}/ferias">Programar férias</a></p>`
    : ""
}
${
  grupos.filter((g) => g.itens.length).length
    ? grupos
        .filter((g) => g.itens.length)
        .map((g) => {
          const falta = g.itens.filter((p) => !pago(p)).reduce((t, p) => t + (p.valor ?? 0), 0);
          const temValor = g.itens.some((p) => p.valor != null);
          return html`<section class="agenda"><h2><span>${o.por === "semana" ? `Semana de ${g.rotulo}` : g.rotulo}</span><span class="agenda__t">${temValor ? (falta > 0 ? moeda(falta) : html`<span class="selo selo--verde">Tudo pago</span>`) : html`<span class="mini">valor do DAS a definir</span>`}</span></h2>
<ul class="lista">${g.itens.map(linha)}</ul></section>`;
        })
    : html`<div class="lista"><p class="vazio">Nenhum pagamento previsto. Cadastre os funcionários para ver a agenda.</p></div>`
}
${
  o.podeAjustar
    ? html`<details class="cartao ajustes" ${o.temDas && emp.das_mensal == null ? raw("open") : ""}><summary>Ajustar a previsão</summary>
<form class="f" method="post" action="${b}/pagamentos/ajustes"><input type="hidden" name="volta" value="${volta}"><div class="grade">
${o.temDas ? html`<label>DAS médio por mês <small>(R$; o valor real depende do faturamento)</small><input name="das_mensal" inputmode="decimal" value="${emp.das_mensal != null ? String(emp.das_mensal).replace(".", ",") : ""}" placeholder="Ex.: 1.850,00"></label>` : ""}
<label>Quando a empresa paga os salários <small>(define o mês do IRRF e a data dos salários)</small><select name="pagamento_salario">
<option value="mes-seguinte" ${emp.pagamento_salario !== "mesmo-mes" ? raw("selected") : ""}>No mês seguinte, até o 5º dia útil</option>
<option value="mesmo-mes" ${emp.pagamento_salario === "mesmo-mes" ? raw("selected") : ""}>No próprio mês, até o último dia útil</option></select></label>
<label>Dia do adiantamento salarial <small>(antecipado se cair em fim de semana ou feriado)</small><select name="dia_adiantamento">${Array.from({ length: 28 }, (_, i) => i + 1).map(
  (d) => html`<option value="${d}" ${d === (emp.dia_adiantamento ?? 20) ? raw("selected") : ""}>Dia ${d}</option>`,
)}</select></label>
</div><div class="acoes" style="margin-top:0"><button class="botao" type="submit">Salvar ajustes</button></div></form></details>`
    : ""
}
<p class="mini">Não entram: horas extras e faltas de meses sem folha aberta, vale-transporte e outros benefícios. Rescisões calculadas entram no prazo de 10 dias, com as guias próprias.${o.temDas && emp.das_mensal == null ? " O DAS aparece com a data; informe o valor médio em Ajustar a previsão para ele entrar nos totais." : ""} ${emp.pagamento_salario === "mesmo-mes" ? "Salários no último dia útil do mês" : "Salários até o 5º dia útil do mês seguinte (sábado conta como dia útil)"}; adiantamento no dia ${emp.dia_adiantamento ?? 20}; guias nos vencimentos oficiais, com o IRRF no mês seguinte ao do pagamento. No mês das férias, os dias já pagos no recibo não devem ser pagos de novo na folha.${o.usaTabelas2026 ? " Meses de 2027 usam as tabelas de INSS e IRRF de 2026 até a publicação das novas." : ""}</p>`,
    { usuario: u },
  );
}
