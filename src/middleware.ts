import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { acessoDoUsuario, apiComAmbienteLiberado, caminhoReal, idsNoTexto } from "@/lib/acessoBase";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { chaveDosCabecalhos, decidirAcesso, normalizar, formatoDeChaveValido, hashChave, type EscopoAgente } from "@/lib/agente/politica";
import { COOKIE_VALIDACAO, VALIDADE_MS, emitirValidacao, validacaoVale } from "@/lib/validacaoSessao";

// Usuário restrito (ex.: gestora de uma franquia): só entra nas telas das empresas liberadas pra ele.
const PAGINAS_RESTRITO = [
  "/estrategias", "/analise", "/campanhas", "/boost", "/delivery", "/publicos", "/financeiro",
  "/relatorios", "/relatorio-ads", "/central", "/unidade",
];
// APIs que mexem em contas/clientes/conexões ou devolvem dados de TODAS as empresas: nunca pra restrito.
const API_BLOQUEADA = [
  "/api/admin", "/api/contas-meta", "/api/clientes", "/api/empresas", "/api/auth/meta",
  "/api/meta/contas-disponiveis", "/api/saude", "/api/relatorios/postagens/enviar",
];
// POSTs que só consultam/atualizam números: liberados mesmo pra quem não pode editar.
const API_LEITURA = [
  "/api/auth/logout", "/api/saude-rede", "/api/relatorio-ads", "/api/relatorio-rede", "/api/analise-trafego", "/api/financeiro/atualizar",
  "/api/estrategias/postagens/atualizar",
];
// Mesmo nome de COOKIE_AMBIENTE (src/lib/ambiente.ts) — repetido aqui porque aquele arquivo usa APIs
// de servidor que o middleware não carrega.
const COOKIE_AMBIENTE = "smartads_ambiente";

const sob = (caminho: string, bases: string[]) => bases.some((b) => caminho === b || caminho.startsWith(b + "/"));

/** Algum id da URL (rota ou parâmetro) é de empresa/cliente/conta que NÃO está liberada pro usuário? */
async function foraDoEscopo(ids: string[], empresas: string[]): Promise<boolean> {
  const alvo = Array.from(new Set(ids.map((i) => i.toLowerCase()))).filter((i) => !empresas.includes(i));
  if (alvo.length === 0) return false;
  const db = criarClienteAdmin();
  // Registros que pertencem a uma conta, a um cliente ou a uma empresa (regra, aporte, campanha
  // criada, plano, sugestão, público...): o id deles também não pode ser de outra empresa.
  const doFilho = async (tabela: string, coluna: string) => {
    const { data, error } = await db.from(tabela).select(`id, ${coluna}`).in("id", alvo);
    if (error) throw new Error(error.message); // sem conseguir conferir, nega (ver quem chama)
    return ((data ?? []) as unknown as Array<Record<string, string | null>>).map((l) => l[coluna]).filter((v): v is string => !!v);
  };
  const [porConta, porCliente, porEmpresa] = await Promise.all([
    Promise.all(
      ["smartads_campanhas_criadas", "smartads_investimentos"].map((t) => doFilho(t, "conta_id"))
    ),
    Promise.all(["smartads_publicos_salvos"].map((t) => doFilho(t, "cliente_id"))),
    Promise.all(["smartads_boost_rede_regras"].map((t) => doFilho(t, "empresa_id"))),
  ]);
  if (porEmpresa.flat().some((e) => !empresas.includes(e))) return true;
  const contasAlvo = Array.from(new Set([...alvo, ...porConta.flat()]));
  const clientesAlvo = Array.from(new Set([...alvo, ...porCliente.flat()]));
  const [emp, cli, con] = await Promise.all([
    db.from("smartads_empresas").select("id").in("id", alvo),
    db.from("smartads_clientes").select("id, empresa_id").in("id", clientesAlvo),
    db.from("smartads_contas_meta").select("id, smartads_clientes(empresa_id)").in("id", contasAlvo),
  ]);
  if ((emp.data ?? []).length > 0) return true;
  if ((cli.data ?? []).some((c) => !c.empresa_id || !empresas.includes(c.empresa_id))) return true;
  return (con.data ?? []).some((c) => {
    const rel = c.smartads_clientes as unknown as { empresa_id: string | null } | { empresa_id: string | null }[] | null;
    const empresaId = Array.isArray(rel) ? rel[0]?.empresa_id : rel?.empresa_id;
    return !empresaId || !empresas.includes(empresaId);
  });
}

