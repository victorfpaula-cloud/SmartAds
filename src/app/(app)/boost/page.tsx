import Link from "next/link";
import Cabecalho from "@/components/Cabecalho";
import type { ContaBoost } from "@/components/ModalBoostAutomatico";
import SaldoEmDia from "@/components/SaldoEmDia";
import FiltroDaTela from "@/components/FiltroDaTela";
import { lerAcesso } from "@/lib/acesso";
import { lerFiltroDeQuem } from "@/lib/administradas";
import { empresaDaPagina, lerAmbiente } from "@/lib/ambiente";
import { resumirBoost, SEM_BOOST } from "@/lib/boostResumo";
import { contaSemSaldo } from "@/lib/financeiro/situacaoConta";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { maisAntigo } from "@/lib/tempoSaoPaulo";
import PainelBoost, { type UnidadeBoost } from "./PainelBoost";

export const dynamic = "force-dynamic";

/** As contas de uma empresa com o que o boost está fazendo agora: a configuração, os boosts no ar (da lista de
 * campanhas guardada), a última tentativa e se a conta está sem saldo. */
async function lerUnidades(empresaId: string, naVisaoGeral: boolean): Promise<{ unidades: UnidadeBoost[]; saldoLidoEm: string | null }> {
  const db = criarClienteAdmin();
  const { data: clientes, error } = await db
    .from("smartads_clientes")
    .select(
      "id, nome, smartads_contas_meta(id, ativo, instagram_business_id, nome_exibicao, meta_ad_account_nome, meta_ad_account_id, boost_automatico_ativo, boost_automatico_publico_id, boost_automatico_orcamento_centavos, boost_automatico_duracao_dias, boost_tipo_entrega, boost_posts_por_dia)"
    )
    .eq("empresa_id", empresaId)
    .eq("ativo", true)
    .order("nome");
  if (error) throw new Error(`Não consegui ler as contas: ${error.message}`);
  type Linha = ContaBoost & { ativo: boolean; instagram_business_id: string | null };
  const contas = (clientes ?? []).flatMap((cl) =>
    ((cl.smartads_contas_meta ?? []) as unknown as Linha[]).filter((c) => c.ativo).map((c) => ({ cliente: cl, conta: c }))
  );
  const ids = contas.map((c) => c.conta.id);

  const lidos = await Promise.all([
    db.from("smartads_campanhas_rede_cache").select("conta_id, nome, orcamento_diario_centavos, fim_em").in("conta_id", ids),
    db
      .from("smartads_boost_automatico_log")
      .select("conta_id, sucesso, erro_mensagem, created_at")
      .in("conta_id", ids)
      .gte("created_at", new Date(Date.now() - 30 * 86_400_000).toISOString())
      .order("created_at", { ascending: false }),
    db.from("smartads_financeiro_cache").select("conta_id, saldo_disponivel_centavos, saldo_calculado_em, conta_pre_paga").in("conta_id", ids),
  ]);
  // Sem uma destas, a tela diria "esperando o próximo post" de quem está no ar, ou esconderia o "sem saldo".
  for (const { error: falha } of lidos) if (falha) throw new Error(`Não consegui ler o boost: ${falha.message}`);
  const [{ data: noAr }, { data: tentativas }, { data: financeiro }] = lidos;
  const resumos = resumirBoost({ contas: contas.map((c) => c.conta), linhas: noAr ?? [], tentativas: tentativas ?? [] });
  const semSaldo = new Set((financeiro ?? []).filter((f) => contaSemSaldo(f.saldo_disponivel_centavos, f.conta_pre_paga)).map((f) => f.conta_id));

  return {
    unidades: contas.map(({ cliente, conta: { ativo: _, instagram_business_id, ...conta } }) => ({
      clienteId: cliente.id,
      clienteNome: cliente.nome,
      href: naVisaoGeral ? `/api/ambiente?empresa=${empresaId}&ir=${encodeURIComponent(`/unidade/${conta.id}`)}` : `/unidade/${conta.id}`,
      temInstagram: Boolean(instagram_business_id),
      semSaldo: semSaldo.has(conta.id),
      resumo: resumos.get(conta.id) ?? SEM_BOOST,
      conta: { ...conta, boost_automatico_ativo: Boolean(conta.boost_automatico_ativo) },
    })),
    saldoLidoEm: maisAntigo((financeiro ?? []).map((f) => (f.conta_pre_paga !== false ? f.saldo_calculado_em : null))),
  };
}

