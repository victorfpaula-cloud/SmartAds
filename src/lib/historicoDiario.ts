import { criarClienteAdmin } from "@/lib/supabase/admin";
import { obterInsightsRelatorio, type LinhaInsightRelatorio } from "@/lib/meta/api";
import { comContaMeta } from "@/lib/meta/conexao";
import { mapearEmLotes } from "@/lib/lotes";
import { adicionarDias, diaEmSaoPaulo } from "@/lib/tempoSaoPaulo";

/** Histórico diário dos anúncios de cada conta (smartads_metricas_diarias). Só números: uma linha por
 * conta por dia LIDO, com zeros quando nada rodou. Um dia sem linha é um dia que não foi lido. */

/** Na primeira leitura de uma conta, quantos dias para trás buscar na Meta. */
const DIAS_INICIAIS = 90;
/** A Meta ainda corrige os números dos últimos dias: eles são relidos toda noite. */
const DIAS_RELIDOS = 3;
/** Guardado por este tempo (ver limpeza.ts). */
export const DIAS_RETENCAO_HISTORICO = 400;
/** Conta de anúncio dividida entre unidades vem campanha a campanha: em fatias, pra caber numa resposta da Meta. */
const DIAS_POR_FATIA = 7;
/** Limite de linhas por resposta em obterInsightsRelatorio: se bater nele, pode ter vindo cortado. */
const LIMITE_LINHAS_META = 500;

export interface MetricaDiaria {
  dia: string;
  gastoCentavos: number;
  /** null quando a conta de anúncio é dividida entre unidades (alcance de campanhas não se soma). */
  alcance: number | null;
  impressoes: number;
  cliques: number;
  engajamentos: number;
  conversas: number;
}

const num = (v: unknown) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const acao = (l: LinhaInsightRelatorio, tipo: string) =>
  (l.actions ?? []).filter((a) => a.action_type === tipo).reduce((t, a) => t + num(a.value), 0);

/** Primeiro dia a buscar: relê os últimos dias e cobre qualquer noite em que a rotina não rodou. */
export function inicioDaBusca(hoje: string, ultimoDiaGuardado: string | null): string {
  const minimo = adicionarDias(hoje, -DIAS_INICIAIS);
  if (!ultimoDiaGuardado) return minimo;
  const releitura = adicionarDias(hoje, -DIAS_RELIDOS);
  const desde = ultimoDiaGuardado < releitura ? ultimoDiaGuardado : releitura;
  return desde < minimo ? minimo : desde;
}

/** Todos os dias de desde a ate, com zeros onde nada rodou: a regravação também corrige um valor antigo que
 * deixou de existir (ex.: campanha que passou para a outra unidade da mesma conta de anúncio). */
export function preencherDias(dias: MetricaDiaria[], desde: string, ate: string, comAlcance: boolean): MetricaDiaria[] {
  const porDia = new Map(dias.map((m) => [m.dia, m]));
  const r: MetricaDiaria[] = [];
  for (let d = desde; d <= ate; d = adicionarDias(d, 1)) {
    r.push(porDia.get(d) ?? { dia: d, gastoCentavos: 0, alcance: comAlcance ? 0 : null, impressoes: 0, cliques: 0, engajamentos: 0, conversas: 0 });
  }
  return r;
}

/** Soma as linhas da Meta por dia. `comAlcance` só quando cada dia vem numa linha única da conta. */
export function somarPorDia(linhas: LinhaInsightRelatorio[], comAlcance: boolean): MetricaDiaria[] {
  const porDia = new Map<string, MetricaDiaria>();
  for (const l of linhas) {
    if (!l.date_start) continue;
    const m = porDia.get(l.date_start) ?? { dia: l.date_start, gastoCentavos: 0, alcance: comAlcance ? 0 : null, impressoes: 0, cliques: 0, engajamentos: 0, conversas: 0 };
    m.gastoCentavos += Math.round(num(l.spend) * 100);
    if (m.alcance !== null) m.alcance += num(l.reach);
    m.impressoes += num(l.impressions);
    m.cliques += num(l.inline_link_clicks) || acao(l, "link_click");
    m.engajamentos += acao(l, "post_engagement");
    m.conversas += acao(l, "onsite_conversion.messaging_conversation_started_7d");
    porDia.set(l.date_start, m);
  }
  return [...porDia.values()].sort((a, b) => a.dia.localeCompare(b.dia));
}

