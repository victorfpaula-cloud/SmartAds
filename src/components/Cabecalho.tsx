import Link from "next/link";
import { SignOut, ArrowLeft, Buildings, Storefront } from "@phosphor-icons/react/dist/ssr";
import { lerAmbiente, type Ambiente } from "@/lib/ambiente";
import { lerAcesso } from "@/lib/acesso";
import MenuNavegacao, { type ItemMenu } from "@/components/MenuNavegacao";
import NavegacaoMovel, { BotaoMenuMovel, type GrupoMenu, type ItemBarra, type ItemLista } from "@/components/NavegacaoMovel";

// Páginas da visão geral (fora de qualquer ambiente): o menu é só o de gerenciar as contas.
const PAGINAS_GERAIS = ["/", "/contas", "/login", "/admin/usuarios"];

const limpar = (destino: string) => `/api/ambiente?limpar=1&ir=${encodeURIComponent(destino)}`;

// Visão geral: o que serve pra gerenciar TODAS as contas de uma vez. Entrar numa franquia ou numa
// conta única (card do Início) abre o menu daquele ambiente.
const MENU_GERAL: ItemMenu[] = [
  { href: "/", label: "Início", icone: "inicio" },
  { href: limpar("/boost"), label: "Boost", icone: "boost", tambem: ["/boost"] },
  { href: limpar("/financeiro"), label: "Financeiro", icone: "financeiro", tambem: ["/financeiro"] },
  { href: limpar("/relatorios"), label: "Relatórios", icone: "relatorios", tambem: ["/relatorios", "/relatorio-ads"] },
  { href: "/contas", label: "Contas e conexões", icone: "contas" },
  { href: "/admin/usuarios", label: "Acessos", icone: "contas" },
];

function menuDoAmbiente(a: Ambiente): ItemMenu[] {
  if (a.tipo === "franquia") {
    return [
      { href: "/estrategias", label: "Resumo", icone: "inicio" },
      {
        href: "/campanhas",
        label: "Campanhas",
        icone: "campanhas",
        tambem: ["/campanhas/conta", "/campanhas/nova"],
      },
      { href: "/estrategias/alertas", label: "Alertas", icone: "alertas" },
      { href: "/analise", label: "Análise", icone: "saude", tambem: ["/estrategias/saude-rede", "/estrategias/analise-trafego", "/estrategias/ranking"] },
      { href: "/estrategias/postagens", label: "Radar de posts", icone: "radar" },
      { href: "/boost", label: "Unidades", icone: "unidades", tambem: ["/delivery", "/publicos", "/estrategias/semaforo", "/unidade"] },
      { href: "/financeiro", label: "Financeiro", icone: "financeiro", tambem: ["/financeiro/investimentos"] },
      { href: "/relatorios", label: "Relatórios", icone: "relatorios", tambem: ["/relatorio-ads"] },
    ];
  }
  return [
    { href: `/central/${a.id}`, label: "Resumo", icone: "inicio" },
    { href: "/campanhas", label: "Campanhas", icone: "campanhas", tambem: ["/campanhas/conta", "/campanhas/nova"] },
    { href: "/delivery", label: "Delivery", icone: "delivery" },
    { href: "/boost", label: "Boost", icone: "boost", tambem: ["/unidade"] },
    { href: "/financeiro", label: "Financeiro", icone: "financeiro", tambem: ["/financeiro/investimentos"] },
    { href: "/relatorios", label: "Relatórios", icone: "relatorios", tambem: ["/relatorio-ads"] },
    { href: "/publicos", label: "Públicos", icone: "publicos" },
  ];
}

