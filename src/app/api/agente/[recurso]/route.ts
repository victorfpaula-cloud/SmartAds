import { NextResponse, type NextRequest } from "next/server";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { veioDeAgente } from "@/lib/agente/limite";
import { obterResumoPorUnidade } from "@/lib/campanhasRede";
import { gerarAlertas } from "@/lib/alertas";
import { coletarFinanceiro } from "@/lib/financeiro/coletarFinanceiro";
import { obterRelatorioPostagens } from "@/lib/relatorioPostagens";
import { lerAnaliseTrafego } from "@/lib/analiseTrafego";
import { PERIODOS_ANALISE } from "@/lib/analiseTrafego";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Consultas para agentes (chave de leitura ou total). Só leitura: tudo vem do que o app já guarda
 * (nunca devolve tokens nem segredos; as colunas são escolhidas uma a uma). O middleware já conferiu
 * a chave; aqui só se confirma que a chamada veio dele. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ recurso: string }> }) {
  if (!veioDeAgente(request)) return NextResponse.json({ erro: "Chave de agente necessária." }, { status: 401 });
  const { recurso } = await params;
  const empresaId = request.nextUrl.searchParams.get("empresa") ?? "";

  if (recurso === "empresas") {
    const { data } = await criarClienteAdmin().from("smartads_empresas").select("id, nome, tipo").order("nome");
    return NextResponse.json({ empresas: data ?? [] });
  }

  if (!UUID.test(empresaId)) return NextResponse.json({ erro: "Informe ?empresa=<id> (veja /api/agente/empresas)." }, { status: 400 });
  const { data: empresa } = await criarClienteAdmin().from("smartads_empresas").select("id, nome, tipo").eq("id", empresaId).maybeSingle();
  if (!empresa) return NextResponse.json({ erro: "Empresa não encontrada." }, { status: 404 });

  try {
    if (recurso === "unidades") {
      const { unidades, atualizadoEm } = await obterResumoPorUnidade({ apenasFranquia: false, empresaId });
      return NextResponse.json({
        empresa,
        atualizadoEm,
        unidades: unidades.map((u) => ({
          contaId: u.contaId,
          clienteId: u.boost.clienteId,
          unidade: u.clienteNome,
          campanhasAtivas: u.campanhasAtivas,
          gastoMesCentavos: u.gastoMesCentavos,
          semSaldo: u.semSaldo,
          boost: {
            ativo: u.boost.ativo,
            orcamentoCentavos: u.boost.orcamentoCentavos,
            duracaoDias: u.boost.duracaoDias,
            noAr: u.boost.noAr,
            falha: u.boost.falha ? { erro: u.boost.falha.erroMensagem, em: u.boost.falha.criadoEm } : null,
            temInstagram: u.boost.temInstagram,
          },
        })),
      });
    }
    if (recurso === "alertas") return NextResponse.json({ empresa, alertas: await gerarAlertas(empresaId) });
    if (recurso === "financeiro") {
      const contas = await coletarFinanceiro(empresaId);
      return NextResponse.json({
        empresa,
        contas: contas.map((c) => ({
          contaId: c.contaId,
          unidade: c.clienteNome,
          saldoDisponivelCentavos: c.saldoDisponivelCentavos,
          mediaDiariaCentavos: c.mediaDiariaCentavos,
          gasto7diasCentavos: c.gasto7diasCentavos,
          gastoMesCentavos: c.gastoMesCentavos,
          projecaoMensalCentavos: c.projecaoMensalCentavos,
          orcamentoMensalCentavos: c.orcamentoMensalCentavos,
          boostAtivo: c.boostAutomaticoAtivo,
          boostOrcamentoDiarioCentavos: c.boostOrcamentoDiarioCentavos,
          atualizadoEm: c.atualizadoEm,
          erro: c.erro,
        })),
      });
    }
    if (recurso === "radar") {
      const lista = await obterRelatorioPostagens(empresaId);
      return NextResponse.json({
        empresa,
        unidades: lista.map((u) => ({
          contaId: u.contaId,
          unidade: u.clienteNome,
          instagram: u.instagramUsername,
          instagramVinculado: u.instagramVinculado,
          ultimoPostEm: u.ultimoPostEm,
          postsEm30Dias: u.totalPostagens,
          storiesHoje: u.dias[u.dias.length - 1]?.storiesPostados ?? 0,
        })),
      });
    }
    if (recurso === "analise") {
      const pedido = Number(request.nextUrl.searchParams.get("dias") ?? 30);
      const dias = (PERIODOS_ANALISE as readonly number[]).includes(pedido) ? pedido : 30;
      return NextResponse.json({ empresa, dias, analise: await lerAnaliseTrafego(empresaId, dias) });
    }
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : "Falha ao consultar." }, { status: 500 });
  }
  return NextResponse.json({ erro: "Recurso desconhecido. Veja /api/agente/openapi.json." }, { status: 404 });
}
