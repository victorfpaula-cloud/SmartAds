import { afterEach, describe, expect, it, vi } from "vitest";
import { gastoPostandoTodoDia } from "@/lib/boostRede";
import { fraseDoBoost } from "@/lib/boostResumo";
import { pedir } from "@/lib/pedir";

const base = { ativo: true, temInstagram: true, falha: null, noAr: 0 };

describe("a frase do boost diz o que está acontecendo", () => {
  it("ligado: rodando, esperando, sem saldo ou com falha", () => {
    expect(fraseDoBoost({ ...base, noAr: 2 }, false)).toBe("Rodando: 2 boosts no ar");
    expect(fraseDoBoost({ ...base, noAr: 1 }, false)).toBe("Rodando: 1 boost no ar");
    expect(fraseDoBoost(base, false)).toBe("Ligado, esperando o próximo post");
    expect(fraseDoBoost({ ...base, noAr: 7 }, true)).toBe("Sem saldo: 7 boosts parados");
    expect(fraseDoBoost({ ...base, noAr: 1 }, true)).toBe("Sem saldo: 1 boost parado");
    expect(fraseDoBoost(base, true)).toBe("Sem saldo: boost parado");
    expect(fraseDoBoost({ ...base, falha: { erroMensagem: "x", criadoEm: "2026-12-25" } }, false)).toBe("Falhou na última tentativa");
    expect(fraseDoBoost({ ...base, temInstagram: false }, false)).toBe("Sem Instagram vinculado");
  });

  it("desligado não esconde o que ainda está no ar", () => {
    expect(fraseDoBoost({ ...base, ativo: false }, false)).toBe("Desligado");
    expect(fraseDoBoost({ ...base, ativo: false, noAr: 3 }, false)).toBe("Desligado. 3 boosts ainda no ar até terminar");
    expect(fraseDoBoost({ ...base, ativo: false, noAr: 1 }, true)).toBe("Desligado. 1 boost parado, sem saldo");
  });
});

describe("quanto o boost gasta postando todo dia", () => {
  it("R$ 10 por 7 dias vira R$ 70 por dia, porque 7 rodam juntos", () => {
    expect(gastoPostandoTodoDia(1000, 7, "engajamento", 1)).toEqual({ postsPorDia: 1, juntos: 7, porDiaCentavos: 7000, porMesCentavos: 210000 });
  });
  it("as duas entregas dobram o gasto, e mais posts por dia multiplicam", () => {
    expect(gastoPostandoTodoDia(1000, 3, "ambos", 1).porDiaCentavos).toBe(6000);
    expect(gastoPostandoTodoDia(1000, 3, "engajamento", 2)).toMatchObject({ juntos: 6, porDiaCentavos: 6000 });
  });
  it('"todos do dia" não tem número certo: conta com um post', () => {
    expect(gastoPostandoTodoDia(1000, 3, "engajamento", 10)).toMatchObject({ postsPorDia: 1, juntos: 3, porDiaCentavos: 3000 });
  });
});

describe("pedir nunca estoura", () => {
  afterEach(() => vi.unstubAllGlobals());
  const responde = (r: unknown) => vi.stubGlobal("fetch", vi.fn(async () => (r instanceof Error ? Promise.reject(r) : r)));

  it("devolve os dados quando dá certo", async () => {
    responde(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    expect(await pedir("/x", "POST", { a: 1 })).toEqual({ dados: { ok: true }, erro: null });
    expect(fetch).toHaveBeenCalledWith("/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"a":1}' });
  });
  it("traz o motivo da rota, com os dois nomes que as rotas usam", async () => {
    responde(new Response(JSON.stringify({ erro: "Valor inválido." }), { status: 400 }));
    expect((await pedir("/x")).erro).toBe("Valor inválido.");
    responde(new Response(JSON.stringify({ enviado: false, motivo: "Sem e-mail." }), { status: 422 }));
    expect((await pedir("/x")).erro).toBe("Sem e-mail.");
  });
  it("resposta quebrada e falta de internet viram frase", async () => {
    responde(new Response("<html>", { status: 502 }));
    expect((await pedir("/x")).erro).toBe("Não consegui concluir. Tente de novo.");
    responde(new TypeError("Failed to fetch"));
    expect((await pedir("/x")).erro).toBe("Sem conexão. Tente de novo.");
  });
});
