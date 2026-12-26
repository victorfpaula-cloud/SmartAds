import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bancoFalso } from "./bancoFalso";

let banco = bancoFalso({});
vi.mock("@/lib/supabase/admin", () => ({ criarClienteAdmin: () => ({ from: (t: string) => banco.from(t) }) }));
vi.mock("@/lib/meta/conexao", () => ({ comContaMeta: (_id: string, f: () => unknown) => f() }));
const obterFonteDePagamento = vi.fn();
vi.mock("@/lib/meta/api", () => ({ obterFonteDePagamento: (id: string) => obterFonteDePagamento(id) }));
const relerConta = vi.fn(async (..._a: unknown[]) => undefined);
vi.mock("@/lib/financeiro/atualizarCacheFinanceiro", () => ({ atualizarCacheFinanceiroDaConta: (...a: unknown[]) => relerConta(...a) }));
const refazerRitmo = vi.fn(async (_ids: string[]) => []);
vi.mock("@/lib/cicloSaldo", () => ({ calcularCiclosDasContas: (ids: string[]) => refazerRitmo(ids) }));

import { conferirSaldos } from "@/lib/financeiro/conferirSaldo";

const CEDO = "2026-12-25T11:00:00.000Z", AGORA = "2026-12-25T18:00:00.000Z";
const conta = (id: string, empresa_id = "rede", act = `act_${id}`, ativo = true) => ({ id, ativo: true, meta_ad_account_id: act, smartads_clientes: { empresa_id, ativo } });
const guardado = (conta_id: string, saldo: number | null, p = {}) => ({ conta_id, saldo_disponivel_centavos: saldo, saldo_calculado_em: CEDO, conta_pre_paga: true, ...p });
const saldoNaMeta = (saldos: Record<string, number | null>) =>
  obterFonteDePagamento.mockImplementation(async (act: string) => {
    if (!(act in saldos)) throw new Error("Meta fora do ar");
    return { saldoDisponivelCentavos: saldos[act], texto: `Saldo disponível (${saldos[act]})`, tipo: 20, prePaga: true };
  });
const linha = (id: string) => banco.tabelas.smartads_financeiro_cache.find((l) => l.conta_id === id)!;

