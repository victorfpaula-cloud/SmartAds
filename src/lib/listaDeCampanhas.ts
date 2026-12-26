import { criarClienteAdmin } from "@/lib/supabase/admin";
import { campanhaAtivaAgora, type CampanhaMeta, type ConjuntoResumoMeta, type CriativoCampanha } from "@/lib/meta/api";
import { mesAtualEmSaoPaulo } from "@/lib/tempoSaoPaulo";

/** A lista de campanhas de uma conta existe em dois tempos: a última leitura guardada no banco, que a
 * tela mostra na hora, e a leitura ao vivo na Meta, que chega segundos depois por cima dela. Aqui
 * ficam as regras que as duas usam (orçamento, prazo, de qual unidade é) e o que mantém a cópia do
 * banco em dia a cada leitura, criação, pausa ou mudança de valor. */

export interface CampanhaDaLista {
  id: string;
  name: string;
  status: string;
  effective_status: string;
  objective: string;
  /** Gasto desde o começo, em reais. null = só chega com a leitura ao vivo (nunca um zero de mentira). */
  spendTotal: string | null;
  /** Gasto do mês corrente, em reais. null = idem. */
  gastoMesReais: number | null;
  /** Soma dos conjuntos de anúncios, em centavos. */
  orcamentoDiarioCentavos: number | null;
  orcamentoVitalicioCentavos: number | null;
  start_time?: string;
  stop_time?: string;
  criativo?: CriativoCampanha | null;
  local: { id: string; meta_adset_id: string | null; tipo_modelo: string; meta_ad_ids: string[] | null } | null;
  /** O conjunto onde se muda o valor, quando a campanha tem um só. null = tem mais de um (ou nenhum);
   * ausente = ainda não se sabe, vale o do registro local. */
  conjuntoId?: string | null;
  /** Veio da última leitura guardada: gasto e foto ainda estão a caminho. */
  guardada?: boolean;
}

/** Uma linha de smartads_campanhas_rede_cache (só campanhas no ar). */
export interface LinhaGuardada {
  conta_id: string;
  meta_campaign_id: string;
  nome: string;
  objetivo: string | null;
  orcamento_diario_centavos: number | null;
  /** Orçamento é total (não por dia). O valor total não é guardado: chega na leitura ao vivo. */
  vitalicio: boolean;
  fim_em: string | null;
}

type ContaComSigla = { id: string; sigla_campanha?: string | null };

/** A cópia guarda quando cada campanha acaba: entre uma leitura e outra, a que passou do prazo já não roda. */
export const terminou = (fimEm: string | null | undefined, agora = Date.now()): boolean => !!fimEm && Date.parse(fimEm) < agora;

export function agruparPorCampanha(conjuntos: ConjuntoResumoMeta[] | null | undefined): Map<string, ConjuntoResumoMeta[]> {
  const mapa = new Map<string, ConjuntoResumoMeta[]>();
  for (const c of conjuntos ?? []) {
    const lista = mapa.get(c.campaign_id);
    if (lista) lista.push(c);
    else mapa.set(c.campaign_id, [c]);
  }
  return mapa;
}

/** O SmartAds põe o orçamento no CONJUNTO, então o da campanha é a soma dos conjuntos dela: só os
 * ativos quando a campanha está ativa (um conjunto pausado não gasta), tudo que não foi arquivado ou
 * excluído nos outros casos. Sem valor em conjunto nenhum, vale o da própria campanha. */
export function orcamentoDaCampanha(
  campanha: Pick<CampanhaMeta, "effective_status" | "stop_time" | "daily_budget" | "lifetime_budget">,
  conjuntosDela: ConjuntoResumoMeta[]
): { diarioCentavos: number | null; vitalicioCentavos: number | null } {
  const vivos = conjuntosDela.filter((c) => c.effective_status !== "ARCHIVED" && c.effective_status !== "DELETED");
  const considerados = campanhaAtivaAgora(campanha) ? vivos.filter((c) => c.effective_status === "ACTIVE") : vivos;
  const somar = (campo: "daily_budget" | "lifetime_budget") =>
    considerados.reduce((total, c) => total + (c[campo] ? Number(c[campo]) : 0), 0);
  return {
    diarioCentavos: somar("daily_budget") || (campanha.daily_budget ? Number(campanha.daily_budget) : null),
    vitalicioCentavos: somar("lifetime_budget") || (campanha.lifetime_budget ? Number(campanha.lifetime_budget) : null),
  };
}