/**
 * Exige login em todo o painel — SmartAds é uso interno de uma pessoa só (a agência), sem rota
 * pública nenhuma além do login em si.
 *
 * Se faltar configurar `NEXT_PUBLIC_SUPABASE_ANON_KEY`, em produção o app fica fora do ar (503) em vez
 * de abrir sem login; só no desenvolvimento local ele deixa passar.
 *
 * Usa `getSession()` (decodifica o token localmente, sem chamada de rede pro servidor de Auth) em
 * vez de `getUser()` (que valida contra o servidor a cada navegação) — mesmo padrão já usado no
 * ShoppingHub e no Chatbot Direct: troca consciente de segurança por velocidade, aceitável aqui
 * por ser um painel de uso interno com um único administrador de confiança.
 */
/** Chamadas de agentes de IA (Authorization: Bearer sa_... ou x-api-key): a chave é conferida no
 * banco (só o hash fica guardado), o escopo e a lista de rotas bloqueadas valem aqui, e as
 * chamadas de escrita são registradas. Passa adiante com cabeçalhos x-agente-* que SÓ esta função
 * define (os que vierem de fora são apagados). Sem sessão de usuário. */
async function tratarAgente(request: NextRequest, event: NextFetchEvent, chave: string): Promise<NextResponse> {
  const negar = (status: number, erro: string) => NextResponse.json({ erro }, { status });
  if (!formatoDeChaveValido(chave)) return negar(401, "Chave inválida.");
  const db = criarClienteAdmin();
  const hash = await hashChave(chave);
  const { data: registro, error: erroChave } = await db
    .from("smartads_agent_keys")
    .select("id, nome, escopo, revogada_em, ultimo_uso")
    .eq("key_hash", hash)
    .maybeSingle();
  if (erroChave && erroChave.code !== "PGRST116") return negar(503, "Não consegui conferir a chave agora. Tente de novo.");
  if (!registro || registro.revogada_em) return negar(401, "Chave inválida ou revogada.");

  const escopo: EscopoAgente = registro.escopo === "total" ? "total" : "leitura";
  const caminho = request.nextUrl.pathname;
  const metodo = request.method;
  const escrita = metodo !== "GET" && metodo !== "HEAD" && metodo !== "OPTIONS";
  const registrar = (extra = "") => db.from("smartads_agent_log").insert({ key_id: registro.id, chave_nome: registro.nome, metodo, caminho: normalizar(caminho) + extra });
  const decisao = decidirAcesso(escopo, metodo, caminho);
  if (!decisao.ok) {
    // Tentativa de escrita negada também fica registrada (melhor esforço).
    if (escrita) event.waitUntil(Promise.resolve(registrar(" [negado]")).catch(() => undefined));
    return negar(decisao.status, decisao.erro);
  }
  // Toda alteração só segue se o registro foi gravado: sem log, não há ação.
  if (escrita) {
    const { error: erroLog } = await registrar();
    if (erroLog) return negar(503, "Não consegui registrar a ação do agente. Nada foi feito; tente de novo.");
  }

  // Último uso, no máximo 1 vez por minuto; e o registro de cada chamada que altera algo.
  const agora = Date.now();
  const tarefas: PromiseLike<unknown>[] = [];
  if (!registro.ultimo_uso || agora - new Date(registro.ultimo_uso).getTime() > 60_000) {
    tarefas.push(db.from("smartads_agent_keys").update({ ultimo_uso: new Date(agora).toISOString() }).eq("id", registro.id));
  }
  if (tarefas.length) event.waitUntil(Promise.all(tarefas).catch(() => undefined));

  const cabecalhos = new Headers(request.headers);
  for (const nome of Array.from(cabecalhos.keys())) if (nome.toLowerCase().startsWith("x-agente-")) cabecalhos.delete(nome);
  cabecalhos.set("x-agente-chave-id", registro.id);
  cabecalhos.set("x-agente-chave-nome", encodeURIComponent(registro.nome));
  cabecalhos.set("x-agente-escopo", escopo);
  return NextResponse.next({ request: { headers: cabecalhos } });
}

