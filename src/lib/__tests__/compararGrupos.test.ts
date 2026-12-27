import { describe, expect, it } from "vitest";
import type { AnaliseTrafego, Metricas, UnidadeAnalise } from "@/lib/analiseTrafego";
import { compararGrupos } from "@/lib/compararGrupos";

const met = (gasto: number, alcance: number, interacoes: number, cliques?: number): Metricas => ({
  gasto, alcance, impressoes: alcance, interacoes, cliques, curtidas: 0, comentarios: 0, salvamentos: 0, compartilhamentos: 0, campanhas: gasto > 0 ? 1 : 0,
});
const un = (id: string, tudo: Metricas, erro: string | null = null): UnidadeAnalise => ({
  contaId: id, unidade: id, erro, boostLigado: true, boostDiario: 7,
  atual: { tudo, boost: met(0, 0, 0) }, anterior: { tudo, boost: met(0, 0, 0) },
});
const analise = (unidades: UnidadeAnalise[]): AnaliseTrafego => ({ calculadoEm: "", dias: 30, periodo: { desde: "2026-11-21", ate: "2026-12-20" }, unidades });
const minhas = (id: string) => id.startsWith("M");
const seg = (total: number, ganho: number, completo = true) => ({ total, ganho, completo, desde: "2026-11-21" });

describe("administradas contra as outras", () => {
  const a = analise([
    un("M1", met(1000, 100_000, 5000, 200)),
    un("M2", met(500, 50_000, 2500, 100)),
    un("O1", met(3000, 150_000, 6000, 300)),
    un("O2", met(0, 0, 0)),
    un("O3", met(9999, 1, 1), "sem leitura"),
  ]);
  const c = compararGrupos(a, "tudo", minhas, new Map([["M1", seg(1100, 100)], ["M2", seg(550, 50)], ["O1", seg(2020, 20)], ["O2", seg(500, 400, false)]]))!;
  const linha = (nome: string) => c.linhas.find((l) => l.rotulo.startsWith(nome))!;

  it("conta quem investiu e diz quantas a Meta não deixou ler", () => {
    expect(c.meus).toEqual({ unidades: 2, investindo: 2, semLeitura: 0 });
    expect(c.outros).toEqual({ unidades: 3, investindo: 1, semLeitura: 1 });
  });

  it("é média por unidade que investiu, e custo do grupo inteiro", () => {
    expect(linha("Investido")).toMatchObject({ meus: 750, outros: 3000, diferenca: -75, melhor: null });
    expect(linha("Pessoas")).toMatchObject({ meus: 75_000, outros: 150_000, diferenca: -50, melhor: false });
    expect(linha("Custo para alcançar mil")).toMatchObject({ meus: 10, outros: 20, diferenca: -50, melhor: true });
    expect(linha("Custo por curtida")).toMatchObject({ meus: 0.2, outros: 0.5, melhor: true });
    expect(linha("Custo por clique")).toMatchObject({ meus: 5, outros: 10, melhor: true });
  });

  it("seguidores: só quem tem o histórico do período inteiro", () => {
    expect(linha("Seguidores")).toMatchObject({ meus: 75, outros: 20, melhor: true });
    expect(linha("Crescimento")).toMatchObject({ meus: 10, outros: 1, diferenca: null, melhor: true });
  });

  it("número que falta fica vazio, sem vencedor; linha sem nenhum dos lados some", () => {
    const boost = compararGrupos(a, "boost", minhas)!;
    expect(boost.linhas).toEqual([]);
    const soMeus = compararGrupos(analise([un("M1", met(100, 1000, 10)), un("O1", met(0, 0, 0))]), "tudo", minhas)!;
    expect(soMeus.linhas.map((l) => [l.rotulo.slice(0, 9), l.outros, l.diferenca, l.melhor])).toEqual([
      ["Investido", null, null, null], ["Pessoas a", null, null, null], ["Custo par", null, null, null], ["Custo por", null, null, null],
    ]);
  });

  it("dá no mesmo quando a diferença some no arredondamento", () => {
    const igual = compararGrupos(analise([un("M1", met(100, 10_000, 100)), un("O1", met(100.1, 10_000, 100))]), "tudo", minhas)!;
    expect(igual.linhas.every((l) => l.diferenca === 0 && l.melhor === null)).toBe(true);
  });

  it("mensagens só aparecem quando a análise de todas as unidades lidas já tem o número", () => {
    const com = (id: string, gasto: number, conversas?: number) => un(id, { ...met(gasto, 1000, 10), conversas });
    const mensagens = (...us: UnidadeAnalise[]) => compararGrupos(analise(us), "tudo", minhas)!.linhas.find((l) => l.rotulo === "Mensagens por unidade");
    expect(mensagens(com("M1", 100, 30), com("M2", 100, 10), com("O1", 100, 5), un("O2", met(9, 1, 1), "sem leitura"))).toMatchObject({ meus: 20, outros: 5, diferenca: 300, melhor: true });
    expect(mensagens(com("M1", 100, 30), com("O1", 100))).toBeUndefined();
  });

  it("sem unidade de um dos lados não há comparação", () => {
    expect(compararGrupos(a, "tudo", () => true)).toBeNull();
    expect(compararGrupos(a, "tudo", () => false)).toBeNull();
  });
});
