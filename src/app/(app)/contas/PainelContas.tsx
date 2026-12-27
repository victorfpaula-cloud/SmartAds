"use client";

import EmailRelatorioMensal from "./EmailRelatorioMensal";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkle, Buildings, Storefront, Lightning } from "@phosphor-icons/react";
import ModalBoostAutomatico from "@/components/ModalBoostAutomatico";
import { useConfirmar } from "@/components/useConfirmar";
import { pedir } from "@/lib/pedir";
import Ficha from "@/components/Ficha";
import EscolherAdministradas from "@/components/EscolherAdministradas";
import LinhaAdministrada from "@/components/LinhaAdministrada";
import { marcadasDaUnidade, QUEM_ADMINISTRA } from "@/lib/quemAdministra";

interface ContaMeta {
  id: string;
  meta_ad_account_id: string;
  meta_ad_account_nome: string | null;
  page_nome: string | null;
  instagram_username: string | null;
  instagram_business_id: string | null;
  nome_exibicao: string | null;
  sigla_campanha: string | null;
  ativo?: boolean;
  administrada?: boolean;
  /** null = usa a conexão principal; preenchido = login próprio (conta individual). */
  conexao_id?: string | null;
  boost_automatico_ativo: boolean;
  boost_automatico_publico_id: string | null;
  boost_automatico_orcamento_centavos: number | null;
  boost_automatico_duracao_dias: number;
}

interface Empresa {
  id: string;
  nome: string;
  tipo: "individual" | "franquia";
}

interface Cliente {
  id: string;
  nome: string;
  ativo: boolean;
  empresa_id: string;
  email_relatorio?: string | null;
  smartads_empresas: Empresa | null;
  smartads_contas_meta: ContaMeta[];
}

interface StatusMeta {
  conectado: boolean;
  meta_user_nome?: string | null;
  token_expira_em?: string | null;
  ultimo_erro?: string | null;
}

interface ContaDisponivel {
  id: string;
  name: string;
}

interface PaginaDisponivel {
  id: string;
  name: string;
  instagram_business_account?: { id: string; username?: string };
}

const NOVA_EMPRESA = "__nova__";
const CAMPO =
  "h-11 w-full rounded-lg border border-white/14 bg-ink-850 px-3 text-base text-neutral-100 outline-none focus:border-accent focus:ring-[3px] focus:ring-accent/20 sm:h-10 sm:w-auto sm:text-sm";
const BOTAO =
  "flex min-h-[44px] items-center gap-1.5 rounded-lg border border-white/14 px-3 text-sm font-medium text-neutral-300 hover:bg-white/[0.04] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-[36px] sm:text-[13px]";

/** O que a linha do cliente mostra sem abrir: o que falta nele ou, se está tudo certo, o perfil e o boost. */
function SituacaoDoCliente({ contas }: { contas: ContaMeta[] }) {
  if (contas.length === 0) return <span className="text-warn">Sem conta de anúncio</span>;
  if (contas.some((c) => !c.instagram_username)) return <span className="text-warn">Sem Instagram vinculado</span>;
  const perfis = [...new Set(contas.map((c) => `@${c.instagram_username}`))].join(", ");
  return (
    <>
      {perfis}
      {contas.length > 1 && ` · ${contas.length} contas`}
      {contas.some((c) => c.boost_automatico_ativo) && <span className="text-ok"> · boost ligado</span>}
      {contas.some((c) => c.administrada) && <span className="text-accent-strong"> · {QUEM_ADMINISTRA}</span>}
    </>
  );
}

