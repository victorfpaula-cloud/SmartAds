import { lerAmbiente } from "@/lib/ambiente";
import Cabecalho from "@/components/Cabecalho";
import FiltroDaTela from "@/components/FiltroDaTela";
import { lerFiltroDeQuem } from "@/lib/administradas";
import Link from "next/link";
import {
  obterRelatorioPostagens,
  classificarComparativoRede,
  calcularEstatisticasStories,
  formatarMediaStories,
  horaDaLeitura,
  horaDeLerDeNovo,
  type ComparativoRede,
} from "@/lib/relatorioPostagens";
import { quandoFoi } from "@/lib/campanhasExibicao";
import { diasEntreEmSaoPaulo } from "@/lib/tempoSaoPaulo";
import { WarningCircle, InstagramLogo, DownloadSimple, GridFour, CircleDashed, FilmStrip, CheckCircle, Clock, ImageBroken, LinkBreak } from "@phosphor-icons/react/dist/ssr";
import type { Icon } from "@phosphor-icons/react";
import BotaoAtualizarRadar from "./BotaoAtualizarRadar";
import BotaoEnviarRelatorio from "./BotaoEnviarRelatorio";
import LeituraDoRadar from "./LeituraDoRadar";

export const dynamic = "force-dynamic";

const FUSO_HORARIO = "America/Sao_Paulo";
const DIAS_LIMITE_ATENCAO = 5;
/** Unidade lida bem antes das outras mostra a própria hora no cartão. */
const ATRASO_QUE_AVISA_MS = 30 * 60 * 1000;

function formatarData(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: FUSO_HORARIO });
}

function formatarHora(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: FUSO_HORARIO });
}

interface CardData {
  contaId: string;
  clienteNome: string;
  instagramUsername: string | null;
  instagramVinculado: boolean;
  ultimoPostEm: string | null;
  diasSemPostar: number | null;
  precisaAtencao: boolean;
  comparativo: ComparativoRede | null;
  totalPostagens: number;
  storiesHoje: number;
  /** Média de stories por dia nos últimos 30 dias (ou desde que a coleta começou); null sem dado. */
  storiesMediaDia: number | null;
  /** Total de stories na janela de 30 dias (desde que a coleta começou). */
  storiesMes: number;
  storiesComparativo: ComparativoRede | null;
  /** Quando os posts foram lidos, só se faz mais de um dia (o Instagram dela está falhando). */
  leituraAntiga: string | null;
}

type Filtro = "todas" | "atras" | "hoje" | "story";
const FILTROS: { id: Filtro; rotulo: string }[] = [
  { id: "todas", rotulo: "Todas" },
  { id: "atras", rotulo: "Sem postar 5+ dias" },
  { id: "hoje", rotulo: "Postaram hoje" },
  { id: "story", rotulo: "Sem story hoje" },
];

