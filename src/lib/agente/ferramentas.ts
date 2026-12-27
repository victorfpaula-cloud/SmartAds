// Ferramentas do servidor MCP. Cada uma é um mapeamento fino para uma rota REAL do app (o MCP chama a
// rota por fetch interno repassando a chave): assim o middleware revalida, aplica a lista de bloqueios e
// registra tudo, e a lógica do app não é duplicada.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ID_META = /^\d{5,30}$/;

export interface Chamada {
  metodo: "GET" | "POST" | "PATCH" | "DELETE";
  caminho: string;
  corpo?: unknown;
  /** Empresa (ambiente) em que a rota roda: vira o cookie smartads_ambiente da chamada interna. */
  empresaId?: string;
}

export interface Ferramenta {
  nome: string;
  descricao: string;
  somenteLeitura: boolean;
  entrada: { type: "object"; properties: Record<string, unknown>; required?: string[] };
  montar: (a: Record<string, unknown>) => Chamada;
}

class ErroArgumento extends Error {}

function texto(a: Record<string, unknown>, k: string, obrigatorio = true): string | undefined {
  const v = a[k];
  if (v === undefined || v === null || v === "") {
    if (obrigatorio) throw new ErroArgumento(`Falta o argumento "${k}".`);
    return undefined;
  }
  if (typeof v !== "string") throw new ErroArgumento(`"${k}" deve ser texto.`);
  return v;
}
function uuid(a: Record<string, unknown>, k: string, obrigatorio = true): string | undefined {
  const v = texto(a, k, obrigatorio);
  if (v !== undefined && !UUID.test(v)) throw new ErroArgumento(`"${k}" não é um id válido.`);
  return v;
}
function idMeta(a: Record<string, unknown>, k: string): string {
  const v = texto(a, k) as string;
  if (!ID_META.test(v)) throw new ErroArgumento(`"${k}" não é um id da Meta válido.`);
  return v;
}
function inteiro(a: Record<string, unknown>, k: string, obrigatorio = true): number | undefined {
  const v = a[k];
  if (v === undefined || v === null) {
    if (obrigatorio) throw new ErroArgumento(`Falta o argumento "${k}".`);
    return undefined;
  }
  if (!Number.isInteger(v)) throw new ErroArgumento(`"${k}" deve ser um número inteiro.`);
  return v as number;
}
const qs = (o: Record<string, string | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : "";
};

const EMPRESA = { empresa_id: { type: "string", description: "Id da empresa (franquia ou conta única). Veja listar_empresas." } };
const CONTA = { conta_id: { type: "string", description: "Id da conta/unidade (contaId). Veja listar_unidades." } };
const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object" as const, properties, required });

