import type { MetricaDiaria } from "@/lib/historicoDiario";
import { adicionarDias } from "@/lib/tempoSaoPaulo";

/** O gráfico da evolução de uma unidade: um ponto por dia ou por semana, a partir do histórico diário. */

export type Medida = "gasto" | "alcance" | "engajamentos" | "conversas" | "cliques";

export const MEDIDAS: Record<Medida, { nome: string; unidade: string; ler: (m: MetricaDiaria) => number | null; soma: boolean }> = {
  gasto: { nome: "Gasto", unidade: "", ler: (m) => m.gastoCentavos / 100, soma: true },
  // Alcance de dias diferentes não se soma (é a mesma pessoa de novo): na semana vale a média por dia.
  alcance: { nome: "Alcance", unidade: "pessoas", ler: (m) => m.alcance, soma: false },
  engajamentos: { nome: "Engajamentos", unidade: "engajamentos", ler: (m) => m.engajamentos, soma: true },
  conversas: { nome: "Mensagens", unidade: "mensagens", ler: (m) => m.conversas, soma: true },
  cliques: { nome: "Cliques no link", unidade: "cliques", ler: (m) => m.cliques, soma: true },
};

export interface Ponto {
  inicio: string;
  fim: string;
  /** null = nenhum dia lido na Meta; é diferente de zero. */
  valor: number | null;
  diasLidos: number;
}

/** `quantos` pontos de `tamanho` dias cada, do mais antigo ao que termina em `ate`. */
export function montarPontos(porDia: MetricaDiaria[], medida: Medida, ate: string, quantos: number, tamanho: 1 | 7): Ponto[] {
  const { ler, soma } = MEDIDAS[medida];
  const valores = new Map(porDia.map((m) => [m.dia, ler(m)]));
  const pontos = Array.from({ length: quantos }, (_, i): Ponto => {
    const fim = adicionarDias(ate, -(quantos - 1 - i) * tamanho);
    const inicio = adicionarDias(fim, 1 - tamanho);
    const lidos: number[] = [];
    for (let d = inicio; d <= fim; d = adicionarDias(d, 1)) {
      const v = valores.get(d);
      if (typeof v === "number") lidos.push(v);
    }
    const total = lidos.reduce((a, b) => a + b, 0);
    return { inicio, fim, valor: lidos.length === 0 ? null : soma ? total : Math.round(total / lidos.length), diasLidos: lidos.length };
  });
  // Semanas de antes de o histórico começar não viram um vazio no começo do gráfico.
  return tamanho === 7 ? pontos.slice(Math.max(0, pontos.findIndex((p) => p.valor !== null))) : pontos;
}

/** As medidas que esta unidade tem para mostrar. O gasto sempre aparece. */
export function medidasComDados(porDia: MetricaDiaria[]): Medida[] {
  return (Object.keys(MEDIDAS) as Medida[]).filter((k) => k === "gasto" || porDia.some((m) => (MEDIDAS[k].ler(m) ?? 0) > 0));
}

/** O topo da escala: um número redondo que divide certo ao meio. */
export function tetoRedondo(maior: number): number {
  if (maior <= 0) return 2;
  const base = 10 ** Math.floor(Math.log10(maior));
  const teto = [1, 2, 4, 6, 8, 10].filter((n) => n > 1 || base >= 10).find((n) => n * base >= maior) ?? 10;
  return Number((teto * base).toPrecision(3));
}
