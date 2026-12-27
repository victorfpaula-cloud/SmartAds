import { BASE_URL, ErroMetaNaoConectado, obterTokenValido } from "./token";
import { resolverConexaoId, conexaoIdDoAtivo } from "./conexao";
import { ErroGraphAPIException } from "./erros";
import type { Localizacao, Publico } from "./tipos";
import { codigoDoPost, type UsoDoPost } from "@/lib/postRepetido";

type Metodo = "GET" | "POST" | "DELETE";

/**
 * Chamada de baixo nível à Graph API — todas as funções deste arquivo passam por aqui. Erros da
 * Meta viram `ErroGraphAPIException` (mensagem já traduzida pro português, ver erros.ts) em vez de
 * um JSON cru, pra qualquer rota que chamar essas funções só precisar mostrar `erro.message` direto
 * na tela.
 */
async function chamar<T = any>(
  caminho: string,
  opcoes: {
    metodo?: Metodo;
    corpo?: Record<string, unknown>;
    query?: Record<string, unknown>;
    /** Usa esse token em vez do token de usuário salvo — só pra chamadas que exigem token de
     * Página (ver obterTokenDePagina). */
    tokenExplicito?: string;
    /** Conexão da Meta (smartads_meta_conexoes) a usar; null = a principal. Sem isso, decide sozinho
     * (contexto da conta em andamento ou o ID no caminho — ver conexao.ts). */
    conexaoId?: string | null;
    /** Quanto esperar por esta leitura (padrão: 30 s). */
    limiteMs?: number;
  } = {}
): Promise<T> {
  const token =
    opcoes.tokenExplicito ??
    (await obterTokenValido(opcoes.conexaoId !== undefined ? opcoes.conexaoId : await resolverConexaoId(caminho)));
  const { metodo = "GET", corpo, query } = opcoes;

  const url = new URL(`${BASE_URL}/${caminho}`);
  url.searchParams.set("access_token", token);
  for (const [chave, valor] of Object.entries(query ?? {})) {
    if (valor === undefined) continue;
    url.searchParams.set(chave, typeof valor === "string" ? valor : JSON.stringify(valor));
  }

  // Teto de 30s só nas LEITURAS: uma Meta travada não segura a rota inteira até o limite da Vercel.
  // Criação/alteração (POST) fica sem teto — cortar no meio deixaria objeto criado na Meta sem o app
  // saber o id pra desfazer.
  const init: RequestInit = { method: metodo, cache: "no-store", ...(metodo === "GET" ? { signal: AbortSignal.timeout(opcoes.limiteMs ?? 30_000) } : {}) };
  if (corpo && metodo !== "GET") {
    init.headers = { "Content-Type": "application/json" };
    init.body = JSON.stringify(corpo);
  }

  const resposta = await fetch(url.toString(), init);
  let corpoIlegivel = false;
  const json = await resposta.json().catch(() => {
    corpoIlegivel = true;
    return {};
  });
  // Resposta "ok" mas sem corpo legível (cortada no meio): é erro, não um objeto vazio de sucesso.
  if (resposta.ok && corpoIlegivel && metodo === "GET") {
    throw new Error("A Meta não respondeu por completo. Tente de novo em instantes.");
  }

  if (!resposta.ok || json.error) {
    throw new ErroGraphAPIException(json.error);
  }

  return json as T;
}

// ============================================================================
// Contas de anúncio, páginas e Instagram
// ============================================================================

export interface ContaDeAnuncioMeta {
  id: string; // "act_123..."
  name: string;
  account_status: number;
  business?: { id: string; name: string };
}

/** Todas as contas de anúncio que o usuário logado enxerga (de todas as Business Managers dele). */
export async function listarContasDeAnuncio(conexaoId: string | null = null): Promise<ContaDeAnuncioMeta[]> {
  const dados = await chamar<{ data: ContaDeAnuncioMeta[] }>("me/adaccounts", {
    conexaoId,
    query: { fields: "id,name,account_status,business{id,name}", limit: 500 },
  });
  return dados.data;
}

export interface SaldoContaMeta {
  /** TENTATIVA ANTERIOR (revertida): calcular isso como `spend_cap - amount_spent` — formato que
   * ferramentas de terceiros documentam pra outro tipo de conta pré-paga. Testado contra as contas
   * reais da Dona Baunilha e deu número NEGATIVO e sem sentido (ex: -R$16.000): `amount_spent` é o
   * gasto acumulado da conta DESDE SEMPRE (nunca zera) e o `spend_cap` dessas contas é um limite
   * antigo que não sobe a cada recarga de Fundos via Pix — então a subtração não representa fundo
   * disponível nenhum. Voltou a ser sempre `null`: a Meta genuinely não expõe "Fundos disponíveis"
   * por nenhum campo da API pública (confirmado por buscas extensivas na documentação e no catálogo
   * de campos do Windsor.ai) — esse número só existe hoje dentro do Gerenciador de Anúncios. */
  saldoDisponivelCentavos: number | null;
  /** O campo `balance` da Meta NÃO é "quanto você tem disponível pra gastar" — é o valor JÁ
   * ACUMULADO desde a última cobrança, que vai virar a PRÓXIMA fatura (confirmado direto na
   * documentação de campo da Meta: "Bill amount due for this Ad Account"). Não é o fundo pré-pago
   * (Pix/boleto) disponível — só dá pra ver esse número direto no Gerenciador de Anúncios. */
  faturaEmAbertoCentavos: number | null;
  /** Gasto acumulado da conta desde sempre (lifetime), em centavos — a Meta devolve isso em
   * centavos, diferente do campo `spend` dos insights (que já vem em reais). */
  gastoAcumuladoCentavos: number;
  spendCapCentavos: number | null;
  moeda: string;
}

/** Fatura em aberto (o que já acumulou desde a última cobrança e vai ser cobrado a seguir) da
 * própria conta de anúncio na Meta — NÃO é o fundo disponível pra gastar (ver comentário de
 * SaldoContaMeta.saldoDisponivelCentavos: já tentamos calcular isso e deu errado). */
export async function obterSaldoConta(adAccountId: string): Promise<SaldoContaMeta> {
  const dados = await chamar<{
    balance?: string;
    amount_spent?: string;
    spend_cap?: string;
    currency?: string;
  }>(adAccountId, { query: { fields: "balance,amount_spent,spend_cap,currency" } });

  return {
    saldoDisponivelCentavos: null,
    faturaEmAbertoCentavos: dados.balance != null ? Number(dados.balance) : null,
    gastoAcumuladoCentavos: Number(dados.amount_spent ?? 0),
    spendCapCentavos: dados.spend_cap != null ? Number(dados.spend_cap) : null,
    moeda: dados.currency ?? "BRL",
  };
}

/** Forma de pagamento da conta como a Meta descreve. Numa conta pré-paga (Pix/boleto, "Fundos") o
 * texto traz o saldo, ex.: "Saldo disponível (R$ 263,55)" — é o MESMO texto que aparece no
 * Gerenciador de Anúncios, e é o único lugar da API pública onde esse número existe. Conta com
 * cartão devolve algo como "Visa ·· 1234" (sem saldo). Falha aqui nunca derruba o Financeiro. */
export interface FonteDePagamentoMeta {
  texto: string | null;
  tipo: number | null;
  prePaga: boolean | null;
  /** Saldo já em centavos quando o texto é de saldo/fundos e tem um valor; senão null. */
  saldoDisponivelCentavos: number | null;
}

/** Converte "R$ 1.234,56", "R$263,55", "BRL 1,234.56" ou "US$23.00" em centavos. O separador
 * decimal é o último "," ou "." seguido de 1-2 dígitos no fim do número; os demais são milhar. */
export function valorEmCentavosDoTexto(texto: string): number | null {
  const achado = texto.match(/-?\d[\d.,\s]*/);
  if (!achado) return null;
  const bruto = achado[0].trim().replace(/\s/g, "");
  const negativo = bruto.startsWith("-");
  const decimal = bruto.match(/[.,](\d{1,2})$/);
  const parteInteira = (decimal ? bruto.slice(0, bruto.length - decimal[0].length) : bruto).replace(/[^\d]/g, "");
  if (!parteInteira) return null;
  const centavos = Number(parteInteira) * 100 + (decimal ? Number(decimal[1].padEnd(2, "0")) : 0);
  return negativo ? -centavos : centavos;
}

export async function obterFonteDePagamento(adAccountId: string): Promise<FonteDePagamentoMeta> {
  const dados = await chamar<{
    is_prepay_account?: boolean;
    funding_source_details?: { display_string?: string; type?: number };
  }>(adAccountId, { query: { fields: "is_prepay_account,funding_source_details" } });

  const texto = dados.funding_source_details?.display_string ?? null;
  const ehSaldo = texto !== null && /saldo|fundos|balance|available/i.test(texto);
  return {
    texto,
    tipo: dados.funding_source_details?.type ?? null,
    prePaga: dados.is_prepay_account ?? null,
    saldoDisponivelCentavos: ehSaldo && texto ? valorEmCentavosDoTexto(texto) : null,
  };
}

export interface SituacaoContaMeta {
  /** account_status da Meta: 1 ativa, 2 desativada, 3 pagamento pendente, 7 em análise de risco,
   * 8 acerto pendente, 9 período de carência, 100/101 em encerramento, 201 qualquer encerrada. */
  status: number | null;
  motivoDesativacao: number | null;
  prePaga: boolean | null;
  temFormaDePagamento: boolean | null;
}

export async function obterSituacaoConta(adAccountId: string): Promise<SituacaoContaMeta> {
  const dados = await chamar<{
    account_status?: number;
    disable_reason?: number;
    is_prepay_account?: boolean;
    funding_source?: string;
  }>(adAccountId, { query: { fields: "account_status,disable_reason,is_prepay_account,funding_source" } });
  return {
    status: dados.account_status ?? null,
    motivoDesativacao: dados.disable_reason ?? null,
    prePaga: dados.is_prepay_account ?? null,
    temFormaDePagamento: dados.funding_source ? true : dados.funding_source === undefined ? null : false,
  };
}

export interface PaginaMeta {
  id: string;
  name: string;
  instagram_business_account?: { id: string; username?: string };
}

