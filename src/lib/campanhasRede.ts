import { criarClienteAdmin } from "@/lib/supabase/admin";
import { contaSemSaldo } from "@/lib/financeiro/situacaoConta";
import { campanhaAtivaAgora, listarConjuntosDaConta, listarTodasCampanhas, obterInsightsConta } from "@/lib/meta/api";
import { mesAtualEmSaoPaulo, terminou } from "@/lib/tempoSaoPaulo";
import { resumirBoost, SEM_BOOST, type ResumoBoostConta } from "@/lib/boostResumo";
import { mapearEmLotes } from "@/lib/lotes";
import { agruparPorCampanha, donaDaCampanha, linhaGuardada, type LinhaGuardada } from "@/lib/listaDeCampanhas";

export const ROTULO_OBJETIVO: Record<string, string> = {
  OUTCOME_ENGAGEMENT: "Engajamento",
  OUTCOME_AWARENESS: "Alcance",
  OUTCOME_LEADS: "Geração de cadastros",
  OUTCOME_TRAFFIC: "Tráfego / cliques",
  OUTCOME_SALES: "Vendas",
  OUTCOME_APP_PROMOTION: "Promoção de app",
};

/** Por quanto tempo o snapshot de uma conta vale quando a Meta não responde (a rotina roda 2x/dia). */
const HORAS_VALIDADE_SNAPSHOT = 48;

export function limiteSnapshotAntigo(agoraIso: string): string {
  return new Date(new Date(agoraIso).getTime() - HORAS_VALIDADE_SNAPSHOT * 3_600_000).toISOString();
}

/** Recalcula o snapshot de TODAS as campanhas ativas das unidades de franquia — só é chamado pelo
 * cron (ver /api/cron/campanhas-rede e vercel.json), 2x/dia, nunca por uma visita à tela. Antes
 * disso não existia panorama nenhum entre unidades: só dava pra ver campanha por campanha dentro de
 * cada conta. Em lotes (mapearEmLotes) — corta o tempo total sem arriscar rate limit da Meta.
 *
 * Grava o snapshot de CADA conta assim que ela termina de ser processada, em vez de acumular tudo
 * em memória e só gravar no final (era assim antes, e por isso essa tabela nunca tinha uma linha
 * sequer em produção: com 18+ contas em lotes sequenciais de 5, cada uma com paginação de até 5
 * páginas na Meta, a function do Vercel estourava o tempo antes de chegar no delete+insert final —
 * nada era salvo, nem das contas que já tinham terminado. Mesmo raciocínio de robustez já usado no
 * financeiro e no /api/saude (ver atualizarCacheFinanceiroDaConta e /api/saude/route.ts): se a
 * function for interrompida no meio, o que já rodou continua salvo.
 *
 * Grava também em smartads_cron_diagnostico (início, quantas contas achou, quantas linhas gravou,
 * erro cru se algo explodir) — depois do fix acima, essa tabela CONTINUOU vazia mesmo passado o
 * horário do cron, sem nenhum jeito de saber por quê a partir daqui (sem acesso a runtime logs do
 * Vercel nesse ambiente). Isso dá um jeito de inspecionar direto pelo Supabase o que aconteceu na
 * última rodada, em vez de continuar tentando corrigir às cegas.
 *
 * Agrupa por meta_ad_account_id ANTES de bater na Meta — duas contas locais (ex: "Dona Baunilha
 * Principal" e "Dona Baunilha Expansão") podem apontar pra a MESMA conta de anúncio (ver
 * sigla_campanha em smartads_contas_meta), e antes disso cada uma buscava e gravava a lista
 * inteira de campanhas daquela conta de anúncio, duplicando tudo nas duas. Agora busca a Meta uma
 * vez só por conta de anúncio, e quando mais de uma conta local compartilha ela, separa as
 * campanhas por sigla: a que tem "(SIGLA)" no nome (mesmo prefixo que criarCampanhaCompleta grava,
 * "🤖 (SIGLA) nome") vai pra conta local com essa sigla configurada; o resto vai pra conta local
 * SEM sigla (a "base"). Efeito colateral bom: também corta chamada repetida à Meta pra mesma conta
 * de anúncio. */