/** Sem sessão: quem abre uma página vai para o login. A chamada feita por uma tela já aberta recebe o
 * motivo: com o redirecionamento ela lia a página de login como resposta certa, e a tela quebrava ou
 * dizia que salvou. */
function pedirLogin(request: NextRequest): NextResponse {
  const abrindo = (request.headers.get("accept") ?? "").includes("text/html"); // link, formulário, arquivo para baixar
  if (request.nextUrl.pathname.startsWith("/api/") && !abrindo) {
    return NextResponse.json({ erro: "Seu login expirou. Atualize a página para entrar de novo." }, { status: 401 });
  }
  const destino = request.nextUrl.clone();
  destino.pathname = "/login";
  return NextResponse.redirect(destino);
}

export async function middleware(request: NextRequest, event: NextFetchEvent) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const chaveAnonima = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !chaveAnonima) {
    console.error(
      "NEXT_PUBLIC_SUPABASE_URL ou NEXT_PUBLIC_SUPABASE_ANON_KEY não configurada — sem elas não há login."
    );
    if (process.env.NODE_ENV === "production") {
      return new NextResponse("SmartAds fora do ar: falta configuração do servidor.", {
        status: 503,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }
    return NextResponse.next();
  }

  // Agentes de IA: chave própria, sem sessão (ver tratarAgente). O OpenAPI é público.
  const chaveAgente = request.nextUrl.pathname.startsWith("/api/") ? chaveDosCabecalhos(request.headers) : null;
  if (chaveAgente) return tratarAgente(request, event, chaveAgente);
  if (request.nextUrl.pathname === "/api/agente/openapi.json") return NextResponse.next();
  // Os cabeçalhos x-agente-* só existem se o middleware os pôs depois de conferir uma chave: vindos
  // de fora (navegador, sessão de usuário) seriam falsificação.
  for (const nome of Array.from(request.headers.keys())) {
    if (nome.toLowerCase().startsWith("x-agente-")) return NextResponse.json({ erro: "Cabeçalho não permitido." }, { status: 400 });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, chaveAnonima, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
      },
    },
  });

  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session && request.nextUrl.pathname !== "/login") return pedirLogin(request);

  if (session) {
    // Valida a sessão no servidor de Auth (não só decodifica o cookie): o papel de acesso não pode
    // ser forjado editando o cookie.
    // Administrador com validação recente: confia na sessão por até 1 hora (ver acima).
    const local = session.user;
    let user: typeof local | null = null;
    if (!acessoDoUsuario(local).restrito && (await validacaoVale(request.cookies.get(COOKIE_VALIDACAO)?.value, local.id))) {
      user = local;
    } else {
      const { data } = await supabase.auth.getUser();
      user = data.user;
      if (user && !acessoDoUsuario(user).restrito) {
        const valor = await emitirValidacao(user.id);
        if (valor) {
          response.cookies.set(COOKIE_VALIDACAO, valor, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            path: "/",
            maxAge: VALIDADE_MS / 1000,
          });
        }
      }
    }
    if (!user) {
      // Já na tela de login (sessão apagada/revogada): deixa abrir, senão vira redirecionamento infinito.
      return request.nextUrl.pathname === "/login" ? response : pedirLogin(request);
    }
    const acesso = acessoDoUsuario(user);
    if (acesso.restrito) {
      const bloqueio = await aplicarRestricoes(request, acesso, response);
      if (bloqueio) return bloqueio;
    }
  }

  return response;
}

