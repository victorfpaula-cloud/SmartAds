import type { CampanhaDaLista } from "@/lib/listaDeCampanhas";
import { diasEntreEmSaoPaulo, horaEmSaoPaulo } from "@/lib/tempoSaoPaulo";

/** Como cada campanha aparece na lista. Só contas e textos: roda igual no servidor e no navegador (por
 * isso as datas são sempre no fuso de São Paulo, não no do aparelho). */

export const NOME_OBJETIVO: Record<string, string> = {
  OUTCOME_ENGAGEMENT: "Engajamento",
  OUTCOME_AWARENESS: "Alcance",
  OUTCOME_LEADS: "Cadastros",
  OUTCOME_TRAFFIC: "Tráfego",
  OUTCOME_SALES: "Vendas",
  OUTCOME_APP_PROMOTION: "App",
};

const NOME_MODELO: Record<string, string> = {
  engajamento: "Engajamento",
  alcance: "Alcance",
  formulario: "Formulário",
  visita_perfil: "Visita ao perfil",
  cliques_link: "Cliques no link",
  mensagens_whatsapp: "Mensagens no WhatsApp",
};

export function tipoDaCampanha(c: Pick<CampanhaDaLista, "local" | "objective">): string {
  return (c.local ? NOME_MODELO[c.local.tipo_modelo] : NOME_OBJETIVO[c.objective]) ?? "-";
}

/** Rótulo + cor de cada effective_status que a Meta devolve — bem mais que só ativa/pausada: uma
 * campanha pode estar esperando aprovação, ter sido reprovada, ou estar com problema de pagamento
 * (a Meta não distingue "sem saldo" das outras causas num status próprio, então cai aqui também). */
const STATUS_INFO: Record<string, { rotulo: string; cor: string; grupo: GrupoDaLista }> = {
  ACTIVE: { rotulo: "Ativa", cor: "bg-ok/15 text-ok", grupo: "noAr" },
  PAUSED: { rotulo: "Pausada", cor: "bg-white/[0.06] text-neutral-400", grupo: "pausada" },
  CAMPAIGN_PAUSED: { rotulo: "Pausada", cor: "bg-white/[0.06] text-neutral-400", grupo: "pausada" },
  ADSET_PAUSED: { rotulo: "Pausada", cor: "bg-white/[0.06] text-neutral-400", grupo: "pausada" },
  ARCHIVED: { rotulo: "Arquivada", cor: "bg-white/[0.06] text-neutral-500", grupo: "encerrada" },
  DELETED: { rotulo: "Excluída", cor: "bg-white/[0.06] text-neutral-500", grupo: "encerrada" },
  PENDING_REVIEW: { rotulo: "Em análise", cor: "bg-amber-500/15 text-warn", grupo: "noAr" },
  IN_PROCESS: { rotulo: "Processando", cor: "bg-amber-500/15 text-warn", grupo: "noAr" },
  PREAPPROVED: { rotulo: "Pré-aprovada", cor: "bg-amber-500/15 text-warn", grupo: "noAr" },
  DISAPPROVED: { rotulo: "Reprovada", cor: "bg-danger/15 text-danger", grupo: "noAr" },
  PENDING_BILLING_INFO: { rotulo: "Falta pagamento", cor: "bg-danger/15 text-danger", grupo: "noAr" },
  WITH_ISSUES: { rotulo: "Com problema (pagamento)", cor: "bg-danger/15 text-danger", grupo: "noAr" },
};

/** "noAr" também leva o que está esperando ou com problema: é o que pede atenção, não pode ficar recolhido. */
export type GrupoDaLista = "noAr" | "pausada" | "encerrada";

export interface StatusDaLista {
  rotulo: string;
  cor: string;
  grupo: GrupoDaLista;
  /** Ativa e pausada têm a chave; os outros estados só mudam no Gerenciador de Anúncios. */
  clicavel: boolean;
}

/** A Meta manda "2026-12-29T23:59:59-0300", sem os dois-pontos do fuso, e nem todo navegador lê assim. */
export function instante(iso: string): number {
  return Date.parse(iso.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
}

/** Prazo vencido manda mesmo quando a Meta ainda devolve "ACTIVE" ou "PAUSED": foi o caso relatado de
 * campanha com fim em 15/09 aparecendo como ativa em 23/09. */
export function statusDaCampanha(c: Pick<CampanhaDaLista, "effective_status" | "stop_time">, agora = Date.now()): StatusDaLista {
  if (c.stop_time && instante(c.stop_time) < agora) {
    return { rotulo: "Encerrada (prazo)", cor: "bg-white/[0.06] text-neutral-500", grupo: "encerrada", clicavel: false };
  }
  const info = STATUS_INFO[c.effective_status] ?? {
    rotulo: c.effective_status,
    cor: "bg-white/[0.06] text-neutral-400",
    grupo: "noAr" as const,
  };
  return { ...info, clicavel: c.effective_status === "ACTIVE" || c.effective_status === "PAUSED" };
}

const formatoData = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "2-digit" });
const dataCurta = (iso: string) => formatoData.format(new Date(instante(iso)));

export function periodoDaCampanha(c: Pick<CampanhaDaLista, "start_time" | "stop_time">): string {
  const fim = c.stop_time ? dataCurta(c.stop_time) : null;
  // A última lista guardada só sabe o fim; o começo chega com a leitura ao vivo.
  if (!c.start_time) return fim ? `até ${fim}` : "";
  const inicio = dataCurta(c.start_time);
  return fim ? `${inicio} – ${fim}` : `Desde ${inicio}, sem data de término`;
}

const formatoReal = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export const reais = (centavos: number) => formatoReal.format(centavos / 100);
/** O gasto que a Meta devolve já vem em REAIS ("14.00" = R$ 14,00), diferente do orçamento (centavos). */
export const emReais = (valor: number) => formatoReal.format(Number.isFinite(valor) ? valor : 0);

/** "hoje às 06:02", "ontem às 18:00", "23/12 às 18:00". */
export function quandoFoi(iso: string, agora: Date = new Date()): string {
  const dias = diasEntreEmSaoPaulo(agora.toISOString(), iso);
  const dia = dias === 0 ? "hoje" : dias === 1 ? "ontem" : dataCurta(new Date(iso).toISOString()).slice(0, 5);
  return `${dia} às ${horaEmSaoPaulo(iso)}`;
}

/** Junta a leitura ao vivo com o que já estava na tela. A Meta devolve 50 por vez: campanha no ar que
 * ficou para a próxima página continua à vista (como estava) em vez de sumir. */
export function juntarLeitura(aoVivo: CampanhaDaLista[], naTela: CampanhaDaLista[], temMais: boolean): CampanhaDaLista[] {
  if (!temMais) return aoVivo;
  const vieram = new Set(aoVivo.map((c) => c.id));
  return [...aoVivo, ...naTela.filter((c) => !vieram.has(c.id) && (c.guardada || statusDaCampanha(c).grupo === "noAr"))];
}
