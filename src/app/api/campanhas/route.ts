import { NextResponse, type NextRequest } from "next/server";
import { barrarExcessoDeCriacao, barrarGastoDeAgente, barrarOrcamentoDeCampanhaDeAgente, veioDeAgente } from "@/lib/agente/limite";
import { criarCampanhaCompleta, type ParametrosCriarCampanha } from "@/lib/meta/criarCampanhaCompleta";
import type { Publico } from "@/lib/meta/tipos";
import { criarClienteAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
// Criar campanha são várias chamadas em sequência à Meta (campanha, conjunto, criativo, anúncio).
export const maxDuration = 60;

/** Público salvo pelo número (o app manda o público inteiro; agente pode mandar só o número). Só vale o da mesma
 * unidade da conta: o de outra anunciaria na cidade errada. null = não existe, é de outra unidade ou não tem local. */
async function publicoSalvo(publicoId: string, contaId: string): Promise<Publico | null> {
  const db = criarClienteAdmin();
  const conta = await db.from("smartads_contas_meta").select("cliente_id").eq("id", contaId).maybeSingle();
  if (conta.error) throw new Error(conta.error.message);
  if (!conta.data) return null;
  const salvo = await db.from("smartads_publicos_salvos").select("targeting").eq("id", publicoId).eq("cliente_id", conta.data.cliente_id).maybeSingle();
  if (salvo.error) throw new Error(salvo.error.message);
  const publico = salvo.data?.targeting as Publico | null | undefined;
  return publico?.localizacoes?.length ? publico : null;
}

/** Cria a campanha inteira (campanha → conjunto de anúncios → criativo → anúncio), com rollback em
 * caso de falha — a lógica de verdade mora em criarCampanhaCompleta (compartilhada com o boost
 * automático, ver src/lib/automacao/boostAutomatico.ts), essa rota só traduz pra HTTP. */
export async function POST(request: NextRequest) {
  const corpo = (await request.json().catch(() => null)) as ParametrosCriarCampanha | null;
  if (!corpo?.contaId || !corpo.tipoModelo || !corpo.nomeCampanha || !(corpo.publico || corpo.publicoId) || !corpo.orcamento || !corpo.criativo) {
    return NextResponse.json(
      { erro: "Faltam campos obrigatórios: contaId, tipoModelo, nomeCampanha, publico (ou publicoId), orcamento e criativo." },
      { status: 400 }
    );
  }
  if (corpo.criativo.usarPostExistente && !corpo.criativo.postSelecionadoId) {
    return NextResponse.json({ erro: "Diga qual publicação do Instagram usar (postSelecionadoId)." }, { status: 400 });
  }

  // Agente de IA: o orçamento tem teto no servidor (ver lib/agente/limite.ts).
  const barrado = barrarGastoDeAgente(request, corpo.orcamento?.valorCentavos, corpo.orcamento?.tipo);
  if (barrado) return barrado;
  const barradoDatas = barrarOrcamentoDeCampanhaDeAgente(request, corpo.orcamento);
  if (barradoDatas) return barradoDatas;
  const excesso = await barrarExcessoDeCriacao(request);
  if (excesso) return excesso;
  // "Ignorar o teto do mês" é só da pessoa, na tela: agente nunca passa por cima do teto da unidade.
  if (veioDeAgente(request)) corpo.ignorarTeto = false;

  if (!corpo.publico && corpo.publicoId) {
    try {
      const salvo = await publicoSalvo(corpo.publicoId, corpo.contaId);
      if (!salvo) {
        return NextResponse.json({ erro: "Esse público salvo não existe nesta unidade. Escolha um dos públicos dela." }, { status: 400 });
      }
      corpo.publico = salvo;
    } catch {
      return NextResponse.json({ erro: "Não consegui ler o público salvo agora. Tente de novo." }, { status: 503 });
    }
  }

  const resultado = await criarCampanhaCompleta(corpo);

  if (resultado.ok) {
    return NextResponse.json({ campanha: resultado.campanhaSalva }, { status: 201 });
  }
  return NextResponse.json(
    { erro: resultado.erro, etapaAlcancada: resultado.etapaAlcancada },
    { status: resultado.status }
  );
}
