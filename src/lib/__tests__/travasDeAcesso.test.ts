import { describe, expect, it } from "vitest";
import { apiComAmbienteLiberado } from "@/lib/acessoBase";
import { destinoSeguro } from "@/lib/destinoSeguro";

describe("destino do redirecionamento", () => {
  it("aceita caminhos do app, com parâmetros", () => {
    expect(destinoSeguro("/boost", "/")).toBe("/boost");
    expect(destinoSeguro("/unidade/abc?aba=boost&x=1#fim", "/")).toBe("/unidade/abc?aba=boost&x=1#fim");
    expect(destinoSeguro("/", "/x")).toBe("/");
  });
  it("recusa qualquer jeito de sair do app", () => {
    for (const ir of ["//site.com", "/.//site.com", "/x/..//site.com", "/%2e//site.com", "/./\\site.com", "/\\site.com", "/\t/site.com", "/\n/site.com", "\\\\site.com", "https://site.com", "javascript:alert(1)", "", null]) {
      expect(destinoSeguro(ir, "/padrao")).toBe("/padrao");
    }
  });
});

describe("destino aceito nunca sai do app quando resolvido de novo", () => {
  it("em várias combinações de barras e pontos", () => {
    const pedacos = ["/", "\\", ".", "..", "%2e", "\t", "site.com", "@", "?", "#"];
    for (const a of pedacos) for (const b of pedacos) for (const c of pedacos) for (const d of pedacos) {
      const r = destinoSeguro("/" + a + b + c + d, "/padrao");
      expect(new URL(r, "https://app.exemplo").origin, JSON.stringify(a + b + c + d)).toBe("https://app.exemplo");
    }
  });
});

describe("API de usuário restrito", () => {
  const A = "aaaaaaaa-0000-0000-0000-000000000001";
  const B = "bbbbbbbb-0000-0000-0000-000000000002";
  it("só responde com o ambiente de uma empresa liberada", () => {
    expect(apiComAmbienteLiberado("/api/relatorios/resumo", A, [A])).toBe(true);
    expect(apiComAmbienteLiberado("/api/relatorios/resumo", A.toUpperCase(), [A])).toBe(true);
    expect(apiComAmbienteLiberado("/api/relatorios/resumo", B, [A])).toBe(false);
    expect(apiComAmbienteLiberado("/api/relatorios/resumo", undefined, [A])).toBe(false);
  });
  it("abrir o ambiente e sair funcionam sem ambiente", () => {
    expect(apiComAmbienteLiberado("/api/ambiente", undefined, [A])).toBe(true);
    expect(apiComAmbienteLiberado("/api/auth/logout", undefined, [A])).toBe(true);
  });
});
