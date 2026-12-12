import { describe, expect, it } from "vitest";
import type { AnaliseTrafego, Metricas, UnidadeAnalise } from "@/lib/analiseTrafego";
import { ajustarPorInvestimento, alcanceEsperado, comparar, custoPorInteracao, custoPorMil, estimarResultado, julgarPorInvestimento, linhasDasUnidades, totaisDaRede, variacao } from "@/lib/analiseResumo";

const m = (gasto: number, alcance: number, interacoes = 0): Metricas => ({
  gasto, alcance, impressoes: alcance, interacoes, curtidas: 0, comentarios: 0, salvamentos: 0, compartilhamentos: 0, campanhas: gasto > 0 ? 1 : 0,
});
const un = (nome: string, atual: Metricas, anterior: Metricas, erro: string | null = null): UnidadeAnalise => ({
  contaId: nome, unidade: nome, erro, boostLigado: true, boostDiario: 20, atual: { boost: atual, tudo: atual }, anterior: { boost: anterior, tudo: anterior },
});
const analise = (unidades: UnidadeAnalise[]): AnaliseTrafego => ({ calculadoEm: "2026-12-12T12:00:00Z", dias: 30, periodo: { desde: "2026-11-12", ate: "2026-12-11" }, unidades });

describe("contas da tela Análise", () => {
  it("custo a cada mil pessoas alcançadas", () => {
    expect(custoPorMil(100, 10_000)).toBe(10);
    expect(custoPorMil(0, 10_000)).toBeNull();
    expect(custoPorMil(100, 0)).toBeNull();
  });

  it("custo por interação e variação entre períodos", () => {
    expect(custoPorInteracao(50, 100)).toBe(0.5);
    expect(custoPorInteracao(50, 0)).toBeNull();
    expect(variacao(120, 100)).toBe(20);
    expect(variacao(80, 100)).toBe(-20);
    expect(variacao(10, 0)).toBeNull();
  });

  it("a comparação em palavras usa uma margem de 15% sobre a média da rede", () => {
    expect(comparar(8, 10)).toBe("barato");
    expect(comparar(10, 10)).toBe("media");
    expect(comparar(11.4, 10)).toBe("media");
    expect(comparar(12, 10)).toBe("caro");
    expect(comparar(null, 10)).toBe("sem");
    expect(comparar(5, null)).toBe("sem");
  });

  it("soma a rede ignorando unidades com erro de leitura", () => {
    const a = analise([un("A", m(100, 10_000, 500), m(80, 8_000)), un("B", m(50, 2_000, 100), m(50, 2_500)), un("C", m(999, 999), m(999, 999), "falha")]);
    const t = totaisDaRede(a, "boost");
    expect(t.atual).toEqual({ gasto: 150, alcance: 12_000, interacoes: 600, unidades: 2 });
    expect(t.anterior.gasto).toBe(130);
  });

  it("ordena as unidades por quem mais investiu, quem mais alcançou ou quem é mais barato", () => {
    const a = analise([un("A", m(100, 10_000), m(0, 0)), un("B", m(300, 6_000), m(0, 0)), un("C", m(50, 8_000), m(0, 0))]);
    expect(linhasDasUnidades(a, "boost", "gasto").linhas.map((l) => l.unidade)).toEqual(["B", "A", "C"]);
    expect(linhasDasUnidades(a, "boost", "alcance").linhas.map((l) => l.unidade)).toEqual(["A", "C", "B"]);
    const barato = linhasDasUnidades(a, "boost", "barato");
    expect(barato.linhas.map((l) => l.unidade)).toEqual(["C", "A", "B"]);
    expect(barato.mediaRede).toBeCloseTo((450 / 24_000) * 1000, 5);
  });
});

describe("custo justo por investimento", () => {
  const rede = [
    { gasto: 100, alcance: 5000 },
    { gasto: 500, alcance: 20000 },
    { gasto: 1000, alcance: 36000 },
    { gasto: 5000, alcance: 150000 },
    { gasto: 2000, alcance: 66000 },
  ];
  it("sem pelo menos 4 unidades não há base", () => {
    expect(ajustarPorInvestimento(rede.slice(0, 3))).toBeNull();
  });
  it("mantém o expoente entre 0,4 e 1", () => {
    const aj = ajustarPorInvestimento(rede)!;
    expect(aj.b).toBeGreaterThanOrEqual(0.4);
    expect(aj.b).toBeLessThanOrEqual(1);
  });
  it("quem alcança bem acima do esperado é mais barato, bem abaixo é mais caro", () => {
    const aj = ajustarPorInvestimento(rede)!;
    const esp = alcanceEsperado(1000, aj);
    expect(julgarPorInvestimento(1000, esp * 1.3, aj).veredito).toBe("barato");
    expect(julgarPorInvestimento(1000, esp * 0.7, aj).veredito).toBe("caro");
    expect(julgarPorInvestimento(1000, esp, aj).veredito).toBe("media");
  });
  it("sem gasto ou alcance não julga", () => {
    const aj = ajustarPorInvestimento(rede)!;
    expect(julgarPorInvestimento(0, 100, aj).veredito).toBe("sem");
    expect(julgarPorInvestimento(100, 0, aj).veredito).toBe("sem");
  });
  it("estima o resultado de outro valor com a escala", () => {
    expect(estimarResultado(1000, 100, 100, 0.85)).toBeCloseTo(1000);
    expect(estimarResultado(1000, 100, 500, 0.85)).toBeGreaterThan(1000);
    expect(estimarResultado(1000, 100, 500, 0.85)).toBeLessThan(5000);
    expect(estimarResultado(0, 100, 500, 0.85)).toBe(0);
  });
});
