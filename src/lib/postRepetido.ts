/** Aviso de post repetido: antes de criar uma campanha com um post que já existe, mostra se ele já está em outra. */

export interface UsoDoPost {
  /** Os ids com que a Meta identifica o post nesse anúncio. */
  midias: string[];
  /** Código do post no endereço do Instagram: vale quando o id do anúncio é outro. */
  codigo: string | null;
  campanha: string;
  noAr: boolean;
  fim: string | null;
}

export function codigoDoPost(link: string | null | undefined): string | null {
  return link?.match(/instagram\.com\/(?:[\w.]+\/)?(?:p|reel|reels|tv)\/([\w-]+)/)?.[1] ?? null;
}

/** As campanhas que usam este post, com as que estão no ar primeiro. */
export function usosDoPost(usos: UsoDoPost[], post: { id: string; permalink?: string }): UsoDoPost[] {
  const codigo = codigoDoPost(post.permalink);
  const dele = usos.filter((u) => u.midias.includes(post.id) || (codigo !== null && u.codigo === codigo));
  // Uma campanha com vários anúncios do mesmo post conta uma vez.
  const porCampanha = new Map<string, UsoDoPost>();
  for (const u of dele) if (!porCampanha.get(u.campanha)?.noAr) porCampanha.set(u.campanha, u);
  return [...porCampanha.values()].sort((a, b) => Number(b.noAr) - Number(a.noAr) || (b.fim ?? "").localeCompare(a.fim ?? ""));
}

const dia = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });

export function avisoDePostRepetido(usos: UsoDoPost[]): string | null {
  const noAr = usos.filter((u) => u.noAr);
  const disputa = "Dá para criar outra, mas elas vão disputar o mesmo público.";
  if (noAr.length > 1) return `Este post já está no ar em ${noAr.length} campanhas. ${disputa}`;
  if (noAr.length === 1) return `Este post já está no ar na campanha “${noAr[0].campanha}”${noAr[0].fim ? `, até ${dia(noAr[0].fim)}` : ""}. ${disputa}`;
  if (usos.length === 0) return null;
  const [ultima] = usos;
  return `Este post já foi usado na campanha “${ultima.campanha}”${ultima.fim ? `, que foi até ${dia(ultima.fim)}` : ""}.`;
}