export default async function PostagensPage(props: { searchParams: Promise<{ f?: string }> }) {
  const searchParams = await props.searchParams;
  const filtro: Filtro = FILTROS.some((x) => x.id === searchParams.f) ? (searchParams.f as Filtro) : "todas";
  // Mesma fonte de dados do relatório e da página de detalhe (obterRelatorioPostagens) — antes essa
  // grade usava obterUltimasPostagensPorUnidade, uma busca separada que batia na Meta de novo e
  // calculava "dias sem postar" com sua própria lógica, correndo o risco de um dia divergir do que
  // o relatório mostra pra mesma unidade.
  // Abre com a última leitura guardada; LeituraDoRadar busca a nova por trás quando ela já tem mais de
  // meia hora.
  const empresaId = (await lerAmbiente())?.id;
  const [unidadesRelatorio, { mostra }] = await Promise.all([obterRelatorioPostagens(empresaId, "guardado"), lerFiltroDeQuem(empresaId)]);
  const agora = Date.now();
  const lidoEm = horaDaLeitura(unidadesRelatorio);

  const vinculadas = unidadesRelatorio.filter((u) => u.instagramVinculado);
  const mediaRede =
    vinculadas.length > 0 ? vinculadas.reduce((soma, u) => soma + u.totalPostagens, 0) / vinculadas.length : 0;

  // Stories: soma/média só dos dias com coleta e comparativo contra a rede (ver calcularEstatisticasStories).
  const statsStories = calcularEstatisticasStories(unidadesRelatorio);

  const agoraISO = new Date(agora).toISOString();
  const daRede: CardData[] = unidadesRelatorio.map((u) => {
    // Dias de calendário (SP), não horas corridas / 24 — senão um post de ontem à noite ainda
    // aparece "Postou hoje" de manhã, só porque não completou 24h corridas ainda.
    const diasSemPostar = u.ultimoPostEm ? diasEntreEmSaoPaulo(agoraISO, u.ultimoPostEm) : null;
    return {
      contaId: u.contaId,
      clienteNome: u.clienteNome,
      instagramUsername: u.instagramUsername,
      instagramVinculado: u.instagramVinculado,
      ultimoPostEm: u.ultimoPostEm,
      diasSemPostar,
      precisaAtencao: diasSemPostar !== null && diasSemPostar >= DIAS_LIMITE_ATENCAO,
      comparativo: u.instagramVinculado ? classificarComparativoRede(u.totalPostagens, mediaRede) : null,
      totalPostagens: u.totalPostagens,
      storiesHoje: u.dias[u.dias.length - 1]?.storiesPostados ?? 0,
      storiesMediaDia: statsStories.porConta.get(u.contaId)?.mediaDia ?? null,
      storiesMes: statsStories.porConta.get(u.contaId)?.total ?? 0,
      storiesComparativo: statsStories.porConta.get(u.contaId)?.comparativo ?? null,
      leituraAntiga: u.instagramVinculado && u.lidoEm !== null && lidoEm !== null && Date.parse(lidoEm) - Date.parse(u.lidoEm) > ATRASO_QUE_AVISA_MS ? u.lidoEm : null,
    };
  });

  const mediasDia = daRede.map((u) => u.storiesMediaDia).filter((v): v is number => v !== null);
  const mediaStories = mediasDia.length > 0 ? mediasDia.reduce((a, b) => a + b, 0) / mediasDia.length : 0;

  // As médias acima são da rede inteira; daqui para baixo, só quem o filtro "Administradas por" mostra.
  const unidades = daRede.filter((u) => mostra(u.contaId));
  // Contagens e filtro (só unidades com Instagram vinculado entram nos filtros de dias/stories).
  const comInsta = unidades.filter((u) => u.instagramVinculado);
  const atras = comInsta.filter((u) => u.precisaAtencao || u.ultimoPostEm === null);
  const postaramHoje = comInsta.filter((u) => u.diasSemPostar === 0);
  const semStoryHoje = comInsta.filter((u) => u.storiesHoje === 0);
  const contagem: Record<Filtro, number> = { todas: unidades.length, atras: atras.length, hoje: postaramHoje.length, story: semStoryHoje.length };
  const visiveis = (() => {
    if (filtro === "atras") return atras;
    if (filtro === "hoje") return postaramHoje;
    if (filtro === "story") return semStoryHoje;
    return unidades;
  })();
  // Quem está há mais tempo sem postar vem primeiro; sem post nenhum vai ao topo; sem Instagram vinculado, no fim.
  const ordenadas = [...visiveis].sort(
    (a, b) =>
      Number(b.instagramVinculado) - Number(a.instagramVinculado) || // sem Instagram (sem dados) sempre por último
      (b.diasSemPostar ?? 9999) - (a.diasSemPostar ?? 9999) ||
      a.clienteNome.localeCompare(b.clienteNome)
  );

  return (
    <>
      <Cabecalho ativo="/estrategias" />
      <main className="mx-auto max-w-6xl overflow-x-clip px-4 py-6 pb-24 sm:px-6 sm:py-8 sm:pb-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-3xl font-bold">Radar de posts</h1>
            <p className="mt-1 text-sm text-neutral-400">
              {atras.length > 0 ? (
                <span className="font-semibold text-danger">{atras.length} sem postar há 5 dias ou mais</span>
              ) : (
                <span className="font-semibold text-ok">Todas postaram nos últimos 5 dias</span>
              )}
              {" · "}
              {postaramHoje.length} postaram hoje
            </p>
            <p className="mt-1 text-xs text-neutral-500">
              <LeituraDoRadar lidoEm={lidoEm} velha={horaDeLerDeNovo(lidoEm, agora)} />
              <span className="block">Toque numa unidade para ver os últimos 30 dias.</span>
            </p>
          </div>
          <div className="flex w-full min-w-0 flex-wrap items-start gap-2 sm:w-auto sm:shrink-0">
            <BotaoAtualizarRadar />
            <a
              href="/api/relatorios/postagens"
              download
              className="flex items-center gap-1.5 rounded-lg border border-white/14 px-3 py-1.5 text-xs font-medium text-neutral-300 hover:bg-white/[0.04]"
            >
              <DownloadSimple size={14} />
              Baixar relatório (30d)
            </a>
            <BotaoEnviarRelatorio />
          </div>
        </div>

        <FiltroDaTela empresaId={empresaId} className="mt-4" />
        <GraficoRadar unidades={unidades} mediaPosts={mediaRede} />

        <nav aria-label="Filtrar unidades" className="scrollbar-none -mx-4 mt-5 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          {FILTROS.map((x) => (
            <Link
              key={x.id}
              href={x.id === "todas" ? "/estrategias/postagens" : `/estrategias/postagens?f=${x.id}`}
              aria-current={filtro === x.id ? "page" : undefined}
              className={`shrink-0 whitespace-nowrap rounded-full border px-3.5 py-2 text-sm font-semibold ${
                filtro === x.id ? "border-neutral-100 bg-neutral-100 text-ink-950" : "border-white/10 text-neutral-300 hover:bg-white/[0.06]"
              }`}
            >
              {x.rotulo} · {contagem[x.id]}
            </Link>
          ))}
        </nav>

        {unidades.length === 0 ? (
          <p className="cartao-vidro mt-6 px-5 py-6 text-sm text-neutral-400">
            Nenhuma unidade de franquia ativa ainda.
          </p>
        ) : ordenadas.length === 0 ? (
          <p className="cartao-vidro mt-6 px-5 py-6 text-sm text-neutral-400">Nenhuma unidade neste filtro.</p>
        ) : (
          <>
            <div role="list" className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
              {ordenadas.map((unidade) => (
                <CardUnidade key={unidade.contaId} unidade={unidade} mediaPosts={mediaRede} mediaStories={mediaStories} />
              ))}
            </div>
            <ListaEmDia unidades={ordenadas.filter((u) => !PEDE_ATENCAO.has(estadoUnidade(u)))} />
          </>
        )}
      </main>
    </>
  );
}