/** Na franquia: quantas unidades estão marcadas como administradas, e a lista para escolher. */
function Administradas({ clientes, onEscolher }: { clientes: Cliente[]; onEscolher: () => void }) {
  const unidades = clientes.flatMap(marcadasDaUnidade);
  if (unidades.length === 0) return null;
  return (
    <button
      type="button"
      onClick={onEscolher}
      className="flex min-h-[52px] w-full items-center justify-between gap-3 border-b border-white/[0.07] px-4 text-left hover:bg-white/[0.04] sm:px-5"
    >
      <span className="text-sm text-neutral-300">
        Administradas por {QUEM_ADMINISTRA}: <span className="font-semibold text-neutral-100">{unidades.filter((u) => u.administrada).length} de {unidades.length}</span>
      </span>
      <span className="shrink-0 text-sm font-semibold text-accent-strong">Escolher</span>
    </button>
  );
}

export default function PainelContas({
  clientesIniciais,
  empresasIniciais,
  statusMetaInicial,
  avisoConexao,
  mensagemErro,
  novaConexao,
  contaReconectadaId,
}: {
  clientesIniciais: Cliente[];
  empresasIniciais: Empresa[];
  statusMetaInicial: StatusMeta;
  avisoConexao: "conectado" | "erro" | null;
  mensagemErro?: string;
  /** Volta do login da Meta feito a partir de "Adicionar conta": conexão nova + cliente que a pediu. */
  novaConexao?: { conexaoId: string; clienteId: string } | null;
  /** Volta do "Reconectar" de uma conta já cadastrada: qual conta trocou de login. */
  contaReconectadaId?: string | null;
}) {
  const [clientes, setClientes] = useState(clientesIniciais);
  const [empresas, setEmpresas] = useState(empresasIniciais);
  const [statusMeta] = useState(statusMetaInicial);
  const [nomeNovoCliente, setNomeNovoCliente] = useState("");
  const [empresaSelecionada, setEmpresaSelecionada] = useState(empresasIniciais[0]?.id ?? NOVA_EMPRESA);
  const [nomeNovaEmpresa, setNomeNovaEmpresa] = useState("");
  const [tipoNovaEmpresa, setTipoNovaEmpresa] = useState<"individual" | "franquia">("individual");
  const [criandoCliente, setCriandoCliente] = useState(false);
  const [formularioAberto, setFormularioAberto] = useState(clientesIniciais.length === 0);
  const [recemCriado, setRecemCriado] = useState<string | null>(null);
  const [erroCliente, setErroCliente] = useState<string | null>(null);
  const router = useRouter();
  const [franquiaEscolhendo, setFranquiaEscolhendo] = useState<string | null>(null);
  const { confirmar, janelaDeConfirmar } = useConfirmar();
  const [clienteExpandidoId, setClienteExpandidoId] = useState<string | null>(novaConexao?.clienteId ?? null);
  const [boostContaSelecionada, setBoostContaSelecionada] = useState<{ clienteId: string; conta: ContaMeta } | null>(
    null
  );

  function atualizarContaLocal(clienteId: string, contaId: string, alteracoes: Partial<ContaMeta>) {
    setClientes((atual) =>
      atual.map((c) =>
        c.id !== clienteId
          ? c
          : {
              ...c,
              smartads_contas_meta: c.smartads_contas_meta.map((conta) =>
                conta.id === contaId ? { ...conta, ...alteracoes } : conta
              ),
            }
      )
    );
  }

  async function criarCliente(evento: React.FormEvent) {
    evento.preventDefault();
    if (!nomeNovoCliente.trim()) return;
    const criandoEmpresaNova = empresaSelecionada === NOVA_EMPRESA;
    setErroCliente(null);
    if (criandoEmpresaNova && !nomeNovaEmpresa.trim()) return setErroCliente("Informe o nome da empresa.");
    setCriandoCliente(true);

    let empresa: Empresa | null = null;
    if (criandoEmpresaNova) {
      const criada = await pedir<{ empresa: Empresa }>("/api/empresas", "POST", { nome: nomeNovaEmpresa.trim(), tipo: tipoNovaEmpresa });
      if (criada.erro !== null) {
        setCriandoCliente(false);
        return setErroCliente(criada.erro);
      }
      empresa = criada.dados.empresa;
    } else {
      empresa = empresas.find((e) => e.id === empresaSelecionada) ?? null;
    }
    if (!empresa) {
      setCriandoCliente(false);
      return setErroCliente("Selecione ou cadastre uma empresa.");
    }
    // A empresa nova já existe daqui em diante: se o cliente falhar, tentar de novo não cria outra igual.
    if (criandoEmpresaNova) {
      setEmpresas((atual) => [...atual, empresa!]);
      setEmpresaSelecionada(empresa.id);
      setNomeNovaEmpresa("");
    }

    const { dados, erro } = await pedir<{ cliente: Cliente }>("/api/clientes", "POST", { nome: nomeNovoCliente.trim(), empresaId: empresa.id });
    setCriandoCliente(false);
    if (erro !== null) return setErroCliente(erro);
    setClientes((atual) => [...atual, { ...dados.cliente, smartads_empresas: empresa, smartads_contas_meta: [] }]);
    setNomeNovoCliente("");
    // O cliente novo já aparece aberto: o passo seguinte é ligar a conta de anúncio dele.
    setRecemCriado(dados.cliente.id);
    setFormularioAberto(false);
  }

  async function reconectar(contaId: string) {
    const sim = await confirmar({
      titulo: "Reconectar o login da Meta?",
      texto: "Você passa pela tela de login da Meta de novo. A conta, o boost automático e o histórico continuam os mesmos: só o acesso é renovado.",
      botao: "Reconectar",
    });
    if (sim) window.location.href = `/api/auth/meta/login?conta=${encodeURIComponent(contaId)}`;
  }

  function adicionarContaAoCliente(clienteId: string, conta: ContaMeta) {
    setClientes((atual) =>
      atual.map((c) =>
        c.id === clienteId ? { ...c, smartads_contas_meta: [...c.smartads_contas_meta, conta] } : c
      )
    );
    setClienteExpandidoId(null);
  }

  // Cada franquia com as unidades dela; as empresas individuais (uma unidade só) ficam juntas no fim.
  const gruposEmpresa = useMemo(() => {
    const grupos = new Map<string, { id: string; nome: string; franquia: boolean; clientes: Cliente[] }>();
    for (const cliente of clientes) {
      const empresa = cliente.smartads_empresas;
      const franquia = empresa?.tipo === "franquia";
      const id = franquia ? empresa!.id : "individuais";
      if (!grupos.has(id)) grupos.set(id, { id, nome: franquia ? empresa!.nome : "Empresas individuais", franquia, clientes: [] });
      grupos.get(id)!.clientes.push(cliente);
    }
    return [...grupos.values()].sort((a, b) => Number(b.franquia) - Number(a.franquia) || a.nome.localeCompare(b.nome));
  }, [clientes]);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-2xl font-bold">Contas</h1>
        <p className="mt-1 text-sm text-neutral-400">
          Cadastro de clientes e conexão com a Meta. Toque num cliente para ver a conta de anúncio, o boost e o e-mail
          dos relatórios.
        </p>
      </div>

      {avisoConexao === "conectado" && (
        <div className="rounded-xl border border-ok/30 bg-ok/10 px-4 py-2.5 text-sm text-ok">
          Conexão com a Meta feita com sucesso.
        </div>
      )}
      {contaReconectadaId && (
        <div className="rounded-xl border border-ok/30 bg-ok/10 px-4 py-2.5 text-sm text-ok">
          Login da conta renovado. Ela já usa a conexão nova — o boost automático e o histórico continuam
          os mesmos.
        </div>
      )}
      {avisoConexao === "erro" && (
        <div className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-2.5 text-sm text-danger">
          {mensagemErro || "Falha ao conectar com a Meta."}
        </div>
      )}

      <BannerConexaoMeta status={statusMeta} />

      <AvisoCAPI />

      <section className="cartao-vidro overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-2.5 sm:px-5">
          <h2 className="text-sm font-semibold text-neutral-200">Clientes ({clientes.length})</h2>
          <button
            type="button"
            aria-expanded={formularioAberto}
            onClick={() => setFormularioAberto(!formularioAberto)}
            className="-mr-2 flex min-h-[44px] items-center px-2 text-sm font-semibold text-accent-strong"
          >
            {formularioAberto ? "Fechar" : "Novo cliente"}
          </button>
        </div>

        {formularioAberto && (
          <form onSubmit={criarCliente} className="flex flex-col gap-2.5 border-b border-white/10 px-4 py-4 sm:px-5">
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                value={nomeNovoCliente}
                onChange={(e) => setNomeNovoCliente(e.target.value)}
                aria-label="Nome do novo cliente"
                placeholder="Nome (ex: Dona Baunilha - Expansão)"
                className={`${CAMPO} sm:flex-1`}
              />
              <select
                value={empresaSelecionada}
                onChange={(e) => setEmpresaSelecionada(e.target.value)}
                aria-label="Empresa do novo cliente"
                className={CAMPO}
              >
                {empresas.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nome} ({e.tipo === "franquia" ? "franquia" : "individual"})
                  </option>
                ))}
                <option value={NOVA_EMPRESA}>+ Nova empresa…</option>
              </select>
              <button
                type="submit"
                disabled={criandoCliente}
                className="h-11 shrink-0 rounded-lg bg-accent px-4 text-sm font-semibold text-on-accent transition active:scale-[0.98] hover:bg-accent-strong disabled:opacity-60 sm:h-10"
              >
                {criandoCliente ? "Criando…" : "Adicionar cliente"}
              </button>
            </div>

            {empresaSelecionada === NOVA_EMPRESA && (
              <div className="flex flex-col gap-2 rounded-lg border border-white/10 bg-white/[0.02] p-3 sm:flex-row">
                <input
                  value={nomeNovaEmpresa}
                  onChange={(e) => setNomeNovaEmpresa(e.target.value)}
                  aria-label="Nome da empresa"
                  placeholder="Nome da empresa (ex: Dona Baunilha)"
                  className={`${CAMPO} sm:flex-1`}
                />
                <select
                  value={tipoNovaEmpresa}
                  onChange={(e) => setTipoNovaEmpresa(e.target.value as "individual" | "franquia")}
                  aria-label="Tipo da empresa"
                  className={CAMPO}
                >
                  <option value="individual">Empresa individual (unidade única)</option>
                  <option value="franquia">Franquia (várias unidades)</option>
                </select>
              </div>
            )}
            {erroCliente && (
              <p role="alert" className="text-sm text-danger">
                {erroCliente}
              </p>
            )}
            <p className="text-xs leading-relaxed text-neutral-500">
              Franquia compara as unidades entre si. Empresa individual fica com o essencial: campanhas e boost.
            </p>
          </form>
        )}

        {clientes.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-neutral-500">
            Nenhum cliente cadastrado ainda. Adicione o primeiro acima.
          </p>
        ) : (
          <div className="flex flex-col">
            {gruposEmpresa.map((grupo) => {
              const IconeEmpresa = grupo.franquia ? Buildings : Storefront;
              return (
                <div key={grupo.id} className="border-b border-white/10 last:border-b-0">
                  <div className="flex items-center gap-2.5 bg-white/[0.04] px-4 py-2.5 sm:px-5">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-neutral-300">
                      <IconeEmpresa size={14} weight="fill" />
                    </div>
                    <span className="text-sm font-semibold text-neutral-100">{grupo.nome}</span>
                    <span className="ml-auto text-xs text-neutral-500">
                      {grupo.clientes.length} {grupo.franquia ? "unidade" : "empresa"}{grupo.clientes.length !== 1 ? "s" : ""}
                    </span>
                  </div>
                  {grupo.franquia && <Administradas clientes={grupo.clientes} onEscolher={() => setFranquiaEscolhendo(grupo.id)} />}

                  {grupo.clientes.map((cliente) => {
                    const ativas = cliente.smartads_contas_meta.filter((c) => c.ativo !== false);
                    return (
                      <Ficha
                        key={cliente.id}
                        titulo={cliente.nome}
                        detalhe={
                          <>
                            {!grupo.franquia && cliente.smartads_empresas && cliente.smartads_empresas.nome !== cliente.nome && `${cliente.smartads_empresas.nome} · `}
                            <SituacaoDoCliente contas={ativas} />
                          </>
                        }
                        aberta={cliente.id === recemCriado || cliente.id === novaConexao?.clienteId}
                      >
                        {ativas.map((conta) => (
                          <div key={conta.id} className="mb-3 border-b border-white/[0.07] pb-3 sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-4">
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-neutral-200">
                                {conta.nome_exibicao || conta.meta_ad_account_nome || conta.meta_ad_account_id}
                              </p>
                              <p className="text-[13px] text-neutral-500">
                                {[conta.page_nome, conta.instagram_username && `@${conta.instagram_username}`, conta.sigla_campanha && `sigla ${conta.sigla_campanha}`]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                              {!conta.instagram_username && (
                                <p className="mt-1 text-[13px] text-warn">
                                  Esta Página não tem Instagram vinculado: o Radar de posts, o boost e o relatório orgânico
                                  não funcionam aqui.
                                </p>
                              )}
                            </div>
                            <div className="mt-2 flex shrink-0 flex-wrap gap-2 sm:mt-0">
                              {conta.instagram_business_id && (
                                <button
                                  type="button"
                                  onClick={() => setBoostContaSelecionada({ clienteId: cliente.id, conta })}
                                  className={`${BOTAO} ${conta.boost_automatico_ativo ? "text-ok" : ""}`}
                                >
                                  <Lightning size={14} weight={conta.boost_automatico_ativo ? "fill" : "regular"} />
                                  Boost {conta.boost_automatico_ativo ? "ligado" : "desligado"}
                                </button>
                              )}
                              {conta.conexao_id && (
                                <button type="button" onClick={() => reconectar(conta.id)} className={BOTAO}>
                                  Reconectar o login
                                </button>
                              )}
                            </div>
                            {grupo.franquia && (
                              <div className="mt-2 sm:mt-0 sm:basis-full">
                                <LinhaAdministrada
                                  contaId={conta.id}
                                  unidade={cliente.nome}
                                  titulo={`Administrada por ${QUEM_ADMINISTRA}`}
                                  administrada={Boolean(conta.administrada)}
                                  onMudou={(administrada) => {
                                    atualizarContaLocal(cliente.id, conta.id, { administrada });
                                    router.refresh(); // as outras telas também usam a chave
                                  }}
                                />
                              </div>
                            )}
                          </div>
                        ))}

                        <EmailRelatorioMensal clienteId={cliente.id} inicial={cliente.email_relatorio ?? null} />

                        <button
                          type="button"
                          onClick={() => setClienteExpandidoId(clienteExpandidoId === cliente.id ? null : cliente.id)}
                          disabled={!statusMeta.conectado}
                          className={`${BOTAO} mt-3`}
                        >
                          {statusMeta.conectado ? "Adicionar conta de anúncio" : "Conecte a Meta para adicionar uma conta"}
                        </button>
                        {clienteExpandidoId === cliente.id && (
                          <AdicionarConta
                            clienteId={cliente.id}
                            franquia={cliente.smartads_empresas?.tipo === "franquia"}
                            conexaoId={novaConexao?.clienteId === cliente.id ? novaConexao.conexaoId : null}
                            onAssociada={(conta) => adicionarContaAoCliente(cliente.id, conta)}
                          />
                        )}
                      </Ficha>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {franquiaEscolhendo && (
        <EscolherAdministradas
          unidades={(gruposEmpresa.find((g) => g.id === franquiaEscolhendo)?.clientes ?? []).flatMap(marcadasDaUnidade)}
          onMudou={(contaId, administrada) => {
            const dono = clientes.find((c) => c.smartads_contas_meta.some((conta) => conta.id === contaId));
            if (dono) atualizarContaLocal(dono.id, contaId, { administrada });
          }}
          onFechar={() => setFranquiaEscolhendo(null)}
        />
      )}
      {boostContaSelecionada && (
        <ModalBoostAutomatico
          clienteId={boostContaSelecionada.clienteId}
          conta={boostContaSelecionada.conta}
          onFechar={() => setBoostContaSelecionada(null)}
          onSalvo={(alteracoes) => {
            atualizarContaLocal(boostContaSelecionada.clienteId, boostContaSelecionada.conta.id, alteracoes);
            setBoostContaSelecionada(null);
          }}
        />
      )}
      {janelaDeConfirmar}
    </div>
  );
}

function BannerConexaoMeta({ status }: { status: StatusMeta }) {
  if (status.conectado) {
    return (
      <div className="cartao-vidro flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <span className="text-sm text-neutral-300">
          Meta conectada{status.meta_user_nome ? ` como ${status.meta_user_nome}` : ""}.
        </span>
        <a
          href="/api/auth/meta/login"
          className="text-xs font-medium text-accent-strong hover:underline"
        >
          Reconectar
        </a>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-warn/30 bg-warn/10 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <span className="text-sm text-neutral-200">
        {status.ultimo_erro || "A Meta ainda não foi conectada. Conecte pra adicionar contas de anúncio."}
      </span>
      <a
        href="/api/auth/meta/login"
        className="shrink-0 rounded-lg bg-accent px-3 py-1.5 text-center text-xs font-semibold text-on-accent hover:bg-accent-strong"
      >
        Conectar Meta
      </a>
    </div>
  );
}

const CHAVE_CAPI_DISPENSADO = "smartads_aviso_capi_dispensado";

/** Aviso estático (sem IA, sem chamada nenhuma) sobre o Conversions API (CAPI) da Meta — achado
 * de maior impacto da pesquisa de mercado que fizemos: contas com CAPI configurado têm 17,8% de
 * custo por resultado menor (dado da própria Meta, abril de 2026), e desde 2026 a configuração é
 * um clique só no Gerenciador de Eventos, sem precisar de desenvolvedor. O SmartAds não consegue
 * configurar isso por API (é do lado da conta do cliente na Meta) — só orienta e linka direto.
 * Dispensável (guarda em localStorage) porque é educativo, não um alerta de algo errado agora. */
function AvisoCAPI() {
  const [dispensado, setDispensado] = useState(true); // true até confirmar no localStorage, evita "pulo" na tela

  useEffect(() => {
    try {
      setDispensado(localStorage.getItem(CHAVE_CAPI_DISPENSADO) === "1");
    } catch {
      setDispensado(false);
    }
  }, []);

  function dispensar() {
    setDispensado(true);
    try {
      localStorage.setItem(CHAVE_CAPI_DISPENSADO, "1");
    } catch {
      // localStorage bloqueado (aba anônima etc.) — sem problema, só reaparece na próxima visita
    }
  }

  if (dispensado) return null;

  return (
    <div className="cartao-vidro flex flex-col gap-2.5 p-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex items-start gap-2.5">
        <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-indigo-500/30 to-indigo-500/5 text-accent-strong">
          <Sparkle size={13} weight="fill" />
        </div>
        <p className="text-xs leading-relaxed text-neutral-300">
          <strong className="text-neutral-100">Confira o Conversions API (CAPI) de cada cliente.</strong>{" "}
          Contas com CAPI configurado têm em média 17,8% menos custo por resultado (dado da própria
          Meta). Desde 2026 a configuração é um clique só, direto no Gerenciador de Eventos — sem
          precisar de desenvolvedor.{" "}
          <a
            href="https://www.facebook.com/events_manager2"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-accent-strong hover:underline"
          >
            Abrir Gerenciador de Eventos
          </a>
        </p>
      </div>
      <button
        onClick={dispensar}
        className="botao-icone-vidro h-7 w-7 shrink-0 self-end rounded-lg text-neutral-400 sm:self-start"
        aria-label="Dispensar aviso"
      >
        ×
      </button>
    </div>
  );
}

function AdicionarConta({
  clienteId,
  franquia,
  conexaoId,
  onAssociada,
}: {
  clienteId: string;
  /** Unidade de franquia: já está no mesmo portfólio da conexão principal, então o padrão é usar ela. */
  franquia: boolean;
  /** Conexão da Meta recém-criada pelo login desta conta (null = ainda não escolheu como conectar). */
  conexaoId: string | null;
  onAssociada: (conta: ContaMeta) => void;
}) {
  // O login da Meta ("Facebook para Empresas") só deixa escolher UM portfólio por vez — então cada
  // conta nova conecta pelo seu próprio login, e o seletor abaixo lista só o que aquele login
  // enxerga. "Usar a conexão principal" é o atalho pras unidades do mesmo portfólio já conectado.
  const [usandoPrincipal, setUsandoPrincipal] = useState(false);
  const etapaFormulario = !!conexaoId || usandoPrincipal;
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [contas, setContas] = useState<ContaDisponivel[]>([]);
  const [paginas, setPaginas] = useState<PaginaDisponivel[]>([]);
  const [contaSelecionada, setContaSelecionada] = useState("");
  const [paginaSelecionada, setPaginaSelecionada] = useState("");
  const [nomeExibicao, setNomeExibicao] = useState("");
  const [siglaCampanha, setSiglaCampanha] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erroAoSalvar, setErroAoSalvar] = useState<string | null>(null);

  useEffect(() => {
    if (!etapaFormulario) return;
    setCarregando(true);
    fetch(`/api/meta/contas-disponiveis${conexaoId ? `?conexaoId=${encodeURIComponent(conexaoId)}` : ""}`)
      .then(async (r) => {
        const corpo = await r.json();
        if (!r.ok) throw new Error(corpo.erro || "Falha ao buscar contas.");
        setContas(corpo.contas);
        setPaginas(corpo.paginas);
      })
      .catch((e) => setErro(e.message))
      .finally(() => setCarregando(false));
  }, [etapaFormulario, conexaoId]);

  async function associar(evento: React.FormEvent) {
    evento.preventDefault();
    if (!contaSelecionada || !paginaSelecionada) return;
    setSalvando(true);
    setErroAoSalvar(null);

    const conta = contas.find((c) => c.id === contaSelecionada);
    const pagina = paginas.find((p) => p.id === paginaSelecionada);

    const { dados, erro: falha } = await pedir<{ conta: ContaMeta }>("/api/contas-meta", "POST", {
      clienteId,
      metaAdAccountId: contaSelecionada,
      metaAdAccountNome: conta?.name,
      pageId: paginaSelecionada,
      pageNome: pagina?.name,
      instagramBusinessId: pagina?.instagram_business_account?.id,
      instagramUsername: pagina?.instagram_business_account?.username,
      nomeExibicao: nomeExibicao.trim() || undefined,
      siglaCampanha: siglaCampanha.trim() || undefined,
      conexaoId: conexaoId || undefined,
    });
    setSalvando(false);
    if (falha !== null) return setErroAoSalvar(falha);
    onAssociada(dados.conta);
  }

  if (!etapaFormulario) {
    return (
      <div className="cartao-vidro-interno mt-3 flex flex-col gap-2.5 p-4">
        <p className="text-xs leading-relaxed text-neutral-400">
          Conecte pela Meta e escolha o portfólio, a conta de anúncio, a Página e o Instagram
          <strong className="text-neutral-200"> dessa conta</strong>. Cada conta usa o seu próprio login — as que já
          estão conectadas continuam funcionando.
        </p>
        {franquia ? (
          <>
            <button
              type="button"
              onClick={() => setUsandoPrincipal(true)}
              className="h-9 rounded-lg bg-accent text-sm font-semibold text-on-accent hover:bg-accent-strong"
            >
              Usar a conexão principal
            </button>
            <a
              href={`/api/auth/meta/login?cliente=${encodeURIComponent(clienteId)}`}
              className="text-center text-[11px] text-neutral-500 hover:text-neutral-300"
            >
              Essa unidade é de outro portfólio? Conectar pela Meta
            </a>
          </>
        ) : (
          <>
            <a
              href={`/api/auth/meta/login?cliente=${encodeURIComponent(clienteId)}`}
              className="flex h-9 items-center justify-center rounded-lg bg-accent text-sm font-semibold text-on-accent hover:bg-accent-strong"
            >
              Conectar pela Meta
            </a>
            <button
              type="button"
              onClick={() => setUsandoPrincipal(true)}
              className="text-[11px] text-neutral-500 hover:text-neutral-300"
            >
              Usar a conexão principal (mesmo portfólio já conectado)
            </button>
          </>
        )}
      </div>
    );
  }
  if (carregando) {
    return <p className="mt-3 text-xs text-neutral-500">Carregando contas da Meta…</p>;
  }
  if (erro) {
    return <p className="mt-3 text-xs text-danger">{erro}</p>;
  }

  return (
    <form
      onSubmit={associar}
      className="cartao-vidro-interno mt-3 flex flex-col gap-2.5 p-4"
    >
      <div>
        <label className="text-xs font-semibold text-neutral-400">Conta de anúncio</label>
        <select
          value={contaSelecionada}
          onChange={(e) => setContaSelecionada(e.target.value)}
          required
          className="mt-1 h-9 w-full rounded-lg border border-white/14 bg-ink-850 px-2.5 text-sm text-neutral-100"
        >
          <option value="">Selecione…</option>
          {contas.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.id})
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="text-xs font-semibold text-neutral-400">Página / Instagram</label>
        <select
          value={paginaSelecionada}
          onChange={(e) => setPaginaSelecionada(e.target.value)}
          required
          className="mt-1 h-9 w-full rounded-lg border border-white/14 bg-ink-850 px-2.5 text-sm text-neutral-100"
        >
          <option value="">Selecione…</option>
          {paginas.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.instagram_business_account?.username ? ` (@${p.instagram_business_account.username})` : ""}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="text-xs font-semibold text-neutral-400">Nome de exibição (opcional)</label>
        <input
          value={nomeExibicao}
          onChange={(e) => setNomeExibicao(e.target.value)}
          className="mt-1 h-9 w-full rounded-lg border border-white/14 bg-ink-850 px-2.5 text-sm text-neutral-100"
        />
      </div>

      <div>
        <label className="text-xs font-semibold text-neutral-400">Sigla nas campanhas (opcional)</label>
        <input
          value={siglaCampanha}
          onChange={(e) => setSiglaCampanha(e.target.value.toUpperCase())}
          placeholder="Ex: EXP"
          maxLength={10}
          className="mt-1 h-9 w-full rounded-lg border border-white/14 bg-ink-850 px-2.5 text-sm text-neutral-100"
        />
        <p className="mt-1 text-[11px] leading-relaxed text-neutral-500">
          Toda campanha criada pelo SmartAds pra esse cliente nasce com essa sigla entre
          parênteses no nome — útil quando a mesma conta de anúncio é usada em mais de um cliente
          aqui (ex: "Expansão" e "Principal" da mesma loja), pra identificar de onde veio direto no
          Gerenciador de Anúncios.
        </p>
      </div>

      {erroAoSalvar && (
        <p role="alert" className="text-sm text-danger">
          {erroAoSalvar}
        </p>
      )}
      <button
        type="submit"
        disabled={salvando}
        className="mt-1 h-9 rounded-lg bg-accent text-sm font-semibold text-on-accent hover:bg-accent-strong disabled:opacity-60"
      >
        {salvando ? "Associando…" : "Associar conta"}
      </button>
    </form>
  );
}