/** Navegação do celular: 4 destinos na barra de baixo, o "+" de criar e a lista completa do botão Menu. */
function navegacaoMovel(a: Ambiente | null, restrito: boolean, podeVoltar: boolean): { barra: ItemBarra[]; grupos: GrupoMenu[]; acoes: ItemLista[] } {
  const ajustes: ItemLista[] = [
    ...(a && podeVoltar ? [{ href: limpar("/"), label: "Trocar de conta", descricao: "Voltar ao Início" }] : []),
    ...(!restrito ? [{ href: "/contas", label: "Contas e conexões", descricao: "Meta, Instagram e páginas" }, { href: "/admin/usuarios", label: "Acessos", descricao: "Quem pode entrar" }] : []),
  ];
  const ajustesGrupo: GrupoMenu[] = ajustes.length ? [{ titulo: "Ajustes", itens: ajustes }] : [];

  if (!a) {
    return {
      barra: [
        { href: "/", label: "Início", icone: "inicio" },
        { href: limpar("/boost"), label: "Boost", icone: "boost", tambem: ["/boost"] },
        { href: limpar("/financeiro"), label: "Financeiro", icone: "financeiro", tambem: ["/financeiro"] },
        { href: limpar("/relatorios"), label: "Relatórios", icone: "analise", tambem: ["/relatorios", "/relatorio-ads"] },
      ],
      grupos: [
        { titulo: "Todo dia", itens: [{ href: "/", label: "Início", descricao: "Suas contas e o que precisa de você" }, { href: limpar("/boost"), label: "Boost", descricao: "Liga, desliga e ajusta", tambem: ["/boost"] }] },
        { titulo: "Dinheiro e relatórios", itens: [{ href: limpar("/financeiro"), label: "Financeiro", tambem: ["/financeiro"] }, { href: limpar("/relatorios"), label: "Relatórios", tambem: ["/relatorios", "/relatorio-ads"] }] },
        ...ajustesGrupo,
      ],
      // A campanha nasce dentro de uma franquia ou conta única: na visão geral o caminho é escolher a conta.
      acoes: [{ href: "/", label: "Escolher uma conta", descricao: "Entre numa franquia ou conta única para criar a campanha" }, { href: limpar("/boost"), label: "Boost", descricao: "Ajustar o boost das contas" }],
    };
  }
  if (a.tipo === "franquia") {
    return {
      barra: [
        { href: "/estrategias", label: "Resumo", icone: "inicio" },
        { href: "/estrategias/postagens", label: "Radar", icone: "radar" },
        { href: "/boost", label: "Boost", icone: "boost", tambem: ["/unidade"] },
        { href: "/analise", label: "Análise", icone: "analise", tambem: ["/estrategias/saude-rede", "/estrategias/analise-trafego", "/estrategias/ranking"] },
      ],
      grupos: [
        { titulo: "Todo dia", itens: [{ href: "/estrategias", label: "Resumo", descricao: "O que precisa de você" }, { href: "/estrategias/postagens", label: "Radar de posts", descricao: "Todas as unidades de uma vez" }, { href: "/boost", label: "Boost", descricao: "Liga, desliga e ajusta", tambem: ["/unidade"] }] },
        { titulo: "Campanhas", itens: [{ href: "/campanhas", label: "Campanhas", descricao: "No ar e últimas 24h", tambem: ["/campanhas/conta", "/campanhas/nova", "/campanhas/24h"] }, { href: "/delivery", label: "Delivery", descricao: "Links do iFood e WhatsApp" }, { href: "/publicos", label: "Públicos", descricao: "Localização e interesse" }] },
        { titulo: "Acompanhar", itens: [{ href: "/analise", label: "Análise", descricao: "Rede, unidades e campanhas com um filtro só", tambem: ["/estrategias/saude-rede", "/estrategias/analise-trafego", "/estrategias/ranking"] }, { href: "/estrategias/alertas", label: "Alertas", descricao: "Saldo, conta, boost e posts" }, { href: "/estrategias/semaforo", label: "Semáforo", descricao: "Visão rápida de cada unidade" }] },
        { titulo: "Dinheiro e relatórios", itens: [{ href: "/financeiro", label: "Financeiro", tambem: ["/financeiro/investimentos"] }, { href: "/relatorios", label: "Relatórios", tambem: ["/relatorio-ads"] }] },
        ...ajustesGrupo,
      ],
      acoes: [
        { href: "/campanhas/nova", label: "Nova campanha", descricao: "Escolha a unidade e o objetivo" },
        { href: "/campanhas/nova-rede", label: "A mesma campanha em várias unidades", descricao: "Cria de uma vez em todas as que você escolher" },
        { href: "/delivery", label: "Delivery", descricao: "iFood e WhatsApp" },
        { href: "/boost", label: "Boost", descricao: "Ajustar o boost das unidades" },
      ],
    };
  }
  return {
    barra: [
      { href: `/central/${a.id}`, label: "Resumo", icone: "inicio" },
      { href: "/campanhas", label: "Campanhas", icone: "campanhas", tambem: ["/campanhas/conta", "/campanhas/nova"] },
      { href: "/boost", label: "Boost", icone: "boost", tambem: ["/unidade"] },
      { href: "/financeiro", label: "Financeiro", icone: "financeiro", tambem: ["/financeiro/investimentos"] },
    ],
    grupos: [
      { titulo: "Todo dia", itens: [{ href: `/central/${a.id}`, label: "Resumo", descricao: "O que precisa de você" }, { href: "/campanhas", label: "Campanhas", descricao: "O que está no ar", tambem: ["/campanhas/conta", "/campanhas/nova"] }, { href: "/boost", label: "Boost", descricao: "Liga, desliga e ajusta", tambem: ["/unidade"] }] },
      { titulo: "Campanhas", itens: [{ href: "/delivery", label: "Delivery", descricao: "Links do iFood e WhatsApp" }, { href: "/publicos", label: "Públicos", descricao: "Localização e interesse" }] },
      { titulo: "Dinheiro e relatórios", itens: [{ href: "/financeiro", label: "Financeiro", tambem: ["/financeiro/investimentos"] }, { href: "/relatorios", label: "Relatórios", tambem: ["/relatorio-ads"] }] },
      ...ajustesGrupo,
    ],
    acoes: [
      { href: "/campanhas/nova", label: "Nova campanha", descricao: "Escolha o objetivo" },
      { href: "/delivery", label: "Delivery", descricao: "iFood e WhatsApp" },
      { href: "/boost", label: "Boost", descricao: "Ajustar o boost da conta" },
    ],
  };
}

