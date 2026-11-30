// Tela de planos e assinatura da empresa.
import { html, raw } from "hono/html";
import type { Usuario } from "./acesso";
import { type Empresa, PLANOS, type Plano } from "./dados";
import { dataBR, layout, migalha, moeda, nomeEmpresa } from "./paginas";

const PAGOS: Plano[] = ["essencial", "profissional", "negocio"];
const DESCRICAO: Record<string, string> = {
  essencial: "Até 3 funcionários",
  profissional: "Até 10 funcionários",
  negocio: "Até 20 funcionários; R$ 5 por funcionário a mais",
};

export function telaPlano(u: Usuario, emp: Empresa & { periodo_ate?: string | null; stripe_cliente?: string | null }, ativos: number, o: { aviso?: string; erro?: string; dono: boolean }) {
  const assinou = emp.situacao === "ativa" || emp.situacao === "atrasada";
  const expirou = emp.situacao === "expirada" || emp.situacao === "cancelada";
  return layout(
    "Plano",
    html`${migalha(`/e/${emp.id}`, nomeEmpresa(emp))}<h1>Plano</h1>
${o.aviso ? html`<p class="aviso aviso--ok" role="status">${o.aviso}</p>` : ""}${o.erro ? html`<p class="aviso aviso--erro" role="alert">${o.erro}</p>` : ""}
${emp.situacao === "atrasada" ? html`<p class="aviso aviso--erro">O último pagamento não foi aprovado. Atualize a forma de pagamento para não perder o acesso.</p>` : ""}
${expirou ? html`<p class="aviso">${emp.situacao === "cancelada" ? "A assinatura foi cancelada." : "O teste grátis terminou."} Seus dados continuam guardados e você pode consultar e imprimir tudo. Para lançar e fechar folhas, escolha um plano.</p>` : ""}
<div class="cartao"><dl class="dados">
<dt>Plano atual</dt><dd>${PLANOS[emp.plano]?.nome ?? emp.plano}</dd>
${emp.situacao === "teste" && emp.teste_ate ? html`<dt>Teste até</dt><dd>${dataBR(emp.teste_ate)}</dd>` : ""}
${assinou && emp.periodo_ate ? html`<dt>Próxima cobrança</dt><dd>${dataBR(emp.periodo_ate)}</dd>` : ""}
<dt>Funcionários ativos</dt><dd>${ativos}</dd></dl>
${assinou && o.dono ? html`<form method="post" action="/e/${emp.id}/plano/portal"><button class="botao botao--sec" type="submit">Gerenciar assinatura e pagamento</button></form><p class="mini">Trocar de plano, mudar o cartão, ver faturas ou cancelar.</p>` : ""}
</div>
${
  !assinou
    ? html`<h2>Escolha um plano</h2><div class="planos">${PAGOS.map((p) => {
        const pl = PLANOS[p] as { nome: string; limite: number; preco: number };
        const cabe = ativos <= pl.limite;
        const valor = p === "negocio" ? pl.preco + Math.max(0, ativos - 20) * 5 : pl.preco;
        return html`<div class="cartao plano"><strong>${pl.nome}</strong><span class="preco">${moeda(valor)}<small>/mês</small></span><span class="mini">${DESCRICAO[p]}</span>
${
  o.dono
    ? cabe
      ? html`<form method="post" action="/e/${emp.id}/plano/assinar"><input type="hidden" name="plano" value="${p}"><button class="botao botao--largo" type="submit">Assinar</button></form>`
      : html`<span class="mini">Sua empresa tem ${ativos} funcionários ativos.</span>`
    : ""
}</div>`;
      })}</div>
${emp.situacao === "teste" ? html`<p class="mini">Se assinar durante o teste, a primeira cobrança só acontece quando o teste acabar.</p>` : ""}
<p class="mini">Pagamento por cartão ou Pix Automático, processado pelo Stripe. Cancele quando quiser.</p>
${!o.dono ? html`<p class="mini">Só o dono da empresa pode assinar.</p>` : ""}`
    : ""
}`,
    { usuario: u },
  );
}
