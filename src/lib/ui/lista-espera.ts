// Inscrição na lista de espera do Cálculo em Dia Empresas, usada pelo convite dos geradores,
// pela janela antes de imprimir e pelo cartão das calculadoras.
const CHAVE = "lista-espera-ok";
const EMAIL = "lista-espera-email";
const FONTE = "lista-espera-fonte";

/**
 * Guarda de onde a pessoa veio (utm_source/utm_campaign ou clique do Google Ads) na primeira página da visita,
 * para a inscrição registrar a origem como "/empresas/?f=google-lista-6x1".
 */
function capturarFonte() {
  try {
    if (sessionStorage.getItem(FONTE)) return;
    const q = new URLSearchParams(location.search);
    const partes = [q.get("utm_source") ?? (q.has("gclid") || q.has("gbraid") || q.has("wbraid") || q.has("kw") ? "google" : ""), q.get("utm_campaign") ?? ""]
      .map((p) => p.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").slice(0, 30))
      .filter(Boolean);
    if (partes.length) sessionStorage.setItem(FONTE, partes.join("-"));
  } catch {}
}
capturarFonte();

/** A visita começou por um anúncio ou link com utm (guardado na sessão). */
export function veioDeCampanha(): boolean {
  try {
    return !!sessionStorage.getItem(FONTE);
  } catch {
    return false;
  }
}

function origemAtual(): string {
  let fonte = "";
  try {
    fonte = sessionStorage.getItem(FONTE) ?? "";
  } catch {}
  let kw = "";
  let canal = "";
  try {
    kw = sessionStorage.getItem("ced-kw") ?? "";
    canal = sessionStorage.getItem("ced-canal") ?? "";
  } catch {}
  const q = new URLSearchParams();
  if (fonte) q.set("f", fonte);
  if (canal) q.set("c", canal);
  if (kw) q.set("kw", kw);
  return q.toString() ? `${location.pathname}?${q}` : location.pathname;
}

export function jaInscrito(): boolean {
  try {
    return !!localStorage.getItem(CHAVE);
  } catch {
    return false;
  }
}

export function emailInscrito(): string {
  try {
    return localStorage.getItem(EMAIL) ?? "";
  } catch {
    return "";
  }
}

export interface Inscricao {
  email: string;
  consentimento: boolean;
  nome?: string;
  whatsapp?: string;
  perfil?: string;
  funcionarios?: string;
  interesses?: string[];
  site?: string;
}

/** Envia a inscrição (ou o complemento dela). Lança erro com a mensagem para mostrar à pessoa. */
export async function inscrever(dados: Inscricao, ondeVeio: string): Promise<void> {
  const r = await fetch("/api/lista-espera", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...dados, origem: origemAtual() }),
  });
  const resposta = await r.json().catch(() => ({}));
  if (!r.ok || !resposta.ok) throw new Error(resposta.erro || "Não foi possível enviar agora. Tente de novo em instantes.");
  const primeira = !jaInscrito();
  try {
    localStorage.setItem(CHAVE, "1");
    localStorage.setItem(EMAIL, dados.email.trim().toLowerCase());
  } catch {}
  if (primeira) (window as unknown as { gtag?: (...a: unknown[]) => void }).gtag?.("event", "lista_espera", { origem: location.pathname, onde: ondeVeio });
  if (primeira) (window as unknown as { medirMeta?: (...a: unknown[]) => void }).medirMeta?.("Lead", { content_name: ondeVeio });
  document.dispatchEvent(new CustomEvent("lista-espera:inscrito"));
}

/**
 * Janela antes de imprimir: aparece sempre que a pessoa ainda não está na lista.
 * Devolve true se a janela abriu (ela mesma chama `imprimir` depois); false se deve imprimir direto.
 */
