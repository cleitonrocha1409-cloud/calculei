// Feriados estaduais e municipais a partir das regras de public/feriados/<UF>.json
// (geradas por scripts/feriados/gerar.py). Os nacionais continuam em escala.ts.
import { pascoa } from "./holerite";

/** f: data fixa [mês, dia]; p: dias a partir da Páscoa; d: domingo seguinte à data; x: data exata em um ano. */
export interface RegraFeriado {
  n: string;
  f?: [number, number];
  p?: number;
  d?: [number, number];
  x?: Record<string, [number, number]>;
}

export interface DadosUF {
  uf: string;
  estaduais: RegraFeriado[];
  municipios: Record<string, { n: string; f: RegraFeriado[] }>;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

export function dataDaRegra(r: RegraFeriado, ano: number): string | null {
  const exata = r.x?.[String(ano)];
  if (exata) return iso(new Date(Date.UTC(ano, exata[0] - 1, exata[1])));
  if (r.f) return iso(new Date(Date.UTC(ano, r.f[0] - 1, r.f[1])));
  if (r.p !== undefined) {
    const p = pascoa(ano);
    return iso(new Date(Date.UTC(p.getUTCFullYear(), p.getUTCMonth(), p.getUTCDate() + r.p)));
  }
  if (r.d) {
    const base = new Date(Date.UTC(ano, r.d[0] - 1, r.d[1]));
    base.setUTCDate(base.getUTCDate() + ((7 - base.getUTCDay()) % 7));
    return iso(base);
  }
  return null;
}

/** Feriados do estado e da cidade em um ano: data AAAA-MM-DD → nome. */
export function feriadosLocais(dados: DadosUF, ibge: string | null, ano: number, extras: string[] = []): Map<string, string> {
  const m = new Map<string, string>();
  const juntar = (data: string | null, nome: string) => {
    if (!data) return;
    if (!m.has(data)) m.set(data, nome);
  };
  for (const r of dados.estaduais) juntar(dataDaRegra(r, ano), r.n);
  const cidade = ibge ? dados.municipios[ibge] : undefined;
  for (const r of cidade?.f ?? []) juntar(dataDaRegra(r, ano), r.n);
  for (const e of extras) if (e.startsWith(String(ano))) juntar(e, "Feriado informado por você");
  return m;
}

/** Nome sem acento e em minúsculas, para comparar a cidade detectada com a lista do IBGE. */
export const normalizarNome = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/['’`]/g, "")
    .toLowerCase()
    .trim();
