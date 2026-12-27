import { custoPorInteracao, custoPorMil, variacao } from "@/lib/analiseResumo";
import type { AnaliseTrafego, Escopo } from "@/lib/analiseTrafego";
import type { SeguidoresUnidade } from "@/lib/rankingRede";

/** As unidades administradas contra as outras da franquia (puro, testável sem banco). Um lado tem 3 unidades e o
 * outro 12, então nada aqui é soma: é média por unidade, ou quanto custou cada resultado (o gasto do grupo
 * dividido pelo resultado do grupo). Sai da mesma análise guardada que o resto da tela. */

export interface LinhaComparada {
  rotulo: string;
  formato: "reais" | "inteiro" | "porcento";
  meus: number | null;
  outros: number | null;
  /** Diferença em % das administradas para as outras; null quando falta um lado ou o número já é porcentagem. */
  diferenca: number | null;
  /** As administradas estão melhor? null = dá no mesmo, ou mais não é melhor nem pior (quanto investiu). */
  melhor: boolean | null;
}

/** `semLeitura`: a Meta não deixou ler; a unidade conta no total, mas não entra nos números. */
interface Lado {
  unidades: number;
  investindo: number;
  semLeitura: number;
}

export interface Comparacao {
  meus: Lado;
  outros: Lado;
  linhas: LinhaComparada[];
}

export function compararGrupos(
  analise: AnaliseTrafego,
  escopo: Escopo,
  administrada: (contaId: string) => boolean,
  seguidores: Map<string, SeguidoresUnidade> = new Map()
): Comparacao | null {
  const somar = (lado: boolean) => {
    const g = { unidades: 0, investindo: 0, semLeitura: 0, gasto: 0, alcance: 0, interacoes: 0, cliques: 0, conversas: 0, comHistorico: 0, ganho: 0, antes: 0 };
    for (const u of analise.unidades) {
      if (administrada(u.contaId) !== lado) continue;
      g.unidades++;
      if (u.erro) {
        g.semLeitura++;
        continue;
      }
      const m = u.atual[escopo];
      if (m.gasto > 0) {
        g.investindo++;
        g.gasto += m.gasto;
        g.alcance += m.alcance;
        g.interacoes += m.interacoes;
        g.cliques += m.cliques ?? 0;
        g.conversas += m.conversas ?? 0;
      }
      // Histórico mais curto que o período daria um ganho menor do que foi: a unidade fica fora desta conta.
      const s = seguidores.get(u.contaId);
      if (s?.completo && s.ganho !== null && s.total !== null) {
        g.comHistorico++;
        g.ganho += s.ganho;
        g.antes += s.total - s.ganho;
      }
    }
    return g;
  };
  const meus = somar(true);
  const outros = somar(false);
  if (meus.unidades === 0 || outros.unidades === 0) return null;

  // Análise guardada antes de as mensagens entrarem nela: a linha espera a próxima leitura, em vez de mostrar zero.
  const temMensagens = analise.unidades.every((u) => u.erro || u.atual[escopo].conversas !== undefined);

  const cada = (soma: number, quantas: number) => (quantas > 0 ? soma / quantas : null);
  type Grupo = typeof meus;
  const linha = (rotulo: string, formato: LinhaComparada["formato"], bom: "menor" | "maior" | null, valor: (g: Grupo) => number | null): LinhaComparada => {
    const a = valor(meus);
    const b = valor(outros);
    const temOsDois = a !== null && b !== null;
    const diferenca = temOsDois && formato !== "porcento" ? variacao(a, b) : null;
    const igual = !temOsDois || a === b || diferenca === 0;
    return { rotulo, formato, meus: a, outros: b, diferenca, melhor: bom === null || igual ? null : (bom === "menor") === (a! < b!) };
  };

  const linhas = [
    linha("Investido por unidade", "reais", null, (g) => cada(g.gasto, g.investindo)),
    linha("Pessoas alcançadas por unidade", "inteiro", "maior", (g) => cada(g.alcance, g.investindo)),
    linha("Custo para alcançar mil pessoas", "reais", "menor", (g) => custoPorMil(g.gasto, g.alcance)),
    linha("Custo por curtida, comentário ou compartilhamento", "reais", "menor", (g) => custoPorInteracao(g.gasto, g.interacoes)),
    linha("Custo por clique no link", "reais", "menor", (g) => custoPorInteracao(g.gasto, g.cliques)),
    linha("Mensagens por unidade", "inteiro", "maior", (g) => (temMensagens ? cada(g.conversas, g.investindo) : null)),
    linha("Seguidores ganhos por unidade", "inteiro", "maior", (g) => cada(g.ganho, g.comHistorico)),
    linha("Crescimento dos seguidores", "porcento", "maior", (g) => (g.antes > 0 ? (g.ganho / g.antes) * 100 : null)),
  ].filter((l) => l.meus !== null || l.outros !== null);

  const quantas = ({ unidades, investindo, semLeitura }: Grupo): Lado => ({ unidades, investindo, semLeitura });
  return { meus: quantas(meus), outros: quantas(outros), linhas };
}
