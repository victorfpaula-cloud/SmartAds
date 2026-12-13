import { NextResponse, type NextRequest } from "next/server";
import { criarClienteServidor } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Login feito no servidor: a tela de login não precisa carregar a biblioteca do Supabase (era
 * cerca de 70 kB só dela). Fica fora do middleware (ver o matcher) porque ainda não há sessão. */
export async function POST(request: NextRequest) {
  const corpo = await request.json().catch(() => null);
  const email = typeof corpo?.email === "string" ? corpo.email.trim() : "";
  const senha = typeof corpo?.senha === "string" ? corpo.senha : "";
  if (!email || !senha) return NextResponse.json({ erro: "Informe e-mail e senha." }, { status: 400 });

  const { error } = await criarClienteServidor().auth.signInWithPassword({ email, password: senha });
  if (error) return NextResponse.json({ erro: "E-mail ou senha incorretos." }, { status: 401 });
  return NextResponse.json({ ok: true });
}
