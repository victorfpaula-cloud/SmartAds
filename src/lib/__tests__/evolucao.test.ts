import { describe, expect, it } from "vitest";
import { medidasComDados, montarPontos, tetoRedondo } from "@/lib/evolucao";
import type { MetricaDiaria } from "@/lib/historicoDiario";

const dia = (d: string, gastoCentavos: number, resto: Partial<MetricaDiaria> = {}): MetricaDiaria => ({
  dia: d, gastoCentavos, alcance: 100, impressoes: 0, cliques: 0, engajamentos: 5, conversas: 0, ...resto,
});

describe("evolução da unidade", () => {
  it("um ponto por dia, e dia sem leitura não vira zero", () => {
    const p = montarPontos([dia("2026-12-23", 1050), dia("2026-12-25", 0)], "gasto", "2026-12-25", 3, 1);
    expect(p.map((x) => [x.fim, x.valor])).toEqual([["2026-12-23", 10.5], ["2026-12-24", null], ["2026-12-25", 0]]);
  });

  it("a semana soma o gasto e tira a média do alcance", () => {
    const dias = Array.from({ length: 7 }, (_, i) => dia(`2026-12-${19 + i}`, 1000, { alcance: 100 + i }));
    expect(montarPontos(dias, "gasto", "2026-12-25", 1, 7)).toEqual([{ inicio: "2026-12-19", fim: "2026-12-25", valor: 70, diasLidos: 7 }]);
    expect(montarPontos(dias, "alcance", "2026-12-25", 1, 7)[0].valor).toBe(103);
  });

  it("as semanas de antes do histórico não aparecem, mas um buraco no meio aparece", () => {
    const p = montarPontos([dia("2026-12-06", 100), dia("2026-12-25", 100)], "gasto", "2026-12-25", 13, 7);
    expect(p.map((x) => x.valor)).toEqual([1, null, 1]);
    expect(p[0].diasLidos).toBe(1);
    expect(montarPontos([], "gasto", "2026-12-25", 13, 7).every((x) => x.valor === null)).toBe(true);
  });

  it("atravessa a virada do ano", () => {
    expect(montarPontos([], "gasto", "2027-01-02", 4, 1).map((x) => x.fim)).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
  });

  it("só oferece a medida que a unidade tem", () => {
    expect(medidasComDados([dia("2026-12-25", 0, { alcance: null, engajamentos: 0 })])).toEqual(["gasto"]);
    expect(medidasComDados([dia("2026-12-25", 100, { conversas: 2 })])).toEqual(["gasto", "alcance", "engajamentos", "conversas"]);
  });

  it("o topo da escala é redondo e nunca menor que o maior valor", () => {
    expect([0, 1, 3, 10, 27, 100, 143, 610, 9999].map(tetoRedondo)).toEqual([2, 2, 4, 10, 40, 100, 200, 800, 10000]);
    for (let v = 0.37; v < 200000; v *= 1.37) expect(tetoRedondo(v)).toBeGreaterThanOrEqual(v);
  });
});
