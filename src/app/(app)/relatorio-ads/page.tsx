import Cabecalho from "@/components/Cabecalho";
import { AbasResultados } from "@/components/AbasRede";
import { lerAmbiente } from "@/lib/ambiente";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import AbasRelatorios from "@/components/AbasRelatorios";
import PainelRelatorioAds, { type OpcaoConta } from "./PainelRelatorioAds";

export const dynamic = "force-dynamic";

export default async function RelatorioAdsPage(props: { searchParams: Promise<{ conta?: string }> }) {
  const searchParams = await props.searchParams;
  const supabase = criarClienteAdmin();
  const ambiente = await lerAmbiente();
  let consulta = supabase
    .from("smartads_clientes")
    .select("nome, smartads_contas_meta(id, nome_exibicao, meta_ad_account_nome, instagram_username, ativo)")
    .eq("ativo", true)
    .order("nome");
  if (ambiente) consulta = consulta.eq("empresa_id", ambiente.id);
  const { data } = await consulta;

  const contas: OpcaoConta[] = [];
  for (const cliente of data ?? []) {
    for (const c of (cliente as any).smartads_contas_meta ?? []) {
      if (c.ativo === false) continue;
      contas.push({
        id: c.id,
        clienteNome: cliente.nome,
        contaNome: c.nome_exibicao || c.meta_ad_account_nome || "Conta",
        instagram: c.instagram_username ?? null,
      });
    }
  }

  return (
    <>
      <Cabecalho ativo="/relatorio-ads" />
      <main className="mx-auto max-w-6xl px-4 py-6 pb-24 sm:px-6 sm:py-8 sm:pb-8">
        <AbasResultados />
        <h1 className="font-display text-2xl font-bold">Relatório por conta (PDF)</h1>
        <p className="mt-1 text-sm text-neutral-400">
          Só os números do tráfego pago: alcance, engajamento, mensagens, cliques, visitas ao perfil e investimento.
        </p>
        <div className="mt-4">
          <AbasRelatorios ativa="conta" />
          <PainelRelatorioAds ehFranquia={ambiente?.tipo === "franquia"} contas={contas} contaInicial={contas.some((c) => c.id === searchParams.conta) ? searchParams.conta : undefined} />
        </div>
      </main>
    </>
  );
}