type InstagramDaPagina = { id: string; username?: string };

/** Páginas do Facebook que o usuário logado enxerga, com a conta do Instagram vinculada (se houver)
 * já embutida — é isso que preenche o seletor de página/Instagram na tela de contas.
 *
 * A Meta expõe o Instagram de uma Página por DOIS campos: `instagram_business_account` (vinculado
 * pelo Gerenciador de Negócios) e `connected_instagram_account` (vinculado pelas configurações da
 * Página / app do Instagram). Página de cliente que compartilhou o acesso como parceiro de negócios
 * costuma trazer só um deles — e às vezes nenhum quando consultado com o token do usuário, porque
 * o ativo "Instagram" pode não ter sido atribuído ao usuário (só a Página e a conta de anúncio).
 * Consultar com o token da PRÓPRIA Página enxerga o vínculo mesmo assim, por isso as Páginas que
 * vierem sem Instagram na primeira consulta são reconsultadas assim. */
export async function listarPaginas(conexaoId: string | null = null): Promise<PaginaMeta[]> {
  const camposInstagram = "instagram_business_account{id,username},connected_instagram_account{id,username}";
  const dados = await chamar<{
    data: Array<{
      id: string;
      name: string;
      access_token?: string;
      instagram_business_account?: InstagramDaPagina;
      connected_instagram_account?: InstagramDaPagina;
    }>;
  }>("me/accounts", {
    conexaoId,
    query: { fields: `id,name,access_token,${camposInstagram}`, limit: 500 },
  });

  return Promise.all(
    dados.data.map(async (pagina): Promise<PaginaMeta> => {
      let instagram = pagina.instagram_business_account ?? pagina.connected_instagram_account;

      if (!instagram && pagina.access_token) {
        try {
          const comTokenDaPagina = await chamar<{
            instagram_business_account?: InstagramDaPagina;
            connected_instagram_account?: InstagramDaPagina;
          }>(pagina.id, { tokenExplicito: pagina.access_token, query: { fields: camposInstagram } });
          instagram = comTokenDaPagina.instagram_business_account ?? comTokenDaPagina.connected_instagram_account;
        } catch {
          // Sem permissão de ler o vínculo com o token da Página — segue sem Instagram, como antes.
        }
      }

      // O access_token da Página fica só aqui dentro: essa lista vai pro navegador.
      return { id: pagina.id, name: pagina.name, instagram_business_account: instagram };
    })
  );
}

export interface PostInstagram {
  id: string;
  caption?: string;
  media_type: string;
  media_url?: string;
  thumbnail_url?: string;
  permalink: string;
  timestamp: string;
  // Engajamento orgânico — vem direto no objeto da mídia, sem precisar do edge /insights. Usado
  // pelo Diagnóstico como SINAL de qual criativo/formato priorizar em anúncio pago, nunca como
  // recomendação de conteúdo orgânico isolada (ver src/lib/diagnostico).
  like_count?: number;
  comments_count?: number;
}

/** Posts recentes de uma conta do Instagram — alimenta o seletor "usar publicação existente" nos
 * modelos Engajamento e Alcance, e o Diagnóstico (engajamento orgânico por post). */
export async function listarPostsInstagram(instagramBusinessId: string): Promise<PostInstagram[]> {
  const dados = await chamar<{ data: PostInstagram[] }>(`${instagramBusinessId}/media`, {
    query: {
      fields: "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count",
      limit: 30,
    },
  });
  return dados.data;
}

/** Só quando saíram as últimas 100 publicações — é o que o Radar usa pra contar os posts de 30 dias. Com
 * as 30 de listarPostsInstagram, quem posta mais de uma vez por dia aparecia com menos posts do que fez;
 * sem legenda nem mídia, esta leitura ainda é bem mais leve. */
export async function listarDatasDePostsInstagram(instagramBusinessId: string): Promise<Pick<PostInstagram, "id" | "timestamp">[]> {
  const dados = await chamar<{ data: Pick<PostInstagram, "id" | "timestamp">[] }>(`${instagramBusinessId}/media`, {
    query: { fields: "id,timestamp", limit: 100 },
  });
  return dados.data;
}

const CAMPOS_POST = "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count";

/** Publicações do Instagram com filtro de período (timestamps Unix) e paginação — pra achar um post
 * antigo ou de um mês específico sem ficar limitado às 30 mais recentes. */
export async function buscarPostsInstagram(
  instagramBusinessId: string,
  opcoes: { desdeUnix?: number; ateUnix?: number; depois?: string; limit?: number } = {}
): Promise<{ posts: PostInstagram[]; proximo: string | null }> {
  const dados = await chamar<{ data: PostInstagram[]; paging?: { cursors?: { after?: string }; next?: string } }>(
    `${instagramBusinessId}/media`,
    {
      query: {
        fields: CAMPOS_POST,
        limit: opcoes.limit ?? 30,
        ...(opcoes.desdeUnix ? { since: opcoes.desdeUnix } : {}),
        ...(opcoes.ateUnix ? { until: opcoes.ateUnix } : {}),
        ...(opcoes.depois ? { after: opcoes.depois } : {}),
      },
    }
  );
  return { posts: dados.data, proximo: dados.paging?.next ? dados.paging.cursors?.after ?? null : null };
}

/** Acha uma publicação pelo link copiado do Instagram (…/p/CÓDIGO/, /reel/CÓDIGO/): percorre até
 * ~600 publicações e compara o código do link. null se não achar (link de outra conta, ou muito antigo). */
export async function acharPostPorLink(instagramBusinessId: string, link: string): Promise<PostInstagram | null> {
  const codigo = link.match(/instagram\.com\/(?:[\w.]+\/)?(?:p|reels?|tv)\/([A-Za-z0-9_-]+)/i)?.[1];
  if (!codigo) return null;
  let depois: string | undefined;
  for (let pagina = 0; pagina < 6; pagina++) {
    const r = await buscarPostsInstagram(instagramBusinessId, { limit: 100, depois });
    const achado = r.posts.find((p) => p.permalink?.includes(`/${codigo}`));
    if (achado) return achado;
    if (!r.proximo) return null;
    depois = r.proximo;
  }
  return null;
}

export interface PostInstagramEngajamento {
  id: string;
  timestamp: string;
  like_count?: number;
  comments_count?: number;
  permalink?: string;
  media_type?: string;
}

/** Alcance e visualizações de UM post (a Meta calcula por post; pode falhar em posts antigos ou stories). */
export async function obterInsightsDoPost(mediaId: string): Promise<{ alcance: number | null; visualizacoes: number | null }> {
  const dados = await chamar<{ data: Array<{ name: string; values?: Array<{ value?: number }>; total_value?: { value?: number } }> }>(
    `${mediaId}/insights`,
    { query: { metric: "reach,views" } }
  );
  const ler = (nome: string) => {
    const l = dados.data.find((x) => x.name === nome);
    const v = l?.total_value?.value ?? l?.values?.[0]?.value;
    return typeof v === "number" ? v : null;
  };
  return { alcance: ler("reach"), visualizacoes: ler("views") };
}

/** Posts do feed publicados a partir de `desdeUnix` com curtidas e comentários — campos que vêm
 * direto na mídia, sem precisar das permissões de insights. Pagina até `maxPaginas` de 100. */
export async function listarPostsInstagramDesde(
  instagramBusinessId: string,
  desdeUnix: number,
  maxPaginas = 5
): Promise<PostInstagramEngajamento[]> {
  const posts: PostInstagramEngajamento[] = [];
  let depois: string | undefined;
  for (let pagina = 0; pagina < maxPaginas; pagina++) {
    const dados = await chamar<{ data: PostInstagramEngajamento[]; paging?: { cursors?: { after?: string }; next?: string } }>(
      `${instagramBusinessId}/media`,
      { query: { fields: "id,timestamp,like_count,comments_count,permalink,media_type", limit: 100, since: desdeUnix, after: depois } }
    );
    posts.push(...dados.data);
    depois = dados.paging?.next ? dados.paging.cursors?.after : undefined;
    if (!depois) break;
  }
  return posts.filter((p) => new Date(p.timestamp).getTime() / 1000 >= desdeUnix);
}

/** Um post específico — usado quando "usar publicação existente" precisa buscar de novo a
 * imagem/legenda no momento de publicar (ver criarCriativoAPartirDePost em route.ts). */
export async function obterPostInstagram(mediaId: string): Promise<PostInstagram> {
  return chamar<PostInstagram>(mediaId, {
    query: { fields: "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp" },
  });
}

export interface StoryInstagram {
  id: string;
  timestamp: string;
}

/** Stories ATIVOS agora (postados nas últimas 24h) — diferente de listarPostsInstagram, a Meta não
 * guarda histórico de stories expirados nenhum, então esse endpoint só serve pra um poll periódico
 * ir registrando o que passou por aqui (ver smartads_stories_vistos em src/lib/stories.ts), nunca
 * pra reconstruir um período passado. */
export async function listarStoriesAtivosInstagram(instagramBusinessId: string): Promise<StoryInstagram[]> {
  const dados = await chamar<{ data: StoryInstagram[] }>(`${instagramBusinessId}/stories`, {
    query: { fields: "id,timestamp" },
  });
  return dados.data;
}

export interface ContaInstagramResumo {
  followers_count?: number;
  media_count?: number;
}

/** Seguidores e total de publicações da conta — usado pelo Diagnóstico como ponto de partida do
 * lado orgânico (crescimento de seguidor entra comparando essa leitura ao longo do tempo, já que
 * a Meta não devolve histórico de seguidores num único campo). */
export async function obterResumoContaInstagram(instagramBusinessId: string): Promise<ContaInstagramResumo> {
  return chamar<ContaInstagramResumo>(instagramBusinessId, {
    query: { fields: "followers_count,media_count" },
  });
}

export interface LinhaInsightInstagram {
  name: string;
  period: string;
  values?: Array<{ value: number; end_time?: string }>;
  /** Com metric_type=total_value a Meta devolve o total aqui, não em `values`. */
  total_value?: { value: number };
}

const valorDaLinhaInstagram = (linha: LinhaInsightInstagram | undefined): number | null =>
  linha?.total_value?.value ?? linha?.values?.[0]?.value ?? null;

