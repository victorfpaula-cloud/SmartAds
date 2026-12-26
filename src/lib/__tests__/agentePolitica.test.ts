import { describe, expect, it } from "vitest";
import { caminhoBloqueadoParaAgente, chaveDosCabecalhos, decidirAcesso, formatoDeChaveValido, gerarChave, hashChave } from "@/lib/agente/politica";

const cab = (o: Record<string, string>) => ({ get: (n: string) => o[n.toLowerCase()] ?? null });

describe("chaves de agente", () => {
  it("gera sa_ + 48 hex, diferentes a cada vez", () => {
    const a = gerarChave();
    expect(formatoDeChaveValido(a)).toBe(true);
    expect(gerarChave()).not.toBe(a);
  });
  it("o hash é SHA-256 em hex e estável", async () => {
    const h = await hashChave("sa_" + "0".repeat(48));
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashChave("sa_" + "0".repeat(48))).toBe(h);
    expect(await hashChave("sa_" + "1".repeat(48))).not.toBe(h);
  });
  it("lê Authorization Bearer ou x-api-key, só no formato do agente", () => {
    const k = gerarChave();
    expect(chaveDosCabecalhos(cab({ authorization: `Bearer ${k}` }))).toBe(k);
    expect(chaveDosCabecalhos(cab({ "x-api-key": k }))).toBe(k);
    expect(chaveDosCabecalhos(cab({ authorization: "Bearer eyJabc" }))).toBeNull();
    expect(chaveDosCabecalhos(cab({}))).toBeNull();
  });
});

describe("o que o agente pode fazer", () => {
  it("bloqueia gerenciar acessos, login, cadastro de contas e sugestões, até com chave total", () => {
    for (const c of ["/api/admin/usuarios", "/api/admin/agentes", "/api/auth/meta/login", "/api/auth/logout", "/api/contas-meta", "/api/meta/contas-disponiveis", "/api/sugestoes/aprovar"]) {
      expect(decidirAcesso("total", "POST", c).ok, c).toBe(false);
    }
  });
  it("só o que está na lista de permissões: o resto é fechado (inclusive rotas novas)", () => {
    for (const [m, c] of [["DELETE", "/api/clientes/abc"], ["POST", "/api/empresas"], ["GET", "/api/clientes"], ["PATCH", "/api/teto-mensal"], ["POST", "/api/investimentos"], ["PUT", "/api/investimentos/meta"], ["POST", "/api/relatorios/postagens/enviar"], ["POST", "/api/campanhas/rede-atualizar"], ["POST", "/api/boost-rede/regras"], ["GET", "/api/saude"], ["POST", "/api/rota-nova-qualquer"]]) {
      expect(decidirAcesso("total", m, c).ok, `${m} ${c}`).toBe(false);
    }
  });
  it("o que o agente precisa continua liberado com chave total", () => {
    for (const [m, c] of [["POST", "/api/delivery"], ["PATCH", "/api/ciclo-recarga"], ["POST", "/api/campanhas/acao"], ["GET", "/api/publicos"], ["POST", "/api/unidade-eventos"]]) {
      expect(decidirAcesso("total", m, c).ok, `${m} ${c}`).toBe(true);
    }
  });
  it("chave total passa nas rotas do app (inclusive sub-rotas de contas-meta)", () => {
    expect(decidirAcesso("total", "POST", "/api/campanhas").ok).toBe(true);
    expect(decidirAcesso("total", "PATCH", "/api/contas-meta/0013a0e3-17a1-409e-81d5-c4aa368ae51b/boost-automatico").ok).toBe(true);
    expect(decidirAcesso("total", "POST", "/api/mcp").ok).toBe(true);
  });
  it("chave de leitura: só GET em /api/agente e o MCP", () => {
    expect(decidirAcesso("leitura", "GET", "/api/agente/alertas").ok).toBe(true);
    expect(decidirAcesso("leitura", "POST", "/api/mcp").ok).toBe(true);
    expect(decidirAcesso("leitura", "POST", "/api/campanhas").ok).toBe(false);
    expect(decidirAcesso("leitura", "GET", "/api/campanhas/status").ok).toBe(true);
    expect(decidirAcesso("leitura", "GET", "/api/campanhas/posts-usados").ok).toBe(true);
    expect(decidirAcesso("total", "POST", "/api/campanhas/posts-usados").ok).toBe(false);
    expect(decidirAcesso("leitura", "GET", "/api/contas-meta/0013a0e3-17a1-409e-81d5-c4aa368ae51b/boost-automatico").ok).toBe(true);
    expect(decidirAcesso("leitura", "PATCH", "/api/contas-meta/0013a0e3-17a1-409e-81d5-c4aa368ae51b/boost-automatico").ok).toBe(false);
    expect(decidirAcesso("leitura", "GET", "/api/campanhas").ok).toBe(false);
    expect(decidirAcesso("leitura", "POST", "/api/campanhas/status").ok).toBe(false);
    expect(decidirAcesso("leitura", "POST", "/api/agente/alertas").ok).toBe(false);
  });
  it("barra com / no fim não escapa do bloqueio", () => {
    expect(caminhoBloqueadoParaAgente("POST", "/api/admin/agentes/")).toBe(true);
  });
});
