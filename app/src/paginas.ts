// Telas do Cálculo em Dia Empresas (HTML gerado no servidor, pensado primeiro para o celular).
import { html, raw } from "hono/html";
import type { HtmlEscapedString } from "hono/utils/html";
import { mascararCNPJ, mascararCPF } from "../../src/lib/ui/documentos";
import type { Usuario } from "./acesso";
import {
  type Convite,
  type Empresa,
  type EmpresaResumo,
  type Funcionario,
  type FuncionarioLinha,
  type Membro,
  PLANOS,
  recursos,
  type RegistroAuditoria,
  type Salario,
  type Socio,
  permissoes,
  arquivada,
} from "./dados";
import { UFS } from "./validacao";
import { MOTIVOS_DESLIGAMENTO } from "./rescisao";
import { contexto } from "./contexto";

type H = HtmlEscapedString | Promise<HtmlEscapedString>;
type Valores = Record<string, string | number | null | undefined>;
type Erros = Record<string, string> | undefined;

export const moeda = (v: number | null | undefined) =>
  v === null || v === undefined ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const dataBR = (d: string | null | undefined) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");
// teste_ate é o primeiro dia sem acesso; conta os dias que faltam incluindo hoje.
const diasAte = (d: string | null) => (d ? Math.floor((new Date(`${d}T00:00:00-03:00`).getTime() - Date.now()) / 86400_000) + 1 : 0);
export const nomeEmpresa = (e: { nome_fantasia: string | null; razao_social: string }) => e.nome_fantasia || e.razao_social;
const PAPEL_NOME = { dono: "Dono", contador: "Contador", auxiliar: "Auxiliar" } as const;
const MOTIVO_NOME: Record<string, string> = { admissao: "Admissão", reajuste: "Reajuste", promocao: "Promoção", dissidio: "Dissídio", correcao: "Correção" };

const ICONES = {
  pessoas: '<path d="M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9a7 7 0 0 1 14 0M17 11a3 3 0 1 0 0-6M22 20a5 5 0 0 0-4-4.9"/>',
  predio: '<path d="M4 21V5l8-3v19M12 8h8v13M8 7v.01M8 11v.01M8 15v.01M16 12v.01M16 16v.01M2 21h20"/>',
  chave: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3M15 8l2 2"/>',
  lista: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  mais: '<path d="M12 5v14M5 12h14"/>',
  ok: '<path d="m5 12 5 5 9-10"/>',
  voltar: '<path d="m15 18-6-6 6-6"/>',
  socio: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  casa: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  folha: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>',
  sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  relogio: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  grafico: '<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/>',
  escudo: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  cartao: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>',
  ajuda: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.01"/>',
  trocar: '<path d="M7 7h11l-3-3M17 17H6l3 3"/>',
  baixo: '<path d="m6 9 6 6 6-6"/>',
  lupa: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  externo: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  calendario: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4M8 14h3M8 17h6"/>',
};
export const icone = (n: keyof typeof ICONES) =>
  raw(`<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONES[n]}</svg>`);

const LOGO = raw(`<svg class="logo__s" viewBox="4 3 36 37" aria-hidden="true"><rect x="5" y="8" width="34" height="31" rx="7" fill="#fff"/><rect x="13" y="4" width="4" height="9" rx="2" fill="#ffe27a"/><rect x="27" y="4" width="4" height="9" rx="2" fill="#ffe27a"/><path d="M10 27.5 34 22.5 35 30 11 34.5z" fill="#ffe27a"/><path d="M14 25.5l5.5 5.5L31 19" fill="none" stroke="#1f3b7a" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`);

