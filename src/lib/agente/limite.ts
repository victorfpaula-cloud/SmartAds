import { NextResponse, type NextRequest } from "next/server";

/** Teto de orçamento para o que um AGENTE cria ou altera. Um agente com chave total pode publicar
 * campanhas, então o gasto tem um freio no servidor. Padrão: R$ 50 por dia (variável de ambiente
 * AGENTE_ORCAMENTO_DIARIO_MAX_CENTAVOS muda o valor). Quem usa o app pelo navegador não é afetado. */
export function limiteDiarioDoAgenteCentavos(): number {
  const v = Number(process.env.AGENTE_ORCAMENTO_DIARIO_MAX_CENTAVOS);
  return Number.isFinite(v) && v > 0 ? v : 5000;
}

/** A chamada veio de um agente? (o cabeçalho só existe se o middleware conferiu uma chave) */
export const veioDeAgente = (request: NextRequest) => !!request.headers.get("x-agente-chave-id");

/** Devolve uma resposta 403 se for um agente tentando passar do teto; senão null. Orçamento vitalício
 * é comparado com o teto diário x 30. */
export function barrarGastoDeAgente(request: NextRequest, valorCentavos: number | null | undefined, tipo: "diario" | "vitalicio" = "diario"): NextResponse | null {
  if (!veioDeAgente(request)) return null;
  const valor = Number(valorCentavos);
  if (!Number.isFinite(valor) || valor <= 0) return null;
  const teto = limiteDiarioDoAgenteCentavos() * (tipo === "vitalicio" ? 30 : 1);
  if (valor <= teto) return null;
  return NextResponse.json(
    { erro: `Limite de gasto para agentes: no máximo R$ ${(teto / 100).toFixed(2).replace(".", ",")} ${tipo === "vitalicio" ? "no total" : "por dia"}. Para valores maiores, use o app.` },
    { status: 403 }
  );
}
