import { html } from "hono/html";
import type { Usuario } from "./acesso";
import type { Empresa, Funcionario } from "./dados";
import { campo, dataBR, escolha, layout, migalha, moeda, resumoErros } from "./paginas";
import { mascararCNPJ } from "../../src/lib/ui/documentos";
import { type CalculoRescisao, type FuncionarioRescisao, MOTIVOS_DESLIGAMENTO } from "./rescisao";

type Valores = Record<string, string | undefined>;
type Erros = Record<string, string> | undefined;

const AVISO_ROTULO: [string, string][] = [
  ["indenizado", "Indenizado (não trabalha o aviso)"],
  ["trabalhado", "Trabalhado (o último dia é o fim do aviso)"],
  ["dispensado", "Pedido de demissão: empresa dispensou o aviso"],
  ["nao_cumprido", "Pedido de demissão: não cumprido (desconto)"],
];
const nomeMotivo = (m: string) => MOTIVOS_DESLIGAMENTO.find(([k]) => k === m)?.[1] ?? m;
const nomeAviso = (a: string | undefined) => AVISO_ROTULO.find(([k]) => k === a)?.[1] ?? "Sem aviso prévio";

function tabelaVerbas(c: CalculoRescisao) {
  const r = c.resultado;
  return html`<div class="rolar"><table class="verbas"><thead><tr><th>Verba</th><th class="num">Valor</th></tr></thead><tbody>
${r.proventos.map((l) => html`<tr><td>${l.rotulo}<small class="memoria">${l.memoria}${l.base ? ` · ${l.base}` : ""}</small></td><td class="num">${moeda(l.valor)}</td></tr>`)}
<tr class="soma"><td>Total de proventos</td><td class="num">${moeda(r.totalProventos)}</td></tr>
${r.descontos.map((l) => html`<tr><td>${l.rotulo}<small class="memoria">${l.memoria}</small></td><td class="num">− ${moeda(l.valor)}</td></tr>`)}
<tr class="soma"><td>Total de descontos</td><td class="num">− ${moeda(r.totalDescontos)}</td></tr>
<tr class="soma soma--liq"><td>Líquido a pagar</td><td class="num">${moeda(r.liquido)}</td></tr>
</tbody></table></div>`;
}

function resumoCalculo(c: CalculoRescisao) {
  const r = c.resultado;
  const fg = r.fgts;
  return html`<div class="cartao destaque-resc">
<p class="resc-liq"><span>Líquido a pagar ao funcionário</span><strong>${moeda(r.liquido)}</strong></p>
<p class="resc-liq resc-custo"><span>Custo total para a empresa</span><strong>${moeda(c.custoTotal)}</strong></p>
<p class="mini">Líquido ao funcionário + FGTS com multa + INSS${c.inssPatronal ? " (funcionário e empresa)" : ""} + IRRF retido. Adiantamentos já pagos não entram de novo.</p>
<p class="resc-prazo">Pagar e entregar os documentos até <strong>${dataBR(c.pagamento)}</strong> <small>(10 dias corridos após o último dia trabalhado; antecipado se cair em dia sem expediente bancário — CLT, art. 477, § 6º)</small></p>
</div>
${tabelaVerbas(c)}
<h3>FGTS</h3>
<dl class="dados">
<dt>Depósito sobre a rescisão</dt><dd>${moeda(fg.depositoRescisao)}</dd>
<dt>Saldo para fins rescisórios ${fg.saldoEstimado ? "(estimado)" : "(informado)"}</dt><dd>${moeda(fg.saldo)}</dd>
${fg.multa ? html`<dt>Multa de ${Math.round(fg.percentualMulta * 100)}%</dt><dd>${moeda(fg.multa)}</dd>` : ""}
<dt>Saque pelo funcionário</dt><dd>${fg.saque === "nao" ? "Não pode sacar" : fg.saque === "80%" ? `80% do saldo + multa (${moeda(fg.valorSaque)})` : `Saldo${fg.multa ? " + multa" : ""} (${moeda(fg.valorSaque)})`}</dd>
<dt>Seguro-desemprego</dt><dd>${r.seguroDesemprego ? "Tem direito, se cumprir os requisitos" : "Não tem direito"}</dd>
</dl>
<h3>Guias e vencimentos</h3>
<ul class="lista lista--quebra">${c.guias.map(
    (g) => html`<li><div class="item"><span class="item__t"><span class="item__n">${g.nome}</span><span class="item__s">Vence em ${dataBR(g.vencimento)} · ${g.detalhe}${g.portal ? html` <a href="${g.portal.url}" target="_blank" rel="noopener">${g.portal.texto}</a>` : ""}</span></span><span class="item__v">${moeda(g.valor)}</span></div></li>`,
  )}
<li><div class="item"><span class="item__t"><span class="item__n">Desligamento no eSocial (S-2299)</span><span class="item__s">Enviar até o 10º dia após o desligamento. É ele que gera a guia do FGTS rescisório.</span></span></div></li></ul>
${c.avisos.length ? html`<ul class="avisos">${c.avisos.map((a) => html`<li>${a}</li>`)}</ul>` : ""}`;
}