/** O conjunto que guarda o valor da campanha, quando é um só: aí dá pra mudar por aqui, mesmo que ela não
 * tenha nascido no SmartAds. Com mais de um, mudar um só não muda o total que a pessoa vê. */
export function conjuntoDoOrcamento(conjuntosDela: ConjuntoResumoMeta[]): string | null {
  const vivos = conjuntosDela.filter((c) => c.effective_status !== "ARCHIVED" && c.effective_status !== "DELETED");
  return vivos.length === 1 && (vivos[0].daily_budget || vivos[0].lifetime_budget) ? vivos[0].id : null;
}

/** Quando a campanha termina: o prazo dela ou, se não vier, o maior prazo dos conjuntos ativos (é lá que
 * o SmartAds grava). Um conjunto ativo sem prazo deixa a campanha contínua. */
export function fimDaCampanha(campanha: Pick<CampanhaMeta, "stop_time">, conjuntosDela: ConjuntoResumoMeta[]): string | null {
  if (campanha.stop_time) return campanha.stop_time;
  const ativos = conjuntosDela.filter((c) => c.effective_status === "ACTIVE");
  if (ativos.length === 0 || ativos.some((c) => !c.end_time)) return null;
  return ativos.map((c) => c.end_time as string).reduce((maior, f) => (Date.parse(f) > Date.parse(maior) ? f : maior));
}

/** De qual unidade é a campanha. Duas unidades podem usar a MESMA conta de anúncio (Principal e
 * Expansão): a que tem "(SIGLA)" no nome é da unidade com essa sigla, o resto é da que não tem sigla. */
export function donaDaCampanha<C extends ContaComSigla>(contas: C[], nomeDaCampanha: string): C | undefined {
  if (contas.length === 1) return contas[0];
  return (
    contas.find((c) => c.sigla_campanha && nomeDaCampanha.includes(`(${c.sigla_campanha})`)) ??
    contas.find((c) => !c.sigla_campanha)
  );
}

export function linhaGuardada(contaId: string, campanha: CampanhaMeta, conjuntosDela: ConjuntoResumoMeta[]): LinhaGuardada {
  const { diarioCentavos, vitalicioCentavos } = orcamentoDaCampanha(campanha, conjuntosDela);
  return {
    conta_id: contaId,
    meta_campaign_id: campanha.id,
    nome: campanha.name,
    objetivo: campanha.objective ?? null,
    orcamento_diario_centavos: diarioCentavos,
    vitalicio: !diarioCentavos && !!vitalicioCentavos,
    fim_em: fimDaCampanha(campanha, conjuntosDela),
  };
}

const mesmoInstante = (a: string | null, b: string | null) => (a && b ? Date.parse(a) === Date.parse(b) : a === b);

function mudou(antes: LinhaGuardada, agora: LinhaGuardada): boolean {
  return (
    antes.nome !== agora.nome ||
    antes.objetivo !== agora.objetivo ||
    antes.orcamento_diario_centavos !== agora.orcamento_diario_centavos ||
    antes.vitalicio !== agora.vitalicio ||
    !mesmoInstante(antes.fim_em, agora.fim_em)
  );
}

/** Uma mudança que a Meta acabou de aceitar. */
export type MudancaDeCampanha =
  | { status: "ACTIVE" | "PAUSED" }
  | { conjuntoId: string; tipo: "diario" | "vitalicio"; valorCentavos: number };

const VOLTA_COM_A_CAMPANHA = new Set(["CAMPAIGN_PAUSED", "IN_PROCESS"]);

