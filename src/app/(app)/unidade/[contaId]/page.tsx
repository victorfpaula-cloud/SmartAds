import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import Cabecalho from "@/components/Cabecalho";
import Esqueleto from "@/components/Esqueleto";
import { exigirAmbiente } from "@/lib/ambiente";
import { lerAcesso } from "@/lib/acesso";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { calcularPrevisaoSaldo } from "@/lib/financeiro/previsaoSaldo";
import EmailRelatorioMensal from "@/app/(app)/contas/EmailRelatorioMensal";
import PlanoTeto from "./PlanoTeto";
import CartaoCiclo from "@/app/(app)/financeiro/ritmo/CartaoCiclo";
import { lerCiclosEmCache } from "@/lib/cicloSaldo";
import MelhoresPosts from "./MelhoresPosts";
import BoostDaUnidade from "./BoostDaUnidade";
import EventosUnidade from "./EventosUnidade";
import GraficoDaEvolucao from "./GraficoDaEvolucao";
import { lerHistoricoDiario } from "@/lib/historicoDiario";
import { CartaoDelivery } from "@/app/(app)/delivery/PainelDelivery";
import SimuladorResultado, { type ItemSimulador } from "./SimuladorResultado";
import { lerAnaliseTrafego, type Metricas } from "@/lib/analiseTrafego";
import { ajustarPorInvestimento, custoPorMil, julgarPorInvestimento, variacao } from "@/lib/analiseResumo";
import { gerarAlertas } from "@/lib/alertas";
import { ehDeDinheiro } from "@/lib/avisos";
import { resumirBoost } from "@/lib/boostResumo";
import type { TipoEntregaBoost } from "@/lib/boostRede";
import { linkAdicionarSaldo, linkPedirRecarga } from "@/lib/pedirRecarga";
import AvisoDeSaldo, { type SaldoDaConta } from "@/components/AvisoDeSaldo";
import FilaDeAlertas from "@/components/FilaDeAlertas";
import SaldoEmDia from "@/components/SaldoEmDia";
import AdministradaDaUnidade from "@/components/AdministradaDaUnidade";
import { QUEM_ADMINISTRA } from "@/lib/quemAdministra";
import { SoComMensagens } from "@/components/campanhas/ChaveDeMensagens";
import ListaDeCampanhas from "@/components/campanhas/ListaDeCampanhas";
import { lerUltimaLista } from "@/lib/listaDeCampanhas";
import { contaSemSaldo, textoDoSaldo } from "@/lib/financeiro/situacaoConta";

export const dynamic = "force-dynamic";

const reais = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const reaisInteiros = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const inteiro = (n: number) => Math.round(n).toLocaleString("pt-BR");

const ABAS = [
  { id: "resumo", rotulo: "Resumo" },
  { id: "boost", rotulo: "Boost" },
  { id: "campanhas", rotulo: "Campanhas" },
  { id: "posts", rotulo: "Posts" },
  { id: "financeiro", rotulo: "Financeiro" },
  { id: "ajustes", rotulo: "Ajustes" },
] as const;
type Aba = (typeof ABAS)[number]["id"];
const PERIODOS = [7, 15, 30] as const;
/** Treze semanas: o gráfico da evolução também agrupa por semana. */
const DIAS_DO_GRAFICO = 91;

type Busca = { aba?: string; dias?: string; cmp?: string };

/** Tudo de UMA unidade, em abas: Resumo (números do período, custo justo, simulador), Boost,
 * Campanhas, Posts, Financeiro (com o botão de adicionar saldo) e Ajustes. Só lê o que o app já
 * guarda; as campanhas, os melhores posts e o plano do teto buscam na Meta depois que a pessoa abre a aba. */
