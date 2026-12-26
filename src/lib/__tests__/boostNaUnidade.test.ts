import { afterEach, describe, expect, it, vi } from "vitest";
import { gastoPostandoTodoDia } from "@/lib/boostRede";
import { fraseDoBoost, gastoEConta, resumirBoost } from "@/lib/boostResumo";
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

describe("quanto gasta e de onde sai a conta", () => {
  const semEspacoDuro = (r: { gasto: string; conta: string }) => [r.gasto, r.conta].map((t) => t.replace(/\u00a0/g, " "));
  const config = { orcamentoCentavos: 1000, duracaoDias: 7, tipoEntrega: "engajamento" as const };
  const noAr = { noAr: 7, porDiaCentavos: 7000, cadaUmCentavos: 1000, diasCada: 7 };
  const nenhum = { noAr: 0, porDiaCentavos: 0, cadaUmCentavos: null, diasCada: null };

  it("mostra o total e a conta que leva a ele", () => {
    expect(semEspacoDuro(gastoEConta(noAr, config))).toEqual(["até R$ 70,00 por dia", "7 posts × R$ 10,00 por dia, 7 dias cada"]);
    expect(semEspacoDuro(gastoEConta({ ...noAr, noAr: 1, porDiaCentavos: 1000 }, config))).toEqual(["até R$ 10,00 por dia", "1 post × R$ 10,00 por dia, 7 dias"]);
  });
  it("com as duas entregas um post vira dois boosts, e a conta é em boosts", () => {
    expect(semEspacoDuro(gastoEConta({ ...noAr, noAr: 6, porDiaCentavos: 6000 }, { ...config, tipoEntrega: "ambos" }))[1]).toBe("6 boosts × R$ 10,00 por dia, 7 dias cada");
  });
  it("não inventa número quando os boosts são diferentes entre si", () => {
    expect(semEspacoDuro(gastoEConta({ ...noAr, noAr: 3, porDiaCentavos: 3500, cadaUmCentavos: null }, config))).toEqual(["até R$ 35,00 por dia", "3 boosts com valores diferentes"]);
    expect(semEspacoDuro(gastoEConta({ ...noAr, diasCada: null }, config))[1]).toBe("7 posts × R$ 10,00 por dia");
  });
  it("sem nada no ar, diz o que o próximo post vai gastar", () => {
    expect(semEspacoDuro(gastoEConta(nenhum, config))).toEqual(["R$ 10,00 por dia", "em cada post novo, por 7 dias"]);
    expect(semEspacoDuro(gastoEConta(nenhum, { ...config, tipoEntrega: "ambos" }))).toEqual([
      "R$ 20,00 por dia",
      "em cada post novo (R$ 10,00 em cada uma das 2 campanhas), por 7 dias",
    ]);
    expect(semEspacoDuro(gastoEConta(nenhum, { ...config, orcamentoCentavos: null }))).toEqual(["Sem valor definido", "Toque em Editar para escolher"]);
  });

  const dias = (linhas: Array<[string, string | null]>) =>
    resumirBoost(
      {
        contas: [{ id: "c", boost_automatico_ativo: true, boost_automatico_orcamento_centavos: 1000 }],
        linhas: linhas.map(([nome, fim_em]) => ({ conta_id: "c", nome, orcamento_diario_centavos: 1000, fim_em })),
        tentativas: [],
      },
      Date.parse("2026-12-25T15:00:00Z")
    ).get("c")!.diasCada;
  it("os dias saem da data do nome até o fim que a Meta informa, no horário de São Paulo", () => {
    expect(dias([["🤖 (RP) Boost engajamento 19/12/2026", "2026-12-26T23:30:00Z"]])).toBe(7);
    // 01:30 UTC do dia 27 ainda é dia 26 em São Paulo.
    expect(dias([["🤖 (RP) Boost engajamento 19/12/2026", "2026-12-27T01:30:00Z"]])).toBe(7);
  });
  it("durações diferentes, nome sem data ou boost sem fim: não diz quantos dias", () => {
    expect(dias([["🤖 Boost engajamento 19/12/2026", "2026-12-26T15:00:00Z"], ["🤖 Boost engajamento 24/12/2026", "2026-12-27T15:00:00Z"]])).toBeNull();
    expect(dias([["🤖 Boost engajamento", "2026-12-26T15:00:00Z"]])).toBeNull();
    expect(dias([["🤖 Boost engajamento 19/12/2026", null]])).toBeNull();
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
