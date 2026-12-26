import { lerAmbiente } from "@/lib/ambiente";
import { lerAcesso } from "@/lib/acesso";
import { NextResponse, type NextRequest } from "next/server";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { comContaMeta } from "@/lib/meta/conexao";
import { atualizarCacheFinanceiroDaConta } from "@/lib/financeiro/atualizarCacheFinanceiro";
import { conferirSaldos } from "@/lib/financeiro/conferirSaldo";
import { calcularCiclosDasContas } from "@/lib/cicloSaldo";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Botão "Atualizar agora" do Financeiro: recalcula na hora o cache de UMA conta (em vez de esperar
 * o cron diário) ou de todas as ativas quando não vem contaId. Com { soSaldo: true }, só confere o saldo
 * (da conta, da empresa ou de todas) que já não é de agora (ver SaldoEmDia). */
export async function POST(request: NextRequest) {
  const corpo = await request.json().catch(() => ({}));
  const contaId: string | undefined = typeof corpo?.contaId === "string" ? corpo.contaId : undefined;

  if (corpo?.soSaldo === true) {
    try {
      const acesso = await lerAcesso();
      // Os ids do pedido já passaram pelo middleware; sem nenhum, vale tudo que a pessoa pode ver.
      const empresas = typeof corpo.empresaId === "string" ? [corpo.empresaId] : acesso.restrito ? acesso.empresas : undefined;
      // Uma conta só é uma pergunta à Meta, e quem toca em "Conferir agora" acabou de pagar: vai sempre.
      return NextResponse.json({ ok: true, ...(await conferirSaldos({ contaId, empresas, validadeMin: contaId ? 0 : 30 })) });
    } catch (e) {
      return NextResponse.json({ erro: e instanceof Error ? e.message : "Não consegui conferir o saldo." }, { status: 500 });
    }
  }

  const supabase = criarClienteAdmin();
  // Sem conta específica: só as contas do ambiente aberto (na visão geral, todas).
  const ambiente = contaId ? null : await lerAmbiente();
  const consulta = ambiente
    ? supabase.from("smartads_contas_meta").select("id, meta_ad_account_id, smartads_clientes!inner(empresa_id)").eq("ativo", true).eq("smartads_clientes.empresa_id", ambiente.id)
    : supabase.from("smartads_contas_meta").select("id, meta_ad_account_id").eq("ativo", true);
  if (!contaId && !ambiente && (await lerAcesso()).restrito) {
    return NextResponse.json({ erro: "Sem permissão." }, { status: 403 });
  }
  const { data: contas } = await (contaId ? consulta.eq("id", contaId) : consulta);
  if (!contas || contas.length === 0) {
    return NextResponse.json({ erro: "Conta não encontrada." }, { status: 404 });
  }

  // Em lotes pequenos, cada conta no contexto da sua própria conexão com a Meta.
  for (let i = 0; i < contas.length; i += 4) {
    await Promise.all(
      contas
        .slice(i, i + 4)
        .map((c) => comContaMeta(c.id, () => atualizarCacheFinanceiroDaConta(c.id, c.meta_ad_account_id)))
    );
  }
  // O ritmo do saldo sai destes números: sem isto ele seguia com o saldo de antes até a manhã seguinte.
  await calcularCiclosDasContas(contas.map((c) => c.id)).catch((e) => console.error("[financeiro] ritmo não recalculado", e));
  return NextResponse.json({ ok: true, atualizadas: contas.length });
}
