import Link from "next/link";
import Cabecalho from "@/components/Cabecalho";
import { AbasResultados } from "@/components/AbasRede";
import PanoramaCampanhasRede from "@/components/PanoramaCampanhasRede";
import BotaoAtualizarAnalise from "@/app/(app)/estrategias/analise-trafego/BotaoAtualizarAnalise";
import ComparacaoDeQuem from "@/components/ComparacaoDeQuem";
import SeloDeQuem from "@/components/SeloDeQuem";
import FiltroDaTela from "@/components/FiltroDaTela";
import { lerFiltroDeQuem } from "@/lib/administradas";
import { exigirAmbiente } from "@/lib/ambiente";
import { lerAnaliseTrafego, PERIODOS_ANALISE, type Escopo } from "@/lib/analiseTrafego";
import { obterResumoPorUnidade } from "@/lib/campanhasRede";
import { compararGrupos } from "@/lib/compararGrupos";
import { ganhosPorUnidade } from "@/lib/seguidoresHistorico";
import { custoPorInteracao, custoPorMil, linhasDasUnidades, totaisDaRede, variacao, type Comparacao, type Ordem } from "@/lib/analiseResumo";

export const dynamic = "force-dynamic";

const R = (n: number | null) => (n === null ? "—" : n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const I = (n: number) => Math.round(n).toLocaleString("pt-BR");
const dataBR = (iso: string) => iso.slice(8, 10) + "/" + iso.slice(5, 7);

type Aba = "rede" | "unidades" | "campanhas";
const ORDENS: Array<{ id: Ordem; rotulo: string }> = [
  { id: "gasto", rotulo: "Quem mais investiu" },
  { id: "alcance", rotulo: "Quem mais alcançou" },
  { id: "barato", rotulo: "Mais barato" },
];
const ROTULO_COMPARACAO: Record<Comparacao, { texto: string; classe: string }> = {
  barato: { texto: "mais barato que a média", classe: "bg-ok/15 text-ok" },
  media: { texto: "na média", classe: "bg-white/[0.06] text-neutral-400" },
  caro: { texto: "mais caro que a média", classe: "bg-amber-500/15 text-warn" },
  sem: { texto: "sem investimento", classe: "bg-white/[0.06] text-neutral-500" },
};

function horasAtras(iso: string): string {
  const h = Math.floor((Date.now() - new Date(iso).getTime()) / 3_600_000);
  if (h < 1) return "há menos de 1h";
  if (h < 24) return `há ${h}h`;
  const d = Math.floor(h / 24);
  return `há ${d} dia${d !== 1 ? "s" : ""}`;
}

/** Variação contra o período anterior; para custo, cair é bom. */
function Variacao({ atual, anterior, menorMelhor = false }: { atual: number; anterior: number; menorMelhor?: boolean }) {
  const v = variacao(atual, anterior);
  if (v === null || v === 0) return null;
  const bom = menorMelhor ? v < 0 : v > 0;
  return <span className={`text-xs font-semibold ${bom ? "text-ok" : "text-danger"}`}>{v > 0 ? "+" : "−"}{Math.abs(v)}% <span className="font-normal text-neutral-500">vs. período anterior</span></span>;
}

function Kpi({ rotulo, valor, delta }: { rotulo: string; valor: string; delta?: React.ReactNode }) {
  return (
    <div className="cartao-vidro px-4 py-3.5">
      <p className="text-[11px] font-medium text-neutral-500">{rotulo}</p>
      <p className="mt-0.5 text-xl font-bold leading-tight text-neutral-100">{valor}</p>
      <div className="mt-0.5 min-h-[16px]">{delta}</div>
    </div>
  );
}

/** Tudo o que se olha para decidir, num lugar só e com o mesmo filtro: período, só boost ou a rede
 * toda, e comparar ou não com o período anterior. Os números vêm do cache da análise de tráfego (a
 * mesma fonte em todas as abas) e nunca chamam a Meta ao abrir a tela. */
export default async function AnalisePage(
  props: { searchParams: Promise<{ dias?: string; escopo?: string; aba?: string; ordem?: string; cmp?: string }> }
) {
  const searchParams = await props.searchParams;
  const ambiente = await exigirAmbiente("franquia");
  const dias = (PERIODOS_ANALISE as readonly number[]).includes(Number(searchParams.dias)) ? Number(searchParams.dias) : 30;
  const escopo: Escopo = searchParams.escopo === "tudo" ? "tudo" : "boost";
  const aba: Aba = searchParams.aba === "unidades" || searchParams.aba === "campanhas" ? searchParams.aba : "rede";
  const ordem: Ordem = searchParams.ordem === "alcance" || searchParams.ordem === "barato" ? searchParams.ordem : "gasto";
  const comparar = searchParams.cmp !== "0";

  const link = (mud: { dias?: number; escopo?: Escopo; aba?: Aba; ordem?: Ordem; cmp?: boolean }) =>
    `/analise?dias=${mud.dias ?? dias}&escopo=${mud.escopo ?? escopo}&aba=${mud.aba ?? aba}&ordem=${mud.ordem ?? ordem}&cmp=${(mud.cmp ?? comparar) ? 1 : 0}`;

  const [{ quem, mostra, administrada }, analise, resumo, seguidores] = await Promise.all([
    lerFiltroDeQuem(ambiente.id),
    aba === "campanhas" ? Promise.resolve(null) : lerAnaliseTrafego(ambiente.id, dias),
    aba === "campanhas" ? obterResumoPorUnidade({ apenasFranquia: false, empresaId: ambiente.id }) : Promise.resolve(null),
    // Só a comparação usa. Sem o histórico de seguidores ela aparece do mesmo jeito, sem essas linhas.
    aba === "rede" ? ganhosPorUnidade(ambiente.id, dias).catch(() => undefined) : undefined,
  ]);

  const chip = (ativo: boolean) =>
    ativo
      ? "pilula-ativa rounded-lg px-3.5 py-2 text-[13px] font-semibold text-neutral-100"
      : "rounded-lg px-3.5 py-2 text-[13px] font-medium text-neutral-400 hover:text-neutral-200";

  return (
    <>
      <Cabecalho ativo="/analise" />
      <main className="mx-auto max-w-6xl px-4 py-6 pb-24 sm:px-6 sm:py-8 sm:pb-8">
        <AbasResultados />
        <h1 className="font-display text-2xl font-bold">Análise · {ambiente.nome}</h1>
        <p className="mt-1 text-sm text-neutral-400">Quanto cada unidade investiu e o que voltou, com o mesmo filtro nas abas Rede e Unidades (Campanhas mostra o mês atual).</p>

        <FiltroDaTela empresaId={ambiente.id} className="mt-4" />
        <div className="cartao-vidro mt-3 flex flex-col gap-3 p-3.5">
          <div className="flex flex-wrap gap-1.5">
            {PERIODOS_ANALISE.map((d) => (
              <Link key={d} href={link({ dias: d })} className={chip(d === dias)}>
                {d} dias
              </Link>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-1.5">
              <Link href={link({ escopo: "boost" })} className={chip(escopo === "boost")}>Só boost</Link>
              <Link href={link({ escopo: "tudo" })} className={chip(escopo === "tudo")}>Todo o tráfego</Link>
            </div>
            <Link href={link({ cmp: !comparar })} className="flex items-center gap-2 text-[13px] text-neutral-300" aria-label="Comparar com o período anterior">
              Comparar com o período anterior
              <span className={`flex h-6 w-11 items-center rounded-full px-0.5 ${comparar ? "justify-end bg-accent" : "justify-start bg-white/15"}`}>
                <span className="h-5 w-5 rounded-full bg-on-accent" />
              </span>
            </Link>
          </div>
          {aba !== "campanhas" && (
            <div className="flex flex-wrap items-start justify-between gap-2 text-[11px] text-neutral-500">
              <span>
                {analise ? `${dataBR(analise.periodo.desde)} a ${dataBR(analise.periodo.ate)} · atualizado ${horasAtras(analise.calculadoEm)}` : `Últimos ${dias} dias`}
              </span>
              <BotaoAtualizarAnalise dias={dias} />
            </div>
          )}
        </div>

        <nav className="mt-4 flex gap-1 overflow-x-auto rounded-2xl border border-white/10 bg-white/[0.03] p-1" aria-label="Áreas da análise">
          {([["rede", "Rede"], ["unidades", "Unidades"], ["campanhas", "Campanhas"]] as const).map(([id, rotulo]) => (
            <Link key={id} href={link({ aba: id })} aria-current={aba === id ? "page" : undefined} className={`flex-1 whitespace-nowrap rounded-xl px-3 py-2.5 text-center text-sm ${aba === id ? "bg-white/10 font-semibold text-neutral-100" : "font-medium text-neutral-400"}`}>
              {rotulo}
            </Link>
          ))}
          <Link href="/financeiro" className="flex-1 whitespace-nowrap rounded-xl px-3 py-2.5 text-center text-sm font-medium text-neutral-400">
            Financeiro ›
          </Link>
        </nav>

        {aba === "campanhas" ? (
          <div className="mt-5">
            <PanoramaCampanhasRede unidades={(resumo?.unidades ?? []).filter((u) => mostra(u.contaId))} atualizadoEm={resumo?.atualizadoEm ?? null} comBoost />
          </div>
        ) : !analise ? (
          <p className="cartao-vidro mt-5 px-5 py-6 text-sm text-neutral-400">
            Ainda não há números guardados para {dias} dias. Use <strong>Atualizar agora</strong> acima: leva alguns segundos.
          </p>
        ) : aba === "rede" ? (
          (() => {
            const { atual, anterior } = totaisDaRede({ ...analise, unidades: analise.unidades.filter((u) => mostra(u.contaId)) }, escopo);
            const comparacao = compararGrupos(analise, escopo, administrada, seguidores);
            const cm = custoPorMil(atual.gasto, atual.alcance);
            const cmAnt = custoPorMil(anterior.gasto, anterior.alcance);
            const ci = custoPorInteracao(atual.gasto, atual.interacoes);
            const ciAnt = custoPorInteracao(anterior.gasto, anterior.interacoes);
            return (
              <div className="mt-5">
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                  <Kpi rotulo="Investido" valor={R(atual.gasto)} delta={comparar && <Variacao atual={atual.gasto} anterior={anterior.gasto} />} />
                  <Kpi rotulo="Pessoas alcançadas" valor={I(atual.alcance)} delta={comparar && <Variacao atual={atual.alcance} anterior={anterior.alcance} />} />
                  <Kpi rotulo="R$ a cada mil pessoas" valor={R(cm)} delta={comparar && cm !== null && cmAnt !== null && <Variacao atual={cm} anterior={cmAnt} menorMelhor />} />
                  <Kpi rotulo="Curtidas, comentários e compartilhamentos" valor={I(atual.interacoes)} delta={comparar && <Variacao atual={atual.interacoes} anterior={anterior.interacoes} />} />
                  <Kpi rotulo="R$ por interação" valor={R(ci)} delta={comparar && ci !== null && ciAnt !== null && <Variacao atual={ci} anterior={ciAnt} menorMelhor />} />
                  <Kpi rotulo="Unidades investindo" valor={String(atual.unidades)} />
                </div>
                <p className="mt-3 text-xs text-neutral-500">
                  Números dos anúncios. O alcance soma as unidades: a mesma pessoa pode estar em mais de uma. Para seguidores e o que veio do orgânico, veja{" "}
                  <Link href="/estrategias/saude-rede" className="text-accent-strong hover:underline">os números do Instagram</Link>.
                </p>
                {comparacao && <ComparacaoDeQuem comparacao={comparacao} periodo={`${escopo === "boost" ? "Só boost" : "Todo o tráfego"}, últimos ${dias} dias`} />}
              </div>
            );
          })()
        ) : (
          (() => {
            // A média continua a da rede inteira: o filtro só escolhe quem aparece.
            const { linhas: todas, mediaRede } = linhasDasUnidades(analise, escopo, ordem);
            const linhas = todas.filter((l) => mostra(l.contaId));
            const maior = Math.max(1, ...linhas.map((l) => l.gasto));
            return (
              <div className="mt-5">
                <div className="flex flex-wrap gap-1.5">
                  {ORDENS.map((o) => (
                    <Link key={o.id} href={link({ ordem: o.id })} className={chip(o.id === ordem)}>
                      {o.rotulo}
                    </Link>
                  ))}
                </div>
                <ul className="mt-3 flex flex-col gap-2">
                  {linhas.map((l) => (
                    <li key={l.contaId}>
                      <Link href={`/unidade/${l.contaId}`} className="cartao-vidro flex flex-col gap-2.5 p-4 transition hover:border-accent/40">
                        <div className="flex items-center justify-between gap-3">
                          <span className="flex min-w-0 items-center gap-2">
                            <span className="truncate text-[15px] font-semibold text-neutral-100">{l.unidade}</span>
                            {quem === "todos" && administrada(l.contaId) && <SeloDeQuem />}
                          </span>
                          {l.erro ? (
                            <span className="shrink-0 rounded-full bg-white/[0.06] px-2.5 py-1 text-[11px] font-semibold text-neutral-500">sem leitura na Meta</span>
                          ) : (
                            <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${ROTULO_COMPARACAO[l.comparacao].classe}`}>{ROTULO_COMPARACAO[l.comparacao].texto}</span>
                          )}
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-white/10">
                          <div className="h-full rounded-full bg-accent" style={{ width: `${(l.gasto / maior) * 100}%` }} />
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-xs">
                          <div><p className="text-neutral-500">Investiu</p><p className="text-sm font-bold text-neutral-100">{R(l.gasto)}</p></div>
                          <div><p className="text-neutral-500">Alcançou</p><p className="text-sm font-bold text-neutral-100">{I(l.alcance)}</p></div>
                          <div><p className="text-neutral-500">A cada mil pessoas</p><p className="text-sm font-bold text-neutral-100">{R(l.custoMil)}</p></div>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-xs text-neutral-500">
                  A barra mostra quanto cada unidade investiu. &quot;A cada mil pessoas&quot; é quanto custa alcançar mil pessoas: quanto menor, melhor. A média é a da rede ({R(mediaRede)}). Quem investe pouco costuma pagar mais caro a cada mil, então use o aviso como pista, não como nota.
                </p>
                <p className="mt-2 text-xs text-neutral-500">
                  Quer as dicas e o ranking detalhados?{" "}
                  <Link href="/estrategias/analise-trafego" className="text-accent-strong hover:underline">Análise do tráfego</Link> ·{" "}
                  <Link href="/estrategias/ranking" className="text-accent-strong hover:underline">Ranking</Link>
                </p>
              </div>
            );
          })()
        )}
      </main>
    </>
  );
}
