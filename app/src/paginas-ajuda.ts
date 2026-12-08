// Página de ajuda: perguntas frequentes, tour e contato.
import { html, raw } from "hono/html";
import type { Usuario } from "./acesso";
import { AJUDA } from "./ajuda";
import type { EmpresaResumo } from "./dados";
import { layout, nomeEmpresa } from "./paginas";

export function telaAjuda(u: Usuario, empresas: EmpresaResumo[], whatsapp?: string) {
  return layout(
    "Ajuda",
    html`<h1>Ajuda</h1>
<p>Respostas rápidas sobre o Cálculo em Dia Empresas. Não achou o que procurava? Fale com a equipe.</p>
<div class="acoes"><a class="botao" href="/mensagens">Fale conosco</a>${
      whatsapp ? html`<a class="botao botao--sec" href="https://wa.me/${whatsapp.replace(/\D/g, "")}" rel="noopener" target="_blank">Falar no WhatsApp</a>` : ""
    }${empresas.map((e) => html`<a class="botao botao--sec" href="/e/${e.id}?tour=1">Ver o tour${empresas.length > 1 ? html` de ${nomeEmpresa(e)}` : ""}</a>`)}</div>
<label class="faq-busca"><span>Buscar nas perguntas</span><input type="search" id="faq-busca" autocomplete="off" placeholder="Ex.: férias, cancelar, contador"></label>
<p class="mini" id="faq-vazio" hidden>Nenhuma pergunta com essas palavras. Tente outra palavra ou use o Fale conosco.</p>
${AJUDA.map(
  (t) => html`<section class="faq-tema" id="${t.id}"><h2>${t.titulo}</h2>
${t.perguntas.map((q) => html`<details class="faq" id="${q.id}"><summary>${q.p}</summary>${q.r.map((par) => html`<p>${par}</p>`)}</details>`)}</section>`,
)}
<script>${raw(`(function(){var b=document.getElementById("faq-busca"),v=document.getElementById("faq-vazio");
var tira=function(s){return s.toLowerCase().normalize("NFD").replace(/[\\u0300-\\u036f]/g,"")};
if(location.hash){var d=document.getElementById(location.hash.slice(1));if(d&&d.tagName==="DETAILS")d.open=true}
b.addEventListener("input",function(){var q=tira(b.value.trim()),achou=0;
document.querySelectorAll(".faq-tema").forEach(function(s){var n=0;s.querySelectorAll("details.faq").forEach(function(d){var ok=!q||tira(d.textContent).indexOf(q)>=0;d.hidden=!ok;if(ok)n++;d.open=!!q&&ok});s.hidden=!n;achou+=n});
v.hidden=achou>0})})();`)}</script>`,
    { usuario: u },
  );
}
