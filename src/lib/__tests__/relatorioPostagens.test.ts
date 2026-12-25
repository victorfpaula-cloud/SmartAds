import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const contas = [
  { id: "ja-postou", ativo: true, instagram_business_id: "ig1", instagram_username: "um" },
  { id: "sem-post", ativo: true, instagram_business_id: "ig2", instagram_username: "dois" },
  { id: "sem-insta", ativo: true, instagram_business_id: null, instagram_username: null },
];
let guardado: any[] = [];
let stories: Array<{ conta_id: string; dia: string }> = [];
const gravados: any[] = [];
function tabelaFalsa(tabela: string) {
  const q: any = {
    upsert: (l: any) => (gravados.push(l), q),
    then: (ok: (v: unknown) => unknown) =>
      Promise.resolve({
        data:
          tabela === "smartads_clientes"
            ? contas.map((c) => ({ id: `cl-${c.id}`, nome: c.id, smartads_contas_meta: [c] }))
            : tabela === "smartads_relatorio_postagens_cache"
              ? guardado
              : stories,
        error: null,
      }).then(ok),
  };
  for (const m of ["select", "eq", "in", "gte", "order", "range"]) q[m] = () => q;
  return q;
}
vi.mock("@/lib/supabase/admin", () => ({ criarClienteAdmin: () => ({ from: tabelaFalsa }) }));
const listarDatasDePostsInstagram = vi.fn();
vi.mock("@/lib/meta/api", () => ({ listarDatasDePostsInstagram: (ig: string) => listarDatasDePostsInstagram(ig) }));

import { horaDaLeitura, horaDeLerDeNovo, leituraVelha, obterRelatorioPostagens } from "@/lib/relatorioPostagens";

const linha = (conta: string, dia: string, ultimo: string, lido: string, postsEm: Record<string, string[]> = {}) => ({
  conta_id: conta,
  dia_calculado: dia,
  ultimo_post_em: `${ultimo}T15:00:00+00:00`,
  ultimo_post_dia: ultimo,
  total_postagens: 99,
  dias: Array.from({ length: 30 }, (_, i) => {
    const d = new Date(Date.parse(`${dia}T00:00:00Z`) - (29 - i) * 864e5).toISOString().slice(0, 10);
    return { dia: d, horasPost: postsEm[d] ?? [], diasSemPostarDestaque: null };
  }),
  atualizado_em: lido,
});
const unidade = async (id: string, leitura?: "normal" | "guardado" | "ao_vivo") => (await obterRelatorioPostagens(undefined, leitura)).find((u) => u.contaId === id)!;

