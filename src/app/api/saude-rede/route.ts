import { NextResponse, type NextRequest } from "next/server";
import { lerAcesso } from "@/lib/acesso";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { comContaMeta } from "@/lib/meta/conexao";
import { gerarRelatorioAds } from "@/lib/relatorioAds";
import { ehCampanhaDeExpansao } from "@/lib/dadosGeraisRede";
import { completarHistoricoSeguidores } from "@/lib/seguidoresHistorico";
import { enxugar, listarContasDaRede, OFFSET_ANTERIOR, PERIODOS_SAUDE_REDE } from "@/lib/saudeRede";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Recalcula na Meta os números de UMA conta da franquia num período e guarda no cache da Saúde da
 * rede. A tela chama uma conta por vez (cada uma dentro do limite de tempo) e mostra o progresso. */
export async function POST(request: NextRequest) {
  const corpo = await request.json().catch(() => null);
  const contaId = typeof corpo?.contaId === "string" ? corpo.contaId : "";
  const dias = Number(corpo?.dias);
  // "anterior": o período de mesmo tamanho imediatamente antes (guardado com dias + 1000 na chave).
  const anterior = corpo?.anterior === true;
  const chaveDias = anterior ? dias + OFFSET_ANTERIOR : dias;
  if (!contaId || !PERIODOS_SAUDE_REDE.some((p) => p.dias === dias)) {
    return NextResponse.json({ erro: "Conta ou período inválido." }, { status: 400 });
  }

  // A franquia vem da própria conta, não da que está aberta: a tela chama uma conta por vez durante um ou
  // dois minutos, e olhar outra conta em outra janela não pode derrubar as que faltam.
  const supabase = criarClienteAdmin();
  const { data: dona } = await supabase
    .from("smartads_contas_meta")
    .select("smartads_clientes!inner(empresa_id, smartads_empresas!inner(tipo))")
    .eq("id", contaId)
    .eq("smartads_clientes.smartads_empresas.tipo", "franquia")
    .maybeSingle();
  const empresaId = (dona?.smartads_clientes as unknown as { empresa_id: string } | undefined)?.empresa_id;
  const acesso = await lerAcesso();
  const liberada = empresaId && (!acesso.restrito || acesso.empresas.includes(empresaId));
  const contas = liberada ? await listarContasDaRede(empresaId) : [];
  if (!contas.some((c) => c.contaId === contaId)) return NextResponse.json({ erro: "Conta fora de uma franquia." }, { status: 404 });

  try {
    // Principal divide a conta de anúncio com a Expansão: as campanhas de formulário da expansão ficam de fora.
    const unidade = contas.find((c) => c.contaId === contaId)?.unidade ?? "";
    const ignorarCampanha = /\bprincipal\b/i.test(unidade) ? ehCampanhaDeExpansao : undefined;
    const relatorio = await gerarRelatorioAds(contaId, dias, true, {
      ...(anterior ? { terminaDiasAtras: dias } : {}),
      ignorarCampanha,
    });
    await supabase
      .from("smartads_saude_rede_cache")
      .upsert({ conta_id: contaId, dias: chaveDias, dados: enxugar(relatorio), erro: null, calculado_em: new Date().toISOString() });
    // Aproveita pra completar o histórico (só na leitura do período atual) de seguidores dessa conta (não derruba a atualização se falhar).
    const conta = contas.find((c) => c.contaId === contaId);
    if (!anterior && conta?.instagramId) {
      const { data: pg } = await supabase.from("smartads_contas_meta").select("page_id").eq("id", contaId).maybeSingle();
      await comContaMeta(contaId, () => completarHistoricoSeguidores(contaId, conta.instagramId!, (pg?.page_id as string | null) ?? null)).catch(() => 0);
    }
    return NextResponse.json({ ok: true });
  } catch (erro) {
    const mensagem = erro instanceof Error ? erro.message.slice(0, 300) : "Falha ao buscar na Meta.";
    await supabase
      .from("smartads_saude_rede_cache")
      .upsert({ conta_id: contaId, dias: chaveDias, erro: mensagem });  // mantém os números antigos, se houver
    return NextResponse.json({ erro: mensagem }, { status: 502 });
  }
}
