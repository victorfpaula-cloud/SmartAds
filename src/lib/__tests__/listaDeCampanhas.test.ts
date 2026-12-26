import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ criarClienteAdmin: () => ({}) }));

import {
  comMudancaAplicada,
  conjuntoDoOrcamento,
  donaDaCampanha,
  fimDaCampanha,
  montarUltimaLista,
  mudancasDaLeitura,
  orcamentoDaCampanha,
  type LinhaGuardada,
} from "@/lib/listaDeCampanhas";
import { instante, juntarLeitura, periodoDaCampanha, quandoFoi, statusDaCampanha } from "@/lib/campanhasExibicao";
import type { CampanhaMeta, ConjuntoResumoMeta } from "@/lib/meta/api";

const campanha = (id: string, extra: Partial<CampanhaMeta> = {}): CampanhaMeta => ({
  id,
  name: `Campanha ${id}`,
  status: "ACTIVE",
  effective_status: "ACTIVE",
  objective: "OUTCOME_ENGAGEMENT",
  ...extra,
});
const conjunto = (id: string, campaign_id: string, extra: Partial<ConjuntoResumoMeta> = {}): ConjuntoResumoMeta => ({
  id,
  campaign_id,
  effective_status: "ACTIVE",
  daily_budget: "1000",
  ...extra,
});
const guardada = (id: string, conta_id: string, meta_campaign_id: string, extra: Partial<LinhaGuardada> = {}) => ({
  id,
  conta_id,
  meta_campaign_id,
  nome: `Campanha ${meta_campaign_id}`,
  objetivo: "OUTCOME_ENGAGEMENT",
  orcamento_diario_centavos: 1000,
  vitalicio: false,
  fim_em: null,
  ...extra,
});

describe("orçamento e prazo da campanha", () => {
  it("campanha ativa soma só os conjuntos ativos; pausada soma os que não foram apagados", () => {
    const conjuntos = [
      conjunto("a", "1"),
      conjunto("b", "1", { daily_budget: "500", effective_status: "PAUSED" }),
      conjunto("c", "1", { daily_budget: "9900", effective_status: "ARCHIVED" }),
    ];
    expect(orcamentoDaCampanha(campanha("1"), conjuntos)).toEqual({ diarioCentavos: 1000, vitalicioCentavos: null });
    expect(orcamentoDaCampanha(campanha("1", { effective_status: "PAUSED" }), conjuntos).diarioCentavos).toBe(1500);
  });

  it("sem valor nos conjuntos vale o da campanha; sem nada, fica vazio (nunca zero)", () => {
    expect(orcamentoDaCampanha(campanha("1", { daily_budget: "2500" }), [])).toEqual({ diarioCentavos: 2500, vitalicioCentavos: null });
    expect(orcamentoDaCampanha(campanha("1"), [])).toEqual({ diarioCentavos: null, vitalicioCentavos: null });
  });

  it("só dá para mudar o valor pelo app quando um conjunto só guarda esse valor", () => {
    expect(conjuntoDoOrcamento([conjunto("a", "1")])).toBe("a");
    expect(conjuntoDoOrcamento([conjunto("a", "1"), conjunto("b", "1")])).toBeNull();
    expect(conjuntoDoOrcamento([conjunto("a", "1"), conjunto("b", "1", { effective_status: "DELETED" })])).toBe("a");
    expect(conjuntoDoOrcamento([conjunto("a", "1", { daily_budget: undefined })])).toBeNull();
    expect(conjuntoDoOrcamento([])).toBeNull();
  });

  it("termina no maior prazo dos conjuntos ativos; um sem prazo deixa contínua", () => {
    const a = conjunto("a", "1", { end_time: "2026-12-26T10:00:00-0300" });
    const b = conjunto("b", "1", { end_time: "2026-12-28T10:00:00-0300" });
    expect(fimDaCampanha(campanha("1"), [a, b])).toBe(b.end_time);
    expect(fimDaCampanha(campanha("1"), [a, conjunto("c", "1")])).toBeNull();
    expect(fimDaCampanha(campanha("1", { stop_time: "2026-12-30T10:00:00-0300" }), [a])).toBe("2026-12-30T10:00:00-0300");
  });
});

describe("de quem é a campanha quando duas unidades usam a mesma conta", () => {
  const principal = { id: "principal", sigla_campanha: null };
  const expansao = { id: "expansao", sigla_campanha: "EXP" };
  it("a sigla no nome manda; o resto é da que não tem sigla", () => {
    expect(donaDaCampanha([principal, expansao], "🤖 (EXP) Boost")?.id).toBe("expansao");
    expect(donaDaCampanha([principal, expansao], "🤖 Boost")?.id).toBe("principal");
    expect(donaDaCampanha([expansao], "🤖 Boost")?.id).toBe("expansao");
  });
});

