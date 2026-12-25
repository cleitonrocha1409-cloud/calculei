import { chromium } from "/opt/npm-tools/node_modules/playwright/index.mjs";
const logo = '<svg viewBox="4 3 36 37" width="64" height="66"><rect x="5" y="8" width="34" height="31" rx="7" fill="#fff"/><rect x="13" y="4" width="4" height="9" rx="2" fill="#ffe27a"/><rect x="27" y="4" width="4" height="9" rx="2" fill="#ffe27a"/><path d="M10 27.5 34 22.5 35 30 11 34.5z" fill="#ffe27a"/><path d="M14 25.5l5.5 5.5L31 19" fill="none" stroke="#1f3b7a" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const CORES = { azul: ["#1f3b7a", "#ffe27a", "#dbe4f5"], verde: ["#17734a", "#ffe27a", "#d4efe1"], coral: ["#c4573a", "#fff1b8", "#fde2d9"] };
let A = "#ffe27a", SUB = "#dbe4f5", FUNDO = "#1f3b7a";
const T = (s, c = "#fff", size = 110) => `<div style="font:800 ${size}px/1.05 'Bricolage Grotesque Variable',sans-serif;color:${c};letter-spacing:-1px">${s}</div>`;
const S = (s0, c, size = 46) => { const s = s0.replaceAll("R$ ", "R$\u00a0"); return `<div style="margin-top:28px;font:500 ${size}px/1.3 'Public Sans Variable',sans-serif;color:${c ?? SUB}">${s}</div>`; };
const card = (num, sub0, size = 160) => { const sub = sub0.replaceAll("R$ ", "R$\u00a0"); return `<div style="margin-top:60px;background:#fff;border-radius:40px;padding:56px 56px"><div style="font:800 ${size}px/1 'Bricolage Grotesque Variable',sans-serif;color:${FUNDO};letter-spacing:-3px;white-space:nowrap">${num}</div><div style="margin-top:24px;font:500 44px/1.3 'Public Sans Variable',sans-serif;color:#33414f">${sub}</div></div>`; };
const lista = (itens, ativos, simb = "✓") => `<div style="margin-top:50px;display:flex;flex-direction:column;gap:26px">${itens.map((t, i) => `<div style="display:flex;align-items:center;gap:26px;opacity:${i < ativos ? 1 : 0.28}"><span style="flex:none;width:72px;height:72px;border-radius:50%;background:${i < ativos ? A : "rgba(255,255,255,.3)"};display:grid;place-items:center;font:800 44px sans-serif;color:${FUNDO}">${i < ativos ? simb : ""}</span><span style="font:700 62px/1.1 'Bricolage Grotesque Variable',sans-serif;color:#fff">${t}</span></div>`).join("")}</div>`;
const cta = (l1, l2, txt) => `${T(l1, "#fff", 104)}${T(l2, A, 104)}${S(txt)}<div style="margin-top:50px;align-self:flex-start;display:inline-block;background:${A};color:#16202a;font:800 60px 'Bricolage Grotesque Variable',sans-serif;padding:30px 46px;border-radius:999px">Link na bio</div>${S("calculoemdia.com.br", "#fff", 44)}`;
const semana = (folgas) => `<div style="margin-top:60px;display:grid;grid-template-columns:repeat(7,1fr);gap:14px">${["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((d, i) => { const f = folgas.includes(i); return `<div style="border-radius:22px;padding:26px 0;text-align:center;background:${f ? A : "rgba(255,255,255,.14)"};color:${f ? FUNDO : "#fff"}"><div style="font:800 40px 'Bricolage Grotesque Variable',sans-serif">${d}</div><div style="margin-top:14px;font:600 26px 'Public Sans Variable',sans-serif">${f ? "Folga" : "Trabalha"}</div></div>`; }).join("")}</div>`;

