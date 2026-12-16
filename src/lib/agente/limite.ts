import { NextResponse, type NextRequest } from "next/server";
import { criarClienteAdmin } from "@/lib/supabase/admin";

/** Freios de gasto para o que um AGENTE cria ou altera. Uma chave total pode publicar campanhas,
 * então o servidor limita (1) o orçamento de cada campanha/boost e (2) quantas campanhas ele cria por
 * dia. O app no navegador não é afetado. Tudo falha FECHADO: valor ausente, inválido ou fora do
 * formato é recusado. */
export function limiteDiarioDoAgenteCentavos(): number {
  const v = Number(process.env.AGENTE_ORCAMENTO_DIARIO_MAX_CENTAVOS);
  return Number.isFinite(v) && v > 0 ? v : 5000;
}
export const MAX_CAMPANHAS_POR_DIA_DO_AGENTE = 10;

/** A chamada veio de um agente? (o cabeçalho só existe se o middleware conferiu uma chave) */
export const veioDeAgente = (request: NextRequest) => !!request.headers.get("x-agente-chave-id");

const negar = (status: number, erro: string) => NextResponse.json({ erro }, { status });
const reais = (c: number) => `R$ ${(c / 100).toFixed(2).replace(".", ",")}`;

/** 403/400 se for um agente com orçamento acima do teto (ou inválido); senão null. `multiplicador`
 * leva em conta o que multiplica o gasto real (ex.: boost "ambos" cria 2 campanhas, vários posts por
 * dia, e cada boost dura alguns dias ao mesmo tempo). Orçamento vitalício é comparado com o teto x 30. */
export function barrarGastoDeAgente(request: NextRequest, valorCentavos: unknown, tipo: unknown, multiplicador = 1): NextResponse | null {
  if (!veioDeAgente(request)) return null;
  if (tipo !== "diario" && tipo !== "vitalicio") return negar(400, 'Para agentes, o tipo de orçamento deve ser "diario" ou "vitalicio".');
  if (typeof valorCentavos !== "number" || !Number.isInteger(valorCentavos) || valorCentavos <= 0) {
    return negar(400, "Para agentes, o orçamento deve ser um número inteiro de centavos, maior que zero.");
  }
  const teto = limiteDiarioDoAgenteCentavos() * (tipo === "vitalicio" ? 30 : 1);
  const efetivo = valorCentavos * Math.max(1, multiplicador);
  if (efetivo <= teto) return null;
  return negar(
    403,
    `Limite de gasto para agentes: no máximo ${reais(teto)} ${tipo === "vitalicio" ? "no total" : "por dia"}${multiplicador > 1 ? ` (este pedido equivale a ${reais(efetivo)}, contando entregas, posts por dia e duração)` : ""}. Para valores maiores, use o app.`
  );
}

/** Quantas campanhas um agente pode criar por dia (por chave). Conta no registro de alterações. */
export async function barrarExcessoDeCriacao(request: NextRequest): Promise<NextResponse | null> {
  const chaveId = request.headers.get("x-agente-chave-id");
  if (!chaveId) return null;
  const desde = new Date(Date.now() - 24 * 3600_000).toISOString();
  const { count, error } = await criarClienteAdmin()
    .from("smartads_agent_log")
    .select("id", { count: "exact", head: true })
    .eq("key_id", chaveId)
    .eq("metodo", "POST")
    .eq("caminho", "/api/campanhas")
    .gte("criada_em", desde);
  if (error) return negar(503, "Não consegui conferir o limite diário de campanhas. Tente de novo.");
  if ((count ?? 0) > MAX_CAMPANHAS_POR_DIA_DO_AGENTE) {
    return negar(429, `Limite de ${MAX_CAMPANHAS_POR_DIA_DO_AGENTE} campanhas por dia para esta chave. Para mais, use o app.`);
  }
  return null;
}