describe("o que muda na lista guardada depois de uma leitura", () => {
  const contas = [{ id: "conta" }];

  it("leitura igual à guardada não escreve nada (nem com o fuso escrito de outro jeito)", () => {
    const r = mudancasDaLeitura({
      contas,
      guardadas: [guardada("g1", "conta", "1", { fim_em: "2126-12-29T19:00:00+00:00" })],
      lidas: [campanha("1", { stop_time: "2126-12-29T16:00:00-0300" })],
      conjuntos: [conjunto("a", "1")],
      completa: true,
    });
    expect(r).toEqual({ gravar: [], apagar: [] });
  });

  it("grava a nova e a que mudou de valor, tira a que foi pausada", () => {
    const r = mudancasDaLeitura({
      contas,
      guardadas: [guardada("g1", "conta", "1"), guardada("g2", "conta", "2")],
      lidas: [campanha("1"), campanha("2", { effective_status: "PAUSED" }), campanha("3")],
      conjuntos: [conjunto("a", "1", { daily_budget: "2000" }), conjunto("c", "3")],
      completa: true,
    });
    expect(r.gravar.map((l) => [l.meta_campaign_id, l.orcamento_diario_centavos])).toEqual([["1", 2000], ["3", 1000]]);
    expect(r.apagar).toEqual(["g2"]);
  });

  it("campanha fora da página lida só sai quando a leitura trouxe a conta inteira", () => {
    const p = { contas, guardadas: [guardada("g9", "conta", "9")], lidas: [campanha("1")], conjuntos: [conjunto("a", "1")] };
    expect(mudancasDaLeitura({ ...p, completa: false }).apagar).toEqual([]);
    expect(mudancasDaLeitura({ ...p, completa: true }).apagar).toEqual(["g9"]);
  });

  it("sem os conjuntos não grava valor errado, só tira o que parou", () => {
    const r = mudancasDaLeitura({
      contas,
      guardadas: [guardada("g1", "conta", "1"), guardada("g2", "conta", "2")],
      lidas: [campanha("1"), campanha("2", { effective_status: "PAUSED" })],
      conjuntos: null,
      completa: true,
    });
    expect(r).toEqual({ gravar: [], apagar: ["g2"] });
  });

  it("campanha que passou para a outra unidade da mesma conta sai de uma e entra na outra", () => {
    const r = mudancasDaLeitura({
      contas: [{ id: "principal" }, { id: "expansao", sigla_campanha: "EXP" }],
      guardadas: [guardada("g1", "principal", "1")],
      lidas: [campanha("1", { name: "🤖 (EXP) Boost" })],
      conjuntos: [conjunto("a", "1")],
      completa: true,
    });
    expect(r.gravar.map((l) => l.conta_id)).toEqual(["expansao"]);
    expect(r.apagar).toEqual(["g1"]);
  });
});

describe("mudança que a Meta aceitou mas a conferência ainda não mostra", () => {
  const lida = { campanha: campanha("1"), conjuntos: [conjunto("a", "1"), conjunto("b", "1")] };
  it("vale a mudança", () => {
    expect(comMudancaAplicada(lida, { status: "PAUSED" }).campanha).toMatchObject({ status: "PAUSED", effective_status: "PAUSED" });
    const r = comMudancaAplicada(lida, { conjuntoId: "b", tipo: "diario", valorCentavos: 2500 });
    expect(r.conjuntos.map((c) => c.daily_budget)).toEqual(["1000", "2500"]);
  });
  it("ativou e a Meta ainda diz que o conjunto está parado pela campanha: o valor continua contando", () => {
    const parada = {
      campanha: campanha("1", { status: "PAUSED", effective_status: "PAUSED" }),
      conjuntos: [conjunto("a", "1", { effective_status: "CAMPAIGN_PAUSED" }), conjunto("b", "1", { effective_status: "PAUSED", daily_budget: "700" })],
    };
    const r = comMudancaAplicada(parada, { status: "ACTIVE" });
    // O conjunto que alguém pausou por conta própria continua pausado.
    expect(r.conjuntos.map((c) => c.effective_status)).toEqual(["ACTIVE", "PAUSED"]);
    expect(orcamentoDaCampanha(r.campanha, r.conjuntos).diarioCentavos).toBe(1000);
    expect(comMudancaAplicada(parada, { status: "PAUSED" }).conjuntos).toEqual(parada.conjuntos);
  });
  it("não esconde um problema que a Meta avisou ao ativar", () => {
    const comProblema = { ...lida, campanha: campanha("1", { effective_status: "WITH_ISSUES" }) };
    expect(comMudancaAplicada(comProblema, { status: "ACTIVE" }).campanha.effective_status).toBe("WITH_ISSUES");
  });
});

