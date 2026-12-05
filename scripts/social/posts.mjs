import { chromium } from "/opt/npm-tools/node_modules/playwright/index.mjs";
import fs from "fs";
// Uso: node scripts/social/posts.mjs <posts.json> <pasta de saída>   (com "npx astro preview --port 4330" rodando, para as fontes)
const [entrada, saida] = process.argv.slice(2);
if (!entrada || !saida) { console.error("Uso: node scripts/social/posts.mjs <posts.json> <pasta>"); process.exit(1); }
fs.mkdirSync(saida, { recursive: true });
const posts = JSON.parse(fs.readFileSync(entrada, "utf8"));
const cores = { azul: ["#1f3b7a", "#ffe27a", "#dbe4f5"], verde: ["#17734a", "#ffe27a", "#d4efe1"], coral: ["#c4573a", "#fff1b8", "#fde2d9"] };
const logo = '<svg viewBox="4 3 36 37" width="48" height="49"><rect x="5" y="8" width="34" height="31" rx="7" fill="#fff"/><rect x="13" y="4" width="4" height="9" rx="2" fill="#ffe27a"/><rect x="27" y="4" width="4" height="9" rx="2" fill="#ffe27a"/><path d="M10 27.5 34 22.5 35 30 11 34.5z" fill="#ffe27a"/><path d="M14 25.5l5.5 5.5L31 19" fill="none" stroke="#1f3b7a" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const p = await b.newPage({ viewport: { width: 1080, height: 1350 } });
await p.goto("http://localhost:4330/");
await p.evaluate(() => document.fonts.ready);
for (const x of posts) {
  const [fundo, destaque, suave] = cores[x.cor];
  const tamNum = x.numero.length > 8 ? 120 : 170;
  await p.evaluate(({ x, fundo, destaque, suave, logo, tamNum }) => {
    document.body.style.margin = "0";
    document.body.innerHTML = `
    <div style="position:fixed;inset:0;width:1080px;height:1350px;background:${fundo};font-family:'Public Sans Variable',sans-serif;color:#fff;overflow:hidden">
      <div style="position:absolute;right:-160px;top:-160px;width:520px;height:520px;border-radius:50%;background:rgba(255,255,255,.07)"></div>
      <div style="position:absolute;left:-120px;bottom:-140px;width:420px;height:420px;border-radius:50%;background:rgba(255,255,255,.06)"></div>
      <div style="position:absolute;left:70px;right:70px;top:66px;bottom:66px;display:flex;flex-direction:column">
        <div style="display:flex;align-items:center;justify-content:space-between">
          <div style="display:flex;align-items:center;gap:14px;font:700 32px 'Bricolage Grotesque Variable',sans-serif;color:${destaque}">${logo}Cálculo em Dia</div>
          <span style="background:rgba(255,255,255,.16);padding:10px 22px;border-radius:999px;font:700 28px 'Public Sans Variable',sans-serif">${x.tag}</span>
        </div>
        <div style="margin-top:70px;font:800 84px/1.04 'Bricolage Grotesque Variable',sans-serif;letter-spacing:-1px">${x.titulo}</div>
        <div style="margin-top:auto;background:#fff;color:#16202a;border-radius:32px;padding:44px 48px">
          <div style="font:800 ${tamNum}px/1 'Bricolage Grotesque Variable',sans-serif;color:${fundo};letter-spacing:-2px">${x.numero}</div>
          <div style="margin-top:20px;font:500 34px/1.3 'Public Sans Variable',sans-serif;color:#33414f">${x.rotulo}</div>
        </div>
        <div style="margin-top:40px;display:flex;align-items:center;justify-content:space-between">
          <span style="background:${destaque};color:#16202a;font:800 36px 'Bricolage Grotesque Variable',sans-serif;padding:20px 32px;border-radius:999px">${x.cta} →</span>
          <span style="font:600 30px 'Public Sans Variable',sans-serif;color:${suave}">calculoemdia.com.br</span>
        </div>
      </div>
    </div>`;
  }, { x, fundo, destaque, suave, logo, tamNum });
  await p.waitForTimeout(120);
  await p.screenshot({ path: `${saida}/post-${x.id}.png`, clip: { x: 0, y: 0, width: 1080, height: 1350 } });
}
await b.close();
