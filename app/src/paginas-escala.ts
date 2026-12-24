// Telas de escalas da equipe e folha de ponto do mês.
import { html, raw } from "hono/html";
import { type ResultadoEscala, SEMANA_CURTA, SEMANA_LETRA, formatarHoras } from "../../src/lib/trabalhista/escala";
import { mascararCNPJ } from "../../src/lib/ui/documentos";
import type { Usuario } from "./acesso";
import { type Empresa, permissoes } from "./dados";
import type { ConfigEscala, Escala } from "./escalas";
import { nomeCompetencia } from "./folha";
import { campo, icone, layout, migalha, nomeEmpresa, resumoErros } from "./paginas";

type Valores = Record<string, string | number | null | undefined>;
type Membro = { id: string; nome: string; cargo: string | null; escala_id: string | null };

const horarioTexto = (c: ConfigEscala) => {
  const h = c.horario;
  const base = `${h.entrada}–${h.saida}${h.intervalo ? ` (${h.intervalo} min de intervalo)` : ""}`;
  if (c.modo === "12x36") return `12x36 · ${base}`;
  const folgas = c.folgas.map((d) => SEMANA_CURTA[d]).join(", ") || "sem folga fixa";
  const sab = c.horarioSabado ? ` · sábado ${c.horarioSabado.entrada}–${c.horarioSabado.saida}` : "";
  return `${base}${sab} · folgas: ${folgas}`;
};

export function telaEscalas(u: Usuario, emp: Empresa, escalas: (Escala & { r: ResultadoEscala })[], equipe: Membro[], competencia: string, aviso?: string) {
  const pode = permissoes(emp.papel).editarPessoas;
  const semEscala = equipe.filter((f) => !f.escala_id);
  return layout(
    "Escalas e ponto",
    html`${migalha(`/e/${emp.id}`, nomeEmpresa(emp))}<h1>Escalas e ponto</h1>
${aviso ? html`<p class="aviso aviso--ok" role="status">${aviso}</p>` : ""}
<form class="cartao f" method="get" action="/e/${emp.id}/escalas/imprimir" target="_blank">
<label>Mês<input type="month" name="c" value="${competencia}" required></label>
<div class="acoes" style="margin-top:0"><button class="botao" type="submit">Imprimir escala do mês</button>
<button class="botao botao--sec" type="submit" formaction="/e/${emp.id}/ponto">Folhas de ponto do mês</button></div></form>
<h2>Escalas</h2>
<ul class="lista">${
      escalas.length
        ? escalas.map((e) => {
            const membros = equipe.filter((f) => f.escala_id === e.id);
            return html`<li><a class="item" href="/e/${emp.id}/escalas/${e.id}"><span class="item__t"><span class="item__n">${e.nome}</span>
<span class="item__s">${horarioTexto(e.config)} · ${formatarHoras(e.r.minutosSemana)}/semana</span>
<span class="item__s">${membros.length ? membros.map((m) => m.nome.split(" ")[0]).join(", ") : "Ninguém nesta escala"}</span>
${e.r.avisos.length ? html`<span class="item__s" style="color:var(--vermelho)">${e.r.avisos.length} ${e.r.avisos.length === 1 ? "alerta" : "alertas"} da CLT</span>` : ""}</span></a></li>`;
          })
        : html`<li class="vazio">Nenhuma escala ainda. Crie uma e escolha quem trabalha nela.</li>`
    }</ul>
${semEscala.length ? html`<p class="mini">Sem escala: ${semEscala.map((f) => f.nome.split(" ")[0]).join(", ")}.</p>` : ""}
${pode ? html`<div class="acoes"><a class="botao" href="/e/${emp.id}/escalas/nova">${icone("mais")} Nova escala</a></div>` : ""}`,
    { usuario: u },
  );
}