const videos = {
  decimo: ["azul", () => [
    T("Por que a 2ª parcela") + T("do 13º vem menor?", A),
    T("1ª parcela", "#fff", 90) + card("50%", "do 13º, paga sem nenhum desconto"),
    T("Na 2ª parcela", "#fff", 90) + lista(["Desconto do INSS", "Imposto de renda, para salários maiores"], 2, "−"),
    T("Exemplo", A, 90) + S("Salário de <b style='color:#fff'>R$ 3.000</b>", null, 70) + S("Ano inteiro <b style='color:#fff'>trabalhado</b>", null, 70),
    T("1ª parcela", "#fff", 90) + card("R$ 1.500", "paga até 30 de novembro"),
    T("2ª parcela", "#fff", 90) + card("R$ 1.251,40", "depois do INSS de R$ 248,60", 140),
    cta("Faça a sua conta", "grátis.", "Calculadora de 13º salário do Cálculo em Dia"),
  ]],
  escala: ["coral", () => [
    T("A escala 6x1") + T("acaba em 16/12.", A),
    T("Duas folgas", "#fff", 120) + T("por semana", A, 120) + S("para quem tem carteira assinada", null, 52),
    T("Jornada de até", "#fff", 90) + card("42 horas", "por semana, sem redução de salário"),
    T("Loja, padaria,") + T("restaurante?", A) + S("A escala da equipe precisa mudar.", null, 52),
    T("Nova escala 5x2", "#fff", 100) + semana([2, 6]) + S("Exemplo de semana com duas folgas", null, 40),
    T("Folgas e feriados", "#fff", 100) + T("organizados", A, 100) + S("Pronta para imprimir", null, 52),
    cta("Monte a escala", "grátis.", "Montador de escala do Cálculo em Dia"),
  ]],
  horaextra: ["azul", () => [
    T("Hora extra") + T("no fim de ano?", A) + S("Atenção à mudança de 16/12", null, 52),
    T("O salário passa a ser dividido por", "#fff", 76) + T("210 ou 200 horas", A, 120) + S("em vez de 220, com o fim da escala 6x1", null, 46),
    T("Cada hora extra") + T("fica mais cara.", A),
    T("Hoje", A, 90) + card("R$ 15,00", "por hora extra a 50%, com salário de R$ 2.200"),
    T("A partir de 16/12", A, 90) + card("até R$ 16,50", "por hora extra a 50%, com o mesmo salário", 140),
    T("Feriado sem folga") + T("paga em dobro.", A) + S("Hora a 100%", null, 52),
    cta("Calcule a sua", "hora extra grátis.", "Calculadora de hora extra do Cálculo em Dia"),
  ]],
  liquido: ["azul", () => [
    T("R$ 3.000", "#fff", 170) + T("na carteira.", A) + S("Quanto cai na conta?", "#fff", 60),
    T("INSS de 2026", "#fff", 90) + card("− R$ 248,60", "pela tabela progressiva", 140),
    T("Imposto de renda", "#fff", 90) + card("R$ 0", "zerado para quem ganha até R$ 5.000"),
    T("Salário líquido", "#fff", 90) + card("R$ 2.751,40", "o que cai na conta", 140),
    T("Pode descontar mais", "#fff", 90) + lista(["Vale-transporte", "Plano de saúde", "Faltas"], 3, "−"),
    T("Cada caso") + T("é um caso.", A) + S("Faça a conta com o seu salário.", null, 52),
    cta("Descubra o seu", "salário líquido.", "Calculadora de salário líquido do Cálculo em Dia. Grátis"),
  ]],
  holerite: ["coral", () => [
    T("Holerite") + T("à mão ou na planilha?", A),
    T("Preencha", "#fff", 100) + lista(["Dados do funcionário", "Mês de referência"], 2),
    T("Entram no cálculo", "#fff", 90) + lista(["Salário", "Horas extras", "Faltas", "Adicionais", "Vale-transporte"], 5),
    T("Calculado", "#fff", 100) + lista(["INSS de 2026", "Imposto de renda de 2026", "FGTS informado"], 3),
    T("Duas vias", "#fff", 130) + T("para assinar.", A, 130) + S("Pronto para imprimir", null, 52),
    T("Sem cadastro.") + T("Grátis.", A),
    cta("Gere o holerite", "grátis.", "Gerador de holerite do Cálculo em Dia"),
  ]],
  ferias: ["azul", () => [
    T("Vender 10 dias") + T("de férias compensa?", A),
    T("Abono pecuniário", "#fff", 90) + lista(["10 dias + 1/3", "Sem INSS", "Sem imposto de renda"], 3),
    T("Exemplo", A, 90) + S("Salário de <b style='color:#fff'>R$ 3.000</b>", null, 70),
    T("30 dias de descanso", "#fff", 90) + card("R$ 3.631,40", "líquido no pagamento das férias", 140),
    T("20 dias + 10 vendidos", "#fff", 90) + card("R$ 3.784,31", "líquido, e os 10 dias trabalhados entram no salário", 140),
    T("Em troca,") + T("20 dias de descanso.", A),
    cta("Compare", "grátis.", "Calculadora de férias do Cálculo em Dia"),
  ]],
  juros: ["verde", () => [
    T("R$ 200", "#fff", 170) + T("por mês", "#fff") + T("parece pouco.", A),
    T("Em 10 anos", "#fff", 120) + S("Exemplo a <b style='color:#fff'>1% ao mês</b>, com depósito todo mês", null, 56),
    T("Você chegaria a", "#fff", 90) + card("R$ 46 mil", "R$ 46.007,74 no fim dos 10 anos"),
    T("Do seu bolso", "#fff", 90) + card("R$ 24 mil", "120 depósitos de R$ 200"),
    T("Juros sobre juros", "#fff", 90) + card("R$ 22 mil", "o que o dinheiro rendeu"),
    T("Mais tempo,") + T("mais juros.", A) + S("A parte dos juros cresce a cada ano.", null, 52),
    cta("Teste com", "o seu valor.", "Calculadora de juros compostos do Cálculo em Dia. Grátis"),
  ]],
  // Semana 3 (14 a 20/12/2026)
  hora3: ["azul", () => [
    T("16/12:") + T("fim da escala 6x1", A),
    T("Salário igual.", "#fff", 110) + T("Hora mais valiosa.", A, 110),
    T("Exemplo", A, 90) + S("Salário de <b style='color:#fff'>R$ 2.500</b>", null, 70),
    T("Hoje, 44h por semana", "#fff", 80) + card("R$ 11,36", "por hora"),
    T("Com 42h: R$ 11,90", "#fff", 84) + card("R$ 12,50", "por hora com 40h: +10%"),
    T("+52 folgas", "#fff", 140) + T("por ano", A, 120) + S("para quem trabalha 6 dias hoje", null, 52),
    cta("Veja a sua", "nova jornada.", "Minha nova jornada, do Cálculo em Dia. Grátis"),
  ]],
  custo3: ["coral", () => [
    T("Amanhã:", "#fff", 110) + card("44h → 42h", "jornada máxima por semana"),
    T("Faltam horas") + T("na escala.", A),
    T("Exemplo", A, 90) + S("<b style='color:#fff'>5 funcionários</b>", null, 70) + S("de <b style='color:#fff'>R$ 2.000</b> cada", null, 70),
    T("Por mês", "#fff", 90) + card("−43 horas", "de trabalho da equipe"),
    T("Hora extra", "#fff", 90) + card("R$ 1.473", "por mês, com reflexo no descanso e encargos de 70%"),
    T("Contratar", "#fff", 90) + card("R$ 3.400", "por mês, 1 pessoa com encargos") + S("Sem acordo coletivo, a conta muda.", null, 44),
    cta("Compare", "grátis.", "Custo da nova jornada para a empresa, do Cálculo em Dia"),
  ]],
  comecou3: ["coral", () => [
    T("Começou hoje:") + T("acabou a 6x1.", A),
    T("Duas folgas", "#fff", 120) + T("por semana", A, 120) + semana([5, 6]),
    T("Jornada de até", "#fff", 90) + card("42 horas", "por semana, sem redução de salário"),
    T("Sem acordo coletivo", "#fff", 80) + card("8h por dia", "= 40 horas na semana", 140),
    T("Comércio", A, 100) + S("A loja pode abrir todo dia.", "#fff", 60) + S("O que muda é o <b style='color:#fff'>revezamento das folgas</b>.", null, 56),
    T("16/12/2027", "#fff", 110) + card("40 horas", "para todos"),
    cta("Veja a sua", "profissão.", "Fim da 6x1 por profissão, no Cálculo em Dia. Grátis"),
  ]],
  decimo3: ["azul", () => [
    T("2ª parcela do 13º") + T("até 18/12", A),
    T("Por quê?", "#fff", 110) + S("O dia 20 cai num <b style='color:#fff'>domingo</b>.", null, 64),
    T("Salário mínimo", "#fff", 90) + card("R$ 1.621", "ano inteiro trabalhado"),
    T("1ª parcela", "#fff", 90) + card("R$ 810,50", "paga sem desconto"),
    T("INSS do 13º", "#fff", 90) + card("− R$ 121,58", "sobre o 13º inteiro, descontado agora", 140),
    T("2ª parcela", "#fff", 90) + card("R$ 688,92", "o que cai na conta"),
    cta("Calcule o seu", "13º grátis.", "Calculadora de 13º salário do Cálculo em Dia"),
  ]],
  ferias3: ["azul", () => [
    T("Férias coletivas:") + T("quanto você recebe?", A),
    T("Tem 1/3 a mais,", "#fff", 100) + T("mesmo em 10 dias.", A, 100),
    T("Exemplo", A, 90) + S("Salário de <b style='color:#fff'>R$ 2.500</b>", null, 70) + S("<b style='color:#fff'>10 dias</b> de descanso", null, 70),
    T("Férias + 1/3", "#fff", 90) + card("R$ 1.111,11", "R$ 833,33 de férias + R$ 277,78 de 1/3", 140),
    T("Depois do INSS", "#fff", 90) + card("R$ 1.027,78", "líquido", 140),
    T("Pago até") + T("2 dias antes", A) + S("do início das férias", null, 56),
    cta("Calcule as suas", "férias grátis.", "Calculadora de férias do Cálculo em Dia"),
  ]],
  inss3: ["verde", () => [
    T("INSS de dezembro") + T("começa em 22/12", A),
    T("1 salário mínimo", "#fff", 80) + card("Final 1", "recebe em 22/12"),
    T("1 salário mínimo", "#fff", 80) + card("Final 2", "recebe em 23/12"),
    T("1 salário mínimo", "#fff", 80) + card("Finais 3, 4, 5", "em 28, 29 e 30/12", 130),
    T("1 salário mínimo", "#fff", 80) + card("Finais 6 a 0", "de 4 a 8 de janeiro", 130),
    T("Acima do mínimo", "#fff", 90) + card("4 a 8/01", "todos os finais"),
    cta("Veja a sua", "data.", "Calendário do INSS do Cálculo em Dia. Grátis"),
  ]],
  cbs3: ["coral", () => [
    T("1º/01/2027:") + T("começa a CBS", A),
    T("Adeus") + T("PIS e Cofins.", A),
    T("Alíquota de referência", "#fff", 76) + card("10,5%", "aprovada pelo Senado para 2027"),
    T("Produto de R$ 100", "#fff", 80) + lista(["CBS: R$ 10,40", "IBS: R$ 0,10"], 2, "+"),
    T("Preço final", "#fff", 90) + card("R$ 110,50", "alíquota padrão, sem tributos antes", 140),
    T("Redução de 60%", "#fff", 90) + card("R$ 104,20", "saúde, educação e outros", 140),
    cta("Simule o", "seu preço.", "CBS e IBS no preço, do Cálculo em Dia. Grátis"),
  ]],
  // Semana 5 (28/12/2026 a 03/01/2027)
  minimo5: ["azul", () => [
    T("Salário mínimo") + T("de 2027", A),
    T("A partir de 1º/01", "#fff", 90) + card("R$ 1.743", "por mês"),
    T("Aumento", "#fff", 90) + card("+ R$ 122", "7,53% a mais que os R$ 1.621 de 2026", 150),
    T("Jornada de 42h", "#fff", 90) + card("R$ 8,30", "por hora"),
    T("Diária", "#fff", 90) + card("R$ 58,10", "por dia"),
    T("Na conta,") + T("em fevereiro", A) + S("no salário de janeiro, pago no início de fevereiro", null, 48),
    cta("Veja o valor", "da sua hora.", "Minha nova jornada, do Cálculo em Dia. Grátis"),
  ]],
  pis5: ["verde", () => [
    T("PIS de 2026:") + T("corre!", A),
    T("Prazo final", "#fff", 90) + card("30/12", "amanhã, quarta-feira"),
    T("Vale para") + T("todos", A) + S("os meses de nascimento", null, 56),
    T("Onde sacar", "#fff", 90) + lista(["PIS: Caixa", "Pasep: Banco do Brasil"], 2),
    T("Ainda não sacados", "#fff", 84) + card("R$ 263 mi", "em 240 mil pagamentos (MTE, 21/12)", 150),
    T("PIS 2027", "#fff", 110) + T("datas previstas", A, 100) + S("pelo mês de nascimento", null, 52),
    cta("Veja o", "calendário.", "Calendário do PIS do Cálculo em Dia. Grátis"),
  ]],
  anonovo5: ["azul", () => [
    T("Trabalha no") + T("1º de janeiro?", A),
    T("Sem folga em outro dia,", "#fff", 80) + card("100%", "hora paga em dobro"),
    T("Exemplo", A, 90) + S("Salário de <b style='color:#fff'>R$ 1.743</b>", null, 70) + S("Jornada de <b style='color:#fff'>42h</b>", null, 70),
    T("Valor da hora", "#fff", 90) + card("R$ 8,30", "R$ 1.743 ÷ 210 horas"),
    T("8h no feriado", "#fff", 90) + card("R$ 132,80", "hora extra a 100%", 140),
    T("Com o DSR", "#fff", 90) + card("R$ 181,09", "reflexo no descanso semanal", 140),
    cta("Calcule a sua", "hora extra grátis.", "Calculadora de hora extra do Cálculo em Dia"),
  ]],
  meta5: ["verde", () => [
    T("Meta 2027:") + T("R$ 200 por mês", A),
    T("Exemplo", A, 90) + S("<b style='color:#fff'>1% ao mês</b>", null, 70) + S("antes de imposto", null, 56),
    T("Em 1 ano", "#fff", 90) + card("R$ 2.400", "do seu bolso"),
    T("Você chega a", "#fff", 90) + card("R$ 2.536,50", "R$ 136,50 de juros", 140),
    T("Em 5 anos", "#fff", 90) + card("R$ 12.000", "do seu bolso"),
    T("Total", "#fff", 90) + card("R$ 16.333,93", "R$ 4.333,93 de juros sobre juros", 130),
    cta("Simule a", "sua meta.", "Calculadora de juros compostos do Cálculo em Dia. Grátis"),
  ]],
  ferias5: ["azul", () => [
    T("Férias") + T("em janeiro?", A),
    T("Tem 1/3", "#fff", 120) + T("a mais.", A, 120),
    T("Exemplo", A, 90) + S("Salário de <b style='color:#fff'>R$ 2.500</b>", null, 70) + S("<b style='color:#fff'>30 dias</b> de descanso", null, 70),
    T("Férias + 1/3", "#fff", 90) + card("+ R$ 833,33", "de 1/3 sobre R$ 2.500 de férias", 140),
    T("Antes dos descontos", "#fff", 84) + card("R$ 3.333,33", "o INSS segue a tabela de 2027", 140),
    T("Pago até") + T("2 dias antes", A) + S("do início das férias", null, 56),
    cta("Calcule as suas", "férias grátis.", "Calculadora de férias do Cálculo em Dia"),
  ]],
  cbs5: ["coral", () => [
    T("Reforma tributária:") + T("mudou a data", A),
    T("CBS", "#fff", 110) + card("1º/03/2027", "início da cobrança (STF, 21/12)", 130),
    T("Janeiro e fevereiro", "#fff", 84) + lista(["PIS e Cofins", "ICMS e ISS"], 2),
    T("Referência", "#fff", 90) + card("10,5%", "alíquota da CBS aprovada pelo Senado"),
    T("Em 2027", "#fff", 90) + lista(["CBS: 10,4%", "IBS: 0,1%"], 2, "+"),
    T("Produto de R$ 100", "#fff", 80) + card("R$ 110,50", "alíquota padrão, a partir de março", 140),
    cta("Simule o", "seu preço.", "CBS e IBS no preço, do Cálculo em Dia. Grátis"),
  ]],
  emprestimo5: ["verde", () => [
    T("Contas de") + T("janeiro?", A) + S("IPVA, IPTU, material escolar…", null, 56),
    T("Exemplo", A, 90) + S("Empréstimo de <b style='color:#fff'>R$ 2.000</b>", null, 70) + S("em <b style='color:#fff'>12 parcelas</b>", null, 70),
    T("Juros", "#fff", 90) + card("4% ao mês", "taxa do exemplo", 140),
    T("Parcela", "#fff", 90) + card("R$ 213,10", "por mês"),
    T("Total pago", "#fff", 90) + card("R$ 2.557,20", "em 12 meses", 140),
    T("Só de juros", "#fff", 90) + card("R$ 557,20", "quase 28% do valor emprestado", 140),
    cta("Descubra a", "taxa real.", "Simulador de empréstimo do Cálculo em Dia. Grátis"),
  ]],
};

