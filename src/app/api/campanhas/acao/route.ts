import { NextResponse, type NextRequest } from "next/server";
import { barrarGastoDeAgente } from "@/lib/agente/limite";
import {
  pausarCampanha,
  ativarCampanha,
  definirOrcamentoConjunto,
  contaDeAnuncioDoObjeto,
  donoDoConjunto,
  obterCampanhaComConjuntos,
} from "@/lib/meta/api";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { registrarAcao } from "@/lib/meta/acoesLog";
import { comContaMeta } from "@/lib/meta/conexao";
import { ErroMetaNaoConectado } from "@/lib/meta/token";
import { ErroGraphAPIException } from "@/lib/meta/erros";
import {
  comMudancaAplicada,
  esquecerCampanha,
  guardarLeitura,
  lerCopiaDoBanco,
  orcamentoDaCampanha,
  type MudancaDeCampanha,
} from "@/lib/listaDeCampanhas";

export const dynamic = "force-dynamic";

type Corpo =
  | { acao: "pausar" | "ativar"; campaignId: string; contaId: string }
  | { acao: "orcamento"; adsetId: string; tipo: "diario" | "vitalicio"; valorCentavos: number; contaId: string };

/** Ações rápidas do painel "Campanhas no ar" — pausar/ativar e editar orçamento inline. Devolve como a
 * campanha ficou na Meta, pra tela trocar só aquela linha em vez de reler a conta inteira. */
export async function POST(request: NextRequest) {
  const corpo = (await request.json().catch(() => null)) as Corpo | null;
  if (!corpo) {
    return NextResponse.json({ erro: "Requisição inválida." }, { status: 400 });
  }
  if (corpo.acao === "orcamento" && (!Number.isInteger(corpo.valorCentavos) || corpo.valorCentavos <= 0)) {
    return NextResponse.json({ erro: "Informe um orçamento maior que zero." }, { status: 400 });
  }

  if (corpo.acao === "orcamento") {
    const barrado = barrarGastoDeAgente(request, corpo.valorCentavos, corpo.tipo);
    if (barrado) return barrado;
  }

  try {
    // IDs de campanha/conjunto não dizem de qual conta são — usa a conexão da Meta da conta.
    const feito = await comContaMeta(corpo.contaId, async () => {
      // O id da campanha/conjunto tem de ser da conta informada (não dá pra mexer em campanha de outra).
      const [{ data: conta }, dono] = await Promise.all([
        criarClienteAdmin().from("smartads_contas_meta").select("meta_ad_account_id").eq("id", corpo.contaId).maybeSingle(),
        corpo.acao === "orcamento"
          ? donoDoConjunto(corpo.adsetId)
          : contaDeAnuncioDoObjeto(corpo.campaignId).then((c) => ({ conta: c, campanhaId: corpo.campaignId as string | null })),
      ]);
      if (!conta || (dono.conta && dono.conta !== conta.meta_ad_account_id)) return null;
      let mudanca: MudancaDeCampanha;
      if (corpo.acao === "pausar") {
        await pausarCampanha(corpo.campaignId);
        mudanca = { status: "PAUSED" };
      } else if (corpo.acao === "ativar") {
        await ativarCampanha(corpo.campaignId);
        mudanca = { status: "ACTIVE" };
      } else if (corpo.acao === "orcamento") {
        await definirOrcamentoConjunto(corpo.adsetId, corpo.tipo, corpo.valorCentavos);
        mudanca = { conjuntoId: corpo.adsetId, tipo: corpo.tipo, valorCentavos: corpo.valorCentavos };
      } else {
        return null;
      }
      // A mudança já valeu: se esta conferência falhar, a resposta continua sendo "deu certo".
      const lida = dono.campanhaId ? await obterCampanhaComConjuntos(dono.campanhaId).catch(() => null) : null;
      return {
        adAccountId: conta.meta_ad_account_id as string,
        campanhaId: dono.campanhaId,
        depois: lida ? comMudancaAplicada(lida, mudanca) : null,
      };
    });
    if (!feito) {
      return NextResponse.json({ erro: "Ação inválida." }, { status: 400 });
    }

    const { depois } = feito;
    await Promise.all([
      registrarAcao({
        contaId: corpo.contaId,
        acao: corpo.acao,
        payload: corpo as unknown as Record<string, unknown>,
        sucesso: true,
      }),
      // A lista guardada acompanha: quem abrir a tela em seguida já vê a campanha como ficou.
      (async () => {
        if (depois) {
          await guardarLeitura({ copia: await lerCopiaDoBanco(feito.adAccountId), lidas: [depois.campanha], conjuntos: depois.conjuntos, completa: false });
        } else if (corpo.acao === "pausar") {
          await esquecerCampanha(corpo.campaignId);
        }
      })().catch(() => {}),
    ]);

    const orcamento = depois ? orcamentoDaCampanha(depois.campanha, depois.conjuntos) : null;
    return NextResponse.json({
      ok: true,
      campanha:
        depois && orcamento
          ? {
              id: depois.campanha.id,
              status: depois.campanha.status,
              effective_status: depois.campanha.effective_status,
              orcamentoDiarioCentavos: orcamento.diarioCentavos,
              orcamentoVitalicioCentavos: orcamento.vitalicioCentavos,
            }
          : null,
    });
  } catch (erro) {
    const mensagem =
      erro instanceof ErroMetaNaoConectado || erro instanceof ErroGraphAPIException
        ? erro.message
        : "Falha ao executar a ação.";

    await registrarAcao({
      contaId: corpo.contaId,
      acao: corpo.acao,
      payload: corpo as unknown as Record<string, unknown>,
      sucesso: false,
      erroMensagem: mensagem,
    });

    const status = erro instanceof ErroMetaNaoConectado ? 409 : 502;
    return NextResponse.json({ erro: mensagem }, { status });
  }
}