const CSS = raw(`
:root{--fundo:#eef1f4;--papel:#fff;--tinta:#16202a;--tinta-2:#4a5866;--azul:#1f3b7a;--azul-e:#172d5e;--azul-c:#e3e9f6;--amarelo:#ffe27a;--verde:#17734a;--vermelho:#b42318;--linha:#d3dae2;--raio:10px}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--fundo);color:var(--tinta);font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
a{color:var(--azul)}
.topo{background:var(--azul);color:#fff}.faq-busca{display:grid;gap:.3rem;margin:1.2rem 0 .4rem;font-weight:600}.faq-busca input{font:inherit;padding:.65rem .8rem;border:1px solid var(--linha);border-radius:10px;background:var(--papel)}.faq-tema h2{margin-top:1.6rem}.faq{background:var(--papel);border:1px solid var(--linha);border-radius:10px;margin:.5rem 0;padding:0 1rem}.faq summary{cursor:pointer;font-weight:600;padding:.85rem 0}.faq[open] summary{border-bottom:1px solid var(--linha);margin-bottom:.4rem}.faq p{margin:.6rem 0 .9rem}.tour-luz{position:fixed;z-index:1000;border-radius:12px;box-shadow:0 0 0 9999px rgba(15,23,42,.55);pointer-events:none;transition:all .2s}.tour-caixa{position:fixed;z-index:1001;background:var(--papel);color:var(--tinta);border-radius:12px;padding:1rem 1.1rem;box-shadow:0 10px 30px rgba(0,0,0,.25)}.tour-caixa h2{font-size:1.05rem;margin:.1rem 0 .4rem}.tour-caixa p{margin:0 0 .8rem}.tour-n{font-size:.8rem;color:var(--tinta-2)}.tour-b{display:flex;gap:.5rem;align-items:center;flex-wrap:wrap}.tour-b .botao{min-height:40px;padding:.5rem .9rem}.tour-pular{background:none;border:0;color:var(--tinta-2);text-decoration:underline;font:inherit;cursor:pointer;margin-right:auto;padding:.4rem 0}@media (prefers-reduced-motion:reduce){.tour-luz{transition:none}}
.topo__in{max-width:1200px;margin:0 auto;padding:.7rem 1rem;display:flex;align-items:center;gap:.75rem;justify-content:space-between}
.logo{display:inline-flex;align-items:center;gap:.3em;color:#fff;text-decoration:none;font-weight:800;letter-spacing:-.02em;font-size:1.1rem;white-space:nowrap}
.logo__s{width:1.35em;height:1.35em}.logo__d{background:var(--amarelo);color:var(--azul);padding:0 .14em;margin-left:.15em;border-radius:3px}
.logo__p{font-weight:600;font-size:.78rem;opacity:.85;margin-left:.35rem;letter-spacing:0}
.topo form{margin:0}.topo__nav{display:flex;align-items:center;gap:.6rem}.topo__nav a{color:#fff;font-size:.9rem}.topo button{background:none;border:0;color:#fff;font:inherit;font-size:.9rem;text-decoration:underline;cursor:pointer;padding:.4rem}
main{max-width:960px;margin:0 auto;padding:1rem 1rem 4rem}
h1{font-size:1.45rem;line-height:1.2;margin:.6rem 0 1rem;letter-spacing:-.01em}h2{font-size:1.1rem;margin:1.6rem 0 .6rem}
.migalha{display:inline-flex;align-items:center;gap:.2rem;font-size:.9rem;text-decoration:none;margin-top:.4rem}
.cartao{background:var(--papel);border:1px solid var(--linha);border-radius:var(--raio);padding:1rem}
.cartao+.cartao{margin-top:.75rem}
.ic{width:1.25em;height:1.25em;flex:none;vertical-align:-.25em}
.lista{list-style:none;margin:0;padding:0;background:var(--papel);border:1px solid var(--linha);border-radius:var(--raio);overflow:hidden}
.lista li+li{border-top:1px solid var(--linha)}
.lista a.item,.lista .item{display:flex;align-items:center;gap:.75rem;padding:.85rem 1rem;text-decoration:none;color:inherit;min-height:56px}
.lista a.item:hover{background:#f6f8fb}
.item__t{flex:1;min-width:0}.item__l{display:block;font-size:.88rem;color:var(--tinta-2);margin-top:.15rem}.item__n{font-weight:650;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.item__s{font-size:.88rem;color:var(--tinta-2)}
.item__v{font-weight:650;white-space:nowrap}
.vazio{padding:1.25rem 1rem;color:var(--tinta-2);text-align:center}
.atalhos{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:.6rem;margin:1rem 0}
.atalho{display:flex;align-items:center;gap:.55rem;background:var(--papel);border:1px solid var(--linha);border-radius:var(--raio);padding:.8rem;text-decoration:none;color:var(--tinta);font-weight:600;min-height:52px}
.atalho .ic{color:var(--azul)}
main.main--casca{max-width:1200px;padding:0 0 4rem}
.lateral{display:none}.casca__c{padding:0 1rem;min-width:0}
.menu-m{position:sticky;top:0;z-index:50;margin:0 -1rem 1rem;background:var(--papel);border-bottom:1px solid var(--linha)}
.menu-m>summary{list-style:none;display:flex;align-items:center;justify-content:space-between;gap:.75rem;padding:.55rem 1rem;min-height:58px;color:var(--tinta)}
.menu-m>summary::-webkit-details-marker{display:none}
.menu-m__t{display:grid;min-width:0}.menu-m__emp{font-size:.8rem;color:var(--tinta-2);font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.menu-m__pag{font-weight:750;font-size:1rem}
.menu-m__b{flex:none;display:inline-flex;align-items:center;gap:.3rem;border:1.5px solid var(--azul);color:var(--azul);border-radius:999px;padding:.4rem .85rem;font-weight:700;font-size:.92rem}
.menu-m[open] .menu-m__b{background:var(--azul);color:#fff}.menu-m[open] .menu-m__b .ic{transform:rotate(180deg)}
.menu-m__p{position:absolute;left:0;right:0;top:100%;background:var(--papel);border-bottom:1px solid var(--linha);box-shadow:0 14px 28px rgba(15,23,42,.14);padding:.25rem 1rem 1rem;max-height:calc(100vh - 130px);overflow:auto;display:grid;grid-template-columns:1fr 1fr;gap:0 1rem;align-content:start}
@media (max-width:400px){.menu-m__p{grid-template-columns:1fr}}
.nav__g ul{list-style:none;margin:0;padding:0}
.nav__t{font-size:.78rem;font-weight:700;color:var(--tinta-2);margin:.85rem .6rem .2rem}
.nav__i{display:flex;align-items:center;gap:.6rem;padding:.5rem .6rem;border-radius:8px;text-decoration:none;color:var(--tinta);font-weight:600;font-size:.95rem;min-height:44px}
.nav__i .ic{color:var(--tinta-2)}.nav__i:hover{background:#f2f5f9}
.nav__i[aria-current=page]{background:var(--azul-c);color:var(--azul);box-shadow:inset 3px 0 0 var(--azul)}.nav__i[aria-current=page] .ic{color:var(--azul)}
.nav__plano{display:inline-block;margin:1rem .6rem .2rem;padding:.45rem .7rem;border-radius:8px;background:#fffbea;border:1px solid #f0d77a;color:#6b5200;font-size:.84rem;font-weight:700;text-decoration:none}
.menu-m__rodape{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:.6rem 1rem;align-items:center;border-top:1px solid var(--linha);margin-top:.75rem;padding-top:.75rem}.menu-m__rodape .nav__plano{margin:0}.menu-m__rodape a:not(.nav__plano){font-size:.9rem;display:inline-flex;gap:.3rem;align-items:center}
.nav__emp{padding:.35rem .6rem .1rem;display:grid;gap:.15rem}.nav__emp strong{font-size:1rem;line-height:1.25}.nav__emp a{font-size:.82rem;display:inline-flex;align-items:center;gap:.3rem}
@media (min-width:960px){main.main--casca{padding:1.25rem 1.25rem 4rem}.casca{display:grid;grid-template-columns:236px minmax(0,1fr);gap:1.75rem;align-items:start}
.lateral{display:block;position:sticky;top:1rem;background:var(--papel);border:1px solid var(--linha);border-radius:var(--raio);padding:.75rem .5rem;max-height:calc(100vh - 2rem);overflow:auto}
.casca__c{padding:0}.menu-m{display:none}}
.botao{display:inline-flex;align-items:center;justify-content:center;gap:.4rem;background:var(--azul);color:#fff;border:0;border-radius:var(--raio);padding:.8rem 1.2rem;font:inherit;font-weight:700;text-decoration:none;cursor:pointer;min-height:48px}
.botao:hover{background:var(--azul-e)}.botao--sec{background:var(--papel);color:var(--azul);border:1.5px solid var(--azul)}.botao--sec:hover{background:var(--azul-c)}
.botao--perigo{background:var(--papel);color:var(--vermelho);border:1.5px solid var(--vermelho)}
.botao--largo{width:100%}
.acoes{display:flex;flex-wrap:wrap;gap:.6rem;margin-top:1.2rem}
form.f{display:grid;gap:.9rem}
.grade{display:grid;gap:.9rem}@media(min-width:640px){.grade{grid-template-columns:1fr 1fr}.grade .cheia{grid-column:1/-1}}
label{display:block;font-weight:600;font-size:.95rem}
label small{font-weight:400;color:var(--tinta-2)}
input,select,textarea{display:block;width:100%;margin-top:.3rem;font:inherit;font-size:16px;padding:.7rem .75rem;border:1.5px solid var(--linha);border-radius:8px;background:#fff;color:var(--tinta);min-height:48px}
input:focus,select:focus,textarea:focus,.botao:focus-visible,a:focus-visible{outline:3px solid var(--amarelo);outline-offset:1px;border-color:var(--azul)}
.marcar{display:flex;align-items:center;gap:.6rem;font-weight:500}.marcar input{width:1.3rem;height:1.3rem;min-height:0;margin:0;flex:none}
.erro{color:var(--vermelho);font-size:.88rem;font-weight:600;display:block;margin-top:.25rem}
[aria-invalid=true]{border-color:var(--vermelho)}
.aviso{border-left:4px solid var(--amarelo);background:#fffbea;padding:.75rem 1rem;border-radius:0 var(--raio) var(--raio) 0;margin:0 0 1rem}
.aviso--ok{border-color:var(--verde);background:#eaf6ef}.aviso--erro{border-color:var(--vermelho);background:#fdecea}
.dados{display:grid;grid-template-columns:auto 1fr;gap:.35rem 1rem;margin:0}.dados dt{color:var(--tinta-2)}.dados dd{margin:0;font-weight:600}
.selo{display:inline-block;font-size:.78rem;font-weight:700;padding:.1rem .5rem;border-radius:99px;background:var(--azul-c);color:var(--azul)}
.selo--cinza{background:#e7eaee;color:var(--tinta-2)}.selo--vermelho{background:#fdecea;color:var(--vermelho)}.selo--amarelo{background:#fff3c4;color:#7a5b00}.selo--verde{background:#eaf6ef;color:var(--verde)}
.tabela{width:100%;border-collapse:collapse;font-size:.92rem;background:var(--papel)}.tabela th,.tabela td{text-align:left;padding:.55rem .6rem;border-bottom:1px solid var(--linha)}
.rolar{overflow-x:auto;border:1px solid var(--linha);border-radius:var(--raio)}
details summary{cursor:pointer;font-weight:650;color:var(--azul);padding:.4rem 0}
.mini{font-size:.88rem;color:var(--tinta-2)}
.centro{max-width:420px;margin:2rem auto}
.passos{margin:.5rem 0 0;padding-left:1.4rem;display:grid;gap:.3rem}.passos li.ok{color:var(--tinta-2);text-decoration:line-through}
.planos{display:grid;gap:.75rem}@media(min-width:640px){.planos{grid-template-columns:repeat(3,1fr)}}.planos .cartao+.cartao{margin-top:0}
.plano{display:grid;gap:.4rem;align-content:start}.plano__itens{margin:0;padding-left:1.1rem;font-size:.9rem;color:var(--tinta-2);display:grid;gap:.2rem}.preco{font-size:1.6rem;font-weight:800;color:var(--azul)}.preco small{font-size:.9rem;font-weight:600;color:var(--tinta-2)}
.conversa{display:grid;gap:.6rem;margin:1rem 0}.msg{background:var(--papel);border:1px solid var(--linha);border-radius:var(--raio);padding:.7rem .9rem;max-width:88%}
.msg--minha{justify-self:end;background:var(--azul-c);border-color:#c9d4ee}.msg__quem{font-size:.8rem;color:var(--tinta-2);margin-bottom:.2rem}.msg__texto{white-space:pre-wrap}
textarea{resize:vertical}
@media(min-width:640px){.grade3{grid-template-columns:1fr 1fr 1fr}}
.lista details>summary{list-style:none;cursor:pointer}.lista details>summary::-webkit-details-marker{display:none}
.lista details[open]>summary{background:#f6f8fb}
.hol{border:1px solid var(--linha);border-radius:8px;margin:.6rem 0}.hol td{padding:.35rem .6rem;font-size:.9rem}.hol .v{text-align:right;white-space:nowrap}.hol .d{color:var(--vermelho)}
.cabeca{display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap}.cabeca h1{margin-bottom:.6rem}.cabeca .botao{min-height:44px;padding:.6rem 1rem}
.botao--peq{min-height:38px;padding:.4rem .8rem;font-size:.9rem;flex:none}
.inicio{display:grid;gap:0 1.5rem}@media(min-width:900px){.inicio{grid-template-columns:3fr 2fr;align-items:start}}
.pend{list-style:none;margin:0;padding:0;display:grid;gap:.5rem}
.pend__i{display:flex;align-items:center;justify-content:space-between;gap:.75rem;background:var(--papel);border:1px solid var(--linha);border-left:4px solid var(--azul);border-radius:var(--raio);padding:.7rem .8rem .7rem 1rem}
.pend__i--alerta{border-left-color:#d9a400}.pend__i--erro{border-left-color:var(--vermelho)}
.res .item{min-height:52px;padding:.65rem 1rem}.res .ic{color:var(--azul)}
.abas{display:flex;gap:.25rem;border-bottom:1px solid var(--linha);margin:.4rem 0 1rem;overflow-x:auto}
.aba{padding:.6rem .85rem;text-decoration:none;color:var(--tinta-2);font-weight:650;border-bottom:3px solid transparent;margin-bottom:-1px;white-space:nowrap}
.aba[aria-current=page]{color:var(--azul);border-bottom-color:var(--azul)}.aba__n{font-size:.8rem;background:#e7eaee;color:var(--tinta-2);border-radius:99px;padding:.05rem .45rem;margin-left:.15rem}
.aba[aria-current=page] .aba__n{background:var(--azul-c);color:var(--azul)}
.progresso{background:#fff;border:1px solid #e1e5ea;border-radius:12px;padding:.8rem 1rem;margin:.4rem 0 .6rem}.progresso__t{margin:0 0 .4rem}
.progresso__barra{height:8px;background:#e7eaee;border-radius:99px;overflow:hidden}.progresso__barra span{display:block;height:100%;background:var(--verde,#1d7a46);border-radius:99px}
.memoria{display:block;color:#5b6573;font-size:.78rem;margin-top:.15rem}.verbas{width:100%;border-collapse:collapse;background:#fff;border:1px solid #e1e5ea;border-radius:12px;overflow:hidden}.verbas th{text-align:left;font-size:.85rem;color:#5b6573;padding:.5rem .8rem;background:#f6f8fa}.verbas td{padding:.55rem .8rem;border-top:1px solid #edf0f3;vertical-align:top}.verbas .num{text-align:right;white-space:nowrap}.verbas tr.soma td{font-weight:700;background:#f6f8fa}.verbas tr.soma--liq td{font-size:1.05rem;background:#eef3ff}
.lista--quebra .item__n{white-space:normal;overflow:visible;text-overflow:clip}
.destaque-resc{margin:.6rem 0}.resc-liq{display:flex;justify-content:space-between;align-items:baseline;gap:1rem;margin:0 0 .3rem}.resc-liq strong{font-size:1.5rem}.resc-prazo{margin:0}.resc-custo strong{font-size:1.15rem}.resc-custo{margin-top:.4rem}
.avisos{background:#fff8e1;border:1px solid #f1dc9c;border-radius:10px;padding:.7rem 1rem .7rem 2rem;margin:.8rem 0}.avisos li{margin:.2rem 0}
.texto-copiar{width:100%;font:inherit;font-size:.9rem;padding:.6rem;border:1px solid #c9ced6;border-radius:8px;background:#fafbfc}
.busca{position:relative;display:block;margin:0 0 .8rem}.busca .ic{position:absolute;left:.8rem;top:50%;transform:translateY(-50%);color:var(--tinta-2)}.busca input{margin:0;padding-left:2.4rem}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.tabela-func{display:none}.num{text-align:right;white-space:nowrap}
.tabela th{font-size:.8rem;color:var(--tinta-2);font-weight:700;background:#f6f8fb}.tabela tbody tr:hover{background:#f9fafc}.tabela td a{font-weight:650}
@media(min-width:760px){.tabela-func{display:block;border:1px solid var(--linha);border-radius:var(--raio);overflow:hidden}.tabela-func .tabela td,.tabela-func .tabela th{padding:.65rem .9rem}.lista-func{display:none}}
.item__acao{padding:0 1rem .8rem;display:flex;gap:1rem;align-items:center}.inline{display:inline}.ciencia{display:flex;gap:.4rem;align-items:center;flex-wrap:wrap}.ciencia input{font:inherit;padding:.3rem .4rem;border:1px solid #c9ced6;border-radius:6px}.item__acao{flex-wrap:wrap}.link-perigo{background:none;border:0;padding:0;font:inherit;color:var(--vermelho);text-decoration:underline;cursor:pointer}.txt-erro{color:var(--vermelho)}
details.secao>summary{list-style:none;color:var(--tinta)}details.secao>summary::-webkit-details-marker{display:none}details.secao>summary h2{display:inline-flex;align-items:center;gap:.4rem}details.secao>summary h2::before{content:"";width:.55rem;height:.55rem;border-right:2px solid var(--tinta-2);border-bottom:2px solid var(--tinta-2);transform:rotate(-45deg);margin-right:.35rem;transition:transform .15s}details.secao[open]>summary h2::before{transform:rotate(45deg)}
section[id]{scroll-margin-top:72px}
.totais{display:grid;grid-template-columns:repeat(3,1fr);gap:.6rem;margin:1rem 0}.total{background:var(--papel);border:1px solid var(--linha);border-radius:var(--raio);padding:.75rem .9rem;display:grid;gap:.15rem}.total span{font-size:.82rem;color:var(--tinta-2);font-weight:600}.total strong{font-size:1.15rem;font-variant-numeric:tabular-nums}
@media(max-width:560px){.totais{grid-template-columns:1fr}.total{grid-template-columns:1fr auto;align-items:center}}
.graf{margin:0 0 1rem;background:var(--papel);border:1px solid var(--linha);border-radius:var(--raio);padding:.75rem .5rem .5rem}.graf svg{width:100%;height:auto;display:block}
.legenda{display:flex;flex-wrap:wrap;gap:.4rem 1rem;font-size:.82rem;color:var(--tinta-2);padding:.4rem .5rem 0}.legenda i{display:inline-block;width:.7rem;height:.7rem;border-radius:2px;margin-right:.35rem;vertical-align:-.05rem}
.agenda h2{display:flex;justify-content:space-between;align-items:baseline;gap:1rem}.agenda__t{font-variant-numeric:tabular-nums}
.agenda__d{flex:none;width:4.6rem;font-size:.85rem;font-weight:700;color:var(--tinta-2)}.agenda__c{flex:none;width:.55rem;height:2.1rem;border-radius:3px}
.agenda__n{white-space:normal}.agenda__n a{color:inherit;text-decoration:none}.agenda__n a:hover{text-decoration:underline}.agenda__a{flex:none;min-width:9.5rem;text-align:right}.agenda__a2{display:none}.agenda li.pago .item__v{color:var(--tinta-2);text-decoration:line-through}.agenda li.pago .agenda__n{color:var(--tinta-2)}.link-sec{background:none;border:0;padding:.3rem 0;font:inherit;font-size:.9rem;color:var(--azul);text-decoration:underline;cursor:pointer}.atraso h2{color:var(--vermelho)}.ajustes{margin-top:1.5rem}.ajustes summary{color:var(--azul)}.agenda__d2{display:none}.graf--estreito{display:none}@media(max-width:760px){.agenda__a{display:none}.agenda__a2{display:flex;padding-left:1rem}}@media(max-width:600px){.graf--largo{display:none}.graf--estreito{display:block}.agenda__d{display:none}.agenda__d2{display:inline;font-weight:700}.agenda .item{align-items:flex-start}.agenda__c{height:1.4rem;margin-top:.2rem}}.agenda .item__v{font-variant-numeric:tabular-nums}
.destaque{display:flex;align-items:center;gap:.8rem;text-decoration:none;color:var(--tinta);border:2px solid var(--azul);margin-top:.5rem}
.destaque .ic{width:2rem;height:2rem;color:var(--azul)}
`);

