import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/meta/token", () => ({
  BASE_URL: "https://graph.exemplo.test/v1",
  obterTokenValido: async () => "token",
  ErroMetaNaoConectado: class ErroMetaNaoConectado extends Error {},
}));
vi.mock("@/lib/meta/conexao", () => ({ resolverConexaoId: async () => null }));

import { listarCampanhas, listarConjuntosDaConta, listarTodasCampanhas } from "@/lib/meta/api";

const pedidos: string[] = [];
const respostas: Array<() => Response> = [];
const json = (corpo: unknown, status = 200) => () => new Response(JSON.stringify(corpo), { status });
const pagina = json({ data: [{ id: "1", name: "Boost" }] });

describe("lista de campanhas de uma conta muito grande", () => {
  beforeEach(() => {
    pedidos.length = respostas.length = 0;
    vi.stubGlobal("fetch", async (url: string) => {
      pedidos.push(new URL(url).searchParams.get("limit")!);
      return respostas.shift()!();
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("a Meta desistiu da página: tenta de novo com metade", async () => {
    respostas.push(json({ error: { message: "Please reduce the amount of data", code: 1 } }, 500), pagina);
    expect((await listarCampanhas("act_1", { limit: 50 })).campanhas).toHaveLength(1);
    expect(pedidos).toEqual(["50", "25"]);
  });

  it("30 segundos sem resposta também", async () => {
    respostas.push(() => {
      throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    }, pagina);
    await listarCampanhas("act_1", { limit: 50 });
    expect(pedidos).toEqual(["50", "25"]);
  });

  it("erro com motivo (conexão vencida, limite de chamadas) não repete", async () => {
    for (const code of [190, 17]) {
      respostas.push(json({ error: { message: "x", code } }, 400));
      await expect(listarCampanhas("act_1", { limit: 50 })).rejects.toThrow();
    }
    expect(pedidos).toEqual(["50", "50"]);
  });

  const cheia = (n: number, proxima = true) =>
    json({
      data: Array.from({ length: n }, (_, i) => ({ id: String(i) })),
      paging: proxima ? { cursors: { after: "c" }, next: "https://graph.exemplo.test/proxima" } : {},
    });

  it("lista inteira: recusou uma vez, segue de 25 em 25 e ainda cobre as mesmas 250 campanhas", async () => {
    respostas.push(json({}, 500), ...Array.from({ length: 12 }, () => cheia(25)));
    expect(await listarTodasCampanhas("act_1")).toHaveLength(250);
    expect(pedidos).toEqual(["50", ...Array(10).fill("25")]);
  });

  it("lista inteira sem recusa: para na última página, e nunca passa do teto", async () => {
    respostas.push(cheia(50), cheia(7, false));
    expect(await listarTodasCampanhas("act_1")).toHaveLength(57);
    expect(pedidos).toEqual(["50", "50"]);
    pedidos.length = 0;
    respostas.push(...Array.from({ length: 9 }, () => cheia(50)));
    expect(await listarTodasCampanhas("act_1")).toHaveLength(250);
    expect(pedidos).toHaveLength(5);
  });

  it("falha na segunda página é erro, e não uma lista pela metade", async () => {
    respostas.push(cheia(50), json({}, 500), json({}, 500));
    await expect(listarTodasCampanhas("act_1")).rejects.toThrow();
    expect(pedidos).toEqual(["50", "50", "25"]);
  });

  it("os conjuntos de anúncios seguem a mesma regra", async () => {
    respostas.push(json({}, 500), cheia(50), cheia(3, false));
    expect(await listarConjuntosDaConta("act_1")).toHaveLength(53);
    expect(pedidos).toEqual(["100", "50", "50"]);
  });

  it("lista que demora demais vira erro, e não uma lista pela metade", async () => {
    vi.useFakeTimers({ now: 0 });
    respostas.push(
      ...Array.from({ length: 9 }, () => () => {
        vi.setSystemTime(Date.now() + 28_000);
        return cheia(50)();
      })
    );
    await expect(listarTodasCampanhas("act_1")).rejects.toThrow("demorou demais");
    expect(pedidos).toHaveLength(3);
    vi.useRealTimers();
  });

  it("falhou de novo: devolve o erro em vez de insistir", async () => {
    respostas.push(json({}, 500), json({}, 500));
    await expect(listarCampanhas("act_1", { limit: 50 })).rejects.toThrow();
    expect(pedidos).toEqual(["50", "25"]);
  });
});