/** Alcance orgânico e visitas ao perfil no período — sinal de quão bem a conta anda performando
 * sem mídia paga nenhuma envolvida, pro Diagnóstico cruzar com o desempenho pago. `reach` é a
 * métrica mais estável entre versões da API; `profile_views` pode não estar disponível em toda
 * conta (a chamada segue mesmo se uma métrica falhar — trata como ausente, não quebra o
 * diagnóstico inteiro por causa de uma métrica só). */
export async function obterInsightsContaInstagram(
  instagramBusinessId: string,
  diasAtras = 30,
  /** Fim da janela, em dias atrás (0 = agora). A Meta só aceita janelas de até 30 dias por chamada;
   * quem precisa de mais encadeia janelas deslocadas. */
  terminaDiasAtras = 0
): Promise<{ reach: number; profileViews: number | null }> {
  try {
    const dados = await chamar<{ data: LinhaInsightInstagram[] }>(`${instagramBusinessId}/insights`, {
      query: {
        metric: "reach,profile_views",
        period: "day",
        metric_type: "total_value",
        since: Math.floor((Date.now() - diasAtras * 86_400_000) / 1000),
        until: Math.floor((Date.now() - terminaDiasAtras * 86_400_000) / 1000),
      },
    });
    const reach = valorDaLinhaInstagram(dados.data.find((linha) => linha.name === "reach")) ?? 0;
    const profileViews = valorDaLinhaInstagram(dados.data.find((linha) => linha.name === "profile_views"));
    return { reach, profileViews };
  } catch {
    // Conta sem permissão/histórico suficiente pra insights — Diagnóstico segue só com o que tem.
    return { reach: 0, profileViews: null };
  }
}

const METRICAS_ORGANICAS_INSTAGRAM = ["views", "reach", "likes", "comments", "shares", "saves", "profile_views"];

// A Meta recusa janelas de insights do Instagram maiores que 30 dias — fica 1h abaixo pra nunca
// estourar por arredondamento.
const JANELA_MAXIMA_MS = 30 * 86_400_000 - 3_600_000;

function descreverErro(e: unknown): string {
  const original = (e as { original?: { message?: string; code?: number; error_subcode?: number } })?.original;
  if (original?.message) {
    return `${original.message}${original.code ? ` (código ${original.code}${original.error_subcode ? `/${original.error_subcode}` : ""})` : ""}`;
  }
  return e instanceof Error ? e.message : String(e);
}

export interface InsightsInstagramRelatorio {
  /** Totais da conta (orgânico + pago somados) por métrica; métrica que falhou fica de fora. */
  metricas: Record<string, number>;
  /** Novos seguidores no período (só os últimos 30 dias — limite da Meta); null se indisponível. */
  novosSeguidores: number | null;
  erros: string[];
}

/** Insights da conta do Instagram numa janela de até 30 dias terminando `terminaDiasAtras` dias
 * atrás. Usa o token da conexão e, se a Meta recusar, tenta de novo com o token da Página (algumas
 * contas só leem insights do Instagram assim). Tenta todas as métricas numa chamada; se alguma não
 * existir pra essa conta, repete uma a uma. Os erros reais da Meta voltam em `erros`. */
export async function obterInsightsInstagramRelatorio(
  instagramBusinessId: string,
  pageId: string | null,
  diasJanela: number,
  terminaDiasAtras: number,
  comSeguidores: boolean
): Promise<InsightsInstagramRelatorio> {
  const fim = Date.now() - terminaDiasAtras * 86_400_000;
  const inicio = Math.max(fim - diasJanela * 86_400_000, fim - JANELA_MAXIMA_MS);
  const since = Math.floor(inicio / 1000);
  const until = Math.floor(fim / 1000);
  const erros: string[] = [];

  let tokenPagina: string | null | undefined;
  const chamarComFallback = async (query: Record<string, unknown>) => {
    try {
      return await chamar<{ data: LinhaInsightInstagram[] }>(`${instagramBusinessId}/insights`, { query });
    } catch (primeiro) {
      if (!pageId) throw primeiro;
      try {
        if (tokenPagina === undefined) tokenPagina = await obterTokenDePagina(pageId);
        if (!tokenPagina) throw primeiro;
        return await chamar<{ data: LinhaInsightInstagram[] }>(`${instagramBusinessId}/insights`, {
          query,
          tokenExplicito: tokenPagina,
        });
      } catch {
        throw primeiro;
      }
    }
  };

  const metricas: Record<string, number> = {};
  const consultar = async (lista: string[]) => {
    const dados = await chamarComFallback({
      metric: lista.join(","),
      period: "day",
      metric_type: "total_value",
      since,
      until,
    });
    for (const linha of dados.data) {
      const valor = valorDaLinhaInstagram(linha);
      if (valor !== null) metricas[linha.name] = valor;
    }
  };
  try {
    await consultar(METRICAS_ORGANICAS_INSTAGRAM);
  } catch (e) {
    erros.push(descreverErro(e));
    for (const metrica of METRICAS_ORGANICAS_INSTAGRAM) {
      try {
        await consultar([metrica]);
      } catch (e2) {
        const msg = `${metrica}: ${descreverErro(e2)}`;
        if (!erros.includes(msg)) erros.push(msg);
      }
    }
  }

  let novosSeguidores: number | null = null;
  if (comSeguidores) {
    try {
      const dados = await chamarComFallback({ metric: "follower_count", period: "day", since, until });
      const valores = dados.data.find((l) => l.name === "follower_count")?.values;
      if (valores) novosSeguidores = valores.reduce((soma, v) => soma + (Number(v.value) || 0), 0);
    } catch (e) {
      erros.push(`follower_count: ${descreverErro(e)}`);
    }
  }

  return { metricas, novosSeguidores, erros };
}

/** Novos seguidores dia a dia dos últimos 30 dias (limite da Meta pra essa métrica). Cada item é o
 * ganho do dia `dia` (AAAA-MM-DD, dia civil da conta). Usa o token da conexão e, se a Meta recusar,
 * o token da Página — mesmo caminho dos outros insights do Instagram. */
export async function obterSerieSeguidoresInstagram(
  instagramBusinessId: string,
  pageId: string | null
): Promise<Array<{ fimIso: string; valor: number }>> {
  const fim = Date.now();
  const query = {
    metric: "follower_count",
    period: "day",
    since: Math.floor((fim - JANELA_MAXIMA_MS) / 1000),
    until: Math.floor(fim / 1000),
  };
  let dados: { data: LinhaInsightInstagram[] };
  try {
    dados = await chamar<{ data: LinhaInsightInstagram[] }>(`${instagramBusinessId}/insights`, { query });
  } catch (primeiro) {
    if (!pageId) throw primeiro;
    const tokenPagina = await obterTokenDePagina(pageId).catch(() => null);
    if (!tokenPagina) throw primeiro;
    dados = await chamar<{ data: LinhaInsightInstagram[] }>(`${instagramBusinessId}/insights`, { query, tokenExplicito: tokenPagina });
  }
  const valores = dados.data.find((l) => l.name === "follower_count")?.values ?? [];
  return valores.filter((v) => v.end_time).map((v) => ({ fimIso: v.end_time as string, valor: Number(v.value) || 0 }));
}

/** Token de acesso da própria Página — contas que migraram pra "nova experiência de Páginas" da
 * Meta exigem token de Página (não o token de usuário comum) pra ler o feed de posts dela
 * (achado em 13/09/2026: "é necessário um token de acesso à Página para esta ligação na nova
 * experiência de Páginas"). Deriva na hora a partir do token de usuário já salvo — não precisa
 * guardar nada novo no banco nem renovar nada à parte, já que herda a validade do token de
 * usuário original. */
export async function obterTokenDePagina(pageId: string): Promise<string | null> {
  const dados = await chamar<{ data: Array<{ id: string; access_token: string }> }>("me/accounts", {
    conexaoId: await conexaoIdDoAtivo(pageId),
    query: { fields: "id,access_token", limit: 500 },
  });
  return dados.data.find((pagina) => pagina.id === pageId)?.access_token ?? null;
}

export interface ResultadoBuscaPostDaPagina {
  postId: string | null;
  /** Quantos posts a Página teve nesse período (janela de busca) — 0 é sinal forte de cross-post
   * desligado; >0 mas postId null é sinal de que o post certo só não caiu dentro da janela aceita. */
  totalPostsNoPeriodo: number;
  /** Distância (minutos) do post da Página mais próximo encontrado, aceito ou não — vai pro erro
   * mostrado pra pessoa, pra não ficar só no genérico "não achei" sem dizer o quão perto chegou. */
  diferencaMaisProximaMin: number | null;
}

// Janela aceita pro cross-post — era 10 min ("quase simultâneo"), mas o log de produção mostrou
// boost automático falhando com "sem cross-post" em posts que tinham cross-post de verdade: o
// replicar do Instagram pra Página nem sempre é rápido, a Meta pode demorar bem mais que isso.
// 3h é folgado o bastante pra cobrir esse atraso sem risco real de casar com o post errado — a
// conta posta no máximo poucas vezes por dia, e o match sempre pega o mais próximo do horário alvo.
const JANELA_ACEITA_MS = 3 * 60 * 60 * 1000;

/** Procura, entre os posts recentes da Página, um publicado perto do horário do post do Instagram
 * selecionado em "usar publicação existente" — cobre o caso comum (principalmente Reels) em que a
 * própria Meta replica automaticamente o conteúdo do Instagram pra Página quando o cross-post tá
 * ligado na conta. Sem achar esse post da Página não tem como turbinar o post de verdade: testado
 * direto contra a API real em 23/09/2026 (via ação boost_post do Windsor.ai) que a Meta rejeita o
 * ID do Instagram como referência de "post existente" pra criar anúncio, mas aceita o ID do post
 * da Página normalmente. Fora da janela aceita, devolve postId null (com o diagnóstico do que foi
 * encontrado) e quem chamar cai no caminho de recriar o conteúdo como anúncio novo (ver route.ts). */
