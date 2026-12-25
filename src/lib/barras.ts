import type { Ambiente } from "@/lib/ambiente";
import type { Acesso } from "@/lib/acessoBase";
import type { ItemMenu } from "@/components/MenuNavegacao";
import type { GrupoMenu, ItemLista } from "@/components/NavegacaoMovel";

export interface PermissoesDasBarras {
  restrito: boolean;
  podeEditar: boolean;
  /** Pode trocar de conta: administrador, ou usuário com mais de uma empresa. */
  podeVoltar: boolean;
}

/** O que as barras de cima e de baixo precisam saber. Vem do servidor (ver Cabecalho); daqui pra
 * frente é só montagem, igual na página pronta e na tela de espera. */
export interface DadosDasBarras extends PermissoesDasBarras {
  ambiente: Ambiente | null;
}

export const permissoesDasBarras = (a: Acesso): PermissoesDasBarras => ({
  restrito: a.restrito,
  podeEditar: a.podeEditar,
  podeVoltar: !a.restrito || a.empresas.length > 1,
});

// Páginas da visão geral (fora de qualquer ambiente): o menu é só o de gerenciar as contas.
export const PAGINAS_GERAIS = ["/", "/contas", "/login", "/admin/usuarios", "/agentes"];

export const limparAmbiente = (destino: string) => `/api/ambiente?limpar=1&ir=${encodeURIComponent(destino)}`;

// Rotas que ficam "dentro" de cada aba (para a aba acender nas telas filhas).
const DENTRO_DE_CAMPANHAS = ["/campanhas", "/delivery", "/publicos"];
const DENTRO_DE_RESULTADOS_FRANQUIA = [
  "/analise",
  "/estrategias/saude-rede",
  "/estrategias/analise-trafego",
  "/estrategias/ranking",
  "/financeiro",
  "/relatorios",
  "/relatorio-ads",
];
const DENTRO_DE_RESULTADOS_CONTA = ["/financeiro", "/relatorios", "/relatorio-ads"];

/** As mesmas abas fixas na barra de cima (computador) e na de baixo (celular): poucas, sempre no
 * mesmo lugar. O que é secundário (Delivery, Públicos, Financeiro, Relatórios...) vira aba dentro
 * da seção, não botão no menu. */
function abasDoModo(a: Ambiente | null, restrito: boolean): ItemMenu[] {
  if (!a) {
    // Visão geral. Usuário restrito só tem o Início.
    const inicio: ItemMenu = { href: "/", label: "Início", icone: "inicio" };
    if (restrito) return [inicio];
    return [
      inicio,
      { href: limparAmbiente("/boost"), label: "Boost", icone: "boost", tambem: ["/boost"] },
      { href: limparAmbiente("/financeiro"), label: "Resultados", icone: "resultados", tambem: DENTRO_DE_RESULTADOS_CONTA },
    ];
  }
  if (a.tipo === "franquia") {
    return [
      { href: "/estrategias", label: "Início", icone: "inicio", tambem: ["/estrategias/alertas", "/estrategias/semaforo"] },
      { href: "/estrategias/postagens", label: "Radar", icone: "radar" },
      { href: "/boost", label: "Boost", icone: "boost", tambem: ["/unidade"] },
      { href: "/campanhas", label: "Campanhas", icone: "campanhas", tambem: DENTRO_DE_CAMPANHAS },
      { href: "/analise", label: "Resultados", icone: "resultados", tambem: DENTRO_DE_RESULTADOS_FRANQUIA },
    ];
  }
  return [
    { href: `/central/${a.id}`, label: "Início", icone: "inicio" },
    { href: "/boost", label: "Boost", icone: "boost", tambem: ["/unidade"] },
    { href: "/campanhas", label: "Campanhas", icone: "campanhas", tambem: DENTRO_DE_CAMPANHAS },
    { href: "/financeiro", label: "Resultados", icone: "resultados", tambem: DENTRO_DE_RESULTADOS_CONTA },
  ];
}

/** Dentro da página de uma unidade a barra vira a dela, como se fosse uma conta única. */
function abasDaUnidade(unidadeId: string): ItemMenu[] {
  const aba = (a: string) => `/unidade/${unidadeId}?aba=${a}`;
  return [
    { href: aba("resumo"), label: "Resumo", icone: "inicio" },
    { href: aba("boost"), label: "Boost", icone: "boost" },
    { href: aba("campanhas"), label: "Campanhas", icone: "campanhas" },
    { href: aba("posts"), label: "Posts", icone: "radar" },
    { href: aba("financeiro"), label: "Financeiro", icone: "resultados" },
  ];
}

export function itensDasBarras(dados: DadosDasBarras, unidadeId?: string): ItemMenu[] {
  return unidadeId && dados.ambiente ? abasDaUnidade(unidadeId) : abasDoModo(dados.ambiente, dados.restrito);
}

/** O que o botão "+" oferece. */
export function acoesDeCriar(a: Ambiente | null): ItemLista[] {
  if (!a) {
    // A campanha nasce dentro de uma franquia ou conta única: na visão geral o caminho é escolher a conta.
    return [{ href: "/", label: "Escolher uma conta", descricao: "Entre numa franquia ou conta única para criar a campanha" }];
  }
  if (a.tipo === "franquia") {
    return [
      { href: "/campanhas/nova", label: "Nova campanha", descricao: "Escolha a unidade e o objetivo" },
      { href: "/campanhas/nova-rede", label: "A mesma campanha em várias unidades", descricao: "Cria de uma vez em todas as que você escolher" },
      { href: "/delivery", label: "Delivery", descricao: "Links do iFood e do WhatsApp" },
    ];
  }
  return [
    { href: "/campanhas/nova", label: "Nova campanha", descricao: "Escolha o objetivo" },
    { href: "/delivery", label: "Delivery", descricao: "Links do iFood e do WhatsApp" },
  ];
}

