"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { CaretDown } from "@phosphor-icons/react";
import AvisoDeSaldo, { type SaldoDaConta } from "@/components/AvisoDeSaldo";
import Esqueleto from "@/components/Esqueleto";
import Janela from "@/components/Janela";
import ChaveDeMensagens, { useMostraMensagens } from "@/components/campanhas/ChaveDeMensagens";
import JanelaNotas from "@/components/campanhas/JanelaNotas";
import JanelaOrcamento from "@/components/campanhas/JanelaOrcamento";
import {
  emReais,
  juntarLeitura,
  periodoDaCampanha,
  quandoFoi,
  reais,
  statusDaCampanha,
  tipoDaCampanha,
  type GrupoDaLista,
} from "@/lib/campanhasExibicao";
import type { CampanhaDaLista, UltimaLista } from "@/lib/listaDeCampanhas";
import { custoDeCada } from "@/lib/mensagensECliques";

interface Vista {
  campanhas: CampanhaDaLista[];
  proximoCursor: string | null;
  gastoMesReais: number | null;
  /** Quando esta lista foi lida na Meta. */
  em: number;
}

/** A última lista ao vivo de cada conta nesta aba do navegador: voltar pra tela mostra tudo na hora, com
 * gasto e foto. Só é escrita depois de uma resposta no navegador, nunca no servidor. */
const vistas = new Map<string, Vista>();
/** O que foi mudado por aqui. Uma leitura que começou antes da mudança ainda traz o valor velho: a mudança ganha. */
const mudancas = new Map<string, { campos: Partial<CampanhaDaLista>; em: number }>();

function comeco(contaId: string, ultima: UltimaLista): Vista {
  const guardadaEm = ultima.lidaEm ? Date.parse(ultima.lidaEm) : 0;
  const vista = vistas.get(contaId);
  if (vista && vista.em >= guardadaEm) {
    // Criada pelo app depois daquela leitura: já está na lista guardada, e ainda não nesta.
    const tem = new Set(vista.campanhas.map((c) => c.id));
    return { ...vista, campanhas: [...ultima.campanhas.filter((c) => !tem.has(c.id)), ...vista.campanhas] };
  }
  return { campanhas: ultima.campanhas, proximoCursor: null, gastoMesReais: null, em: guardadaEm };
}

/** `ligar` fica decidido no toque: se a leitura ao vivo mudar a campanha com a janela aberta, o "Pausar" que
 * a pessoa está lendo não vira "Ativar" debaixo do dedo. */
type JanelaAberta = { tipo: "status"; id: string; ligar: boolean } | { tipo: "orcamento" | "notas"; id: string } | null;

/** As campanhas de UMA conta de anúncio. Abre com a última lista que o app já tinha e troca pela leitura
 * ao vivo da Meta quando ela chega. O que está no ar (ou com problema) vem primeiro; pausadas e
 * encerradas ficam recolhidas. Pausar, ativar ou mudar o valor troca só aquela linha. */