export async function encontrarPostDaPaginaCorrespondente(
  pageId: string,
  tokenPagina: string,
  timestampPostInstagram: string,
  legendaInstagram?: string
): Promise<ResultadoBuscaPostDaPagina> {
  const alvo = new Date(timestampPostInstagram).getTime();
  // since/until em TIMESTAMP UNIX (segundos), nunca em data "AAAA-MM-DD": com data, uma janela de
  // ±3h que cai inteira num dia só vira since == until e a Meta recusa com "(#100) since should be
  // less than until" — foi o que derrubou o boost de um post das 12h (29/09/2026), e o catch engolia
  // isso como "sem cross-post". Busca ±24h pra achar também o post que a pessoa publicou na Página
  // à mão, bem depois do Instagram (cross-post que falhou); quem decide se serve é o filtro abaixo.
  const DIA_MS = 24 * 60 * 60 * 1000;
  const desde = Math.floor((alvo - DIA_MS) / 1000);
  const ate = Math.ceil((alvo + DIA_MS) / 1000);

  const dados = await chamar<{ data: Array<{ id: string; created_time: string; message?: string }> }>(
    `${pageId}/posts`,
    { tokenExplicito: tokenPagina, query: { fields: "id,created_time,message", since: desde, until: ate, limit: 100 } }
  );

  const normalizar = (t?: string) => (t ?? "").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 40);
  const legendaAlvo = normalizar(legendaInstagram);

  let melhor: { id: string; diffMs: number } | null = null;
  let melhorPorLegenda: { id: string; diffMs: number } | null = null;
  for (const post of dados.data) {
    const diffMs = Math.abs(new Date(post.created_time).getTime() - alvo);
    if (!melhor || diffMs < melhor.diffMs) melhor = { id: post.id, diffMs };
    // Mesma legenda = mesmo conteúdo, mesmo que a Página tenha recebido horas depois.
    if (legendaAlvo.length >= 10 && normalizar(post.message) === legendaAlvo) {
      if (!melhorPorLegenda || diffMs < melhorPorLegenda.diffMs) melhorPorLegenda = { id: post.id, diffMs };
    }
  }

  if (melhorPorLegenda) {
    return {
      postId: melhorPorLegenda.id,
      totalPostsNoPeriodo: dados.data.length,
      diferencaMaisProximaMin: Math.round(melhorPorLegenda.diffMs / 60_000),
    };
  }

  const dentroDaJanela = melhor !== null && melhor.diffMs <= JANELA_ACEITA_MS;
  return {
    postId: dentroDaJanela ? melhor!.id : null,
    totalPostsNoPeriodo: dados.data.length,
    diferencaMaisProximaMin: melhor ? Math.round(melhor.diffMs / 60_000) : null,
  };
}

// ============================================================================
// Busca de localização e interesse (autocomplete do construtor de público)
// ============================================================================

export interface ResultadoBuscaLocalizacao {
  key: string;
  name: string;
  type: "city" | "region" | "country";
  country_code?: string;
  region?: string;
}

export async function buscarLocalizacoes(
  termo: string,
  tipos: Array<"city" | "region" | "country"> = ["city", "region", "country"]
): Promise<ResultadoBuscaLocalizacao[]> {
  if (termo.trim().length < 2) return [];
  const dados = await chamar<{ data: ResultadoBuscaLocalizacao[] }>("search", {
    query: { type: "adgeolocation", q: termo, location_types: tipos, limit: 12 },
  });
  return dados.data;
}

export interface ResultadoBuscaInteresse {
  id: string;
  name: string;
  audience_size_lower_bound?: number;
  audience_size_upper_bound?: number;
}

export async function buscarInteresses(termo: string): Promise<ResultadoBuscaInteresse[]> {
  if (termo.trim().length < 2) return [];
  const dados = await chamar<{ data: ResultadoBuscaInteresse[] }>("search", {
    query: { type: "adinterest", q: termo, limit: 12 },
  });
  return dados.data;
}

// ============================================================================
// Públicos salvos já existentes na conta (reaproveitar o que o cliente já tinha no Gerenciador)
// ============================================================================

export interface PublicoSalvoMeta {
  id: string;
  name: string;
  targeting: Record<string, unknown>;
  approximate_count_upper_bound?: number;
}

export async function listarPublicosSalvosDaMeta(adAccountId: string): Promise<PublicoSalvoMeta[]> {
  const dados = await chamar<{ data: PublicoSalvoMeta[] }>(`${adAccountId}/saved_audiences`, {
    query: { fields: "id,name,targeting,approximate_count_upper_bound", limit: 100 },
  });
  return dados.data;
}

// ============================================================================
// Montagem do targeting a partir do público salvo do SmartAds
// ============================================================================

/**
 * Converte o público montado no SmartAds (localizações + interesses) pro formato `targeting` que
 * a Meta espera no conjunto de anúncios. Instagram por padrão; o Facebook só entra quando a pessoa
 * marca "também no Facebook" na campanha manual (`facebook`): foto/carrossel só no feed; vídeo (Reels) em
 * feed e Reels, igual ao Instagram; campanha de delivery (só Stories) em Stories. A Meta não aceita
 * Stories do Facebook sozinho — só junto com o feed do Facebook ou os Stories do Instagram. Posicionamento no Instagram: feed sempre;
 * Reels só entra quando o criativo vem de um post de vídeo (Reels de verdade) — foto e carrossel
 * ficam só no feed, sem Stories (nenhum dos dois casos usa Stories).
 *
 * Os enums exatos de posicionamento (`instagram_positions`) foram os mais usados/documentados no
 * momento da escrita — validar contra uma campanha de teste real antes do primeiro uso em produção,
 * igual já previsto pra outros pontos da integração (destination_type de "visita ao perfil", anexo
 * de formulário de Leads).
 */
export function montarTargeting(
  publico: Publico,
  ehReels: boolean = false,
  posicionamento?: "stories" | "reels" | "feed",
  /** Também publica no Facebook; `video` diz qual conjunto de posicionamentos usar lá. */
  facebook?: { video: boolean }
): Record<string, unknown> {
  const geoLocations: Record<string, unknown[]> & { cities?: any[]; regions?: any[]; countries?: string[]; custom_locations?: any[] } = {};

  for (const localizacao of publico.localizacoes) {
    adicionarLocalizacao(geoLocations, localizacao);
  }

  const targeting: Record<string, unknown> = {
    geo_locations: geoLocations,
    age_min: publico.idadeMin ?? 18,
    age_max: publico.idadeMax ?? 65,
    publisher_platforms: facebook ? ["instagram", "facebook"] : ["instagram"],
    instagram_positions:
      posicionamento === "stories" ? ["story"] : posicionamento === "reels" ? ["reels"] : posicionamento === "feed" ? ["stream"] : ehReels ? ["stream", "reels"] : ["stream"],
    ...(facebook
      ? { facebook_positions: posicionamento === "stories" ? ["story"] : posicionamento === "reels" ? ["facebook_reels"] : posicionamento === "feed" ? ["feed"] : facebook.video ? ["feed", "facebook_reels"] : ["feed"] }
      : {}),
    // Passou a ser obrigatório sinalizar explicitamente se o público Advantage (expansão
    // automática de público pela própria Meta) está ligado — "0" porque o SmartAds sempre
    // trabalha com o público definido manualmente na tela (localizações + interesses), sem
    // deixar a Meta expandir sozinha por cima (achado em 12/09/2026 publicando uma campanha de
    // verdade: "sinalização de público Advantage é obrigatória").
    targeting_automation: { advantage_audience: 0 },
  };

  if (publico.genero === "homens") targeting.genders = [1];
  if (publico.genero === "mulheres") targeting.genders = [2];

  if (publico.interesses?.length) {
    targeting.flexible_spec = [
      { interests: publico.interesses.map((interesse) => ({ id: interesse.id, name: interesse.nome })) },
    ];
  }

  return targeting;
}

function adicionarLocalizacao(destino: any, localizacao: Localizacao) {
  if (localizacao.tipo === "cidade") {
    destino.cities ??= [];
    destino.cities.push({ key: localizacao.chave, radius: localizacao.raioKm, distance_unit: "kilometer" });
  } else if (localizacao.tipo === "ponto") {
    destino.custom_locations ??= [];
    destino.custom_locations.push({
      latitude: localizacao.latitude,
      longitude: localizacao.longitude,
      radius: localizacao.raioKm,
      distance_unit: "kilometer",
    });
  } else if (localizacao.tipo === "regiao") {
    destino.regions ??= [];
    destino.regions.push({ key: localizacao.chave });
  } else if (localizacao.tipo === "pais") {
    destino.countries ??= [];
    destino.countries.push(localizacao.codigo);
  }
}

// ============================================================================
// Campanha
// ============================================================================

export interface CriarCampanhaParams {
  name: string;
  objective: string; // "OUTCOME_ENGAGEMENT" | "OUTCOME_AWARENESS" | "OUTCOME_LEADS" | "OUTCOME_TRAFFIC"
}

/** Campanha nasce ATIVA — pedido explícito do dono do produto (antes nascia pausada por
 * segurança; decisão revertida em 12/09/2026 depois de testar o fluxo em produção). */
export async function criarCampanha(adAccountId: string, params: CriarCampanhaParams): Promise<{ id: string }> {
  return chamar(`${adAccountId}/campaigns`, {
    metodo: "POST",
    corpo: {
      name: params.name,
      objective: params.objective,
      status: "ACTIVE",
      special_ad_categories: [],
      // Campo da CAMPANHA, não do conjunto de anúncios (a primeira tentativa colocou no
      // conjunto e o erro continuou idêntico). Controla se os conjuntos dentro dela podem
      // compartilhar orçamento entre si; "false" porque o SmartAds sempre dá um
      // orçamento fixo e independente pra cada conjunto (ABO), nunca deixa a Meta realocar
      // sozinha. Obrigatório desde que a conta não usa orçamento no nível da campanha (achado em
      // 12/09/2026 publicando uma campanha de verdade).
      is_adset_budget_sharing_enabled: false,
    },
  });
}

export async function pausarCampanha(campaignId: string) {
  return chamar(campaignId, { metodo: "POST", corpo: { status: "PAUSED" } });
}

export async function ativarCampanha(campaignId: string) {
  return chamar(campaignId, { metodo: "POST", corpo: { status: "ACTIVE" } });
}

