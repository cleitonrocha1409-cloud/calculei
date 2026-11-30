// Criptografia do Cálculo em Dia Empresas.
// - Dados pessoais sensíveis (CPF, PIS, nascimento, conta bancária): AES-256-GCM com a chave APP_CHAVE.
// - Busca e unicidade sem expor o dado: HMAC-SHA256 com a mesma chave (derivada para outro uso).
// - Tokens de acesso e de sessão: só o SHA-256 vai para o banco.

const enc = new TextEncoder();
const dec = new TextDecoder();

const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b)));
const deB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64url = (b: Uint8Array) => b64(b).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export interface Chaves {
  cifra: CryptoKey;
  hmac: CryptoKey;
}

const cache = new Map<string, Promise<Chaves>>();

/** Deriva as chaves de cifra e de HMAC a partir do segredo APP_CHAVE (base64 de 32 bytes). */
export function chaves(segredo: string | undefined): Promise<Chaves> {
  if (!segredo) throw new Error("APP_CHAVE não configurada");
  let c = cache.get(segredo);
  if (!c) {
    c = (async () => {
      const bruto = deB64(segredo);
      if (bruto.length < 32) throw new Error("APP_CHAVE precisa ter 32 bytes");
      const base = await crypto.subtle.importKey("raw", bruto, "HKDF", false, ["deriveKey"]);
      const derivar = (info: string, alg: Parameters<typeof crypto.subtle.deriveKey>[2], usos: Parameters<typeof crypto.subtle.deriveKey>[4]) =>
        crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: enc.encode(info) }, base, alg, false, usos);
      return {
        cifra: await derivar("calculoemdia/cifra/v1", { name: "AES-GCM", length: 256 }, ["encrypt", "decrypt"]),
        hmac: await derivar("calculoemdia/hmac/v1", { name: "HMAC", hash: "SHA-256", length: 256 }, ["sign"]),
      };
    })();
    cache.set(segredo, c);
  }
  return c;
}

/** Cifra um texto. Formato guardado: "v1.<iv>.<cifrado>" (base64). Vazio continua vazio. */
export async function cifrar(k: Chaves, texto: string | null | undefined): Promise<string | null> {
  if (texto === null || texto === undefined || texto === "") return null;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k.cifra, enc.encode(texto));
  return `v1.${b64(iv)}.${b64(c)}`;
}

export async function decifrar(k: Chaves, guardado: string | null | undefined): Promise<string | null> {
  if (!guardado) return null;
  const [v, iv, c] = guardado.split(".");
  if (v !== "v1" || !iv || !c) throw new Error("formato cifrado desconhecido");
  const p = await crypto.subtle.decrypt({ name: "AES-GCM", iv: deB64(iv) }, k.cifra, deB64(c));
  return dec.decode(p);
}

/** HMAC em hexadecimal (para CPF: só dígitos). */
export async function marca(k: Chaves, texto: string): Promise<string> {
  const s = await crypto.subtle.sign("HMAC", k.hmac, enc.encode(texto));
  return [...new Uint8Array(s)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export async function sha256(texto: string): Promise<string> {
  const b = await crypto.subtle.digest("SHA-256", enc.encode(texto));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** Token aleatório para link de acesso ou sessão (32 bytes, base64url). */
export const tokenAleatorio = () => b64url(crypto.getRandomValues(new Uint8Array(32)));

/** Identificador curto e aleatório para registros (16 caracteres). */
export const novoId = () => b64url(crypto.getRandomValues(new Uint8Array(12)));
