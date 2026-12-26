import { NextResponse, type NextRequest } from "next/server";
import { criarClienteServidor } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const supabase = await criarClienteServidor();
  await supabase.auth.signOut();

  const destino = request.nextUrl.clone();
  destino.pathname = "/login";
  destino.search = "";
  const resposta = NextResponse.redirect(destino);
  resposta.cookies.delete("smartads_val");
  return resposta;
}