// ============================================================================
// Conjunto de anúncios (ad set) — orçamento vive aqui (ABO: cada conjunto tem o seu próprio,
// mais simples de entender e de mostrar no painel do que orçamento no nível da campanha).
// ============================================================================

export interface CriarConjuntoParams {
  name: string;
  campaignId: string;
  optimizationGoal: string;
  billingEvent: string;
  destinationType?: string;
  promotedObject?: Record<string, unknown>;
  targeting: Record<string, unknown>;
  orcamentoCentavos: number;
  tipoOrcamento: "diario" | "vitalicio";
  dataInicio?: string; // ISO — obrigatório quando vitalicio
  dataFim?: string; // ISO — obrigatório quando vitalicio
}

export async function criarConjuntoDeAnuncios(
  adAccountId: string,
  params: CriarConjuntoParams
): Promise<{ id: string }> {
  const corpo: Record<string, unknown> = {
    name: params.name,
    campaign_id: params.campaignId,
    optimization_goal: params.optimizationGoal,
    billing_event: params.billingEvent,
    targeting: params.targeting,
    status: "ACTIVE",
    // Passou a ser obrigatório informar a estratégia de lance explicitamente — antes a Meta
    // assumia esse padrão sozinha sem precisar declarar nada (achado em 12/09/2026 publicando
    // uma campanha de verdade: "valor ou restrições de lance são obrigatórios"). Mantém o
    // comportamento de sempre: deixa a Meta buscar o menor custo por resultado, sem teto de
    // lance manual — a opção mais simples e a que o SmartAds sempre pretendeu usar.
    bid_strategy: "LOWEST_COST_WITHOUT_CAP",
  };

  if (params.destinationType) corpo.destination_type = params.destinationType;
  if (params.promotedObject) corpo.promoted_object = params.promotedObject;

  if (params.tipoOrcamento === "diario") {
    corpo.daily_budget = params.orcamentoCentavos;
    // Data-fim é opcional no diário (a Meta aceita end_time mesmo sem lifetime_budget) — só define
    // quando o usuário quis um "contínuo até tal dia" em vez de "até eu pausar".
    if (params.dataFim) corpo.end_time = params.dataFim;
  } else {
    corpo.lifetime_budget = params.orcamentoCentavos;
    corpo.start_time = params.dataInicio;
    corpo.end_time = params.dataFim;
  }

  return chamar(`${adAccountId}/adsets`, { metodo: "POST", corpo });
}

/** Deixa um conjunto que já está no ar só no feed (tira Reels do Instagram e do Facebook), mantendo o
 * resto do público como está. Devolve false quando ele já estava só no feed (nada a mudar). */
export async function deixarConjuntoSoNoFeed(adsetId: string): Promise<boolean> {
  const { targeting } = await chamar<{ targeting?: Record<string, unknown> }>(adsetId, { query: { fields: "targeting" } });
  if (!targeting) return false;
  const ig = (targeting.instagram_positions as string[] | undefined) ?? [];
  const fb = (targeting.facebook_positions as string[] | undefined) ?? [];
  const igNovo = ig.filter((p) => p !== "reels");
  const fbNovo = fb.filter((p) => p !== "facebook_reels");
  if (igNovo.length === ig.length && fbNovo.length === fb.length) return false;
  const novo: Record<string, unknown> = { ...targeting, instagram_positions: igNovo.length ? igNovo : ["stream"] };
  if (fb.length) novo.facebook_positions = fbNovo.length ? fbNovo : ["feed"];
  await chamar(adsetId, { metodo: "POST", corpo: { targeting: novo } });
  return true;
}

export async function pausarConjunto(adsetId: string) {
  return chamar(adsetId, { metodo: "POST", corpo: { status: "PAUSED" } });
}

export async function ativarConjunto(adsetId: string) {
  return chamar(adsetId, { metodo: "POST", corpo: { status: "ACTIVE" } });
}

export async function definirOrcamentoConjunto(
  adsetId: string,
  tipoOrcamento: "diario" | "vitalicio",
  valorCentavos: number
) {
  const corpo = tipoOrcamento === "diario" ? { daily_budget: valorCentavos } : { lifetime_budget: valorCentavos };
  return chamar(adsetId, { metodo: "POST", corpo });
}

/** Orçamento atual do conjunto — usado pelas regras de automação que ajustam por PORCENTAGEM
 * (precisam saber o valor de partida antes de calcular o novo). */
export async function obterOrcamentoConjunto(
  adsetId: string
): Promise<{ tipo: "diario" | "vitalicio"; valorCentavos: number } | null> {
  const dados = await chamar<{ daily_budget?: string; lifetime_budget?: string }>(adsetId, {
    query: { fields: "daily_budget,lifetime_budget" },
  });
  if (dados.daily_budget) return { tipo: "diario", valorCentavos: Number(dados.daily_budget) };
  if (dados.lifetime_budget) return { tipo: "vitalicio", valorCentavos: Number(dados.lifetime_budget) };
  return null;
}

// ============================================================================
// Criativo e anúncio
// ============================================================================

/** Anúncio a partir de um post que JÁ existe na Página (achado via encontrarPostDaPaginaCorrespondente)
 * — usa object_story_id direto, sem call_to_action nem link nenhum. Validado direto contra a API
 * real em 23/09/2026 (via ação boost_post do Windsor.ai): isso funciona exatamente assim quando o
 * conjunto de anúncios tem destination_type ON_POST + promoted_object com o page_id (ver route.ts)
 * — a Meta não pede mais nada além disso, e o engajamento acumula no post de verdade, não num
 * post novo. Nenhuma das tentativas anteriores com source_instagram_media_id funcionava porque a
 * Meta nunca reconhece o ID do Instagram como "post existente" pra esse fim — só o ID do post da
 * própria Página. */
export async function criarCriativoDoPostDaPagina(
  adAccountId: string,
  params: { objectStoryId: string; name: string }
): Promise<{ id: string }> {
  return chamar(`${adAccountId}/adcreatives`, {
    metodo: "POST",
    corpo: { name: params.name, object_story_id: params.objectStoryId },
  });
}

/** Criativo a partir do post do PRÓPRIO Instagram, sem precisar de cross-post no Facebook — o mesmo
 * que o Gerenciador de Anúncios faz em "Usar publicação existente > Instagram". O engajamento
 * acumula no post original do Instagram. Testa as formas de envio aceitas pela Meta em ordem e
 * devolve o erro de cada uma se nenhuma passar (não dá pra testar contra a Meta fora de produção). */
export async function criarCriativoDoPostDoInstagram(
  adAccountId: string,
  params: { instagramMediaId: string; instagramUserId: string; pageId: string; name: string }
): Promise<{ id: string }> {
  const variantes: Array<Record<string, unknown>> = [
    { source_instagram_media_id: params.instagramMediaId, instagram_user_id: params.instagramUserId },
    { source_instagram_media_id: params.instagramMediaId, instagram_actor_id: params.instagramUserId },
    {
      source_instagram_media_id: params.instagramMediaId,
      instagram_user_id: params.instagramUserId,
      object_id: params.pageId,
    },
  ];
  const erros: string[] = [];
  for (const variante of variantes) {
    try {
      return await chamar<{ id: string }>(`${adAccountId}/adcreatives`, {
        metodo: "POST",
        corpo: { name: params.name, ...variante },
      });
    } catch (e) {
      erros.push(e instanceof Error ? e.message : String(e));
    }
  }
  throw new Error(erros.join(" | "));
}

/** Criativo a partir de um post/Reel do Instagram que já existe, com botão levando a um link
 * (campanhas de delivery). Tenta variações do campo do usuário do Instagram; se a Meta recusar todas,
 * junta os motivos na mensagem. */
export async function criarCriativoDoPostInstagramComLink(
  adAccountId: string,
  params: { instagramMediaId: string; instagramUserId: string; link: string; callToAction: string; name: string }
): Promise<{ id: string }> {
  const cta = { type: params.callToAction, value: { link: params.link } };
  const variantes: Array<Record<string, unknown>> = [
    { source_instagram_media_id: params.instagramMediaId, instagram_user_id: params.instagramUserId, call_to_action: cta },
    { source_instagram_media_id: params.instagramMediaId, instagram_actor_id: params.instagramUserId, call_to_action: cta },
  ];
  const erros: string[] = [];
  for (const variante of variantes) {
    try {
      return await chamar<{ id: string }>(`${adAccountId}/adcreatives`, {
        metodo: "POST",
        corpo: { name: params.name, ...variante },
      });
    } catch (e) {
      erros.push(e instanceof Error ? e.message : String(e));
    }
  }
  throw new Error(`A Meta recusou usar esse post com botão e link (${erros.join(" | ")}). Tente subir a arte nova.`);
}

/** Anúncio novo ("dark post" — não aparece no feed orgânico, só roda como anúncio), com imagem e
 * link opcional (usado em Cliques no Link) ou sem link (Engajamento/Alcance/Visita ao perfil). */
export async function criarCriativoNovo(
  adAccountId: string,
  params: {
    name: string;
    pageId: string;
    instagramUserId?: string;
    imageHash?: string;
    videoId?: string;
    mensagem: string;
    titulo?: string;
    descricao?: string;
    link?: string;
    callToAction?: string;
    /** ID do formulário de Leads já existente no Meta Business Suite — usado só no modelo
     * Formulário. TODO: validar o encaixe exato (call_to_action.value.lead_gen_form_id) com uma
     * campanha de teste real antes do primeiro uso em produção, como já previsto no plano original. */
    leadGenFormId?: string;
  }
): Promise<{ id: string }> {
  const linkData: Record<string, unknown> = {
    message: params.mensagem,
    link: params.link ?? "https://www.instagram.com/", // exigido pela Meta mesmo sem destino externo real
  };
  if (params.imageHash) linkData.image_hash = params.imageHash;
  if (params.titulo) linkData.name = params.titulo;
  if (params.descricao) linkData.description = params.descricao;
  if (params.callToAction === "WHATSAPP_MESSAGE") {
    // Botão de WhatsApp: a Meta recusa o parâmetro "link" dentro do value; o link vai em link_data.link.
    linkData.call_to_action = { type: "WHATSAPP_MESSAGE", value: { app_destination: "WHATSAPP" } };
  } else if (params.callToAction || params.leadGenFormId) {
    linkData.call_to_action = {
      type: params.callToAction ?? "SIGN_UP",
      value: {
        ...(params.link ? { link: params.link } : {}),
        ...(params.leadGenFormId ? { lead_gen_form_id: params.leadGenFormId } : {}),
      },
    };
  }

  return chamar(`${adAccountId}/adcreatives`, {
    metodo: "POST",
    corpo: {
      name: params.name,
      object_story_spec: {
        page_id: params.pageId,
        instagram_user_id: params.instagramUserId,
        ...(params.videoId
          ? {
              video_data: {
                video_id: params.videoId,
                message: params.mensagem,
                call_to_action: linkData.call_to_action,
                // Vídeo precisa de uma miniatura (a Meta recusa sem image_hash ou image_url).
                ...(params.imageHash ? { image_hash: params.imageHash } : {}),
              },
            }
          : { link_data: linkData }),
      },
    },
  });
}