export default async function BoostPage(props: { searchParams: Promise<{ empresa?: string }> }) {
  const searchParams = await props.searchParams;
  const [{ data: empresas }, empresaAlvo, ambiente, acesso] = await Promise.all([
    criarClienteAdmin().from("smartads_empresas").select("id, nome, tipo").eq("ativo", true).order("nome"),
    empresaDaPagina(searchParams.empresa),
    lerAmbiente(),
    lerAcesso(),
  ]);
  const lista = (empresas ?? []).sort((a, b) => (a.tipo === b.tipo ? a.nome.localeCompare(b.nome) : a.tipo === "franquia" ? -1 : 1));
  const empresa = lista.find((e) => e.id === empresaAlvo) ?? lista[0];
  const [{ unidades, saldoLidoEm }, { mostra }] = await Promise.all([
    empresa ? lerUnidades(empresa.id, !ambiente) : { unidades: [], saldoLidoEm: null },
    lerFiltroDeQuem(empresa?.id),
  ]);
  const mostradas = unidades.filter((u) => mostra(u.conta.id));

  return (
    <>
      <Cabecalho ativo="/boost" />
      <main className="mx-auto max-w-6xl px-4 py-6 pb-24 sm:px-6 sm:py-8 sm:pb-8">
        <h1 className="font-display text-2xl font-bold">Boost</h1>
        <p className="mt-1 text-sm text-neutral-400">Quem está turbinando agora e quanto gasta.</p>
        {empresa && (
          <p className="mt-0.5 text-xs text-neutral-500">
            <SaldoEmDia empresaId={empresa.id} lidoEm={saldoLidoEm} />
          </p>
        )}
        {empresa && (
          <details className="group mt-1 max-w-2xl text-sm">
            <summary className="flex min-h-[36px] w-fit cursor-pointer list-none items-center gap-1.5 font-semibold text-accent-strong [&::-webkit-details-marker]:hidden">
              Quais posts entram no boost?
              <span aria-hidden className="transition-transform group-open:rotate-90 motion-reduce:transition-none">
                ›
              </span>
            </summary>
            <p className="pb-1 leading-relaxed text-neutral-300">
              {empresa.tipo === "franquia"
                ? "Só os posts oficiais da rede: os que pelo menos 2 unidades publicam com a mesma legenda. O boost sai quando a segunda unidade posta, e vale também para quem postar com até 3 dias de atraso. Os outros posts da unidade só entram com a opção “Turbinar todos os posts da unidade”, em Editar."
                : "Os posts do próprio dia, a partir do primeiro. Quantos por dia, você escolhe em Editar."}
            </p>
          </details>
        )}

        {lista.length > 1 && !ambiente && (
          <div className="mt-3 flex flex-wrap gap-2">
            {lista.map((e) => (
              <Link
                key={e.id}
                href={`/boost?empresa=${e.id}`}
                className={
                  e.id === empresa?.id
                    ? "pilula-ativa rounded-lg px-3.5 py-2 text-[13px] font-semibold text-neutral-100"
                    : "rounded-lg px-3.5 py-2 text-[13px] font-medium text-neutral-400 hover:text-neutral-200"
                }
              >
                {e.nome}
              </Link>
            ))}
          </div>
        )}

        {!empresa ? (
          <p className="cartao-vidro mt-6 px-5 py-6 text-sm text-neutral-400">Nenhuma empresa cadastrada ainda.</p>
        ) : (
          <>
            <FiltroDaTela empresaId={empresa.id} className="mt-4" />
            <PainelBoost key={mostradas.map((u) => u.conta.id).sort().join()} unidades={mostradas} podeMudar={!acesso.restrito} />
          </>
        )}
      </main>
    </>
  );
}
