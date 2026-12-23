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
    update: () => q,
    delete: () => ((reg.op = "delete"), ops.push(reg), q),
    eq: (...a: unknown[]) => (reg.filtros.push(["eq", ...a]), q),
    lt: (...a: unknown[]) => (reg.filtros.push(["lt", ...a]), q),
    single: () => q,
    then: (ok: (v: unknown) => unknown) =>
      Promise.resolve({ data: tabela === "smartads_clientes" ? [{ id: "c", smartads_contas_meta: contas }] : null, error: null }).then(ok),
  };
  return q;
}
vi.mock("@/lib/supabase/admin", () => ({ criarClienteAdmin: () => ({ from: tabelaFalsa }) }));
vi.mock("@/lib/boostResumo", () => ({ obterResumoBoostPorConta: async () => new Map() }));
const listarCampanhas = vi.fn();
vi.mock("@/lib/meta/api", () => ({
  listarCampanhas: (...a: unknown[]) => listarCampanhas(...a),
  campanhaAtivaAgora: () => true,
  listarConjuntosDaConta: async () => [],
  obterInsightsConta: async () => [{ spend: "10" }],
}));

import { limiteSnapshotAntigo, recalcularCampanhasRede } from "@/lib/campanhasRede";

const noSnapshot = (conta: string, op: string) =>
  ops.filter((o) => o.tabela === "smartads_campanhas_rede_cache" && o.op === op && (op === "delete" ? o.filtros.some((f) => f[2] === conta) : (o.linhas as any[]).some((l) => l.conta_id === conta)));

describe("snapshot das campanhas da rede", () => {
  beforeEach(() => {
    ops.length = 0;
    listarCampanhas.mockReset();
  });

  it("Meta falhou numa conta: mantém os números dela e atualiza a outra normalmente", async () => {
    listarCampanhas.mockImplementation(async (id: string) => {
      if (id === "act_a") throw new Error("Meta fora do ar");
      return { campanhas: [{ id: "1", name: "Boost" }], proximoCursor: null };
    });
    await recalcularCampanhasRede();
    const apagouA = noSnapshot("conta-a", "delete");
    expect(apagouA).toHaveLength(1);
    expect(apagouA[0].filtros.some((f) => f[0] === "lt" && f[1] === "atualizado_em")).toBe(true); // só o vencido
    expect(noSnapshot("conta-a", "insert")).toHaveLength(0);
    expect(noSnapshot("conta-b", "delete")[0].filtros.some((f) => f[0] === "lt")).toBe(false);
    expect(noSnapshot("conta-b", "insert")).toHaveLength(1);
  });

  it("falha na segunda página também não troca o snapshot por uma lista pela metade", async () => {
    listarCampanhas.mockImplementation(async (_id: string, o: { after?: string }) => {
      if (o.after) throw new Error("limite");
      return { campanhas: [{ id: "1", name: "Boost" }], proximoCursor: "p2" };
    });
    await recalcularCampanhasRede();
    expect(noSnapshot("conta-a", "insert")).toHaveLength(0);
  });

  it("conta realmente sem campanha continua zerando", async () => {
    listarCampanhas.mockResolvedValue({ campanhas: [], proximoCursor: null });
    await recalcularCampanhasRede();
    expect(noSnapshot("conta-a", "delete")[0].filtros.some((f) => f[0] === "lt")).toBe(false);
    expect(noSnapshot("conta-a", "insert")).toHaveLength(0);
  });

  it("a validade do snapshot é de 48 horas", () => {
    expect(limiteSnapshotAntigo("2026-12-23T09:00:00.000Z")).toBe("2026-12-21T09:00:00.000Z");
  });
});
