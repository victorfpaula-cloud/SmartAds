import Cabecalho from "@/components/Cabecalho";
import { lerAmbiente } from "@/lib/ambiente";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { CaretRight } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** Passo 1 do fluxo de criação: escolher pra qual conta (cliente + conta de anúncio) a campanha
 * é. Só mostra contas de clientes que já têm pelo menos uma conta Meta associada. */
export default async function EscolherContaPage() {
  const supabase = criarClienteAdmin();
  const ambiente = await lerAmbiente();
  let consulta = supabase.from("smartads_clientes").select("*, smartads_contas_meta(*)").eq("ativo", true).order("nome");
  if (ambiente) consulta = consulta.eq("empresa_id", ambiente.id);
  const { data: clientes } = await consulta;

  const clientesComConta = (clientes ?? [])
    .map((c) => ({ ...c, smartads_contas_meta: c.smartads_contas_meta.filter((x: { ativo?: boolean }) => x.ativo !== false) }))
    .filter((c) => c.smartads_contas_meta.length > 0);
  // Uma conta só (empresa única): o passo de escolher a conta não serve pra nada.
  const todasAsContas = clientesComConta.flatMap((c) => c.smartads_contas_meta);
  if (todasAsContas.length === 1) redirect(`/campanhas/nova/${todasAsContas[0].id}`);

  return (
    <>
      <Cabecalho ativo="/campanhas" />
      <main className="mx-auto max-w-6xl px-4 py-6 pb-24 sm:px-6 sm:py-8 sm:pb-8">
        <Link href="/campanhas" className="mb-1 block text-xs text-neutral-500 hover:text-neutral-300">
          ← Campanhas
        </Link>
        <h1 className="font-display text-2xl font-bold">Nova campanha</h1>
        <p className="mt-1 text-sm text-neutral-400">
          Escolha para quem é a campanha.
        </p>

        {clientesComConta.length === 0 ? (
          <div className="cartao-vidro mt-6 px-5 py-6 text-sm text-neutral-400">
            Nenhuma conta de anúncio associada ainda.{" "}
            <Link href="/contas" className="text-accent-strong hover:underline">
              Associe uma conta primeiro.
            </Link>
          </div>
        ) : (
          <div className="cartao-vidro mt-6 overflow-hidden sm:grid sm:grid-cols-2">
            {clientesComConta.flatMap((cliente) =>
              cliente.smartads_contas_meta.map((conta: any) => (
                <Link
                  key={conta.id}
                  href={`/campanhas/nova/${conta.id}`}
                  className="flex min-h-[56px] items-center justify-between gap-3 border-b border-white/[0.07] px-4 py-2 hover:bg-white/[0.04] active:bg-white/[0.06]"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-semibold text-neutral-100">{cliente.nome}</span>
                    <span className="block truncate text-[13px] text-neutral-500">
                      {[
                        // O nome da conta só ajuda quando o cliente tem mais de uma.
                        cliente.smartads_contas_meta.length > 1 && (conta.nome_exibicao || conta.meta_ad_account_nome || conta.meta_ad_account_id),
                        conta.instagram_username ? `@${conta.instagram_username}` : conta.page_nome,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <CaretRight size={14} aria-hidden="true" className="shrink-0 text-neutral-500" />
                </Link>
              ))
            )}
          </div>
        )}
      </main>
    </>
  );
}