describe("saldo conferido ao abrir a tela", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(AGORA) });
    [obterFonteDePagamento, relerConta, refazerRitmo].forEach((f) => f.mockClear());
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => (vi.useRealTimers(), vi.restoreAllMocks()));

  it("grava o saldo de agora; gasto normal não relê a conta inteira", async () => {
    banco = bancoFalso({ smartads_contas_meta: [conta("a")], smartads_financeiro_cache: [guardado("a", 30060)] });
    saldoNaMeta({ act_a: 21040 });
    expect(await conferirSaldos({ empresas: ["rede"], validadeMin: 30 })).toEqual({ conferidas: 1, mudaram: 1, falharam: 0, lidoEm: AGORA });
    expect(linha("a")).toMatchObject({ saldo_disponivel_centavos: 21040, saldo_calculado_em: AGORA, fonte_pagamento_texto: "Saldo disponível (21040)" });
    expect(relerConta).not.toHaveBeenCalled();
    expect(refazerRitmo).toHaveBeenCalledWith([]); // nada a refazer
  });
  it("entrou recarga: relê a conta e refaz o ritmo do saldo", async () => {
    banco = bancoFalso({ smartads_contas_meta: [conta("a")], smartads_financeiro_cache: [guardado("a", 0)] });
    saldoNaMeta({ act_a: 30000 });
    await conferirSaldos({ contaId: "a", validadeMin: 1 });
    expect(relerConta).toHaveBeenCalledWith("a", "act_a");
    expect(refazerRitmo).toHaveBeenCalledWith(["a"]);
  });
  it("a releitura falhou por um instante: tenta mais uma vez, e só uma", async () => {
    for (const [respostas, vezes] of [[[{ erro: "fora do ar" }, { erro: null }], 2], [[{ erro: "x" }, { erro: "x" }, { erro: "x" }], 2]] as const) {
      relerConta.mockReset();
      respostas.forEach((r) => relerConta.mockResolvedValueOnce(r as never));
      banco = bancoFalso({ smartads_contas_meta: [conta("a")], smartads_financeiro_cache: [guardado("a", 0)] });
      saldoNaMeta({ act_a: 30000 });
      await conferirSaldos({ contaId: "a", validadeMin: 1 });
      expect(relerConta).toHaveBeenCalledTimes(vezes);
    }
  });
  it("centavos a mais são acerto da Meta, não recarga", async () => {
    banco = bancoFalso({ smartads_contas_meta: [conta("a")], smartads_financeiro_cache: [guardado("a", 7)] });
    saldoNaMeta({ act_a: 106 });
    await conferirSaldos({ contaId: "a", validadeMin: 1 });
    expect(relerConta).not.toHaveBeenCalled();
  });
  it("duas telas conferindo ao mesmo tempo: a recarga é tratada uma vez só", async () => {
    // As duas leem "0, às 11h" antes de qualquer uma gravar: só quem grava primeiro cuida da recarga.
    let soltar: () => void = () => undefined;
    const juntas = new Promise<void>((r) => (soltar = r));
    let chegaram = 0;
    banco = bancoFalso({ smartads_contas_meta: [conta("a")], smartads_financeiro_cache: [guardado("a", 0)] });
    obterFonteDePagamento.mockImplementation(async () => {
      if (++chegaram === 2) soltar();
      await juntas;
      return { saldoDisponivelCentavos: 30000, texto: "Saldo disponível (R$ 300,00)", tipo: 20, prePaga: true };
    });
    const [um, dois] = await Promise.all([conferirSaldos({ contaId: "a", validadeMin: 1 }), conferirSaldos({ contaId: "a", validadeMin: 1 })]);
    expect(chegaram).toBe(2);
    expect(relerConta).toHaveBeenCalledTimes(1);
    expect([um.mudaram, dois.mudaram]).toEqual([1, 1]); // as duas telas se atualizam
    expect(linha("a").saldo_disponivel_centavos).toBe(30000);
  });
  it("não pergunta sobre cartão, conta nunca lida, saldo de agora, outra empresa nem cliente inativo", async () => {
    banco = bancoFalso({
      smartads_contas_meta: [conta("cartao"), conta("nunca"), conta("recente"), conta("outra", "x"), conta("inativo", "rede", "act_i", false), conta("a")],
      smartads_financeiro_cache: [
        guardado("cartao", -1213, { conta_pre_paga: false }), guardado("recente", 500, { saldo_calculado_em: "2026-12-25T17:45:00.000Z" }),
        guardado("outra", 0), guardado("inativo", 0), guardado("a", 500),
      ],
    });
    saldoNaMeta({ act_a: 500 });
    const r = await conferirSaldos({ empresas: ["rede"], validadeMin: 30 });
    expect(obterFonteDePagamento.mock.calls.map((c) => c[0])).toEqual(["act_a"]);
    // Não mudou nada; a hora que vale para a tela é a mais antiga das que ela mostra.
    expect(r).toEqual({ conferidas: 1, mudaram: 0, falharam: 0, lidoEm: "2026-12-25T17:45:00.000Z" });
  });
  it("duas unidades na mesma conta de anúncio: uma pergunta, o saldo vale para as duas", async () => {
    banco = bancoFalso({ smartads_contas_meta: [conta("p", "rede", "act_1"), conta("e", "rede", "act_1")], smartads_financeiro_cache: [guardado("p", 900), guardado("e", 900)] });
    saldoNaMeta({ act_1: 700 });
    expect(await conferirSaldos({ empresas: ["rede"], validadeMin: 30 })).toMatchObject({ conferidas: 2, mudaram: 2 });
    expect(obterFonteDePagamento).toHaveBeenCalledTimes(1);
    expect([linha("p"), linha("e")].map((l) => l.saldo_disponivel_centavos)).toEqual([700, 700]);
  });
  it("a Meta não mostrou o saldo: fica o que já se sabia, com a hora dele", async () => {
    banco = bancoFalso({ smartads_contas_meta: [conta("a")], smartads_financeiro_cache: [guardado("a", 4200)] });
    saldoNaMeta({ act_a: null });
    expect(await conferirSaldos({ contaId: "a", validadeMin: 1 })).toEqual({ conferidas: 0, mudaram: 0, falharam: 0, lidoEm: null });
    expect(linha("a")).toMatchObject({ saldo_disponivel_centavos: 4200, saldo_calculado_em: CEDO });
  });
  it("uma conta falhou: as outras são conferidas e a tela sabe que faltou uma", async () => {
    banco = bancoFalso({ smartads_contas_meta: [conta("a"), conta("b")], smartads_financeiro_cache: [guardado("a", 100), guardado("b", 100)] });
    saldoNaMeta({ act_b: 90 });
    expect(await conferirSaldos({ validadeMin: 30 })).toEqual({ conferidas: 1, mudaram: 1, falharam: 1, lidoEm: CEDO });
  });
});
