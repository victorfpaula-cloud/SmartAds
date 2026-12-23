import { describe, expect, it } from "vitest";
import { inicioDaBusca, preencherDias, separarPorSigla, somarPorDia, totalizar } from "@/lib/historicoDiario";
import { FERRAMENTAS } from "@/lib/agente/ferramentas";
import { decidirAcesso } from "@/lib/agente/politica";

const ID = "0013a0e3-17a1-409e-81d5-c4aa368ae51b";

describe("histórico diário", () => {
  it("busca 90 dias na primeira vez, relê 3 dias depois e cobre noites perdidas", () => {
    expect(inicioDaBusca("2026-12-23", null)).toBe("2026-09-24");
    expect(inicioDaBusca("2026-12-23", "2026-12-22")).toBe("2026-12-20");
    expect(inicioDaBusca("2026-12-23", "2026-12-10")).toBe("2026-12-10");
    expect(inicioDaBusca("2026-12-23", "2026-01-01")).toBe("2026-09-24");
  });
  it("converte os números da Meta e grava zero nos dias lidos sem anúncio", () => {
    const lidos = somarPorDia(
      [
        { date_start: "2026-12-21", spend: "15.35", reach: "900", impressions: "1000", inline_link_clicks: "7", actions: [{ action_type: "post_engagement", value: "80" }, { action_type: "onsite_conversion.messaging_conversation_started_7d", value: "3" }] },
      ],
      true
    );
    const dias = preencherDias(lidos, "2026-12-20", "2026-12-21", true);
    expect(dias[0]).toEqual({ dia: "2026-12-20", gastoCentavos: 0, alcance: 0, impressoes: 0, cliques: 0, engajamentos: 0, conversas: 0 });
    expect(totalizar(dias)).toMatchObject({ gastoCentavos: 1535, diasComAnuncio: 1, diasLidos: 2 });
    expect(lidos).toEqual([{ dia: "2026-12-21", gastoCentavos: 1535, alcance: 900, impressoes: 1000, cliques: 7, engajamentos: 80, conversas: 3 }]);
  });
  it("conta de anúncio dividida: separa por sigla, soma campanhas e não inventa alcance", () => {
    const linhas = [
      { date_start: "2026-12-21", campaign_name: "🤖 (EXP) Cadastro", spend: "10", impressions: "100" },
      { date_start: "2026-12-21", campaign_name: "🤖 Boost", spend: "5", impressions: "50" },
      { date_start: "2026-12-21", campaign_name: "Antiga", spend: "2", impressions: "20" },
    ];
    const r = separarPorSigla(linhas, [{ id: "base", sigla: null }, { id: "exp", sigla: "EXP" }]);
    expect(somarPorDia(r.get("exp")!, false)[0].gastoCentavos).toBe(1000);
    const base = somarPorDia(r.get("base")!, false);
    expect(base[0]).toMatchObject({ gastoCentavos: 700, impressoes: 70, alcance: null });
    expect(totalizar(base)).toMatchObject({ gastoCentavos: 700, diasComAnuncio: 1 });
  });
});

describe("ferramentas do agente", () => {
  const args = { empresa_id: ID, conta_id: ID, cliente_id: ID, campaign_id: "120250604782960470", adset_id: "120250604782960470", instagram_business_id: "17841400000000000", tipo: "diario", valor_centavos: 1000, campanha: {}, orcamento_centavos: 1000, texto: "x", data: "2026-12-23" };
  it("toda ferramenta aponta pra uma rota liberada; as de consulta funcionam com chave de leitura", () => {
    for (const f of FERRAMENTAS) {
      const c = f.montar(args);
      const caminho = c.caminho.split("?")[0];
      expect(decidirAcesso("total", c.metodo, caminho).ok, f.nome).toBe(true);
      expect(decidirAcesso("leitura", c.metodo, caminho).ok, f.nome).toBe(f.somenteLeitura);
    }
  });
  it("nomes não se repetem", () => {
    expect(new Set(FERRAMENTAS.map((f) => f.nome)).size).toBe(FERRAMENTAS.length);
  });
});
