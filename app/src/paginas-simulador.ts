// Tela do simulador da transição da 6x1 com a equipe toda.
import { html } from "hono/html";
import { formatarHoras } from "../../src/lib/jornada/nova-jornada";
import type { Usuario } from "./acesso";
import type { Empresa } from "./dados";
import { layout, migalha, moeda, nomeEmpresa } from "./paginas";
import type { FaseSimulador, ResultadoSimulador } from "./simulador6x1";

const ESCALA: Record<string, string> = { "6x1": "6x1", "5x2": "5x2", "12x36": "12x36", outra: "Outra" };
const pct = (f: number) => `${(f * 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}%`;
const horas = (h: number) => h.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

function cartaoFase(titulo: string, f: FaseSimulador) {
  if (!f.afetados)
    return html`<div class="cartao"><strong>${titulo}</strong><p class="mini">Nenhum funcionário perde horas nesta fase.</p></div>`;
  const maisBarato = f.horaExtraMes <= f.contratarMes ? "hora extra" : "contratar";
  return html`<div class="cartao"><strong>${titulo}</strong>
<p class="mini">${f.afetados} ${f.afetados === 1 ? "funcionário perde" : "funcionários perdem"} ${horas(f.horasMes)} horas por mês, o equivalente a ${f.pessoasEquivalentes.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} pessoa(s).</p>
<dl class="dados">
<dt>Cobrir com hora extra</dt><dd>${moeda(f.horaExtraMes)}/mês</dd>
<dt>Contratar ${f.contratacoes} ${f.contratacoes === 1 ? "pessoa" : "pessoas"}</dt><dd>${moeda(f.contratarMes)}/mês</dd>
</dl>
<p class="mini">Menor custo mensal nesta fase: <strong>${maisBarato}</strong>. Hora extra habitual tem limite de 2 horas por dia e pesa nas férias, no 13º e na rescisão.</p></div>`;
}

export function telaSimulador(u: Usuario, emp: Empresa, r: ResultadoSimulador) {
  return layout(
    "Transição da 6x1",
    html`${migalha(`/e/${emp.id}`, nomeEmpresa(emp))}<h1>Transição da 6x1 na sua equipe</h1>
<p>Calculado com o salário, a jornada e a escala de cada funcionário ativo. O salário não pode ser reduzido: as horas que deixam de ser trabalhadas viram custo de hora extra ou de contratação.</p>
${r.avisos.map((a) => html`<p class="aviso">${a}</p>`)}
${
  r.linhas.length
    ? html`<div class="planos">
${
  r.transicao.horasMes === r.final.horasMes && r.transicao.horaExtraMes === r.final.horaExtraMes
    ? cartaoFase("A partir de 16/12/2026", r.final)
    : html`${cartaoFase("De 16/12/2026 a 15/12/2027", r.transicao)}${cartaoFase("A partir de 16/12/2027 (40 horas)", r.final)}`
}
<div class="cartao plano"><strong>Folha de hoje com encargos</strong><span class="preco">${moeda(r.folhaMes)}<small>/mês</small></span>
<p class="mini">Encargos usados: ${pct(r.encargos)} (FGTS, INSS da empresa conforme o regime e provisão de 13º e férias).</p></div>
</div>
<h2>Funcionário por funcionário</h2>
<ul class="lista">${r.linhas.map(
  (l) => html`<li><a class="item" href="/e/${emp.id}/funcionarios/${l.id}"><span class="item__t"><span class="item__n">${l.nome}</span>
<span class="item__l">${l.cargo ? `${l.cargo} · ` : ""}Escala ${ESCALA[l.escala] ?? l.escala} · ${formatarHoras(l.jornadaHoje)} hoje → ${formatarHoras(l.jornada2026)} em dez/2026 → ${formatarHoras(l.jornada2027)} em dez/2027</span>
${l.horasMes2027 > 0 ? html`<span class="item__l">${horas(l.horasMes2027)} horas a menos por mês · hora de ${moeda(l.valorHoraHoje ?? 0)} para ${moeda(l.valorHora2027 ?? 0)}</span>` : ""}
${l.avisos.map((a) => html`<span class="item__l">${a}</span>`)}</span>
<span class="item__v">${l.horaExtra2027 > 0 ? html`${moeda(l.horaExtra2027)}<br><span class="mini">hora extra/mês</span>` : "—"}</span></a></li>`,
)}</ul>
<p class="mini">Hora extra a 50%, com reflexo no descanso remunerado e encargos. A jornada e a escala vêm do cadastro de cada funcionário; ${emp.acordo_42h ? "a empresa informou acordo coletivo para 42 horas" : "sem acordo coletivo para 42 horas informado nos dados da empresa"}. É uma estimativa para planejar: confira os valores com o seu contador.</p>
<div class="acoes"><a class="botao" href="/e/${emp.id}/escalas/nova">Montar a escala 5x2</a><a class="botao botao--sec" href="/e/${emp.id}/dados">Dados da empresa</a></div>`
    : html`<div class="lista"><p class="vazio">Cadastre os funcionários para ver o impacto na sua equipe.</p></div>
<a class="botao" href="/e/${emp.id}/funcionarios/novo">Adicionar funcionário</a>`
}`,
    { usuario: u },
  );
}