// Texto curto, sem selo/fundo — o card já é pequeno (grade de 3-4 colunas), então a cor sozinha
// mais a palavra já bate o olho sem competir por espaço com o resto do conteúdo.
const ROTULO_COMPARATIVO_CURTO: Record<ComparativoRede, string> = {
  acima: "Acima da média",
  na_media: "Na média",
  abaixo: "Abaixo da média",
  critico: "Alerta crítico",
  sem_base: "",
};

const CLASSE_COMPARATIVO_CURTO: Record<ComparativoRede, string> = {
  acima: "text-ok",
  na_media: "text-accent-strong",
  abaixo: "text-warn",
  critico: "text-danger",
  sem_base: "",
};

type ChaveEstado = "hoje" | "ok" | "atencao" | "critico" | "sempost" | "semInsta";
const ESTADO: Record<ChaveEstado, { cor: "ok" | "warn" | "danger" | "neutral"; Icone: Icon; rotulo: string }> = {
  hoje: { cor: "ok", Icone: CheckCircle, rotulo: "Postou hoje" },
  ok: { cor: "ok", Icone: CheckCircle, rotulo: "Em dia" },
  atencao: { cor: "warn", Icone: Clock, rotulo: "Atenção" },
  critico: { cor: "danger", Icone: WarningCircle, rotulo: "Crítico" },
  sempost: { cor: "danger", Icone: ImageBroken, rotulo: "Nenhum post" },
  semInsta: { cor: "neutral", Icone: LinkBreak, rotulo: "Sem Instagram" },
};
// Classes completas (o Tailwind não gera classe montada por template).
const COR = {
  ok: { faixa: "bg-ok", selo: "bg-ok/15 text-ok border-ok/30", num: "text-ok", barra: "bg-ok" },
  warn: { faixa: "bg-warn", selo: "bg-warn/15 text-warn border-warn/30", num: "text-warn", barra: "bg-warn" },
  danger: { faixa: "bg-danger", selo: "bg-danger/15 text-danger border-danger/30", num: "text-danger", barra: "bg-danger" },
  neutral: { faixa: "bg-white/20", selo: "bg-white/[0.06] text-neutral-400 border-white/10", num: "text-neutral-500", barra: "bg-neutral-500" },
} as const;

