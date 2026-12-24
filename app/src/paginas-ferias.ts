// Telas do controle de férias.
import { html, raw } from "hono/html";
import type { DocumentoFolha } from "../../src/lib/trabalhista/recibos";
import type { Usuario } from "./acesso";
import { type Empresa, permissoes } from "./dados";
import type { Periodo, SituacaoPeriodo } from "./ferias";
import { feriadosNacionais } from "../../src/lib/trabalhista/holerite";

/** Feriados nacionais deste ano e dos dois seguintes, para a tela calcular a data de pagamento. */
const feriadosProximos = () => {
  const a = new Date().getUTCFullYear();
  return [a, a + 1, a + 2].flatMap(feriadosNacionais);
};
import { campo, dataBR, icone, layout, migalha, moeda, resumoErros } from "./paginas";
import { mascararCNPJ } from "../../src/lib/ui/documentos";

type Valores = Record<string, string | number | null | undefined>;

const SELO: Record<SituacaoPeriodo, [string, string]> = {
  vencida: ["Vencidas", "selo--vermelho"],
  atencao: ["Vencem em breve", "selo--amarelo"],
  "a-programar": ["A programar", ""],
  "em-aquisicao": ["Em aquisição", "selo--cinza"],
  quitado: ["Em dia", "selo--verde"],
};

export interface LinhaFerias {
  f: { id: string; nome: string; cargo: string | null; admissao: string };
  principal: Periodo | null;
}

export interface RegistroTela {
  id: string;
  nome: string;
  gozo_inicio: string | null;
  dias: number | null;
  abono_dias: number;
  liquido: number;
  pagamento: string | null;
  aviso_em: string | null;
  ciencia_em: string | null;
}

