import { describe, expect, it } from "vitest";
import { apiComAmbienteLiberado, caminhoReal, idsNoTexto } from "@/lib/acessoBase";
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
    // Na visão geral dela a pessoa confere o saldo; a rota só olha as empresas liberadas para ela.
    expect(apiComAmbienteLiberado("/api/financeiro/atualizar", undefined, [A])).toBe(true);
    expect(apiComAmbienteLiberado("/api/financeiro/atualizar", B, [A])).toBe(false);
  });
  it("abrir o ambiente e sair funcionam sem ambiente", () => {
    expect(apiComAmbienteLiberado("/api/ambiente", undefined, [A])).toBe(true);
    expect(apiComAmbienteLiberado("/api/auth/logout", undefined, [A])).toBe(true);
  });
});

describe("ids de outra empresa disfarçados", () => {
  const id = "bbbbbbbb-1234-4abc-8def-000000000002";
  it("acha o id em qualquer forma que o banco aceita", () => {
    const formas = [
      id,
      id.toUpperCase(),
      id.replace(/-/g, ""),
      "{" + id + "}",
      "bbbb-bbbb-1234-4abc-8def-0000-0000-0002",
      "bbbbbbbb1234-4abc8def-000000000002",
    ];
    for (const f of formas) expect(idsNoTexto(JSON.stringify({ contaId: f })), f).toHaveLength(1);
  });
  it("acha o id com letras ou hífens escritos em código no JSON", () => {
    const hifens = `{"contaId":"${id.replace(/-/g, "\\u002d")}"}`;
    const letras = `{"contaId":"${id.replace(/b/g, "\\u0062")}"}`;
    expect(JSON.parse(hifens).contaId).toBe(id);
    expect(JSON.parse(letras).contaId).toBe(id);
    expect(idsNoTexto(hifens)).toEqual([id]);
    expect(idsNoTexto(letras)).toEqual([id]);
  });
  it("acha o id depois de quebra de linha ou espaço escritos em código no JSON", () => {
    for (const antes of ["\\n", "\\r\\n", "\\t", "\\u000a", " ", "\\\"", "\\/"]) {
      expect(idsNoTexto(`{"contaId":"${antes}${id}${antes}"}`), antes).toEqual([id]);
    }
  });
  it("não vê id nenhum numa foto de fundo liso", () => {
    const lisa = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(60_000), Buffer.alloc(3_000, 0xff), Buffer.alloc(60_000, 0x45)]);
    const corpo = JSON.stringify({ contaId: id, criativo: { imagensBase64: [lisa.toString("base64"), lisa.subarray(3).toString("base64")] } });
    expect(idsNoTexto(corpo)).toEqual([id]);
  });
  it("não confunde com números da Meta, telefones e textos comuns", () => {
    const corpo = { campaignId: "120210000000000123", telefone: "+55 17 99999-8888", texto: "Promoção de fim de ano, R$ 10,00 por dia até 31/12/2026" };
    expect(idsNoTexto(JSON.stringify(corpo))).toEqual([]);
  });
  it("lê o endereço como o app entende", () => {
    expect(caminhoReal("/api/contas%2Dmeta/x")).toBe("/api/contas-meta/x");
    expect(caminhoReal("/api//contas-meta/x")).toBe("/api/contas-meta/x");
    expect(idsNoTexto(caminhoReal(`/unidade/%62${id.slice(1)}`)!)).toEqual([id]);
    expect(caminhoReal("/unidade/%E0%A4%A")).toBeNull();
  });
});
