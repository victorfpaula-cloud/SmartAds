import { NextResponse, type NextRequest } from "next/server";
import { listarCampanhas, listarConjuntosDaConta, obterCampanhas, obterCriativosPorCampanha, obterInsightsConta } from "@/lib/meta/api";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { comContaMeta } from "@/lib/meta/conexao";
import { ErroMetaNaoConectado } from "@/lib/meta/token";
import { ErroGraphAPIException } from "@/lib/meta/erros";
import { cliquesNoLinkDe, conversasDe } from "@/lib/mensagensECliques";
import { agruparPorCampanha, conjuntoDoOrcamento, guardarLeitura, lerCopiaDoBanco, orcamentoDaCampanha } from "@/lib/listaDeCampanhas";

export const dynamic = "force-dynamic";

/** Gasto, mensagens e cliques de cada campanha na vida inteira dela ("maximum" = até 37 meses, o teto da API).
 * Com mensagens e cliques o pedido é maior: se a Meta não der conta, repete só com o gasto, que é o de sempre. */
async function lerDesdeOComeco(adAccountId: string) {
  const pedido = { nivel: "campaign", datePreset: "maximum", porDia: false } as const;
  try {
    return { linhas: await obterInsightsConta(adAccountId, { ...pedido, comAcoes: true }), comAcoes: true };
  } catch {
    return { linhas: await obterInsightsConta(adAccountId, pedido).catch(() => null), comAcoes: false };
  }
}

/** Campanhas de uma conta, com gasto acumulado (insights) e o tipo_modelo/id local cruzados pelo
 * ID da campanha na Meta — alimenta o painel "Campanhas no ar". */
export async function GET(request: NextRequest) {
  const contaId = request.nextUrl.searchParams.get("contaId");
  const after = request.nextUrl.searchParams.get("after") ?? undefined;
  if (!contaId) {
    return NextResponse.json({ erro: "Informe a conta." }, { status: 400 });
  }

  const supabase = criarClienteAdmin();
  const { data: conta, error: erroConta } = await supabase
    .from("smartads_contas_meta")
    .select("meta_ad_account_id")
    .eq("id", contaId)
    .single();

  if (erroConta || !conta) {
    return NextResponse.json({ erro: "Conta não encontrada." }, { status: 404 });
  }

  try {
    const [pagina, { linhas: insights, comAcoes }, { data: cache }, conjuntos, insightsMes, criativos, copia] = await Promise.all([
      // limit 50 (não o padrão de 10 de listarCampanhas) — com 10 por página, uma conta com mais
      // de 10 campanhas cadastradas podia ter uma campanha ATIVA fora da primeira página, escondida
      // até alguém clicar em "Carregar mais campanhas" (ninguém clica achando que só tem histórico
      // antigo ali). 50 cobre a esmagadora maioria das contas numa página só, sem round-trip extra.
      listarCampanhas(conta.meta_ad_account_id, { limit: 50, after }),
      // Falha aqui não derruba a lista: as campanhas aparecem sem o gasto total, as mensagens e os cliques.
      lerDesdeOComeco(conta.meta_ad_account_id),
      supabase
        .from("smartads_campanhas_criadas")
        .select("id, meta_campaign_id, meta_adset_id, tipo_modelo, meta_ad_ids")
        .eq("conta_id", contaId),
      // Orçamento fica no conjunto de anúncios, não na campanha — sem isso a coluna vinha vazia.
      // Falha aqui não derruba a tela: cai no orçamento da campanha (que existe em campanhas CBO).
      listarConjuntosDaConta(conta.meta_ad_account_id).catch(() => null),
      // Gasto do mês corrente por campanha (Meta "this_month", em reais) — a coluna "Gasto no mês" e a
      // soma do cartão do topo, pra dar pra conferir o total contra o Gerenciador campanha a campanha.
      obterInsightsConta(conta.meta_ad_account_id, { nivel: "campaign", datePreset: "this_month", porDia: false }).catch(
        () => null
      ),
      // Miniatura + legenda do post de cada campanha (best-effort: sem isso a tela só não mostra a foto).
      comContaMeta(contaId, () => obterCriativosPorCampanha(conta.meta_ad_account_id)).catch(() => null),
      // A última lista guardada, pra deixá-la igual ao que a Meta responder agora (ver guardarLeitura).
      lerCopiaDoBanco(conta.meta_ad_account_id).catch(() => null),
    ]);
    const { proximoCursor } = pagina;
    // No ar e mais antiga que a primeira página: vem junto. Sem isto ela ficava na tela como na última
    // leitura guardada, sem gasto e sem mostrar que foi pausada em outro lugar.
    const vieram = new Set(pagina.campanhas.map((c) => c.id));
    const maisAntigas = !after && proximoCursor ? (copia?.guardadas ?? []).map((g) => g.meta_campaign_id).filter((id) => !vieram.has(id)) : [];
    const campanhas = maisAntigas.length
      ? [...pagina.campanhas, ...(await comContaMeta(contaId, () => obterCampanhas(maisAntigas)).catch(() => []))]
      : pagina.campanhas;

    const gastoMesPorCampanha = new Map((insightsMes ?? []).map((i) => [i.campaign_id, Number(i.spend ?? 0)]));
    const gastoMesTotalReais = insightsMes ? [...gastoMesPorCampanha.values()].reduce((a, b) => a + b, 0) : null;

    const totalPorCampanha = new Map((insights ?? []).map((i) => [i.campaign_id, i]));
    const cachePorCampanha = new Map((cache ?? []).map((c) => [c.meta_campaign_id, c]));

    const conjuntosPorCampanha = agruparPorCampanha(conjuntos);
    const linhas = campanhas.map((campanha) => {
      const conjuntosDela = conjuntosPorCampanha.get(campanha.id) ?? [];
      const orcamento = orcamentoDaCampanha(campanha, conjuntosDela);
      return {
        ...campanha,
        criativo: criativos?.get(campanha.id) ?? null,
        // A Meta não respondeu o gasto: null ("não sei"), nunca um zero que parece verdade.
        spendTotal: insights ? totalPorCampanha.get(campanha.id)?.spend ?? "0" : null,
        conversas: insights && comAcoes ? conversasDe(totalPorCampanha.get(campanha.id)) : null,
        cliques: insights && comAcoes ? cliquesNoLinkDe(totalPorCampanha.get(campanha.id)) : null,
        gastoMesReais: insightsMes ? gastoMesPorCampanha.get(campanha.id) ?? 0 : null,
        local: cachePorCampanha.get(campanha.id) ?? null,
        orcamentoDiarioCentavos: orcamento.diarioCentavos,
        orcamentoVitalicioCentavos: orcamento.vitalicioCentavos,
        ...(conjuntos ? { conjuntoId: conjuntoDoOrcamento(conjuntosDela) } : {}),
      };
    });

    const lidaEm = new Date().toISOString();
    await guardarLeitura({ copia, lidas: campanhas, conjuntos, completa: !after && !proximoCursor, em: lidaEm }).catch(() => {});

    return NextResponse.json({ campanhas: linhas, proximoCursor, gastoMesTotalReais, lidaEm });
  } catch (erro) {
    if (erro instanceof ErroMetaNaoConectado) {
      return NextResponse.json({ erro: erro.message, naoConectado: true }, { status: 409 });
    }
    if (erro instanceof ErroGraphAPIException) {
      return NextResponse.json({ erro: erro.message }, { status: 502 });
    }
    return NextResponse.json({ erro: "Falha ao buscar campanhas." }, { status: 500 });
  }
}
