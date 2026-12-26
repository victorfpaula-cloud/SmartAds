import { NextRequest, NextResponse } from "next/server";
import { comContaMeta } from "@/lib/meta/conexao";
import { postsEmCampanha } from "@/lib/meta/api";
import { criarClienteAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** GET ?contaId=: os posts do Instagram que já estão em campanha nesta conta (só leitura). */
export async function GET(request: NextRequest) {
  const contaId = request.nextUrl.searchParams.get("contaId");
  if (!contaId) return NextResponse.json({ erro: "Informe a conta." }, { status: 400 });
  const { data: conta } = await criarClienteAdmin().from("smartads_contas_meta").select("meta_ad_account_id").eq("id", contaId).maybeSingle();
  if (!conta) return NextResponse.json({ erro: "Conta não encontrada." }, { status: 404 });
  try {
    return NextResponse.json({ usos: await comContaMeta(contaId, () => postsEmCampanha(conta.meta_ad_account_id as string)) });
  } catch (erro) {
    return NextResponse.json({ erro: erro instanceof Error ? erro.message : "Não consegui ler os anúncios." }, { status: 502 });
  }
}
