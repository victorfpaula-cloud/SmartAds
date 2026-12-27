import { describe, expect, it } from "vitest";
import { somarLinhas } from "@/lib/analiseTrafego";
import { cliquesNoLinkDe, conversasDe, custoDeCada } from "@/lib/mensagensECliques";
import type { LinhaInsightRelatorio } from "@/lib/meta/api";
import type { DadosRelatorioAds } from "@/lib/relatorioAds";
import { montarKpis } from "@/lib/relatorioAdsPdf";
import { paragrafosDoPdf, textoDoPdf } from "@/lib/textoDoPdf";

const CONVERSA = "onsite_conversion.messaging_conversation_started_7d";
const acoes = (...pares: Array<[string, string]>) => pares.map(([action_type, value]) => ({ action_type, value }));

describe("mensagens e cliques de um anúncio", () => {
  it("mensagem é só a conversa que começou; resposta e curtida não entram", () => {
    expect(conversasDe({ actions: acoes(["post_reaction", "90"], [CONVERSA, "7"], ["onsite_conversion.messaging_first_reply", "5"]) })).toBe(7);
    expect(conversasDe({ actions: acoes(["post_reaction", "90"]) })).toBe(0);
    expect(conversasDe(undefined)).toBe(0);
  });

  it("clique no link vem do campo próprio e, sem ele, da ação", () => {
    expect(cliquesNoLinkDe({ inline_link_clicks: "40", actions: acoes(["link_click", "38"]) })).toBe(40);
    expect(cliquesNoLinkDe({ actions: acoes(["link_click", "38"]) })).toBe(38);
    expect(cliquesNoLinkDe({})).toBe(0);
  });

  it("custo de cada um só existe quando houve algum e o gasto chegou", () => {
    expect(custoDeCada(30, 12)).toBe(2.5);
    expect(custoDeCada(30, 0)).toBeNull();
    expect(custoDeCada(30, null)).toBeNull();
    expect(custoDeCada(null, 12)).toBeNull();
  });

  it("a soma da análise guarda as conversas", () => {
    const linha = (campaign_name: string, n: string) => ({ campaign_name, spend: "10", reach: "100", impressions: "200", actions: acoes([CONVERSA, n]) }) as LinhaInsightRelatorio;
    expect(somarLinhas([linha("Mensagens", "4"), linha("🤖 Boost engajamento 26/12/2026", "3")]).tudo.conversas).toBe(7);
  });
});

describe("mensagens e cliques no relatório", () => {
  const dados = (conversas: number | undefined, cliquesNoLink: number) =>
    ({ totais: { gasto: 60, alcance: 1, impressoes: 1, engajamentos: 1, curtidas: 1, comentarios: 0, compartilhamentos: 0, salvamentos: 0, ctr: 1, cpm: 1, cliquesNoLink, conversas } }) as DadosRelatorioAds;
  const ler = (cartoes: Array<{ rotulo: string; valor: string }>) => Object.fromEntries(cartoes.map((c) => [c.rotulo, c.valor.replace(/\s/g, " ")]));

  it("com a chave ligada, um bloco só deles", () => {
    const k = montarKpis(dados(12, 240), true);
    expect(ler(k.mensagens)).toEqual({ "Mensagens recebidas": "12", "Custo por mensagem": "R$ 5,00", "Cliques no link": "240", "Custo por clique": "R$ 0,25" });
    expect(Object.keys(ler(k.custos))).toEqual(["Investido", "CTR", "CPM"]);
    expect(ler(montarKpis(dados(0, 0), true).mensagens)).toEqual({ "Mensagens recebidas": "0", "Custo por mensagem": "—", "Cliques no link": "0", "Custo por clique": "—" });
    expect(ler(montarKpis(dados(undefined, 0), true).mensagens)["Mensagens recebidas"]).toBe("—");
  });

  it("desligada, nem mensagens nem cliques", () => {
    const k = montarKpis(dados(12, 240), false);
    expect(k.mensagens).toEqual([]);
    expect(Object.keys(ler(k.custos))).toEqual(["Investido", "CTR", "CPM"]);
  });

  it("o relatório automático por e-mail continua com os números de sempre", () => {
    const k = montarKpis(dados(12, 240));
    expect(k.mensagens).toEqual([]);
    expect(Object.keys(ler(k.custos))).toEqual(["Investido", "Cliques no link", "CTR", "CPM"]);
  });

  it("no PDF, número que a Meta não mandou aparece como hífen em vez de sumir", () => {
    expect(textoDoPdf("—")).toBe("-");
    expect(textoDoPdf("🤖 DB - Matão — Boost  26/12")).toBe("DB - Matão - Boost 26/12");
    // Os parágrafos de um evento continuam separados.
    expect(paragrafosDoPdf("Vitrine nova — loja 🎉\n\nFeriado")).toBe("Vitrine nova - loja\n\nFeriado");
  });
});
