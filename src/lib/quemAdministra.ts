/** Quem cuida das unidades com a chave "administrada" ligada: é o nome que aparece na chave, no filtro e na
 * comparação. */
export const QUEM_ADMINISTRA = "Victor";

/** O filtro das telas da franquia: todas as unidades, só as administradas ou só as outras. Fica guardado no
 * aparelho (cookie) e vale para todas as telas. */
export type Quem = "todos" | "meus" | "outros";
export const COOKIE_QUEM = "smartads_quem";
export const quemDoCookie = (valor: string | undefined): Quem => (valor === "meus" || valor === "outros" ? valor : "todos");

export interface UnidadeMarcada {
  contaId: string;
  nome: string;
  administrada: boolean;
}

interface ClienteComContas {
  nome: string;
  smartads_contas_meta: Array<{ id: string; ativo?: boolean; administrada?: boolean; nome_exibicao?: string | null; meta_ad_account_nome?: string | null }> | null;
}

/** As contas ativas de uma unidade. Com duas contas de anúncio, o nome da conta diz qual é qual. */
export function marcadasDaUnidade({ nome, smartads_contas_meta }: ClienteComContas): UnidadeMarcada[] {
  const contas = (smartads_contas_meta ?? []).filter((c) => c.ativo !== false);
  return contas.map((c) => ({
    contaId: c.id,
    nome: contas.length > 1 ? `${nome} · ${c.nome_exibicao || c.meta_ad_account_nome || "conta"}` : nome,
    administrada: Boolean(c.administrada),
  }));
}