export async function criarAnuncio(
  adAccountId: string,
  params: { name: string; adsetId: string; creativeId: string; status?: "ACTIVE" | "PAUSED" }
): Promise<{ id: string }> {
  return chamar(`${adAccountId}/ads`, {
    metodo: "POST",
    corpo: {
      name: params.name,
      adset_id: params.adsetId,
      creative: { creative_id: params.creativeId },
      status: params.status ?? "ACTIVE",
    },
  });
}

/** Retrato da conta de anúncio segundo a própria Meta (status, motivo de bloqueio, tipo de dono,
 * permissões do usuário, termos aceitos...) — usado só pra diagnóstico quando a Meta recusa criar
 * anúncio. Cada grupo de campos vai numa chamada separada: se a Meta recusar UM campo (permissão ou
 * campo que não existe na versão), os outros grupos ainda voltam. */
export async function diagnosticarContaDeAnuncio(adAccountId: string): Promise<Record<string, unknown>> {
  const grupos = [
    "account_status,disable_reason,created_time,age,currency",
    "is_personal,business,owner,agency_client_declaration",
    "user_tasks,tos_accepted,user_tos_accepted",
    "funding_source,funding_source_details,spend_cap,amount_spent,balance",
    "is_prepay_account,min_campaign_group_spend_cap,capabilities",
  ];
  const retrato: Record<string, unknown> = {};
  for (const campos of grupos) {
    try {
      Object.assign(retrato, await chamar<Record<string, unknown>>(adAccountId, { query: { fields: campos } }));
    } catch (e) {
      retrato[`erro(${campos})`] = e instanceof Error ? e.message : String(e);
    }
  }
  return retrato;
}

export async function pausarAnuncio(adId: string) {
  return chamar(adId, { metodo: "POST", corpo: { status: "PAUSED" } });
}

export async function ativarAnuncio(adId: string) {
  return chamar(adId, { metodo: "POST", corpo: { status: "ACTIVE" } });
}

/** Sobe uma imagem pra biblioteca da conta e devolve o `image_hash` usado em `criarCriativoNovo`. */
export async function subirImagem(adAccountId: string, imagemBase64: string): Promise<string> {
  const resposta = await chamar<{ images: Record<string, { hash: string }> }>(`${adAccountId}/adimages`, {
    metodo: "POST",
    corpo: { bytes: imagemBase64 },
  });
  const [primeira] = Object.values(resposta.images);
  return primeira.hash;
}

/** Baixa a mídia de um post (URL temporária do Instagram) e devolve em base64, pra subir como imagem nova. */
export async function baixarMidiaComoBase64(url: string): Promise<string> {
  const r = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`Não consegui baixar a imagem do post (HTTP ${r.status}).`);
  const bytes = Buffer.from(await r.arrayBuffer());
  if (bytes.length === 0 || bytes.length > 8_000_000) throw new Error("Imagem do post vazia ou grande demais pra copiar.");
  return bytes.toString("base64");
}

