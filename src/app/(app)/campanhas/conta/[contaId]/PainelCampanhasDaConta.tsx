"use client";

import { useEffect, useMemo, useState } from "react";
import { reaisDigitadosParaCentavos } from "@/lib/valorEmReais";
import Link from "next/link";
import { NotePencil, TestTube, X } from "@phosphor-icons/react";

interface Campanha {
  id: string;
  name: string;
  status: string;
  effective_status: string;
  objective: string;
  daily_budget?: string;
  lifetime_budget?: string;
  /** Gasto total acumulado da campanha (date_preset "maximum" na Meta) — o que a coluna "Gasto"
   * mostra, e também o que decide o que é "relevante" por padrão (ver campanhasRelevantes abaixo). */
  spendTotal: string;
  /** Gasto do mês corrente (em reais), só desta campanha. */
  gastoMesReais: number;
  /** Orçamento real da campanha (soma dos conjuntos de anúncios), em centavos — ver /api/campanhas/status. */
  orcamentoDiarioCentavos: number | null;
  orcamentoVitalicioCentavos: number | null;
  start_time?: string;
  stop_time?: string;
  criativo?: { thumbnailUrl: string | null; legenda: string | null } | null;
  local: {
    id: string;
    meta_adset_id: string | null;
    tipo_modelo: string;
    meta_ad_ids: string[] | null;
  } | null;
}

const NOME_OBJETIVO: Record<string, string> = {
  OUTCOME_ENGAGEMENT: "Engajamento",
  OUTCOME_AWARENESS: "Alcance",
  OUTCOME_LEADS: "Cadastros",
  OUTCOME_TRAFFIC: "Tráfego",
  OUTCOME_SALES: "Vendas",
  OUTCOME_APP_PROMOTION: "App",
};

const NOME_MODELO: Record<string, string> = {
  engajamento: "Engajamento",
  alcance: "Alcance",
  formulario: "Formulário",
  visita_perfil: "Visita ao perfil",
  cliques_link: "Cliques no link",
  mensagens_whatsapp: "Mensagens no WhatsApp",
};

/** Rótulo + cor de cada effective_status que a Meta devolve — bem mais que só ativa/pausada: uma
 * campanha pode estar esperando aprovação, ter sido reprovada, ou estar com problema de pagamento
 * (a Meta não distingue "sem saldo" das outras causas num status próprio, então cai aqui também).
 * "Ativa"/"Pausada" são as únicas clicáveis (viram o botão de pausar/ativar) — o resto só muda
 * direto no Gerenciador de Anúncios, então aparece como selo, não botão. */
const STATUS_INFO: Record<string, { rotulo: string; cor: string }> = {
  ACTIVE: { rotulo: "Ativa", cor: "bg-ok/15 text-ok" },
  PAUSED: { rotulo: "Pausada", cor: "bg-white/[0.06] text-neutral-400" },
  CAMPAIGN_PAUSED: { rotulo: "Pausada", cor: "bg-white/[0.06] text-neutral-400" },
  ARCHIVED: { rotulo: "Arquivada", cor: "bg-white/[0.06] text-neutral-500" },
  DELETED: { rotulo: "Excluída", cor: "bg-white/[0.06] text-neutral-500" },
  PENDING_REVIEW: { rotulo: "Em análise", cor: "bg-amber-500/15 text-warn" },
  IN_PROCESS: { rotulo: "Processando", cor: "bg-amber-500/15 text-warn" },
  PREAPPROVED: { rotulo: "Pré-aprovada", cor: "bg-amber-500/15 text-warn" },
  DISAPPROVED: { rotulo: "Reprovada", cor: "bg-danger/15 text-danger" },
  PENDING_BILLING_INFO: { rotulo: "Falta pagamento", cor: "bg-danger/15 text-danger" },
  WITH_ISSUES: { rotulo: "Com problema (pagamento)", cor: "bg-danger/15 text-danger" },
  ADSET_PAUSED: { rotulo: "Pausada", cor: "bg-white/[0.06] text-neutral-400" },
};

/** Rótulo real de exibição — cobre o caso que a Meta não distingue num status próprio: campanha
 * com data de término no passado continua aparecendo como "Pausada" ou até "Ativa" no
 * effective_status, então aqui checa o stop_time direto pra mostrar "Encerrada (prazo)" em vez de
 * confundir com uma pausa manual. */