export function telaRescisao(
  u: Usuario,
  emp: Empresa,
  f: Funcionario,
  v: Valores,
  erros: Erros,
  calc: CalculoRescisao | null,
  o: { ferias: { dias: number; dobro: boolean }[]; salvo?: boolean; aviso?: string },
) {
  const base = `/e/${emp.id}/funcionarios/${f.id}`;
  return layout(
    `Rescisão de ${f.nome}`,
    html`${migalha(base, f.nome)}<h1>Rescisão de ${f.nome}</h1>
${o.aviso ? html`<p class="aviso aviso--ok" role="status">${o.aviso}</p>` : ""}
<p class="mini">O cálculo usa o salário e os adicionais do cadastro, as férias registradas no app e a 1ª parcela do 13º da folha fechada. Confira os campos e toque em Calcular.</p>
${resumoErros(erros)}
<form class="f" method="post" action="${base}/rescisao"><div class="grade">
${campo("desligamento", "Último dia trabalhado", v, erros, { tipo: "date", obrig: true, dica: "(no aviso trabalhado, o último dia do aviso)" })}
${escolha("motivo", "Motivo", MOTIVOS_DESLIGAMENTO.map(([k, t]) => [k, t]), v)}
${escolha("aviso", "Aviso prévio", AVISO_ROTULO, v, { dica: "(não se aplica à justa causa e ao fim de contrato)" })}
${campo("media", "Média mensal de horas extras e comissões", v, erros, { modo: "decimal", dica: "(últimos 12 meses de folhas fechadas)" })}
${campo("extras", "Horas extras, comissões e outros valores do mês", v, erros, { modo: "decimal", dica: "(o que seria lançado na folha deste mês)" })}
${campo("adiantamento", "Adiantamento salarial já pago no mês", v, erros, { modo: "decimal" })}
${campo("adiantamento13", "1ª parcela do 13º já paga neste ano", v, erros, { modo: "decimal" })}
${campo("saldo_fgts", "Saldo do FGTS para fins rescisórios", v, erros, { modo: "decimal", dica: "(consulte no FGTS Digital; vazio: o app estima pelas folhas e salários)" })}
${campo("outros_desc", "Outros descontos", v, erros, { modo: "decimal", dica: "(vale-transporte, faltas etc.)" })}
</div>
<p class="mini">Férias vencidas que entram no cálculo: ${
      o.ferias.length
        ? o.ferias.map((x) => `${x.dias} dias${x.dobro ? " em dobro (período concessivo terminou)" : ""}`).join("; ")
        : "nenhuma (o período atual entra como férias proporcionais)"
    }.</p>
<div class="acoes"><button class="botao ${calc ? "botao--sec" : ""}" type="submit" name="acao" value="calcular">${calc ? "Recalcular" : "Calcular"}</button>
${calc ? html`<button class="botao" type="submit" name="acao" value="salvar" data-confirma="Registrar o desligamento de ${f.nome} com esta rescisão?">${o.salvo ? "Salvar o novo cálculo" : "Confirmar desligamento"}</button>` : ""}</div>
</form>
${calc ? html`<h2>Resultado</h2>${resumoCalculo(calc)}` : ""}`,
    { usuario: u },
  );
}

export interface RescisaoSalva {
  funcionario: FuncionarioRescisao;
  calculo: CalculoRescisao;
  ferias?: { dias: number; dobro: boolean }[];
}