describe("leitura dos posts do Radar", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-25T15:00:00Z") }); // meio-dia em São Paulo
    gravados.length = 0;
    stories = [];
    listarDatasDePostsInstagram.mockReset();
    listarDatasDePostsInstagram.mockResolvedValue([{ id: "p1", timestamp: "2026-12-25T14:30:00+0000" }]);
    guardado = [
      linha("ja-postou", "2026-12-25", "2026-12-25", "2026-12-25T12:00:00+00:00", { "2026-12-25": ["08:10"] }),
      linha("sem-post", "2026-12-25", "2026-12-22", "2026-12-25T12:00:00+00:00", { "2026-12-22": ["12:00"] }),
    ];
  });
  afterEach(() => vi.useRealTimers());

  it("a tela abre com o guardado, sem consultar o Instagram", async () => {
    const lista = await obterRelatorioPostagens(undefined, "guardado");
    expect(listarDatasDePostsInstagram).not.toHaveBeenCalled();
    expect(lista.map((u) => [u.contaId, u.totalPostagens, u.lidoEm])).toEqual([
      ["ja-postou", 1, "2026-12-25T12:00:00+00:00"],
      ["sem-post", 1, "2026-12-25T12:00:00+00:00"],
      ["sem-insta", 0, null],
    ]);
  });

  it("leitura de ontem entra na janela de hoje: o último dia da lista é sempre hoje", async () => {
    guardado = [linha("sem-post", "2026-12-24", "2026-12-24", "2026-12-25T02:50:00+00:00", { "2026-12-24": ["12:00"] }), linha("ja-postou", "2026-12-25", "2026-12-25", "2026-12-25T12:00:00+00:00")];
    stories = [{ conta_id: "sem-post", dia: "2026-12-24" }];
    const u = await unidade("sem-post", "guardado");
    expect(u.dias).toHaveLength(30);
    expect(u.dias[29]).toMatchObject({ diaExibicao: expect.stringContaining("25"), horasPost: [], storiesPostados: 0 });
    expect(u.dias[28]).toMatchObject({ horasPost: ["12:00"], storiesPostados: 1 });
  });

  it("a leitura normal só consulta quem ainda não postou hoje e já passou de meia hora", async () => {
    await obterRelatorioPostagens();
    expect(listarDatasDePostsInstagram.mock.calls).toEqual([["ig2"]]);
    expect(gravados).toHaveLength(1);
    listarDatasDePostsInstagram.mockClear();
    guardado[1].atualizado_em = "2026-12-25T14:40:00+00:00";
    await obterRelatorioPostagens();
    expect(listarDatasDePostsInstagram).not.toHaveBeenCalled();
  });

  it("atualizar agora lê todas e anota a hora", async () => {
    const u = await unidade("sem-post", "ao_vivo");
    expect(listarDatasDePostsInstagram).toHaveBeenCalledTimes(2);
    expect(u.ultimoPostEm).toBe("2026-12-25T14:30:00+0000");
    expect(u.lidoEm).toBe("2026-12-25T15:00:00.000Z");
    expect(gravados.find((g) => g.conta_id === "sem-post")).toMatchObject({ ultimo_post_dia: "2026-12-25", total_postagens: 1, atualizado_em: "2026-12-25T15:00:00.000Z" });
  });

  it("Instagram falhou: mantém a última leitura, com a hora dela, e não grava nada", async () => {
    listarDatasDePostsInstagram.mockRejectedValue(new Error("fora do ar"));
    const u = await unidade("sem-post", "ao_vivo");
    expect(u).toMatchObject({ totalPostagens: 1, lidoEm: "2026-12-25T12:00:00+00:00", ultimoPostEm: "2026-12-22T15:00:00+00:00" });
    expect(gravados).toEqual([]);
  });

  it("conta mais de um post por dia, até 100 publicações", async () => {
    listarDatasDePostsInstagram.mockResolvedValue(
      Array.from({ length: 45 }, (_, i) => ({ id: `p${i}`, timestamp: new Date(Date.parse("2026-12-25T14:00:00Z") - i * 12 * 36e5).toISOString() }))
    );
    expect((await unidade("sem-post", "ao_vivo")).totalPostagens).toBe(45);
  });

  it("a hora da tela é a da leitura do meio: uma unidade falhando ou recém-ligada não muda a tela toda", () => {
    const agora = Date.parse("2026-12-25T15:00:00Z");
    const u = (lidoEm: string | null, instagramVinculado = true) => ({ lidoEm, instagramVinculado });
    const rodada = "2026-12-25T12:00:05+00:00";
    const falhando = "2026-12-20T12:00:00+00:00";
    expect(horaDaLeitura([u("2026-12-25T14:59:00+00:00"), u(rodada), u(falhando), u(null, false)])).toBe("2026-12-25T12:00:05.000Z");
    expect(horaDaLeitura([u(falhando)])).toBe("2026-12-20T12:00:00.000Z");
    expect(horaDaLeitura([u(null)])).toBeNull();
    expect([leituraVelha(falhando, agora), leituraVelha(rodada, agora)]).toEqual([true, false]);
    expect([horaDeLerDeNovo("2026-12-25T14:40:00Z", agora), horaDeLerDeNovo(rodada, agora), horaDeLerDeNovo(null, agora)]).toEqual([false, true, true]);
  });
});
