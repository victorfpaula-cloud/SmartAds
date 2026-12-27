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

## Freios de gasto para agentes (valem mesmo com chave total)

O dono é quem controla o agente, então os freios são folgados e servem para evitar erro, não para
impedir o uso (ver `src/lib/agente/limite.ts`):

- **Teto por campanha/boost:** R$ 200 por dia (mude com `AGENTE_ORCAMENTO_DIARIO_MAX_CENTAVOS`). Vitalício:
  o valor por dia (valor / dias) respeita o mesmo teto (ex.: R$ 500 em 5 dias = R$ 100 por dia, passa).
  No boost o teto conta o gasto real (duas campanhas em "ambos" x posts por dia x duração).
- **Até 20 campanhas criadas por dia, por chave.** Toda campanha de agente precisa de data de fim (até 90 dias).
- Valor ausente, inválido ou de tipo desconhecido é **recusado** (falha fechada).
- Agente **não ignora o teto mensal** da unidade na criação e **não altera o teto mensal**.
- Toda alteração só segue se o registro foi gravado (sem log, 503). Tentativas negadas também ficam no log.
- Lote do MCP: no máximo 10 chamadas.
- **Não existe teto somado** (várias campanhas, contas ou chaves): o risco total é o número de campanhas
  que o agente criar x o teto de cada uma. Revogue a chave se algo parecer errado.
O app no navegador não é afetado.

## Rotas de consulta (`GET /api/agente/...`)

`empresas`, `unidades?empresa=`, `alertas?empresa=`, `financeiro?empresa=`, `radar?empresa=`,
`analise?empresa=&dias=`, `historico?empresa=&dias=&conta=`, `seguidores?empresa=`, `rotinas`. Nunca devolvem tokens ou segredos (colunas escolhidas uma a uma). O OpenAPI
(`/api/agente/openapi.json`) não exige chave.

- `unidades`: `boost.noAr` é quantos boosts estão no ar e `boost.porDiaCentavos` quanto eles gastam por
  dia, somados (`boost.orcamentoCentavos` é o valor de cada um). Com `semSaldo` nada roda, mesmo ativo.
- `unidades`: `administrada` diz se o Victor administra a unidade (`null` em conta única). É a chave "Administrada
  por Victor" do app, e `marcar_administrada` liga e desliga.
- `analise`: em franquia, `comparacao` traz as administradas (`meus`) contra as outras (`outros`), no boost e em
  todo o tráfego: média por unidade e custo de cada resultado, como na tela Análise. `semLeitura` são as unidades
  que a Meta não deixou ler: contam em `unidades`, mas ficam fora das médias.
- Mensagens e cliques: `conversas` é quantas pessoas começaram uma conversa pelo anúncio (WhatsApp, Direct ou
  Messenger; a Meta não informa cada mensagem trocada) e `cliques`, quantos cliques no link. Vêm por campanha em
  `listar_campanhas` (desde o começo dela; `null` = a Meta não respondeu agora) e em `ver_resultado_24h`, por
  unidade em `ver_analise` e por dia em `historico`.
- `ver_resultado_24h`: em cada campanha no ar, `desdeInicio` conta desde que ela entrou no ar. Com `soUltimosDias`
  preenchido (campanha mais antiga que isso), conta só esses últimos dias; `null` = a Meta não respondeu agora.
- `financeiro`: `saldoLidoEm` é a hora em que o saldo foi lido na Meta (é conferido de novo quando alguém
  abre o app); `noCartao` = a conta é cobrada depois e não tem saldo que acaba.
- `alertas`: um por unidade; `assunto` diz o tipo (`sem_saldo`, `saldo_baixo`, `sem_investir`...) e serve
  para juntar o mesmo assunto de várias unidades, como as telas fazem.

## Servidor MCP (`POST /api/mcp`)

MCP via HTTP sem estado, JSON-RPC: `initialize`, `ping`, `tools/list`, `tools/call`, `notifications/*`
(202) e lote. Chave de leitura vê só as ferramentas de consulta (`readOnlyHint`); a total vê também as
de escrita. Cada ferramenta de escrita chama a rota real do app por fetch interno, repassando a chave
(o middleware revalida e registra). Erros voltam como `isError`.

Consulta: `listar_empresas`, `listar_unidades`, `ver_alertas`, `ver_financeiro`, `ver_radar_posts`,
`ver_analise`, `listar_campanhas`, `ver_resultado_24h`, `ver_boost`, `listar_publicos`,
`listar_posts_instagram`, `ver_posts_em_campanha`, `ver_historico`, `ver_seguidores`, `ver_rotinas`, `listar_notas_campanha`,
`listar_eventos_unidade`.

Escrita: `configurar_boost`, `pausar_campanha`, `ativar_campanha`, `alterar_orcamento_campanha`,
`criar_campanha`, `salvar_links_delivery`, `definir_orcamento_mensal`, `marcar_administrada`,
`definir_ciclo_recarga`, `atualizar_financeiro`, `atualizar_analise_trafego`, `adicionar_nota_campanha`,
`adicionar_evento_unidade`.

Em `configurar_boost`, o que não for informado fica como está gravado: para só ligar ou desligar, mande só
`ativo`. `ver_boost` mostra o que está gravado (ligado ou não, público, valor por dia, duração e o resto).

Em `criar_campanha`, basta o `publicoId` de um público salvo da mesma unidade (`listar_publicos`). O de outra
unidade é recusado.

Antes de `criar_campanha` com um post, `ver_posts_em_campanha` diz se ele já está anunciado: é o mesmo aviso
que o app mostra.

## Lista de permissões (allowlist)

A chave total **só alcança as rotas listadas em `PERMITIDAS_TOTAL`** (`src/lib/agente/politica.ts`): o
que não está na lista é fechado, inclusive rotas novas do app. Ficam de fora: gerenciar chaves e
usuários, login e conexão com a Meta, cadastro de contas, empresas e clientes, teto mensal, aportes e
metas (`/api/investimentos`), envio de e-mails e relatórios em lote, regras da rede, sugestões.

## Ainda não existe

- Envio de mídia por link (`enviar_midia_por_url`): as campanhas por agente usam publicações que já
  existem no Instagram (`usarPostExistente`). Arte nova exige o envio de imagem, que ainda é só pelo app.

## Cuidados

Nunca cole a chave em chats. A chave total pode publicar: revogue se houver suspeita de vazamento. A
lista de bloqueios e o teto de gasto valem mesmo para a chave total.