/** Demonstrativo da rescisão para imprimir e colher a assinatura. */
export function telaReciboRescisao(emp: Empresa, s: RescisaoSalva) {
  const c = s.calculo;
  const f = s.funcionario;
  const r = c.resultado;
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
<meta name="robots" content="noindex"><title>Rescisão · ${f.nome}</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#e9edf1;font:13px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#111}
.barra{position:sticky;top:0;background:#1f3b7a;color:#fff;padding:.6rem 1rem;display:flex;gap:.6rem;align-items:center;flex-wrap:wrap}
.barra button{background:#ffe27a;color:#1f3b7a;border:0;border-radius:8px;padding:.6rem 1rem;font:inherit;font-weight:700;cursor:pointer}
.pagina{background:#fff;width:210mm;min-height:297mm;margin:1rem auto;padding:12mm 14mm;box-shadow:0 1px 4px rgba(0,0,0,.15)}
h1{font-size:17px;margin:0 0 2mm}h2{font-size:13px;margin:5mm 0 1mm}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:1mm 2mm;text-align:left;vertical-align:top}th{background:#f1f3f5;font-weight:600}
td.num,th.num{text-align:right;white-space:nowrap}tr.tot td{font-weight:700;background:#f7f8fa}
.cab{display:grid;grid-template-columns:1fr 1fr;gap:0}.cab td{width:50%}
.ass{display:flex;justify-content:space-between;gap:1rem;margin-top:14mm}.ass div{border-top:1px solid #333;min-width:70mm;text-align:center;padding-top:1mm;font-size:12px}
.nota{font-size:11px;color:#444;margin-top:4mm}
@media screen and (max-width:820px){.pagina{width:auto;min-height:0;margin:.5rem;padding:4mm}.ass{flex-direction:column;gap:12mm}}
@media print{@page{size:A4;margin:10mm}body{background:#fff}.barra{display:none}.pagina{margin:0;padding:0;box-shadow:none;width:auto;min-height:0}}
</style></head><body>
<div class="barra"><button type="button" onclick="print()">Imprimir ou salvar PDF</button><span>Pagar até ${dataBR(c.pagamento)}.</span></div>
<div class="pagina">
<h1>Demonstrativo de rescisão do contrato de trabalho</h1>
<table><tbody>
<tr><th>Empresa</th><td>${emp.razao_social} · CNPJ ${mascararCNPJ(emp.cnpj)}</td></tr>
<tr><th>Funcionário</th><td>${f.nome}${f.cargo ? ` · ${f.cargo}` : ""}</td></tr>
<tr><th>Admissão</th><td>${dataBR(f.admissao)}</td></tr>
<tr><th>Último dia trabalhado</th><td>${dataBR(c.dados.desligamento)}${r.info.diasAvisoProjetados ? ` · com a projeção do aviso: ${dataBR(r.info.dataProjetada)}` : ""}</td></tr>
<tr><th>Motivo</th><td>${nomeMotivo(c.dados.motivo)}</td></tr>
<tr><th>Aviso prévio</th><td>${c.dados.motivo === "justa-causa" || c.dados.motivo === "fim-contrato" ? "Não se aplica" : `${nomeAviso(c.dados.aviso)} · ${r.info.diasAviso} dias`}</td></tr>
<tr><th>Remuneração de referência</th><td>${moeda(r.info.remuneracao)}</td></tr>
</tbody></table>
<h2>Verbas</h2>
<table><thead><tr><th>Descrição</th><th class="num">Proventos</th><th class="num">Descontos</th></tr></thead><tbody>
${r.proventos.map((l) => html`<tr><td>${l.rotulo}</td><td class="num">${moeda(l.valor)}</td><td></td></tr>`)}
${r.descontos.map((l) => html`<tr><td>${l.rotulo}</td><td></td><td class="num">${moeda(l.valor)}</td></tr>`)}
<tr class="tot"><td>Totais</td><td class="num">${moeda(r.totalProventos)}</td><td class="num">${moeda(r.totalDescontos)}</td></tr>
<tr class="tot"><td>Líquido a receber</td><td class="num" colspan="2">${moeda(r.liquido)}</td></tr>
</tbody></table>
<h2>FGTS</h2>
<table><tbody>
<tr><th>Depósito sobre a rescisão</th><td class="num">${moeda(r.fgts.depositoRescisao)}</td></tr>
${r.fgts.multa ? html`<tr><th>Multa de ${Math.round(r.fgts.percentualMulta * 100)}%${r.fgts.saldoEstimado ? " (sobre saldo estimado)" : ""}</th><td class="num">${moeda(r.fgts.multa)}</td></tr>` : ""}
<tr><th>Saque</th><td>${r.fgts.saque === "nao" ? "Sem direito a saque" : r.fgts.saque === "80%" ? "Até 80% do saldo + multa" : "Saldo integral" + (r.fgts.multa ? " + multa" : "")}</td></tr>
</tbody></table>
<p>Recebi a importância líquida de <strong>${moeda(r.liquido)}</strong> referente às verbas acima.</p>
<p>Data do pagamento: ____/____/______</p>
<div class="ass"><div>${emp.razao_social}</div><div>${f.nome}</div></div>
<p class="nota">Demonstrativo de conferência gerado pelo Cálculo em Dia Empresas. Não substitui o TRCT no modelo oficial nem o envio do desligamento ao eSocial (S-2299). Prazo para pagar as verbas e entregar os documentos: 10 dias corridos após o término do contrato (CLT, art. 477, § 6º); o atraso gera multa de um salário (art. 477, § 8º).</p>
</div></body></html>`;
}