export async function recalcularCampanhasRede(): Promise<{ contasVerificadas: number; campanhasAtivas: number }> {
  const supabase = criarClienteAdmin();

  const { data: diagnostico } = await supabase
    .from("smartads_cron_diagnostico")
    .insert({ cron: "campanhas-rede" })
    .select("id")
    .single();
  const diagnosticoId = diagnostico?.id as string | undefined;

  try {
    const { data: clientes, error: erroClientes } = await supabase
      .from("smartads_clientes")
      .select("id, smartads_contas_meta(*)")
      .eq("ativo", true);

    if (erroClientes) throw new Error(`Falha ao buscar clientes: ${erroClientes.message}`);

    const contas = (clientes ?? []).flatMap((cliente: any) =>
      (cliente.smartads_contas_meta as any[]).filter((conta) => conta.ativo)
    );

    if (diagnosticoId) {
      await supabase
        .from("smartads_cron_diagnostico")
        .update({ contas_encontradas: contas.length })
        .eq("id", diagnosticoId);
    }

    const agora = new Date().toISOString();

    const gruposPorContaDeAnuncio = new Map<string, typeof contas>();
    for (const conta of contas) {
      const grupo = gruposPorContaDeAnuncio.get(conta.meta_ad_account_id) ?? [];
      grupo.push(conta);
      gruposPorContaDeAnuncio.set(conta.meta_ad_account_id, grupo);
    }

    const contagens = await mapearEmLotes([...gruposPorContaDeAnuncio.values()], async (contasDoGrupo): Promise<number> => {
      const adAccountId = contasDoGrupo[0].meta_ad_account_id;
      // Falha da Meta não é "conta sem campanha": nesse caso o snapshot anterior fica (ver a troca abaixo).
      let leituraOk = true;
      const falhou = () => {
        leituraOk = false;
        return [];
      };
      const campanhasAtivasMeta = (await listarTodasCampanhas(adAccountId).catch(falhou)).filter((c) => campanhaAtivaAgora(c));

      // Orçamento e término de cada campanha: o SmartAds grava os dois no CONJUNTO, não na campanha.
      // Sem ler os conjuntos, a troca apagaria o orçamento e o prazo que já estavam certos.
      const conjuntos = campanhasAtivasMeta.length ? await listarConjuntosDaConta(adAccountId).catch(falhou) : [];
      const conjuntosPorCampanha = agruparPorCampanha(conjuntos);

      const linhasPorConta = new Map<string, LinhaGuardada[]>();
      for (const campanha of campanhasAtivasMeta) {
        const conta = donaDaCampanha(contasDoGrupo, campanha.name);
        if (!conta) continue; // compartilhada, sem sigla batendo e sem conta "base" configurada — ignora
        const linhas = linhasPorConta.get(conta.id) ?? [];
        linhas.push(linhaGuardada(conta.id, campanha, conjuntosPorCampanha.get(campanha.id) ?? []));
        linhasPorConta.set(conta.id, linhas);
      }

      // Gasto do mês corrente (Meta "this_month", em reais). Conta de anúncio de uma unidade só: o
      // total da própria conta (nível "account") — é o número exato que o Gerenciador mostra, inclui
      // campanha já excluída ou encerrada. Conta compartilhada por mais de uma unidade: soma campanha
      // a campanha, dividindo por sigla como nas campanhas. Se a Meta falhar aqui, não grava nada
      // (mantém o valor anterior em vez de zerar por engano).
      const gastoMesPorConta = new Map<string, number>(contasDoGrupo.map((c) => [c.id, 0]));
      let gastoMesOk = false;
      if (contasDoGrupo.length === 1) {
        const linhas = await obterInsightsConta(adAccountId, {
          nivel: "account",
          datePreset: "this_month",
          porDia: false,
        }).catch(() => null);
        if (linhas) {
          const totalReais = linhas.reduce((soma, l) => soma + Number(l.spend ?? 0), 0);
          gastoMesPorConta.set(contasDoGrupo[0].id, Math.round(totalReais * 100));
          gastoMesOk = true;
        }
      } else {
        const linhas = await obterInsightsConta(adAccountId, {
          nivel: "campaign",
          datePreset: "this_month",
          porDia: false,
        }).catch(() => null);
        if (linhas) {
          for (const linha of linhas) {
            const conta = donaDaCampanha(contasDoGrupo, linha.campaign_name ?? "");
            if (!conta) continue;
            gastoMesPorConta.set(
              conta.id,
              (gastoMesPorConta.get(conta.id) ?? 0) + Math.round(Number(linha.spend ?? 0) * 100)
            );
          }
          gastoMesOk = true;
        }
      }
      if (gastoMesOk) {
        await supabase.from("smartads_gasto_mes_cache").upsert(
          [...gastoMesPorConta.entries()].map(([contaId, gasto]) => ({
            conta_id: contaId,
            mes: mesAtualEmSaoPaulo(),
            gasto_mes_centavos: gasto,
            atualizado_em: agora,
          })),
          { onConflict: "conta_id" }
        );
      }

      // Troca o snapshot de CADA conta local do grupo (não a tabela inteira) — uma campanha
      // pausada/encerrada, ou que mudou de sigla, some sozinha da lista dela nessa substituição.
      let totalGrupo = 0;
      for (const conta of contasDoGrupo) {
        if (!leituraOk) {
          // Mantém os últimos números bons; só descarta o que passou da validade, pra uma conta que a
          // Meta nunca mais deixou ler não ficar mostrando campanha antiga pra sempre.
          await supabase
            .from("smartads_campanhas_rede_cache")
            .delete()
            .eq("conta_id", conta.id)
            .lt("atualizado_em", limiteSnapshotAntigo(agora));
          continue;
        }
        const linhas = linhasPorConta.get(conta.id) ?? [];
        const { error: erroDelete } = await supabase
          .from("smartads_campanhas_rede_cache")
          .delete()
          .eq("conta_id", conta.id);
        if (erroDelete) throw new Error(`Falha ao limpar cache da conta ${conta.id}: ${erroDelete.message}`);

        if (linhas.length > 0) {
          const { error: erroInsert } = await supabase
            .from("smartads_campanhas_rede_cache")
            // upsert: duas atualizações ao mesmo tempo (rotina + "Atualizar agora") não se derrubam.
            .upsert(linhas.map((l) => ({ ...l, atualizado_em: agora })), { onConflict: "conta_id,meta_campaign_id" });
          if (erroInsert) throw new Error(`Falha ao gravar cache da conta ${conta.id}: ${erroInsert.message}`);
        }
        totalGrupo += linhas.length;
      }
      // A hora da leitura da LISTA, separada da do gasto: quando a Meta recusa só a lista, a tela
      // consegue dizer de quando ela é em vez de parecer recém-atualizada.
      if (leituraOk) {
        await supabase
          .from("smartads_gasto_mes_cache")
          .update({ campanhas_lidas_em: agora })
          .in("conta_id", contasDoGrupo.map((c) => c.id));
      }

      return totalGrupo;
    });

    const campanhasAtivas = contagens.reduce((soma, n) => soma + n, 0);

    if (diagnosticoId) {
      await supabase
        .from("smartads_cron_diagnostico")
        .update({ linhas_gravadas: campanhasAtivas, finalizado_em: new Date().toISOString() })
        .eq("id", diagnosticoId);
    }

    return { contasVerificadas: contas.length, campanhasAtivas };
  } catch (erro) {
    if (diagnosticoId) {
      await supabase
        .from("smartads_cron_diagnostico")
        .update({
          erro: erro instanceof Error ? erro.message : String(erro),
          finalizado_em: new Date().toISOString(),
        })
        .eq("id", diagnosticoId);
    }
    throw erro;
  }
}

