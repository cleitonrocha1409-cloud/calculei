// Cartão em imagem (1080x1350) com o resultado, para mandar no WhatsApp ou postar. Tudo é desenhado no aparelho da pessoa.
import { medir } from "./calc-ui";

export interface Cartao {
  abertura: string; // "Com o fim da 6x1, em 2027 eu ganho"
  numero: string; // "52"
  unidade: string[]; // ["dias de folga", "a mais"]
  quadrados: number; // um quadradinho por folga (0 = sem a grade)
  apoio: string[]; // até 2 linhas
  convite: string; // "E você? Faça a sua conta grátis"
  endereco: string; // "calculoemdia.com.br"
}

const L = 1080;
const A = 1350;
const AZUL = "#1f3b7a";
const AMARELO = "#ffe27a";
const TITULO = '"Bricolage Grotesque Variable", system-ui, sans-serif';
const TEXTO = '"Public Sans Variable", system-ui, sans-serif';

function caixa(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, cor: string) {
  c.fillStyle = cor;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}

/** Quebra o texto em linhas que cabem na largura. */
function linhas(c: CanvasRenderingContext2D, texto: string, largura: number): string[] {
  const saida: string[] = [];
  let atual = "";
  for (const palavra of texto.split(" ")) {
    const teste = atual ? `${atual} ${palavra}` : palavra;
    if (atual && c.measureText(teste).width > largura) {
      saida.push(atual);
      atual = palavra;
    } else atual = teste;
  }
  return atual ? [...saida, atual] : saida;
}

export async function desenharCartao(canvas: HTMLCanvasElement, d: Cartao) {
  await Promise.all([document.fonts.load(`700 100px ${TITULO}`, "Folgas 52"), document.fonts.load(`600 40px ${TEXTO}`, "Folgas 52")]).catch(() => {});
  canvas.width = L;
  canvas.height = A;
  const c = canvas.getContext("2d")!;
  const m = 84;
  const util = L - 2 * m;
  c.fillStyle = AZUL;
  c.fillRect(0, 0, L, A);
  c.textBaseline = "alphabetic";

  // Logo
  c.save();
  c.translate(m, 74);
  c.scale(1.75, 1.75);
  c.translate(-4, -3);
  caixa(c, 5, 8, 34, 31, 7, "#fff");
  caixa(c, 13, 4, 4, 9, 2, AMARELO);
  caixa(c, 27, 4, 4, 9, 2, AMARELO);
  c.fillStyle = AMARELO;
  c.fill(new Path2D("M10 27.5 34 22.5 35 30 11 34.5z"));
  c.strokeStyle = AZUL;
  c.lineWidth = 4.2;
  c.lineCap = "round";
  c.lineJoin = "round";
  c.stroke(new Path2D("M14 25.5l5.5 5.5L31 19"));
  c.restore();
  c.fillStyle = "#fff";
  c.font = `700 46px ${TITULO}`;
  c.fillText("Cálculo em Dia", m + 82, 122);

  // Abertura e número
  c.font = `600 50px ${TEXTO}`;
  let y = 260;
  for (const l of linhas(c, d.abertura, util)) {
    c.fillText(l, m, y);
    y += 62;
  }
  c.fillStyle = AMARELO;
  c.font = `700 300px ${TITULO}`;
  y += 200;
  c.fillText(d.numero, m - 10, y);
  const larguraNumero = c.measureText(d.numero).width;
  c.fillStyle = "#fff";
  // A unidade usa a maior letra que cabe ao lado do número.
  const lado = util - larguraNumero - 24;
  let corpo = 80;
  do c.font = `700 ${corpo}px ${TITULO}`;
  while (Math.max(...d.unidade.map((l) => c.measureText(l).width)) > lado && --corpo > 36);
  d.unidade.forEach((l, i) => c.fillText(l, m + larguraNumero + 24, y - (d.unidade.length - 1 - i) * corpo * 1.1 - 8));

  // Um quadradinho por folga
  if (d.quadrados > 0) {
    const porLinha = 13;
    const vao = 14;
    const lado13 = (util - vao * (porLinha - 1)) / porLinha;
    y += 66;
    for (let i = 0; i < d.quadrados; i++) {
      const x = m + (i % porLinha) * (lado13 + vao);
      const yy = y + Math.floor(i / porLinha) * (lado13 + vao);
      caixa(c, x, yy, lado13, lado13, 10, AMARELO);
      c.strokeStyle = AZUL;
      c.lineWidth = 6;
      c.lineCap = "round";
      c.beginPath();
      c.moveTo(x + lado13 * 0.28, yy + lado13 * 0.53);
      c.lineTo(x + lado13 * 0.44, yy + lado13 * 0.68);
      c.lineTo(x + lado13 * 0.73, yy + lado13 * 0.34);
      c.stroke();
    }
    y += Math.ceil(d.quadrados / porLinha) * (lado13 + vao) - vao;
  }

  // Apoio
  c.fillStyle = "#fff";
  c.font = `600 48px ${TEXTO}`;
  y += 104;
  for (const item of d.apoio)
    for (const l of linhas(c, item, util)) {
      c.fillText(l, m, y);
      y += 68;
    }

  // Rodapé
  c.fillStyle = "#fff";
  c.fillRect(0, A - 170, L, 170);
  c.fillStyle = AZUL;
  c.font = `700 46px ${TITULO}`;
  c.fillText(d.convite, m, A - 98);
  c.font = `600 38px ${TEXTO}`;
  c.fillText(d.endereco, m, A - 44);
}

const arquivo = (canvas: HTMLCanvasElement, nome: string) =>
  new Promise<File>((ok, erro) => canvas.toBlob((b) => (b ? ok(new File([b], nome, { type: "image/png" })) : erro(new Error("imagem"))), "image/png"));

/** Abre o menu de compartilhar do celular com a imagem; sem suporte, baixa o arquivo. */
export async function enviarImagem(canvas: HTMLCanvasElement, nome: string, texto: string) {
  const f = await arquivo(canvas, nome);
  medir("compartilhar", { metodo: "imagem" });
  if (navigator.canShare?.({ files: [f] })) {
    try {
      await navigator.share({ files: [f], text: texto });
    } catch (e) {
      if ((e as Error).name !== "AbortError") baixar(f);
    }
    return;
  }
  baixar(f);
}

function baixar(f: File) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(f);
  a.download = f.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