export default async function UnidadePage(
  props: {
    params: Promise<{ contaId: string }>;
    searchParams: Promise<Busca>;
  }
) {
  const searchParams = await props.searchParams;
  const { contaId } = await props.params;
  const aba: Aba = ABAS.some((a) => a.id === searchParams.aba) ? (searchParams.aba as Aba) : "resumo";
  const dias = (PERIODOS as readonly number[]).includes(Number(searchParams.dias)) ? Number(searchParams.dias) : 30;
  const comparar = searchParams.cmp !== "0";
  const db = criarClienteAdmin();
  // Tudo de uma vez: antes cada leitura esperava a anterior.
  const [ambiente, acesso, { data: conta }, { data: fin }, { data: boosts }, ultimaLista, { data: noAr }] = await Promise.all([
    exigirAmbiente(),
    lerAcesso(),
    db
      .from("smartads_contas_meta")
      .select(
        "id, administrada, nome_exibicao, meta_ad_account_nome, meta_ad_account_id, instagram_username, instagram_business_id, teto_mensal_centavos, link_ifood, link_whatsapp, boost_automatico_ativo, boost_automatico_publico_id, boost_automatico_orcamento_centavos, boost_automatico_duracao_dias, boost_tipo_entrega, boost_posts_por_dia, smartads_clientes!inner(id, nome, empresa_id, email_relatorio)"
      )
      .eq("id", contaId)
      .maybeSingle(),
    db
      .from("smartads_financeiro_cache")
      .select("saldo_disponivel_centavos, saldo_calculado_em, media_diaria_centavos, gasto_mes_centavos, gasto_mes_ref, conta_pre_paga, erro")
      .eq("conta_id", contaId)
      .maybeSingle(),
    db
      .from("smartads_boost_automatico_log")
      .select("conta_id, sucesso, erro_mensagem, created_at")
      .eq("conta_id", contaId)
      .order("created_at", { ascending: false })
      .limit(1),
    aba === "campanhas" ? lerUltimaLista(contaId) : null,
    db.from("smartads_campanhas_rede_cache").select("conta_id, nome, orcamento_diario_centavos, fim_em").eq("conta_id", contaId),
  ]);
  const cliente = (Array.isArray(conta?.smartads_clientes) ? conta?.smartads_clientes[0] : conta?.smartads_clientes) as
    | { id: string; nome: string; empresa_id: string | null; email_relatorio: string | null }
    | undefined;
  // Unidade de outra empresa nunca abre dentro deste ambiente.
  if (!conta || !cliente || cliente.empresa_id !== ambiente.id) notFound();

  const mesAtual = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date()).slice(0, 7);
  const saldo = (fin?.saldo_disponivel_centavos as number | null) ?? null;
  const prePaga = (fin?.conta_pre_paga as boolean | null) ?? null;
  const semSaldo = contaSemSaldo(saldo, prePaga);
  const media = (fin?.media_diaria_centavos as number | null) ?? 0;
  const prev = calcularPrevisaoSaldo(saldo, media, new Date(), prePaga);
  const gastoMes = fin?.gasto_mes_ref === mesAtual ? ((fin?.gasto_mes_centavos as number | null) ?? null) : null;
  const boostLigado = Boolean(conta.boost_automatico_ativo);
  const boost = resumirBoost({ contas: [conta], linhas: noAr ?? [], tentativas: boosts ?? [] }).get(contaId)!;
  const erroBoost = boost.falha ? (boost.falha.erroMensagem ?? "erro não informado").slice(0, 200) : null;
  const nomeConta = conta.nome_exibicao || conta.meta_ad_account_nome || conta.meta_ad_account_id;
  const saldoDaConta: SaldoDaConta = {
    contaId,
    adAccountId: conta.meta_ad_account_id as string,
    unidade: cliente.nome,
    lidoEm: (fin?.saldo_calculado_em as string | null) ?? null,
  };
  const boostParado = boostLigado && semSaldo;

  const base = `/unidade/${contaId}`;
  const link = (a: Aba, extra = "") => `${base}?aba=${a}${extra}`;

  return (
    <>
      <Cabecalho ativo="/boost" unidade={{ id: contaId, nome: cliente.nome }} />
      <main className="mx-auto flex max-w-4xl flex-col gap-5 px-4 py-6 pb-24 sm:px-6 sm:py-8 sm:pb-8">
        <div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="font-display text-3xl font-bold text-neutral-100">{cliente.nome}</h1>
            <span
              className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                boostParado || erroBoost ? "bg-danger/15 text-danger" : boostLigado ? "bg-ok/15 text-ok" : "bg-white/10 text-neutral-400"
              }`}
            >
              {boostParado ? "Sem saldo" : erroBoost ? "Boost falhou" : boostLigado ? "Boost ligado" : "Boost desligado"}
            </span>
          </div>
          <p className="mt-1 text-xs text-neutral-500">
            {nomeConta}
            {conta.instagram_username ? ` · @${conta.instagram_username}` : " · sem Instagram vinculado"}
            {ambiente.tipo === "franquia" && !acesso.restrito && conta.administrada && ` · administrada por ${QUEM_ADMINISTRA}`}
          </p>
        </div>

        {aba === "resumo" && (
          <Suspense fallback={<Esqueleto alturas={[44, 200, 160, 96]} telaCheia />}>
            <Resumo
              empresaId={ambiente.id}
              dias={dias}
              comparar={comparar}
              base={base}
              boostLigado={boostLigado}
              erroBoost={erroBoost}
              saldo={saldoDaConta}
            />
          </Suspense>
        )}

        {aba === "boost" && (
          <section className="flex flex-col gap-4">
            {boostParado && (
              <AvisoDeSaldo
                saldo={saldoDaConta}
                titulo={boost.noAr > 0 ? "Sem saldo, boosts parados" : "Sem saldo, boost parado"}
                detalhe="O boost continua ligado e volta a rodar sozinho quando a recarga cair."
              />
            )}
            <BoostDaUnidade
              clienteId={cliente.id}
              clienteNome={cliente.nome}
              conta={{
                id: contaId,
                nome_exibicao: conta.nome_exibicao as string | null,
                meta_ad_account_nome: conta.meta_ad_account_nome as string | null,
                meta_ad_account_id: conta.meta_ad_account_id as string,
                boost_automatico_ativo: boostLigado,
                boost_automatico_publico_id: (conta.boost_automatico_publico_id as string | null) ?? null,
                boost_automatico_orcamento_centavos: (conta.boost_automatico_orcamento_centavos as number | null) ?? null,
                boost_automatico_duracao_dias: (conta.boost_automatico_duracao_dias as number | null) ?? 3,
                boost_tipo_entrega: (conta.boost_tipo_entrega as TipoEntregaBoost | null) ?? "engajamento",
                boost_posts_por_dia: (conta.boost_posts_por_dia as number | null) ?? 1,
              }}
              temInstagram={Boolean(conta.instagram_business_id)}
              resumo={boost}
              semSaldo={semSaldo}
              podeMudar={!acesso.restrito}
            />
            <EventosUnidade contaId={contaId} podeEditar={!acesso.restrito} />
          </section>
        )}

        {aba === "campanhas" && ultimaLista && (
          <section className="flex flex-col gap-4">
            <Link href={`/campanhas/nova/${contaId}`} className="rounded-xl bg-accent px-4 py-3 text-center text-sm font-semibold text-on-accent hover:bg-accent-strong">
              + Nova campanha em {cliente.nome}
            </Link>
            <ListaDeCampanhas key={contaId} contaId={contaId} ultima={ultimaLista} semSaldo={semSaldo ? saldoDaConta : null} />
            <div className="cartao-vidro divide-y divide-white/5 overflow-hidden">
              <Atalho href="/campanhas/24h" titulo="Últimas 24h" detalhe="O que o tráfego pago entregou hoje e ontem" />
              <Atalho href="/delivery" titulo="Delivery" detalhe="Links do iFood e do WhatsApp" />
            </div>
          </section>
        )}

        {aba === "posts" && (
          <section className="flex flex-col gap-4">
            {ambiente.tipo === "franquia" && (
              <Link href={`/estrategias/postagens/${contaId}`} className="cartao-vidro flex items-center justify-between px-5 py-4 text-sm font-semibold text-neutral-100">
                Histórico de posts e stories dos últimos 30 dias
                <span className="text-accent-strong">›</span>
              </Link>
            )}
            {conta.instagram_business_id ? (
              <MelhoresPosts contaId={contaId} instagramBusinessId={conta.instagram_business_id as string} />
            ) : (
              <p className="cartao-vidro px-5 py-6 text-sm text-neutral-400">Esta unidade não tem Instagram vinculado.</p>
            )}
          </section>
        )}

        {aba === "financeiro" && (
          <Suspense fallback={<Esqueleto alturas={[52, 96, 96, 160]} telaCheia />}>
            <Financeiro
              saldo={saldoDaConta}
              textoSaldo={textoDoSaldo(saldo, prePaga)}
              noCartao={prePaga === false}
              semSaldo={semSaldo}
              media={media}
              gastoMes={gastoMes}
              diasRestantes={prev.dias}
              detalhePrevisao={prev.detalhe ?? ""}
              erro={fin?.erro ? String(fin.erro).slice(0, 160) : null}
              tetoInicial={(conta.teto_mensal_centavos as number | null) ?? null}
            />
          </Suspense>
        )}

        {aba === "ajustes" && (
          <section className="flex flex-col gap-4">
            {ambiente.tipo === "franquia" && !acesso.restrito && (
              <AdministradaDaUnidade contaId={contaId} unidade={cliente.nome} administrada={Boolean(conta.administrada)} />
            )}
            <div className="cartao-vidro p-5">
              <h2 className="font-display text-base font-bold">Relatórios e delivery</h2>
              {!acesso.restrito && (
                <div className="mt-3">
                  <EmailRelatorioMensal clienteId={cliente.id} inicial={cliente.email_relatorio} />
                </div>
              )}
            </div>
            <section className="flex flex-col gap-2" aria-labelledby="delivery">
              <h2 id="delivery" className="font-display text-base font-bold">Delivery</h2>
              <CartaoDelivery
                conta={{
                  id: contaId,
                  nome: nomeConta,
                  unidade: cliente.nome,
                  linkIfood: (conta.link_ifood as string | null) ?? "",
                  linkWhatsapp: (conta.link_whatsapp as string | null) ?? "",
                }}
              />
            </section>
            <div className="cartao-vidro divide-y divide-white/5 overflow-hidden">
              <Atalho href={`/relatorio-ads?conta=${contaId}`} titulo="Relatório em PDF" detalhe="Só desta unidade, pronto para enviar" />
              <Atalho href="/publicos" titulo="Públicos" detalhe="Localização e interesse" />
              <Atalho href="/financeiro/investimentos" titulo="Aportes do mês" detalhe="Quanto cada unidade combinou investir" />
            </div>
          </section>
        )}
      </main>
    </>
  );
}

function Linha({ rotulo, valor, tom = "text-neutral-100" }: { rotulo: string; valor: string; tom?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <dt className="text-neutral-400">{rotulo}</dt>
      <dd className={`font-semibold ${tom}`}>{valor}</dd>
    </div>
  );
}

function Atalho({ href, titulo, detalhe }: { href: string; titulo: string; detalhe: string }) {
  return (
    <Link href={href} className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-white/[0.04]">
      <span>
        <span className="block text-[15px] font-semibold text-neutral-100">{titulo}</span>
        <span className="block text-xs text-neutral-400">{detalhe}</span>
      </span>
      <span className="text-neutral-500">›</span>
    </Link>
  );
}

// ---------------------------------------------------------------------------------------------

async function Resumo(props: {
  empresaId: string;
  dias: number;
  comparar: boolean;
  base: string;
  boostLigado: boolean;
  erroBoost: string | null;
  saldo: SaldoDaConta;
}) {
  const { dias, comparar } = props;
  const { contaId } = props.saldo;
  const [analise, alertas, historico] = await Promise.all([
    lerAnaliseTrafego(props.empresaId, dias).catch(() => null),
    gerarAlertas(props.empresaId).catch(() => []),
    lerHistoricoDiario(props.empresaId, DIAS_DO_GRAFICO, contaId).catch(() => null),
  ]);
  const porDia = historico?.unidades[0]?.porDia ?? [];
  const evolucao = historico && porDia.length > 0 && <GraficoDaEvolucao porDia={porDia} ate={historico.ate} dias={dias} />;
  const minhas = alertas.filter((a) => a.contaId === contaId && a.severidade !== "info");
  const dinheiro = minhas.find(ehDeDinheiro);
  const outras = minhas.filter((a) => !ehDeDinheiro(a));
  const linha = analise?.unidades.find((u) => u.contaId === contaId) ?? null;
  const atual: Metricas | null = linha && !linha.erro ? linha.atual?.tudo ?? null : null;
  const anterior: Metricas | null = linha && !linha.erro ? linha.anterior?.tudo ?? null : null;

  const avisoDoSaldo = dinheiro && (
    <AvisoDeSaldo saldo={props.saldo} titulo={dinheiro.titulo} detalhe={dinheiro.detalhe} jaAcabou={dinheiro.assunto === "sem_saldo"} />
  );
  const periodos = (
    <nav aria-label="Período" className="flex gap-2">
      {PERIODOS.map((d) => (
        <Link
          key={d}
          href={`${props.base}?aba=resumo&dias=${d}${comparar ? "" : "&cmp=0"}`}
          aria-current={dias === d ? "page" : undefined}
          className={`rounded-full border px-3.5 py-2 text-sm font-semibold ${
            dias === d ? "border-neutral-100 bg-neutral-100 text-ink-950" : "border-white/10 text-neutral-300 hover:bg-white/[0.06]"
          }`}
        >
          {d} dias
        </Link>
      ))}
    </nav>
  );
  const chave = (
    <Link
      href={`${props.base}?aba=resumo&dias=${dias}${comparar ? "&cmp=0" : ""}`}
      role="switch"
      aria-checked={comparar}
      aria-label="Comparar com o período anterior"
      className="flex items-center gap-2.5 text-sm font-semibold text-neutral-200"
    >
      <span>Comparar com o período anterior</span>
      <span className={`relative h-7 w-12 shrink-0 rounded-full transition ${comparar ? "bg-accent" : "bg-white/20"}`}>
        <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-on-accent shadow transition-all ${comparar ? "left-[22px]" : "left-0.5"}`} />
      </span>
    </Link>
  );

  if (!atual || !analise) {
    return (
      <div className="flex flex-col gap-4">
        {avisoDoSaldo}
        {periodos}
        <p className="cartao-vidro px-5 py-6 text-sm text-neutral-400">
          {linha?.erro
            ? "A última leitura desta unidade na Meta falhou. Em Resultados → Análise, toque em “Atualizar agora” para tentar de novo."
            : "Ainda não há números guardados deste período para esta unidade. Em Resultados → Análise, toque em “Atualizar agora”."}
        </p>
        {evolucao}
        {outras.length > 0 && <FilaDeAlertas alertas={outras} soMinha />}
      </div>
    );
  }

  // Custo justo: compara com o que a rede costuma alcançar para o valor investido.
  const pontosRede = analise.unidades.filter((u) => !u.erro).map((u) => ({ gasto: u.atual.tudo.gasto, alcance: u.atual.tudo.alcance }));
  const ajuste = ajustarPorInvestimento(pontosRede);
  const juiz = julgarPorInvestimento(atual.gasto, atual.alcance, ajuste);
  const mil = custoPorMil(atual.gasto, atual.alcance);
  const engajamento = atual.alcance > 0 ? (atual.interacoes / atual.alcance) * 100 : null;

  const rede = analise.unidades.filter((u) => !u.erro).reduce(
    (t, u) => {
      const m = u.atual.tudo;
      t.gasto += m.gasto;
      t.alcance += m.alcance;
      t.interacoes += m.interacoes;
      t.visitas += m.visitasPerfil ?? 0;
      t.cliques += m.cliques ?? 0;
      return t;
    },
    { gasto: 0, alcance: 0, interacoes: 0, visitas: 0, cliques: 0 }
  );
  const item = (rotulo: string, minha: number, redeTotal: number): ItemSimulador =>
    minha > 0 && atual.gasto > 0
      ? { rotulo, resultadoBase: minha, gastoBase: atual.gasto, fonte: "unidade" }
      : { rotulo, resultadoBase: rede.gasto > 0 ? redeTotal : 0, gastoBase: rede.gasto, fonte: "rede" };
  const itensSim: ItemSimulador[] = [
    item("Pessoas alcançadas", atual.alcance, rede.alcance),
    item("Interações (curtidas, comentários, compartilhamentos)", atual.interacoes, rede.interacoes),
    item("Visitas ao perfil", atual.visitasPerfil ?? 0, rede.visitas),
    item("Cliques no link", atual.cliques ?? 0, rede.cliques),
  ];

  const insights: Array<{ tom: "ok" | "warn" | "bad"; texto: string }> = [];
  if (juiz.veredito === "barato") insights.push({ tom: "ok", texto: "Alcançou mais do que o esperado para o valor investido." });
  if (juiz.veredito === "caro" && juiz.esperado !== null) {
    insights.push({ tom: "warn", texto: `Para ${reaisInteiros(atual.gasto)} investidos, a rede costuma alcançar cerca de ${inteiro(juiz.esperado)} pessoas. Aqui foram ${inteiro(atual.alcance)}.` });
  }
  const dAlc = anterior ? variacao(atual.alcance, anterior.alcance) : null;
  if (dAlc !== null && dAlc >= 8) insights.push({ tom: "ok", texto: `Alcance ${dAlc}% acima do período anterior.` });
  if (dAlc !== null && dAlc <= -8) insights.push({ tom: "warn", texto: `Alcance ${Math.abs(dAlc)}% abaixo do período anterior.` });
  if (engajamento !== null && engajamento >= 4) insights.push({ tom: "ok", texto: `Engajamento de ${engajamento.toFixed(1).replace(".", ",")}%: o conteúdo está funcionando.` });
  if (!props.boostLigado) insights.push({ tom: "warn", texto: "Boost desligado: o alcance vem só do orgânico." });
  if (insights.length === 0) insights.push({ tom: "ok", texto: "Sem alertas neste período." });

  const kpi = (rotulo: string, valor: string, atualN: number, anteriorN: number | undefined) => {
    const d = comparar && anteriorN !== undefined ? variacao(atualN, anteriorN) : null;
    return (
      <div className="cartao-vidro px-4 py-3.5">
        <p className="text-xs font-semibold text-neutral-400">{rotulo}</p>
        <p className="mt-1 font-display text-2xl font-bold text-neutral-100">{valor}</p>
        {d !== null && <p className={`mt-0.5 text-xs font-bold ${d >= 0 ? "text-ok" : "text-danger"}`}>{d >= 0 ? "+" : "−"}{Math.abs(d)}% vs. anterior</p>}
      </div>
    );
  };

  const VEREDITO = { barato: ["mais barato que o esperado", "text-ok"], caro: ["mais caro que o esperado", "text-danger"], media: ["na média para esse investimento", "text-neutral-400"], sem: ["", ""] } as const;

  return (
    <div className="flex flex-col gap-4">
      {avisoDoSaldo}
      {periodos}
      <div className="flex items-center justify-between gap-3">{chave}</div>

      <div className="grid grid-cols-2 gap-3">
        {kpi("Investiu", reaisInteiros(atual.gasto), atual.gasto, anterior?.gasto)}
        {kpi("Alcançou", inteiro(atual.alcance), atual.alcance, anterior?.alcance)}
        {kpi("Curtidas", inteiro(atual.curtidas), atual.curtidas, anterior?.curtidas)}
        {kpi("Comentários", inteiro(atual.comentarios), atual.comentarios, anterior?.comentarios)}
        {kpi("Compartilhamentos", inteiro(atual.compartilhamentos), atual.compartilhamentos, anterior?.compartilhamentos)}
        {kpi("Visitas ao perfil", inteiro(atual.visitasPerfil ?? 0), atual.visitasPerfil ?? 0, anterior?.visitasPerfil)}
      </div>

      {evolucao}

      <dl className="cartao-vidro divide-y divide-white/5 px-5 py-1 text-sm">
        <Linha rotulo="Engajamento" valor={engajamento === null ? "—" : `${engajamento.toFixed(1).replace(".", ",")}%`} />
        <div className="flex items-start justify-between gap-3 py-2.5">
          <dt className="text-neutral-400">R$ a cada mil pessoas</dt>
          <dd className="text-right font-semibold text-neutral-100">
            {mil === null ? "—" : reaisInteiros(mil)}
            {VEREDITO[juiz.veredito][0] && <span className={`block text-xs ${VEREDITO[juiz.veredito][1]}`}>{VEREDITO[juiz.veredito][0]}</span>}
          </dd>
        </div>
        {juiz.esperado !== null && <Linha rotulo={`Esperado para ${reaisInteiros(atual.gasto)}`} valor={`${inteiro(juiz.esperado)} pessoas`} />}
        <SoComMensagens>
          <Linha rotulo="Cliques no link" valor={inteiro(atual.cliques ?? 0)} />
          {/* A análise guardada antes de as mensagens entrarem nela não tem o número: a linha espera a próxima leitura. */}
          {atual.conversas !== undefined && <Linha rotulo="Mensagens recebidas pelos anúncios" valor={inteiro(atual.conversas)} />}
        </SoComMensagens>
      </dl>
      {!ajuste && <p className="text-xs text-neutral-500">Poucas unidades com investimento no período: o “esperado” ainda não é calculado.</p>}

      <section className="cartao-vidro p-5" aria-labelledby="insights">
        <h2 id="insights" className="font-display text-base font-bold">Insights</h2>
        <ul className="mt-2 flex flex-col gap-2">
          {insights.slice(0, 4).map((i) => (
            <li key={i.texto} className="flex gap-2.5 text-sm text-neutral-200">
              <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${i.tom === "ok" ? "bg-ok" : i.tom === "warn" ? "bg-warn" : "bg-danger"}`} aria-hidden="true" />
              {i.texto}
            </li>
          ))}
        </ul>
      </section>

      <SimuladorResultado itens={itensSim} expoente={ajuste?.b ?? 0.85} />

      {outras.length > 0 && <FilaDeAlertas alertas={outras} soMinha />}
      {props.erroBoost && <p className="text-xs text-warn">Último boost falhou: {props.erroBoost}</p>}
    </div>
  );
}

async function Financeiro(props: {
  saldo: SaldoDaConta;
  textoSaldo: string;
  noCartao: boolean;
  semSaldo: boolean;
  media: number;
  gastoMes: number | null;
  diasRestantes: number | null;
  detalhePrevisao: string;
  erro: string | null;
  tetoInicial: number | null;
}) {
  const { contaId, unidade, adAccountId, lidoEm } = props.saldo;
  const { diasRestantes: dias } = props;
  // Só lê o que o cron do ritmo do saldo já guardou: abrir a aba nunca chama a Meta.
  const ciclo = (await lerCiclosEmCache([contaId]).catch(() => new Map())).get(contaId);
  const tomDias = dias === null ? "text-neutral-100" : dias <= 3 ? "text-danger" : dias <= 7 ? "text-warn" : "text-ok";
  return (
    <section className="flex flex-col gap-4">
      <div className="flex gap-3">
        <a
          href={linkAdicionarSaldo(adAccountId)}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1 rounded-xl bg-accent px-4 py-3.5 text-center text-[15px] font-semibold text-on-accent hover:bg-accent-strong"
        >
          + Adicionar saldo
        </a>
        {!props.noCartao && (
          <a
            href={linkPedirRecarga(unidade, props.semSaldo)}
            target="_blank"
            rel="noreferrer"
            className="flex-1 rounded-xl border border-white/10 bg-white/[0.06] px-4 py-3.5 text-center text-[15px] font-semibold text-neutral-100 hover:bg-white/10"
          >
            Pedir recarga
          </a>
        )}
      </div>
      <p className="-mt-2 text-center text-xs text-neutral-500">
        {props.noCartao
          ? "Abre a cobrança desta conta na Meta. Conta no cartão não tem saldo que acaba."
          : "Abre a cobrança desta conta na Meta (Pix, cartão ou boleto). Pagou? Volte aqui: o saldo é conferido na hora."}
      </p>
      <div className="grid grid-cols-2 gap-3">
        <div className="cartao-vidro px-4 py-3.5">
          <p className="text-xs font-semibold text-neutral-400">Saldo agora</p>
          <p className={`mt-1 font-display text-2xl font-bold ${props.semSaldo ? "text-danger" : "text-neutral-100"}`}>{props.textoSaldo}</p>
        </div>
        <div className="cartao-vidro px-4 py-3.5">
          <p className="text-xs font-semibold text-neutral-400">Dura cerca de</p>
          <p className={`mt-1 font-display text-2xl font-bold ${tomDias}`}>{dias === null ? "—" : dias === 0 && !props.semSaldo ? "só hoje" : dias === 1 ? "1 dia" : dias > 90 ? "+90 dias" : `${dias} dias`}</p>
          <p className="mt-0.5 text-[11px] text-neutral-500">{props.detalhePrevisao}</p>
        </div>
      </div>
      {!props.noCartao && (
        <p className="-mt-2 text-xs text-neutral-500">
          <SaldoEmDia contaId={contaId} lidoEm={lidoEm} />
        </p>
      )}
      <dl className="cartao-vidro divide-y divide-white/5 px-5 py-1 text-sm">
        <Linha rotulo="Ritmo (7 dias)" valor={props.media > 0 ? `${reais(props.media)}/dia` : "sem gasto"} />
        <Linha rotulo="Gasto no mês" valor={props.gastoMes === null ? "—" : reais(props.gastoMes)} />
      </dl>
      {props.erro && <p className="text-xs text-warn">Última leitura financeira falhou: {props.erro}</p>}
      {ciclo && <CartaoCiclo c={ciclo} comLink={false} />}
      <PlanoTeto contaId={contaId} tetoInicial={props.tetoInicial} />
    </section>
  );
}