/** Menu do topo. Dois modos, sem misturar: a visão geral (gerenciar as contas) e o ambiente de uma
 * franquia ou de uma conta única, com só os botões que fazem sentido pra ela. Os parâmetros
 * `ativo`, `rede`, `geralHref` e `empresa` ficam só por compatibilidade com as telas antigas — quem
 * decide o modo agora é o ambiente aberto (cookie) e a página em que a pessoa está. */
export default async function Cabecalho({
  ativo,
}: {
  ativo: string;
  rede?: boolean;
  geralHref?: string;
  empresa?: { id: string; nome: string };
}) {
  const [acesso, ambienteLido] = await Promise.all([lerAcesso(), PAGINAS_GERAIS.includes(ativo) ? Promise.resolve(null) : lerAmbiente()]);
  const ambiente = ambienteLido;
  // Usuário restrito nunca vê o menu geral (contas, acessos) e só volta ao Início se tiver mais de uma empresa.
  const itens = ambiente ? menuDoAmbiente(ambiente) : acesso.restrito ? [MENU_GERAL[0]] : MENU_GERAL;
  const podeVoltar = !acesso.restrito || acesso.empresas.length > 1;
  const Icone = ambiente?.tipo === "franquia" ? Buildings : Storefront;
  const movel = navegacaoMovel(ambiente, acesso.restrito, podeVoltar);

  return (
    <>
    <header
      className="barra-vidro sticky top-0 z-20 border-b"
      // O iPad/iPhone em tela cheia tem uma barra de status em cima: o respiro extra evita o menu
      // ficar colado nela.
      style={{ paddingTop: "calc(env(safe-area-inset-top) + 14px)" }}
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 pb-3.5 sm:px-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="font-display text-[15px] font-bold tracking-tight">SmartAds</span>
            {ambiente && (
              <>
                {podeVoltar && (
                  <Link
                    prefetch={false}
                    href={limpar("/")}
                    aria-label="Voltar ao Início"
                    className="flex shrink-0 items-center gap-1 text-xs font-medium text-neutral-400 hover:text-neutral-200"
                  >
                    <ArrowLeft size={13} /> <span className="hidden sm:inline">Início</span>
                  </Link>
                )}
                <span className="flex min-w-0 items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-3 py-1 text-xs font-semibold text-accent-strong">
                  <Icone size={13} weight="fill" className="shrink-0" />
                  <span className="truncate">{ambiente.nome}</span>
                  <span className="hidden font-normal text-neutral-400 sm:inline">
                    · {ambiente.tipo === "franquia" ? "Franquia" : "Conta única"}
                  </span>
                </span>
              </>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
          <BotaoMenuMovel />
          <form action="/api/auth/logout" method="POST">
            <button
              type="submit"
              aria-label="Sair"
              className="botao-icone-vidro h-10 shrink-0 gap-1.5 rounded-lg px-3 text-xs font-medium text-neutral-400 sm:h-9"
            >
              <SignOut size={16} />
              <span className="hidden sm:inline">Sair</span>
            </button>
          </form>
          </div>
        </div>
        <div className="hidden sm:block">
          <MenuNavegacao itens={itens} />
        </div>
      </div>
    </header>
    <NavegacaoMovel barra={movel.barra} grupos={movel.grupos} acoes={movel.acoes} />
    </>
  );
}