/** O que o botão "⋯" oferece. */
export function ajustesDasBarras({ ambiente, restrito, podeVoltar }: DadosDasBarras, unidadeId?: string): GrupoMenu[] {
  const itens: ItemLista[] = [
    // Atalho direto para o Financeiro (saldos, ritmo e adicionar saldo), de qualquer tela.
    { href: ambiente ? "/financeiro" : limparAmbiente("/financeiro"), label: "Financeiro", descricao: "Saldos, ritmo e adicionar saldo" },
    ...(unidadeId ? [{ href: `/unidade/${unidadeId}?aba=ajustes`, label: "Configurações da unidade", descricao: "Delivery, e-mail do relatório, públicos e PDF" }] : []),
    ...(ambiente && podeVoltar ? [{ href: limparAmbiente("/"), label: "Trocar de conta", descricao: "Voltar ao Início" }] : []),
    ...(!restrito
      ? [
          { href: "/contas", label: "Contas e conexões", descricao: "Meta, Instagram e páginas" },
          { href: "/admin/usuarios", label: "Acessos", descricao: "Quem pode entrar" },
          { href: "/agentes", label: "Acesso para agentes", descricao: "Chaves de API e MCP para agentes de IA" },
        ]
      : []),
  ];
  return itens.length ? [{ titulo: "Conta", itens }] : [];
}

/** Unidade aberta no caminho ("/unidade/<id>"), para a tela de espera montar as abas dela. */
export const unidadeDoCaminho = (caminho: string): string | undefined => /^\/unidade\/([^/?#]+)/.exec(caminho)?.[1];

// ---------------------------------------------------------------------------------------------
// Memória das barras (só no navegador)
// ---------------------------------------------------------------------------------------------
// Enquanto a página nova não chega, a tela de espera desenha as MESMAS barras da última página em vez
// de sumir com elas. Fica só na memória da aba do navegador: nunca é escrita no servidor, porque
// quem chama as funções abaixo é sempre um efeito ou um clique.

const VISAO_GERAL = "geral";
const porConta = new Map<string, DadosDasBarras>();
/** Empresa aberta, VISAO_GERAL (nenhuma) ou null (o app acabou de abrir, ainda não se sabe). */
let contaAberta: string | null = null;

export function lembrarBarras(dados: DadosDasBarras, paginaGeral: boolean) {
  // A visão geral só depende de quem está logado: dá para montar a partir de qualquer página.
  porConta.set(VISAO_GERAL, { ...dados, ambiente: null });
  if (dados.ambiente) porConta.set(dados.ambiente.id, dados);
  if (!paginaGeral) contaAberta = dados.ambiente?.id ?? VISAO_GERAL;
}

/** Contas listadas no Início: guarda as barras de cada uma antes de a pessoa entrar, para a primeira
 * abertura já mostrar o nome e as abas certas. */
export function lembrarContas(contas: Ambiente[], permissoes: PermissoesDasBarras) {
  for (const ambiente of contas) porConta.set(ambiente.id, { ambiente, ...permissoes });
}

/** A pessoa tocou num link que troca de conta (/api/ambiente): a espera mostra as barras da conta certa,
 * nunca as da conta anterior. Devolve true quando ela está SAINDO de outra (de uma conta, ou da visão geral
 * se Boost ou Resultados dela já foram abertos): as telas têm o mesmo endereço em todas, e a guardada na
 * memória do navegador apareceria no lugar da certa. */
export function aoTrocarDeConta(busca: URLSearchParams): boolean {
  const destino = busca.get("limpar") ? VISAO_GERAL : busca.get("empresa");
  if (!destino) return false;
  const saindo = contaAberta !== null && contaAberta !== destino;
  contaAberta = destino;
  return saindo;
}

/** Duas janelas em contas diferentes dividem o mesmo cookie: ao voltar para uma delas, a conta que está na
 * tela volta a ser a aberta. Sem isso o próximo toque abria a conta da outra janela.
 * (Mesmo nome de COOKIE_AMBIENTE, em src/lib/ambiente.ts, que só roda no servidor.) */
export function retomarConta(id: string | null) {
  const aberta = /(?:^|;\s*)smartads_ambiente=([^;]*)/.exec(document.cookie)?.[1] || null;
  if (aberta === id) return;
  document.cookie = `smartads_ambiente=${id ?? ""}; path=/; max-age=${id ? 60 * 60 * 24 * 365 : 0}; samesite=lax`;
}

/** Faz agora, se esta janela está em uso; senão, quando a pessoa voltar para ela (aí a conta desta tela
 * já é a aberta de novo). Para o que termina minutos depois do toque e lê a conta aberta. */
export function quandoEstaJanelaEstiverEmUso(fazer: () => void) {
  if (document.visibilityState === "visible" && document.hasFocus()) return fazer();
  const aoVoltar = () => {
    if (document.visibilityState !== "visible") return;
    window.removeEventListener("focus", aoVoltar);
    document.removeEventListener("visibilitychange", aoVoltar);
    fazer();
  };
  window.addEventListener("focus", aoVoltar);
  document.addEventListener("visibilitychange", aoVoltar);
}

/** Barras a mostrar na espera de `caminho`; null quando ainda não há o que lembrar. */
export function barrasLembradas(caminho: string): DadosDasBarras | null {
  if (PAGINAS_GERAIS.includes(caminho)) return porConta.get(VISAO_GERAL) ?? null;
  return contaAberta ? porConta.get(contaAberta) ?? null : null;
}

/** Entrou outra pessoa (login): nada do que a anterior viu pode aparecer na espera dela. */
export function esquecerBarras() {
  porConta.clear();
  contaAberta = null;
}