export default function ListaDeCampanhas({
  contaId,
  ultima,
  semSaldo: saldoZerado,
}: {
  contaId: string;
  ultima: UltimaLista;
  /** Conta pré-paga sem fundos: campanhas "ativas" na Meta não estão entregando. null = tem saldo. */
  semSaldo: SaldoDaConta | null;
}) {
  const semSaldo = saldoZerado !== null;
  const [vista, setVista] = useState<Vista>(() => comeco(contaId, ultima));
  const [atualizando, setAtualizando] = useState(true);
  const [carregandoMais, setCarregandoMais] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [janela, setJanela] = useState<JanelaAberta>(null);
  /** Campanhas com uma mudança a caminho da Meta, e o status pedido (null = é o valor que está mudando). */
  const [aplicando, setAplicando] = useState<ReadonlyMap<string, string | null>>(new Map());
  const [falhas, setFalhas] = useState<ReadonlyMap<string, string>>(new Map());
  const [abertos, setAbertos] = useState<ReadonlySet<GrupoDaLista>>(new Set());
  // Mexidas nesta visita ficam onde estão: a que a pessoa acabou de pausar não some pra dentro das pausadas.
  const [mexidas, setMexidas] = useState<ReadonlyMap<string, GrupoDaLista>>(new Map());

  const [comMensagens] = useMostraMensagens();

  const naTela = useRef(vista);
  const leitura = useRef(0);

  function mostrar(proxima: (atual: Vista) => Vista) {
    naTela.current = proxima(naTela.current);
    vistas.set(contaId, naTela.current);
    setVista(naTela.current);
  }

  function comMudancas(lidas: CampanhaDaLista[], comecouEm: number): CampanhaDaLista[] {
    return lidas.map((c) => {
      const m = mudancas.get(c.id);
      return m && m.em > comecouEm ? { ...c, ...m.campos } : c;
    });
  }

  async function ler(depoisDe?: string) {
    const comecouEm = Date.now();
    const r = await fetch(`/api/campanhas/status?contaId=${contaId}${depoisDe ? `&after=${encodeURIComponent(depoisDe)}` : ""}`);
    const corpo = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(corpo.erro || "A Meta não respondeu.");
    return {
      campanhas: comMudancas((corpo.campanhas ?? []) as CampanhaDaLista[], comecouEm),
      proximoCursor: (corpo.proximoCursor ?? null) as string | null,
      gastoMesReais: (corpo.gastoMesTotalReais ?? null) as number | null,
      em: Date.parse(corpo.lidaEm) || Date.now(),
    };
  }

  async function atualizar() {
    const minha = ++leitura.current;
    setAtualizando(true);
    setErro(null);
    try {
      const lida = await ler();
      if (minha !== leitura.current) return;
      setFalhas(new Map()); // a lista agora mostra como cada campanha está de verdade
      mostrar((atual) => ({
        ...lida,
        campanhas: juntarLeitura(lida.campanhas, atual.campanhas, lida.proximoCursor !== null),
      }));
    } catch (e) {
      if (minha === leitura.current) setErro(e instanceof TypeError ? "Sem conexão com a internet." : (e as Error).message);
    } finally {
      if (minha === leitura.current) setAtualizando(false);
    }
  }

  async function carregarMais() {
    if (!vista.proximoCursor) return;
    setCarregandoMais(true);
    setErro(null);
    try {
      const lida = await ler(vista.proximoCursor);
      const vieram = new Set(lida.campanhas.map((c) => c.id));
      mostrar((atual) => ({
        ...atual,
        proximoCursor: lida.proximoCursor,
        campanhas: [...atual.campanhas.filter((c) => !vieram.has(c.id)), ...lida.campanhas],
      }));
    } catch (e) {
      setErro(e instanceof TypeError ? "Sem conexão com a internet." : (e as Error).message);
    } finally {
      setCarregandoMais(false);
    }
  }

  useEffect(() => {
    atualizar();
    return () => {
      leitura.current++; // saiu da tela: uma resposta atrasada não mexe mais aqui
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contaId]);

  /** Aplica na Meta e troca só esta linha. Devolve a mensagem de erro, ou null quando deu certo. */
  async function aplicar(campanha: CampanhaDaLista, corpo: Record<string, unknown>, esperado: Partial<CampanhaDaLista>) {
    setAplicando((m) => new Map(m).set(campanha.id, esperado.effective_status ?? null));
    setFalhas((f) => {
      const n = new Map(f);
      n.delete(campanha.id);
      return n;
    });
    try {
      const r = await fetch("/api/campanhas/acao", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...corpo, contaId }),
      });
      const resposta = await r.json().catch(() => ({}));
      if (!r.ok) {
        if (resposta.erro) return resposta.erro as string;
        throw new Error("sem resposta"); // tempo esgotado no meio: a Meta pode ter aceitado
      }
      const campos: Partial<CampanhaDaLista> = { ...esperado, ...(resposta.campanha ?? {}) };
      mudancas.set(campanha.id, { campos, em: Date.now() });
      setMexidas((m) => (m.has(campanha.id) ? m : new Map(m).set(campanha.id, statusDaCampanha(campanha).grupo)));
      mostrar((atual) => ({ ...atual, campanhas: atual.campanhas.map((c) => (c.id === campanha.id ? { ...c, ...campos } : c)) }));
      return null;
    } catch {
      atualizar(); // relê a lista pra mostrar se valeu ou não
      return "A conexão falhou e não sei se a mudança valeu. Confira antes de tentar de novo.";
    } finally {
      setAplicando((m) => {
        const n = new Map(m);
        n.delete(campanha.id);
        return n;
      });
    }
  }

  async function trocarStatus(campanha: CampanhaDaLista, ligar: boolean) {
    setJanela(null);
    const status = ligar ? "ACTIVE" : "PAUSED";
    const falha = await aplicar(campanha, { acao: ligar ? "ativar" : "pausar", campaignId: campanha.id }, { status, effective_status: status });
    if (falha) setFalhas((f) => new Map(f).set(campanha.id, falha));
  }

  const { campanhas } = vista;
  const grupoDe = (c: CampanhaDaLista) => mexidas.get(c.id) ?? statusDaCampanha(c).grupo;
  const doGrupo = (g: GrupoDaLista) => campanhas.filter((c) => grupoDe(c) === g);
  const noAr = doGrupo("noAr");
  const ativasNaMeta = campanhas.filter((c) => statusDaCampanha(c).rotulo === "Ativa");
  // Sem saldo, "ativa" na Meta não entrega nada: não conta como no ar nem como valor rodando.
  const ativas = semSaldo ? [] : ativasNaMeta;
  const porDia = ativas.reduce((total, c) => total + (c.orcamentoDiarioCentavos ?? 0), 0);
  const faltaValor = ativas.some((c) => c.guardada && !c.orcamentoDiarioCentavos);
  const nadaAinda = campanhas.length === 0 && vista.em === 0;
  const gastoMes =
    vista.gastoMesReais !== null ? emReais(vista.gastoMesReais) : ultima.gastoMesCentavos !== null ? reais(ultima.gastoMesCentavos) : null;
  const espera = atualizando ? "…" : "—";
  const aberta = janela ? campanhas.find((c) => c.id === janela.id) ?? null : null;

  const comuns = {
    comMensagens,
    semSaldo,
    atualizando,
    aplicando,
    falhas,
    aoTocarChave: (c: CampanhaDaLista) => setJanela({ tipo: "status", id: c.id, ligar: c.effective_status !== "ACTIVE" }),
    aoMudarValor: (c: CampanhaDaLista) => setJanela({ tipo: "orcamento", id: c.id }),
    aoAbrirNotas: (c: CampanhaDaLista) => setJanela({ tipo: "notas", id: c.id }),
  };

  return (
    <div className="flex flex-col gap-4">
      {saldoZerado && ativasNaMeta.length > 0 && (
        <AvisoDeSaldo
          saldo={saldoZerado}
          titulo={`Sem saldo, ${ativasNaMeta.length === 1 ? "1 campanha parada" : `${ativasNaMeta.length} campanhas paradas`}`}
          detalhe={
            ativasNaMeta.length === 1
              ? "Ela aparece como ativa na Meta, mas não está sendo entregue. Quando a recarga cair, volta sozinha."
              : "Elas aparecem como ativas na Meta, mas não estão sendo entregues. Quando a recarga cair, voltam sozinhas."
          }
        />
      )}

      <div className="cartao-vidro divide-y divide-white/[0.07] px-4">
        <dl className="grid grid-cols-[0.8fr_1fr_1.1fr] gap-2 py-3">
          <Numero
            rotulo="No ar"
            valor={nadaAinda ? espera : String(ativas.length)}
            detalhe={semSaldo && ativasNaMeta.length > 0 ? `${ativasNaMeta.length} sem saldo` : undefined}
          />
          <Numero rotulo="Por dia" valor={nadaAinda || (faltaValor && atualizando) ? espera : porDia > 0 ? reais(porDia) : "—"} />
          <Numero rotulo="No mês" valor={gastoMes ?? espera} />
        </dl>
        <ChaveDeMensagens className="min-h-[52px] py-2" />
      </div>

      {erro ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger/30 bg-danger/10 px-4 py-3">
          <p className="min-w-0 flex-1 text-sm text-danger">
            <span className="font-semibold">Não consegui atualizar com a Meta.</span> {/[.!?]$/.test(erro) ? erro : `${erro}.`}
            {campanhas.length > 0 && vista.em > 0 && ` Esta é a lista de ${quandoFoi(new Date(vista.em).toISOString())}.`}
          </p>
          <button
            type="button"
            onClick={atualizar}
            className="h-11 shrink-0 rounded-xl border border-white/14 bg-white/[0.06] px-4 text-sm font-semibold text-neutral-100"
          >
            Tentar de novo
          </button>
        </div>
      ) : (
        <p aria-live="polite" className="text-[13px] text-neutral-500">
          {!atualizando
            ? `Atualizado ${quandoFoi(new Date(vista.em).toISOString()).replace("hoje ", "")}`
            : vista.em > 0
              ? `Lista de ${quandoFoi(new Date(vista.em).toISOString())}. Atualizando com a Meta…`
              : "Buscando na Meta…"}
        </p>
      )}

      {noAr.length > 0 ? (
        <Campanhas {...comuns} campanhas={noAr} />
      ) : nadaAinda && atualizando ? (
        <Esqueleto alturas={[190, 190]} />
      ) : (
        !erro && <p className="cartao-vidro px-5 py-6 text-center text-sm text-neutral-400">Nenhuma campanha no ar nesta conta.</p>
      )}

      {(["pausada", "encerrada"] as const).map((g) => {
        const lista = doGrupo(g);
        if (lista.length === 0) return null;
        const aberto = abertos.has(g);
        const nome = g === "pausada" ? (lista.length === 1 ? "pausada" : "pausadas") : lista.length === 1 ? "encerrada" : "encerradas";
        return (
          <section key={g} className="flex flex-col gap-3">
            <button
              type="button"
              aria-expanded={aberto}
              onClick={() =>
                setAbertos((a) => {
                  const n = new Set(a);
                  if (!n.delete(g)) n.add(g);
                  return n;
                })
              }
              className="cartao-vidro flex min-h-[52px] items-center justify-between gap-3 px-4 py-3 text-left"
            >
              <span className="text-[15px] font-semibold text-neutral-100">
                {lista.length} {nome}
              </span>
              <span className="flex items-center gap-1.5 text-[13px] font-semibold text-accent-strong">
                {aberto ? "Esconder" : "Mostrar"}
                <CaretDown size={14} weight="bold" className={`transition motion-reduce:transition-none ${aberto ? "rotate-180" : ""}`} />
              </span>
            </button>
            {aberto && <Campanhas {...comuns} campanhas={lista} />}
          </section>
        );
      })}

      {vista.proximoCursor && (
        <button
          type="button"
          onClick={carregarMais}
          disabled={carregandoMais || atualizando}
          className="h-11 self-start rounded-xl border border-white/14 bg-white/[0.06] px-4 text-sm font-semibold text-neutral-200 disabled:opacity-40"
        >
          {carregandoMais ? "Carregando…" : "Carregar campanhas mais antigas"}
        </button>
      )}

      {aberta && janela?.tipo === "status" && (
        <JanelaDeStatus
          campanha={aberta}
          ligar={janela.ligar}
          semSaldo={semSaldo}
          onFechar={() => setJanela(null)}
          onConfirmar={() => trocarStatus(aberta, janela.ligar)}
        />
      )}
      {aberta && janela?.tipo === "orcamento" && (
        <JanelaOrcamento
          campanha={aberta}
          atualizando={atualizando}
          onFechar={() => setJanela(null)}
          onSalvar={async (conjuntoId, tipo, valorCentavos) => {
            const falha = await aplicar(
              aberta,
              { acao: "orcamento", adsetId: conjuntoId, tipo, valorCentavos },
              tipo === "diario" ? { orcamentoDiarioCentavos: valorCentavos } : { orcamentoVitalicioCentavos: valorCentavos }
            );
            if (!falha) setJanela(null);
            return falha;
          }}
        />
      )}
      {aberta && janela?.tipo === "notas" && <JanelaNotas campanha={aberta} onFechar={() => setJanela(null)} />}
    </div>
  );
}

