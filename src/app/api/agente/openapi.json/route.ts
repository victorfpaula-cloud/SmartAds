import { NextResponse, type NextRequest } from "next/server";
import { FERRAMENTAS } from "@/lib/agente/ferramentas";

export const dynamic = "force-dynamic";

/** Descrição OpenAPI 3 da API para agentes. Não exige chave (só descreve; não devolve dado nenhum). */
export function GET(request: NextRequest) {
  const base = request.nextUrl.origin;
  const consulta = (resumo: string, extra: unknown[] = []) => ({
    get: {
      summary: resumo,
      security: [{ chave: [] }],
      parameters: [{ name: "empresa", in: "query", required: true, schema: { type: "string", format: "uuid" } }, ...extra],
      responses: { "200": { description: "OK" }, "401": { description: "Chave inválida ou revogada" }, "403": { description: "Não liberado para esta chave" } },
    },
  });
  return NextResponse.json({
    openapi: "3.0.3",
    info: {
      title: "SmartAds para agentes",
      version: "1.0.0",
      description: "Consultas (chave de só leitura ou de controle total) e servidor MCP (/api/mcp). Valores em centavos. Com controle total, as ferramentas de escrita chamam as mesmas rotas do app.",
    },
    servers: [{ url: base }],
    components: { securitySchemes: { chave: { type: "http", scheme: "bearer", description: "Chave sa_... criada em Ajustes → Acesso para agentes (ou cabeçalho x-api-key)." } } },
    paths: {
      "/api/agente/empresas": { get: { summary: "Lista as empresas", security: [{ chave: [] }], responses: { "200": { description: "OK" } } } },
      "/api/agente/unidades": consulta("Unidades de uma empresa (campanhas, gasto, boost)"),
      "/api/agente/alertas": consulta("Alertas que pedem atenção"),
      "/api/agente/financeiro": consulta("Saldo e gasto de cada conta"),
      "/api/agente/radar": consulta("Radar de posts das unidades"),
      "/api/agente/analise": consulta("Análise de tráfego guardada", [{ name: "dias", in: "query", schema: { type: "integer", enum: [7, 15, 30, 60, 90] } }]),
      "/api/agente/historico": consulta("Histórico diário dos anúncios (total por unidade; dia a dia com ?conta=)", [
        { name: "dias", in: "query", schema: { type: "integer", minimum: 1, maximum: 200 } },
        { name: "conta", in: "query", schema: { type: "string", format: "uuid" } },
      ]),
      "/api/agente/seguidores": consulta("Seguidores do Instagram: total, ganhos e evolução"),
      "/api/agente/rotinas": { get: { summary: "Última execução de cada rotina automática", security: [{ chave: [] }], responses: { "200": { description: "OK" } } } },
      "/api/mcp": {
        post: {
          summary: "Servidor MCP (JSON-RPC 2.0 sobre HTTP, sem estado)",
          security: [{ chave: [] }],
          requestBody: { content: { "application/json": { schema: { type: "object" } } } },
          responses: { "200": { description: "Resposta JSON-RPC" }, "202": { description: "Notificação aceita" }, "401": { description: "Chave inválida" } },
        },
      },
    },
    "x-ferramentas-mcp": FERRAMENTAS.map((f) => ({ nome: f.nome, descricao: f.descricao, somenteLeitura: f.somenteLeitura, entrada: f.entrada })),
  });
}
