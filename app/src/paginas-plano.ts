// Tela de planos e assinatura da empresa.
import { html } from "hono/html";
import type { Usuario } from "./acesso";
import { valorDoPlano } from "./cobranca";
import { type Empresa, PLANOS, type Plano } from "./dados";
import { dataBR, layout, migalha, moeda, nomeEmpresa } from "./paginas";

const PAGOS = ["essencial", "profissional", "negocio"] as const;
const DESCRICAO: Record<string, { faixa: string; itens: string[] }> = {
  essencial: { faixa: "Até 10 funcionários", itens: ["Folha, holerites, férias e 13º", "Escalas e folha de ponto", "Você e mais 1 pessoa com acesso (o contador, por exemplo)"] },
  profissional: {
    faixa: "Até 20 funcionários",
    itens: ["Tudo do Essencial", "Até 5 pessoas com acesso, cada uma com o seu papel", "Planilha da folha para o contador"],
  },
  negocio: {
    faixa: "Até 40 funcionários; R$ 5 por funcionário a mais",
    itens: ["Tudo do Profissional", "Acessos sem limite", "Simulador da transição da 6x1 com a equipe toda", "Histórico de quem acessou e alterou"],
  },
};

export function telaPlano(u: Usuario, emp: Empresa, ativos: number, o: { aviso?: string; erro?: string; dono: boolean }) {
  const assinou = emp.situacao === "ativa" || emp.situacao === "atrasada";
  const expirou = emp.situacao === "expirada" || emp.situacao === "cancelada";
  const agendada = emp.situacao === "teste" && !!emp.asaas_assinatura;
  const cancelando = assinou && !!emp.cancelada_em;
  const podeEscolher = !cancelando && o.dono;
  const escolhido = (emp.asaas_plano as Plano | null) ?? null;
  return layout(
    "Plano",
    html`${migalha(`/e/${emp.id}`, nomeEmpresa(emp))}<h1>Plano</h1>
${o.aviso ? html`<p class="aviso aviso--ok" role="status">${o.aviso}</p>` : ""}${o.erro ? html`<p class="aviso aviso--erro" role="alert">${o.erro}</p>` : ""}
${emp.situacao === "atrasada" ? html`<p class="aviso aviso--erro">O último pagamento não foi confirmado. Pague a fatura em aberto para não perder o acesso.</p>` : ""}
${expirou ? html`<p class="aviso">${emp.situacao === "cancelada" ? "A assinatura foi cancelada." : "O teste grátis terminou."} Seus dados continuam guardados e você pode consultar e imprimir tudo. Para lançar e fechar folhas, escolha um plano.</p>` : ""}
${cancelando ? html`<p class="aviso">Assinatura cancelada. Você continua com acesso completo até ${dataBR(emp.periodo_ate!)}, e não haverá novas cobranças.</p>` : ""}
${agendada ? html`<p class="aviso aviso--ok">Assinatura do plano ${PLANOS[escolhido ?? "essencial"]?.nome} feita. A primeira cobrança vence em ${dataBR(emp.teste_ate!)}, quando o teste acaba. Se pagar com cartão, as próximas mensalidades são cobradas no cartão automaticamente.</p>` : ""}
<div class="cartao"><dl class="dados">
<dt>Plano atual</dt><dd>${PLANOS[emp.plano]?.nome ?? emp.plano}</dd>
${emp.situacao === "teste" && emp.teste_ate ? html`<dt>Teste até</dt><dd>${dataBR(emp.teste_ate)}</dd>` : ""}
${assinou && emp.periodo_ate ? html`<dt>${cancelando ? "Acesso até" : "Próxima cobrança"}</dt><dd>${dataBR(emp.periodo_ate)}</dd>` : ""}
<dt>Funcionários ativos</dt><dd>${ativos}</dd></dl>
${
  o.dono && emp.asaas_assinatura && (assinou || agendada) && !cancelando
    ? html`<form method="post" action="/e/${emp.id}/plano/fatura"><button class="botao botao--sec" type="submit">${emp.situacao === "atrasada" || agendada ? "Pagar a fatura" : "Ver fatura e forma de pagamento"}</button></form>
<p class="mini">Para trocar o cartão, pague a próxima fatura com o cartão novo: ele passa a ser usado nas mensalidades seguintes.</p>`
    : ""
}
</div>
${
  podeEscolher || !assinou
    ? html`<h2>${assinou || agendada ? "Trocar de plano" : "Escolha um plano"}</h2><div class="planos">${PAGOS.map((p) => {
        const pl = PLANOS[p];
        const cabe = ativos <= pl.limite;
        const atual = (assinou && emp.plano === p) || (agendada && escolhido === p);
        return html`<div class="cartao plano"><strong>${pl.nome}</strong><span class="preco">${moeda(valorDoPlano(p, ativos))}<small>/mês</small></span><span class="mini"><strong>${DESCRICAO[p].faixa}</strong></span><ul class="plano__itens">${DESCRICAO[p].itens.map((i) => html`<li>${i}</li>`)}</ul>
${
  !o.dono
    ? ""
    : atual
      ? html`<span class="mini"><strong>Seu plano</strong></span>`
      : cabe
        ? html`<form method="post" action="/e/${emp.id}/plano/assinar"><input type="hidden" name="plano" value="${p}"><button class="botao botao--largo" type="submit">${assinou || agendada ? "Mudar para este" : "Assinar"}</button></form>`
        : html`<span class="mini">Sua empresa tem ${ativos} funcionários ativos.</span>`
}</div>`;
      })}</div>
${emp.situacao === "teste" && !agendada ? html`<p class="mini">Se assinar durante o teste, a primeira cobrança só vence quando o teste acabar.</p>` : ""}
<p class="mini">Pagamento por cartão de crédito, Pix (com opção de Pix Automático) ou boleto, processado pelo Asaas. Cancele quando quiser.</p>
${!o.dono ? html`<p class="mini">Só o dono da empresa pode assinar.</p>` : ""}`
    : ""
}
${
  o.dono && emp.asaas_assinatura && (assinou || agendada) && !cancelando
    ? html`<details class="cartao"><summary>Cancelar assinatura</summary>
<form method="post" action="/e/${emp.id}/plano/cancelar">
<p>${assinou && emp.periodo_ate ? `Não haverá novas cobranças. Você continua com acesso completo até ${dataBR(emp.periodo_ate)}; depois, pode consultar e imprimir tudo, mas não lançar novas folhas.` : "A assinatura agendada é desfeita e nada será cobrado. O teste grátis continua até o fim."}</p>
<label class="marcar"><input type="checkbox" name="confirmo" value="sim" required> Quero cancelar a assinatura</label>
<button class="botao botao--sec" type="submit">Cancelar assinatura</button></form></details>`
    : ""
}`,
    { usuario: u },
  );
}