/** A leitura feita logo depois de uma mudança às vezes ainda vem com o valor antigo. Vale o que a Meta
 * acabou de aceitar: sem isso a chave que a pessoa tocou voltaria sozinha. */
export function comMudancaAplicada(
  lida: { campanha: CampanhaMeta; conjuntos: ConjuntoResumoMeta[] },
  mudanca: MudancaDeCampanha
): { campanha: CampanhaMeta; conjuntos: ConjuntoResumoMeta[] } {
  if ("status" in mudanca) {
    const { status } = mudanca;
    const oposto = status === "ACTIVE" ? "PAUSED" : "ACTIVE";
    const atrasada = lida.campanha.status !== status || lida.campanha.effective_status === oposto;
    return {
      campanha: atrasada ? { ...lida.campanha, status, effective_status: status } : lida.campanha,
      // Conjunto que só estava parado por causa da campanha volta com ela, mas a Meta demora a dizer. Sem
      // isto a campanha ativada ficava sem valor nenhum, e fora da soma do dia.
      conjuntos: lida.conjuntos.map((c) =>
        status === "ACTIVE" && VOLTA_COM_A_CAMPANHA.has(c.effective_status ?? "") ? { ...c, effective_status: "ACTIVE" } : c
      ),
    };
  }
  const campo = mudanca.tipo === "diario" ? "daily_budget" : "lifetime_budget";
  return {
    ...lida,
    conjuntos: lida.conjuntos.map((c) => (c.id === mudanca.conjuntoId ? { ...c, [campo]: String(mudanca.valorCentavos) } : c)),
  };
}

/** O que precisa mudar na cópia do banco depois de uma leitura. Só mexe no que a leitura mostrou
 * diferente da cópia: campanha que não veio na página lida fica como está, a menos que a leitura
 * tenha trazido a conta inteira. */
export function mudancasDaLeitura(p: {
  contas: ContaComSigla[];
  guardadas: Array<LinhaGuardada & { id: string }>;
  lidas: CampanhaMeta[];
  /** null = a Meta não devolveu os conjuntos: sem orçamento e prazo confiáveis, só tira o que parou. */
  conjuntos: ConjuntoResumoMeta[] | null;
  completa: boolean;
}): { gravar: LinhaGuardada[]; apagar: string[] } {
  const porCampanha = agruparPorCampanha(p.conjuntos);
  const lidas = new Set(p.lidas.map((c) => c.id));
  const noAr = new Map<string, LinhaGuardada>();
  for (const campanha of p.lidas) {
    if (!campanhaAtivaAgora(campanha)) continue;
    const conta = donaDaCampanha(p.contas, campanha.name);
    if (conta) noAr.set(`${conta.id}:${campanha.id}`, linhaGuardada(conta.id, campanha, porCampanha.get(campanha.id) ?? []));
  }
  const apagar = p.guardadas
    .filter((g) => (lidas.has(g.meta_campaign_id) ? !noAr.has(`${g.conta_id}:${g.meta_campaign_id}`) : p.completa))
    .map((g) => g.id);
  if (!p.conjuntos) return { gravar: [], apagar };
  const antes = new Map(p.guardadas.map((g) => [`${g.conta_id}:${g.meta_campaign_id}`, g]));
  const gravar = [...noAr].filter(([chave, l]) => !antes.has(chave) || mudou(antes.get(chave)!, l)).map(([, l]) => l);
  return { gravar, apagar };
}

export interface CopiaDoBanco {
  contas: ContaComSigla[];
  guardadas: Array<LinhaGuardada & { id: string }>;
}

