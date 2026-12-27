import { NextResponse, type NextRequest } from "next/server";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { veioDeAgente } from "@/lib/agente/limite";
import { lerMarcadas } from "@/lib/administradas";
import { obterResumoPorUnidade } from "@/lib/campanhasRede";
import { compararGrupos } from "@/lib/compararGrupos";
import { gerarAlertas } from "@/lib/alertas";
import { coletarFinanceiro } from "@/lib/financeiro/coletarFinanceiro";
import { contaSemSaldo } from "@/lib/financeiro/situacaoConta";
import { obterRelatorioPostagens } from "@/lib/relatorioPostagens";
import { lerAnaliseTrafego } from "@/lib/analiseTrafego";
import { PERIODOS_ANALISE } from "@/lib/analiseTrafego";
import { lerHistoricoDiario } from "@/lib/historicoDiario";
import { carregarHistoricoSeguidores, ganhosPorUnidade } from "@/lib/seguidoresHistorico";
import { ROTINAS } from "@/lib/cronRegistro";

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
    const { data } = await criarClienteAdmin().from("smartads_empresas").select("id, nome, tipo").eq("ativo", true).order("nome");
    return NextResponse.json({ empresas: data ?? [] });
  }

  // Última execução de cada rotina automática (atualização de campanhas, boost, relatórios...).
  if (recurso === "rotinas") {
    const { data, error } = await criarClienteAdmin()
      .from("smartads_cron_execucoes")
      .select("nome, iniciado_em, terminado_em, ok")
      .gte("iniciado_em", new Date(Date.now() - 30 * 86_400_000).toISOString())
      .order("iniciado_em", { ascending: false })
      .limit(1000);
    if (error) return NextResponse.json({ erro: "Não consegui ler as rotinas." }, { status: 500 });
    const rotinas = Object.entries(ROTINAS).map(([nome, r]) => {
      const u = (data ?? []).find((l) => l.nome === nome);
      return { nome, rotulo: r.rotulo, ultimaExecucao: u?.iniciado_em ?? null, terminouEm: u?.terminado_em ?? null, deuCerto: u?.ok ?? null };
    });
    return NextResponse.json({ rotinas });
  }

  if (!UUID.test(empresaId)) return NextResponse.json({ erro: "Informe ?empresa=<id> (veja /api/agente/empresas)." }, { status: 400 });
  const { data: empresa } = await criarClienteAdmin().from("smartads_empresas").select("id, nome, tipo").eq("id", empresaId).maybeSingle();
  if (!empresa) return NextResponse.json({ erro: "Empresa não encontrada." }, { status: 404 });

  try {
    if (recurso === "unidades") {
      const [{ unidades, atualizadoEm }, marcadas] = await Promise.all([obterResumoPorUnidade({ apenasFranquia: false, empresaId }), lerMarcadas(empresaId)]);
      const administrada = new Map(marcadas.map((m) => [m.contaId, m.administrada]));
      return NextResponse.json({
        empresa,
        atualizadoEm,
        unidades: unidades.map((u) => ({
          contaId: u.contaId,
          clienteId: u.boost.clienteId,
          unidade: u.clienteNome,
          // null = conta única: a marca só existe nas unidades de uma franquia.
          administrada: administrada.get(u.contaId) ?? null,
          campanhasAtivas: u.campanhasAtivas,
          gastoMesCentavos: u.gastoMesCentavos,
          listaAntigaDe: u.listaAntigaDe,
          semSaldo: u.semSaldo,
          boost: {
            ativo: u.boost.ativo,
            orcamentoCentavos: u.boost.orcamentoCentavos,
            duracaoDias: u.boost.duracaoDias,
            noAr: u.boost.noAr,
            porDiaCentavos: u.boost.porDiaCentavos,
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
          saldoLidoEm: c.saldoLidoEm,
          noCartao: c.contaPrePaga === false,
          semSaldo: contaSemSaldo(c.saldoDisponivelCentavos, c.contaPrePaga),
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
          lidoEm: u.lidoEm,
        })),
      });
    }
    if (recurso === "analise") {
      const pedido = Number(request.nextUrl.searchParams.get("dias") ?? 30);
      const dias = (PERIODOS_ANALISE as readonly number[]).includes(pedido) ? pedido : 30;
      const [analise, marcadas] = await Promise.all([lerAnaliseTrafego(empresaId, dias), lerMarcadas(empresaId)]);
      const minhas = new Set(marcadas.filter((m) => m.administrada).map((m) => m.contaId));
      // As administradas contra as outras: a mesma conta da tela Análise. null = não há os dois lados.
      const seguidores = analise && minhas.size > 0 ? await ganhosPorUnidade(empresaId, dias) : undefined;
      const comparar = (escopo: "boost" | "tudo") => (analise && minhas.size > 0 ? compararGrupos(analise, escopo, (id) => minhas.has(id), seguidores) : null);
      return NextResponse.json({ empresa, dias, analise, administradas: [...minhas], comparacao: { boost: comparar("boost"), tudo: comparar("tudo") } });
    }
    if (recurso === "historico") {
      const pedido = Number(request.nextUrl.searchParams.get("dias") ?? 30);
      const dias = Number.isInteger(pedido) ? Math.min(Math.max(pedido, 1), 200) : 30;
      const contaId = request.nextUrl.searchParams.get("conta") ?? undefined;
      if (contaId && !UUID.test(contaId)) return NextResponse.json({ erro: "Conta inválida." }, { status: 400 });
      const historico = await lerHistoricoDiario(empresaId, dias, contaId);
      if (!historico) return NextResponse.json({ erro: "Conta não encontrada nesta empresa." }, { status: 404 });
      return NextResponse.json({ empresa, dias, ...historico });
    }
    if (recurso === "seguidores") {
      const h = await carregarHistoricoSeguidores(empresaId);
      return NextResponse.json({ empresa, total: h.total, ganhos: h.ganhos, serie: h.serie, unidades: h.porUnidade.map((u) => ({ ...u, ganhos: Object.values(u.ganhos) })) });
    }
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : "Falha ao consultar." }, { status: 500 });
  }
  return NextResponse.json({ erro: "Recurso desconhecido. Veja /api/agente/openapi.json." }, { status: 404 });
}