type ChaveMenu = "pagamentos" | "inicio" | "funcionarios" | "socios" | "folha" | "ferias" | "escalas" | "transicao" | "dados" | "equipe" | "historico" | "plano";
interface ItemMenu {
  k: ChaveMenu;
  href: string;
  texto: string;
  ic: keyof typeof ICONES;
}

/** Itens do menu da empresa, em grupos, conforme o papel de quem está acessando. */
function gruposMenu(emp: Empresa): { titulo: string | null; itens: ItemMenu[] }[] {
  const p = permissoes(emp.papel);
  const b = `/e/${emp.id}`;
  const g = (titulo: string | null, itens: (ItemMenu | false)[]) => ({ titulo, itens: itens.filter((x): x is ItemMenu => !!x) });
  return [
    g(null, [{ k: "inicio", href: b, texto: "Início", ic: "casa" }]),
    g("Equipe", [
      { k: "funcionarios", href: `${b}/funcionarios`, texto: "Funcionários", ic: "pessoas" },
      { k: "socios", href: `${b}/socios`, texto: "Sócios", ic: "socio" },
    ]),
    g("Rotina do mês", [
      { k: "folha", href: `${b}/folha`, texto: "Folha do mês", ic: "folha" },
      { k: "ferias", href: `${b}/ferias`, texto: "Férias", ic: "sol" },
      { k: "escalas", href: `${b}/escalas`, texto: "Escalas e ponto", ic: "relogio" },
    ]),
    g("Planejamento", [
      p.verSensivel && { k: "pagamentos", href: `${b}/pagamentos`, texto: "Pagamentos previstos", ic: "calendario" },
      p.verSensivel && { k: "transicao", href: `${b}/transicao-6x1`, texto: "Transição da 6x1", ic: "grafico" },
    ]),
    g("Empresa", [
      p.empresa && { k: "dados", href: `${b}/dados`, texto: "Dados da empresa", ic: "predio" },
      p.equipe && { k: "equipe", href: `${b}/equipe`, texto: "Quem acessa", ic: "chave" },
      p.auditoria && { k: "historico", href: `${b}/historico`, texto: "Histórico de acessos", ic: "escudo" },
      { k: "plano", href: `${b}/plano`, texto: "Plano", ic: "cartao" },
    ]),
  ].filter((x) => x.itens.length);
}