function statusExibicao(campanha: Campanha): { rotulo: string; cor: string; clicavel: boolean } {
  const prazoEncerrado = campanha.stop_time ? new Date(campanha.stop_time).getTime() < Date.now() : false;
  // Prazo vencido manda mesmo quando a Meta ainda devolve effective_status "ACTIVE" — foi
  // exatamente esse o caso relatado (campanha com fim em 15/09 aparecendo como "Ativa" em 23/09):
  // a condição anterior excluía justo esse caso (`!== "ACTIVE"`), invertida por engano.
  if (prazoEncerrado) {
    return { rotulo: "Encerrada (prazo)", cor: "bg-white/[0.06] text-neutral-500", clicavel: false };
  }
  const info = STATUS_INFO[campanha.effective_status] ?? {
    rotulo: campanha.effective_status,
    cor: "bg-white/[0.06] text-neutral-400",
  };
  const clicavel = campanha.effective_status === "ACTIVE" || campanha.effective_status === "PAUSED";
  return { ...info, clicavel };
}

function formatarPeriodo(campanha: Campanha): string {
  const formato = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });
  const inicio = campanha.start_time ? formato(campanha.start_time) : null;
  const fim = campanha.stop_time ? formato(campanha.stop_time) : null;
  if (!inicio) return "";
  return fim ? `${inicio} – ${fim}` : `Desde ${inicio}, sem data de término`;
}

const formatoReal = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** O `spend` dos insights da Meta já vem em REAIS ("14.00" = R$ 14,00) — diferente dos orçamentos,
 * que vêm em centavos. Tratar o gasto como centavos mostrava R$ 0,14 pra uma campanha que gastou
 * R$ 14 (relatado em 30/09/2026). */
function formatarGasto(reaisTexto?: string): string {
  const valor = Number(reaisTexto ?? 0);
  return formatoReal.format(Number.isFinite(valor) ? valor : 0);
}

function formatarCentavos(centavos: number): string {
  return formatoReal.format(centavos / 100);
}

/** "R$ 30,00/dia" (orçamento diário) ou "R$ 200,00 no total" (vitalício); "—" só quando a Meta não
 * devolveu orçamento nenhum, nem no conjunto nem na campanha. */
function formatarOrcamento(campanha: Campanha): { valor: string; tipo: string } {
  if (campanha.orcamentoDiarioCentavos) {
    return { valor: formatarCentavos(campanha.orcamentoDiarioCentavos), tipo: "por dia" };
  }
  if (campanha.orcamentoVitalicioCentavos) {
    return { valor: formatarCentavos(campanha.orcamentoVitalicioCentavos), tipo: "no total" };
  }
  return { valor: "—", tipo: "" };
}

/** Campanhas de UMA conta só (a escolha de qual conta acontece antes, em /campanhas) — a coluna
 * "Gasto" mostra o total acumulado da campanha (vida inteira). Por padrão só aparece o que está
 * ativo, teve QUALQUER gasto (mesmo antigo) ou está num estado de problema/espera (ver
 * campanhasRelevantes) — usa o mesmo gasto lifetime da coluna "Gasto" pra decidir isso, uma única
 * chamada à Meta em vez de duas (uma só de 30 dias, outra de vida inteira). O resto (campanhas de
 * verdade zeradas, nunca tiveram gasto nenhum) fica escondido atrás de "Ver todas", pra não
 * competir por atenção com o que importa agora. */
