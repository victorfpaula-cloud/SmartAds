import type { BoostDaUnidade } from "@/lib/campanhasRede";
import { porDiaEmCadaPost, type TipoEntregaBoost } from "@/lib/boostRede";
import { reais } from "@/lib/campanhasExibicao";
import { diasEntreEmSaoPaulo, terminou } from "@/lib/tempoSaoPaulo";
import { reaisCurto } from "@/lib/valorEmReais";

/** Campanhas criadas pelo boost automático: "🤖 (SIGLA) Boost engajamento 03/11/2026". */
export const ehCampanhaDeBoost = (nome: string | null | undefined) => /\bboost (engajamento|alcance)\b/i.test(nome ?? "");

export interface ResumoBoostConta {
  /** Boosts no ar agora. Cada um é uma campanha: no "engajamento + alcance" um post vira dois. */
  noAr: number;
  /** Quanto eles podem gastar por dia, somados. */
  porDiaCentavos: number;
  /** O valor por dia de cada um, quando é o mesmo em todos; null = valores diferentes ou nenhum no ar. */
  cadaUmCentavos: number | null;
  /** Quantos dias cada um fica no ar, quando é o mesmo em todos. */
  diasCada: number | null;
  /** Última tentativa, se falhou e o boost está ligado; null se deu certo ou nunca tentou. */
  falha: { erroMensagem: string | null; criadoEm: string } | null;
}

export const SEM_BOOST: ResumoBoostConta = { noAr: 0, porDiaCentavos: 0, cadaUmCentavos: null, diasCada: null, falha: null };

/** Do dia que está no nome ("Boost engajamento 19/12/2026") até o fim que a Meta informa. Sai do próprio
 * boost, e não da configuração, que pode ter mudado depois. */
function diasNoAr(nome: string | null, fimEm: string | null): number | null {
  const dia = /(\d{2})\/(\d{2})\/(\d{4})/.exec(nome ?? "");
  return dia && fimEm ? diasEntreEmSaoPaulo(fimEm, `${dia[3]}-${dia[2]}-${dia[1]}T12:00:00-03:00`) : null;
}
const unico = <T,>(valores: T[]): T | null => (new Set(valores).size === 1 ? valores[0] : null);

/** O que o boost está fazendo em cada conta. Sai da lista de campanhas guardada, e não da configuração:
 * é ela que sabe do boost pausado à mão, do valor que mudou e do que já terminou. */
export function resumirBoost(
  p: {
    contas: Array<{ id: string; boost_automatico_ativo: boolean | null; boost_automatico_orcamento_centavos: number | null }>;
    linhas: Array<{ conta_id: string; nome: string | null; orcamento_diario_centavos: number | null; fim_em: string | null }>;
    /** Do mais novo para o mais antigo. */
    tentativas: Array<{ conta_id: string; sucesso: boolean; erro_mensagem: string | null; created_at: string }>;
  },
  agora = Date.now()
): Map<string, ResumoBoostConta> {
  const resumo = new Map<string, ResumoBoostConta>();
  for (const conta of p.contas) {
    const noAr = p.linhas.filter((l) => l.conta_id === conta.id && ehCampanhaDeBoost(l.nome) && !terminou(l.fim_em, agora));
    const valores = noAr.map((l) => l.orcamento_diario_centavos ?? conta.boost_automatico_orcamento_centavos ?? 0);
    const ultima = conta.boost_automatico_ativo ? p.tentativas.find((t) => t.conta_id === conta.id) : undefined;
    resumo.set(conta.id, {
      noAr: valores.length,
      porDiaCentavos: valores.reduce((t, v) => t + v, 0),
      cadaUmCentavos: unico(valores),
      diasCada: unico(noAr.map((l) => diasNoAr(l.nome, l.fim_em))),
      falha: ultima && !ultima.sucesso ? { erroMensagem: ultima.erro_mensagem, criadoEm: ultima.created_at } : null,
    });
  }
  return resumo;
}

/** Como está o boost de uma conta agora. "Sem saldo" vem antes de tudo: com a conta zerada os boosts
 * continuam "ativos" na Meta, mas não rodam. */
export type EstadoBoost = "rodando" | "semsaldo" | "falha" | "espera" | "desligado";

