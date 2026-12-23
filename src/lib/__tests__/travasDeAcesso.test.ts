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
    for (const ir of ["//site.com", "/\\site.com", "/\t/site.com", "/\n/site.com", "\\\\site.com", "https://site.com", "javascript:alert(1)", "", null]) {
      expect(destinoSeguro(ir, "/padrao")).toBe("/padrao");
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