// Uso: node scripts/social/reels.mjs [nome-do-video]   (com "npx astro preview --port 4330" rodando)
// Edite o objeto "videos" acima: 7 cenas por vídeo, uma por frase da narração.
// O conteúdo fica entre 230px e 1220px de altura: as legendas automáticas do vidIQ ocupam a faixa de ~70% da altura.
// Saída: public/social/videos/<nome>-<n>b.png. Use nomes novos a cada semana (o CDN guarda arquivos antigos em cache).
const so = process.argv[2];
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
await p.goto("http://localhost:4330/");
await p.evaluate(() => document.fonts.ready);
for (const [nome, [cor, fn]] of Object.entries(videos)) {
  if (so && so !== nome) continue;
  [FUNDO, A, SUB] = CORES[cor];
  const lista_ = fn();
  let i = 1;
  for (const conteudo of lista_) {
    await p.evaluate(({ fundo, conteudo, logo, A }) => {
      document.body.style.margin = "0";
      document.body.innerHTML = `<div style="position:fixed;inset:0;width:1080px;height:1920px;background:${fundo};overflow:hidden;font-family:'Public Sans Variable',sans-serif">
        <div style="position:absolute;right:-200px;top:-200px;width:640px;height:640px;border-radius:50%;background:rgba(255,255,255,.07)"></div>
        <div style="position:absolute;left:-160px;bottom:380px;width:460px;height:460px;border-radius:50%;background:rgba(255,255,255,.05)"></div>
        <div style="position:absolute;left:80px;top:150px;display:flex;align-items:center;gap:18px;font:700 44px 'Bricolage Grotesque Variable',sans-serif;color:${A}">${logo}Cálculo em Dia</div>
        <div id="c" style="position:absolute;left:80px;right:80px;top:230px;bottom:700px;display:flex;flex-direction:column;justify-content:center;zoom:1.12">${conteudo}</div>
      </div>`;
    }, { fundo: FUNDO, conteudo, logo: logo.replace(/#1f3b7a/, FUNDO), A });
    await p.waitForTimeout(80);
    await p.evaluate(() => { for (const e of document.querySelectorAll("#c *")) { if (getComputedStyle(e).whiteSpace !== "nowrap") continue; let f = parseFloat(getComputedStyle(e).fontSize); while (e.scrollWidth > e.clientWidth + 1 && f > 60) { f -= 4; e.style.fontSize = f + "px"; } } });
    const over = await p.evaluate(() => { const c = document.getElementById("c"); const r = [...c.querySelectorAll("*")].filter(e => e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).whiteSpace === "nowrap").length; return { h: c.scrollHeight > c.clientHeight + 2, w: r }; });
    if (over.h || over.w) console.log("ESTOURO", nome, i, JSON.stringify(over));
    await p.screenshot({ path: `public/social/videos/${nome}-${i}b.png`, clip: { x: 0, y: 0, width: 1080, height: 1920 } });
    i++;
  }
}
await b.close();
console.log("ok");
