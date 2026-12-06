"""Gera public/feriados/<UF>.json com os feriados estaduais e municipais usados nas escalas.

Fonte: repositório aberto joaopbini/feriados-brasil (licença MIT), pasta dados/.
Uso: python3 scripts/feriados/gerar.py <caminho de feriados-brasil/dados>

Cada feriado vira uma regra, para valer também nos anos que a base ainda não tem:
  {"f": [mes, dia]}           data fixa
  {"p": deslocamento}         dias a partir da Páscoa (Corpus Christi = 60, Carnaval = -47)
  {"d": [mes, dia]}           domingo seguinte à data (ou a própria data, se for domingo)
"x" guarda as datas exatas que a base traz para cada ano, quando diferem da regra (feriado mudado por decreto).
Os feriados nacionais ficam de fora: o site já os calcula (src/lib/trabalhista/escala.ts).
"""
import json, sys, os, re, unicodedata
from collections import Counter, defaultdict
from datetime import date, timedelta

BASE = sys.argv[1]
SAIDA = os.path.join(os.path.dirname(__file__), "..", "..", "public", "feriados")
ANOS = [2024, 2025, 2026]


def pascoa(a):
    b = a % 19; c = a // 100; d = a % 100; e = c // 4; f = c % 4
    g = (c + 8) // 25; h = (c - g + 1) // 3; i = (19 * b + c - e - h + 15) % 30
    k = d // 4; l = d % 4; m = (32 + 2 * f + 2 * k - i - l) % 7
    n = (b + 11 * i + 22 * m) // 451; mes = (i + m - 7 * n + 114) // 31; dia = (i + m - 7 * n + 114) % 31 + 1
    return date(a, mes, dia)


def nacionais(a):
    p = pascoa(a)
    fixos = {(1, 1), (4, 21), (5, 1), (9, 7), (10, 12), (11, 2), (11, 15), (11, 20), (12, 25)}
    return {date(a, m, d) for m, d in fixos} | {p - timedelta(days=2)}


def ler(tipo, ano):
    caminho = os.path.join(BASE, "feriados", tipo, "json", f"{ano}.json")
    return json.load(open(caminho)) if os.path.exists(caminho) else []


def dt(s):
    d, m, a = s.split("/")
    return date(int(a), int(m), int(d))


def chave_nome(n):
    n = unicodedata.normalize("NFKD", n.lower()).encode("ascii", "ignore").decode()
    n = re.sub(r"[^a-z ]", " ", n)
    n = n.replace("sexta feira da paixao", "sexta feira santa").replace("paixao de cristo", "sexta feira santa")
    return " ".join(n.split())


def nome_bonito(n):
    n = n.strip()
    return "Feriado municipal" if n.lower() == "feriado municipal" else n


MOVEIS = {"corpus christi": 60, "carnaval": -47, "terca feira de carnaval": -47, "segunda feira de carnaval": -48,
          "quarta feira de cinzas": -46, "cinzas": -46, "pascoa": 0, "sexta feira santa": -2}


def regra(datas, nome=""):
    """datas: {ano: date}. Devolve (regra, excecoes)."""
    k = chave_nome(nome)
    for chave, o in MOVEIS.items():
        if k.startswith(chave):
            return {"p": o}, {a: x for a, x in datas.items() if (x - pascoa(a)).days != o}
    dm = Counter((d.month, d.day) for d in datas.values())
    off = Counter((d - pascoa(a)).days for a, d in datas.items())
    (m, d), n_dm = dm.most_common(1)[0]
    o, n_off = off.most_common(1)[0]
    if n_off > n_dm and n_off >= 2:
        r = {"p": o}
        ex = {a: x for a, x in datas.items() if (x - pascoa(a)).days != o}
    else:
        r = {"f": [m, d]}
        ex = {a: x for a, x in datas.items() if (x.month, x.day) != (m, d)}
    return r, ex


# ---------- estaduais: regras conferidas (dezembro de 2026) ----------
# A base traz alguns erros; estas correções seguem as leis e os calendários oficiais consultados:
# ES: Data Magna (N. Sra. da Penha) é a segunda-feira 8 dias após a Páscoa (Lei 11.010/2019), não 28/04.
# SC: Data Magna 11/08 é transferida para o domingo seguinte (Lei 18.531/2022).
# PE: o único feriado estadual é a Data Magna, 06/03 (Lei 16.241/2017); São João é municipal.
# PB: feriado estadual é 05/08 (Lei 10.601/2015); 26/07 não consta nos calendários oficiais.
# PA: 08/12 é ponto facultativo no estado (feriado municipal em Belém).
# AP: 30/11 (Dia do Evangélico) é ponto facultativo.
# AC: Dia do Católico é 20/01 (Lei 3.137/2016).
# MA: 08/12 é feriado estadual (N. Sra. da Conceição). RR: 29/06 (São Pedro).
REMOVER = {("PE", "dia de sao joao"), ("PB", "homenagem a joao pessoa"), ("PA", "n sra conceicao"),
           ("AP", "dia do evangelico"), ("ES", "aniversario do estado"), ("SC", "dia de santa catarina")}
