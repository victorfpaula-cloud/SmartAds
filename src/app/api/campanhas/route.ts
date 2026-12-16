import { NextResponse, type NextRequest } from "next/server";
import { barrarExcessoDeCriacao, barrarGastoDeAgente, barrarOrcamentoDeCampanhaDeAgente, veioDeAgente } from "@/lib/agente/limite";
import { criarCampanhaCompleta, type ParametrosCriarCampanha } from "@/lib/meta/criarCampanhaCompleta";

export const dynamic = "force-dynamic";
// Criar campanha são várias chamadas em sequência à Meta (campanha, conjunto, criativo, anúncio).
export const maxDuration = 60;

/** Cria a campanha inteira (campanha → conjunto de anúncios → criativo → anúncio), com rollback em
 * caso de falha — a lógica de verdade mora em criarCampanhaCompleta (compartilhada com o boost
 * automático, ver src/lib/automacao/boostAutomatico.ts), essa rota só traduz pra HTTP. */
export async function POST(request: NextRequest) {
  const corpo = (await request.json().catch(() => null)) as ParametrosCriarCampanha | null;
  if (!corpo?.contaId || !corpo.tipoModelo || !corpo.publico || !corpo.orcamento || !corpo.criativo) {
    return NextResponse.json({ erro: "Faltam campos obrigatórios." }, { status: 400 });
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

  const resultado = await criarCampanhaCompleta(corpo);

  if (resultado.ok) {
    return NextResponse.json({ campanha: resultado.campanhaSalva }, { status: 201 });
  }
  return NextResponse.json(
    { erro: resultado.erro, etapaAlcancada: resultado.etapaAlcancada },
    { status: resultado.status }
  );
}
