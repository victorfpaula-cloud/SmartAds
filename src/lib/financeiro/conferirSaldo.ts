import { criarClienteAdmin } from "@/lib/supabase/admin";
import { obterFonteDePagamento } from "@/lib/meta/api";
import { comContaMeta } from "@/lib/meta/conexao";
import { mapearEmLotes } from "@/lib/lotes";
import { maisAntigo } from "@/lib/tempoSaoPaulo";
import { calcularCiclosDasContas } from "@/lib/cicloSaldo";
import { atualizarCacheFinanceiroDaConta } from "@/lib/financeiro/atualizarCacheFinanceiro";

export interface SaldosConferidos {
  conferidas: number;
  /** Contas em que o número da tela mudou. */
  mudaram: number;
  falharam: number;
  /** De quando é o saldo mais antigo depois da conferência; null = nenhuma conta com saldo para ler. */
  lidoEm: string | null;
}

/** Subiu pelo menos isto: entrou recarga (centavos a mais são acerto da Meta). */
const RECARGA_MINIMA_CENTAVOS = 100;

/** Pergunta à Meta só o saldo das contas pré-pagas: uma leitura leve por conta de anúncio, feita quando a
 * pessoa abre a tela. A leitura completa é de manhã, e sem isto quem recarregou ao meio-dia seguia "sem
 * saldo" até o dia seguinte. Entrou dinheiro: aí sim relê a conta inteira, para a recarga e o ritmo do
 * saldo saírem certos também. Sem `contaId` nem `empresas`, confere todas. */
export async function conferirSaldos(p: { contaId?: string; empresas?: string[]; validadeMin: number }): Promise<SaldosConferidos> {
  const db = criarClienteAdmin();
  let consulta = db
    .from("smartads_contas_meta")
    .select("id, meta_ad_account_id, smartads_clientes!inner(empresa_id, ativo)")
    .eq("ativo", true)
    .eq("smartads_clientes.ativo", true);
  if (p.contaId) consulta = consulta.eq("id", p.contaId);
  else if (p.empresas) consulta = consulta.in("smartads_clientes.empresa_id", p.empresas);
  const { data: contas, error } = await consulta;
  if (error) throw new Error(error.message);
  const { data: linhas, error: erroGuardados } = await db
    .from("smartads_financeiro_cache")
    .select("conta_id, saldo_disponivel_centavos, saldo_calculado_em, conta_pre_paga")
    .in("conta_id", (contas ?? []).map((c) => c.id));
  if (erroGuardados) throw new Error(erroGuardados.message);

  // Conta no cartão não tem saldo que acaba, e a que nunca foi lida é da leitura completa.
  const guardado = new Map(
    (linhas ?? [])
      .filter((l) => l.conta_pre_paga !== false)
      .map((l) => [l.conta_id as string, { saldo: l.saldo_disponivel_centavos as number | null, em: l.saldo_calculado_em as string | null }])
  );
  const limite = Date.now() - p.validadeMin * 60_000;
  // Duas unidades podem usar a mesma conta de anúncio: uma pergunta só, o saldo vale para as duas.
  const vencidas = new Map<string, string[]>();
  for (const c of contas ?? []) {
    const g = guardado.get(c.id);
    if (g && (!g.em || Date.parse(g.em) < limite)) vencidas.set(c.meta_ad_account_id, [...(vencidas.get(c.meta_ad_account_id) ?? []), c.id]);
  }

  const total = { conferidas: 0, mudaram: 0, falharam: 0 };
  await mapearEmLotes(
    [...vencidas],
    async ([adAccountId, ids]) => {
      try {
        const { saldoDisponivelCentavos: saldo, texto } = await comContaMeta(ids[0], () => obterFonteDePagamento(adAccountId));
        if (saldo === null) {
          for (const id of ids) guardado.delete(id); // a Meta não mostra: fica o que já se sabia, com a hora dele
          return;
        }
        const recarregadas: string[] = [];
        for (const id of ids) {
          const antes = guardado.get(id)!;
          const agora = new Date().toISOString();
          // Só grava por cima do que foi lido aqui: com duas telas conferindo juntas, uma só cuida da recarga.
          const alvo = db
            .from("smartads_financeiro_cache")
            .update({ saldo_disponivel_centavos: saldo, saldo_calculado_em: agora, fonte_pagamento_texto: texto })
            .eq("conta_id", id);
          const { data: gravou, error: erroGravar } = await (antes.em ? alvo.eq("saldo_calculado_em", antes.em) : alvo.is("saldo_calculado_em", null)).select("conta_id");
          if (erroGravar) throw new Error(erroGravar.message);
          if (gravou?.length && antes.saldo !== null && saldo >= antes.saldo + RECARGA_MINIMA_CENTAVOS) recarregadas.push(id);
          if (saldo !== antes.saldo) total.mudaram += 1;
          total.conferidas += 1;
          guardado.set(id, { saldo, em: agora });
        }
        for (const id of recarregadas) {
          const ler = () => comContaMeta(id, () => atualizarCacheFinanceiroDaConta(id, adAccountId));
          // Uma falha passageira deixaria o cartão da conta em erro até a manhã seguinte.
          if ((await ler())?.erro) await ler();
        }
        // Se falhar, o cartão do ritmo se acerta na rotina da manhã.
        await calcularCiclosDasContas(recarregadas).catch((e) => console.error("[financeiro] ritmo não recalculado", adAccountId, e));
      } catch (e) {
        total.falharam += ids.length;
        console.error("[financeiro] saldo não conferido", adAccountId, e instanceof Error ? e.message : e);
      }
    },
    6
  );
  return { ...total, lidoEm: maisAntigo([...guardado.values()].map((g) => g.em)) };
}