export function conviteAntesDeImprimir(imprimir: () => void): boolean {
  const dlg = document.getElementById("convite-impressao") as HTMLDialogElement | null;
  if (!dlg || jaInscrito() || typeof dlg.showModal !== "function") return false;
  const email = dlg.querySelector<HTMLInputElement>("#ci-email")!;
  const erro = dlg.querySelector<HTMLElement>("#ci-erro")!;
  const avisar = dlg.querySelector<HTMLButtonElement>("#ci-avisar")!;
  const so = dlg.querySelector<HTMLButtonElement>("#ci-so")!;
  const continuar = dlg.querySelector<HTMLButtonElement>("#ci-continuar");
  erro.hidden = true;
  const fechar = () => {
    dlg.close();
    setTimeout(imprimir, 120);
  };
  avisar.onclick = async () => {
    erro.hidden = true;
    avisar.disabled = true;
    try {
      // O clique no botão, com o texto de autorização logo acima, é o consentimento.
      await inscrever({ email: email.value, consentimento: true }, "antes-de-imprimir");
      dlg.querySelectorAll<HTMLElement>(".ci-passo1, .convite__consent, #ci-botoes, #ci-erro").forEach((el) => (el.hidden = true));
      dlg.querySelector<HTMLElement>("#ci-titulo")!.textContent = "Pronto, você está na lista.";
      const texto = dlg.querySelector<HTMLElement>("#ci-titulo + p");
      if (texto) texto.hidden = true;
      const guia = dlg.querySelector<HTMLElement>("#ci-guia");
      if (guia) guia.hidden = false;
      // Pergunta de um toque antes de imprimir; "Pular e imprimir" segue direto.
      const porte = dlg.querySelector<HTMLElement>("#ci-porte");
      if (porte && perguntarPorte(porte, fechar, "Pular e imprimir")) return;
      if (continuar) {
        continuar.hidden = false;
        continuar.onclick = fechar;
        continuar.focus();
        return;
      }
      fechar();
    } catch (e) {
      erro.textContent = (e as Error).message;
      erro.hidden = false;
    } finally {
      avisar.disabled = false;
    }
  };
  so.onclick = () => {
    fechar();
    // Segunda chance discreta depois da impressão, para quem preferiu só imprimir.
    setTimeout(mostrarAvisoPosImpressao, 800);
  };
  dlg.showModal();
  email.focus();
  return true;
}

/** Linha "Documento pronto. Quer também o guia?" que aparece depois de "Só imprimir" e leva ao convite da página. */
function mostrarAvisoPosImpressao() {
  const aviso = document.getElementById("pos-impressao");
  if (!aviso || jaInscrito()) return;
  aviso.hidden = false;
  document.addEventListener("lista-espera:inscrito", () => (aviso.hidden = true));
  aviso.querySelector<HTMLButtonElement>("[data-pos-guia]")!.onclick = () => {
    (window as unknown as { gtag?: (...a: unknown[]) => void }).gtag?.("event", "pos_impressao_guia");
    aviso.hidden = true;
    const lista = document.getElementById("lista-espera");
    lista?.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => document.getElementById("le-email")?.focus({ preventScroll: true }), 400);
  };
  aviso.querySelector<HTMLButtonElement>("[data-pos-fechar]")!.onclick = () => (aviso.hidden = true);
}

const PORTE = "lista-espera-porte";
const OPCOES_PERFIL: [string, string][] = [
  ["dono", "Dono ou gestor"],
  ["contador", "Contador"],
  ["funcionario", "Funcionário"],
  ["outro", "Outro"],
];
const OPCOES_PORTE: [string, string][] = [
  ["1-3", "1 a 3"],
  ["4-10", "4 a 10"],
  ["11-20", "11 a 20"],
  ["21+", "Mais de 20"],
];
const OPCOES_INTERESSE: [string, string][] = [
  ["holerite", "Holerite todo mês"],
  ["ferias-13", "Férias e 13º"],
  ["escalas", "Escalas"],
  ["ponto", "Ponto pelo celular"],
  ["rescisao", "Rescisão"],
  ["contador", "Envio ao contador"],
];

export function porteRespondido(): boolean {
  try {
    return !!localStorage.getItem(PORTE);
  } catch {
    return false;
  }
}

/**
 * Perguntas de um toque, logo depois da inscrição: quem é a pessoa (dono, contador, funcionário ou outro)
 * e, para o dono, quantos funcionários tem a empresa, o que mais faria diferença e, se quiser, o WhatsApp.
 * Desenha os botões em `alvo`, salva na mesma inscrição e chama `aoTerminar` ao responder ou pular.
 */