function Numero({ rotulo, valor, detalhe }: { rotulo: string; valor: string; detalhe?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-neutral-500">{rotulo}</dt>
      <dd className="mt-0.5 text-[17px] font-bold tabular-nums text-neutral-100 sm:text-lg">{valor}</dd>
      {detalhe && <dd className="text-xs font-semibold text-danger">{detalhe}</dd>}
    </div>
  );
}

/** Mexe com anúncio no ar (e com dinheiro): confirma antes, dizendo o que acontece. */
function JanelaDeStatus({
  campanha,
  ligar,
  semSaldo,
  onFechar,
  onConfirmar,
}: {
  campanha: CampanhaDaLista;
  ligar: boolean;
  semSaldo: boolean;
  onFechar: () => void;
  onConfirmar: () => void;
}) {
  const valor = campanha.orcamentoDiarioCentavos
    ? `Volta a gastar até ${reais(campanha.orcamentoDiarioCentavos)} por dia.`
    : "Volta a gastar o orçamento dela.";
  return (
    <Janela titulo={ligar ? "Ativar esta campanha?" : "Pausar esta campanha?"} onFechar={onFechar}>
      <p className="mt-1 text-sm font-semibold text-neutral-200">{campanha.name}</p>
      <p className="mt-2 text-sm text-neutral-400">
        {ligar
          ? `${valor}${semSaldo ? " A conta está sem saldo: ela só roda depois da recarga." : ""}`
          : "Ela para de rodar agora, também no Gerenciador de Anúncios. Dá para ativar de novo quando quiser."}
      </p>
      <div className="mt-5 grid grid-cols-2 gap-3">
        <button type="button" onClick={onFechar} className="h-12 rounded-xl border border-white/14 bg-white/[0.06] text-[15px] font-semibold text-neutral-200">
          Cancelar
        </button>
        <button
          type="button"
          onClick={onConfirmar}
          className="h-12 rounded-xl bg-accent text-[15px] font-semibold text-on-accent hover:bg-accent-strong"
        >
          {ligar ? "Ativar" : "Pausar"}
        </button>
      </div>
    </Janela>
  );
}

