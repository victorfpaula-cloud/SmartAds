import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import Cabecalho from "@/components/Cabecalho";
import Esqueleto from "@/components/Esqueleto";
import VoltarParaContas from "@/components/VoltarParaContas";
import ResumoNumeros, { periodoDaBusca } from "@/components/ResumoNumeros";
import FilaDeAlertas from "@/components/FilaDeAlertas";
import { gerarAlertas } from "@/lib/alertas";
import PanoramaCampanhasRede from "@/components/PanoramaCampanhasRede";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { lerAmbiente } from "@/lib/ambiente";
import { obterResumoPorUnidade } from "@/lib/campanhasRede";
import { coletarFinanceiro } from "@/lib/financeiro/coletarFinanceiro";
import { contaSemSaldo, descreverSituacaoConta, textoDoSaldo } from "@/lib/financeiro/situacaoConta";
import { calcularPrevisaoSaldo } from "@/lib/financeiro/previsaoSaldo";
import SaldoEmDia from "@/components/SaldoEmDia";
import { mesAtualEmSaoPaulo } from "@/lib/tempoSaoPaulo";

export const dynamic = "force-dynamic";

const reais = (c: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(c / 100);

/** Visão geral de uma conta única: situação e saldo no topo, os números do mês e as campanhas dela
 * (com o boost) logo abaixo — sem atalhos que repetem o menu. */
export default async function VisaoGeralDaContaPage(
  props: { params: Promise<{ empresaId: string }>; searchParams: Promise<{ dias?: string; cmp?: string }> }
) {
  const searchParams = await props.searchParams;
  const { empresaId } = await props.params;
  // Entrou direto pelo link (outro ambiente aberto, ou nenhum): trava o ambiente dessa conta pro menu e
  // as telas seguintes.
  const empresa = await lerAmbiente();
  if (empresa?.id !== empresaId) {
    const { data: outra } = await criarClienteAdmin().from("smartads_empresas").select("id").eq("id", empresaId).maybeSingle();
    if (!outra) notFound();
    redirect(`/api/ambiente?empresa=${outra.id}`);
  }
  if (empresa.tipo === "franquia") redirect("/estrategias");

  // Uma leitura só, usada pelos números do topo e pela lista de campanhas.
  const resumo = obterResumoPorUnidade({ apenasFranquia: false, empresaId });

  return (
    <>
      <Cabecalho ativo="/central" />
      <main className="mx-auto max-w-6xl px-4 py-6 pb-24 sm:px-6 sm:py-8 sm:pb-8">
        <VoltarParaContas />
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-3xl font-bold">Início</h1>
            <p className="mt-1 text-sm text-neutral-400">
              {empresa.nome}
              <Suspense fallback={null}>
                <Situacao empresaId={empresaId} />
              </Suspense>
            </p>
          </div>
          <Link
            href="/campanhas/nova"
            className="shrink-0 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-strong"
          >
            + Nova campanha
          </Link>
        </div>

        <Suspense fallback={<div className="mt-6"><Esqueleto alturas={[120, 180]} telaCheia /></div>}>
          <Agora empresaId={empresaId} resumo={resumo} />
        </Suspense>

        <div className="mt-8">
          <Suspense fallback={<Esqueleto alturas={[96, 96]} />}>
            <ResumoNumeros empresaId={empresaId} dias={periodoDaBusca(searchParams.dias)} comparar={searchParams.cmp !== "0"} base={`/central/${empresaId}`} />
          </Suspense>
        </div>

        <div className="mt-6">
          <Suspense fallback={<Esqueleto alturas={[180]} />}>
            <CampanhasDaConta nome={empresa.nome} resumo={resumo} />
          </Suspense>
        </div>
      </main>
    </>
  );
}

const TOM_SITUACAO = { ok: "text-ok", atencao: "text-warn", critico: "text-danger", neutro: "text-neutral-400" };

/** Situação da conta de anúncios na Meta, ao lado do nome. */
async function Situacao({ empresaId }: { empresaId: string }) {
  const fin = (await coletarFinanceiro(empresaId))[0];
  if (!fin) return null;
  const situacao = descreverSituacaoConta(fin.statusConta, fin.motivoDesativacao);
  return (
    <>
      {" "}
      · <span className={`font-semibold ${TOM_SITUACAO[situacao.tom]}`}>{situacao.texto}</span>
      {situacao.detalhe ? ` — ${situacao.detalhe}` : ""}
    </>
  );
}

type Resumo = ReturnType<typeof obterResumoPorUnidade>;

/** O que pede atenção e os quatro números de agora. */
async function Agora({ empresaId, resumo }: { empresaId: string; resumo: Resumo }) {
  const [{ unidades }, contasFin, alertas] = await Promise.all([
    resumo,
    coletarFinanceiro(empresaId),
    gerarAlertas(empresaId).catch(() => []),
  ]);
  const fin = contasFin[0];
  const dias = fin ? calcularPrevisaoSaldo(fin.saldoDisponivelCentavos, fin.mediaDiariaCentavos, new Date(), fin.contaPrePaga).dias : null;
  const avisoDoSaldo = !fin
    ? undefined
    : contaSemSaldo(fin.saldoDisponivelCentavos, fin.contaPrePaga)
      ? "sem saldo"
      : dias !== null && dias <= 7
        ? dias < 1 ? "acaba hoje" : `acaba em ${dias} dia${dias !== 1 ? "s" : ""}`
        : undefined;
  const campanhasNoAr = unidades.reduce((t, u) => t + (u.semSaldo ? 0 : u.campanhasAtivas ?? 0), 0);
  const paradasSemSaldo = unidades.reduce((t, u) => t + (u.semSaldo ? u.campanhasAtivas ?? 0 : 0), 0);
  const gastoMes = unidades.some((u) => u.gastoMesCentavos !== null)
    ? unidades.reduce((t, u) => t + (u.gastoMesCentavos ?? 0), 0)
    : null;
  const boostsNoAr = unidades.reduce((t, u) => t + (u.semSaldo ? 0 : u.boost.noAr), 0);
  const nomeMes = new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" }).format(
    new Date(`${mesAtualEmSaoPaulo()}-01T00:00:00Z`)
  );

  return (
    <>
      <div className="mt-6">
        <FilaDeAlertas alertas={alertas} soMinha />
      </div>
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Numero rotulo="Campanhas no ar" valor={String(campanhasNoAr)} aviso={paradasSemSaldo > 0 ? `${paradasSemSaldo} parada${paradasSemSaldo > 1 ? "s" : ""} sem saldo` : undefined} />
        <Numero rotulo={`Gasto em ${nomeMes}`} valor={gastoMes !== null ? reais(gastoMes) : "—"} />
        <Numero
          rotulo="Saldo disponível"
          valor={fin ? textoDoSaldo(fin.saldoDisponivelCentavos, fin.contaPrePaga) : "—"}
          aviso={avisoDoSaldo}
        />
        <Numero rotulo="Boosts no ar" valor={String(boostsNoAr)} />
      </div>
      {fin && fin.contaPrePaga !== false && (
        <p className="mt-2 text-xs text-neutral-500">
          <SaldoEmDia contaId={fin.contaId} lidoEm={fin.saldoLidoEm} />
        </p>
      )}
    </>
  );
}

async function CampanhasDaConta({ nome, resumo }: { nome: string; resumo: Resumo }) {
  const { unidades, atualizadoEm } = await resumo;
  return <PanoramaCampanhasRede unidades={unidades} atualizadoEm={atualizadoEm} titulo={`Campanhas ativas · ${nome}`} comBoost />;
}

function Numero({ rotulo, valor, aviso }: { rotulo: string; valor: string; aviso?: string }) {
  return (
    <div className="cartao-vidro px-4 py-3.5">
      <p className="text-[11px] font-medium uppercase tracking-wide text-neutral-500">{rotulo}</p>
      <p className="mt-1 text-xl font-bold text-neutral-100">{valor}</p>
      {aviso && <p className="mt-0.5 text-[11px] font-semibold text-danger">{aviso}</p>}
    </div>
  );
}
