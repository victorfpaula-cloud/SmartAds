import { cache } from "react";
import { criarClienteServidor } from "@/lib/supabase/server";
import { acessoDoUsuario, type Acesso } from "@/lib/acessoBase";

export { acessoDoUsuario, type Acesso };

/** `cache`: layout, cabeçalho e página pedem o acesso na mesma requisição.
 * Lê o usuário da sessão do cookie (sem ir ao servidor de Auth): o middleware já validou essa
 * sessão nesta requisição (restrito) ou na última hora (administrador), então aqui só decodifica. */
export const lerAcesso = cache(async (): Promise<Acesso> => {
  const { data } = await criarClienteServidor().auth.getSession();
  return acessoDoUsuario(data.session?.user ?? null);
});