export function telaFormEscala(u: Usuario, emp: Empresa, equipe: Membro[], o: { id?: string; v: Valores; erros?: Record<string, string>; previa?: ResultadoEscala }) {
  const v = o.v;
  const acao = o.id ? `/e/${emp.id}/escalas/${o.id}` : `/e/${emp.id}/escalas/nova`;
  const modo = v.modo === "12x36" ? "12x36" : "semanal";
  return layout(
    o.id ? "Editar escala" : "Nova escala",
    html`${migalha(`/e/${emp.id}/escalas`, "Escalas")}<h1>${o.id ? "Editar escala" : "Nova escala"}</h1>${resumoErros(o.erros)}
<form class="f" method="post" action="${acao}"><div class="grade">
${campo("nome", "Nome da escala", v, o.erros, { obrig: true, cheia: true })}
<label class="cheia">Tipo<select name="modo" onchange="this.form.querySelectorAll('[data-modo]').forEach(function(e){e.hidden=e.dataset.modo!==this.value}.bind(this))">
<option value="semanal" ${modo === "semanal" ? raw("selected") : ""}>Semanal (folgas fixas, como 5x2)</option>
<option value="12x36" ${modo === "12x36" ? raw("selected") : ""}>12x36</option></select></label>
${campo("entrada", "Entrada", v, o.erros, { tipo: "time", obrig: true })}
${campo("saida", "Saída", v, o.erros, { tipo: "time", obrig: true })}
${campo("intervalo", "Intervalo (minutos)", { ...v, intervalo: v.intervalo ?? 60 }, o.erros, { modo: "numeric" })}
<fieldset class="cheia" data-modo="semanal" ${modo !== "semanal" ? raw("hidden") : ""} style="border:0;padding:0;margin:0"><legend style="font-weight:600">Dias de folga</legend>
<div style="display:flex;flex-wrap:wrap;gap:.4rem 1rem;margin-top:.4rem">${[1, 2, 3, 4, 5, 6, 0].map(
      (d) => html`<label class="marcar"><input type="checkbox" name="folga${d}" value="1" ${v[`folga${d}`] ? raw("checked") : ""}> ${SEMANA_CURTA[d]}</label>`,
    )}</div>${o.erros?.folgas ? html`<span class="erro">${o.erros.folgas}</span>` : ""}
<details style="margin-top:.6rem"><summary>Sábado com outro horário</summary><div class="grade" style="margin-top:.6rem">
${campo("sab_entrada", "Entrada no sábado", v, o.erros, { tipo: "time" })}
${campo("sab_saida", "Saída no sábado", v, o.erros, { tipo: "time" })}
${campo("sab_intervalo", "Intervalo no sábado (min)", v, o.erros, { modo: "numeric" })}</div></details>
<label class="marcar" style="margin-top:.6rem"><input type="checkbox" name="trabalhaFeriados" value="1" ${v.trabalhaFeriados ? raw("checked") : ""}> Trabalha nos feriados</label></fieldset>
<div class="cheia" data-modo="12x36" ${modo !== "12x36" ? raw("hidden") : ""}>${campo("inicio12x36", "Um dia de plantão", v, o.erros, { tipo: "date", dica: "(os plantões alternam a partir dele)" })}</div>
<fieldset class="cheia" style="border:0;padding:0;margin:0"><legend style="font-weight:600">Quem trabalha nesta escala</legend>
<div style="display:grid;gap:.4rem;margin-top:.4rem">${equipe.map(
      (f) => html`<label class="marcar"><input type="checkbox" name="equipe" value="${f.id}" ${String(v.equipe ?? "").split(",").includes(f.id) ? raw("checked") : ""}> ${f.nome}${f.cargo ? html` <span class="mini">${f.cargo}</span>` : ""}</label>`,
    )}</div></fieldset>
</div>
${
  o.previa
    ? html`<div class="cartao"><strong>${formatarHoras(o.previa.minutosSemana)} por semana</strong>${
        o.previa.avisos.length ? o.previa.avisos.map((a) => html`<p class="aviso" style="margin:.5rem 0 0">${a}</p>`) : html`<p class="mini">Sem alertas da CLT para este mês.</p>`
      }</div>`
    : ""
}
<div class="acoes"><button class="botao" type="submit">Salvar escala</button></div></form>
${o.id && permissoes(emp.papel).editarPessoas ? html`<form method="post" action="/e/${emp.id}/escalas/${o.id}/excluir" data-confirma="Excluir esta escala? A equipe fica sem escala."><button class="botao botao--perigo" type="submit">Excluir escala</button></form>` : ""}`,
    { usuario: u },
  );
}

const CSS_IMPRESSAO = raw(`*{box-sizing:border-box}body{margin:0;background:#e9edf1;font:11px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#111}
.barra{position:sticky;top:0;background:#1f3b7a;color:#fff;padding:.6rem 1rem;display:flex;gap:.6rem;align-items:center;flex-wrap:wrap;z-index:2}
.barra button{background:#ffe27a;color:#1f3b7a;border:0;border-radius:8px;padding:.6rem 1rem;font:inherit;font-size:14px;font-weight:700;cursor:pointer}
.pagina{background:#fff;margin:1rem auto;padding:8mm;box-shadow:0 1px 4px rgba(0,0,0,.15);overflow-x:auto}
.pagina.paisagem{width:297mm}.pagina.retrato{width:210mm}
h1{font-size:15px;margin:0 0 1mm}.sub{color:#444;margin:0 0 3mm}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:1mm;text-align:center}
.grade td.F{background:#e7eaee;color:#555}.grade td.X{background:#fff3c4}.grade td.nome{text-align:left;white-space:nowrap}
.grade th.dom{background:#f1f3f5}.ponto td{height:6.2mm}.ponto td.esq{text-align:left}.ponto tr.F td{background:#f1f3f5;color:#555}
.leg{margin-top:3mm;color:#333}.ass{display:flex;justify-content:space-between;gap:1rem;margin-top:8mm}.ass div{border-top:1px solid #333;min-width:70mm;text-align:center;padding-top:1mm}
@media screen and (max-width:820px){.pagina.paisagem,.pagina.retrato{width:auto;margin:.5rem;padding:4mm}}
@page paisagem{size:A4 landscape;margin:7mm}@page retrato{size:A4;margin:8mm}
@media print{body{background:#fff}.barra{display:none}.pagina{margin:0;padding:0;box-shadow:none;width:auto;page-break-after:always}.pagina:last-child{page-break-after:auto}.pagina.paisagem{page:paisagem}.pagina.retrato{page:retrato}}`);