/** A cópia guardada de uma conta de anúncio, com as unidades que a usam. null = o banco não respondeu. */
export async function lerCopiaDoBanco(adAccountId: string): Promise<CopiaDoBanco | null> {
  const db = criarClienteAdmin();
  const [contas, linhas] = await Promise.all([
    db
      .from("smartads_contas_meta")
      .select("id, sigla_campanha, smartads_clientes!inner(ativo)")
      .eq("meta_ad_account_id", adAccountId)
      .eq("ativo", true)
      .eq("smartads_clientes.ativo", true),
    db
      .from("smartads_campanhas_rede_cache")
      .select(
        "id, conta_id, meta_campaign_id, nome, objetivo, orcamento_diario_centavos, vitalicio, fim_em, smartads_contas_meta!inner(meta_ad_account_id)"
      )
      .eq("smartads_contas_meta.meta_ad_account_id", adAccountId),
  ]);
  if (contas.error || linhas.error) return null;
  return {
    contas: (contas.data ?? []) as unknown as ContaComSigla[],
    guardadas: (linhas.data ?? []) as unknown as Array<LinhaGuardada & { id: string }>,
  };
}

/** Deixa a cópia do banco igual ao que acabou de ser lido na Meta. É melhor esforço: se o banco falhar,
 * a tela já tem a resposta da Meta e a próxima leitura acerta a cópia. */
export async function guardarLeitura(p: {
  copia: CopiaDoBanco | null;
  lidas: CampanhaMeta[];
  conjuntos: ConjuntoResumoMeta[] | null;
  completa: boolean;
  /** Quando a Meta foi lida. */
  em?: string;
}): Promise<void> {
  // Lista vazia não apaga nada aqui: quem decide que a conta ficou sem campanha é a rotina.
  if (!p.copia || p.copia.contas.length === 0 || p.lidas.length === 0) return;
  const { gravar, apagar } = mudancasDaLeitura({ ...p.copia, lidas: p.lidas, conjuntos: p.conjuntos, completa: p.completa });
  const db = criarClienteAdmin();
  const agora = p.em ?? new Date().toISOString();
  const feitos = await Promise.all([
    apagar.length ? db.from("smartads_campanhas_rede_cache").delete().in("id", apagar) : null,
    gravar.length
      ? db
          .from("smartads_campanhas_rede_cache")
          .upsert(gravar.map((l) => ({ ...l, atualizado_em: agora })), { onConflict: "conta_id,meta_campaign_id" })
      : null,
    p.completa && p.conjuntos
      ? db.from("smartads_gasto_mes_cache").update({ campanhas_lidas_em: agora }).in("conta_id", p.copia.contas.map((c) => c.id))
      : null,
  ]);
  for (const f of feitos) if (f?.error) console.error("[campanhas] a cópia da lista não foi atualizada:", f.error.message);
}

/** Tira uma campanha da cópia (pausou agora). */
export async function esquecerCampanha(campanhaId: string): Promise<void> {
  const { error } = await criarClienteAdmin().from("smartads_campanhas_rede_cache").delete().eq("meta_campaign_id", campanhaId);
  if (error) console.error("[campanhas] a campanha pausada continua na cópia da lista:", error.message);
}

/** Campanha recém-criada pelo app já entra na cópia: a lista abre com ela. */
export async function guardarCampanhaNova(p: {
  contaId: string;
  campanhaId: string;
  nome: string;
  objetivo: string;
  orcamento: { tipo: "diario" | "vitalicio"; valorCentavos: number; dataFim?: string };
}): Promise<void> {
  const fim = p.orcamento.dataFim;
  const { error } = await criarClienteAdmin()
    .from("smartads_campanhas_rede_cache")
    .upsert(
      {
        conta_id: p.contaId,
        meta_campaign_id: p.campanhaId,
        nome: p.nome,
        objetivo: p.objetivo,
        orcamento_diario_centavos: p.orcamento.tipo === "diario" ? p.orcamento.valorCentavos : null,
        vitalicio: p.orcamento.tipo === "vitalicio",
        // Data sem hora = começo do dia no fuso da conta, como a Meta entende.
        fim_em: fim ? (/^\d{4}-\d{2}-\d{2}$/.test(fim) ? `${fim}T00:00:00-03:00` : fim) : null,
        atualizado_em: new Date().toISOString(),
      },
      { onConflict: "conta_id,meta_campaign_id" }
    );
  if (error) console.error("[campanhas] a campanha nova não entrou na cópia da lista:", error.message);
}

