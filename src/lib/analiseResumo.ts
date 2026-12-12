import type { AnaliseTrafego, Escopo, Metricas } from "@/lib/analiseTrafego";

/** Contas simples e puras da tela Análise (testáveis sem a Meta): total da rede, custo a cada mil
 * pessoas alcançadas e a comparação em palavras. Tudo sai do MESMO cache da análise de tráfego, por
 * isso as abas da tela nunca discordam entre si. */

export interface Total {
  gasto: number;
  alcance: number;
  interacoes: number;
  unidades: number;
}

export const custoPorMil = (gasto: number, alcance: number): number | null => (gasto > 0 && alcance > 0 ? (gasto / alcance) * 1000 : null);
export const custoPorInteracao = (gasto: number, interacoes: number): number | null => (gasto > 0 && interacoes > 0 ? gasto / interacoes : null);

/** Variação em % de um período para o outro (null quando não há base de comparação). */
export function variacao(atual: number, anterior: number): number | null {
  return anterior > 0 ? Math.round((atual / anterior - 1) * 100) : null;
}

function somar(analise: AnaliseTrafego, escopo: Escopo, qual: "atual" | "anterior"): Total {
  const t: Total = { gasto: 0, alcance: 0, interacoes: 0, unidades: 0 };
  for (const u of analise.unidades) {
    if (u.erro) continue;
    const m: Metricas = u[qual][escopo];
    t.gasto += m.gasto;
    t.alcance += m.alcance;
    t.interacoes += m.interacoes;
    if (m.gasto > 0) t.unidades++;
  }
  return t;
}

export function totaisDaRede(analise: AnaliseTrafego, escopo: Escopo): { atual: Total; anterior: Total } {
  return { atual: somar(analise, escopo, "atual"), anterior: somar(analise, escopo, "anterior") };
}

export type Comparacao = "barato" | "media" | "caro" | "sem";

export interface LinhaUnidade {
  contaId: string;
  unidade: string;
  erro: string | null;
  gasto: number;
  alcance: number;
  interacoes: number;
  custoMil: number | null;
  comparacao: Comparacao;
}

/** Compara o custo a cada mil de cada unidade com o da própria rede: mais de 15% abaixo = mais barato,
 * mais de 15% acima = mais caro. Sem investimento ou sem alcance, fica "sem". */
export function comparar(custoMil: number | null, mediaRede: number | null): Comparacao {
  if (custoMil === null || mediaRede === null) return "sem";
  const razao = custoMil / mediaRede;
  return razao < 0.85 ? "barato" : razao > 1.15 ? "caro" : "media";
}

export type Ordem = "gasto" | "alcance" | "barato";

export function linhasDasUnidades(analise: AnaliseTrafego, escopo: Escopo, ordem: Ordem): { linhas: LinhaUnidade[]; mediaRede: number | null } {
  const { atual } = totaisDaRede(analise, escopo);
  const mediaRede = custoPorMil(atual.gasto, atual.alcance);
  const linhas = analise.unidades.map((u): LinhaUnidade => {
    const m = u.atual[escopo];
    const custoMil = u.erro ? null : custoPorMil(m.gasto, m.alcance);
    return { contaId: u.contaId, unidade: u.unidade, erro: u.erro, gasto: m.gasto, alcance: m.alcance, interacoes: m.interacoes, custoMil, comparacao: comparar(custoMil, mediaRede) };
  });
  linhas.sort((a, b) => {
    if (ordem === "barato") return (a.custoMil ?? Infinity) - (b.custoMil ?? Infinity) || b.gasto - a.gasto;
    if (ordem === "alcance") return b.alcance - a.alcance || b.gasto - a.gasto;
    return b.gasto - a.gasto || b.alcance - a.alcance;
  });
  return { linhas, mediaRede };
}

// ---------------------------------------------------------------------------------------------
// Custo justo: comparar o alcance de uma unidade com o que se espera para o valor que ela investiu
// ---------------------------------------------------------------------------------------------

export interface AjusteInvestimento {
  /** alcance esperado = exp(a) × investimento^b */
  a: number;
  b: number;
  /** Quantas unidades entraram na conta (poucas = estimativa fraca). */
  pontos: number;
}

/** Quem investe mais alcança mais, mas não na mesma proporção. Ajusta, com as próprias unidades da
 * rede, uma curva alcance × investimento (reta em escala de log) e limita o expoente entre 0,4 e 1
 * para não dar resultado absurdo com poucos pontos. Menos de 4 unidades: devolve null (sem base). */
export function ajustarPorInvestimento(pontos: Array<{ gasto: number; alcance: number }>): AjusteInvestimento | null {
  const p = pontos.filter((x) => x.gasto > 0 && x.alcance > 0);
  if (p.length < 4) return null;
  const xs = p.map((x) => Math.log(x.gasto));
  const ys = p.map((x) => Math.log(x.alcance));
  const mx = xs.reduce((s, v) => s + v, 0) / p.length;
  const my = ys.reduce((s, v) => s + v, 0) / p.length;
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < p.length; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
  }
  const bBruto = sxx > 0 ? sxy / sxx : 1;
  const b = Math.min(1, Math.max(0.4, bBruto));
  return { a: my - b * mx, b, pontos: p.length };
}

export const alcanceEsperado = (gasto: number, ajuste: AjusteInvestimento): number => Math.exp(ajuste.a + ajuste.b * Math.log(Math.max(gasto, 1)));

export type Veredito = "barato" | "media" | "caro" | "sem";

/** Alcançou 15% ou mais acima do esperado para o valor investido = mais barato; 15% ou mais abaixo = mais caro. */
export function julgarPorInvestimento(gasto: number, alcance: number, ajuste: AjusteInvestimento | null): { veredito: Veredito; esperado: number | null } {
  if (!ajuste || gasto <= 0 || alcance <= 0) return { veredito: "sem", esperado: null };
  const esperado = alcanceEsperado(gasto, ajuste);
  const razao = alcance / esperado;
  return { veredito: razao >= 1.15 ? "barato" : razao <= 0.85 ? "caro" : "media", esperado };
}

/** Quanto renderia um valor diferente do investido, mantendo o custo da unidade ajustado pela escala
 * (investir mais costuma custar um pouco mais por resultado): resultado = base × (valor / gastoBase)^b. */
export function estimarResultado(resultadoBase: number, gastoBase: number, valor: number, b: number): number {
  if (resultadoBase <= 0 || gastoBase <= 0 || valor <= 0) return 0;
  return resultadoBase * Math.pow(valor / gastoBase, b);
}