export function telaImprimirEscala(emp: Empresa, competencia: string, grupos: { escala: Escala; r: ResultadoEscala; membros: Membro[] }[]) {
  const dias = grupos[0]?.r.dias ?? [];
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
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Escala de ${nomeCompetencia(competencia)} · ${nomeEmpresa(emp)}</title><style>${CSS_IMPRESSAO}</style></head><body>
<div class="barra"><button type="button" onclick="print()">Imprimir ou salvar PDF</button><span>Escala de ${nomeCompetencia(competencia)}</span></div>
<div class="pagina paisagem"><h1>Escala de trabalho · ${nomeCompetencia(competencia)}</h1><p class="sub">${emp.razao_social} · CNPJ ${mascararCNPJ(emp.cnpj)}</p>
${
  grupos.length
    ? html`<table class="grade"><thead><tr><th>Funcionário</th>${dias.map((d) => html`<th class="${d.semana === 0 ? "dom" : ""}">${d.dia}<br>${SEMANA_LETRA[d.semana]}</th>`)}</tr></thead><tbody>
${grupos.map(
  (g) => html`<tr><td class="nome" colspan="${dias.length + 1}" style="background:#f1f3f5"><strong>${g.escala.nome}</strong> · ${horarioTexto(g.escala.config)}</td></tr>
${g.membros.map((m) => html`<tr><td class="nome">${m.nome}</td>${g.r.dias.map((d) => html`<td class="${d.tipo === "trabalho" ? "" : d.tipo === "feriado" ? "X" : "F"}">${d.tipo === "trabalho" ? "T" : d.tipo === "feriado" ? "FE" : "F"}</td>`)}</tr>`)}`,
)}</tbody></table>
<p class="leg">T = trabalho · F = folga · FE = feriado · Escala montada com as regras da CLT e da EC 141/2026.</p>
${grupos.flatMap((g) => g.r.avisos.map((a) => html`<p class="leg">${g.escala.nome}: ${a}</p>`))}`
    : html`<p>Nenhuma escala com equipe.</p>`
}
<div class="ass"><div>Responsável</div><div>Data</div></div></div></body></html>`;
}

export function telaFolhasPonto(emp: Empresa, competencia: string, itens: { membro: Membro & { admissao: string }; r: ResultadoEscala | null; escala: Escala | null }[]) {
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
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Folhas de ponto de ${nomeCompetencia(competencia)} · ${nomeEmpresa(emp)}</title><style>${CSS_IMPRESSAO}</style></head><body>
<div class="barra"><button type="button" onclick="print()">Imprimir ou salvar PDF</button><span>${itens.length} ${itens.length === 1 ? "folha" : "folhas"} de ponto · ${nomeCompetencia(competencia)}</span></div>
${itens.map(
  ({ membro, r, escala }) => html`<div class="pagina retrato"><h1>Folha de ponto · ${nomeCompetencia(competencia)}</h1>
<p class="sub">${emp.razao_social} · CNPJ ${mascararCNPJ(emp.cnpj)}<br><strong>${membro.nome}</strong>${membro.cargo ? ` · ${membro.cargo}` : ""}${escala ? ` · ${escala.nome}: ${horarioTexto(escala.config)}` : " · sem escala cadastrada"}</p>
<table class="ponto"><thead><tr><th>Dia</th><th>Previsto</th><th>Entrada</th><th>Saída intervalo</th><th>Volta</th><th>Saída</th><th>Extras</th><th>Assinatura</th></tr></thead><tbody>
${(r?.dias ?? diasVazios(competencia)).map((d) => {
  const folga = d.tipo !== "trabalho";
  const prev = d.tipo === "trabalho" && d.horario ? `${d.horario.entrada}–${d.horario.saida}` : d.tipo === "feriado" ? d.feriado ?? "Feriado" : d.tipo === "folga" ? "Folga" : "";
  return html`<tr class="${folga && r ? "F" : ""}"><td class="esq">${String(d.dia).padStart(2, "0")} ${SEMANA_CURTA[d.semana]}</td><td class="esq">${prev}</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>`;
})}</tbody></table>
<div class="ass"><div>Assinatura do funcionário</div><div>Assinatura da empresa</div></div></div>`,
)}</body></html>`;
}

function diasVazios(competencia: string) {
  const [a, m] = competencia.split("-").map(Number);
  const n = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => ({ dia: i + 1, semana: new Date(Date.UTC(a, m - 1, i + 1)).getUTCDay(), tipo: "" as const, horario: undefined, feriado: undefined }));
}