export function perguntarPorte(alvo: HTMLElement, aoTerminar?: () => void, textoPular = "Pular") {
  if (porteRespondido() || !jaInscrito()) {
    alvo.hidden = true;
    return false;
  }
  alvo.hidden = false;
  // Se a pergunta for respondida em outro lugar da página, esta some.
  document.addEventListener("lista-espera:porte", () => {
    if (!alvo.dataset.respondeu) alvo.hidden = true;
  });
  const gtag = (...a: unknown[]) => (window as unknown as { gtag?: (...a: unknown[]) => void }).gtag?.(...a);
  // Guarda que a pessoa já respondeu (não pergunta de novo em outra página) e some com as outras perguntas da página.
  const marcar = (valor: string) => {
    try {
      localStorage.setItem(PORTE, valor);
    } catch {}
    alvo.dataset.respondeu = "1";
    document.dispatchEvent(new CustomEvent("lista-espera:porte"));
  };
  const concluir = (valor: string) => {
    marcar(valor);
    alvo.innerHTML = `<p class="porte__obrigado">Obrigado!</p>`;
    setTimeout(() => aoTerminar?.(), 500);
  };
  const desenhar = (pergunta: string, opcoes: [string, string][], aoEscolher: (v: string) => Promise<void>) => {
    alvo.innerHTML = `<p class="porte__pergunta">${pergunta}</p>
      <div class="porte__opcoes">${opcoes.map(([v, t]) => `<button type="button" data-porte="${v}">${t}</button>`).join("")}</div>
      <button type="button" class="porte__pular">${textoPular}</button>
      <p class="porte__erro" role="alert" hidden></p>`;
    const erro = alvo.querySelector<HTMLElement>(".porte__erro")!;
    alvo.querySelector<HTMLButtonElement>(".porte__pular")!.onclick = () => {
      alvo.hidden = true;
      aoTerminar?.();
    };
    alvo.querySelectorAll<HTMLButtonElement>("[data-porte]").forEach((b) => {
      b.onclick = async () => {
        alvo.querySelectorAll("button").forEach((x) => ((x as HTMLButtonElement).disabled = true));
        try {
          await aoEscolher(b.dataset.porte!);
        } catch (e) {
          erro.textContent = (e as Error).message;
          erro.hidden = false;
          alvo.querySelectorAll("button").forEach((x) => ((x as HTMLButtonElement).disabled = false));
        }
      };
    });
  };
  // 1º toque: quem é. Só o dono ou gestor segue para o 2º toque (porte da empresa).
  desenhar("Você é:", OPCOES_PERFIL, async (perfil) => {
    await inscrever({ email: emailInscrito(), consentimento: true, perfil }, "perfil");
    gtag("event", "lista_espera_perfil", { perfil });
    if (perfil !== "dono") return concluir(perfil);
    desenhar("Quantos funcionários tem a empresa?", OPCOES_PORTE, async (funcionarios) => {
      await inscrever({ email: emailInscrito(), consentimento: true, funcionarios }, "porte");
      gtag("event", "lista_espera_porte", { porte: funcionarios });
      marcar(funcionarios);
      // 3º toque: o que mais ajudaria. Depois, o WhatsApp (opcional).
      desenhar("O que mais faria diferença para você?", OPCOES_INTERESSE, async (interesse) => {
        await inscrever({ email: emailInscrito(), consentimento: true, interesses: [interesse] }, "interesse");
        gtag("event", "lista_espera_interesse", { interesse });
        pedirWhatsApp();
      });
    });
  });

  function pedirWhatsApp() {
    alvo.innerHTML = `<p class="porte__pergunta">Quer o aviso de lançamento também no WhatsApp?</p>
      <div class="porte__whats">
        <input type="tel" inputmode="tel" autocomplete="tel" maxlength="16" placeholder="(11) 90000-0000" aria-label="WhatsApp com DDD" />
        <button type="button" class="porte__whats-enviar">Enviar</button>
      </div>
      <button type="button" class="porte__pular">${textoPular}</button>
      <p class="porte__erro" role="alert" hidden></p>`;
    const campo = alvo.querySelector<HTMLInputElement>("input")!;
    const enviar = alvo.querySelector<HTMLButtonElement>(".porte__whats-enviar")!;
    const erro = alvo.querySelector<HTMLElement>(".porte__erro")!;
    alvo.querySelector<HTMLButtonElement>(".porte__pular")!.onclick = () => {
      alvo.hidden = true;
      aoTerminar?.();
    };
    const mandar = async () => {
      erro.hidden = true;
      if (campo.value.replace(/\D/g, "").length < 10) {
        erro.textContent = "Digite o número com DDD, ou toque em pular.";
        erro.hidden = false;
        return;
      }
      enviar.disabled = true;
      try {
        await inscrever({ email: emailInscrito(), consentimento: true, whatsapp: campo.value }, "whatsapp");
        gtag("event", "lista_espera_whatsapp");
        alvo.innerHTML = `<p class="porte__obrigado">Obrigado!</p>`;
        setTimeout(() => aoTerminar?.(), 500);
      } catch (e) {
        erro.textContent = (e as Error).message;
        erro.hidden = false;
        enviar.disabled = false;
      }
    };
    enviar.onclick = mandar;
    campo.onkeydown = (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        mandar();
      }
    };
  }
  return true;
}