interface PropsDaLista {
  campanhas: CampanhaDaLista[];
  /** Mostra as mensagens e os cliques de cada campanha. */
  comMensagens: boolean;
  semSaldo: boolean;
  atualizando: boolean;
  aplicando: ReadonlyMap<string, string | null>;
  falhas: ReadonlyMap<string, string>;
  aoTocarChave: (c: CampanhaDaLista) => void;
  aoMudarValor: (c: CampanhaDaLista) => void;
  aoAbrirNotas: (c: CampanhaDaLista) => void;
}

/** O que a linha mostra, igual no celular e no computador. */
function partes(c: CampanhaDaLista, p: PropsDaLista) {
  const status = statusDaCampanha(c);
  const espera = c.guardada && p.atualizando ? "…" : "—";
  const gasto = c.spendTotal !== null ? Number(c.spendTotal) : null;
  const resultado = (rotulo: string, quantos: number | null) => {
    const cada = custoDeCada(gasto, quantos);
    return { rotulo, quantos: quantos === null ? espera : quantos.toLocaleString("pt-BR"), cada: cada === null ? null : `${emReais(cada)} cada` };
  };
  return {
    status,
    // Desde o começo da campanha, como o "Gasto total": é dele que sai o custo de cada um.
    resultados: p.comMensagens ? [resultado("Mensagens", c.conversas), resultado("Cliques no link", c.cliques)] : [],
    // A chave já vai para o lado pedido; se a Meta recusar, ela volta e a linha diz por quê.
    ativa: (p.aplicando.get(c.id) ?? c.effective_status) === "ACTIVE",
    aplicando: p.aplicando.has(c.id),
    falha: p.falhas.get(c.id),
    paradaSemSaldo: p.semSaldo && status.rotulo === "Ativa",
    periodo: periodoDaCampanha(c),
    valor: c.orcamentoDiarioCentavos ? reais(c.orcamentoDiarioCentavos) : c.orcamentoVitalicioCentavos ? reais(c.orcamentoVitalicioCentavos) : espera,
    total: !c.orcamentoDiarioCentavos && !!c.orcamentoVitalicioCentavos,
    // Enquanto o valor não chega não dá pra saber se ele é por dia ou total.
    sabeValor: !!(c.orcamentoDiarioCentavos || c.orcamentoVitalicioCentavos) || !c.guardada,
    gastoMes: c.gastoMesReais !== null ? emReais(c.gastoMesReais) : espera,
    gastoTotal: gasto !== null ? emReais(gasto) : espera,
    esperandoFoto: !!c.guardada && p.atualizando,
  };
}