EXTRAS = {
    "ES": [{"p": 8, "n": "Nossa Senhora da Penha (Data Magna)"}],
    "SC": [{"d": [8, 11], "n": "Dia de Santa Catarina (Data Magna)"}],
    "MA": [{"f": [12, 8], "n": "Nossa Senhora da Conceição"}],
    "RR": [{"f": [6, 29], "n": "Dia de São Pedro"}],
}
FORCAR = {("AC", "dia do catolico"): {"f": [1, 20]}}

est = defaultdict(lambda: defaultdict(dict))
for a in ANOS:
    nac = nacionais(a)
    for x in ler("estadual", a):
        d = dt(x["data"])
        if d in nac:
            continue
        est[x["uf"]][chave_nome(x["nome"])][a] = (d, x["nome"])

estaduais = defaultdict(list)
for uf, porNome in est.items():
    for k, por_ano in porNome.items():
        if (uf, k) in REMOVER:
            continue
        datas = {a: v[0] for a, v in por_ano.items()}
        nome = por_ano[max(por_ano)][1]
        r = FORCAR.get((uf, k))
        if not r:
            r, _ = regra(datas, nome)
        estaduais[uf].append({**r, "n": nome})
for uf, lst in EXTRAS.items():
    estaduais[uf].extend(lst)

# ---------- municipais ----------
mun = defaultdict(lambda: defaultdict(dict))
for a in ANOS:
    nac = nacionais(a)
    for x in ler("municipal", a):
        if not x.get("codigo_ibge"):
            continue
        d = dt(x["data"])
        if d in nac:
            continue
        mun[x["codigo_ibge"]][chave_nome(x["nome"]) + "|" + (f"{d.month}-{d.day}" if chave_nome(x["nome"]) == "feriado municipal" else "")][a] = (d, x["nome"])

UFS = {11: "RO", 12: "AC", 13: "AM", 14: "RR", 15: "PA", 16: "AP", 17: "TO", 21: "MA", 22: "PI", 23: "CE", 24: "RN", 25: "PB",
       26: "PE", 27: "AL", 28: "SE", 29: "BA", 31: "MG", 32: "ES", 33: "RJ", 35: "SP", 41: "PR", 42: "SC", 43: "RS",
       50: "MS", 51: "MT", 52: "GO", 53: "DF"}
municipios = json.load(open(os.path.join(BASE, "localizacao", "municipios", "municipios.json")))
porUF = defaultdict(dict)
for m in municipios:
    uf = UFS[m["codigo_uf"]]
    fer = []
    ultimo = max(ANOS)
    for k, por_ano in mun.get(m["codigo_ibge"], {}).items():
        # Só regras que aparecem no ano mais recente da base (feriados extintos ficam de fora).
        if ultimo not in por_ano:
            continue
        datas = {a: v[0] for a, v in por_ano.items()}
        r, ex = regra(datas, por_ano[ultimo][1])
        if r.get("p") == -2:
            continue
        item = {**r, "n": nome_bonito(por_ano[ultimo][1])}
        if ex:
            item["x"] = {str(a): [x.month, x.day] for a, x in ex.items() if a == ultimo}
            if not item["x"]:
                del item["x"]
        fer.append(item)
    porUF[uf][str(m["codigo_ibge"])] = {"n": m["nome"], "f": fer}

os.makedirs(SAIDA, exist_ok=True)
total = 0
for uf, ms in porUF.items():
    dados = {"uf": uf, "estaduais": estaduais.get(uf, []), "municipios": ms,
             "fonte": "github.com/joaopbini/feriados-brasil (MIT), com correções dos feriados estaduais"}
    json.dump(dados, open(os.path.join(SAIDA, f"{uf}.json"), "w"), ensure_ascii=False, separators=(",", ":"))
    total += sum(1 for v in ms.values() if v["f"])
print("UFs:", len(porUF), "municípios com feriados:", total)

# Lista de cidades para o campo "trocar cidade": [código IBGE, nome, UF], em ordem alfabética.
lista = sorted(([m["codigo_ibge"], m["nome"], UFS[m["codigo_uf"]]] for m in municipios), key=lambda x: (unicodedata.normalize("NFKD", x[1]).encode("ascii", "ignore").decode().lower(), x[2]))
json.dump(lista, open(os.path.join(SAIDA, "municipios.json"), "w"), ensure_ascii=False, separators=(",", ":"))
