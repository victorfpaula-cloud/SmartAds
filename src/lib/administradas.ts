import { cache } from "react";
import { cookies } from "next/headers";
import { lerAcesso } from "@/lib/acesso";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { COOKIE_QUEM, marcadasDaUnidade, quemDoCookie, type Quem, type UnidadeMarcada } from "@/lib/quemAdministra";

/** As unidades de uma franquia, cada uma com a chave "administrada" ligada ou não. Conta única não tem essa
 * chave: volta vazio. */
export async function lerMarcadas(empresaId: string): Promise<UnidadeMarcada[]> {
  const { data, error } = await criarClienteAdmin()
    .from("smartads_clientes")
    .select("nome, smartads_empresas(tipo), smartads_contas_meta(id, ativo, administrada, nome_exibicao, meta_ad_account_nome)")
    .eq("empresa_id", empresaId)
    .eq("ativo", true)
    .order("nome");
  if (error) throw new Error(`Não consegui ler as unidades: ${error.message}`);
  return ((data ?? []) as any[]).flatMap((cl) => {
    const empresa = Array.isArray(cl.smartads_empresas) ? cl.smartads_empresas[0] : cl.smartads_empresas;
    return empresa?.tipo === "franquia" ? marcadasDaUnidade(cl) : [];
  });
}

export interface FiltroDeQuem {
  quem: Quem;
  /** Vazia = a tela não tem o filtro (conta única ou acesso limitado). */
  unidades: UnidadeMarcada[];
  /** A unidade entra na tela com o filtro escolhido? */
  mostra: (contaId: string) => boolean;
  administrada: (contaId: string) => boolean;
}

const SEM_FILTRO: FiltroDeQuem = { quem: "todos", unidades: [], mostra: () => true, administrada: () => false };

/** O filtro "Administradas por" da franquia aberta. É controle do administrador: quem tem acesso limitado vê a
 * franquia inteira, sem saber da marca. Se a leitura falhar, a tela abre sem o filtro, com todas as unidades. */
export const lerFiltroDeQuem = cache(async (empresaId: string | undefined): Promise<FiltroDeQuem> => {
  if (!empresaId) return SEM_FILTRO;
  const [acesso, guardado, unidades] = await Promise.all([lerAcesso(), cookies(), lerMarcadas(empresaId).catch(() => [])]);
  if (acesso.restrito || unidades.length === 0) return SEM_FILTRO;
  const minhas = new Set(unidades.filter((u) => u.administrada).map((u) => u.contaId));
  // Sem nenhuma unidade de um dos lados não há o que separar (e a tela ficaria vazia, sem o botão de voltar).
  const quem = minhas.size > 0 && minhas.size < unidades.length ? quemDoCookie(guardado.get(COOKIE_QUEM)?.value) : "todos";
  const administrada = (contaId: string) => minhas.has(contaId);
  return { quem, unidades, administrada, mostra: (contaId) => quem === "todos" || administrada(contaId) === (quem === "meus") };
});
