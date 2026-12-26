import { criarClienteAdmin } from "@/lib/supabase/admin";
import { obterResumoPorUnidade } from "@/lib/campanhasRede";
import { saldoNoFim } from "@/lib/financeiro/situacaoConta";
import { ehUnidadeFora } from "@/lib/saudeRede";
import { maisAntigo } from "@/lib/tempoSaoPaulo";

export interface EmpresaInicio {
  id: string;
  nome: string;
  tipo: "individual" | "franquia";
  contas: number;
  campanhasNoAr: number;
  /** Campanhas "ativas" na Meta em contas pré-pagas sem saldo — não estão entregando. */
  campanhasSemSaldo: number;
  gastoMesCentavos: number | null;
  boostsNoAr: number;
  boostsComErro: number;
  saldoAcabando: number;
  contasSemDados: number;
  /** De quando é o saldo lido há mais tempo; null = nenhuma conta pré-paga. */
  saldoLidoEm: string | null;
  /** Onde o card leva: a Central da rede (franquia) ou a Central da empresa (individual). */
  href: string;
}

/** Tudo que o Início mostra, só do banco (caches do cron + log do boost) — nenhuma chamada à Meta e
 * nenhuma requisição por conta depois que a página abre. É isso que deixa o Início rápido. */
export async function obterEmpresasParaInicio(): Promise<EmpresaInicio[]> {
  const supabase = criarClienteAdmin();
  const [{ data: empresas }, { unidades }, { data: financeiro }] = await Promise.all([
    supabase.from("smartads_empresas").select("id, nome, tipo").eq("ativo", true).order("nome"),
    obterResumoPorUnidade({ apenasFranquia: false }),
    supabase.from("smartads_financeiro_cache").select("conta_id, saldo_disponivel_centavos, saldo_calculado_em, media_diaria_centavos, conta_pre_paga"),
  ]);

  const financeiroPorConta = new Map((financeiro ?? []).map((f) => [f.conta_id, f]));

  return ((empresas ?? []) as Array<{ id: string; nome: string; tipo: "individual" | "franquia" }>).map((empresa) => {
    const daEmpresa = unidades.filter((u) => u.empresaId === empresa.id);
    const soma = (f: (u: (typeof daEmpresa)[number]) => number) => daEmpresa.reduce((t, u) => t + f(u), 0);
    // Os avisos seguem a regra dos alertas da rede: unidade tirada deles não pede nada aqui também.
    const avisaveis = daEmpresa.filter((u) => !ehUnidadeFora(u.clienteNome));
    const algumGasto = daEmpresa.some((u) => u.gastoMesCentavos !== null);

    return {
      id: empresa.id,
      nome: empresa.nome,
      tipo: empresa.tipo,
      contas: daEmpresa.length,
      campanhasNoAr: soma((u) => (u.semSaldo ? 0 : u.campanhasAtivas ?? 0)),
      campanhasSemSaldo: avisaveis.reduce((t, u) => t + (u.semSaldo ? u.campanhasAtivas ?? 0 : 0), 0),
      gastoMesCentavos: algumGasto ? soma((u) => u.gastoMesCentavos ?? 0) : null,
      boostsNoAr: soma((u) => (u.semSaldo ? 0 : u.boost.noAr)),
      boostsComErro: avisaveis.filter((u) => u.boost.ativo && u.boost.falha).length,
      saldoAcabando: avisaveis.filter((u) => {
        const f = financeiroPorConta.get(u.contaId);
        return !!f && saldoNoFim(f.saldo_disponivel_centavos, f.conta_pre_paga, f.media_diaria_centavos);
      }).length,
      contasSemDados: daEmpresa.filter((u) => u.campanhasAtivas === null).length,
      saldoLidoEm: maisAntigo(
        daEmpresa.map((u) => financeiroPorConta.get(u.contaId)).map((f) => (f && f.conta_pre_paga !== false ? f.saldo_calculado_em : null))
      ),
      href: `/api/ambiente?empresa=${empresa.id}`,
    };
  });
}