interface ContaDoGrupo {
  id: string;
  sigla: string | null;
}

/** Campanhas de uma conta de anúncio dividida: "(SIGLA)" no nome diz de quem é; o resto é da conta sem
 * sigla. Mesma regra de campanhasRede.ts. */
export function separarPorSigla(linhas: LinhaInsightRelatorio[], contas: ContaDoGrupo[]): Map<string, LinhaInsightRelatorio[]> {
  const r = new Map<string, LinhaInsightRelatorio[]>(contas.map((c) => [c.id, []]));
  const base = contas.find((c) => !c.sigla);
  for (const l of linhas) {
    const dona = contas.find((c) => c.sigla && (l.campaign_name ?? "").includes(`(${c.sigla})`)) ?? base;
    if (dona) r.get(dona.id)!.push(l);
  }
  return r;
}

export async function atualizarHistoricoDiario(): Promise<{ contas: number; linhas: number; falhas: number }> {
  const supabase = criarClienteAdmin();
  const { data, error } = await supabase
    .from("smartads_contas_meta")
    .select("id, meta_ad_account_id, sigla_campanha, smartads_clientes!inner(ativo)")
    .eq("ativo", true)
    .eq("smartads_clientes.ativo", true);
  if (error) throw new Error(`Histórico diário: não consegui ler as contas (${error.message}).`);

  const grupos = new Map<string, ContaDoGrupo[]>();
  for (const c of data ?? []) {
    const act = c.meta_ad_account_id as string | null;
    if (!act) continue;
    grupos.set(act, [...(grupos.get(act) ?? []), { id: c.id as string, sigla: (c.sigla_campanha as string | null) || null }]);
  }

  const hoje = diaEmSaoPaulo(new Date().toISOString());
  const ontem = adicionarDias(hoje, -1);
  let linhasGravadas = 0;
  let falhas = 0;

  await mapearEmLotes([...grupos.entries()], async ([act, contas]) => {
    try {
      // O começo é o da conta mais atrasada do grupo: unidade nova na mesma conta de anúncio relê os 90 dias.
      const inicios = await Promise.all(
        contas.map(async (c) => {
          const { data: ultima, error: erroUltima } = await supabase
            .from("smartads_metricas_diarias")
            .select("dia")
            .eq("conta_id", c.id)
            .order("dia", { ascending: false })
            .limit(1);
          if (erroUltima) throw new Error(erroUltima.message);
          return inicioDaBusca(hoje, (ultima?.[0]?.dia as string | undefined) ?? null);
        })
      );
      const desde = inicios.sort()[0];

      const porConta = new Map<string, MetricaDiaria[]>();
      await comContaMeta(contas[0].id, async () => {
        if (contas.length === 1) {
          porConta.set(contas[0].id, somarPorDia(await obterInsightsRelatorio(act, { nivel: "account", desde, ate: ontem, porDia: true }), true));
          return;
        }
        const linhas: LinhaInsightRelatorio[] = [];
        for (let d = desde; d <= ontem; d = adicionarDias(d, DIAS_POR_FATIA)) {
          const fim = adicionarDias(d, DIAS_POR_FATIA - 1);
          const parte = await obterInsightsRelatorio(act, { nivel: "campaign", desde: d, ate: fim < ontem ? fim : ontem, porDia: true });
          if (parte.length >= LIMITE_LINHAS_META) throw new Error(`resposta da Meta cortada em ${LIMITE_LINHAS_META} linhas (${d})`);
          linhas.push(...parte);
        }
        for (const [id, ls] of separarPorSigla(linhas, contas)) porConta.set(id, somarPorDia(ls, false));
      });

      const registros = [...porConta].flatMap(([contaId, dias]) =>
        preencherDias(dias, desde, ontem, contas.length === 1).map((m) => ({
          conta_id: contaId,
          dia: m.dia,
          gasto_centavos: m.gastoCentavos,
          alcance: m.alcance,
          impressoes: m.impressoes,
          cliques: m.cliques,
          engajamentos: m.engajamentos,
          conversas: m.conversas,
        }))
      );
      if (registros.length === 0) return;
      const { error: erroGravar } = await supabase.from("smartads_metricas_diarias").upsert(registros, { onConflict: "conta_id,dia" });
      if (erroGravar) throw new Error(erroGravar.message);
      linhasGravadas += registros.length;
    } catch (e) {
      falhas++;
      console.error(`Histórico diário: falha na conta de anúncio ${act}:`, e instanceof Error ? e.message : e);
    }
  });

  if (grupos.size > 0 && falhas === grupos.size) throw new Error("Histórico diário: nenhuma conta pôde ser lida.");
  return { contas: grupos.size, linhas: linhasGravadas, falhas };
}