/** A rotina lê as listas às 6h e às 18h: passou disto, a última tentativa falhou nesta conta. */
const HORAS_LISTA_EM_DIA = 14;

const listaAntiga = (lidaEm: string, agora: number) => agora - Date.parse(lidaEm) > HORAS_LISTA_EM_DIA * 3_600_000;

/** De quando é o panorama: a leitura mais antiga entre as contas em dia. Abrir uma unidade atualiza só a
 * lista dela, então a mais nova não vale pra rede inteira; e a conta que a última rodada não conseguiu
 * ler não puxa a hora de todas pra trás (ela ganha o próprio aviso). */
export function horaDoPanorama(lidasEm: string[], agora = Date.now()): string | null {
  const ordenadas = [...lidasEm].sort((x, y) => Date.parse(x) - Date.parse(y));
  return ordenadas.find((l) => !listaAntiga(l, agora)) ?? ordenadas[ordenadas.length - 1] ?? null;
}

export interface BoostDaUnidade extends ResumoBoostConta {
  clienteId: string;
  /** Sem Instagram vinculado não há de onde tirar o post — o boost nem se aplica. */
  temInstagram: boolean;
  ativo: boolean;
  publicoId: string | null;
  /** O valor configurado para cada boost novo, por dia. */
  orcamentoCentavos: number | null;
  duracaoDias: number;
  nomeExibicao: string | null;
  metaAdAccountNome: string | null;
  metaAdAccountId: string;
}

