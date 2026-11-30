// Telas do controle de férias.
import { html, raw } from "hono/html";
import type { DocumentoFolha } from "../../src/lib/trabalhista/recibos";
import type { Usuario } from "./acesso";
import { type Empresa, permissoes } from "./dados";
import type { Periodo, SituacaoPeriodo } from "./ferias";
import { campo, dataBR, icone, layout, migalha, moeda, nomeEmpresa, resumoErros } from "./paginas";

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
}

const periodoTexto = (p: Periodo) => `${dataBR(p.inicio)} a ${dataBR(p.fim)}`;

function frase(p: Periodo, hoje: string) {
  switch (p.situacao) {
    case "vencida":
      return html`Período ${periodoTexto(p)}: <strong>${p.saldo} dias não concedidos no prazo</strong>. Os dias fora do prazo são pagos em dobro.`;
    case "atencao":
    case "a-programar":
      return html`Período ${periodoTexto(p)} · ${p.saldo} dias · <strong>começar até ${dataBR(p.limiteInicio)}</strong>`;
    case "em-aquisicao":
      return html`Completa o período em ${dataBR(p.fim)}${p.inicio <= hoje ? "" : ""}`;
    default:
      return html`Todos os períodos concedidos`;
  }
}

export function telaFerias(u: Usuario, emp: Empresa, linhas: LinhaFerias[], registros: RegistroTela[], hoje: string, aviso?: string) {
  const pode = permissoes(emp.papel).editarPessoas;
  const ordem: SituacaoPeriodo[] = ["vencida", "atencao", "a-programar", "em-aquisicao", "quitado"];
  const ord = [...linhas].sort((a, b) => ordem.indexOf(a.principal?.situacao ?? "quitado") - ordem.indexOf(b.principal?.situacao ?? "quitado"));
  const alerta = linhas.filter((l) => l.principal && (l.principal.situacao === "vencida" || l.principal.situacao === "atencao")).length;
  return layout(
    "Férias",
    html`${migalha(`/e/${emp.id}`, nomeEmpresa(emp))}<h1>Férias</h1>
${aviso ? html`<p class="aviso aviso--ok" role="status">${aviso}</p>` : ""}
${alerta ? html`<p class="aviso">${alerta} ${alerta === 1 ? "funcionário precisa" : "funcionários precisam"} de férias nos próximos 60 dias ou já passou do prazo.</p>` : ""}
<ul class="lista">${
      ord.length
        ? ord.map(({ f, principal }) => {
            const s = SELO[principal?.situacao ?? "quitado"];
            return html`<li><div class="item"><span class="item__t"><span class="item__n">${f.nome}</span>
<span class="item__s">${principal ? frase(principal, hoje) : "Todos os períodos concedidos"}</span></span>
<span class="selo ${s[1]}">${s[0]}</span></div>
${pode && principal && principal.situacao !== "em-aquisicao" ? html`<div style="padding:0 1rem .8rem"><a class="botao botao--sec" href="/e/${emp.id}/ferias/novo?f=${f.id}">Programar férias</a></div>` : ""}</li>`;
          })
        : html`<li class="vazio">Nenhum funcionário ativo.</li>`
    }</ul>
<p class="mini">O prazo considera 30 dias por período. Faltas injustificadas no período aquisitivo podem reduzir os dias (CLT, art. 130).</p>
<h2>Férias registradas</h2>
<ul class="lista">${
      registros.length
        ? registros.map(
            (r) => html`<li><div class="item"><span class="item__t"><span class="item__n">${r.nome}</span>
<span class="item__s">${dataBR(r.gozo_inicio)} · ${r.dias} dias${r.abono_dias ? ` + ${r.abono_dias} vendidos` : ""} · <a href="/e/${emp.id}/ferias/${r.id}/recibo" target="_blank">Recibo</a></span></span>
<span class="item__v">${moeda(r.liquido)}</span></div>
${pode ? html`<form method="post" action="/e/${emp.id}/ferias/${r.id}/excluir" data-confirma="Excluir este registro de férias?" style="padding:0 1rem .8rem"><button class="botao botao--perigo" type="submit">Excluir registro</button></form>` : ""}</li>`,
          )
        : html`<li class="vazio">Nenhuma férias registrada ainda.</li>`
    }</ul>`,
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
${campo("pagamento", "Data do pagamento", v, erros, { tipo: "date", dica: "(até 2 dias antes do início)" })}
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
<p class="mini">${icone("lista")} Depois de registrar, as férias entram no controle e o recibo fica disponível para imprimir.</p>`,
    { usuario: u },
  );
}