async function aplicarRestricoes(
  request: NextRequest,
  acesso: ReturnType<typeof acessoDoUsuario>,
  response: NextResponse
): Promise<NextResponse | null> {
  const lido = caminhoReal(request.nextUrl.pathname);
  const caminho = lido ?? request.nextUrl.pathname;
  const ehApi = caminho.startsWith("/api/");
  const negar = () =>
    ehApi
      ? NextResponse.json({ erro: "Sem permissão." }, { status: 403 })
      : NextResponse.redirect(new URL(acesso.empresas.length === 1 ? `/api/ambiente?empresa=${acesso.empresas[0]}` : "/", request.url));
  if (acesso.empresas.length === 0) {
    // Restrito sem nenhuma empresa liberada: não vê nada, só consegue sair.
    return caminho === "/login" || caminho === "/api/auth/logout"
      ? null
      : ehApi
        ? NextResponse.json({ erro: "Sem permissão." }, { status: 403 })
        : NextResponse.redirect(new URL("/login", request.url));
  }

  if (caminho === "/login") return null;
  if (lido === null) return negar();
  if (ehApi) {
    if (sob(caminho, API_BLOQUEADA)) return negar();
    const leitura = request.method === "GET" || request.method === "HEAD";
    if (!leitura && !acesso.podeEditar && !sob(caminho, API_LEITURA)) {
      return NextResponse.json(
        { erro: "Seu acesso é somente de consulta — não é possível alterar nada.", motivo: "Seu acesso é somente de consulta." },
        { status: 403, headers: { "x-somente-consulta": "1" } }
      );
    }
  } else if (caminho === "/mais") {
    return NextResponse.redirect(new URL("/", request.url));
  } else if (caminho !== "/" && !sob(caminho, PAGINAS_RESTRITO)) {
    return negar();
  }

  // Qualquer id de empresa/cliente/conta na URL tem de ser de uma empresa liberada.
  const ids = [caminho, ...Array.from(request.nextUrl.searchParams.values())].flatMap(idsNoTexto);
  // Ids enviados no corpo (JSON) de POST/PATCH também contam — sem isso dava pra consultar outra
  // empresa forjando a chamada à mão. Vale pra qualquer content-type: as rotas leem JSON sem olhar.
  if (ehApi && request.method !== "GET" && request.method !== "HEAD") {
    try {
      const doCorpo = idsNoTexto(await request.clone().text());
      if (doCorpo.length > 120) return negar(); // nunca "corta" a lista: muitos ids = recusa
      ids.push(...doCorpo);
    } catch {
      return negar();
    }
  }
  // Falha ao conferir (banco fora do ar) = nega: melhor uma tela de "sem permissão" do que abrir demais.
  if (await foraDoEscopo(ids, acesso.empresas).catch(() => true)) return negar();

  if (ehApi) return apiComAmbienteLiberado(caminho, request.cookies.get(COOKIE_AMBIENTE)?.value, acesso.empresas) ? null : negar();

  // Com uma empresa só, não existe "Início": entra direto no ambiente dela.
  if (caminho === "/" && acesso.empresas.length === 1) {
    return NextResponse.redirect(new URL(`/api/ambiente?empresa=${acesso.empresas[0]}`, request.url));
  }
  // O ambiente aberto (cookie) tem de ser um dos liberados — senão abre o primeiro.
  const atual = request.cookies.get(COOKIE_AMBIENTE)?.value?.toLowerCase();
  if (caminho !== "/" && (!atual || !acesso.empresas.includes(atual))) {
    const ir = encodeURIComponent(caminho + request.nextUrl.search);
    const r = NextResponse.redirect(new URL(`/api/ambiente?empresa=${acesso.empresas[0]}&ir=${ir}`, request.url));
    response.cookies.getAll().forEach((c) => r.cookies.set(c));
    return r;
  }
  return null;
}

export const config = {
  // icon.png/apple-icon.png/manifest.webmanifest/logo.png precisam ficar de fora: quem busca esses
  // arquivos é o navegador (pra montar o atalho na tela de início) ou a própria tela de login antes
  // de existir sessão nenhuma — sem essa exceção, o middleware redirecionava a imagem pro /login e
  // o logo aparecia quebrado (visto em produção, print de 12/09/2026).
  // api/cron também fica de fora: quem chama é o cron da Vercel, sem sessão de usuário nenhuma —
  // a própria rota confere o CRON_SECRET, não depende desse middleware pra estar protegida.
  // api/sugestoes/aprovar fica de fora pelo mesmo motivo: é o link clicável do relatório semanal
  // por e-mail (ver src/lib/email/relatorioSemanal.ts), quem autentica é o token único da
  // sugestão, não uma sessão logada — a própria rota confere o token antes de aplicar qualquer
  // coisa.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|manifest.webmanifest|logo.png|api/cron|api/sugestoes/aprovar).*)",
  ],
};
