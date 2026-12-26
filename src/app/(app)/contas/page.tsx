import Cabecalho from "@/components/Cabecalho";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import PainelContas from "./PainelContas";
import SeletorTema from "@/components/SeletorTema";

export const dynamic = "force-dynamic";

export default async function ContasPage(
  props: {
    searchParams: Promise<{
      meta_conectado?: string;
      meta_erro?: string;
      nova_conexao?: string;
      cliente?: string;
      conta_reconectada?: string;
    }>;
  }
) {
  const searchParams = await props.searchParams;
  const supabase = criarClienteAdmin();

  const [{ data: clientes }, { data: statusMeta }, { data: empresas }] = await Promise.all([
    supabase
      .from("smartads_clientes")
      .select("*, smartads_empresas(id, nome, tipo), smartads_contas_meta(*)")
      .eq("ativo", true)
      .order("nome"),
    supabase
      .from("smartads_meta_status")
      .select("conectado, meta_user_nome, token_expira_em, ultimo_erro")
      .eq("id", "default")
      .single(),
    supabase.from("smartads_empresas").select("id, nome, tipo").eq("ativo", true).order("nome"),
  ]);

  return (
    <>
      <Cabecalho ativo="/contas" />
      <main className="mx-auto max-w-6xl px-4 py-6 pb-24 sm:px-6 sm:py-8 sm:pb-8">
        <PainelContas
          clientesIniciais={clientes ?? []}
          empresasIniciais={empresas ?? []}
          statusMetaInicial={statusMeta ?? { conectado: false }}
          avisoConexao={
            searchParams.meta_conectado ? "conectado" : searchParams.meta_erro ? "erro" : null
          }
          mensagemErro={searchParams.meta_erro}
          contaReconectadaId={searchParams.conta_reconectada ?? null}
          novaConexao={
            searchParams.nova_conexao && searchParams.cliente
              ? { conexaoId: searchParams.nova_conexao, clienteId: searchParams.cliente }
              : null
          }
        />
        <section className="mt-8 max-w-sm">
          <h2 className="mb-2 text-sm font-semibold text-neutral-300">Aparência</h2>
          <SeletorTema />
          <p className="mt-2 text-xs text-neutral-500">Automático segue o seu aparelho: claro de dia, escuro à noite.</p>
        </section>
      </main>
    </>
  );
}
