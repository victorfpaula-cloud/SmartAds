import Link from "next/link";
import { Buildings, Storefront } from "@phosphor-icons/react/dist/ssr";
import { lerAmbiente, type Ambiente } from "@/lib/ambiente";
import { lerAcesso } from "@/lib/acesso";
import MenuNavegacao, { type ItemMenu } from "@/components/MenuNavegacao";
import NavegacaoMovel, {
  BotaoCriarTopo,
  BotaoMenuMovel,
  type GrupoMenu,
  type ItemBarra,
  type ItemLista,
} from "@/components/NavegacaoMovel";

// Páginas da visão geral (fora de qualquer ambiente): o menu é só o de gerenciar as contas.
const PAGINAS_GERAIS = ["/", "/contas", "/login", "/admin/usuarios", "/agentes"];

const limpar = (destino: string) => `/api/ambiente?limpar=1&ir=${encodeURIComponent(destino)}`;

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
      { href: limpar("/boost"), label: "Boost", icone: "boost", tambem: ["/boost"] },
      { href: limpar("/financeiro"), label: "Resultados", icone: "resultados", tambem: DENTRO_DE_RESULTADOS_CONTA },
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

/** O que o botão "+" oferece. */
function acoesDeCriar(a: Ambiente | null): ItemLista[] {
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

const CLASSE_CHIP = "flex min-w-0 items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-3 py-1.5 text-xs font-semibold text-accent-strong";

/** A etiqueta da conta aberta: toque para trocar de conta (quando a pessoa pode). */
function ChipConta({ podeVoltar, children }: { podeVoltar: boolean; children: React.ReactNode }) {
  return podeVoltar ? (
    <Link prefetch={false} href={limpar("/")} title="Trocar de conta" className={CLASSE_CHIP}>
      {children}
    </Link>
  ) : (
    <span className={CLASSE_CHIP}>{children}</span>
  );
}

/** Menu do topo. Dois modos, sem misturar: a visão geral (gerenciar as contas) e o ambiente de uma
 * franquia ou de uma conta única. Os parâmetros `rede`, `geralHref` e `empresa` ficam só por
 * compatibilidade com as telas antigas — quem decide o modo é o ambiente aberto (cookie) e a
 * página em que a pessoa está. */
export default async function Cabecalho({
  ativo,
  unidade,
}: {
  ativo: string;
  /** Dentro da página de uma unidade a barra vira a dela (Resumo, Boost, Campanhas, Posts,
   * Financeiro), como se fosse uma conta única. */
  unidade?: { id: string; nome: string };
  rede?: boolean;
  geralHref?: string;
  empresa?: { id: string; nome: string };
}) {
  const [acesso, ambiente] = await Promise.all([lerAcesso(), PAGINAS_GERAIS.includes(ativo) ? Promise.resolve(null) : lerAmbiente()]);
  // Usuário restrito só volta ao Início se tiver mais de uma empresa.
  const podeVoltar = !acesso.restrito || acesso.empresas.length > 1;
  const aba = (a: string) => `/unidade/${unidade?.id}?aba=${a}`;
  const itens: ItemMenu[] =
    unidade && ambiente
      ? [
          { href: aba("resumo"), label: "Resumo", icone: "inicio" },
          { href: aba("boost"), label: "Boost", icone: "boost" },
          { href: aba("campanhas"), label: "Campanhas", icone: "campanhas" },
          { href: aba("posts"), label: "Posts", icone: "radar" },
          { href: aba("financeiro"), label: "Financeiro", icone: "resultados" },
        ]
      : abasDoModo(ambiente, acesso.restrito);
  const voltarUnidade = ambiente?.tipo === "franquia" ? "/estrategias" : `/central/${ambiente?.id}`;
  const Icone = ambiente?.tipo === "franquia" ? Buildings : Storefront;

  const barra: ItemBarra[] = itens.map((i) => ({ href: i.href, label: i.label, icone: i.icone as ItemBarra["icone"], tambem: i.tambem }));
  const ajustes: ItemLista[] = [
    // Atalho direto para o Financeiro (saldos, ritmo e adicionar saldo), de qualquer tela.
    { href: ambiente ? "/financeiro" : limpar("/financeiro"), label: "Financeiro", descricao: "Saldos, ritmo e adicionar saldo" },
    ...(unidade ? [{ href: `/unidade/${unidade.id}?aba=ajustes`, label: "Configurações da unidade", descricao: "Delivery, e-mail do relatório, públicos e PDF" }] : []),
    ...(ambiente && podeVoltar ? [{ href: limpar("/"), label: "Trocar de conta", descricao: "Voltar ao Início" }] : []),
    ...(!acesso.restrito
      ? [
          { href: "/contas", label: "Contas e conexões", descricao: "Meta, Instagram e páginas" },
          { href: "/admin/usuarios", label: "Acessos", descricao: "Quem pode entrar" },
          { href: "/agentes", label: "Acesso para agentes", descricao: "Chaves de API e MCP para agentes de IA" },
        ]
      : []),
  ];
  const grupos: GrupoMenu[] = ajustes.length ? [{ titulo: "Conta", itens: ajustes }] : [];
  // Em tela de gestão geral (contas, acessos) criar campanha não faz sentido.
  const podeCriar = !!ambiente && (!acesso.restrito || acesso.podeEditar);

  return (
    <>
      <header
        className="barra-vidro sticky top-0 z-20 border-b"
        // O iPad/iPhone em tela cheia tem uma barra de status em cima: o respiro extra evita o menu
        // ficar colado nela.
        style={{ paddingTop: "calc(env(safe-area-inset-top) + 12px)" }}
      >
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 pb-3 sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <Link href="/" prefetch={false} className="font-display text-[17px] font-bold tracking-tight text-neutral-100">
                Smart<span className="text-accent-strong">Ads</span>
              </Link>
              {unidade && ambiente && (
                <Link href={voltarUnidade} prefetch={false} className="flex shrink-0 items-center gap-1 text-xs font-semibold text-neutral-400 hover:text-neutral-200">
                  ← <span className="max-w-[7rem] truncate">{ambiente.nome}</span>
                </Link>
              )}
              {ambiente && !unidade && (
                <ChipConta podeVoltar={podeVoltar}>
                  <Icone size={13} weight="fill" className="shrink-0" />
                  <span className="truncate">{ambiente.nome}</span>
                  <span className="hidden font-normal text-neutral-400 sm:inline">
                    · {ambiente.tipo === "franquia" ? "Franquia" : "Conta única"}
                  </span>
                </ChipConta>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {podeCriar && <BotaoCriarTopo />}
              <BotaoMenuMovel />
            </div>
          </div>
          {itens.length > 1 && (
            <div className="hidden sm:block">
              <MenuNavegacao itens={itens} />
            </div>
          )}
        </div>
      </header>
      <NavegacaoMovel barra={barra} grupos={grupos} acoes={acoesDeCriar(ambiente)} />
    </>
  );
}
