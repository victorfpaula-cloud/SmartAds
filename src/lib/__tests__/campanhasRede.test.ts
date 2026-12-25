import { beforeEach, describe, expect, it, vi } from "vitest";

/** Banco falso: só registra o que a rotina apaga e grava no snapshot de campanhas. */
const ops: Array<{ tabela: string; op: string; filtros: unknown[][]; linhas?: unknown }> = [];
const contas = [
  { id: "conta-a", ativo: true, meta_ad_account_id: "act_a", sigla_campanha: null },
  { id: "conta-b", ativo: true, meta_ad_account_id: "act_b", sigla_campanha: null },
];
function tabelaFalsa(tabela: string) {
  const reg = { tabela, op: "select", filtros: [] as unknown[][], linhas: undefined as unknown };
  const q: any = {
    select: () => q,
    insert: (l: unknown) => ((reg.op = "insert"), (reg.linhas = l), ops.push(reg), q),
    upsert: (l: unknown) => ((reg.op = "upsert"), (reg.linhas = l), ops.push(reg), q),
    update: (l: unknown) => ((reg.op = "update"), (reg.linhas = l), ops.push(reg), q),
    delete: () => ((reg.op = "delete"), ops.push(reg), q),
    eq: (...a: unknown[]) => (reg.filtros.push(["eq", ...a]), q),
    lt: (...a: unknown[]) => (reg.filtros.push(["lt", ...a]), q),
    in: (...a: unknown[]) => (reg.filtros.push(["in", ...a]), q),
    single: () => q,
    then: (ok: (v: unknown) => unknown) =>
      Promise.resolve({ data: tabela === "smartads_clientes" ? [{ id: "c", smartads_contas_meta: contas }] : null, error: null }).then(ok),
  };
  return q;
}
vi.mock("@/lib/supabase/admin", () => ({ criarClienteAdmin: () => ({ from: tabelaFalsa }) }));
vi.mock("@/lib/boostResumo", () => ({ obterResumoBoostPorConta: async () => new Map() }));
const listarTodasCampanhas = vi.fn();
const listarConjuntosDaConta = vi.fn();
vi.mock("@/lib/meta/api", () => ({
  listarTodasCampanhas: (...a: unknown[]) => listarTodasCampanhas(...a),
  campanhaAtivaAgora: () => true,
  listarConjuntosDaConta: (...a: unknown[]) => listarConjuntosDaConta(...a),
  obterInsightsConta: async () => [{ spend: "10" }],
}));

import { horaDoPanorama, limiteSnapshotAntigo, recalcularCampanhasRede } from "@/lib/campanhasRede";

/** Contas com a hora da leitura da lista atualizada nesta rodada. */
const comHoraDaLeitura = () =>
  ops.filter((o) => o.op === "update" && "campanhas_lidas_em" in (o.linhas as object)).flatMap((o) => o.filtros[0][2] as string[]);
const noSnapshot = (conta: string, op: string) =>
  ops.filter((o) => o.tabela === "smartads_campanhas_rede_cache" && o.op === op && (op === "delete" ? o.filtros.some((f) => f[2] === conta) : (o.linhas as any[]).some((l) => l.conta_id === conta)));

describe("snapshot das campanhas da rede", () => {
  beforeEach(() => {
    ops.length = 0;
    listarTodasCampanhas.mockReset();
    listarConjuntosDaConta.mockReset().mockResolvedValue([]);
  });

  it("Meta falhou numa conta: mantém os números dela e atualiza a outra normalmente", async () => {
    listarTodasCampanhas.mockImplementation(async (id: string) => {
      if (id === "act_a") throw new Error("Meta fora do ar");
      return [{ id: "1", name: "Boost" }];
    });
    await recalcularCampanhasRede();
    const apagouA = noSnapshot("conta-a", "delete");
    expect(apagouA).toHaveLength(1);
    expect(apagouA[0].filtros.some((f) => f[0] === "lt" && f[1] === "atualizado_em")).toBe(true); // só o vencido
    expect(noSnapshot("conta-a", "upsert")).toHaveLength(0);
    expect(noSnapshot("conta-b", "delete")[0].filtros.some((f) => f[0] === "lt")).toBe(false);
    expect(noSnapshot("conta-b", "upsert")).toHaveLength(1);
    // A hora da leitura também só anda na conta que foi lida: é o que a tela mostra como "lista de…".
    expect(comHoraDaLeitura()).toEqual(["conta-b"]);
  });

  it("vieram as campanhas mas não os conjuntos: não apaga o valor e o prazo que já estavam certos", async () => {
    listarTodasCampanhas.mockResolvedValue([{ id: "1", name: "Boost" }]);
    listarConjuntosDaConta.mockImplementation(async (id: string) => {
      if (id === "act_a") throw new Error("Meta fora do ar");
      return [{ id: "s", campaign_id: "1", effective_status: "ACTIVE", daily_budget: "1000" }];
    });
    await recalcularCampanhasRede();
    expect(noSnapshot("conta-a", "upsert")).toHaveLength(0);
    expect(noSnapshot("conta-a", "delete")[0].filtros.some((f) => f[0] === "lt")).toBe(true); // só o vencido
    expect(noSnapshot("conta-b", "upsert")).toHaveLength(1);
    expect(comHoraDaLeitura()).toEqual(["conta-b"]);
  });

  it("conta realmente sem campanha continua zerando", async () => {
    listarTodasCampanhas.mockResolvedValue([]);
    await recalcularCampanhasRede();
    expect(noSnapshot("conta-a", "delete")[0].filtros.some((f) => f[0] === "lt")).toBe(false);
    expect(noSnapshot("conta-a", "upsert")).toHaveLength(0);
  });

  it("a validade do snapshot é de 48 horas", () => {
    expect(limiteSnapshotAntigo("2026-12-23T09:00:00.000Z")).toBe("2026-12-21T09:00:00.000Z");
  });

  it("a hora do panorama é a da rodada, não a de uma unidade aberta agora nem a de uma que falhou", () => {
    const agora = Date.parse("2026-12-25T15:00:00Z");
    const rodada = "2026-12-25T09:00:30+00:00";
    const abertaAgora = "2026-12-25T14:58:00+00:00";
    const falhou = "2026-12-23T21:00:00+00:00";
    expect(horaDoPanorama([abertaAgora, falhou, rodada], agora)).toBe(rodada);
    expect(horaDoPanorama([falhou, "2026-12-22T21:00:00+00:00"], agora)).toBe(falhou);
    expect(horaDoPanorama([], agora)).toBeNull();
  });
});