export interface TotaisHistorico {
  gastoCentavos: number;
  impressoes: number;
  cliques: number;
  engajamentos: number;
  conversas: number;
  diasComAnuncio: number;
  /** Dias realmente lidos da Meta; menor que o período = faltam dados, não "sem anúncio". */
  diasLidos: number;
}

export function totalizar(dias: MetricaDiaria[]): TotaisHistorico {
  return dias.reduce(
    (t, m) => ({
      gastoCentavos: t.gastoCentavos + m.gastoCentavos,
      impressoes: t.impressoes + m.impressoes,
      cliques: t.cliques + m.cliques,
      engajamentos: t.engajamentos + m.engajamentos,
      conversas: t.conversas + m.conversas,
      diasComAnuncio: t.diasComAnuncio + (m.gastoCentavos > 0 || m.impressoes > 0 ? 1 : 0),
      diasLidos: t.diasLidos + 1,
    }),
    { gastoCentavos: 0, impressoes: 0, cliques: 0, engajamentos: 0, conversas: 0, diasComAnuncio: 0, diasLidos: 0 }
  );
}

/** Histórico de uma empresa: por unidade, o período pedido (até ontem) e o período anterior de mesmo
 * tamanho. Com `contaId`, também o dia a dia daquela conta. null = conta fora da empresa. */
export async function lerHistoricoDiario(empresaId: string, dias: number, contaId?: string) {
  const supabase = criarClienteAdmin();
  let consulta = supabase
    .from("smartads_contas_meta")
    .select("id, smartads_clientes!inner(nome, empresa_id, ativo)")
    .eq("ativo", true)
    .eq("smartads_clientes.ativo", true)
    .eq("smartads_clientes.empresa_id", empresaId);
  if (contaId) consulta = consulta.eq("id", contaId);
  const { data: contas, error } = await consulta;
  if (error) throw new Error("Não consegui ler as unidades.");
  if (contaId && !contas?.length) return null;

  const hoje = diaEmSaoPaulo(new Date().toISOString());
  const desde = adicionarDias(hoje, -dias);
  const desdeAnterior = adicionarDias(hoje, -2 * dias);
  const ids = (contas ?? []).map((c) => c.id as string);
  // O Supabase devolve no máximo 1000 linhas por consulta: lê em páginas.
  const porConta = new Map<string, MetricaDiaria[]>(ids.map((id) => [id, []]));
  for (let de = 0; ids.length > 0; de += 1000) {
    const { data: pagina, error: erroPagina } = await supabase
      .from("smartads_metricas_diarias")
      .select("conta_id, dia, gasto_centavos, alcance, impressoes, cliques, engajamentos, conversas")
      .in("conta_id", ids)
      .gte("dia", desdeAnterior)
      .order("dia", { ascending: true })
      .order("conta_id", { ascending: true })
      .range(de, de + 999);
    if (erroPagina) throw new Error("Não consegui ler o histórico.");
    for (const l of pagina ?? []) {
      porConta.get(l.conta_id as string)?.push({ dia: l.dia, gastoCentavos: l.gasto_centavos, alcance: l.alcance, impressoes: l.impressoes, cliques: l.cliques, engajamentos: l.engajamentos, conversas: l.conversas });
    }
    if (!pagina || pagina.length < 1000) break;
  }

  return {
    desde,
    ate: adicionarDias(hoje, -1),
    unidades: (contas ?? []).map((c) => {
      const cliente = (Array.isArray(c.smartads_clientes) ? c.smartads_clientes[0] : c.smartads_clientes) as { nome: string };
      const tudo = porConta.get(c.id as string) ?? [];
      const atual = tudo.filter((m) => m.dia >= desde);
      return {
        contaId: c.id as string,
        unidade: cliente.nome,
        /** Último dia lido da Meta (null = ainda não há histórico desta unidade). */
        ultimoDiaLido: tudo[tudo.length - 1]?.dia ?? null,
        total: totalizar(atual),
        periodoAnterior: totalizar(tudo.filter((m) => m.dia < desde)),
        ...(contaId ? { porDia: atual } : {}),
      };
    }),
  };
}
