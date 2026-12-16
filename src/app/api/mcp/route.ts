import { NextResponse, type NextRequest } from "next/server";
import { ErroArgumento, FERRAMENTAS } from "@/lib/agente/ferramentas";
import { veioDeAgente } from "@/lib/agente/limite";
import { chaveDosCabecalhos } from "@/lib/agente/politica";

export const dynamic = "force-dynamic";
// Publicar uma campanha chama a Meta várias vezes: dá tempo de sobra.
export const maxDuration = 300;

const MAX_LOTE = 10;
const VERSAO_PROTOCOLO = "2025-03-26";

type Req = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };

const ok = (id: Req["id"], result: unknown) => ({ jsonrpc: "2.0", id: id ?? null, result });
const erro = (id: Req["id"], code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

async function tratar(req: Req, request: NextRequest, chave: string, escopo: string): Promise<unknown | null> {
  const { method, id, params } = req;
  if (!method) return erro(id, -32600, "Requisição inválida.");
  if (method.startsWith("notifications/")) return null;
  if (method === "ping") return ok(id, {});
  if (method === "initialize") {
    return ok(id, {
      protocolVersion: VERSAO_PROTOCOLO,
      capabilities: { tools: {} },
      serverInfo: { name: "smartads", version: "1.0.0" },
      instructions: "Ferramentas do SmartAds (gestão de anúncios Meta). Comece por listar_empresas. Valores em centavos.",
    });
  }
  const visiveis = FERRAMENTAS.filter((f) => escopo === "total" || f.somenteLeitura);
  if (method === "tools/list") {
    return ok(id, {
      tools: visiveis.map((f) => ({
        name: f.nome,
        description: f.descricao,
        inputSchema: f.entrada,
        annotations: { readOnlyHint: f.somenteLeitura, destructiveHint: false },
      })),
    });
  }
  if (method === "tools/call") {
    const nome = String(params?.name ?? "");
    const f = visiveis.find((x) => x.nome === nome);
    if (!f) return erro(id, -32602, `Ferramenta desconhecida ou não liberada para esta chave: ${nome}`);
    const falha = (texto: string) => ok(id, { isError: true, content: [{ type: "text", text: texto }] });
    let chamada;
    try {
      chamada = f.montar((params?.arguments as Record<string, unknown>) ?? {});
    } catch (e) {
      return falha(e instanceof ErroArgumento ? e.message : "Argumentos inválidos.");
    }
    try {
      const cabecalhos: Record<string, string> = { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" };
      if (chamada.empresaId) cabecalhos.Cookie = `smartads_ambiente=${chamada.empresaId}`;
      const resposta = await fetch(new URL(chamada.caminho, request.nextUrl.origin), {
        method: chamada.metodo,
        headers: cabecalhos,
        body: chamada.corpo !== undefined ? JSON.stringify(chamada.corpo) : undefined,
        cache: "no-store",
        signal: AbortSignal.timeout(280_000),
      });
      const bruto = await resposta.text();
      let texto = bruto;
      try {
        texto = JSON.stringify(JSON.parse(bruto), null, 2);
      } catch {
        /* devolve como veio */
      }
      if (texto.length > 60_000) texto = texto.slice(0, 60_000) + "\n… (resposta cortada)";
      if (!resposta.ok) {
        let msg = texto;
        try {
          msg = (JSON.parse(bruto) as { erro?: string }).erro ?? texto;
        } catch {
          /* ok */
        }
        return falha(`Erro ${resposta.status}: ${msg}`);
      }
      return ok(id, { content: [{ type: "text", text: texto }] });
    } catch (e) {
      return falha(e instanceof Error ? e.message : "Falha ao executar.");
    }
  }
  return erro(id, -32601, `Método não suportado: ${method}`);
}

/** Servidor MCP (HTTP sem estado, JSON-RPC). Chave de leitura vê só as ferramentas de consulta; chave
 * total vê também as de escrita. O middleware já conferiu a chave. */
export async function POST(request: NextRequest) {
  const chave = chaveDosCabecalhos(request.headers);
  if (!veioDeAgente(request) || !chave) return NextResponse.json(erro(null, -32001, "Chave de agente necessária."), { status: 401 });
  const escopo = request.headers.get("x-agente-escopo") ?? "leitura";

  const corpo = await request.json().catch(() => null);
  if (!corpo) return NextResponse.json(erro(null, -32700, "JSON inválido."), { status: 400 });

  const lote = Array.isArray(corpo);
  const entradas: Req[] = lote ? corpo : [corpo];
  if (entradas.length > MAX_LOTE) return NextResponse.json(erro(null, -32600, `Lote grande demais (máximo ${MAX_LOTE} chamadas).`), { status: 400 });
  const respostas: unknown[] = [];
  for (const r of entradas) {
    const resp = await tratar(r, request, chave, escopo);
    if (resp !== null) respostas.push(resp);
  }
  if (respostas.length === 0) return new NextResponse(null, { status: 202 });
  return NextResponse.json(lote ? respostas : respostas[0]);
}

export async function GET() {
  return NextResponse.json({ erro: "Use POST com JSON-RPC (MCP)." }, { status: 405 });
}
