// Telas da folha do mês: lista de competências, lançamentos por funcionário, resumo e holerites para imprimir.
import { html, raw } from "hono/html";
import { mascararCNPJ } from "../../src/lib/ui/documentos";
import type { LinhaHolerite } from "../../src/lib/trabalhista/holerite";
import type { Usuario } from "./acesso";
import { type Empresa, permissoes } from "./dados";
import { type Guia, type ItemFolha, type Lancamento, RUBRICAS, type ResumoFolha, TIPOS_FOLHA, type TipoFolha, nomeCompetencia } from "./folha";
import { campo, dataBR, icone, layout, migalha, moeda, nomeEmpresa } from "./paginas";

type Valores = Record<string, string | number | null | undefined>;
const num = (n: number | null | undefined) => (n ? String(n).replace(".", ",") : "");
const MES = (c: string) => {
  const t = nomeCompetencia(c);
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/** Título da folha: "Folha de novembro/2026" ou "13º salário de 2026 – 1ª parcela". */
export const tituloFolha = (f: { tipo: string; competencia: string }) =>
  f.tipo === "13-1" || f.tipo === "13-2"
    ? `13º salário de ${f.competencia.slice(0, 4)} – ${f.tipo === "13-1" ? "1ª" : "2ª"} parcela`
    : `Folha de ${nomeCompetencia(f.competencia)}`;

export interface FolhaLista {
  id: string;
  tipo: string;
  competencia: string;
  situacao: string;
  fechada_em: string | null;
  itens: number;
  liquido: number | null;
}

/** Tipo já selecionado no formulário. */
const tipoSugerido = (_comp: string): TipoFolha => "mensal";

export function telaFolhas(u: Usuario, emp: Empresa, folhas: FolhaLista[], sugerida: string, erro?: string) {
  const pode = permissoes(emp.papel).fecharFolha;
  return layout(
    "Folha do mês",
    html`${migalha(`/e/${emp.id}`, nomeEmpresa(emp))}<h1>Folha do mês</h1>
${erro ? html`<p class="aviso aviso--erro" role="alert">${erro}</p>` : ""}
${
  pode
    ? html`<div class="cartao"><form class="f" method="post" action="/e/${emp.id}/folha">
<label>O que pagar<select name="tipo">${(Object.keys(TIPOS_FOLHA) as TipoFolha[]).map((k) => html`<option value="${k}" ${k === tipoSugerido(sugerida) ? raw("selected") : ""}>${TIPOS_FOLHA[k]}</option>`)}</select></label>
<label>Mês da folha <small>(no 13º, vale o ano)</small><input type="month" name="competencia" value="${sugerida}" required></label>
<button class="botao botao--largo" type="submit">Abrir</button></form>
<p class="mini">A folha já vem com todos os funcionários e o salário de cada um. Você lança só o que muda no mês. No 13º, a média de horas extras e comissões vem das folhas fechadas do ano.</p></div>`
    : ""
}
<h2>Folhas</h2>
<ul class="lista">${
      folhas.length
        ? folhas.map(
            (f) => html`<li><a class="item" href="/e/${emp.id}/folha/${f.id}">${icone("lista")}<span class="item__t"><span class="item__n">${f.tipo === "mensal" ? MES(f.competencia) : tituloFolha(f).replace(" de 20", " 20").replace("13º salário", "13º")}</span>
<span class="item__s">${f.situacao === "fechada" ? `Fechada em ${dataBR(f.fechada_em)} · ${f.itens} ${f.itens === 1 ? "holerite" : "holerites"}` : "Em aberto"}</span></span>
${f.situacao === "fechada" ? html`<span class="item__v">${moeda(f.liquido)}</span>` : html`<span class="selo">Rascunho</span>`}</a></li>`,
          )
        : html`<li class="vazio">Nenhuma folha ainda.</li>`
    }</ul>`,
    { usuario: u },
  );
}

/** Valores do formulário de lançamentos a partir do que já foi salvo. */
function valoresLanc(lancs: Lancamento[]): Valores {
  const v: Valores = {};
  for (const l of lancs) {
    if (l.rubrica === "provento") {
      v.provento_desc = l.descricao ?? "";
      v.provento_valor = num(l.valor);
      v.provento_incide = l.incide === 0 ? "0" : "1";
    } else if (l.rubrica === "desconto") {
      v.desconto_desc = l.descricao ?? "";
      v.desconto_valor = num(l.valor);
    } else {
      const unidade = RUBRICAS[l.rubrica].unidade;
      v[l.rubrica] = num(unidade === "R$" ? l.valor : l.quantidade);
    }
  }
  return v;
}

const resumoLancs = (lancs: Lancamento[]) =>
  lancs
    .map((l) => {
      const r = RUBRICAS[l.rubrica];
      if (l.rubrica === "provento" || l.rubrica === "desconto") return `${l.descricao || r.nome}: ${moeda(l.valor)}`;
      return r.unidade === "R$" ? `${r.nome}: ${moeda(l.valor)}` : `${r.nome}: ${num(l.quantidade)} ${r.unidade === "dias" && l.quantidade === 1 ? "dia" : r.unidade}`;
    })
    .join(" · ");

function linhasHolerite(linhas: LinhaHolerite[]) {
  return html`<table class="tabela hol"><tbody>${linhas.map(
    (l) => html`<tr><td>${l.descricao}${l.referencia ? html` <span class="mini">${l.referencia}</span>` : ""}</td>
<td class="v">${l.vencimento ? moeda(l.vencimento) : ""}</td><td class="v d">${l.desconto ? `− ${moeda(l.desconto)}` : ""}</td></tr>`,
  )}</tbody></table>`;
}

function quadroResumo(r: ResumoFolha, regime: string) {
  const linha = (rot: string, v: number, forte = false) =>
    v ? html`<dt>${rot}</dt><dd>${forte ? html`<strong>${moeda(v)}</strong>` : moeda(v)}</dd>` : "";
  return html`<div class="cartao"><h2 style="margin-top:0">Resumo</h2><dl class="dados">
<dt>Funcionários</dt><dd>${r.funcionarios}</dd>
${linha("Total de vencimentos", r.totalVencimentos)}
${linha("Total de descontos", r.totalDescontos)}
${linha("Líquido a pagar", r.liquido, true)}
${linha("INSS descontado", r.inssEmpregados)}
${linha("IRRF descontado", r.irrf)}
${linha("FGTS do mês (8%)", r.fgts)}
${linha(regime === "mei" ? "INSS patronal (3%)" : "INSS patronal (20%)", r.inssPatronal)}
${linha("RAT ajustado", r.ratAjustado)}
${linha("Terceiros", r.terceiros)}
${linha("Pró-labore dos sócios", r.proLabore)}
${linha("INSS dos sócios (11%)", r.inssSocios)}
${linha("INSS patronal sobre pró-labore", r.inssPatronalSocios)}
${linha("Custo total da empresa", r.custoTotal, true)}
</dl>${r.avisos.map((a) => html`<p class="mini">${a}</p>`)}</div>`;
}

export interface LinhaFolhaTela {
  item: ItemFolha;
  lancs: Lancamento[];
}

export function telaFolha(
  u: Usuario,
  emp: Empresa,
  folha: { id: string; tipo: string; competencia: string; situacao: string; fechada_em: string | null; fechada_por_email: string | null },
  linhas: LinhaFolhaTela[],
  resumo: ResumoFolha,
  o: { aviso?: string; aberto?: string; socios?: { nome: string; liquido: number }[]; guias?: Guia[]; podeExportar?: boolean } = {},
) {
  const fechada = folha.situacao === "fechada";
  const pode = permissoes(emp.papel).lancarFolha && !fechada;
  const podeFechar = permissoes(emp.papel).fecharFolha && !fechada;
  const base = `/e/${emp.id}/folha/${folha.id}`;
  const e13 = folha.tipo !== "mensal";
  return layout(
    tituloFolha(folha),
    html`${migalha(`/e/${emp.id}/folha`, "Folhas")}<h1>${tituloFolha(folha)}</h1>
${o.aviso ? html`<p class="aviso aviso--ok" role="status">${o.aviso}</p>` : ""}
${
  fechada
    ? html`<p class="aviso">Folha fechada em ${dataBR(folha.fechada_em)}${folha.fechada_por_email ? ` por ${folha.fechada_por_email}` : ""}. Os valores ficam guardados como foram pagos.</p>`
    : e13
      ? html`<p class="mini">Toque no nome para conferir ou ajustar a média de variáveis${folha.tipo === "13-2" ? " e o valor pago na 1ª parcela" : ""}. Quem foi desligado no ano recebe o 13º na rescisão e não aparece aqui.</p>`
      : html`<p class="mini">Toque no nome para lançar horas extras, faltas, comissões e descontos do mês. O cálculo atualiza ao salvar.</p>`
}
<div class="acoes" style="margin-top:0"><a class="botao" href="${base}/holerites" target="_blank">${icone("lista")} ${e13 ? "Recibos para imprimir" : "Holerites para imprimir"}</a></div>
<h2>Funcionários</h2>
${
  linhas.length
    ? html`<ul class="lista">${linhas.map(({ item, lancs }) => {
        const f = item.funcionario;
        const r = item.resultado;
        const v = valoresLanc(lancs);
        return html`<li><details ${o.aberto === f.id ? raw("open") : ""} id="f-${f.id}"><summary class="item">
<span class="item__t"><span class="item__n">${f.nome}</span><span class="item__s">${f.cargo ?? "Sem cargo"}${e13 ? ` · ${item.dias}/12 avos` : item.dias < 30 ? ` · ${item.dias} dias` : ""}${lancs.length ? html` · <strong>${resumoLancs(lancs)}</strong>` : ""}</span></span>
<span class="item__v">${moeda(r.liquido)}</span></summary>
<div style="padding:0 1rem 1rem">
${linhasHolerite(r.linhas)}
<p class="mini">Vencimentos ${moeda(r.totalVencimentos)} · Descontos ${moeda(r.totalDescontos)} · FGTS ${moeda(r.fgts)}</p>
${item.avisos.map((a) => html`<p class="mini">• ${a}</p>`)}
${
  pode && e13
    ? html`<form class="f" method="post" action="${base}/lancar/${f.id}"><div class="grade">
${campo("media13", "Média de variáveis", v, undefined, { modo: "decimal", dica: "(R$ por mês; em branco = calcular das folhas fechadas)" })}
${folha.tipo === "13-2" ? campo("primeira13", "1ª parcela paga", v, undefined, { modo: "decimal", dica: "(R$; em branco = valor da folha da 1ª parcela)" }) : ""}
</div><button class="botao" type="submit">Salvar e recalcular</button></form>`
    : ""
}
${
  pode && !e13
    ? html`<form class="f" method="post" action="${base}/lancar/${f.id}"><div class="grade grade3">
${campo("he50", "Horas extras 50%", v, undefined, { modo: "decimal", dica: "(horas)" })}
${campo("he100", "Horas extras 100%", v, undefined, { modo: "decimal", dica: "(horas)" })}
${campo("noturnas", "Horas noturnas", v, undefined, { modo: "decimal", dica: "(horas)" })}
${campo("faltas", "Faltas", v, undefined, { modo: "numeric", dica: "(dias)" })}
${campo("dsr", "DSR perdidos", v, undefined, { modo: "numeric", dica: "(dias)" })}
${campo("comissoes", "Comissões", v, undefined, { modo: "decimal", dica: "(R$)" })}
</div>
<details><summary>Outros lançamentos</summary><div class="grade grade3" style="margin-top:.6rem">
${campo("adiantamento", "Adiantamento pago", v, undefined, { modo: "decimal", dica: "(R$, se diferente do cadastro)" })}
${campo("pensao", "Pensão alimentícia", v, undefined, { modo: "decimal", dica: "(R$)" })}
${campo("plano_saude", "Plano de saúde", v, undefined, { modo: "decimal", dica: "(R$)" })}
${campo("provento_desc", "Outro provento", v, undefined, { dica: "(descrição)" })}
${campo("provento_valor", "Valor do provento", v, undefined, { modo: "decimal", dica: "(R$)" })}
<label class="marcar"><input type="checkbox" name="provento_incide" value="1" ${v.provento_incide === "0" ? "" : raw("checked")}> Provento entra no INSS, IR e FGTS</label>
${campo("desconto_desc", "Outro desconto", v, undefined, { dica: "(descrição)" })}
${campo("desconto_valor", "Valor do desconto", v, undefined, { modo: "decimal", dica: "(R$)" })}
</div></details>
<button class="botao" type="submit">Salvar e recalcular</button></form>`
    : ""
}
<p class="mini"><a href="${base}/holerites?f=${f.id}" target="_blank">Ver ${e13 ? "recibo" : "holerite"} de ${f.nome.split(" ")[0]}</a></p>
</div></details></li>`;
      })}</ul>`
    : html`<div class="lista"><p class="vazio">Nenhum funcionário com vínculo neste mês.</p></div>`
}
${!e13 && o.socios?.length ? html`<h2>Pró-labore</h2><ul class="lista">${o.socios.map((s) => html`<li><div class="item"><span class="item__t"><span class="item__n">${s.nome}</span><span class="item__s">Sócio</span></span><span class="item__v">${moeda(s.liquido)}</span></div></li>`)}</ul>` : ""}
${quadroResumo(resumo, emp.regime)}
${
  o.guias?.length
    ? html`<h2>Guias e prazos</h2><ul class="lista">${o.guias.map(
        (g) => html`<li><div class="item"><span class="item__t"><span class="item__n">${g.nome}</span><span class="item__s">Vence em ${dataBR(g.vencimento)} · ${g.detalhe}</span></span>
<span class="item__v">${g.valor === null ? "—" : moeda(g.valor)}</span></div>${g.portal ? html`<div class="item__acao"><a class="botao botao--sec botao--peq" href="${g.portal.url}" target="_blank" rel="noopener">${g.portal.texto} ${icone("externo")}</a></div>` : ""}</li>`,
      )}</ul>${fechada ? html`<p class="mini">Você recebe um lembrete por e-mail 3 dias antes de cada vencimento.</p>` : html`<p class="mini">Valores da prévia. Feche a folha para receber lembretes por e-mail antes dos vencimentos.</p>`}`
    : ""
}
${o.podeExportar ? html`<p><a class="botao botao--sec" href="${base}/planilha.csv">Baixar planilha para o contador</a></p>` : ""}
${
  podeFechar
    ? html`<div class="acoes">
<form method="post" action="${base}/fechar" data-confirma="Fechar a folha? Depois de fechada, os valores não podem mais ser alterados."><button class="botao" type="submit">Fechar a folha</button></form>
<form method="post" action="${base}/excluir" data-confirma="Excluir este rascunho e os lançamentos?"><button class="botao botao--perigo" type="submit">Excluir rascunho</button></form></div>
<p class="mini">Feche a folha depois de pagar. Os valores ficam guardados como foram pagos, mesmo que o cadastro mude depois.</p>`
    : ""
}`,
    { usuario: u },
  );
}

// Holerites para imprimir ----------------------------------------------------

export interface DocImpressao {
  titulo: string;
  referencia: string;
  pessoa: { nome: string; cargo: string | null; admissao?: string | null; rotulo?: string };
  linhas: LinhaHolerite[];
  totalVencimentos: number;
  totalDescontos: number;
  liquido: number;
  bases: { rotulo: string; valor: string }[];
  declaracao: string;
  controle: string;
}

function via(emp: Empresa, d: DocImpressao, qual: string) {
  const vazias = Math.max(0, 9 - d.linhas.length);
  return html`<section class="via">
<header class="cab"><div><strong>${emp.razao_social}</strong><br>CNPJ ${mascararCNPJ(emp.cnpj)}</div><div class="dir"><strong>${d.titulo}</strong><br>${d.referencia}</div></header>
<div class="pes"><div><span>${d.pessoa.rotulo ?? "Funcionário"}</span><strong>${d.pessoa.nome}</strong></div><div><span>Cargo</span>${d.pessoa.cargo ?? "—"}</div>${d.pessoa.admissao ? html`<div><span>Admissão</span>${dataBR(d.pessoa.admissao)}</div>` : ""}</div>
<table class="lin"><thead><tr><th>Cód.</th><th>Descrição</th><th>Ref.</th><th class="v">Vencimentos</th><th class="v">Descontos</th></tr></thead><tbody>
${d.linhas.map((l) => html`<tr><td>${l.codigo}</td><td>${l.descricao}</td><td>${l.referencia}</td><td class="v">${l.vencimento ? moeda(l.vencimento).replace("R$", "").trim() : ""}</td><td class="v">${l.desconto ? moeda(l.desconto).replace("R$", "").trim() : ""}</td></tr>`)}
${Array.from({ length: vazias }, () => html`<tr class="vz"><td></td><td></td><td></td><td></td><td></td></tr>`)}
</tbody><tfoot><tr><td colspan="3">Totais</td><td class="v">${moeda(d.totalVencimentos)}</td><td class="v">${moeda(d.totalDescontos)}</td></tr>
<tr class="liq"><td colspan="3">Valor líquido</td><td colspan="2" class="v">${moeda(d.liquido)}</td></tr></tfoot></table>
<div class="bases">${d.bases.map((b) => html`<div><span>${b.rotulo}</span>${b.valor}</div>`)}</div>
<p class="decl">${d.declaracao}</p>
<div class="ass"><div>Data: ____/____/______</div><div class="linha">Assinatura</div></div>
<footer class="rod"><span>${qual}</span><span>Nº de controle ${d.controle} · Cálculo em Dia Empresas</span></footer>
</section>`;
}

export function telaHolerites(emp: Empresa, competencia: string, docs: DocImpressao[], umaPorFolha: boolean, base: string) {
  return html`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Holerites de ${nomeCompetencia(competencia)} · ${nomeEmpresa(emp)}</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#e9edf1;font:12px/1.35 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#111}
.barra{position:sticky;top:0;background:#1f3b7a;color:#fff;padding:.6rem 1rem;display:flex;gap:.6rem;align-items:center;flex-wrap:wrap;z-index:2}
.barra button,.barra a{background:#ffe27a;color:#1f3b7a;border:0;border-radius:8px;padding:.6rem 1rem;font:inherit;font-size:14px;font-weight:700;cursor:pointer;text-decoration:none}
.barra a.sec{background:transparent;color:#fff;border:1.5px solid #fff}
.pagina{background:#fff;width:210mm;min-height:297mm;margin:1rem auto;padding:8mm 10mm;box-shadow:0 1px 4px rgba(0,0,0,.15)}
.via{border:1px solid #333;padding:4mm;margin-bottom:5mm;page-break-inside:avoid}
.corte{border-top:1px dashed #666;margin:0 0 5mm;text-align:center;font-size:9px;color:#666}
.cab{display:flex;justify-content:space-between;gap:1rem;border-bottom:1px solid #333;padding-bottom:2mm}.cab .dir{text-align:right}
.pes{display:flex;gap:6mm;flex-wrap:wrap;padding:2mm 0;border-bottom:1px solid #999}.pes span,.bases span{display:block;font-size:9px;color:#555;text-transform:uppercase}
table.lin{width:100%;border-collapse:collapse;margin-top:2mm}.lin th,.lin td{border:1px solid #999;padding:1mm 1.5mm;text-align:left}.lin th{background:#f1f3f5;font-size:10px}
.lin .v{text-align:right;white-space:nowrap}.lin tr.vz td{height:4.2mm}.lin tfoot td{font-weight:700}.lin tr.liq td{background:#f1f3f5;font-size:13px}
.bases{display:flex;flex-wrap:wrap;gap:4mm;margin-top:2mm;padding:2mm 0;border-bottom:1px solid #999}
.decl{font-size:10px;margin:2mm 0}.ass{display:flex;justify-content:space-between;gap:1rem;margin-top:5mm}.ass .linha{border-top:1px solid #333;min-width:70mm;text-align:center;padding-top:1mm}
.rod{display:flex;justify-content:space-between;font-size:9px;color:#555;margin-top:2mm}
@media screen and (max-width:820px){.pagina{width:auto;min-height:0;margin:.5rem;padding:4mm}}
@media print{@page{size:A4;margin:8mm}body{background:#fff}.barra{display:none}.pagina{margin:0;padding:0;box-shadow:none;width:auto;min-height:0;page-break-after:always}.pagina:last-child{page-break-after:auto}}
</style></head><body>
<div class="barra"><button type="button" onclick="print()">Imprimir ou salvar PDF</button>
<a class="sec" href="${base}${umaPorFolha ? "" : "&vias=separadas"}">${umaPorFolha ? "Duas vias na mesma folha" : "Uma via por folha"}</a>
<span>${docs.length} ${docs.length === 1 ? "documento" : "documentos"} · ${nomeCompetencia(competencia)}</span></div>
${docs.map((d) =>
  umaPorFolha
    ? html`<div class="pagina">${via(emp, d, "Via da empresa")}</div><div class="pagina">${via(emp, d, "Via do funcionário")}</div>`
    : html`<div class="pagina">${via(emp, d, "Via da empresa")}<div class="corte">corte aqui</div>${via(emp, d, "Via do funcionário")}</div>`,
)}
</body></html>`;
}