/** Item do menu que corresponde ao caminho aberto. */
function menuAtual(emp: Empresa, caminho: string): ChaveMenu | null {
  const r = caminho.slice(`/e/${emp.id}`.length) || "/";
  if (r === "/") return "inicio";
  const pares: [string, ChaveMenu][] = [
    ["/funcionarios", "funcionarios"], ["/socios", "socios"], ["/folha", "folha"], ["/ferias", "ferias"], ["/escalas", "escalas"],
    ["/transicao-6x1", "transicao"], ["/pagamentos", "pagamentos"], ["/dados", "dados"], ["/equipe", "equipe"], ["/historico", "historico"], ["/plano", "plano"],
  ];
  return pares.find(([pre]) => r === pre || r.startsWith(`${pre}/`))?.[1] ?? null;
}

function listaMenu(emp: Empresa, atual: ChaveMenu | null) {
  return html`${gruposMenu(emp).map(
    (g) => html`<div class="nav__g">${g.titulo ? html`<p class="nav__t">${g.titulo}</p>` : ""}<ul>${g.itens.map(
      (i) => html`<li><a class="nav__i" href="${i.href}" ${i.k === atual ? raw('aria-current="page"') : ""}>${icone(i.ic)}<span>${i.texto}</span></a></li>`,
    )}</ul></div>`,
  )}`;
}

function situacaoMenu(emp: Empresa) {
  const plano = PLANOS[emp.plano] ?? PLANOS.teste;
  const dias = diasAte(emp.teste_ate);
  const texto =
    emp.situacao === "teste"
      ? dias > 0 ? `Teste grátis · ${dias} ${dias === 1 ? "dia" : "dias"}` : "Teste terminou"
      : emp.situacao === "ativa" ? `Plano ${plano.nome}`
        : emp.situacao === "atrasada" ? "Pagamento pendente" : "Sem plano: só consulta";
  return html`<a class="nav__plano" href="/e/${emp.id}/plano" data-tour="teste">${texto}</a>`;
}

/** Menu da empresa: lateral no computador, suspenso no celular. */
function cascaEmpresa(emp: Empresa, caminho: string, corpo: H) {
  const atual = menuAtual(emp, caminho);
  const nomeAtual = gruposMenu(emp).flatMap((g) => g.itens).find((i) => i.k === atual)?.texto ?? "Menu";
  return html`<div class="casca">
<aside class="lateral"><nav aria-label="Menu da empresa" data-tour="menu">
<div class="nav__emp"><strong>${nomeEmpresa(emp)}</strong><a href="/empresas">${icone("trocar")} Trocar empresa</a></div>
${listaMenu(emp, atual)}
${situacaoMenu(emp)}</nav></aside>
<div class="casca__c">
<details class="menu-m" data-tour="menu"><summary><span class="menu-m__t"><span class="menu-m__emp">${nomeEmpresa(emp)}</span><span class="menu-m__pag">${nomeAtual}</span></span><span class="menu-m__b">Menu ${icone("baixo")}</span></summary>
<nav class="menu-m__p" aria-label="Menu da empresa">${listaMenu(emp, atual)}<div class="menu-m__rodape">${situacaoMenu(emp)}<a href="/empresas">${icone("trocar")} Trocar empresa</a></div></nav></details>
${corpo}</div></div>
<script>(function(){var d=document.querySelector(".menu-m");if(!d)return;document.addEventListener("click",function(e){if(d.open&&!d.contains(e.target))d.open=false});document.addEventListener("keydown",function(e){if(e.key==="Escape"&&d.open){d.open=false;d.querySelector("summary").focus()}})})();</script>`;
}