export const FERRAMENTAS: Ferramenta[] = [
  // ---------------------------------------------------------------- consulta
  {
    nome: "listar_empresas",
    descricao: "Lista as empresas (franquias e contas únicas) com id, nome e tipo.",
    somenteLeitura: true,
    entrada: obj({}),
    montar: () => ({ metodo: "GET", caminho: "/api/agente/empresas" }),
  },
  {
    nome: "listar_unidades",
    descricao: "Unidades/contas de uma empresa: campanhas ativas, gasto do mês, se está sem saldo e estado do boost. boost.noAr = quantos boosts estão no ar e boost.porDiaCentavos = quanto eles gastam por dia somados (boost.orcamentoCentavos é o valor de cada um). Com semSaldo = true nada roda, mesmo aparecendo como ativo. listaAntigaDe preenchido = a última leitura das campanhas falhou nessa conta; o número é dessa data (listar_campanhas lê agora). administrada = true: o Victor, dono do app, administra essa unidade da franquia (null em conta única; marcar_administrada muda).",
    somenteLeitura: true,
    entrada: obj(EMPRESA, ["empresa_id"]),
    montar: (a) => ({ metodo: "GET", caminho: `/api/agente/unidades${qs({ empresa: uuid(a, "empresa_id") })}` }),
  },
  {
    nome: "ver_alertas",
    descricao: "O que precisa de atenção numa empresa (saldo, conta, boost, postagens, conexão), um alerta por unidade, com a tela onde resolver. 'assunto' diz o tipo (sem_saldo, saldo_baixo, sem_investir, boost_falhou, sem_postar...): use para juntar o mesmo assunto de várias unidades.",
    somenteLeitura: true,
    entrada: obj(EMPRESA, ["empresa_id"]),
    montar: (a) => ({ metodo: "GET", caminho: `/api/agente/alertas${qs({ empresa: uuid(a, "empresa_id") })}` }),
  },
  {
    nome: "ver_financeiro",
    descricao: "Saldo, ritmo de gasto, gasto do mês e projeção de cada conta de uma empresa. saldoLidoEm = quando o saldo foi lido na Meta (atualizar_financeiro lê agora). noCartao = true: a conta é cobrada depois e não tem saldo que acaba. semSaldo = true: nada roda até a recarga.",
    somenteLeitura: true,
    entrada: obj(EMPRESA, ["empresa_id"]),
    montar: (a) => ({ metodo: "GET", caminho: `/api/agente/financeiro${qs({ empresa: uuid(a, "empresa_id") })}` }),
  },
  {
    nome: "ver_radar_posts",
    descricao: "Radar de posts: último post, posts em 30 dias e stories de hoje de cada unidade de uma franquia. lidoEm = quando os posts foram lidos no Instagram (a leitura é refeita se tiver mais de meia hora).",
    somenteLeitura: true,
    entrada: obj(EMPRESA, ["empresa_id"]),
    montar: (a) => ({ metodo: "GET", caminho: `/api/agente/radar${qs({ empresa: uuid(a, "empresa_id") })}` }),
  },
  {
    nome: "ver_analise",
    descricao: "Análise de tráfego guardada (investiu, alcance, curtidas, comentários etc. por unidade, com o período anterior). Em franquia, administradas = as contas que o Victor administra e comparacao = elas contra as outras unidades, só no boost e em todo o tráfego (média por unidade e custo de cada resultado; meus = as administradas).",
    somenteLeitura: true,
    entrada: obj({ ...EMPRESA, dias: { type: "integer", enum: [7, 15, 30, 60, 90], description: "Período em dias (padrão 30)." } }, ["empresa_id"]),
    montar: (a) => ({ metodo: "GET", caminho: `/api/agente/analise${qs({ empresa: uuid(a, "empresa_id"), dias: inteiro(a, "dias", false)?.toString() })}` }),
  },
  {
    nome: "listar_campanhas",
    descricao: "Campanhas de uma conta (nome, status, orçamento, gasto, conversas e cliques no link), direto da Meta. spendTotal, conversas e cliques contam desde o começo da campanha; conversas = quantas pessoas começaram uma conversa pelo anúncio (WhatsApp, Direct ou Messenger), não cada mensagem trocada. conjuntoId é o conjunto de anúncios que guarda o valor (null = o valor está dividido entre vários). Gasto, conversas ou cliques null = a Meta não respondeu agora, não é zero. Use 'depois' para a próxima página.",
    somenteLeitura: true,
    entrada: obj({ ...EMPRESA, ...CONTA, depois: { type: "string", description: "Cursor da página seguinte." } }, ["empresa_id", "conta_id"]),
    montar: (a) => ({ metodo: "GET", caminho: `/api/campanhas/status${qs({ contaId: uuid(a, "conta_id"), after: texto(a, "depois", false) })}`, empresaId: uuid(a, "empresa_id") }),
  },
  {
    nome: "ver_resultado_24h",
    descricao: "Resultado de tráfego pago de hoje e ontem de uma conta (gasto, alcance, curtidas, conversas iniciadas, cliques no link etc.), e por campanha no ar. desdeInicio conta desde que a campanha entrou no ar; com soUltimosDias preenchido, conta só esses últimos dias; null = a Meta não respondeu agora.",
    somenteLeitura: true,
    entrada: obj({ ...EMPRESA, ...CONTA }, ["empresa_id", "conta_id"]),
    montar: (a) => ({ metodo: "GET", caminho: `/api/resultado-24h${qs({ contaId: uuid(a, "conta_id") })}`, empresaId: uuid(a, "empresa_id") }),
  },
  {
    nome: "ver_boost",
    descricao:
      "Configuração do boost automático de uma conta, como está gravada: ativo (ligado ou não), publicoId (nome em listar_publicos), orcamentoCentavos por dia, duracaoDias, tipoEntrega, postsPorDia, soFeed e todosOsPosts.",
    somenteLeitura: true,
    entrada: obj({ ...EMPRESA, ...CONTA }, ["empresa_id", "conta_id"]),
    montar: (a) => ({ metodo: "GET", caminho: `/api/contas-meta/${uuid(a, "conta_id")}/boost-automatico`, empresaId: uuid(a, "empresa_id") }),
  },
  {
    nome: "listar_publicos",
    descricao: "Públicos salvos de um cliente (para usar em campanhas e no boost).",
    somenteLeitura: true,
    entrada: obj({ ...EMPRESA, cliente_id: { type: "string", description: "Id do cliente (clienteId, aparece em listar_unidades)." } }, ["empresa_id", "cliente_id"]),
    montar: (a) => ({ metodo: "GET", caminho: `/api/publicos${qs({ clienteId: uuid(a, "cliente_id") })}`, empresaId: uuid(a, "empresa_id") }),
  },
  {
    nome: "listar_posts_instagram",
    descricao: "Publicações recentes do Instagram de uma unidade (id, legenda, link, curtidas), para escolher um post em campanhas.",
    somenteLeitura: true,
    entrada: obj({ ...EMPRESA, instagram_business_id: { type: "string" } }, ["empresa_id", "instagram_business_id"]),
    montar: (a) => ({ metodo: "GET", caminho: `/api/meta/posts-instagram${qs({ instagramBusinessId: idMeta(a, "instagram_business_id") })}`, empresaId: uuid(a, "empresa_id") }),
  },
  {
    nome: "ver_posts_em_campanha",
    descricao:
      "Posts do Instagram que já viraram anúncio nesta conta: midias (ids do post), codigo (o do link do post), campanha, noAr e fim. Confira antes de criar uma campanha com um post, para não anunciar o mesmo duas vezes.",
    somenteLeitura: true,
    entrada: obj({ ...EMPRESA, ...CONTA }, ["empresa_id", "conta_id"]),
    montar: (a) => ({ metodo: "GET", caminho: `/api/campanhas/posts-usados${qs({ contaId: uuid(a, "conta_id") })}`, empresaId: uuid(a, "empresa_id") }),
  },
  {
    nome: "ver_historico",
    descricao:
      "Histórico dos anúncios guardado dia a dia (gasto, impressões, cliques, engajamentos, conversas iniciadas), até ontem. Por unidade: total do período e do período anterior de mesmo tamanho. Confira diasLidos: se for menor que o período, faltam dados daquela unidade (não quer dizer que ela parou de anunciar); diasComAnuncio diz em quantos dias houve anúncio. Com conta_id vem também o dia a dia dessa unidade.",
    somenteLeitura: true,
    entrada: obj({ ...EMPRESA, ...CONTA, dias: { type: "integer", minimum: 1, maximum: 200, description: "Período em dias (padrão 30)." } }, ["empresa_id"]),
    montar: (a) => ({ metodo: "GET", caminho: `/api/agente/historico${qs({ empresa: uuid(a, "empresa_id"), conta: uuid(a, "conta_id", false), dias: inteiro(a, "dias", false)?.toString() })}` }),
  },
  {
    nome: "ver_seguidores",
    descricao: "Seguidores do Instagram: total, ganho em 7/15/30/60/90 dias (da empresa e de cada unidade) e a evolução diária do total. Quando completo = false, o ganho cobre só desde a data em 'desde'. Unidades que dividem o mesmo Instagram aparecem uma vez só.",
    somenteLeitura: true,
    entrada: obj(EMPRESA, ["empresa_id"]),
    montar: (a) => ({ metodo: "GET", caminho: `/api/agente/seguidores${qs({ empresa: uuid(a, "empresa_id") })}` }),
  },
  {
    nome: "ver_rotinas",
    descricao: "Última execução de cada rotina automática do app (atualização de campanhas, boost, financeiro, relatórios) e se deu certo.",
    somenteLeitura: true,
    entrada: obj({}),
    montar: () => ({ metodo: "GET", caminho: "/api/agente/rotinas" }),
  },
  {
    nome: "listar_notas_campanha",
    descricao: "Notas anotadas numa campanha (histórico de decisões).",
    somenteLeitura: true,
    entrada: obj({ ...EMPRESA, campaign_id: { type: "string" } }, ["empresa_id", "campaign_id"]),
    montar: (a) => ({ metodo: "GET", caminho: `/api/anotacoes${qs({ campaignId: idMeta(a, "campaign_id") })}`, empresaId: uuid(a, "empresa_id") }),
  },
  {
    nome: "listar_eventos_unidade",
    descricao: "Eventos e datas especiais registrados numa unidade.",
    somenteLeitura: true,
    entrada: obj({ ...EMPRESA, ...CONTA }, ["empresa_id", "conta_id"]),
    montar: (a) => ({ metodo: "GET", caminho: `/api/unidade-eventos${qs({ contaId: uuid(a, "conta_id") })}`, empresaId: uuid(a, "empresa_id") }),
  },
  // ------------------------------------------------------------------ escrita
  {
    nome: "configurar_boost",
    descricao: "Liga/desliga e configura o boost automático de uma conta. O que não for informado fica como está (para só ligar ou desligar, mande só 'ativo'). Para ligar é preciso ter público salvo e valor por dia, no pedido ou já gravados. Há teto de gasto para agentes.",
    somenteLeitura: false,
    entrada: obj(
      {
        ...EMPRESA,
        ...CONTA,
        ativo: { type: "boolean" },
        publico_id: { type: "string", description: "Id de um público salvo (listar_publicos)." },
        orcamento_centavos: { type: "integer", description: "Valor por dia, em centavos (R$ 15 = 1500)." },
        duracao_dias: { type: "integer", enum: [3, 5, 7] },
        tipo_entrega: { type: "string", enum: ["engajamento", "alcance", "ambos"] },
        posts_por_dia: { type: "integer", minimum: 1, maximum: 10 },
        so_feed: { type: "boolean" },
        todos_os_posts: { type: "boolean" },
      },
      ["empresa_id", "conta_id", "ativo"]
    ),
    montar: (a) => ({
      metodo: "PATCH",
      caminho: `/api/contas-meta/${uuid(a, "conta_id")}/boost-automatico`,
      empresaId: uuid(a, "empresa_id"),
      corpo: {
        ativo: a.ativo, // sem converter: um "true" em texto é recusado pela rota, e não vira desligado
        publicoId: uuid(a, "publico_id", false),
        orcamentoCentavos: inteiro(a, "orcamento_centavos", false),
        duracaoDias: inteiro(a, "duracao_dias", false),
        tipoEntrega: texto(a, "tipo_entrega", false),
        postsPorDia: inteiro(a, "posts_por_dia", false),
        ...(typeof a.so_feed === "boolean" ? { soFeed: a.so_feed } : {}),
        ...(typeof a.todos_os_posts === "boolean" ? { todosOsPosts: a.todos_os_posts } : {}),
      },
    }),
  },
  {
    nome: "pausar_campanha",
    descricao: "Pausa uma campanha na Meta.",
    somenteLeitura: false,
    entrada: obj({ ...EMPRESA, ...CONTA, campaign_id: { type: "string" } }, ["empresa_id", "conta_id", "campaign_id"]),
    montar: (a) => ({ metodo: "POST", caminho: "/api/campanhas/acao", empresaId: uuid(a, "empresa_id"), corpo: { acao: "pausar", contaId: uuid(a, "conta_id"), campaignId: idMeta(a, "campaign_id") } }),
  },
  {
    nome: "ativar_campanha",
    descricao: "Reativa uma campanha pausada. Volta a gastar orçamento.",
    somenteLeitura: false,
    entrada: obj({ ...EMPRESA, ...CONTA, campaign_id: { type: "string" } }, ["empresa_id", "conta_id", "campaign_id"]),
    montar: (a) => ({ metodo: "POST", caminho: "/api/campanhas/acao", empresaId: uuid(a, "empresa_id"), corpo: { acao: "ativar", contaId: uuid(a, "conta_id"), campaignId: idMeta(a, "campaign_id") } }),
  },
  {
    nome: "alterar_orcamento_campanha",
    descricao: "Muda o orçamento de uma campanha (do conjunto de anúncios). Há teto de gasto para agentes.",
    somenteLeitura: false,
    entrada: obj(
      { ...EMPRESA, ...CONTA, adset_id: { type: "string", description: "conjuntoId da campanha (listar_campanhas)." }, tipo: { type: "string", enum: ["diario", "vitalicio"] }, valor_centavos: { type: "integer" } },
      ["empresa_id", "conta_id", "adset_id", "tipo", "valor_centavos"]
    ),
    montar: (a) => {
      const tipo = texto(a, "tipo");
      if (tipo !== "diario" && tipo !== "vitalicio") throw new ErroArgumento('"tipo" deve ser diario ou vitalicio.');
      return { metodo: "POST", caminho: "/api/campanhas/acao", empresaId: uuid(a, "empresa_id"), corpo: { acao: "orcamento", contaId: uuid(a, "conta_id"), adsetId: idMeta(a, "adset_id"), tipo, valorCentavos: inteiro(a, "valor_centavos") } };
    },
  },
  {
    nome: "criar_campanha",
    descricao:
      "Cria e PUBLICA uma campanha (entra ativa e gasta de verdade). 'campanha' é o mesmo corpo que o app envia: contaId, tipoModelo (alcance, engajamento, cliques_link, mensagens_whatsapp, ...), nomeCampanha, publicoId (um público salvo da mesma unidade, de listar_publicos) ou publico, orcamento {tipo, valorCentavos, dataFim}, criativo {usarPostExistente, postSelecionadoId, ...}. Há teto de gasto para agentes. Para mensagens_whatsapp a unidade precisa ter WhatsApp cadastrado (salvar_links_delivery).",
    somenteLeitura: false,
    entrada: obj({ ...EMPRESA, campanha: { type: "object", description: "Corpo da criação de campanha (veja docs/API-AGENTES.md)." } }, ["empresa_id", "campanha"]),
    montar: (a) => {
      if (!a.campanha || typeof a.campanha !== "object") throw new ErroArgumento('Falta o objeto "campanha".');
      return { metodo: "POST", caminho: "/api/campanhas", empresaId: uuid(a, "empresa_id"), corpo: a.campanha };
    },
  },
  {
    nome: "salvar_links_delivery",
    descricao: "Cadastra o WhatsApp (número com DDD ou link wa.me) e/ou o link do iFood de uma unidade. Necessário para campanhas de Mensagens no WhatsApp.",
    somenteLeitura: false,
    entrada: obj({ ...EMPRESA, ...CONTA, link_whatsapp: { type: "string" }, link_ifood: { type: "string" } }, ["empresa_id", "conta_id"]),
    montar: (a) => ({
      metodo: "POST",
      caminho: "/api/delivery",
      empresaId: uuid(a, "empresa_id"),
      corpo: { contaId: uuid(a, "conta_id"), linkWhatsapp: texto(a, "link_whatsapp", false), linkIfood: texto(a, "link_ifood", false) },
    }),
  },
  {
    nome: "definir_orcamento_mensal",
    descricao: "Define o quanto a unidade combinou investir no mês, em centavos.",
    somenteLeitura: false,
    entrada: obj({ ...EMPRESA, ...CONTA, orcamento_centavos: { type: "integer" } }, ["empresa_id", "conta_id", "orcamento_centavos"]),
    montar: (a) => ({ metodo: "PATCH", caminho: `/api/contas-meta/${uuid(a, "conta_id")}/orcamento-mensal`, empresaId: uuid(a, "empresa_id"), corpo: { orcamentoCentavos: inteiro(a, "orcamento_centavos") } }),
  },
  {
    nome: "marcar_administrada",
    descricao: "Marca ou desmarca uma unidade de franquia como administrada pelo Victor, dono do app. A marca separa as unidades dele das outras no filtro das telas, no Raio-X, nos dados gerais e na comparação. Não mexe no boost. Conta única não tem essa marca.",
    somenteLeitura: false,
    entrada: obj({ ...EMPRESA, ...CONTA, administrada: { type: "boolean" } }, ["empresa_id", "conta_id", "administrada"]),
    // sem converter: um "true" em texto é recusado pela rota
    montar: (a) => ({ metodo: "PATCH", caminho: `/api/contas-meta/${uuid(a, "conta_id")}/administrada`, empresaId: uuid(a, "empresa_id"), corpo: { administrada: a.administrada } }),
  },
  {
    nome: "definir_ciclo_recarga",
    descricao: "Define o ritmo de recarga do saldo da conta (semanal, quinzenal, mensal ou null para remover).",
    somenteLeitura: false,
    entrada: obj({ ...EMPRESA, ...CONTA, ciclo: { type: ["string", "null"], enum: ["semanal", "quinzenal", "mensal", null] } }, ["empresa_id", "conta_id", "ciclo"]),
    montar: (a) => ({ metodo: "PATCH", caminho: "/api/ciclo-recarga", empresaId: uuid(a, "empresa_id"), corpo: { contaId: uuid(a, "conta_id"), ciclo: a.ciclo ?? null } }),
  },
  {
    nome: "atualizar_financeiro",
    descricao: "Relê saldo e gasto na Meta e atualiza o financeiro (uma conta ou todas).",
    somenteLeitura: false,
    entrada: obj({ ...EMPRESA, conta_id: { type: "string", description: "Opcional: só esta conta." } }, ["empresa_id"]),
    montar: (a) => ({ metodo: "POST", caminho: "/api/financeiro/atualizar", empresaId: uuid(a, "empresa_id"), corpo: { contaId: uuid(a, "conta_id", false) } }),
  },
  {
    nome: "atualizar_analise_trafego",
    descricao: "Recalcula a análise de tráfego de uma empresa na Meta (demora).",
    somenteLeitura: false,
    entrada: obj({ ...EMPRESA, dias: { type: "integer", enum: [7, 15, 30, 60, 90] } }, ["empresa_id"]),
    montar: (a) => ({ metodo: "POST", caminho: "/api/analise-trafego", empresaId: uuid(a, "empresa_id"), corpo: { dias: inteiro(a, "dias", false) ?? 30 } }),
  },
  {
    nome: "adicionar_nota_campanha",
    descricao: "Anota algo numa campanha (histórico de decisões).",
    somenteLeitura: false,
    entrada: obj({ ...EMPRESA, campaign_id: { type: "string" }, texto: { type: "string" } }, ["empresa_id", "campaign_id", "texto"]),
    montar: (a) => ({ metodo: "POST", caminho: "/api/anotacoes", empresaId: uuid(a, "empresa_id"), corpo: { campaignId: idMeta(a, "campaign_id"), texto: texto(a, "texto") } }),
  },
  {
    nome: "adicionar_evento_unidade",
    descricao: "Cadastra uma data especial da unidade (YYYY-MM-DD) com um texto.",
    somenteLeitura: false,
    entrada: obj({ ...EMPRESA, ...CONTA, data: { type: "string", description: "YYYY-MM-DD" }, texto: { type: "string" } }, ["empresa_id", "conta_id", "data", "texto"]),
    montar: (a) => ({ metodo: "POST", caminho: "/api/unidade-eventos", empresaId: uuid(a, "empresa_id"), corpo: { contaId: uuid(a, "conta_id"), data: texto(a, "data"), texto: texto(a, "texto") } }),
  },
];

export { ErroArgumento };