/** Sobe um vídeo pela URL dele (a Meta baixa sozinha) e espera ficar pronto pra criar o anúncio. */
export async function subirVideoDeUrl(adAccountId: string, fileUrl: string, titulo: string): Promise<string> {
  const { id } = await chamar<{ id: string }>(`${adAccountId}/advideos`, {
    metodo: "POST",
    corpo: { file_url: fileUrl, title: titulo },
  });
  for (let i = 0; i < 15; i++) {
    const { status } = await chamar<{ status?: { video_status?: string } }>(id, { query: { fields: "status" } });
    const estado = status?.video_status;
    if (estado === "ready") return id;
    if (estado === "error") throw new Error("A Meta não conseguiu processar o vídeo do post.");
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error("O vídeo ainda está processando na Meta. Tente de novo em alguns minutos.");
}

// ============================================================================
// Exclusão (usada no rollback quando uma etapa de criação falha no meio do caminho)
// ============================================================================

export async function excluirObjeto(id: string) {
  return chamar(id, { metodo: "DELETE" });
}

// ============================================================================
// Insights (relatórios)
// ============================================================================

const CAMPOS_INSIGHTS =
  "campaign_id,campaign_name,adset_id,ad_id,spend,impressions,clicks,reach,cpm,cpc,ctr,account_id,account_name";

export interface LinhaInsight {
  campaign_id?: string;
  campaign_name?: string;
  adset_id?: string;
  ad_id?: string;
  spend?: string;
  impressions?: string;
  clicks?: string;
  reach?: string;
  cpm?: string;
  cpc?: string;
  ctr?: string;
  /** Só com `comAcoes`. */
  inline_link_clicks?: string;
  actions?: AcaoInsight[];
  account_id?: string;
  account_name?: string;
  date_start?: string;
  date_stop?: string;
}

/** Quantas linhas `obterInsightsConta` traz no máximo: com essa quantidade, pode ter ficado alguma de fora. */
export const MAXIMO_DE_LINHAS = 500;

export async function obterInsightsConta(
  adAccountId: string,
  opcoes: {
    nivel?: "account" | "campaign" | "adset" | "ad";
    datePreset?: string;
    /** Intervalo customizado (ex: "os 7 dias ANTES do last_7d", pra comparação período a
     * período) — a Meta não tem um date_preset pronto pra isso. Quando presente, tem prioridade
     * sobre `datePreset`. */
    intervalo?: { desde: string; ate: string };
    /** Sem isso, cada linha vem separada por dia (bom pro gráfico). Passar `false` agrega tudo
     * num único total por conta/campanha — usado no resumo do relatório, que quer só o total. */
    porDia?: boolean;
    /** Pede também os cliques no link e a lista `actions` (mensagens etc.). */
    comAcoes?: boolean;
    limiteMs?: number;
  } = {}
): Promise<LinhaInsight[]> {
  const dados = await chamar<{ data: LinhaInsight[] }>(`${adAccountId}/insights`, {
    query: {
      level: opcoes.nivel ?? "campaign",
      fields: CAMPOS_INSIGHTS + (opcoes.comAcoes ? ",inline_link_clicks,actions" : ""),
      ...(opcoes.intervalo
        ? { time_range: { since: opcoes.intervalo.desde, until: opcoes.intervalo.ate } }
        : { date_preset: opcoes.datePreset ?? "last_7d" }),
      ...(opcoes.porDia === false ? {} : { time_increment: 1 }),
      limit: MAXIMO_DE_LINHAS,
    },
    limiteMs: opcoes.limiteMs,
  });
  return dados.data;
}

export interface AcaoInsight {
  action_type: string;
  value: string;
}

/** Linha de insights com TUDO que o relatório de tráfego usa — alcance, frequência, cliques e a
 * lista `actions` (engajamento, curtidas, comentários, salvamentos, visitas ao perfil...). Separada
 * de LinhaInsight/obterInsightsConta pra não mexer nas telas que já dependem daquela. */
export interface LinhaInsightRelatorio {
  campaign_id?: string;
  campaign_name?: string;
  spend?: string;
  impressions?: string;
  reach?: string;
  frequency?: string;
  clicks?: string;
  inline_link_clicks?: string;
  ctr?: string;
  cpm?: string;
  cpc?: string;
  actions?: AcaoInsight[];
  /** Só vem quando o relatório é pedido com breakdownPlataforma (instagram, facebook, audience_network...). */
  publisher_platform?: string;
  /** Só com comVideo: quem assistiu 15s+ (ou o vídeo inteiro, se mais curto) e quem assistiu até o fim. */
  video_thruplay_watched_actions?: AcaoInsight[];
  video_p100_watched_actions?: AcaoInsight[];
  date_start?: string;
  date_stop?: string;
}

export async function obterInsightsRelatorio(
  adAccountId: string,
  opcoes: {
    nivel: "account" | "campaign";
    desde: string;
    ate: string;
    porDia?: boolean;
    breakdownPlataforma?: boolean;
    /** Também pede as métricas de vídeo (ThruPlay e 100% assistido) — usado pela Análise do tráfego. */
    comVideo?: boolean;
  }
): Promise<LinhaInsightRelatorio[]> {
  const campos =
    "spend,impressions,reach,frequency,clicks,inline_link_clicks,ctr,cpm,cpc,actions" +
    (opcoes.nivel === "campaign" ? ",campaign_id,campaign_name" : "") +
    (opcoes.comVideo ? ",video_thruplay_watched_actions,video_p100_watched_actions" : "");
  const dados = await chamar<{ data: LinhaInsightRelatorio[] }>(`${adAccountId}/insights`, {
    query: {
      level: opcoes.nivel,
      fields: campos,
      time_range: { since: opcoes.desde, until: opcoes.ate },
      ...(opcoes.porDia ? { time_increment: 1 } : {}),
      ...(opcoes.breakdownPlataforma ? { breakdowns: "publisher_platform" } : {}),
      limit: 500,
    },
  });
  return dados.data;
}

// ============================================================================
// Status/detalhe de campanhas (painel "campanhas no ar")
// ============================================================================

const CAMPOS_CAMPANHA =
  "id,name,status,effective_status,objective,daily_budget,lifetime_budget,start_time,stop_time";

export interface CampanhaMeta {
  id: string;
  name: string;
  status: string;
  effective_status: string;
  objective: string;
  daily_budget?: string;
  lifetime_budget?: string;
  start_time?: string;
  stop_time?: string;
}

export interface PaginaCampanhas {
  campanhas: CampanhaMeta[];
  proximoCursor: string | null;
}

/** A Meta não deu conta do pedido (erro dela, resposta cortada ou 30 s sem resposta): vale repetir pedindo
 * menos. Erro com motivo (permissão, conexão vencida, limite de chamadas) daria o mesmo de novo. */
function pedidoPesado(erro: unknown): boolean {
  if (erro instanceof ErroMetaNaoConectado) return false;
  const codigo = erro instanceof ErroGraphAPIException ? erro.original?.code : undefined;
  return codigo === undefined || codigo === 1 || codigo === 2;
}

interface LeituraPaginada<T> {
  itens: T[];
  proximoCursor: string | null;
  /** O tamanho de página que passou. */
  limite: number;
}

/** Uma página de uma lista. Conta com muita coisa: a Meta às vezes desiste da página inteira, e metade
 * costuma passar. */
async function lerPagina<T>(caminho: string, fields: string, limite: number, after?: string): Promise<LeituraPaginada<T>> {
  const ler = async (limit: number): Promise<LeituraPaginada<T>> => {
    const dados = await chamar<{ data: T[]; paging?: { cursors?: { after?: string }; next?: string } }>(caminho, {
      query: { fields, limit, after },
    });
    return { itens: dados.data, proximoCursor: dados.paging?.next ? dados.paging.cursors?.after ?? null : null, limite: limit };
  };
  return ler(limite).catch((erro) => {
    if (limite < 20 || !pedidoPesado(erro)) throw erro;
    return ler(Math.ceil(limite / 2));
  });
}

/** Lista que passa deste tempo vira erro: quem chamou fica com o que já tinha, e a rotina não estoura. */
const TEMPO_DA_LISTA_MS = 75_000;

/** A lista toda, até `maximo` itens (trava de segurança). Conta itens, e não páginas: depois de uma recusa
 * as páginas vêm pela metade, e contando páginas a conta grande perderia o fim da lista. */
async function lerLista<T>(caminho: string, fields: string, porPagina: number, maximo: number): Promise<T[]> {
  const itens: T[] = [];
  const prazo = Date.now() + TEMPO_DA_LISTA_MS;
  let limite = porPagina;
  let after: string | undefined;
  for (let restam = maximo; restam > 0; restam -= limite) {
    if (Date.now() > prazo) throw new Error("A Meta demorou demais para mandar a lista inteira.");
    const pagina = await lerPagina<T>(caminho, fields, limite, after);
    itens.push(...pagina.itens);
    limite = pagina.limite; // recusou uma vez: não pede a página inteira de novo
    if (!pagina.proximoCursor) break;
    after = pagina.proximoCursor;
  }
  return itens;
}

/** Paginado (padrão 10 por página) — contas com muitas campanhas (dezenas ou centenas) travavam
 * a tela "Campanhas no ar" carregando tudo de uma vez só. Passa `after` (cursor devolvido na
 * página anterior) pra buscar a próxima leva. */
export async function listarCampanhas(
  adAccountId: string,
  opcoes: { limit?: number; after?: string } = {}
): Promise<PaginaCampanhas> {
  const pagina = await lerPagina<CampanhaMeta>(`${adAccountId}/campaigns`, CAMPOS_CAMPANHA, opcoes.limit ?? 10, opcoes.after);
  return { campanhas: pagina.itens, proximoCursor: pagina.proximoCursor };
}

/** Campanhas pelo número, numa chamada só (até 50, o teto da Meta). Chamar dentro de `comContaMeta`: o número
 * não diz de qual conexão a campanha é. */
export async function obterCampanhas(ids: string[]): Promise<CampanhaMeta[]> {
  return Object.values(
    await chamar<Record<string, CampanhaMeta>>("", { query: { ids: ids.slice(0, 50).join(","), fields: CAMPOS_CAMPANHA } })
  );
}

/** As campanhas da conta, até `maximo`: raríssima conta de agência chega perto disso. */
export async function listarTodasCampanhas(
  adAccountId: string,
  { porPagina = 50, maximo = 250 }: { porPagina?: number; maximo?: number } = {}
): Promise<CampanhaMeta[]> {
  return lerLista<CampanhaMeta>(`${adAccountId}/campaigns`, CAMPOS_CAMPANHA, porPagina, maximo);
}

export interface CriativoCampanha {
  /** Miniatura pequena (160px) servida direto pela CDN da Meta — nada é guardado no nosso servidor. */
  thumbnailUrl: string | null;
  /** Começo da legenda do post (ou título do anúncio), numa linha só. */
  legenda: string | null;
}

function resumirLegenda(texto: string | null | undefined): string | null {
  const limpo = (texto ?? "").replace(/\s+/g, " ").trim();
  if (!limpo) return null;
  return limpo.length > 90 ? `${limpo.slice(0, 87)}…` : limpo;
}

/** Miniatura e legenda do anúncio de cada campanha da conta (id da campanha → criativo), pra
 * identificar de relance "que post é esse". Prefere anúncio ativo; sem texto no criativo (comum em
 * Boost de post existente), busca a legenda do post do Instagram. Tudo best-effort: falha vira mapa
 * parcial/vazio, nunca derruba a tela. */
export async function obterCriativosPorCampanha(adAccountId: string): Promise<Map<string, CriativoCampanha>> {
  const resultado = new Map<string, CriativoCampanha>();
  const midiaPorCampanha = new Map<string, string>();
  const ativos = new Set<string>();
  let after: string | undefined;

  for (let pagina = 0; pagina < 3; pagina++) {
    const dados = await chamar<{
      data: Array<{
        campaign_id?: string;
        effective_status?: string;
        creative?: { thumbnail_url?: string; body?: string; title?: string; effective_instagram_media_id?: string };
      }>;
      paging?: { cursors?: { after?: string }; next?: string };
    }>(`${adAccountId}/ads`, {
      query: {
        fields:
          "campaign_id,effective_status,creative.thumbnail_width(160).thumbnail_height(160){thumbnail_url,body,title,effective_instagram_media_id}",
        limit: 100,
        after,
      },
    });
    for (const ad of dados.data) {
      if (!ad.campaign_id || !ad.creative) continue;
      const ativo = ad.effective_status === "ACTIVE";
      if (resultado.has(ad.campaign_id) && !(ativo && !ativos.has(ad.campaign_id))) continue;
      if (ativo) ativos.add(ad.campaign_id);
      resultado.set(ad.campaign_id, {
        thumbnailUrl: ad.creative.thumbnail_url ?? null,
        legenda: resumirLegenda(ad.creative.body) ?? resumirLegenda(ad.creative.title),
      });
      if (ad.creative.effective_instagram_media_id) midiaPorCampanha.set(ad.campaign_id, ad.creative.effective_instagram_media_id);
      else midiaPorCampanha.delete(ad.campaign_id);
    }
    if (!dados.paging?.next) break;
    after = dados.paging.cursors?.after;
  }

  // Legenda do post do Instagram pros que não têm texto no criativo (uma chamada em lote).
  const semLegenda = [...resultado.entries()].filter(([id, c]) => !c.legenda && midiaPorCampanha.has(id)).slice(0, 50);
  if (semLegenda.length > 0) {
    try {
      const ids = [...new Set(semLegenda.map(([id]) => midiaPorCampanha.get(id) as string))];
      const midias = await chamar<Record<string, { caption?: string }>>("", { query: { ids: ids.join(","), fields: "caption" } });
      for (const [id, c] of semLegenda) {
        c.legenda = resumirLegenda(midias[midiaPorCampanha.get(id) as string]?.caption);
      }
    } catch {
      // Sem a legenda, segue só com a miniatura.
    }
  }
  return resultado;
}

/** Os posts do Instagram que já viraram anúncio nesta conta (os 300 anúncios mais recentes). */
export async function postsEmCampanha(adAccountId: string): Promise<UsoDoPost[]> {
  const anuncios = await lerLista<{
    effective_status?: string;
    campaign?: { name?: string };
    adset?: { end_time?: string };
    creative?: { effective_instagram_media_id?: string; source_instagram_media_id?: string; instagram_permalink_url?: string };
  }>(
    `${adAccountId}/ads`,
    "effective_status,campaign{name},adset{end_time},creative{effective_instagram_media_id,source_instagram_media_id,instagram_permalink_url}",
    100,
    300
  );
  return anuncios.flatMap((a) => {
    const midias = [a.creative?.effective_instagram_media_id, a.creative?.source_instagram_media_id].filter((id): id is string => !!id);
    const codigo = codigoDoPost(a.creative?.instagram_permalink_url);
    if (midias.length === 0 && !codigo) return [];
    const fim = a.adset?.end_time ?? null;
    // A Meta deixa como ativo o anúncio de uma campanha que já terminou.
    const noAr = a.effective_status === "ACTIVE" && !(fim && new Date(fim).getTime() < Date.now());
    return [{ midias, codigo, campanha: (a.campaign?.name ?? "sem nome").replace(/^🤖\s*/, ""), noAr, fim }];
  });
}

export interface ConjuntoResumoMeta {
  id: string;
  campaign_id: string;
  effective_status: string;
  daily_budget?: string;
  lifetime_budget?: string;
  /** O SmartAds grava a data de término no CONJUNTO (end_time), não na campanha (stop_time). */
  start_time?: string;
  end_time?: string;
}

/** Conta de anúncio ("act_…") dona de uma campanha/conjunto/anúncio — pra conferir que o id recebido
 * é mesmo da conta em que a pessoa está mexendo. */
export async function contaDeAnuncioDoObjeto(objetoId: string): Promise<string | null> {
  const d = await chamar<{ account_id?: string }>(objetoId, { query: { fields: "account_id" } });
  return d.account_id ? `act_${d.account_id}` : null;
}

/** De qual conta de anúncio e de qual campanha é um conjunto (quem muda o orçamento só tem o id dele). */
export async function donoDoConjunto(adsetId: string): Promise<{ conta: string | null; campanhaId: string | null }> {
  const d = await chamar<{ account_id?: string; campaign_id?: string }>(adsetId, { query: { fields: "account_id,campaign_id" } });
  return { conta: d.account_id ? `act_${d.account_id}` : null, campanhaId: d.campaign_id ?? null };
}

/** Uma campanha só, com os conjuntos dela: confere como ela ficou depois de pausar, ativar ou mudar o
 * orçamento, sem reler a conta inteira. */
export async function obterCampanhaComConjuntos(
  campanhaId: string
): Promise<{ campanha: CampanhaMeta; conjuntos: ConjuntoResumoMeta[] }> {
  const { adsets, ...campanha } = await chamar<CampanhaMeta & { adsets?: { data?: Array<Omit<ConjuntoResumoMeta, "campaign_id">> } }>(
    campanhaId,
    { query: { fields: `${CAMPOS_CAMPANHA},adsets.limit(100){id,effective_status,daily_budget,lifetime_budget,start_time,end_time}` } }
  );
  return { campanha, conjuntos: (adsets?.data ?? []).map((c) => ({ ...c, campaign_id: campanhaId })) };
}

/** Conjuntos de anúncios da conta (id da campanha, status e orçamento). O SmartAds cria as campanhas
 * com o orçamento no CONJUNTO (ver criarConjuntoDeAnuncios), então `daily_budget` na campanha vem
 * vazio — o orçamento real de cada campanha é a soma dos conjuntos dela. Até 400. */
export async function listarConjuntosDaConta(adAccountId: string): Promise<ConjuntoResumoMeta[]> {
  const campos = "id,campaign_id,effective_status,daily_budget,lifetime_budget,start_time,end_time";
  return lerLista<ConjuntoResumoMeta>(`${adAccountId}/adsets`, campos, 100, 400);
}

/** "Ativa" de verdade — não só effective_status "ACTIVE" sozinho: uma campanha com stop_time no
 * passado continua voltando como ACTIVE da Meta às vezes (mesmo caso de statusDaCampanha, em
 * src/lib/campanhasExibicao.ts), então o prazo é checado aqui também. */
export function campanhaAtivaAgora(campanha: Pick<CampanhaMeta, "effective_status" | "stop_time">): boolean {
  if (campanha.effective_status !== "ACTIVE") return false;
  if (campanha.stop_time && new Date(campanha.stop_time).getTime() < Date.now()) return false;
  return true;
}

export interface ResumoCampanhasAtivas {
  quantidade: number;
  orcamentoDiarioCentavos: number;
}

/** Quantas campanhas estão realmente ativas agora (não "teve gasto nos últimos 30 dias", que é
 * outra coisa — uma campanha pausada ou encerrada há semanas também tem gasto nesse período) e a
 * soma do orçamento diário (daily_budget) delas. Alimenta tanto o "Campanhas ativas" do Início
 * quanto a comparação do boost automático ("isso é quanto % do orçamento diário total da conta").
 * Campanha com orçamento vitalício (lifetime_budget, sem daily_budget) entra na contagem mas não na
 * soma de orçamento — não tem como converter isso numa taxa diária confiável sem saber quanto já
 * rodou do período. */
export async function obterResumoCampanhasAtivas(adAccountId: string): Promise<ResumoCampanhasAtivas> {
  const ativas = (await listarTodasCampanhas(adAccountId)).filter((c) => campanhaAtivaAgora(c));
  return {
    quantidade: ativas.length,
    orcamentoDiarioCentavos: ativas.reduce((total, c) => total + Number(c.daily_budget ?? 0), 0),
  };
}

// ============================================================================
// Ledger incremental do saldo disponível — a Meta não expõe "Fundos disponíveis" em nenhum campo
// (confirmado: nem balance, nem spend_cap, nem funding_source_details) e o log de atividades da
// conta (/activities) só guarda uns 6 dias de histórico pra trás (confirmado ao vivo: paginação
// parou sozinha depois de 1 página só, bem longe do gasto acumulado da conta desde sempre). Então
// reconstruir o saldo inteiro do zero não dá — mas dá pra MANTER um saldo próprio: a pessoa digita
// o valor real (visto no Gerenciador) uma vez, e a cada dia esse valor é ajustado somando só o que
// aconteceu DESDE o último cálculo (janela curta, sempre dentro da retenção de ~6 dias).
// ============================================================================

/** Cada evento de dinheiro entrando/saindo da conta, com o valor já extraído do extra_data.
 * `funding_event_successful` = Pix/boleto caindo na conta; `ad_account_billing_charge` = cobrança
 * automática (quase diária) que desconta do saldo. */
/** Lê o extra_data (JSON em texto) de uma atividade; malformado vira null em vez de derrubar a soma. */
function lerExtraData(texto: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(texto);
    return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Soma o que entrou (recargas) e o que foi cobrado entre `desde` (exclusivo) e `ate` (inclusivo,
 * padrão agora) — o limite superior evita contar duas vezes um evento que chega entre uma leitura
 * e a próxima. Valores em texto ("1400") também são aceitos. */
export async function somarMovimentacaoFinanceiraDesde(
  adAccountId: string,
  desde: Date,
  ate: Date = new Date()
): Promise<{ totalFundingCentavos: number; totalChargeCentavos: number }> {
  let totalFundingCentavos = 0;
  let totalChargeCentavos = 0;
  let after: string | undefined;

  // A Meta não filtra esse edge por event_type (testado com o parâmetro solto e com `filters`,
  // nenhum funcionou) — vem sempre em ordem do mais recente pro mais antigo, então pagina só até
  // passar de `desde`; como a janela é curta (1 dia normalmente), quase sempre para na 1ª página.
  for (let pagina = 0; pagina < 10; pagina++) {
    const dados = await chamar<{
      data: Array<{ event_type: string; event_time: string; extra_data?: string }>;
      paging?: { cursors?: { after?: string }; next?: string };
    }>(`${adAccountId}/activities`, { query: { limit: 100, fields: "event_type,event_time,extra_data", after } });

    let passouDoLimite = false;
    for (const item of dados.data) {
      if (new Date(item.event_time).getTime() <= desde.getTime()) {
        passouDoLimite = true;
        break;
      }
      if (new Date(item.event_time).getTime() > ate.getTime()) continue;
      if (!item.extra_data) continue;
      if (item.event_type === "funding_event_successful") {
        const extra = lerExtraData(item.extra_data);
        const valor = Number(extra?.amount);
        if (extra && Number.isFinite(valor)) totalFundingCentavos += valor;
      } else if (item.event_type === "ad_account_billing_charge") {
        const extra = lerExtraData(item.extra_data);
        const valor = Number(extra?.new_value);
        if (extra && Number.isFinite(valor)) totalChargeCentavos += valor;
      }
    }

    if (passouDoLimite || !dados.paging?.next || !dados.paging.cursors?.after) break;
    after = dados.paging.cursors.after;
  }

  return { totalFundingCentavos, totalChargeCentavos };
}

export interface RecargaMeta {
  /** Chave estável do evento (horário + valor) pra nunca gravar a mesma recarga duas vezes. */
  chave: string;
  quando: string; // ISO
  valorCentavos: number;
  /** Campos simples (número/texto) que a Meta mandou junto no evento — guardados pra descobrir se ela
   * informa o valor creditado depois de impostos/taxas. */
  extra: Record<string, string | number | boolean>;
}

/** Só campos simples e curtos do extra_data (sem objetos aninhados), pra guardar no banco com segurança. */
function extraSimples(extra: Record<string, unknown>): Record<string, string | number | boolean> {
  const saida: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(extra)) {
    if (typeof v === "number" || typeof v === "boolean") saida[k] = v;
    else if (typeof v === "string" && v.length <= 120) saida[k] = v;
  }
  return saida;
}

/** Recargas (funding_event_successful) da conta desde `desde`, uma a uma — a Meta só guarda ~6 dias
 * de atividades, então quem chama grava o que vier no próprio banco (ver smartads_investimentos). */
export async function listarRecargasDesde(adAccountId: string, desde: Date): Promise<RecargaMeta[]> {
  const recargas: RecargaMeta[] = [];
  let after: string | undefined;
  for (let pagina = 0; pagina < 10; pagina++) {
    const dados = await chamar<{
      data: Array<{ event_type: string; event_time: string; extra_data?: string }>;
      paging?: { cursors?: { after?: string }; next?: string };
    }>(`${adAccountId}/activities`, { query: { limit: 100, fields: "event_type,event_time,extra_data", after } });

    let passouDoLimite = false;
    for (const item of dados.data) {
      if (new Date(item.event_time).getTime() <= desde.getTime()) {
        passouDoLimite = true;
        break;
      }
      if (item.event_type !== "funding_event_successful" || !item.extra_data) continue;
      try {
        const extra = JSON.parse(item.extra_data);
        if (typeof extra.amount === "number" && extra.amount > 0) {
          recargas.push({ chave: `${item.event_time}|${extra.amount}`, quando: item.event_time, valorCentavos: extra.amount, extra: extraSimples(extra) });
        }
      } catch {
        /* extra_data ilegível — ignora o evento */
      }
    }
    if (passouDoLimite || !dados.paging?.next || !dados.paging.cursors?.after) break;
    after = dados.paging.cursors.after;
  }
  return recargas;
}

/** Novo saldo disponível = saldo anterior + o que entrou - o que foi cobrado, desde a última vez
 * que isso foi calculado. `null` quando ainda não tem um saldo anterior (conta nova, ninguém
 * digitou o valor inicial ainda) — quem chama decide o que fazer nesse caso (não dá pra "estimar"
 * um ponto de partida sem informação real, é exatamente esse o problema que motivou esse desenho). */
export async function calcularSaldoIncremental(
  adAccountId: string,
  saldoAnteriorCentavos: number | null,
  calculadoAnteriormenteEm: Date | null
): Promise<number | null> {
  if (saldoAnteriorCentavos === null || calculadoAnteriormenteEm === null) return null;
  const { totalFundingCentavos, totalChargeCentavos } = await somarMovimentacaoFinanceiraDesde(
    adAccountId,
    calculadoAnteriormenteEm
  );
  return saldoAnteriorCentavos + totalFundingCentavos - totalChargeCentavos;
}