describe("última lista guardada", () => {
  const ligada = (conta: string) => ({ meta_ad_account_id: conta });
  const agora = new Date("2026-12-25T12:00:00Z");
  const p = {
    contaId: "a",
    agora,
    linhas: [
      { ...guardada("1", "a", "120001"), smartads_contas_meta: ligada("act_1") },
      { ...guardada("2", "b", "120002"), smartads_contas_meta: ligada("act_1") }, // outra unidade, mesma conta de anúncio
      { ...guardada("3", "a", "90001", { fim_em: "2026-12-24T10:00:00Z" }), smartads_contas_meta: ligada("act_1") }, // já terminou
      { ...guardada("4", "c", "120009"), smartads_contas_meta: ligada("act_2") },
    ],
    gastos: [
      { conta_id: "a", mes: "2026-12", gasto_mes_centavos: 1000, campanhas_lidas_em: "2026-12-25T09:00:00Z", smartads_contas_meta: ligada("act_1") },
      { conta_id: "b", mes: "2026-12", gasto_mes_centavos: 500, campanhas_lidas_em: "2026-12-25T09:00:00Z", smartads_contas_meta: ligada("act_1") },
      { conta_id: "c", mes: "2026-12", gasto_mes_centavos: 9999, campanhas_lidas_em: null, smartads_contas_meta: ligada("act_2") },
    ],
    criadas: [{ id: "local", meta_campaign_id: "120001", meta_adset_id: "s1", tipo_modelo: "alcance", meta_ad_ids: ["x"] }],
  };

  it("traz a conta de anúncio inteira, sem as que já terminaram, da mais nova para a mais antiga", () => {
    const r = montarUltimaLista(p);
    expect(r.campanhas.map((c) => c.id)).toEqual(["120002", "120001"]);
    expect(r.campanhas[1].local?.id).toBe("local");
    expect(r.gastoMesCentavos).toBe(1500);
    expect(r.lidaEm).toBe("2026-12-25T09:00:00Z");
  });

  it("gasto que ainda não chegou é 'não sei', nunca zero", () => {
    expect(montarUltimaLista(p).campanhas[0]).toMatchObject({ spendTotal: null, gastoMesReais: null, guardada: true });
  });

  it("gasto do mês passado não aparece como se fosse deste", () => {
    const gastos = p.gastos.map((g) => ({ ...g, mes: "2026-11" }));
    expect(montarUltimaLista({ ...p, gastos }).gastoMesCentavos).toBeNull();
  });

  it("conta sem nada guardado abre vazia e sem data", () => {
    expect(montarUltimaLista({ ...p, contaId: "z" })).toEqual({ campanhas: [], lidaEm: null, gastoMesCentavos: null });
  });
});

describe("como a campanha aparece", () => {
  const agora = Date.parse("2026-12-25T12:00:00Z");

  it("lê o fuso que a Meta manda sem os dois-pontos", () => {
    expect(instante("2026-12-29T23:59:59-0300")).toBe(Date.parse("2026-12-30T02:59:59Z"));
    expect(instante("2026-12-29T23:59:59Z")).toBe(Date.parse("2026-12-29T23:59:59Z"));
  });

  it("prazo vencido é encerrada mesmo com a Meta dizendo ativa; problema fica à vista", () => {
    const s = (effective_status: string, stop_time?: string) => statusDaCampanha({ effective_status, stop_time }, agora);
    expect(s("ACTIVE", "2026-12-25T08:00:00-0300")).toMatchObject({ grupo: "encerrada", clicavel: false });
    expect(s("ACTIVE", "2026-12-25T10:00:00-0300")).toMatchObject({ grupo: "noAr", clicavel: true });
    expect(s("PAUSED")).toMatchObject({ grupo: "pausada", clicavel: true });
    expect(s("ADSET_PAUSED")).toMatchObject({ grupo: "pausada", clicavel: false });
    expect(s("WITH_ISSUES")).toMatchObject({ grupo: "noAr", clicavel: false });
    expect(s("ALGO_NOVO")).toMatchObject({ rotulo: "ALGO_NOVO", grupo: "noAr", clicavel: false });
  });

  it("período com o que se sabe", () => {
    expect(periodoDaCampanha({ start_time: "2026-12-20T16:00:00-0300", stop_time: "2026-12-29T16:00:00-0300" })).toBe("20/12/26 – 29/12/26");
    expect(periodoDaCampanha({ start_time: "2026-12-20T16:00:00-0300" })).toBe("Desde 20/12/26, sem data de término");
    expect(periodoDaCampanha({ stop_time: "2026-12-29T19:00:00Z" })).toBe("até 29/12/26");
    expect(periodoDaCampanha({})).toBe("");
  });

  it("hora da leitura no fuso de São Paulo", () => {
    const ref = new Date("2026-12-25T12:00:00Z");
    expect(quandoFoi("2026-12-25T09:02:00Z", ref)).toBe("hoje às 06:02");
    expect(quandoFoi("2026-12-25T01:00:00Z", ref)).toBe("ontem às 22:00");
    expect(quandoFoi("2026-12-23T21:00:00Z", ref)).toBe("23/12 às 18:00");
  });

  it("campanha no ar que ficou para a página seguinte não some da tela", () => {
    const c = (id: string, extra = {}) => ({ id, effective_status: "ACTIVE", ...extra }) as any;
    const naTela = [c("1", { guardada: true }), c("2", { guardada: true }), c("3"), c("4", { effective_status: "PAUSED" })];
    expect(juntarLeitura([c("1")], naTela, true).map((x) => x.id)).toEqual(["1", "2", "3"]);
    expect(juntarLeitura([c("1")], naTela, false).map((x) => x.id)).toEqual(["1"]);
  });
});
