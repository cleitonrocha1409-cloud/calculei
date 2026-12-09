// Feriados estaduais e municipais da empresa (mesma base do site: public/feriados, gerada por scripts/feriados).
// Cada estado é carregado só quando preciso.
import { type DadosUF, feriadosLocais, normalizarNome } from "../../src/lib/trabalhista/feriados-locais";

const ESTADOS: Record<string, () => Promise<{ default: unknown }>> = {
  AC: () => import("../../public/feriados/AC.json"),
  AL: () => import("../../public/feriados/AL.json"),
  AM: () => import("../../public/feriados/AM.json"),
  AP: () => import("../../public/feriados/AP.json"),
  BA: () => import("../../public/feriados/BA.json"),
  CE: () => import("../../public/feriados/CE.json"),
  DF: () => import("../../public/feriados/DF.json"),
  ES: () => import("../../public/feriados/ES.json"),
  GO: () => import("../../public/feriados/GO.json"),
  MA: () => import("../../public/feriados/MA.json"),
  MG: () => import("../../public/feriados/MG.json"),
  MS: () => import("../../public/feriados/MS.json"),
  MT: () => import("../../public/feriados/MT.json"),
  PA: () => import("../../public/feriados/PA.json"),
  PB: () => import("../../public/feriados/PB.json"),
  PE: () => import("../../public/feriados/PE.json"),
  PI: () => import("../../public/feriados/PI.json"),
  PR: () => import("../../public/feriados/PR.json"),
  RJ: () => import("../../public/feriados/RJ.json"),
  RN: () => import("../../public/feriados/RN.json"),
  RO: () => import("../../public/feriados/RO.json"),
  RR: () => import("../../public/feriados/RR.json"),
  RS: () => import("../../public/feriados/RS.json"),
  SC: () => import("../../public/feriados/SC.json"),
  SE: () => import("../../public/feriados/SE.json"),
  SP: () => import("../../public/feriados/SP.json"),
  TO: () => import("../../public/feriados/TO.json"),
};

/** Feriados estaduais e do município da empresa nos anos pedidos (data → nome). Sem UF conhecida, mapa vazio. */
export async function feriadosDaEmpresa(emp: { uf: string | null; municipio: string | null }, anos: number[]): Promise<Map<string, string>> {
  const carregar = emp.uf ? ESTADOS[emp.uf.toUpperCase()] : undefined;
  if (!carregar) return new Map();
  const dados = (await carregar()).default as DadosUF;
  const alvo = emp.municipio ? normalizarNome(emp.municipio) : "";
  const ibge = alvo ? (Object.entries(dados.municipios).find(([, m]) => normalizarNome(m.n) === alvo)?.[0] ?? null) : null;
  const m = new Map<string, string>();
  for (const a of anos) for (const [d, n] of feriadosLocais(dados, ibge, a)) m.set(d, n);
  return m;
}