/** O estado do cartão num lugar só: cor + ícone + palavra (a cor nunca é o único sinal). */
function estadoUnidade(u: CardData): ChaveEstado {
  if (!u.instagramVinculado) return "semInsta";
  if (u.ultimoPostEm === null) return "sempost";
  if (u.precisaAtencao || u.comparativo === "critico") return "critico";
  if (u.diasSemPostar === 0) return "hoje";
  if (u.comparativo === "abaixo") return "atencao";
  return "ok";
}

/** No celular só estes vêm no cartão completo; os outros ficam em uma linha (ver ListaEmDia). */
const PEDE_ATENCAO = new Set<ChaveEstado>(["critico", "sempost", "atencao"]);

/** Barra de 0 a 2x a média da rede; a marca no meio é a própria média. */
function BarraContraRede({ valor, media, cor }: { valor: number; media: number; cor: string }) {
  return (
    <div className="relative mt-2 h-1.5 rounded-full bg-white/10" aria-hidden="true">
      <div className={`h-full rounded-full ${cor}`} style={{ width: `${Math.min(100, (valor / Math.max(1, media * 2)) * 100)}%` }} />
      <span className="absolute -bottom-0.5 -top-0.5 left-1/2 w-0.5 rounded bg-neutral-100/70" />
    </div>
  );
}