function Foto({ c, esperando }: { c: CampanhaDaLista; esperando: boolean }) {
  if (c.criativo?.thumbnailUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={c.criativo.thumbnailUrl}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        className="h-12 w-12 shrink-0 rounded-lg border border-white/10 object-cover"
      />
    );
  }
  return esperando ? (
    <span aria-hidden="true" className="h-12 w-12 shrink-0 animate-pulse rounded-lg bg-white/[0.08] motion-reduce:animate-none" />
  ) : null;
}

function Chave({ c, ligada, ocupada, aoTocar }: { c: CampanhaDaLista; ligada: boolean; ocupada: boolean; aoTocar: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligada}
      aria-label={ligada ? `Pausar ${c.name}` : `Ativar ${c.name}`}
      onClick={aoTocar}
      disabled={ocupada}
      className={`relative h-8 w-14 shrink-0 rounded-full transition-colors disabled:opacity-50 sm:h-6 sm:w-11 ${ligada ? "bg-ok" : "bg-white/20"}`}
    >
      <span
        className={`absolute top-1 h-6 w-6 rounded-full bg-on-accent shadow transition-all sm:top-0.5 sm:h-5 sm:w-5 ${
          ligada ? "left-[28px] sm:left-[22px]" : "left-1 sm:left-0.5"
        }`}
      />
    </button>
  );
}

