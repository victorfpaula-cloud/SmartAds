import { cache } from "react";
import { cookies } from "next/headers";
import { criarClienteServidor } from "@/lib/supabase/server";
import { acessoDoUsuario, type Acesso } from "@/lib/acessoBase";
import { COOKIE_VALIDACAO, validacaoVale } from "@/lib/validacaoSessao";

export { acessoDoUsuario, type Acesso };

/** `cache`: layout, cabeçalho e página pedem o acesso na mesma requisição.
 * O usuário que vem do cookie da sessão NÃO é confiável sozinho (o app_metadata dele pode ter sido
 * editado). Só é usado direto quando o administrador tem o cookie assinado de validação recente
 * (ver validacaoSessao.ts, que ninguém consegue forjar); em qualquer outro caso, inclusive todo
 * usuário restrito, o acesso vem do servidor de Auth. */
export const lerAcesso = cache(async (): Promise<Acesso> => {
  const supabase = await criarClienteServidor();
  const { data: sessao } = await supabase.auth.getSession();
  const local = sessao.session?.user ?? null;
  if (!local) return acessoDoUsuario(null);
  if (!acessoDoUsuario(local).restrito && (await validacaoVale((await cookies()).get(COOKIE_VALIDACAO)?.value, local.id))) {
    return acessoDoUsuario(local);
  }
  const { data } = await supabase.auth.getUser();
  return acessoDoUsuario(data.user);
});