/** Só no celular: quem está em dia, uma unidade por linha, com o essencial. Tocar abre os 30 dias dela. */
function ListaEmDia({ unidades }: { unidades: CardData[] }) {
  const emDia = unidades.filter((u) => u.instagramVinculado);
  const semInstagram = unidades.filter((u) => !u.instagramVinculado);
  return (
    <div className="mt-5 flex flex-col gap-3 sm:hidden">
      {emDia.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold text-neutral-300">Em dia ({emDia.length})</h2>
          <ul className="cartao-vidro overflow-hidden">
            {emDia.map((u) => (
              <li key={u.contaId} className="border-b border-white/[0.07] last:border-b-0">
                <Link href={`/estrategias/postagens/${u.contaId}`} className="flex min-h-[60px] items-center gap-3 px-4 py-2 active:bg-white/[0.06]">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold text-neutral-100">{u.clienteNome}</span>
                    <span className="block text-[13px] text-neutral-400">
                      {u.diasSemPostar === 0 ? <span className="text-ok">Postou hoje</span> : `Último post há ${u.diasSemPostar} ${u.diasSemPostar === 1 ? "dia" : "dias"}`}
                      {" · "}
                      {u.storiesHoje === 0 ? "sem story hoje" : `${u.storiesHoje} ${u.storiesHoje === 1 ? "story" : "stories"} hoje`}
                    </span>
                    {u.leituraAntiga && <span className="block text-xs text-warn">Posts lidos {quandoFoi(u.leituraAntiga)}</span>}
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-[15px] font-bold tabular-nums text-neutral-100">
                      {u.totalPostagens} {u.totalPostagens === 1 ? "post" : "posts"}
                    </span>
                    <span className={`block text-xs font-semibold ${u.comparativo ? CLASSE_COMPARATIVO_CURTO[u.comparativo] : ""}`}>
                      {u.comparativo ? ROTULO_COMPARATIVO_CURTO[u.comparativo] : ""}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {semInstagram.length > 0 && (
        <p className="cartao-vidro px-4 py-3.5 text-sm text-neutral-400">
          <strong className="text-neutral-200">{semInstagram.length} sem Instagram vinculado:</strong> {semInstagram.map((u) => u.clienteNome).join(", ")}.
        </p>
      )}
    </div>
  );
}

function CardUnidade({ unidade, mediaPosts, mediaStories }: { unidade: CardData; mediaPosts: number; mediaStories: number }) {
  const chave = estadoUnidade(unidade);
  const e = ESTADO[chave];
  const c = COR[e.cor];
  const Icone = e.Icone;
  const critico = chave === "critico" || chave === "sempost";
  const dias = unidade.diasSemPostar;

  const comPosts = unidade.instagramVinculado && !!unidade.comparativo && unidade.comparativo !== "sem_base";
  const comStories = unidade.instagramVinculado && unidade.storiesMediaDia !== null;
  const compStories = unidade.storiesComparativo && unidade.storiesComparativo !== "sem_base" ? unidade.storiesComparativo : null;
  const falado = [
    unidade.clienteNome,
    e.rotulo,
    unidade.ultimoPostEm ? (dias === 0 ? "postou hoje" : `${dias} dias sem postar`) : "",
    unidade.instagramVinculado ? `${unidade.totalPostagens} posts em 30 dias` : "",
    unidade.instagramVinculado ? `${unidade.storiesHoje} stories hoje` : "",
  ].filter(Boolean).join(", ");

  return (
    <Link
      href={`/estrategias/postagens/${unidade.contaId}`}
      aria-label={falado}
      className={`cartao-vidro group relative min-h-[88px] overflow-hidden p-4 pl-5 transition hover:border-accent/40 active:scale-[0.99] motion-reduce:transition-none ${PEDE_ATENCAO.has(chave) ? "block" : "hidden sm:block"} ${chave === "semInsta" ? "opacity-80" : ""} ${critico ? "border-danger/30" : ""}`}
    >
      <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 ${c.faixa}`} />
      {critico && <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-danger/[0.06]" />}

      <header className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-[15px] font-semibold leading-tight text-neutral-100">{unidade.clienteNome}</h2>
          {unidade.instagramUsername && (
            <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-neutral-400">
              <InstagramLogo size={13} className="shrink-0 text-neutral-500" aria-hidden="true" />@{unidade.instagramUsername}
            </p>
          )}
        </div>
        <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-bold ${c.selo}`}>
          <Icone size={14} weight="fill" aria-hidden="true" />
          {e.rotulo}
        </span>
      </header>
      {unidade.leituraAntiga && <p className="relative mt-1 text-xs text-warn">Posts lidos {quandoFoi(unidade.leituraAntiga)}</p>}

      {chave === "semInsta" && (
        <div className="relative mt-3 flex flex-col items-center gap-1.5 rounded-xl bg-white/[0.04] px-3 py-5 text-center">
          <InstagramLogo size={20} className="text-neutral-500" aria-hidden="true" />
          <p className="text-xs text-neutral-400">Instagram não vinculado</p>
        </div>
      )}

      {chave === "sempost" && (
        <div className="relative mt-3 rounded-xl bg-danger/10 px-3 py-3">
          <p className="text-sm font-semibold text-danger">Nenhum post encontrado</p>
        </div>
      )}

      {unidade.instagramVinculado && unidade.ultimoPostEm !== null && (
        <div className="relative mt-3 flex items-end justify-between gap-3 rounded-xl bg-white/[0.04] px-3 py-2.5">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wide text-neutral-500">Último post</p>
            <p className="text-sm font-semibold tabular-nums text-neutral-200">
              {formatarData(unidade.ultimoPostEm)} <span className="font-normal text-neutral-400">{formatarHora(unidade.ultimoPostEm)}</span>
            </p>
          </div>
          <p className={`text-right text-sm font-semibold ${c.num}`}>
            {dias === 0 ? "Hoje" : `${dias} ${dias === 1 ? "dia" : "dias"} sem postar`}
          </p>
        </div>
      )}

      {(comPosts || comStories) && (
        <div className={`relative mt-2 grid gap-2 ${comPosts && comStories ? "grid-cols-2" : "grid-cols-1"}`}>
          {comPosts && unidade.comparativo && (
            <section className="rounded-xl bg-white/[0.04] p-2.5" aria-label={`Posts em 30 dias: ${unidade.totalPostagens}`}>
              <p className="flex items-center justify-between gap-1 text-[11px] font-medium uppercase tracking-wide text-neutral-500">
                <span className="inline-flex items-center gap-1"><GridFour size={12} weight="bold" aria-hidden="true" />Posts 30d</span>
              </p>
              <p className="mt-1 text-lg font-bold leading-none tabular-nums text-neutral-100">
                {unidade.totalPostagens}
                <span className="ml-1 text-xs font-medium text-neutral-400">{unidade.totalPostagens === 1 ? "post" : "posts"}</span>
              </p>
              <p className={`mt-1 text-[11px] font-semibold ${CLASSE_COMPARATIVO_CURTO[unidade.comparativo]}`}>{ROTULO_COMPARATIVO_CURTO[unidade.comparativo]}</p>
              <BarraContraRede valor={unidade.totalPostagens} media={mediaPosts} cor={unidade.comparativo === "abaixo" ? COR.warn.barra : unidade.comparativo === "critico" ? COR.danger.barra : COR.ok.barra} />
            </section>
          )}
          {comStories && unidade.storiesMediaDia !== null && (
            <section
              className="rounded-xl bg-white/[0.04] p-2.5"
              aria-label={`Stories: média de ${formatarMediaStories(unidade.storiesMediaDia)} por dia e ${unidade.storiesMes} no mês`}
              title={`Média de ${unidade.storiesMediaDia.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} stories por dia e ${unidade.storiesMes} no total, contando só os dias em que já há coleta`}
            >
              <p className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wide text-neutral-500">
                <FilmStrip size={12} weight="bold" aria-hidden="true" />Stories
              </p>
              <p className="mt-1 text-lg font-bold leading-none tabular-nums text-neutral-100">
                {formatarMediaStories(unidade.storiesMediaDia)}
                <span className="ml-1 text-xs font-medium text-neutral-400">/dia</span>
              </p>
              <p className="mt-1 text-[11px] text-neutral-400">
                {unidade.storiesMes} no mês
                {compStories && <span className={`font-semibold ${CLASSE_COMPARATIVO_CURTO[compStories]}`}> · {ROTULO_COMPARATIVO_CURTO[compStories]}</span>}
              </p>
              <BarraContraRede valor={unidade.storiesMediaDia} media={mediaStories} cor="bg-accent-strong" />
            </section>
          )}
        </div>
      )}

      {unidade.instagramVinculado && (
        <div className="relative mt-2 flex min-h-11 items-center justify-between rounded-xl bg-white/[0.04] px-3">
          <span className={`inline-flex items-center gap-1.5 text-sm ${unidade.storiesHoje > 0 ? "font-semibold text-accent-strong" : "text-neutral-400"}`}>
            <CircleDashed size={16} weight="bold" aria-hidden="true" />
            Stories hoje
          </span>
          <span className={`text-base font-bold tabular-nums ${unidade.storiesHoje > 0 ? "text-neutral-100" : "text-neutral-500"}`}>
            {unidade.storiesHoje > 0 ? unidade.storiesHoje : "nenhum"}
          </span>
        </div>
      )}
    </Link>
  );
}


const COR_SEGMENTO: Record<ChaveEstado, { barra: string; rotulo: string }> = {
  hoje: { barra: "bg-ok", rotulo: "Em dia" },
  ok: { barra: "bg-ok", rotulo: "Em dia" },
  atencao: { barra: "bg-warn", rotulo: "Atenção" },
  critico: { barra: "bg-danger", rotulo: "Crítico" },
  sempost: { barra: "bg-danger/60", rotulo: "Nenhum post" },
  semInsta: { barra: "bg-neutral-500", rotulo: "Sem Instagram" },
};

/** Visão rápida das unidades: (1) como a rede está dividida por estado e (2) quantos posts cada
 * unidade fez em 30 dias, com a média da rede marcada. Só HTML e CSS, sem biblioteca de gráfico. */
function GraficoRadar({ unidades, mediaPosts }: { unidades: CardData[]; mediaPosts: number }) {
  if (unidades.length === 0) return null;
  const grupos = new Map<string, { qtd: number; barra: string }>();
  for (const u of unidades) {
    const c = COR_SEGMENTO[estadoUnidade(u)];
    const g = grupos.get(c.rotulo) ?? { qtd: 0, barra: c.barra };
    g.qtd += 1;
    grupos.set(c.rotulo, g);
  }
  const ordemRotulos = ["Em dia", "Atenção", "Crítico", "Nenhum post", "Sem Instagram"];
  const segmentos = ordemRotulos.filter((r) => grupos.has(r)).map((r) => ({ rotulo: r, ...grupos.get(r)! }));

  const comDados = unidades.filter((u) => u.instagramVinculado).sort((a, b) => b.totalPostagens - a.totalPostagens || a.clienteNome.localeCompare(b.clienteNome));
  const maximo = Math.max(1, ...comDados.map((u) => u.totalPostagens), mediaPosts);

  return (
    <section className="cartao-vidro mt-5 p-4" aria-labelledby="visao-radar">
      <h2 id="visao-radar" className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
        Visão da rede
      </h2>

      <div
        className="mt-3 flex h-3 w-full overflow-hidden rounded-full bg-white/10"
        role="img"
        aria-label={segmentos.map((s) => `${s.qtd} ${s.rotulo.toLowerCase()}`).join(", ")}
      >
        {segmentos.map((s) => (
          <span key={s.rotulo} className={s.barra} style={{ width: `${(s.qtd / unidades.length) * 100}%` }} />
        ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-300">
        {segmentos.map((s) => (
          <li key={s.rotulo} className="flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-full ${s.barra}`} aria-hidden="true" />
            <span className="font-semibold tabular-nums text-neutral-100">{s.qtd}</span> {s.rotulo}
          </li>
        ))}
      </ul>

      {comDados.length > 0 && (
        <>
          <p className="mt-5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
            <span>Posts em 30 dias</span>
            <span className="font-medium normal-case tracking-normal">| = média da rede ({mediaPosts.toLocaleString("pt-BR", { maximumFractionDigits: 1 })})</span>
          </p>
          <ul className="mt-2 flex flex-col gap-1.5">
            {comDados.map((u) => {
              const estado = estadoUnidade(u);
              return (
                <li key={u.contaId} className="flex items-center gap-2 text-xs">
                  <span className="w-24 shrink-0 truncate text-neutral-300 sm:w-32">{u.clienteNome}</span>
                  <span className="relative h-2.5 flex-1 rounded-full bg-white/10" aria-hidden="true">
                    <span className={`block h-full rounded-full ${COR_SEGMENTO[estado].barra}`} style={{ width: `${(u.totalPostagens / maximo) * 100}%` }} />
                    <span className="absolute -bottom-0.5 -top-0.5 w-0.5 rounded bg-neutral-100/70" style={{ left: `${(mediaPosts / maximo) * 100}%` }} />
                  </span>
                  <span className="w-6 shrink-0 text-right font-semibold tabular-nums text-neutral-100">{u.totalPostagens}</span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
