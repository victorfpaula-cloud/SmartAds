import type { Alerta, AssuntoAlerta, SeveridadeAlerta } from "@/lib/alertas";
import { linkPedirRecarga, nomeCurto } from "@/lib/pedirRecarga";

/** O que aparece para a pessoa: um aviso por assunto. O mesmo alerta em nove unidades é uma linha só, com
 * o nome delas; dinheiro é a exceção, uma linha por unidade, porque a recarga se pede a cada uma. */
export interface Aviso {
  id: string;
  severidade: SeveridadeAlerta;
  /** "DB - Rio Preto" ou "9 unidades sem investir no mês". */
  titulo: string;
  /** "Sem saldo, anúncios parados" ou "Araraquara, Atibaia, Barretos e mais 6". */
  texto: string;
  /** Os alertas que viraram este aviso, um por unidade. */
  alertas: Alerta[];
  href: string;
  /** Link do WhatsApp com o pedido pronto; só quando o que resolve é dinheiro. */
  pedirRecarga: string | null;
}

const ORDEM: Record<SeveridadeAlerta, number> = { critico: 0, atencao: 1, info: 2 };
const DINHEIRO: AssuntoAlerta[] = ["sem_saldo", "saldo_baixo"];
export const ehDeDinheiro = (a: Pick<Alerta, "assunto">): boolean => DINHEIRO.includes(a.assunto);

/** Título quando o mesmo assunto vale para várias unidades, e a tela que mostra todas elas. */
const VARIAS: Partial<Record<AssuntoAlerta, { titulo: (n: number) => string; href: string }>> = {
  sem_investir: { titulo: (n) => `${n} unidades sem investir no mês`, href: "/financeiro/investimentos" },
  sem_postar: { titulo: (n) => `${n} unidades sem postar`, href: "/estrategias/postagens" },
  saldo_nao_lido: { titulo: (n) => `${n} unidades com o saldo não lido`, href: "/financeiro" },
  ritmo_falta: { titulo: (n) => `${n} unidades em que o saldo não chega à próxima recarga`, href: "/financeiro/ritmo" },
  ritmo_sobra: { titulo: (n) => `${n} unidades em que vai sobrar saldo`, href: "/financeiro/ritmo" },
  teto_atingido: { titulo: (n) => `${n} unidades no teto de gasto do mês`, href: "/financeiro/investimentos" },
  teto_projecao: { titulo: (n) => `${n} unidades devem passar do teto do mês`, href: "/financeiro/investimentos" },
  sem_leitura: { titulo: (n) => `${n} unidades sem leitura financeira`, href: "/financeiro" },
  dados_velhos: { titulo: (n) => `${n} unidades com dados financeiros desatualizados`, href: "/financeiro" },
  boost_falhou: { titulo: (n) => `${n} unidades com falha no boost`, href: "/boost" },
  campanhas_terminando: { titulo: (n) => `${n} unidades com campanha terminando`, href: "/campanhas" },
  campanhas_sem_gasto: { titulo: (n) => `${n} unidades com campanha ativa sem gastar há 7 dias`, href: "/campanhas" },
  alcance_caiu: { titulo: (n) => `${n} unidades com queda no alcance da semana`, href: "/estrategias/saude-rede?dias=7" },
};

/** Junta os alertas em avisos. Quem chama já separou o que quer mostrar (ex.: sem os de "ficar de olho"). */
export function juntarAvisos(alertas: Alerta[]): Aviso[] {
  const grupos = new Map<string, Alerta[]>();
  for (const a of alertas) {
    const chave = ehDeDinheiro(a) ? `dinheiro:${a.unidade}` : VARIAS[a.assunto] ? a.assunto : a.id;
    grupos.set(chave, [...(grupos.get(chave) ?? []), a]);
  }
  const avisos = Array.from(grupos, ([id, lista]): Aviso => {
    // Unidade com duas contas de anúncio aparece uma vez, com o caso mais grave.
    lista.sort((x, y) => ORDEM[x.severidade] - ORDEM[y.severidade]);
    const a = lista[0];
    const base = { id, severidade: a.severidade, alertas: lista };
    if (ehDeDinheiro(a)) {
      return { ...base, titulo: a.unidade, texto: a.titulo, href: a.href, pedirRecarga: linkPedirRecarga(a.unidade, a.assunto === "sem_saldo") };
    }
    const varias = VARIAS[a.assunto];
    if (lista.length === 1 || !varias) return { ...base, titulo: a.unidade, texto: a.titulo, href: a.href, pedirRecarga: null };
    const nomes = lista.map((x) => nomeCurto(x.unidade) + (x.resumo ? ` (${x.resumo})` : ""));
    const texto = nomes.length > 4 ? `${nomes.slice(0, 3).join(", ")} e mais ${nomes.length - 3}` : juntarNomes(nomes);
    return { ...base, titulo: varias.titulo(lista.length), texto, href: varias.href, pedirRecarga: null };
  });
  // O que é de dinheiro vem primeiro dentro da mesma urgência; o resto fica na ordem em que chegou.
  return avisos.sort((x, y) => ORDEM[x.severidade] - ORDEM[y.severidade] || Number(!x.pedirRecarga) - Number(!y.pedirRecarga));
}

export const juntarNomes = (nomes: string[]): string =>
  nomes.length < 2 ? (nomes[0] ?? "") : `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`;