export interface UnidadeRedeResumo {
  contaId: string;
  empresaId: string | null;
  empresaNome: string;
  empresaTipo: "individual" | "franquia" | null;
  clienteNome: string;
  contaNome: string;
  /** null = essa conta ainda não foi calculada pelo cron (conta nova, ou o cron ainda não rodou desde
   * que ela entrou) — diferente de 0, que é "calculada e sem campanha no ar". */
  campanhasAtivas: number | null;
  /** Gasto do mês corrente, em centavos; null = ainda não calculado neste mês. */
  gastoMesCentavos: number | null;
  /** A última rodada não conseguiu ler as campanhas desta conta: de quando é a lista que está valendo. */
  listaAntigaDe: string | null;
  /** Conta pré-paga sem saldo: as campanhas "ativas" na Meta não estão entregando de verdade. */
  semSaldo: boolean;
  boost: BoostDaUnidade;
}

/** Uma linha por unidade: quantas campanhas ativas e quanto já gastou no mês. Tudo do cache
 * (campanhas ativas + gasto do mês, atualizados juntos pelo cron 2x/dia) — a tela nunca bate na
 * Meta. Unidade sem campanha ativa também entra, com 0. `apenasFranquia` limita às unidades de rede
 * (Central da rede); sem isso vêm todas as contas, de qualquer empresa (menu Campanhas). */