const somarDias = (iso: string, n: number) => {
  const x = new Date(`${iso}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};

type Cel = ReturnType<typeof html> | string;
interface Linha {
  busca: string;
  celulas: Cel[];
  /** Versão do celular: título, linha de apoio, valor à direita e ação. */
  titulo: Cel;
  sub: Cel;
  lado?: Cel;
  acao?: Cel;
}

const NUM = /^(Saldo|Dias|Líquido)$/;

/** Tabela no computador e lista no celular, com o mesmo conteúdo. */
function tabela(colunas: string[], linhas: Linha[], vazio: string) {
  if (!linhas.length) return html`<div class="lista"><p class="vazio">${vazio}</p></div>`;
  return html`<div class="tabela-func"><table class="tabela"><thead><tr>${colunas.map((c) => html`<th scope="col" class="${NUM.test(c) ? "num" : ""}">${c}</th>`)}</tr></thead><tbody>${linhas.map(
    (l) => html`<tr data-busca="${l.busca}">${l.celulas.map((c, i) => html`<td class="${NUM.test(colunas[i] ?? "") ? "num" : ""}">${c}</td>`)}</tr>`,
  )}</tbody></table></div>
<ul class="lista lista-func">${linhas.map(
    (l) => html`<li data-busca="${l.busca}"><div class="item"><span class="item__t"><span class="item__n">${l.titulo}</span><span class="item__s">${l.sub}</span></span>${l.lado ? html`<span class="item__v">${l.lado}</span>` : ""}</div>${l.acao ? html`<div class="item__acao">${l.acao}</div>` : ""}</li>`,
  )}</ul>`;
}

export function telaFerias(u: Usuario, emp: Empresa, linhas: LinhaFerias[], registros: RegistroTela[], hoje: string, aviso?: string) {
  const pode = permissoes(emp.papel).editarPessoas;
  const b = `/e/${emp.id}`;
  const busca = (n: string, extra = "") => `${n} ${extra}`.toLowerCase();
  const peso: Record<string, number> = { vencida: 0, atencao: 1, "a-programar": 2 };
  const precisam = linhas
    .filter((l) => l.principal && l.principal.situacao in peso)
    .sort((x, y) => peso[x.principal!.situacao] - peso[y.principal!.situacao] || x.principal!.limiteInicio.localeCompare(y.principal!.limiteInicio));
  const tranquilos = linhas
    .filter((l) => !l.principal || !(l.principal.situacao in peso))
    .sort((x, y) => (x.principal?.fim ?? "9").localeCompare(y.principal?.fim ?? "9"));
  const comFim = registros.filter((r) => r.gozo_inicio && r.dias).map((r) => ({ ...r, fim: somarDias(r.gozo_inicio!, r.dias! - 1) }));
  const programadas = comFim.filter((r) => r.fim >= hoje).sort((x, y) => x.gozo_inicio!.localeCompare(y.gozo_inicio!));
  const historico = comFim.filter((r) => r.fim < hoje);
  const btnProgramar = (id: string) => html`<a class="botao botao--sec botao--peq" href="${b}/ferias/novo?f=${id}">Programar</a>`;
  const excluir = (id: string) =>
    pode
      ? html`<form method="post" action="${b}/ferias/${id}/excluir" data-confirma="Excluir este registro de férias?" class="inline"><button class="link-perigo" type="submit">Excluir</button></form>`
      : "";
  const recibo = (id: string) => html`<a href="${b}/ferias/${id}/recibo" target="_blank">Recibo</a> ${excluir(id)}`;
  const docsProgramada = (r: RegistroTela) => html`<a href="${b}/ferias/${r.id}/aviso" target="_blank">Aviso</a> · <a href="${b}/ferias/${r.id}/recibo" target="_blank">Recibo</a> ${excluir(r.id)}`;
  const ciencia = (r: RegistroTela) =>
    r.ciencia_em
      ? html`<span class="selo selo--verde">Ciência ${dataBR(r.ciencia_em)}</span>`
      : pode
        ? html`<form method="post" action="${b}/ferias/${r.id}/ciencia" class="ciencia"><label><span class="sr">Data da ciência</span><input type="date" name="data" value="${hoje}" max="${hoje}" required></label><button class="botao botao--sec botao--peq" type="submit">Registrar ciência</button></form>`
        : html`<span class="selo selo--amarelo">Ciência pendente</span>`;
  const periodoCurto = (p: Periodo) => `${dataBR(p.inicio)} a ${dataBR(p.fim)}`;
  const selo = (p: Periodo) => html`<span class="selo ${SELO[p.situacao][1]}">${SELO[p.situacao][0]}</span>`;
  const emFerias = (r: { gozo_inicio: string | null; fim: string }) => r.gozo_inicio! <= hoje && r.fim >= hoje;
  const nomeCargo = (f: { nome: string; cargo: string | null }) => html`${f.nome}${f.cargo ? html`<br><span class="mini">${f.cargo}</span>` : ""}`;
  const diasTexto = (r: { dias: number | null; abono_dias: number }) => `${r.dias}${r.abono_dias ? ` + ${r.abono_dias} vendidos` : ""}`;
  return layout(
    "Férias",
    html`<h1>Férias</h1>
${aviso ? html`<p class="aviso aviso--ok" role="status">${aviso}</p>` : ""}
<nav class="abas" aria-label="Seções de férias">
<a class="aba" href="#precisam">Precisam de férias <span class="aba__n">${precisam.length}</span></a>
<a class="aba" href="#programadas">Programadas <span class="aba__n">${programadas.length}</span></a>
<a class="aba" href="#aquisicao">Em aquisição <span class="aba__n">${tranquilos.length}</span></a>
<a class="aba" href="#historico">Histórico <span class="aba__n">${historico.length}</span></a></nav>
${
  linhas.length > 5
    ? html`<label class="busca"><span class="sr">Buscar funcionário</span>${icone("lupa")}<input type="search" id="busca-func" placeholder="Buscar funcionário" autocomplete="off"></label><p class="mini" id="busca-vazio" hidden>Nenhum funcionário com esse nome.</p>`
    : ""
}

<section id="precisam"><h2>Precisam de férias</h2>
<p class="mini">Vencidas e as que precisam começar primeiro aparecem no topo.</p>
${tabela(
  ["Funcionário", "Período aquisitivo", "Saldo", "Começar até", "Situação", ""],
  precisam.map(({ f, principal }) => {
    const p = principal!;
    const prazo = p.situacao === "vencida" ? html`<strong class="txt-erro">prazo passou</strong>` : dataBR(p.limiteInicio);
    return {
      busca: busca(f.nome, f.cargo ?? ""),
      celulas: [nomeCargo(f), periodoCurto(p), `${p.saldo} dias`, prazo, selo(p), pode ? btnProgramar(f.id) : ""],
      titulo: f.nome,
      sub: html`${selo(p)} ${p.saldo} dias · ${p.situacao === "vencida" ? "prazo passou" : `começar até ${dataBR(p.limiteInicio)}`}`,
      acao: pode ? btnProgramar(f.id) : undefined,
    };
  }),
  "Ninguém precisa de férias agora.",
)}
${precisam.some((l) => l.principal!.situacao === "vencida") ? html`<p class="mini">Férias concedidas fora do prazo são pagas em dobro (CLT, art. 137).</p>` : ""}
</section>

<section id="programadas"><h2>Programadas e em andamento</h2>
${tabela(
  ["Funcionário", "Férias", "Dias", "Pagar até", "Líquido", "Ciência do aviso", ""],
  programadas.map((r) => {
    const nome = html`${r.nome}${emFerias(r) ? html` <span class="selo selo--verde">Em férias</span>` : ""}`;
    return {
      busca: busca(r.nome),
      celulas: [nome, `${dataBR(r.gozo_inicio)} a ${dataBR(r.fim)}`, diasTexto(r), r.pagamento ? dataBR(r.pagamento) : "—", moeda(r.liquido), ciencia(r), docsProgramada(r)],
      titulo: nome,
      sub: `${dataBR(r.gozo_inicio)} a ${dataBR(r.fim)} · ${diasTexto(r)} dias${r.pagamento ? ` · pagar até ${dataBR(r.pagamento)}` : ""}`,
      lado: moeda(r.liquido),
      acao: html`${ciencia(r)} ${docsProgramada(r)}`,
    };
  }),
  "Nenhuma férias programada.",
)}
${programadas.some((r) => !r.ciencia_em) ? html`<p class="mini">Imprima o aviso, peça a assinatura do funcionário e registre a data da ciência. O aviso deve ser dado com pelo menos 30 dias de antecedência (CLT, art. 135).</p>` : ""}
</section>

<section id="aquisicao"><details class="secao"><summary><h2>Em aquisição <span class="aba__n">${tranquilos.length}</span></h2></summary>
<p class="mini">Ainda não completaram 12 meses desde o último período, ou já tiraram todas as férias devidas.</p>
${tabela(
  ["Funcionário", "Situação"],
  tranquilos.map(({ f, principal: p }) => {
    const texto = p && p.situacao === "em-aquisicao" ? `Completa o período em ${dataBR(p.fim)}` : "Todos os períodos concedidos";
    return { busca: busca(f.nome, f.cargo ?? ""), celulas: [nomeCargo(f), texto], titulo: f.nome, sub: texto };
  }),
  "Nenhum funcionário nesta situação.",
)}</details></section>

<section id="historico"><details class="secao"><summary><h2>Histórico <span class="aba__n">${historico.length}</span></h2></summary>
${tabela(
  ["Funcionário", "Férias", "Dias", "Líquido", ""],
  historico.map((r) => ({
    busca: busca(r.nome),
    celulas: [r.nome, `${dataBR(r.gozo_inicio)} a ${dataBR(r.fim)}`, diasTexto(r), moeda(r.liquido), recibo(r.id)],
    titulo: r.nome,
    sub: `${dataBR(r.gozo_inicio)} a ${dataBR(r.fim)} · ${diasTexto(r)} dias`,
    lado: moeda(r.liquido),
    acao: recibo(r.id),
  })),
  "Nenhuma férias concluída ainda.",
)}</details></section>
<p class="mini">O prazo considera 30 dias por período. Faltas injustificadas no período aquisitivo podem reduzir os dias (CLT, art. 130).</p>
<script>${raw(`(function(){var b=document.getElementById("busca-func");if(!b)return;var v=document.getElementById("busca-vazio");
var tira=function(s){return s.toLowerCase().normalize("NFD").replace(/[\\u0300-\\u036f]/g,"")};
b.addEventListener("input",function(){var q=tira(b.value.trim()),n=0;if(q)document.querySelectorAll("details.secao").forEach(function(d){d.open=true});
document.querySelectorAll("[data-busca]").forEach(function(e){var ok=!q||tira(e.dataset.busca).indexOf(q)>=0;e.hidden=!ok;if(ok)n++});v.hidden=n>0})})();`)}</script>`,
    { usuario: u },
  );
}

export function telaNovaFerias(
  u: Usuario,
  emp: Empresa,
  f: { id: string; nome: string },
  abertos: Periodo[],
  v: Valores,
  erros: Record<string, string> | undefined,
  previa?: { doc: DocumentoFolha; avisos: string[] },
) {
  const sel = String(v.aquisitivo ?? abertos[0]?.inicio ?? "");
  return layout(
    `Férias de ${f.nome}`,
    html`${migalha(`/e/${emp.id}/ferias`, "Férias")}<h1>Férias de ${f.nome}</h1>${resumoErros(erros)}
<form class="f" method="post" action="/e/${emp.id}/ferias/novo?f=${f.id}"><div class="grade">
<label class="cheia">Período aquisitivo<select name="aquisitivo">${abertos.map(
      (p) => html`<option value="${p.inicio}" ${p.inicio === sel ? raw("selected") : ""}>${dataBR(p.inicio)} a ${dataBR(p.fim)} · ${p.saldo} dias · começar até ${dataBR(p.limiteInicio)}</option>`,
    )}</select></label>
${campo("inicio", "Início das férias", v, erros, { tipo: "date", obrig: true })}
${campo("dias", "Dias de descanso", { ...v, dias: v.dias ?? 30 }, erros, { modo: "numeric", obrig: true })}
${campo("pagamento", "Data do pagamento", v, erros, { tipo: "date", dica: "(2 dias úteis antes do início; preenchida sozinha)" })}
<input type="hidden" name="pagamento_auto" value="${v.pagamento_auto === "0" ? "0" : "1"}">
${campo("aviso", "Data do aviso ao funcionário", v, erros, { tipo: "date", dica: "(pelo menos 30 dias antes do início)" })}
${campo("media", "Média de variáveis", v, erros, { modo: "decimal", dica: "(R$ por mês; vem das folhas fechadas)" })}
<label class="marcar cheia"><input type="checkbox" name="vender" value="1" ${v.vender ? raw("checked") : ""}> Vender 10 dias (abono pecuniário)</label>
${erros?.vender ? html`<span class="erro">${erros.vender}</span>` : ""}
<label class="marcar cheia"><input type="checkbox" name="adiantar13" value="1" ${v.adiantar13 ? raw("checked") : ""}> Adiantar a 1ª parcela do 13º</label>
</div>
<div class="acoes"><button class="botao botao--sec" type="submit" name="acao" value="previa">Calcular</button>
${previa ? html`<button class="botao" type="submit" name="acao" value="salvar">Registrar férias</button>` : ""}</div></form>
${
  previa
    ? html`<div class="cartao" style="margin-top:1rem"><h2 style="margin-top:0">${previa.doc.titulo}</h2><p class="mini">${previa.doc.referencia}</p>
<table class="tabela hol"><tbody>${previa.doc.linhas.map(
        (l) => html`<tr><td>${l.descricao}${l.referencia ? html` <span class="mini">${l.referencia}</span>` : ""}</td><td class="v">${l.vencimento ? moeda(l.vencimento) : ""}</td><td class="v d">${l.desconto ? `− ${moeda(l.desconto)}` : ""}</td></tr>`,
      )}</tbody></table>
<dl class="dados"><dt>Líquido</dt><dd>${moeda(previa.doc.liquido)}</dd></dl>
${[...previa.avisos, ...previa.doc.avisos].map((a) => html`<p class="mini">• ${a}</p>`)}</div>`
    : html`<p class="mini">Toque em <strong>Calcular</strong> para ver o recibo antes de registrar.</p>`
}
<p class="mini">${icone("lista")} Depois de registrar, as férias entram no controle e o recibo fica disponível para imprimir.</p>
<script>${raw(`(function(){var F=${JSON.stringify(feriadosProximos())},i=document.querySelector('input[name="inicio"]'),p=document.querySelector('input[name="pagamento"]');if(!i||!p)return;
var a=document.querySelector('input[name="pagamento_auto"]'),mexeu=!!a&&a.value==="0";p.addEventListener("input",function(){mexeu=true;if(a)a.value="0"});
function util(s){var w=new Date(s+"T12:00:00Z").getUTCDay();return w!==0&&w!==6&&F.indexOf(s)<0}
function antes(s){var t=new Date(s+"T12:00:00Z").getTime(),n=0,x;while(n<2){t-=864e5;x=new Date(t).toISOString().slice(0,10);if(util(x))n++}return x}
function atual(){if(!mexeu&&/^\\d{4}-\\d{2}-\\d{2}$/.test(i.value))p.value=antes(i.value)}i.addEventListener("change",atual);i.addEventListener("input",atual)})();`)}</script>`,
    { usuario: u },
  );
}

export interface DadosAviso {
  nome: string;
  cargo: string | null;
  aquisitivo_inicio: string;
  aquisitivo_fim: string;
  gozo_inicio: string;
  dias: number;
  abono_dias: number;
  pagamento: string | null;
  aviso_em: string | null;
  ciencia_em: string | null;
}

/** Aviso de férias para imprimir e colher a assinatura do funcionário (CLT, art. 135). */
export function telaAvisoFerias(emp: Empresa, a: DadosAviso, cidade: string) {
  const fim = somarDias(a.gozo_inicio, a.dias - 1);
  const retorno = somarDias(a.gozo_inicio, a.dias);
  const data = a.aviso_em ?? new Date().toISOString().slice(0, 10);
  const via = (rotulo: string) => html`<section class="via"><p class="rot">${rotulo}</p>
<h1>Aviso de férias</h1>
<p><strong>${emp.razao_social}</strong>, CNPJ ${mascararCNPJ(emp.cnpj)}</p>
<p>Ao(à) funcionário(a) <strong>${a.nome}</strong>${a.cargo ? `, ${a.cargo}` : ""}.</p>
<p>Comunicamos, nos termos do art. 135 da CLT, que suas férias referentes ao período aquisitivo de ${dataBR(a.aquisitivo_inicio)} a ${dataBR(a.aquisitivo_fim)} serão concedidas conforme abaixo:</p>
<table><tbody>
<tr><th>Início</th><td>${dataBR(a.gozo_inicio)}</td></tr>
<tr><th>Término</th><td>${dataBR(fim)}</td></tr>
<tr><th>Dias de descanso</th><td>${a.dias}</td></tr>
${a.abono_dias ? html`<tr><th>Dias vendidos (abono)</th><td>${a.abono_dias}</td></tr>` : ""}
<tr><th>Retorno ao trabalho</th><td>${dataBR(retorno)}</td></tr>
${a.pagamento ? html`<tr><th>Pagamento até</th><td>${dataBR(a.pagamento)}</td></tr>` : ""}
</tbody></table>
<p>${cidade}${cidade ? ", " : ""}${dataBR(data)}.</p>
<div class="ass"><div class="linha">${emp.razao_social}</div><div class="linha">Ciente em ____/____/______<br>${a.nome}</div></div></section>`;
  return html`<!doctype html>
<!--
ESTE SITE É DEDICADO A NOSSO SENHOR JESUS CRISTO NOSSO REI E REDENTOR
E É PROTEGIDO PELO PRÍNCIPE DAS MILICIAS CELESTES SÃO MIGUEL ARCANJO

São Miguel Arcanjo, defendei-nos no combate.
Sede o nosso refúgio contra as maldades e ciladas do demônio.
Que Deus manifeste o seu poder sobre ele. Eis a nossa humilde súplica.
E vós, Príncipe da Milícia Celeste, com o poder que Deus vos conferiu,
precipitai no inferno Satanás e os outros espíritos malignos,
que andam pelo mundo tentando as almas. Amém.
-->
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Aviso de férias · ${a.nome}</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#e9edf1;font:14px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#111}
.barra{position:sticky;top:0;background:#1f3b7a;color:#fff;padding:.6rem 1rem;display:flex;gap:.6rem;align-items:center;flex-wrap:wrap}
.barra button{background:#ffe27a;color:#1f3b7a;border:0;border-radius:8px;padding:.6rem 1rem;font:inherit;font-weight:700;cursor:pointer}
.pagina{background:#fff;width:210mm;min-height:297mm;margin:1rem auto;padding:12mm 14mm;box-shadow:0 1px 4px rgba(0,0,0,.15)}
.via{border:1px solid #333;padding:6mm;margin-bottom:6mm;page-break-inside:avoid}.rot{margin:0;font-size:11px;color:#555;text-align:right}
h1{font-size:18px;margin:0 0 3mm}table{border-collapse:collapse;margin:2mm 0}th,td{border:1px solid #999;padding:1mm 3mm;text-align:left}th{background:#f1f3f5;font-weight:600}
.ass{display:flex;justify-content:space-between;gap:1rem;margin-top:12mm}.ass .linha{border-top:1px solid #333;min-width:70mm;text-align:center;padding-top:1mm;font-size:12px}
.corte{border-top:1px dashed #666;margin:0 0 6mm;text-align:center;font-size:10px;color:#666}
@media screen and (max-width:820px){.pagina{width:auto;min-height:0;margin:.5rem;padding:4mm}.ass{flex-direction:column;gap:12mm}}
@media print{@page{size:A4;margin:10mm}body{background:#fff}.barra{display:none}.pagina{margin:0;padding:0;box-shadow:none;width:auto;min-height:0}}
</style></head><body>
<div class="barra"><button type="button" onclick="print()">Imprimir ou salvar PDF</button><span>Duas vias: uma fica com a empresa, assinada pelo funcionário.</span></div>
<div class="pagina">${via("Via da empresa")}<div class="corte">corte aqui</div>${via("Via do funcionário")}</div>
</body></html>`;
}