export function layout(titulo: string, corpo: H, o: { usuario?: Usuario | null } = {}) {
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
<meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#1f3b7a">
<title>${titulo} · Cálculo em Dia Empresas</title><link rel="icon" href="https://calculoemdia.com.br/favicon.svg"><style>${CSS}</style></head>
<body><header class="topo"><div class="topo__in"><a class="logo" href="/">${LOGO}<span>Cálculo<span class="logo__d">em Dia</span></span><span class="logo__p">Empresas</span></a>
${o.usuario ? html`<nav class="topo__nav"><a href="/ajuda" data-tour="ajuda">Ajuda</a><form method="post" action="/sair"><button type="submit">Sair</button></form></nav>` : ""}</div></header>
${(() => {
  const ctx = o.usuario ? contexto.getStore() : undefined;
  return ctx && !arquivada(ctx.emp) ? html`<main class="main--casca">${cascaEmpresa(ctx.emp, ctx.caminho, corpo)}</main>` : html`<main>${corpo}</main>`;
})()}
<script>
document.querySelectorAll("[data-mascara]").forEach(function(i){i.addEventListener("input",function(){var d=i.value.replace(/\\D/g,"");var t=i.dataset.mascara;
if(t==="cpf"){d=d.slice(0,11);i.value=d.replace(/(\\d{3})(\\d)/,"$1.$2").replace(/(\\d{3})(\\d)/,"$1.$2").replace(/(\\d{3})(\\d{1,2})$/,"$1-$2")}
if(t==="cnpj"){d=d.slice(0,14);i.value=d.replace(/(\\d{2})(\\d)/,"$1.$2").replace(/(\\d{3})(\\d)/,"$1.$2").replace(/(\\d{3})(\\d)/,"$1/$2").replace(/(\\d{4})(\\d{1,2})$/,"$1-$2")}})});
document.querySelectorAll("form[data-confirma]").forEach(function(f){f.addEventListener("submit",function(e){if(!confirm(f.dataset.confirma))e.preventDefault()})});
</script></body></html>`;
}

// Campos de formulário -------------------------------------------------------

export function campo(
  nome: string,
  rotulo: string,
  v: Valores,
  e: Erros,
  o: { tipo?: string; dica?: string; obrig?: boolean; mascara?: string; modo?: string; cheia?: boolean; auto?: string; passo?: string } = {},
) {
  const erro = e?.[nome];
  return html`<label class="${o.cheia ? "cheia" : ""}">${rotulo}${o.dica ? html` <small>${o.dica}</small>` : ""}
<input name="${nome}" id="${nome}" type="${o.tipo ?? "text"}" value="${v[nome] ?? ""}" ${o.obrig ? raw("required") : ""}
 ${o.mascara ? raw(`data-mascara="${o.mascara}"`) : ""} ${o.modo ? raw(`inputmode="${o.modo}"`) : ""} ${o.auto ? raw(`autocomplete="${o.auto}"`) : ""}
 ${o.passo ? raw(`step="${o.passo}"`) : ""} ${erro ? raw('aria-invalid="true"') : ""}>
${erro ? html`<span class="erro">${erro}</span>` : ""}</label>`;
}

export function escolha(nome: string, rotulo: string, opcoes: [string, string][], v: Valores, o: { cheia?: boolean; dica?: string } = {}) {
  const atual = String(v[nome] ?? opcoes[0][0]);
  return html`<label class="${o.cheia ? "cheia" : ""}">${rotulo}${o.dica ? html` <small>${o.dica}</small>` : ""}<select name="${nome}">
${opcoes.map(([valor, texto]) => html`<option value="${valor}" ${valor === atual ? raw("selected") : ""}>${texto}</option>`)}</select></label>`;
}

export const marcar = (nome: string, rotulo: string, v: Valores, cheia = true) =>
  html`<label class="marcar ${cheia ? "cheia" : ""}"><input type="checkbox" name="${nome}" value="1" ${v[nome] && v[nome] !== "0" ? raw("checked") : ""}> ${rotulo}</label>`;

export const resumoErros = (e: Erros) => (e && Object.keys(e).length ? html`<p class="aviso aviso--erro" role="alert">Confira os campos marcados.</p>` : "");
export const migalha = (href: string, texto: string) => {
  const ctx = contexto.getStore();
  // Com o menu da empresa na tela, o link de volta para o início da empresa é redundante.
  if (ctx && href === `/e/${ctx.emp.id}`) return "";
  return html`<a class="migalha" href="${href}">${icone("voltar")} ${texto}</a>`;
};

// Acesso -------------------------------------------------------------------

export const telaEntrar = (o: { erro?: string; email?: string } = {}) =>
  layout(
    "Entrar",
    html`<div class="centro"><h1>Entrar</h1>
<p>Digite seu e-mail. Enviamos um link para você entrar, sem senha.</p>
${o.erro ? html`<p class="aviso aviso--erro" role="alert">${o.erro}</p>` : ""}
<form class="f" method="post" action="/entrar">
${campo("email", "E-mail", { email: o.email ?? "" }, undefined, { tipo: "email", obrig: true, auto: "email", modo: "email" })}
<button class="botao botao--largo" type="submit">Receber link</button></form>
<p class="mini">Ao entrar, você concorda com a <a href="https://calculoemdia.com.br/privacidade/">política de privacidade</a>.</p></div>`,
  );

export const telaEnviado = (email: string, linkDev?: string) =>
  layout(
    "Confira seu e-mail",
    html`<div class="centro"><h1>Confira seu e-mail</h1>
<p>Se <strong>${email}</strong> puder entrar, o link chega em instantes. Ele vale por 15 minutos.</p>
<p class="mini">Não chegou? Veja a caixa de spam ou <a href="/entrar">peça outro</a>.</p>
${linkDev ? html`<p class="aviso">Ambiente de teste: <a href="${linkDev}">abrir o link</a></p>` : ""}</div>`,
  );

export const telaLink = (token: string) =>
  layout(
    "Entrar",
    html`<div class="centro"><h1>Entrar no Cálculo em Dia Empresas</h1>
<form class="f" method="post" action="/entrar/link"><input type="hidden" name="t" value="${token}">
<button class="botao botao--largo" type="submit">Entrar agora</button></form></div>`,
  );

export const telaLinkInvalido = () =>
  layout(
    "Link expirado",
    html`<div class="centro"><h1>Este link não vale mais</h1><p>Ele já foi usado ou passou de 15 minutos.</p>
<a class="botao botao--largo" href="/entrar">Pedir um novo link</a></div>`,
  );

// Painel -------------------------------------------------------------------

export const telaPainel = (u: Usuario, empresas: EmpresaResumo[]) =>
  layout(
    "Suas empresas",
    html`<h1>Suas empresas</h1>
${
  empresas.length
    ? html`<ul class="lista">${empresas.map(
        (e) => html`<li><a class="item" href="/e/${e.id}">${icone("predio")}<span class="item__t"><span class="item__n">${nomeEmpresa(e)}</span>
<span class="item__s">${mascararCNPJ(e.cnpj)} · ${PAPEL_NOME[e.papel]}</span></span><span class="item__s">${e.ativos} func.</span></a></li>`,
      )}</ul>`
    : html`<div class="cartao"><p><strong>Comece cadastrando sua empresa.</strong></p><p class="mini">Leva um minuto. Depois você adiciona os funcionários.</p></div>`
}
<div class="acoes"><a class="botao" href="/empresas/nova">${icone("mais")} Cadastrar empresa</a></div>
<p class="mini" style="margin-top:2rem">Conectado como ${u.email}</p>`,
    { usuario: u },
  );

// Empresa ------------------------------------------------------------------

const REGIMES_OP: [string, string][] = [
  ["simples", "Simples Nacional"],
  ["presumido", "Lucro Presumido"],
  ["real", "Lucro Real"],
  ["mei", "MEI"],
];

export function telaFormEmpresa(u: Usuario, v: Valores, e: Erros, o: { acao: string; titulo: string; voltar: [string, string]; lgpd?: { id: string; erro?: string } }) {
  return layout(
    o.titulo,
    html`${migalha(o.voltar[0], o.voltar[1])}<h1>${o.titulo}</h1>${resumoErros(e)}
<form class="f" method="post" action="${o.acao}"><div class="grade">
${campo("cnpj", "CNPJ", v, e, { obrig: true, mascara: "cnpj", modo: "numeric" })}
${campo("razao_social", "Razão social", v, e, { obrig: true })}
${campo("nome_fantasia", "Nome fantasia", v, e, { dica: "(opcional)" })}
${escolha("regime", "Regime tributário", REGIMES_OP, v)}
${escolha("uf", "Estado", [["", "Selecione"], ...UFS.map((x) => [x, x] as [string, string])], v)}
${campo("municipio", "Município", v, e, { dica: "(opcional)" })}
${campo("convencao", "Convenção coletiva ou sindicato", v, e, { dica: "(opcional)", cheia: true })}
<details class="cheia"><summary>Encargos (só para Lucro Presumido ou Real)</summary><div class="grade" style="margin-top:.6rem">
${campo("rat", "RAT (%)", v, e, { modo: "decimal", dica: "1, 2 ou 3" })}
${campo("fap", "FAP", v, e, { modo: "decimal", dica: "0,50 a 2,00" })}
${campo("terceiros", "Terceiros (%)", v, e, { modo: "decimal", dica: "ex.: 5,8" })}</div></details>
</div><button class="botao botao--largo" type="submit">Salvar</button></form>
${
  o.lgpd
    ? html`<h2>Seus dados</h2><div class="cartao"><p>Baixe tudo o que a empresa tem no sistema: funcionários, salários, folhas, férias, escalas e histórico.</p>
<a class="botao botao--sec" href="/e/${o.lgpd.id}/dados/exportar">Baixar todos os dados</a></div>
<details class="cartao" style="margin-top:.75rem" ${o.lgpd.erro ? raw("open") : ""}><summary style="color:var(--vermelho)">Excluir a empresa</summary>
<p>Apaga a empresa e todos os dados dela de forma definitiva. Baixe os dados antes. Se houver assinatura, cancele primeiro em Plano.</p>
${o.lgpd.erro ? html`<p class="aviso aviso--erro">${o.lgpd.erro}</p>` : ""}
<form class="f" method="post" action="/e/${o.lgpd.id}/dados/excluir" data-confirma="Excluir a empresa e todos os dados? Isso não pode ser desfeito.">
<label>Para confirmar, digite o CNPJ<input name="cnpj" inputmode="numeric" data-mascara="cnpj" required></label>
<button class="botao botao--perigo" type="submit">Excluir definitivamente</button></form></details>`
    : ""
}`,
    { usuario: u },
  );
}

export function primeirosPassos(emp: Empresa, g: { funcionarios: number; escalas: number; folhas: number; fechadas: number; membros: number }) {
  const passos: [boolean, string, string][] = [
    [true, "Cadastrar a empresa", `/e/${emp.id}/dados`],
    [g.funcionarios > 0, "Adicionar os funcionários", `/e/${emp.id}/funcionarios/novo`],
    [g.escalas > 0, "Montar a escala da equipe", `/e/${emp.id}/escalas/nova`],
    [g.folhas > 0, "Abrir a folha do mês", `/e/${emp.id}/folha`],
    [g.fechadas > 0, "Conferir e fechar a folha", `/e/${emp.id}/folha`],
    [g.membros > 1, "Dar acesso ao contador (opcional)", `/e/${emp.id}/equipe`],
  ];
  const feitos = passos.filter((x) => x[0]).length;
  return html`<div class="cartao" data-tour="passos" style="margin-top:.5rem"><strong>Primeiros passos</strong> <span class="mini">${feitos} de ${passos.length}</span>
<ol class="passos">${passos.map(([ok, texto, href]) => html`<li class="${ok ? "ok" : ""}">${ok ? html`<span>${texto}</span>` : html`<a href="${href}">${texto}</a>`}</li>`)}</ol></div>`;
}

/** Tour da tela da empresa: abre na primeira visita (ou com ?tour=1) e passa pelos pontos principais. */
export function tourEmpresa(emTeste: boolean) {
  const passos = [
    ["menu", "Menu da empresa", "Todas as telas da empresa ficam aqui, em grupos: equipe, rotina do mês (folha, férias, escalas), transição da 6x1 e dados da empresa. No celular, toque em Menu."],
    ["passos", "Primeiros passos", "Mostra o que falta até a primeira folha fechada. Cada item leva direto à tela certa."],
    ["pendencias", "Precisa de atenção", "Folha a fechar, férias a programar ou pagar e prazos do 13º aparecem aqui, com o botão para resolver."],
    ["funcionario", "Cadastre a equipe", "Para cada funcionário: nome, CPF, admissão, salário e jornada. O resto pode ser completado depois."],
    ["folha", "Folha do mês", "Abre com todos os funcionários. Lance só o que variou no mês (horas extras, faltas, comissões) e feche para gerar os holerites."],
    ["transicao", "Transição da 6x1", "Veja, com os dados da sua equipe, quantas horas mudam a partir de 16/12 e quanto custa cobrir com hora extra ou contratação."],
    ...(emTeste ? [["teste", "Seu teste grátis", "Aqui você vê quantos dias faltam e escolhe o plano quando quiser."]] : []),
    ["ajuda", "Ajuda", "Perguntas frequentes, o tour de novo e o Fale conosco para falar com a equipe."],
  ];
  return html`<script>${raw(`(function(){var K="cd-tour-empresa-v1",P=${JSON.stringify(passos)};
var pedido=/[?&]tour=1/.test(location.search),visto=false;try{visto=localStorage.getItem(K)==="1"}catch(e){}
if(visto&&!pedido)return;
function achar(k){var a=document.querySelectorAll('[data-tour="'+k+'"]');for(var j=0;j<a.length;j++)if(a[j].getClientRects().length)return a[j];return null}
var passos=P.filter(function(p){return achar(p[0])});
if(!passos.length)return;
var i=0,luz=document.createElement("div"),cx=document.createElement("div");luz.className="tour-luz";cx.className="tour-caixa";
cx.setAttribute("role","dialog");cx.setAttribute("aria-labelledby","tour-t");cx.setAttribute("aria-describedby","tour-d");
document.body.appendChild(luz);document.body.appendChild(cx);
function fim(){try{localStorage.setItem(K,"1")}catch(e){}luz.remove();cx.remove();document.removeEventListener("keydown",tecla);removeEventListener("resize",pos);removeEventListener("scroll",pos,true);
if(pedido&&history.replaceState)history.replaceState(null,"",location.pathname)}
function alvo(){return achar(passos[i][0])}
function pos(){var el=alvo();if(!el)return;var r=el.getBoundingClientRect(),m=6,w=innerWidth;
luz.style.top=(r.top-m)+"px";luz.style.left=Math.max(4,r.left-m)+"px";luz.style.width=(Math.min(r.right+m,w-4)-Math.max(4,r.left-m))+"px";luz.style.height=(r.height+2*m)+"px";
var cw=Math.min(340,w-32),ch=cx.offsetHeight,top=r.bottom+14;if(top+ch>innerHeight-8&&r.top-14-ch>8)top=r.top-14-ch;if(top+ch>innerHeight-8)top=Math.max(8,innerHeight-ch-8);
cx.style.width=cw+"px";cx.style.top=top+"px";cx.style.left=Math.min(Math.max(16,r.left),w-cw-16)+"px"}
function mostra(){var p=passos[i],el=alvo();el.scrollIntoView({block:"center",inline:"nearest"});
cx.innerHTML='<p class="tour-n">'+(i+1)+' de '+passos.length+'</p><h2 id="tour-t">'+p[1]+'</h2><p id="tour-d">'+p[2]+'</p><div class="tour-b"><button type="button" class="tour-pular">Pular tour</button>'+(i?'<button type="button" class="botao botao--sec tour-volta">Voltar</button>':'')+'<button type="button" class="botao tour-vai">'+(i===passos.length-1?'Concluir':'Próximo')+'</button></div>';
cx.querySelector(".tour-pular").onclick=fim;var v=cx.querySelector(".tour-volta");if(v)v.onclick=function(){i--;mostra()};
cx.querySelector(".tour-vai").onclick=function(){if(i===passos.length-1)fim();else{i++;mostra()}};
pos();cx.querySelector(".tour-vai").focus({preventScroll:true})}
function tecla(e){if(e.key==="Escape")fim()}
document.addEventListener("keydown",tecla);addEventListener("resize",pos);addEventListener("scroll",pos,true);mostra()})();`)}</script>`;
}

// Funcionário ----------------------------------------------------------------

const ESCALAS_OP: [string, string][] = [
  ["5x2", "5x2 (segunda a sexta)"],
  ["6x1", "6x1"],
  ["12x36", "12x36"],
  ["outra", "Outra"],
];

/** Aviso do MEI: um único empregado, com salário mínimo ou piso da categoria (LC 123/2006, art. 18-C). */
export function avisoMei(ativos: number): string {
  return ativos >= 1
    ? "Atenção: o MEI pode ter só um empregado (LC 123/2006, art. 18-C). Registrar um segundo faz a empresa sair do MEI e passar a recolher pelo Simples Nacional ou outro regime. Fale com o contador antes de contratar."
    : "No MEI, o único empregado deve receber o salário mínimo ou o piso da categoria (LC 123/2006, art. 18-C). Salário acima disso tira a empresa do MEI.";
}

export function telaFormFuncionario(u: Usuario, emp: Empresa, v: Valores, e: Erros, o: { acao: string; novo: boolean; voltar: string; aviso?: string }) {
  return layout(
    o.novo ? "Novo funcionário" : "Editar funcionário",
    html`${migalha(o.voltar, "Voltar")}<h1>${o.novo ? "Novo funcionário" : "Editar funcionário"}</h1>${o.aviso ? html`<p class="aviso" role="note">${o.aviso}</p>` : ""}${resumoErros(e)}
<form class="f" method="post" action="${o.acao}"><div class="grade">
${campo("nome", "Nome completo", v, e, { obrig: true, cheia: true, auto: "off" })}
${campo("cpf", "CPF", v, e, { obrig: true, mascara: "cpf", modo: "numeric", auto: "off" })}
${campo("admissao", "Admissão", v, e, { obrig: true, tipo: "date" })}
${o.novo ? campo("salario", "Salário", v, e, { obrig: true, modo: "decimal", dica: "(mensal ou valor da hora)" }) : ""}
${escolha("tipo_salario", "Forma de pagamento", [["mensal", "Mensalista"], ["hora", "Horista"]], v)}
${campo("cargo", "Cargo", v, e)}
${escolha("escala", "Escala", ESCALAS_OP, v)}
${campo("jornada_semanal", "Jornada semanal (horas)", { ...v, jornada_semanal: v.jornada_semanal ?? 44 }, e, { modo: "decimal" })}
${campo("dependentes_ir", "Dependentes no IR", { ...v, dependentes_ir: v.dependentes_ir ?? 0 }, e, { modo: "numeric" })}
${campo("filhos_salario_familia", "Filhos para salário-família", { ...v, filhos_salario_familia: v.filhos_salario_familia ?? 0 }, e, { modo: "numeric", dica: "(até 14 anos)" })}
<details class="cheia"><summary>Mais dados (opcionais)</summary><div class="grade" style="margin-top:.6rem">
${campo("pis", "PIS/NIS", v, e, { modo: "numeric", auto: "off" })}
${campo("nascimento", "Nascimento", v, e, { tipo: "date" })}
${campo("cbo", "CBO", v, e, { modo: "numeric" })}
${campo("banco", "Conta ou chave Pix para pagamento", v, e, { auto: "off" })}
${campo("vale_transporte", "Vale-transporte por mês (R$)", v, e, { modo: "decimal" })}
${campo("adiantamento_pct", "Adiantamento (% do salário)", v, e, { modo: "decimal", dica: "ex.: 40" })}
${escolha("insalubridade", "Insalubridade", [["0", "Não tem"], ["10", "Grau mínimo (10%)"], ["20", "Grau médio (20%)"], ["40", "Grau máximo (40%)"]], v)}
${marcar("periculosidade", "Recebe periculosidade (30%)", v)}
</div></details></div>
<p class="mini">CPF, PIS, nascimento e conta ficam guardados com criptografia.</p>
<button class="botao botao--largo" type="submit">Salvar</button></form>`,
    { usuario: u },
  );
}

/** Página do funcionário: quadro da rescisão já salva. */
export function quadroRescisao(empId: string, fid: string, r: { liquido: number; pagamento: string; motivo: string }, pode: boolean, hoje: string) {
  const b = `/e/${empId}/funcionarios/${fid}`;
  const atrasada = r.pagamento < hoje;
  return html`<div class="cartao"><p><strong>${(MOTIVOS_DESLIGAMENTO.find(([k]) => k === r.motivo)?.[1] ?? r.motivo)}</strong> · líquido ${moeda(r.liquido)}</p>
<p>${atrasada ? html`<span class="selo selo--amarelo">Prazo venceu</span> ` : ""}Pagar até <strong>${dataBR(r.pagamento)}</strong></p>
<div class="acoes"><a class="botao" href="${b}/rescisao/recibo" target="_blank">Demonstrativo para imprimir</a>${pode ? html`<a class="botao botao--sec" href="${b}/rescisao">Ver ou refazer o cálculo</a>` : ""}</div></div>`;
}

export function telaFuncionario(
  u: Usuario,
  emp: Empresa,
  f: Funcionario,
  salarios: Salario[],
  o: { aviso?: string; erros?: Erros; v?: Valores; rescisao?: { liquido: number; pagamento: string; motivo: string } | null } = {},
) {
  const p = permissoes(emp.papel);
  const atual = salarios.find((s) => s.vigencia <= new Date().toISOString().slice(0, 10)) ?? salarios[salarios.length - 1];
  const hoje = new Date().toISOString().slice(0, 10);
  return layout(
    f.nome,
    html`${migalha(`/e/${emp.id}`, nomeEmpresa(emp))}<h1>${f.nome}</h1>
${o.aviso ? html`<p class="aviso aviso--ok" role="status">${o.aviso}</p>` : ""}
${f.desligamento ? html`<p class="aviso">Desligado em ${dataBR(f.desligamento)}.</p>` : ""}
<div class="cartao"><dl class="dados">
<dt>Salário</dt><dd>${moeda(atual?.valor)}${f.tipo_salario === "hora" ? " / hora" : ""}</dd>
<dt>Cargo</dt><dd>${f.cargo ?? "—"}</dd>
<dt>Admissão</dt><dd>${dataBR(f.admissao)}</dd>
<dt>Escala</dt><dd>${f.escala} · ${String(f.jornada_semanal).replace(".", ",")}h por semana</dd>
<dt>Dependentes IR</dt><dd>${f.dependentes_ir}</dd>
${p.verSensivel ? html`<dt>CPF</dt><dd>${f.cpf ? mascararCPF(f.cpf) : "—"}</dd><dt>PIS</dt><dd>${f.pis ?? "—"}</dd>
<dt>Nascimento</dt><dd>${dataBR(f.nascimento)}</dd><dt>Pagamento</dt><dd>${f.banco ?? "—"}</dd>` : ""}
</dl>
${p.editarPessoas ? html`<div class="acoes"><a class="botao botao--sec" href="/e/${emp.id}/funcionarios/${f.id}/editar">Editar dados</a></div>` : ""}</div>

<h2>Histórico de salário</h2>
<div class="rolar"><table class="tabela"><thead><tr><th>Desde</th><th>Valor</th><th>Motivo</th></tr></thead><tbody>
${salarios.map((s) => html`<tr><td>${dataBR(s.vigencia)}</td><td>${moeda(s.valor)}</td><td>${MOTIVO_NOME[s.motivo] ?? s.motivo}</td></tr>`)}
</tbody></table></div>
${
  p.editarPessoas && !f.desligamento
    ? html`<details ${o.erros ? raw("open") : ""}><summary>Registrar novo salário</summary>${resumoErros(o.erros)}
<form class="f" method="post" action="/e/${emp.id}/funcionarios/${f.id}/salario"><div class="grade">
${campo("valor", "Novo salário", o.v ?? {}, o.erros, { obrig: true, modo: "decimal" })}
${campo("vigencia", "Vale a partir de", o.v ?? { vigencia: hoje }, o.erros, { obrig: true, tipo: "date" })}
${escolha("motivo", "Motivo", [["reajuste", "Reajuste"], ["promocao", "Promoção"], ["dissidio", "Dissídio"], ["correcao", "Correção de cadastro"]], o.v ?? {})}
</div><button class="botao" type="submit">Registrar</button></form></details>`
    : ""
}
${
  p.editarPessoas || o.rescisao
    ? html`<h2>Desligamento</h2>${
        o.rescisao
          ? quadroRescisao(emp.id, f.id, o.rescisao, p.editarPessoas, hoje)
          : f.desligamento
            ? html`<p class="aviso">Desligado em ${dataBR(f.desligamento)}, sem rescisão calculada.</p>${p.editarPessoas ? html`<div class="acoes"><a class="botao" href="/e/${emp.id}/funcionarios/${f.id}/rescisao">Calcular a rescisão</a></div>` : ""}`
            : html`<p class="mini">O app calcula as verbas, o prazo de pagamento (10 dias, CLT art. 477) e as guias, e registra o desligamento ao confirmar.</p>
<div class="acoes"><a class="botao botao--perigo" href="/e/${emp.id}/funcionarios/${f.id}/rescisao">Calcular rescisão e desligar</a></div>
<details><summary>Só registrar a data, sem calcular</summary>
<form class="f" method="post" action="/e/${emp.id}/funcionarios/${f.id}/desligar" data-confirma="Registrar o desligamento sem calcular a rescisão?"><div class="grade">
${campo("data", "Último dia trabalhado", { data: hoje }, undefined, { obrig: true, tipo: "date" })}
${escolha("motivo", "Motivo", MOTIVOS_DESLIGAMENTO.map(([k, t]) => [k, t]), {})}
</div><button class="botao botao--sec" type="submit">Registrar desligamento</button></form></details>`
      }${
        f.desligamento && p.editarPessoas
          ? html`<form method="post" action="/e/${emp.id}/funcionarios/${f.id}/reativar" data-confirma="Desfazer o desligamento? A rescisão calculada e os lembretes dela serão apagados."><button class="link-perigo" type="submit">Desfazer desligamento</button></form>`
          : ""
      }`
    : ""
}`,
    { usuario: u },
  );
}

// Sócios ---------------------------------------------------------------------

export const telaSocios = (u: Usuario, emp: Empresa, socios: Socio[], o: { v?: Valores; erros?: Erros; aviso?: string } = {}) => {
  const p = permissoes(emp.papel);
  return layout(
    "Sócios",
    html`${migalha(`/e/${emp.id}`, nomeEmpresa(emp))}<h1>Sócios e pró-labore</h1>
${o.aviso ? html`<p class="aviso aviso--ok" role="status">${o.aviso}</p>` : ""}
<ul class="lista">${
      socios.length
        ? socios.map(
            (s) => html`<li><div class="item"><span class="item__t"><span class="item__n">${s.nome}</span>
<span class="item__s">${s.saida ? `Saiu em ${dataBR(s.saida)}` : `${s.dependentes_ir} dependente(s) no IR`}</span></span><span class="item__v">${moeda(s.pro_labore)}</span></div>
${p.editarPessoas ? html`<details style="padding:0 1rem .8rem"><summary>Alterar</summary><form class="f" method="post" action="/e/${emp.id}/socios/${s.id}"><div class="grade">
${campo("pro_labore", "Pró-labore", { pro_labore: String(s.pro_labore).replace(".", ",") }, undefined, { modo: "decimal" })}
${campo("dependentes_ir", "Dependentes no IR", { dependentes_ir: s.dependentes_ir }, undefined, { modo: "numeric" })}
${campo("saida", "Data de saída da sociedade", { saida: s.saida ?? "" }, undefined, { tipo: "date", dica: "(se saiu)" })}
</div><button class="botao" type="submit">Salvar</button></form></details>` : ""}</li>`,
          )
        : html`<li class="vazio">Nenhum sócio cadastrado.</li>`
    }</ul>
${p.editarPessoas ? html`<h2>Adicionar sócio</h2>${resumoErros(o.erros)}<form class="f" method="post" action="/e/${emp.id}/socios"><div class="grade">
${campo("nome", "Nome completo", o.v ?? {}, o.erros, { obrig: true })}
${campo("cpf", "CPF", o.v ?? {}, o.erros, { obrig: true, mascara: "cpf", modo: "numeric" })}
${campo("pro_labore", "Pró-labore mensal", o.v ?? {}, o.erros, { modo: "decimal" })}
${campo("dependentes_ir", "Dependentes no IR", o.v ?? { dependentes_ir: 0 }, o.erros, { modo: "numeric" })}
</div><button class="botao" type="submit">Adicionar</button></form>` : ""}`,
    { usuario: u },
  );
};

// Equipe e auditoria -----------------------------------------------------------

export const telaEquipe = (u: Usuario, emp: Empresa, d: { membros: Membro[]; convites: Convite[] }, o: { aviso?: string; erro?: string } = {}) => {
  const limite = recursos(emp).acessos;
  const usados = d.membros.length + d.convites.length;
  const cheio = usados >= limite;
  return layout(
    "Quem acessa",
    html`${migalha(`/e/${emp.id}`, nomeEmpresa(emp))}<h1>Quem acessa</h1>
${o.aviso ? html`<p class="aviso aviso--ok" role="status">${o.aviso}</p>` : ""}${o.erro ? html`<p class="aviso aviso--erro" role="alert">${o.erro}</p>` : ""}
<ul class="lista">${d.membros.map(
      (m) => html`<li><div class="item"><span class="item__t"><span class="item__n">${m.email}</span><span class="item__s">${PAPEL_NOME[m.papel]}</span></span>
${m.usuario_id !== u.id ? html`<form method="post" action="/e/${emp.id}/equipe/remover" data-confirma="Remover o acesso de ${m.email}?"><input type="hidden" name="usuario" value="${m.usuario_id}"><button class="botao botao--perigo" type="submit">Remover</button></form>` : html`<span class="selo">Você</span>`}</div></li>`,
    )}
${d.convites.map(
  (c) => html`<li><div class="item"><span class="item__t"><span class="item__n">${c.email}</span><span class="item__s">${PAPEL_NOME[c.papel]} · convite aguardando o primeiro acesso</span></span>
<form method="post" action="/e/${emp.id}/equipe/cancelar"><input type="hidden" name="convite" value="${c.id}"><button class="botao botao--sec" type="submit">Cancelar</button></form></div></li>`,
)}</ul>
${limite !== Infinity ? html`<p class="mini">${usados} de ${limite} acessos do plano ${PLANOS[emp.plano].nome}, contando você.</p>` : ""}
${
  cheio
    ? html`<p class="aviso">Para dar acesso a mais pessoas, <a href="/e/${emp.id}/plano">mude de plano</a>. O Profissional permite até 5 pessoas; o Negócio, sem limite.</p>`
    : html`<h2>Dar acesso</h2><form class="f" method="post" action="/e/${emp.id}/equipe"><div class="grade">
${campo("email", "E-mail da pessoa", {}, undefined, { tipo: "email", obrig: true, modo: "email" })}
${escolha("papel", "Acesso", [["contador", "Contador — vê e altera tudo, menos quem acessa"], ["auxiliar", "Auxiliar — vê a lista, sem dados pessoais"], ["dono", "Dono — acesso total"]], {})}
</div><button class="botao" type="submit">Dar acesso</button></form>
<p class="mini">A pessoa entra com o próprio e-mail em app.calculoemdia.com.br.</p>`
}`,
    { usuario: u },
  );
};

const ACAO_NOME: Record<string, string> = { ver: "Viu", criar: "Cadastrou", alterar: "Alterou", excluir: "Excluiu", exportar: "Exportou", fechar: "Fechou", entrar: "Entrou", desligar: "Desligou", acesso: "Alterou acesso" };

export const telaAuditoria = (u: Usuario, emp: Empresa, registros: RegistroAuditoria[]) =>
  layout(
    "Histórico de acessos",
    html`${migalha(`/e/${emp.id}`, nomeEmpresa(emp))}<h1>Histórico de acessos</h1><p class="mini">Últimos 200 registros.</p>
<div class="rolar"><table class="tabela"><thead><tr><th>Quando</th><th>Quem</th><th>O quê</th></tr></thead><tbody>
${registros.map(
  (r) => html`<tr><td>${new Date(r.quando).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}</td><td>${r.email ?? "—"}</td>
<td>${ACAO_NOME[r.acao] ?? r.acao} ${r.entidade ?? ""}${r.detalhe ? html` <span class="mini">(${r.detalhe})</span>` : ""}</td></tr>`,
)}</tbody></table></div>`,
    { usuario: u },
  );

export const telaNaoEncontrado = (u: Usuario | null) =>
  layout("Não encontrado", html`<div class="centro"><h1>Não encontrado</h1><p>Esta página não existe ou você não tem acesso a ela.</p><a class="botao" href="/">Voltar ao início</a></div>`, { usuario: u });

export const telaLimitePlano = (u: Usuario, emp: Empresa) =>
  layout(
    "Limite do plano",
    html`${migalha(`/e/${emp.id}`, nomeEmpresa(emp))}<h1>Limite do plano atingido</h1>
<p>O plano ${PLANOS[emp.plano].nome} permite até ${PLANOS[emp.plano].limite} funcionários ativos. Para adicionar mais, mude de plano.</p>
<a class="botao" href="/e/${emp.id}/plano">Ver planos</a>`,
    { usuario: u },
  );

/** Ferramenta que o plano atual não inclui. */
export const telaRecursoPlano = (u: Usuario, emp: Empresa, titulo: string, texto: string, plano: "profissional" | "negocio") =>
  layout(
    titulo,
    html`${migalha(`/e/${emp.id}`, nomeEmpresa(emp))}<h1>${titulo}</h1>
<p>${texto}</p>
<p>Esta ferramenta faz parte do plano ${PLANOS[plano].nome}${plano === "profissional" ? " e do Negócio" : ""}. Seu plano atual é o ${PLANOS[emp.plano]?.nome ?? emp.plano}.</p>
${emp.papel === "dono" ? html`<a class="botao" href="/e/${emp.id}/plano">Ver planos</a>` : html`<p class="mini">Só o dono da empresa pode mudar o plano.</p>`}`,
    { usuario: u },
  );

/** Empresa sem plano há mais de 90 dias: dados guardados; só assinar, baixar os dados ou excluir. */
export const telaArquivada = (u: Usuario, emp: Empresa) =>
  layout(
    nomeEmpresa(emp),
    html`${migalha("/empresas", "Empresas")}<h1>${nomeEmpresa(emp)}</h1>
<p class="aviso">A empresa está sem plano há mais de 90 dias. Os dados continuam guardados: escolha um plano para voltar a consultar e lançar.</p>
${
  emp.papel === "dono"
    ? html`<div class="acoes"><a class="botao" href="/e/${emp.id}/plano">Escolher plano</a><a class="botao botao--sec" href="/e/${emp.id}/dados/exportar">Baixar meus dados</a></div>
<details class="cartao" style="margin-top:1rem"><summary style="color:var(--vermelho)">Excluir a empresa</summary>
<p>Apaga a empresa e todos os dados dela de forma definitiva. Baixe os dados antes.</p>
<form class="f" method="post" action="/e/${emp.id}/dados/excluir" data-confirma="Excluir a empresa e todos os dados? Isso não pode ser desfeito.">
<label>Para confirmar, digite o CNPJ<input name="cnpj" inputmode="numeric" data-mascara="cnpj" required></label>
<button class="botao botao--perigo" type="submit">Excluir definitivamente</button></form></details>`
    : html`<p>Fale com o dono da empresa para escolher um plano.</p>`
}`,
    { usuario: u },
  );

export const telaBloqueada = (u: Usuario, emp: Empresa) =>
  layout(
    "Acesso suspenso",
    html`<div class="centro"><h1>Acesso suspenso</h1><p>O acesso de ${nomeEmpresa(emp)} está suspenso no momento. Os dados continuam guardados.</p>
<a class="botao botao--largo" href="/mensagens/nova">Falar com a equipe</a></div>`,
    { usuario: u },
  );