export async function obterResumoPorUnidade(opcoes: { apenasFranquia: boolean; empresaId?: string }): Promise<{
  unidades: UnidadeRedeResumo[];
  atualizadoEm: string | null;
}> {
  const supabase = criarClienteAdmin();
  let consultaClientes = supabase
    .from("smartads_clientes")
    .select(
      opcoes.apenasFranquia
        ? "id, nome, smartads_empresas!inner(id, nome, tipo), smartads_contas_meta(*)"
        : "id, nome, smartads_empresas(id, nome, tipo), smartads_contas_meta(*)"
    )
    .eq("ativo", true);
  if (opcoes.apenasFranquia) consultaClientes = consultaClientes.eq("smartads_empresas.tipo", "franquia");
  if (opcoes.empresaId) consultaClientes = consultaClientes.eq("empresa_id", opcoes.empresaId);

  const [{ data: cacheCampanhas }, { data: cacheGasto }, { data: clientes }, { data: financeiro }, { data: tentativas }] = await Promise.all([
    supabase.from("smartads_campanhas_rede_cache").select("conta_id, nome, orcamento_diario_centavos, fim_em"),
    supabase.from("smartads_gasto_mes_cache").select("conta_id, mes, gasto_mes_centavos, atualizado_em, campanhas_lidas_em"),
    consultaClientes,
    supabase.from("smartads_financeiro_cache").select("conta_id, saldo_disponivel_centavos, conta_pre_paga"),
    supabase
      .from("smartads_boost_automatico_log")
      .select("conta_id, sucesso, erro_mensagem, created_at")
      .gte("created_at", new Date(Date.now() - 30 * 86_400_000).toISOString())
      .order("created_at", { ascending: false }),
  ]);
  const agora = Date.now();
  const semSaldoPorConta = new Map(
    (financeiro ?? []).map((f) => [f.conta_id, contaSemSaldo(f.saldo_disponivel_centavos, f.conta_pre_paga)])
  );

  const ativasPorConta = new Map<string, number>();
  for (const linha of cacheCampanhas ?? []) {
    ativasPorConta.set(linha.conta_id, (ativasPorConta.get(linha.conta_id) ?? 0) + (terminou(linha.fim_em, agora) ? 0 : 1));
  }
  const mesAtual = mesAtualEmSaoPaulo();
  const gastoPorConta = new Map(
    (cacheGasto ?? []).filter((g) => g.mes === mesAtual).map((g) => [g.conta_id, g.gasto_mes_centavos as number])
  );

  const lidaEmPorConta = new Map((cacheGasto ?? []).map((g) => [g.conta_id, (g.campanhas_lidas_em ?? g.atualizado_em) as string]));

  const contasAtivas = ((clientes ?? []) as any[]).flatMap((cliente) =>
    (cliente.smartads_contas_meta as any[]).filter((c) => c.ativo)
  );
  const resumoBoost = resumirBoost({ contas: contasAtivas, linhas: cacheCampanhas ?? [], tentativas: tentativas ?? [] }, agora);

  const unidades: UnidadeRedeResumo[] = [];
  for (const cliente of (clientes ?? []) as any[]) {
    const empresa = cliente.smartads_empresas;
    for (const conta of (cliente.smartads_contas_meta as any[]).filter((c) => c.ativo)) {
      const lidaEm = lidaEmPorConta.get(conta.id);
      unidades.push({
        contaId: conta.id,
        empresaId: empresa?.id ?? null,
        empresaNome: empresa?.nome ?? "Sem empresa",
        empresaTipo: empresa?.tipo ?? null,
        clienteNome: cliente.nome,
        contaNome: conta.nome_exibicao || conta.meta_ad_account_nome || conta.meta_ad_account_id,
        campanhasAtivas:
          ativasPorConta.has(conta.id) || gastoPorConta.has(conta.id) ? ativasPorConta.get(conta.id) ?? 0 : null,
        gastoMesCentavos: gastoPorConta.has(conta.id) ? gastoPorConta.get(conta.id)! : null,
        listaAntigaDe: lidaEm && listaAntiga(lidaEm, agora) ? lidaEm : null,
        semSaldo: semSaldoPorConta.get(conta.id) ?? false,
        boost: {
          clienteId: cliente.id,
          temInstagram: Boolean(conta.instagram_business_id),
          ativo: Boolean(conta.boost_automatico_ativo),
          publicoId: conta.boost_automatico_publico_id ?? null,
          orcamentoCentavos: conta.boost_automatico_orcamento_centavos ?? null,
          duracaoDias: conta.boost_automatico_duracao_dias ?? 3,
          ...(resumoBoost.get(conta.id) ?? SEM_BOOST),
          nomeExibicao: conta.nome_exibicao ?? null,
          metaAdAccountNome: conta.meta_ad_account_nome ?? null,
          metaAdAccountId: conta.meta_ad_account_id,
        },
      });
    }
  }
  unidades.sort(
    (a, b) => (b.campanhasAtivas ?? 0) - (a.campanhasAtivas ?? 0) || a.clienteNome.localeCompare(b.clienteNome)
  );

  const lidasEm = contasAtivas.map((c) => lidaEmPorConta.get(c.id)).filter((l): l is string => Boolean(l));
  return { unidades, atualizadoEm: horaDoPanorama(lidasEm, agora) };
}

/** Central da rede: só as unidades de franquia. */
export function obterResumoRedePorUnidade() {
  return obterResumoPorUnidade({ apenasFranquia: true });
}
