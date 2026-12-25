import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bancoFalso } from "./bancoFalso";

let banco = bancoFalso({});
vi.mock("@/lib/supabase/admin", () => ({ criarClienteAdmin: () => ({ from: (t: string) => banco.from(t) }) }));
/** O que a Meta lista, e quando cada recarga passa a aparecer na lista (às vezes depois do pagamento). */
let naMeta: Array<{ chave: string; quando: string; valorCentavos: number; aparece: string; extra: null }> = [];
let metaForaDoAr = false;
vi.mock("@/lib/meta/api", () => ({
  listarRecargasDesde: async (_conta: string, desde: Date) =>
    naMeta.filter((r) => Date.parse(r.aparece) <= Date.now() && Date.parse(r.quando) >= desde.getTime()),
  somarMovimentacaoFinanceiraDesde: async () => ({ totalFundingCentavos: 0, totalChargeCentavos: 0 }),
  obterSaldoConta: async () => {
    if (metaForaDoAr) throw new Error("Meta fora do ar");
    return { faturaEmAbertoCentavos: 0 };
  },
  obterInsightsConta: async () => [],
  obterFonteDePagamento: async () => ({ saldoDisponivelCentavos: 30000, texto: "Saldo", tipo: 20, prePaga: true }),
  obterSituacaoConta: async () => null,
}));

import { atualizarCacheFinanceiroDaConta } from "@/lib/financeiro/atualizarCacheFinanceiro";

const MANHA = "2026-12-25T09:00:00.000Z";
const recarga = (chave: string, quando: string, aparece = quando) => ({ chave, quando, valorCentavos: 30000, aparece, extra: null });
const cache = (p = {}) => ({ conta_id: "a", recarga_mes_centavos: 0, recarga_mes_ref: "2026-12", recarga_calculada_em: MANHA, recarga_contada_desde: "2026-12-01", ...p });
const novo = (aoGravar?: (t: string) => void | Promise<void>, linhas = [cache()] as any[]) =>
  bancoFalso({ smartads_financeiro_cache: linhas, smartads_investimentos: [] }, aoGravar, { smartads_investimentos: ["conta_id", "meta_event_key"] });
const total = () => banco.tabelas.smartads_financeiro_cache[0].recarga_mes_centavos;
const ler = () => atualizarCacheFinanceiroDaConta("a", "act_a");

describe("recargas do mês", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-25T18:00:00.000Z"), toFake: ["Date"] });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    naMeta = [];
    metaForaDoAr = false;
  });
  afterEach(() => (vi.useRealTimers(), vi.restoreAllMocks()));

  it("duas leituras ao mesmo tempo (a tela conferindo e o botão): a recarga conta uma vez, e não some", async () => {
    // As duas veem a recarga como nova antes de qualquer uma gravar.
    let soltar: () => void = () => undefined;
    const juntas = new Promise<void>((r) => (soltar = r));
    let chegaram = 0;
    banco = novo(async (tabela) => {
      if (tabela !== "smartads_investimentos" || chegaram >= 2) return;
      if (++chegaram === 2) soltar();
      await juntas;
    });
    naMeta = [recarga("r1", "2026-12-25T17:50:00.000Z")];
    const lidas = await Promise.all([ler(), ler()]);
    expect(lidas.map((l) => [l.recargaMesCentavos, l.recargaErro])).toEqual([[30000, null], [30000, null]]);
    expect(banco.tabelas.smartads_investimentos).toHaveLength(1);
    expect(total()).toBe(30000);
  });

  it("a Meta falhou depois de a recarga ser gravada: a leitura seguinte acerta o total", async () => {
    banco = novo();
    naMeta = [recarga("r1", "2026-12-25T17:50:00.000Z")];
    metaForaDoAr = true;
    expect((await ler()).erro).toMatch(/fora do ar/);
    metaForaDoAr = false;
    await ler();
    expect(total()).toBe(30000);
  });

  it("pagamento que a Meta demorou a listar entra na leitura seguinte, uma vez só", async () => {
    banco = novo();
    naMeta = [recarga("r1", "2026-12-25T17:55:00.000Z", "2026-12-25T18:05:00.000Z")];
    await ler();
    expect(total()).toBe(0);
    for (const hora of ["2026-12-26T09:00:00.000Z", "2026-12-26T18:00:00.000Z"]) {
      vi.setSystemTime(new Date(hora));
      await ler();
      expect(total()).toBe(30000);
    }
  });

  it("mês novo começa do zero", async () => {
    banco = novo(undefined, [cache({ recarga_mes_ref: "2026-11", recarga_mes_centavos: 90000 })]);
    banco.tabelas.smartads_investimentos.push({ conta_id: "a", meta_event_key: "velha", origem: "meta", data: "2026-11-28", valor_centavos: 90000 });
    await ler();
    expect(total()).toBe(0);
  });
});