const Selo = ({ cor, children }: { cor: string; children: ReactNode }) => (
  <span className={`inline-block shrink-0 rounded-2xl px-2.5 py-1 text-xs font-semibold ${cor}`}>{children}</span>
);

const BOTAO = "min-h-[40px] rounded-full border border-white/10 bg-white/[0.06] px-3.5 text-[13px] font-semibold disabled:opacity-40";

function Campanhas(p: PropsDaLista) {
  // Com mensagens e cliques são duas colunas a mais: o espaço entre elas encolhe para caber na unidade.
  const celula = `${p.comMensagens ? "px-2.5" : "px-3"} py-3 first:pl-4 last:pr-4`;
  return (
    <div className="cartao-vidro overflow-hidden">
      {/* Celular: uma ficha por campanha, sem rolagem lateral. */}
      <ul className="divide-y divide-white/5 sm:hidden">
        {p.campanhas.map((c) => {
          const x = partes(c, p);
          return (
            <li key={c.id} className="p-4">
              {/* Etiqueta comprida ("Com problema (pagamento)") desce em vez de espremer o nome. */}
              <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
                <Foto c={c} esperando={x.esperandoFoto} />
                <div className="min-w-[140px] flex-1">
                  <p className="text-[15px] font-semibold leading-snug text-neutral-100">{c.name}</p>
                  <p className="mt-0.5 text-xs text-neutral-400">
                    {tipoDaCampanha(c)}
                    {x.periodo ? ` · ${x.periodo}` : ""}
                  </p>
                  {c.criativo?.legenda && <p className="mt-0.5 truncate text-xs text-neutral-500">“{c.criativo.legenda}”</p>}
                </div>
                {x.status.clicavel ? (
                  <Chave c={c} ligada={x.ativa} ocupada={x.aplicando} aoTocar={() => p.aoTocarChave(c)} />
                ) : (
                  <Selo cor={x.status.cor}>{x.status.rotulo}</Selo>
                )}
              </div>
              {x.status.clicavel && (
                <p className={`mt-1.5 text-xs font-semibold ${x.paradaSemSaldo ? "text-danger" : x.ativa ? "text-ok" : "text-neutral-400"}`}>
                  {x.aplicando ? "Aplicando…" : x.paradaSemSaldo ? "Parada: sem saldo" : x.status.rotulo}
                </p>
              )}
              {x.falha && (
                <p role="alert" className="mt-1.5 text-[13px] text-danger">
                  {x.falha}
                </p>
              )}
              <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-white/10 pt-3 text-sm">
                <div>
                  <dt className="text-xs text-neutral-500">{x.total ? "Valor total" : "Por dia"}</dt>
                  <dd className="font-semibold text-neutral-100">{x.valor}</dd>
                </div>
                <div>
                  <dt className="text-xs text-neutral-500">Gasto no mês</dt>
                  <dd className="font-semibold text-neutral-100">{x.gastoMes}</dd>
                </div>
                <div>
                  <dt className="text-xs text-neutral-500">Gasto total</dt>
                  <dd className="font-semibold text-neutral-300">{x.gastoTotal}</dd>
                </div>
                {x.resultados.map((r) => (
                  <div key={r.rotulo}>
                    <dt className="text-xs text-neutral-500">{r.rotulo}</dt>
                    <dd className="font-semibold text-neutral-100">{r.quantos}</dd>
                    {r.cada && <dd className="text-xs text-neutral-500">{r.cada}</dd>}
                  </div>
                ))}
              </dl>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => p.aoMudarValor(c)} disabled={x.aplicando || !x.sabeValor} className={`${BOTAO} text-accent-strong`}>
                  Orçamento
                </button>
                <button type="button" onClick={() => p.aoAbrirNotas(c)} className={`${BOTAO} text-neutral-200`}>
                  Notas
                </button>
                {c.local && (
                  <Link href={`/campanhas/duplicar/${c.local.id}`} className={`${BOTAO} inline-flex items-center text-neutral-200`}>
                    Duplicar
                  </Link>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {/* Computador: cabe inteira também dentro da unidade, que é mais estreita. */}
      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-white/10 text-xs uppercase tracking-wide text-neutral-500">
              <th className={`${celula} w-full font-medium`}>Campanha</th>
              <th className={`${celula} font-medium`}>Status</th>
              <th className={`${celula} font-medium`}>Orçamento</th>
              <th className={`${celula} whitespace-nowrap font-medium`}>Gasto no mês</th>
              {p.comMensagens && (
                <>
                  <th className={`${celula} font-medium`}>Mensagens</th>
                  <th className={`${celula} font-medium`}>Cliques</th>
                </>
              )}
              <th className={`${celula} font-medium`}>
                <span className="sr-only">Ações</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {p.campanhas.map((c) => {
              const x = partes(c, p);
              const temValor = x.valor !== "…" && x.valor !== "—";
              return (
                <tr key={c.id}>
                  <td className={celula}>
                    <div className="flex items-center gap-3">
                      <Foto c={c} esperando={x.esperandoFoto} />
                      <div className="min-w-[120px]">
                        <p className="font-medium text-neutral-100">{c.name}</p>
                        {c.criativo?.legenda && <p className="mt-0.5 w-0 min-w-full truncate text-xs text-neutral-400">“{c.criativo.legenda}”</p>}
                        <p className="mt-0.5 text-xs text-neutral-500">
                          {tipoDaCampanha(c)}
                          {x.periodo ? ` · ${x.periodo}` : ""}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className={celula}>
                    {x.status.clicavel ? (
                      <div className={p.comMensagens ? "flex min-w-[106px] flex-col items-start gap-1.5" : "flex items-center gap-2.5"}>
                        <Chave c={c} ligada={x.ativa} ocupada={x.aplicando} aoTocar={() => p.aoTocarChave(c)} />
                        <span
                          className={`min-w-[72px] text-xs font-semibold ${x.paradaSemSaldo ? "text-danger" : x.ativa ? "text-ok" : "text-neutral-400"}`}
                        >
                          {x.aplicando ? "Aplicando…" : x.paradaSemSaldo ? "Parada: sem saldo" : x.status.rotulo}
                        </span>
                      </div>
                    ) : (
                      <div className="min-w-[106px]">
                        <Selo cor={x.status.cor}>{x.status.rotulo}</Selo>
                      </div>
                    )}
                    {x.falha && (
                      <p role="alert" className="mt-1 min-w-[106px] max-w-[220px] text-xs text-danger">
                        {x.falha}
                      </p>
                    )}
                  </td>
                  <td className={`${celula} whitespace-nowrap`}>
                    <p className="text-neutral-200">
                      {x.valor}
                      {temValor && <span className="text-xs text-neutral-500">{x.total ? " no total" : " por dia"}</span>}
                    </p>
                    <button
                      type="button"
                      onClick={() => p.aoMudarValor(c)}
                      disabled={x.aplicando || !x.sabeValor}
                      aria-label={`Mudar o orçamento de ${c.name}`}
                      className="mt-0.5 text-xs font-medium text-accent-strong hover:underline disabled:opacity-40"
                    >
                      Mudar
                    </button>
                  </td>
                  <td className={`${celula} whitespace-nowrap`}>
                    <p className="text-neutral-200">{x.gastoMes}</p>
                    <p className="mt-0.5 text-xs text-neutral-500">{x.gastoTotal} no total</p>
                  </td>
                  {x.resultados.map((r) => (
                    <td key={r.rotulo} className={`${celula} whitespace-nowrap`}>
                      <p className="text-neutral-200">{r.quantos}</p>
                      {r.cada && <p className="mt-0.5 text-xs text-neutral-500">{r.cada}</p>}
                    </td>
                  ))}
                  <td className={`${celula} text-right`}>
                    <div className={`flex justify-end ${p.comMensagens ? "flex-col items-end gap-1" : "gap-3"}`}>
                      <button
                        type="button"
                        onClick={() => p.aoAbrirNotas(c)}
                        className="text-xs font-medium text-neutral-400 hover:text-neutral-200 hover:underline"
                      >
                        Notas
                      </button>
                      {c.local && (
                        <Link
                          href={`/campanhas/duplicar/${c.local.id}`}
                          className="text-xs font-medium text-neutral-400 hover:text-neutral-200 hover:underline"
                        >
                          Duplicar
                        </Link>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