export default function PainelCampanhasDaConta({
  contaId,
  gastoMesCentavos,
  semSaldo = false,
}: {
  contaId: string;
  /** Conta pré-paga sem fundos: campanhas "ativas" na Meta não estão entregando. */
  semSaldo?: boolean;
  /** Gasto do mês corrente da conta (cache atualizado 2x/dia); null = ainda não calculado. */
  gastoMesCentavos: number | null;
}) {
  const [campanhas, setCampanhas] = useState<Campanha[]>([]);
  // Soma do gasto do mês de TODAS as campanhas da conta, calculada na hora pela Meta (a do cache só
  // atualiza 2x/dia); null enquanto não chegou ou se a Meta falhou.
  const [gastoMesAoVivoReais, setGastoMesAoVivoReais] = useState<number | null>(null);
  const [proximoCursor, setProximoCursor] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [carregandoMais, setCarregandoMais] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [executando, setExecutando] = useState<string | null>(null);
  const [verTodas, setVerTodas] = useState(false);
  const [campanhaComNotas, setCampanhaComNotas] = useState<Campanha | null>(null);

  function carregar() {
    setCarregando(true);
    setErro(null);
    fetch(`/api/campanhas/status?contaId=${contaId}`)
      .then(async (r) => {
        const corpo = await r.json();
        if (!r.ok) throw new Error(corpo.erro || "Falha ao carregar campanhas.");
        setCampanhas(corpo.campanhas ?? []);
        setProximoCursor(corpo.proximoCursor ?? null);
        setGastoMesAoVivoReais(corpo.gastoMesTotalReais ?? null);
      })
      .catch((e) => setErro(e.message))
      .finally(() => setCarregando(false));
  }

  function carregarMais() {
    if (!proximoCursor) return;
    setCarregandoMais(true);
    fetch(`/api/campanhas/status?contaId=${contaId}&after=${proximoCursor}`)
      .then(async (r) => {
        const corpo = await r.json();
        if (!r.ok) throw new Error(corpo.erro || "Falha ao carregar mais campanhas.");
        setCampanhas((atual) => [...atual, ...(corpo.campanhas ?? [])]);
        setProximoCursor(corpo.proximoCursor ?? null);
      })
      .catch((e) => setErro(e.message))
      .finally(() => setCarregandoMais(false));
  }

  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contaId]);

  const campanhasRelevantes = useMemo(
    () =>
      campanhas.filter(
        (c) =>
          c.effective_status === "ACTIVE" ||
          Number(c.spendTotal) > 0 ||
          // Estados de problema/espera aparecem mesmo sem gasto — é justamente por causa deles que
          // não tem gasto, e são os que mais precisam de atenção (ex: sem saldo pra veicular).
          ["WITH_ISSUES", "PENDING_REVIEW", "PENDING_BILLING_INFO", "DISAPPROVED", "IN_PROCESS"].includes(
            c.effective_status
          )
      ),
    [campanhas]
  );
  const campanhasExibidas = verTodas ? campanhas : campanhasRelevantes;
  const ativasNaMeta = campanhas.filter((c) => statusExibicao(c).rotulo === "Ativa");
  // Sem saldo, "ativa" na Meta não entrega nada: não conta como no ar nem como orçamento rodando.
  const ativas = semSaldo ? [] : ativasNaMeta;
  const orcamentoDiarioAtivoCentavos = ativas.reduce((total, c) => total + (c.orcamentoDiarioCentavos ?? 0), 0);
  const escondidas = campanhas.length - campanhasRelevantes.length;

  async function alternarStatus(campanha: Campanha) {
    const pausada = campanha.effective_status !== "ACTIVE";
    // Desligar é o que mexe com anúncio no ar: confirma antes (ligar também, por causa do gasto).
    const pergunta = pausada
      ? `Ativar a campanha "${campanha.name}"? Ela volta a gastar o orçamento no Gerenciador de Anúncios.`
      : `Pausar a campanha "${campanha.name}"? Ela para de veicular agora, também no Gerenciador de Anúncios.`;
    if (!window.confirm(pergunta)) return;
    setExecutando(campanha.id);
    const resposta = await fetch("/api/campanhas/acao", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        acao: pausada ? "ativar" : "pausar",
        campaignId: campanha.id,
        contaId,
      }),
    });
    setExecutando(null);
    if (resposta.ok) {
      carregar();
    } else {
      const corpo = await resposta.json();
      alert(corpo.erro || "Falha ao alterar status.");
    }
  }

  async function editarOrcamento(campanha: Campanha) {
    if (!campanha.local?.meta_adset_id) {
      alert("Essa campanha não tem conjunto de anúncios rastreado localmente pra editar por aqui.");
      return;
    }
    const tipo = campanha.orcamentoDiarioCentavos ? "diario" : "vitalicio";
    const atual = (campanha.orcamentoDiarioCentavos ?? campanha.orcamentoVitalicioCentavos ?? 0) / 100;
    const novoValor = prompt(`Novo orçamento ${tipo === "diario" ? "diário" : "total"} (R$):`, String(atual));
    if (!novoValor) return;

    const valorCentavos = reaisDigitadosParaCentavos(novoValor);
    if (!valorCentavos || valorCentavos <= 0) {
      alert("Valor inválido. Digite só o número, por exemplo 25 ou 25,50.");
      return;
    }
    const formatado = (valorCentavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    if (!window.confirm(`Mudar o orçamento ${tipo === "diario" ? "diário" : "total"} de "${campanha.name}" para ${formatado}?`)) return;
    setExecutando(campanha.id);
    const resposta = await fetch("/api/campanhas/acao", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ acao: "orcamento", adsetId: campanha.local.meta_adset_id, tipo, valorCentavos, contaId }),
    });
    setExecutando(null);
    if (resposta.ok) {
      carregar();
    } else {
      const corpo = await resposta.json();
      alert(corpo.erro || "Falha ao alterar orçamento.");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {erro && (
        <div className="rounded-lg border border-danger/30 bg-danger/10 px-4 py-2.5 text-sm text-danger">{erro}</div>
      )}

      {semSaldo && !carregando && ativasNaMeta.length > 0 && (
        <div className="rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
          <p className="font-semibold">
            {ativasNaMeta.length} campanha{ativasNaMeta.length > 1 ? "s aparecem" : " aparece"} como ativa
            {ativasNaMeta.length > 1 ? "s" : ""} na Meta, mas a conta está sem saldo — nada está sendo entregue.
          </p>
          <p className="mt-0.5 text-xs text-danger/80">
            Adicione fundos (Financeiro → Ver faturamento na Meta). Quando o saldo voltar, elas retomam sozinhas.
          </p>
        </div>
      )}

      {!carregando && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <ResumoItem
            rotulo="Campanhas ativas"
            valor={String(ativas.length)}
            detalhe={semSaldo && ativasNaMeta.length > 0 ? `${ativasNaMeta.length} parada${ativasNaMeta.length > 1 ? "s" : ""} sem saldo` : undefined}
          />
          <ResumoItem
            rotulo="Orçamento diário (ativas)"
            valor={orcamentoDiarioAtivoCentavos > 0 ? `${formatarCentavos(orcamentoDiarioAtivoCentavos)}/dia` : "—"}
          />
          <ResumoItem
            rotulo="Gasto no mês atual"
            valor={
              gastoMesAoVivoReais != null
                ? formatoReal.format(gastoMesAoVivoReais)
                : gastoMesCentavos != null
                  ? formatarCentavos(gastoMesCentavos)
                  : "—"
            }
            detalhe="soma da coluna “Gasto no mês”, direto da Meta"
          />
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-neutral-500">
          “Gasto no mês” é só o mês atual; “Gasto total” é o acumulado desde que a campanha começou. Use a chavinha pra
          pausar/ativar (vale direto no Gerenciador de Anúncios) — os outros estados (análise, problema, encerrada) só mudam direto no
          Gerenciador de Anúncios.
        </p>
        {escondidas > 0 && (
          <button
            onClick={() => setVerTodas(!verTodas)}
            className="text-xs font-medium text-accent-strong hover:underline"
          >
            {verTodas ? "Ver só ativas/recentes" : `Ver todas (+${escondidas} antiga${escondidas !== 1 ? "s" : ""})`}
          </button>
        )}
      </div>

      <div className="cartao-vidro overflow-hidden">
        {carregando ? (
          <p className="px-5 py-8 text-center text-sm text-neutral-500">Carregando campanhas…</p>
        ) : campanhasExibidas.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-neutral-500">
            {campanhas.length === 0 ? "Nenhuma campanha nessa conta ainda." : "Nenhuma campanha ativa ou recente."}
          </p>
        ) : (
          <>
          {/* Celular: uma ficha por campanha, sem rolagem lateral. */}
          <ul className="divide-y divide-white/5 sm:hidden">
            {campanhasExibidas.map((campanha) => {
              const status = statusExibicao(campanha);
              const periodo = formatarPeriodo(campanha);
              const orc = formatarOrcamento(campanha);
              const ativa = campanha.effective_status === "ACTIVE";
              return (
                <li key={campanha.id} className="p-4">
                  <div className="flex items-start gap-3">
                    {campanha.criativo?.thumbnailUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={campanha.criativo.thumbnailUrl}
                        alt=""
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="h-12 w-12 shrink-0 rounded-lg border border-white/10 object-cover"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-semibold leading-snug text-neutral-100">{campanha.name}</p>
                      <p className="mt-0.5 text-xs text-neutral-400">
                        {campanha.local ? NOME_MODELO[campanha.local.tipo_modelo] ?? "-" : NOME_OBJETIVO[campanha.objective] ?? "-"}
                        {periodo ? ` · ${periodo}` : ""}
                      </p>
                      {campanha.criativo?.legenda && (
                        <p className="mt-0.5 truncate text-[11.5px] text-neutral-500">“{campanha.criativo.legenda}”</p>
                      )}
                    </div>
                    {status.clicavel ? (
                      <button
                        type="button"
                        role="switch"
                        aria-checked={ativa}
                        aria-label={ativa ? `Pausar ${campanha.name}` : `Ativar ${campanha.name}`}
                        onClick={() => alternarStatus(campanha)}
                        disabled={executando === campanha.id}
                        className={`relative h-8 w-14 shrink-0 rounded-full transition-colors disabled:opacity-50 ${ativa ? "bg-ok" : "bg-white/20"}`}
                      >
                        <span className={`absolute top-1 h-6 w-6 rounded-full bg-on-accent shadow transition-all ${ativa ? "left-[28px]" : "left-1"}`} />
                      </button>
                    ) : (
                      <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${status.cor}`}>{status.rotulo}</span>
                    )}
                  </div>
                  {status.clicavel && (
                    <p className={`mt-1.5 text-xs font-semibold ${ativa ? "text-ok" : "text-neutral-400"}`}>
                      {executando === campanha.id ? "Aplicando…" : status.rotulo}
                    </p>
                  )}
                  {semSaldo && status.rotulo === "Ativa" && <p className="mt-1 text-[11px] font-semibold text-danger">Parada: sem saldo</p>}
                  <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-white/10 pt-3 text-sm">
                    <div>
                      <dt className="text-[11px] text-neutral-500">Orçamento</dt>
                      <dd className="font-semibold text-neutral-100">{orc.valor}</dd>
                      {orc.tipo && <dd className="text-[10.5px] text-neutral-500">{orc.tipo}</dd>}
                    </div>
                    <div>
                      <dt className="text-[11px] text-neutral-500">Gasto no mês</dt>
                      <dd className="font-semibold text-neutral-100">{formatoReal.format(campanha.gastoMesReais)}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-neutral-500">Gasto total</dt>
                      <dd className="font-semibold text-neutral-300">{formatarGasto(campanha.spendTotal)}</dd>
                    </div>
                  </dl>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      onClick={() => editarOrcamento(campanha)}
                      disabled={executando === campanha.id}
                      className="rounded-full border border-white/10 bg-white/[0.06] px-3.5 py-2 text-[13px] font-semibold text-accent-strong"
                    >
                      Orçamento
                    </button>
                    <button
                      onClick={() => setCampanhaComNotas(campanha)}
                      className="rounded-full border border-white/10 bg-white/[0.06] px-3.5 py-2 text-[13px] font-semibold text-neutral-200"
                    >
                      Notas
                    </button>
                    {campanha.local && (
                      <Link
                        href={`/campanhas/duplicar/${campanha.local.id}`}
                        className="rounded-full border border-white/10 bg-white/[0.06] px-3.5 py-2 text-[13px] font-semibold text-neutral-200"
                      >
                        Duplicar
                      </Link>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="hidden overflow-x-auto sm:block">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-xs uppercase tracking-wide text-neutral-500">
                <th className="px-4 py-3 font-medium">Campanha</th>
                <th className="px-4 py-3 font-medium">Tipo</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Orçamento</th>
                <th className="px-4 py-3 font-medium">Gasto no mês</th>
                <th className="px-4 py-3 font-medium">Gasto total</th>
                <th className="px-4 py-3 font-medium"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {campanhasExibidas.map((campanha) => {
                const status = statusExibicao(campanha);
                const periodo = formatarPeriodo(campanha);
                return (
                <tr key={campanha.id}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      {campanha.criativo?.thumbnailUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={campanha.criativo.thumbnailUrl}
                          alt=""
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="h-12 w-12 shrink-0 rounded-lg border border-white/10 object-cover"
                        />
                      )}
                      <div className="min-w-0">
                        <p className="font-medium text-neutral-100">{campanha.name}</p>
                        {campanha.criativo?.legenda && (
                          <p className="mt-0.5 max-w-[260px] truncate text-[11.5px] text-neutral-400">“{campanha.criativo.legenda}”</p>
                        )}
                        {periodo && <p className="mt-0.5 text-[10.5px] text-neutral-600">{periodo}</p>}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-neutral-400">
                    {campanha.local
                      ? NOME_MODELO[campanha.local.tipo_modelo] ?? "-"
                      : NOME_OBJETIVO[campanha.objective] ?? "-"}
                  </td>
                  <td className="px-4 py-3">
                    {status.clicavel ? (
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={campanha.effective_status === "ACTIVE"}
                          aria-label={campanha.effective_status === "ACTIVE" ? `Pausar ${campanha.name}` : `Ativar ${campanha.name}`}
                          onClick={() => alternarStatus(campanha)}
                          disabled={executando === campanha.id}
                          className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${
                            campanha.effective_status === "ACTIVE" ? "bg-ok" : "bg-white/20"
                          }`}
                        >
                          <span
                            className={`absolute top-0.5 h-5 w-5 rounded-full bg-on-accent shadow transition-all ${
                              campanha.effective_status === "ACTIVE" ? "left-[22px]" : "left-0.5"
                            }`}
                          />
                        </button>
                        <span className={`text-xs font-semibold ${campanha.effective_status === "ACTIVE" ? "text-ok" : "text-neutral-400"}`}>
                          {executando === campanha.id ? "Aplicando…" : status.rotulo}
                        </span>
                      </div>
                    ) : (
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${status.cor}`}>
                        {status.rotulo}
                      </span>
                    )}
                    {semSaldo && status.rotulo === "Ativa" && (
                      <p className="mt-1 text-[10.5px] font-semibold text-danger">Parada: sem saldo</p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-neutral-200">{formatarOrcamento(campanha).valor}</p>
                    {formatarOrcamento(campanha).tipo && (
                      <p className="text-[10.5px] text-neutral-600">{formatarOrcamento(campanha).tipo}</p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-neutral-200">{formatoReal.format(campanha.gastoMesReais)}</td>
                  <td className="px-4 py-3 text-neutral-400">{formatarGasto(campanha.spendTotal)}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-3">
                      <button
                        onClick={() => editarOrcamento(campanha)}
                        disabled={executando === campanha.id}
                        className="text-xs font-medium text-accent-strong hover:underline"
                      >
                        Orçamento
                      </button>
                      <button
                        onClick={() => setCampanhaComNotas(campanha)}
                        className="text-xs font-medium text-neutral-400 hover:text-neutral-200 hover:underline"
                      >
                        Notas
                      </button>
                      {campanha.local && (
                        <Link
                          href={`/campanhas/duplicar/${campanha.local.id}`}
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
          </>
        )}
      </div>

      {proximoCursor && !carregando && (
        <button
          onClick={carregarMais}
          disabled={carregandoMais}
          className="w-fit rounded-lg border border-white/14 bg-ink-850 px-4 py-2 text-sm font-medium text-neutral-300 hover:text-neutral-100 disabled:opacity-40"
        >
          {carregandoMais ? "Carregando…" : "Carregar mais campanhas"}
        </button>
      )}

      {campanhaComNotas && (
        <ModalAnotacoes campanha={campanhaComNotas} onFechar={() => setCampanhaComNotas(null)} />
      )}
    </div>
  );
}

function ResumoItem({ rotulo, valor, detalhe }: { rotulo: string; valor: string; detalhe?: string }) {
  return (
    <div className="cartao-vidro px-4 py-3">
      <p className="text-[10.5px] font-medium uppercase tracking-wide text-neutral-500">{rotulo}</p>
      <p className="mt-0.5 text-lg font-bold text-neutral-100">{valor}</p>
      {detalhe && <p className="mt-0.5 text-[10.5px] text-neutral-500">{detalhe}</p>}
    </div>
  );
}

interface Anotacao {
  id: string;
  texto: string;
  created_at: string;
}

/** Anotações livres por campanha — "cliente pediu pra pausar dia 20", esse tipo de coisa que não
 * cabe em nenhum campo estruturado do app. Ficam salvas pelo ID da campanha na Meta, então
 * funcionam pra qualquer campanha do painel, mesmo uma que já existia antes do SmartAds. */
function ModalAnotacoes({ campanha, onFechar }: { campanha: Campanha; onFechar: () => void }) {
  const [anotacoes, setAnotacoes] = useState<Anotacao[] | null>(null);
  const [texto, setTexto] = useState("");
  const [salvando, setSalvando] = useState(false);

  function carregar() {
    fetch(`/api/anotacoes?campaignId=${campanha.id}`)
      .then((r) => r.json())
      .then((corpo) => setAnotacoes(corpo.anotacoes ?? []))
      .catch(() => setAnotacoes([]));
  }

  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campanha.id]);

  async function salvar(evento: React.FormEvent) {
    evento.preventDefault();
    if (!texto.trim()) return;
    setSalvando(true);

    const resposta = await fetch("/api/anotacoes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ campaignId: campanha.id, texto }),
    });
    setSalvando(false);

    if (resposta.ok) {
      setTexto("");
      carregar();
    } else {
      const corpo = await resposta.json();
      alert(corpo.erro || "Falha ao salvar a anotação.");
    }
  }

  async function excluir(id: string) {
    setAnotacoes((atual) => atual?.filter((a) => a.id !== id) ?? null);
    await fetch(`/api/anotacoes/${id}`, { method: "DELETE" });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 py-6 backdrop-blur-sm">
      <div className="flex max-h-[90dvh] w-full max-w-md flex-col overflow-y-auto rounded-2xl border border-white/10 bg-ink-900 shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-white/10 bg-ink-900 px-5 py-3.5">
          <div className="flex items-center gap-2 overflow-hidden">
            <NotePencil size={16} className="shrink-0 text-neutral-400" />
            <h3 className="truncate text-sm font-semibold text-neutral-100">{campanha.name}</h3>
          </div>
          <button onClick={onFechar} aria-label="Fechar" className="botao-icone-vidro h-8 w-8 shrink-0">
            <X size={16} weight="bold" />
          </button>
        </div>

        <div className="flex flex-col gap-3 p-5">
          <form onSubmit={salvar} className="flex flex-col gap-2">
            <textarea
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder="Ex: cliente pediu pra pausar dia 20"
              rows={2}
              className="w-full resize-none rounded-lg border border-white/14 bg-ink-850 px-3 py-2 text-sm text-neutral-100 outline-none focus:border-accent focus:ring-[3px] focus:ring-accent/20"
            />
            <button
              type="submit"
              disabled={salvando || !texto.trim()}
              className="h-9 w-fit rounded-lg bg-accent px-4 text-xs font-semibold text-on-accent hover:bg-accent-strong disabled:opacity-40"
            >
              {salvando ? "Salvando…" : "Adicionar anotação"}
            </button>
          </form>

          <div className="flex flex-col gap-2">
            {anotacoes === null ? (
              <p className="text-xs text-neutral-500">Carregando…</p>
            ) : anotacoes.length === 0 ? (
              <p className="text-xs text-neutral-500">Nenhuma anotação ainda nessa campanha.</p>
            ) : (
              anotacoes.map((anotacao) => (
                <div key={anotacao.id} className="cartao-vidro-interno flex items-start justify-between gap-2 px-3 py-2.5">
                  <div>
                    <p className="text-xs leading-relaxed text-neutral-300">{anotacao.texto}</p>
                    <p className="mt-1 text-[10.5px] text-neutral-600">
                      {new Date(anotacao.created_at).toLocaleDateString("pt-BR", {
                        day: "2-digit",
                        month: "2-digit",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>
                  <button
                    onClick={() => excluir(anotacao.id)}
                    aria-label="Excluir anotação"
                    className="shrink-0 text-neutral-600 hover:text-danger"
                  >
                    <X size={13} />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
