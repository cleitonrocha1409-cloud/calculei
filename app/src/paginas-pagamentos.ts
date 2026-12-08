// Tela de pagamentos previstos: totais, gráfico por semana ou mês e a agenda detalhada.
import { html, raw } from "hono/html";
import type { Usuario } from "./acesso";
import type { Empresa } from "./dados";
import { dataBR, layout, moeda } from "./paginas";
import { CATEGORIAS, type Categoria, type Pagamento, agrupar, periodos, somarDias, totalEntre } from "./previsao";

const COR: Record<Categoria, string> = { salarios: "#1f3b7a", encargos: "#7d97cf", decimo: "#c99700", ferias: "#17734a" };
const ORIGEM: Record<Pagamento["origem"], [string, string]> = {
  calculado: ["Calculado", "selo--verde"],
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

export function telaPagamentos(
  u: Usuario,
  emp: Empresa,
  pags: Pagamento[],
  o: { hoje: string; ate: string; por: "semana" | "mes"; feriasSemData: { funcionarios: number; valor: number }; temDas: boolean; usaTabelas2026: boolean },
) {
  const b = `/e/${emp.id}`;
  const dated = pags.filter((p) => p.data >= o.hoje && p.data <= o.ate).sort((x, y) => x.data.localeCompare(y.data) || (y.valor ?? 0) - (x.valor ?? 0));
  const grupos = agrupar(dated, periodos(o.hoje, o.ate, o.por));
  const tot = (dias: number) => totalEntre(dated, o.hoje, somarDias(o.hoje, dias));
  const aba = (k: "semana" | "mes", t: string) => html`<a class="aba" href="${b}/pagamentos${k === "mes" ? "?por=mes" : ""}" ${k === o.por ? raw('aria-current="page"') : ""}>${t}</a>`;
  return layout(
    "Pagamentos previstos",
    html`<h1>Pagamentos previstos</h1>
<p class="mini">Salários, adiantamentos, pró-labore, guias, 13º e férias até ${dataBR(o.ate)}. Folhas fechadas e férias registradas entram com o valor calculado; os demais meses são estimados com os salários de hoje, sem horas extras ou faltas.</p>
<div class="totais">
<div class="total"><span>Próximos 7 dias</span><strong>${moeda(tot(6))}</strong></div>
<div class="total"><span>Próximos 30 dias</span><strong>${moeda(tot(29))}</strong></div>
<div class="total"><span>Até ${dataBR(o.ate)}</span><strong>${moeda(tot(90))}</strong></div>
</div>
<nav class="abas" aria-label="Agrupar">${aba("semana", "Por semana")}${aba("mes", "Por mês")}</nav>
${dated.length ? html`${grafico(grupos, o.hoje, o.por)}${grafico(grupos, o.hoje, o.por, 360, "graf--estreito")}` : ""}
${
  o.feriasSemData.funcionarios
    ? html`<p class="aviso">Férias ainda sem data: ${o.feriasSemData.funcionarios} ${o.feriasSemData.funcionarios === 1 ? "funcionário" : "funcionários"}, cerca de <strong>${moeda(o.feriasSemData.valor)}</strong> brutos. Entram na agenda quando forem programadas. <a href="${b}/ferias">Programar férias</a></p>`
    : ""
}
${
  grupos.filter((g) => g.itens.length).length
    ? grupos
        .filter((g) => g.itens.length)
        .map(
          (g) => html`<section class="agenda"><h2><span>${o.por === "semana" ? `Semana de ${g.rotulo}` : g.rotulo}</span><span class="agenda__t">${g.total > 0 ? moeda(g.total) : html`<span class="mini">valor do DAS a definir</span>`}</span></h2>
<ul class="lista">${g.itens.map(
            (p) => {
              const miolo = html`<span class="agenda__d">${diaCurto(p.data)}</span><i class="agenda__c" style="background:${COR[p.categoria]}" title="${CATEGORIAS[p.categoria]}"></i><span class="item__t"><span class="item__n agenda__n">${p.descricao}</span><span class="item__s"><span class="agenda__d2">${diaCurto(p.data)} · </span><span class="selo ${ORIGEM[p.origem][1]}">${ORIGEM[p.origem][0]}</span></span></span><span class="item__v">${p.valor == null ? html`<span class="mini">conforme faturamento</span>` : moeda(p.valor)}</span>`;
              return html`<li>${p.href ? html`<a class="item" href="${p.href}">${miolo}</a>` : html`<div class="item">${miolo}</div>`}</li>`;
            },
          )}</ul></section>`,
        )
    : html`<div class="lista"><p class="vazio">Nenhum pagamento previsto. Cadastre os funcionários para ver a agenda.</p></div>`
}
<p class="mini">Não entram: horas extras e faltas de meses sem folha aberta, vale-transporte e outros benefícios, rescisões e ${o.temDas ? "o valor do DAS, que depende do faturamento (a data aparece na agenda)" : "tributos sobre o faturamento"}. Salários até o 5º dia útil do mês seguinte (sábado conta como dia útil); adiantamento no dia 20; guias nos vencimentos oficiais. No mês das férias, os dias já pagos no recibo não devem ser pagos de novo na folha.${o.usaTabelas2026 ? " Meses de 2027 usam as tabelas de INSS e IRRF de 2026 até a publicação das novas." : ""}</p>`,
    { usuario: u },
  );
}