export function estadoDoBoost(b: Pick<BoostDaUnidade, "ativo" | "temInstagram" | "falha" | "noAr">, semSaldo: boolean): EstadoBoost {
  if (!b.ativo) return "desligado";
  if (semSaldo) return "semsaldo";
  // Sem Instagram vinculado o boost não tem de onde tirar o post: conta como falha, não como espera.
  if (b.falha || !b.temInstagram) return "falha";
  return b.noAr > 0 ? "rodando" : "espera";
}

/** Quanto o boost da conta gasta por dia de verdade: "7 × R$ 10/dia". Sem nenhum no ar, o valor combinado
 * para o próximo. */
export function gastoDoBoostPorDia(b: Pick<BoostDaUnidade, "ativo" | "noAr" | "porDiaCentavos" | "cadaUmCentavos" | "orcamentoCentavos">): string {
  if (b.noAr > 1 && b.cadaUmCentavos) return `${b.noAr} × ${reaisCurto(b.cadaUmCentavos)}/dia`;
  if (b.noAr > 0) return `${reaisCurto(b.porDiaCentavos)}/dia`;
  return b.ativo && b.orcamentoCentavos ? `${reaisCurto(b.orcamentoCentavos)}/dia` : "—";
}

/** O boost da conta numa frase: "Rodando: 2 boosts no ar", "Sem saldo: 7 boosts parados". Desligar não
 * tira do ar o que já está rodando, e a frase conta isso. */
export function fraseDoBoost(b: Pick<BoostDaUnidade, "ativo" | "temInstagram" | "falha" | "noAr">, semSaldo: boolean): string {
  const n = `${b.noAr} boost${b.noAr !== 1 ? "s" : ""}`;
  const parados = b.noAr !== 1 ? "parados" : "parado";
  switch (estadoDoBoost(b, semSaldo)) {
    case "rodando":
      return `Rodando: ${n} no ar`;
    case "semsaldo":
      return b.noAr > 0 ? `Sem saldo: ${n} ${parados}` : "Sem saldo: boost parado";
    case "falha":
      return b.temInstagram ? "Falhou na última tentativa" : "Sem Instagram vinculado";
    case "espera":
      return "Ligado, esperando o próximo post";
    case "desligado":
      if (b.noAr === 0) return "Desligado";
      return semSaldo ? `Desligado. ${n} ${parados}, sem saldo` : `Desligado. ${n} ainda no ar até terminar`;
  }
}

/** Quanto o boost pode gastar por dia e de onde sai essa conta: "até R$ 70,00 por dia", "7 posts × R$ 10,00
 * por dia, 7 dias cada". Sem nenhum no ar, o que o próximo post vai gastar. */
export function gastoEConta(
  r: Pick<ResumoBoostConta, "noAr" | "porDiaCentavos" | "cadaUmCentavos" | "diasCada">,
  config: { orcamentoCentavos: number | null; duracaoDias: number; tipoEntrega: TipoEntregaBoost }
): { gasto: string; conta: string } {
  if (r.noAr === 0) {
    if (!config.orcamentoCentavos) return { gasto: "Sem valor definido", conta: "Toque em Editar para escolher" };
    const duas = config.tipoEntrega === "ambos" ? ` (${reais(config.orcamentoCentavos)} em cada uma das 2 campanhas)` : "";
    return {
      gasto: `${reais(porDiaEmCadaPost(config.orcamentoCentavos, config.tipoEntrega))} por dia`,
      conta: `em cada post novo${duas}, por ${config.duracaoDias} dias`,
    };
  }
  // No "engajamento + alcance" um post vira duas campanhas: aí a conta é em boosts.
  const nome = config.tipoEntrega === "ambos" || r.cadaUmCentavos === null ? "boost" : "post";
  const quantos = `${r.noAr} ${nome}${r.noAr !== 1 ? "s" : ""}`;
  const dias = r.diasCada ? `, ${r.diasCada} dias${r.noAr !== 1 ? " cada" : ""}` : "";
  return {
    gasto: `até ${reais(r.porDiaCentavos)} por dia`,
    conta: r.cadaUmCentavos === null ? `${quantos} com valores diferentes` : `${quantos} × ${reais(r.cadaUmCentavos)} por dia${dias}`,
  };
}
