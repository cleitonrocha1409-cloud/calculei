// Feriados da cidade nas escalas, sem pedir nada ao usuário: a cidade vem da conexão
// (rota /api/local do worker) e pode ser trocada com um toque. Nada é enviado ao servidor.
import { feriadosLocais, normalizarNome, type DadosUF } from "../trabalhista/feriados-locais";

interface Cidade {
  ibge: string | null;
  nome: string | null;
  uf: string;
}

const CHAVE = "calc-cidade";
const CHAVE_EXTRAS = "calc-feriados-extras";
const cacheUF = new Map<string, Promise<DadosUF | null>>();
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function carregarUF(uf: string) {
  if (!cacheUF.has(uf))
    cacheUF.set(
      uf,
      fetch(`/feriados/${uf}.json`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    );
  return cacheUF.get(uf)!;
}

function ler<T>(chave: string, padrao: T): T {
  try {
    return JSON.parse(localStorage.getItem(chave) || "null") ?? padrao;
  } catch {
    return padrao;
  }
}
function gravar(chave: string, valor: unknown) {
  try {
    localStorage.setItem(chave, JSON.stringify(valor));
  } catch {}
}

async function detectar(): Promise<Cidade | null> {
  try {
    const r = await fetch("/api/local", { cache: "no-store" });
    if (!r.ok) return null;
    const { cidade, uf } = (await r.json()) as { cidade?: string; uf?: string };
    if (!uf || !/^[A-Z]{2}$/.test(uf)) return null;
    const dados = await carregarUF(uf);
    if (!dados) return null;
    const alvo = normalizarNome(cidade || "");
    const achado = Object.entries(dados.municipios).find(([, m]) => normalizarNome(m.n) === alvo);
    return achado ? { ibge: achado[0], nome: achado[1].n, uf } : { ibge: null, nome: null, uf };
  } catch {
    return null;
  }
}

export interface FeriadosDaCidade {
  /** Feriados estaduais, municipais e informados pelo usuário no ano (AAAA-MM-DD → nome). */
  doAno(ano: number): Map<string, string>;
  /** "Campinas (SP)" ou "SP", para a legenda. */
  local(): string | null;
}

/** Monta o aviso da cidade dentro de `el` e chama `aoMudar` quando os feriados mudam. */
export function iniciarFeriadosLocais(el: HTMLElement, aoMudar: () => void): FeriadosDaCidade {
  let cidade: Cidade | null = ler<Cidade | null>(CHAVE, null);
  let dados: DadosUF | null = null;
  let extras: string[] = ler<string[]>(CHAVE_EXTRAS, []);
  let aberto = false;

  const nomeLocal = () => (cidade ? (cidade.nome ? `${cidade.nome} (${cidade.uf})` : `estado de ${cidade.uf}`) : null);

  function desenhar() {
    const temMunicipais = !!(cidade?.ibge && dados?.municipios[cidade.ibge]?.f.length);
    let linha: string;
    if (!cidade) linha = `Só os feriados nacionais estão na escala. <button type="button" class="fer-local__trocar">Incluir os da sua cidade</button>`;
    else if (cidade.nome && temMunicipais)
      linha = `Feriados de <strong>${esc(nomeLocal()!)}</strong> incluídos. <button type="button" class="fer-local__trocar">Trocar cidade</button>`;
    else if (cidade.nome)
      linha = `Feriados do estado incluídos. Não temos os feriados municipais de <strong>${esc(nomeLocal()!)}</strong>. <button type="button" class="fer-local__trocar">Trocar cidade</button>`;
    else linha = `Feriados do <strong>${esc(nomeLocal()!)}</strong> incluídos. <button type="button" class="fer-local__trocar">Escolher a cidade</button>`;

    const chips = extras
      .map((d) => `<span class="fer-local__chip">${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)} <button type="button" data-tirar="${d}" aria-label="Tirar ${d}">×</button></span>`)
      .join("");
    el.innerHTML = `<p class="fer-local__linha">${linha}</p>
      ${chips ? `<p class="fer-local__chips">Datas que você incluiu: ${chips}</p>` : ""}
      <div class="fer-local__painel" ${aberto ? "" : "hidden"}>
        <label class="fer-local__rotulo" for="fer-cidade">Cidade</label>
        <input id="fer-cidade" list="fer-cidades" autocomplete="off" placeholder="Digite o nome da cidade" />
        <datalist id="fer-cidades"></datalist>
        <label class="fer-local__rotulo" for="fer-extra">Outra data de folga, se houver (ponto facultativo, feriado que faltou)</label>
        <span class="fer-local__extra"><input id="fer-extra" type="date" /><button type="button" class="fer-local__add">Incluir</button></span>
      </div>
      <p class="fer-local__nota">Confira os feriados da sua cidade com a prefeitura ou o sindicato.</p>`;
  }

  async function aplicar(c: Cidade | null, salvar: boolean) {
    cidade = c;
    dados = c ? await carregarUF(c.uf) : null;
    if (salvar && c) gravar(CHAVE, c);
    desenhar();
    aoMudar();
  }

  let lista: Promise<[number, string, string][]> | null = null;
  el.addEventListener("click", async (e) => {
    const alvo = e.target as HTMLElement;
    if (alvo.closest(".fer-local__trocar")) {
      aberto = !aberto;
      desenhar();
      if (aberto) {
        lista ??= fetch("/feriados/municipios.json").then((r) => r.json());
        const itens = await lista;
        const dl = el.querySelector("#fer-cidades")!;
        dl.innerHTML = itens.map(([, n, uf]) => `<option value="${esc(n)} - ${uf}"></option>`).join("");
        el.querySelector<HTMLInputElement>("#fer-cidade")?.focus();
      }
    } else if (alvo.closest(".fer-local__add")) {
      const v = el.querySelector<HTMLInputElement>("#fer-extra")!.value;
      if (v && !extras.includes(v)) {
        extras = [...extras, v].sort();
        gravar(CHAVE_EXTRAS, extras);
        desenhar();
        aoMudar();
      }
    } else if (alvo.dataset.tirar) {
      extras = extras.filter((d) => d !== alvo.dataset.tirar);
      gravar(CHAVE_EXTRAS, extras);
      desenhar();
      aoMudar();
    }
  });
  el.addEventListener("change", async (e) => {
    const alvo = e.target as HTMLInputElement;
    if (alvo.id !== "fer-cidade" || !lista) return;
    const [nome, uf] = alvo.value.split(" - ");
    const achado = (await lista).find(([, n, u]) => n === nome?.trim() && u === uf?.trim());
    if (!achado) return;
    aberto = false;
    await aplicar({ ibge: String(achado[0]), nome: achado[1], uf: achado[2] }, true);
  });

  desenhar();
  (async () => {
    const c = cidade ?? (await detectar());
    await aplicar(c, false);
  })();

  return {
    doAno: (ano) => (dados ? feriadosLocais(dados, cidade?.ibge ?? null, ano, extras) : feriadosLocais({ uf: "", estaduais: [], municipios: {} }, null, ano, extras)),
    local: nomeLocal,
  };
}
