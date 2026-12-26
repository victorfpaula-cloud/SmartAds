import { NextResponse } from "next/server";
import { criarClienteServidor } from "@/lib/supabase/server";
import { acessoDoUsuario } from "@/lib/acessoBase";

/** Rotas de gerenciar chaves de agentes: exigem, DENTRO da própria rota, uma sessão válida de
 * administrador (validada no servidor de Auth). Não dependem só do middleware: se ele abrisse por
 * falta de configuração, estas rotas continuariam fechadas. */
export async function exigirAdministrador(): Promise<NextResponse | null> {
  const { data } = await (await criarClienteServidor()).auth.getUser();
  if (!data.user) return NextResponse.json({ erro: "Entre no app para gerenciar chaves." }, { status: 401 });
  if (acessoDoUsuario(data.user).restrito) return NextResponse.json({ erro: "Só o administrador gerencia chaves." }, { status: 403 });
  return null;
}
