# SmartAds para agentes de IA (API + MCP)

Um agente usa o app sem abrir o navegador: consulta os dados e, com controle total, faz o que o
usuário faz pela interface. Mesmo esquema do Social Base, adaptado ao SmartAds.

## Chaves

- Criadas em **Ajustes (⋯) → Acesso para agentes** (`/agentes`), só pelo administrador logado.
- Formato `sa_` + 48 caracteres hex. No banco fica só o hash SHA-256 (`smartads_agent_keys`); a chave
  inteira aparece uma única vez, ao criar. RLS ligado, sem policies (só o servidor acessa).
- Tipos: **leitura** (só consulta) e **total** (também escreve).
- Enviar em `Authorization: Bearer <chave>` ou `x-api-key`.
- No máximo 10 chaves ativas. Revogar vale na hora. `ultimo_uso` é atualizado no máximo 1x por minuto.
- Gerenciar chaves (`/api/admin/agentes`) **não aceita chave de agente**.

## Como funciona

1. O `src/middleware.ts` vê `Bearer sa_...` em `/api/*`, confere o hash no banco e aplica o escopo e a
   lista de bloqueios (`src/lib/agente/politica.ts`, com testes).
2. Passa adiante com os cabeçalhos `x-agente-*` (só o middleware os define; os que vierem de fora são
   recusados) e sem sessão de usuário.
3. Cada chamada que altera algo (não GET) é gravada em `smartads_agent_log`.
4. A empresa em que a rota roda vem do cookie `smartads_ambiente` (o MCP o monta a partir do argumento
   `empresa_id`).

## Teto de gasto para agentes

Um agente com chave total pode publicar campanhas; por isso o servidor limita o orçamento que ele
cria ou altera: **R$ 50 por dia** (vitalício: R$ 50 x 30) por campanha/boost. Mude com a variável
`AGENTE_ORCAMENTO_DIARIO_MAX_CENTAVOS`. O app no navegador não é afetado. Ver `src/lib/agente/limite.ts`.

## Rotas de consulta (`GET /api/agente/...`)

`empresas`, `unidades?empresa=`, `alertas?empresa=`, `financeiro?empresa=`, `radar?empresa=`,
`analise?empresa=&dias=`. Nunca devolvem tokens ou segredos (colunas escolhidas uma a uma). O OpenAPI
(`/api/agente/openapi.json`) não exige chave.

## Servidor MCP (`POST /api/mcp`)

MCP via HTTP sem estado, JSON-RPC: `initialize`, `ping`, `tools/list`, `tools/call`, `notifications/*`
(202) e lote. Chave de leitura vê só as ferramentas de consulta (`readOnlyHint`); a total vê também as
de escrita. Cada ferramenta de escrita chama a rota real do app por fetch interno, repassando a chave
(o middleware revalida e registra). Erros voltam como `isError`.

Consulta: `listar_empresas`, `listar_unidades`, `ver_alertas`, `ver_financeiro`, `ver_radar_posts`,
`ver_analise`, `listar_campanhas`, `ver_resultado_24h`, `ver_boost`, `listar_publicos`,
`listar_posts_instagram`.

Escrita: `configurar_boost`, `pausar_campanha`, `ativar_campanha`, `alterar_orcamento_campanha`,
`criar_campanha`, `salvar_links_delivery`, `definir_teto_mensal`, `definir_orcamento_mensal`,
`definir_ciclo_recarga`, `atualizar_financeiro`, `atualizar_analise_trafego`, `adicionar_nota_campanha`,
`adicionar_evento_unidade`.

## O que NÃO é liberado para agentes (nem com chave total)

- Gerenciar chaves e usuários (`/api/admin/*`).
- Login e conexão com a Meta (`/api/auth/*`) e cadastro de contas de anúncio (`/api/contas-meta`).
- Apagar ou alterar empresas e clientes (só consulta em `/api/empresas` e `/api/clientes`).
- Aprovação de sugestões (`/api/sugestoes/*`).

## Ainda não existe

- Envio de mídia por link (`enviar_midia_por_url`): as campanhas por agente usam publicações que já
  existem no Instagram (`usarPostExistente`). Arte nova exige o envio de imagem, que ainda é só pelo app.

## Cuidados

Nunca cole a chave em chats. A chave total pode publicar: revogue se houver suspeita de vazamento. A
lista de bloqueios e o teto de gasto valem mesmo para a chave total.