export interface UltimaLista {
  campanhas: CampanhaDaLista[];
  /** Quando a lista foi lida por completo na Meta pela última vez; null = ainda não se sabe. */
  lidaEm: string | null;
  /** Gasto do mês da conta de anúncio, em centavos; null = ainda não calculado neste mês. */
  gastoMesCentavos: number | null;
}

/** A última lista guardada, no formato da tela. A leitura ao vivo devolve a conta de anúncio inteira,
 * então aqui também entram as campanhas das outras unidades que usam a mesma conta. */
export async function lerUltimaLista(contaId: string): Promise<UltimaLista> {
  const db = criarClienteAdmin();
  const [{ data: linhas }, { data: gastos }, { data: criadas }] = await Promise.all([
    db
      .from("smartads_campanhas_rede_cache")
      .select("conta_id, meta_campaign_id, nome, objetivo, orcamento_diario_centavos, fim_em, smartads_contas_meta(meta_ad_account_id)"),
    db
      .from("smartads_gasto_mes_cache")
      .select("conta_id, mes, gasto_mes_centavos, campanhas_lidas_em, smartads_contas_meta(meta_ad_account_id)"),
    db
      .from("smartads_campanhas_criadas")
      .select("id, meta_campaign_id, meta_adset_id, tipo_modelo, meta_ad_ids")
      .eq("conta_id", contaId)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);
  return montarUltimaLista({ contaId, linhas: (linhas ?? []) as any[], gastos: (gastos ?? []) as any[], criadas: (criadas ?? []) as any[] });
}

const contaDeAnuncio = (l: any): string | undefined =>
  (Array.isArray(l.smartads_contas_meta) ? l.smartads_contas_meta[0] : l.smartads_contas_meta)?.meta_ad_account_id;

export function montarUltimaLista(p: {
  contaId: string;
  linhas: any[];
  gastos: any[];
  criadas: any[];
  agora?: Date;
}): UltimaLista {
  const agora = p.agora ?? new Date();
  const alvo = contaDeAnuncio([...p.gastos, ...p.linhas].find((l) => l.conta_id === p.contaId) ?? {});
  const daConta = (l: any) => l.conta_id === p.contaId || (alvo !== undefined && contaDeAnuncio(l) === alvo);
  const locais = new Map(p.criadas.map((c) => [c.meta_campaign_id as string, c]));

  const campanhas = new Map<string, CampanhaDaLista>();
  for (const l of p.linhas.filter(daConta)) {
    if (terminou(l.fim_em, agora.getTime())) continue;
    const local = locais.get(l.meta_campaign_id);
    campanhas.set(l.meta_campaign_id, {
      id: l.meta_campaign_id,
      name: l.nome,
      status: "ACTIVE",
      effective_status: "ACTIVE",
      objective: l.objetivo ?? "",
      spendTotal: null,
      gastoMesReais: null,
      orcamentoDiarioCentavos: l.orcamento_diario_centavos ?? null,
      orcamentoVitalicioCentavos: null,
      stop_time: l.fim_em ?? undefined,
      criativo: null,
      local: local
        ? { id: local.id, meta_adset_id: local.meta_adset_id, tipo_modelo: local.tipo_modelo, meta_ad_ids: local.meta_ad_ids }
        : null,
      guardada: true,
    });
  }

  const doMes = p.gastos.filter((g) => daConta(g) && g.mes === mesAtualEmSaoPaulo(agora));
  return {
    // As mais novas primeiro, como a Meta devolve (o número da campanha cresce com o tempo).
    campanhas: [...campanhas.values()].sort((a, b) => b.id.length - a.id.length || (a.id < b.id ? 1 : -1)),
    lidaEm: p.gastos.find((g) => g.conta_id === p.contaId)?.campanhas_lidas_em ?? null,
    gastoMesCentavos: doMes.length ? doMes.reduce((s, g) => s + (g.gasto_mes_centavos ?? 0), 0) : null,
  };
}
