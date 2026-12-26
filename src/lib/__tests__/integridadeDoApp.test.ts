import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

/** Rede de segurança estrutural: não chama banco nem Meta. Pega o erro mais comum de reorganizar um app:
 * link que aponta para tela que não existe mais, rotina agendada sem rota, e página fora da lista do
 * acesso restrito. */

const RAIZ = path.resolve(__dirname, "../../..");
const SRC = path.join(RAIZ, "src");

function arquivos(dir: string, saida: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === "node_modules" || e.name === "__tests__" || e.name === ".next") continue;
      arquivos(p, saida);
    } else saida.push(p);
  }
  return saida;
}

const todos = arquivos(SRC);

/** "src/app/(app)/campanhas/[id]/page.tsx" -> "/campanhas/[id]" */
function rotaDe(arquivo: string, nome: "page.tsx" | "route.ts"): string | null {
  const rel = path.relative(path.join(SRC, "app"), arquivo).split(path.sep);
  if (rel[rel.length - 1] !== nome) return null;
  const segs = rel.slice(0, -1).filter((s) => !/^\(.*\)$/.test(s));
  return "/" + segs.join("/");
}

const paginas = todos.map((f) => rotaDe(f, "page.tsx")).filter((r): r is string => r !== null);
const apis = todos.map((f) => rotaDe(f, "route.ts")).filter((r): r is string => r !== null);

const virarRegex = (rota: string) => new RegExp("^" + rota.replace(/\[\[?\.{0,3}[^\]]+\]?\]/g, "[^/]+").replace(/\//g, "\\/") + "$");
const padroesPagina = paginas.map(virarRegex);
const padroesApi = apis.map(virarRegex);

function limpar(h: string): string {
  let x = h.replace(/\$\{[^}]*\}/g, "x");
  x = x.split("?")[0].split("#")[0];
  if (x.length > 1 && x.endsWith("/")) x = x.slice(0, -1);
  return x;
}

const PADROES_LINK = [
  /href=\{?\s*["'`](\/[^"'`\s]*)["'`]/g,
  /href:\s*["'`](\/[^"'`\s]*)["'`]/g,
  /redirect\(\s*["'`](\/[^"'`\s]*)["'`]/g,
  /router\.push\(\s*["'`](\/[^"'`\s]*)["'`]/g,
  /limparAmbiente\(\s*["'`](\/[^"'`\s]*)["'`]/g,
];

describe("links internos", () => {
  it("todo link fixo do código aponta para uma página ou rota de API que existe", () => {
    const orfaos: string[] = [];
    for (const f of todos.filter((x) => /\.(ts|tsx)$/.test(x))) {
      const texto = fs.readFileSync(f, "utf8");
      for (const re of PADROES_LINK) {
        for (const m of texto.matchAll(re)) {
          const alvo = limpar(m[1]);
          if (alvo === "/" || /\.[a-z0-9]{2,5}$/i.test(alvo) || alvo.startsWith("/_next")) continue;
          const existe = [...padroesPagina, ...padroesApi].some((r) => r.test(alvo));
          if (!existe) orfaos.push(`${path.relative(RAIZ, f)} -> ${m[1]}`);
        }
      }
    }
    expect([...new Set(orfaos)]).toEqual([]);
  });
});

describe("rotinas agendadas (crons)", () => {
  const vercel = JSON.parse(fs.readFileSync(path.join(RAIZ, "vercel.json"), "utf8")) as { crons: Array<{ path: string; schedule: string }> };
  const caminhos = [...new Set(vercel.crons.map((c) => c.path))];
  const nomes = caminhos.map((c) => c.replace("/api/cron/", ""));

  it("todo cron do vercel.json tem a rota correspondente", () => {
    const faltando = caminhos.filter((c) => !padroesApi.some((r) => r.test(c)));
    expect(faltando).toEqual([]);
  });

  it("toda rota em /api/cron está agendada no vercel.json (ou é conhecida como manual)", () => {
    const rotasCron = apis.filter((a) => a.startsWith("/api/cron/"));
    const naoAgendadas = rotasCron.filter((a) => !caminhos.includes(a));
    expect(naoAgendadas).toEqual([]);
  });

  it("toda rotina em ROTINAS (alerta 'parou de rodar') existe no vercel.json", () => {
    const texto = fs.readFileSync(path.join(SRC, "lib/cronRegistro.ts"), "utf8");
    const bloco = texto.slice(texto.indexOf("export const ROTINAS"));
    const chaves = [...bloco.matchAll(/^\s*"?([a-z][a-z-]*)"?:\s*\{\s*rotulo/gm)].map((m) => m[1]);
    expect(chaves.length).toBeGreaterThan(5);
    const semCron = chaves.filter((k) => !nomes.includes(k));
    expect(semCron).toEqual([]);
  });
});

describe("acesso restrito", () => {
  it("toda página de nível raiz está na lista do usuário restrito (ou é uma exceção conhecida)", () => {
    const texto = fs.readFileSync(path.join(SRC, "middleware.ts"), "utf8");
    const bloco = texto.match(/PAGINAS_RESTRITO\s*=\s*\[([\s\S]*?)\]/);
    expect(bloco).not.toBeNull();
    const liberadas = [...(bloco as RegExpMatchArray)[1].matchAll(/"(\/[^"]*)"/g)].map((m) => m[1]);
    // Telas que o usuário restrito não deve ver (ou que o middleware trata à parte).
    const excecoes = new Set(["/", "/login", "/admin", "/contas", "/mais", "/agentes"]);
    const raizes = [...new Set(paginas.map((p) => "/" + p.split("/")[1]).filter((p) => p !== "/"))];
    const fora = raizes.filter((r) => !excecoes.has(r) && !liberadas.includes(r));
    expect(fora).toEqual([]);
  });
});

describe("telas de espera", () => {
  // No Next 14, um loading.tsx na raiz faz a tela inteira ser remontada na primeira atualização por trás
  // (router.refresh): fecha a janela aberta e apaga o que estava sendo digitado. Ele mora no grupo (app),
  // que não muda o endereço e guarda todas as telas menos o login.
  it("a espera fica no grupo (app), nunca na raiz, e toda tela mora lá", () => {
    const app = path.join(SRC, "app");
    expect(fs.existsSync(path.join(app, "loading.tsx"))).toBe(false);
    expect(fs.existsSync(path.join(app, "(app)", "loading.tsx"))).toBe(true);
    const fora = todos.filter((f) => rotaDe(f, "page.tsx") && !f.startsWith(path.join(app, "(app)") + path.sep));
    expect(fora.map((f) => path.relative(app, f))).toEqual([path.join("login", "page.tsx")]);
  });
});
