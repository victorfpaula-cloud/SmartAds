import Cabecalho from "@/components/Cabecalho";
import { AbasResultados } from "@/components/AbasRede";
import FiltroDaTela from "@/components/FiltroDaTela";
import { lerFiltroDeQuem } from "@/lib/administradas";
import { empresaDaPagina, lerAmbiente } from "@/lib/ambiente";
import { coletarFinanceiro, calcularPlanejamento, unicasPorContaDeAnuncio, type ContaFinanceiro } from "@/lib/financeiro/coletarFinanceiro";
import { ChartLine } from "@phosphor-icons/react/dist/ssr";
import { calcularPrevisaoSaldo, type NivelPrevisao } from "@/lib/financeiro/previsaoSaldo";
import EditarSaldo from "./EditarSaldo";
import AtualizarAgora from "./AtualizarAgora";
import ContaQueAbre, { ListaDeContas } from "./ContaQueAbre";
import Ficha, { type ResumoDaFicha } from "@/components/Ficha";
import AbasFinanceiro from "@/components/AbasFinanceiro";
import SaldoEmDia from "@/components/SaldoEmDia";
import { cobradaDepois, contaSemSaldo, descreverSituacaoConta, textoDoSaldo, type TomSituacao } from "@/lib/financeiro/situacaoConta";
import { maisAntigo } from "@/lib/tempoSaoPaulo";

export const dynamic = "force-dynamic";

const formatoReal = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
function reais(centavos: number) {
  return formatoReal.format(centavos / 100);
}

function formatarAtualizacao(iso: string | null): string {
  if (!iso) return "Ainda sem dados — aguardando a primeira atualização automática";
  const horas = Math.floor((Date.now() - new Date(iso).getTime()) / 3_600_000);
  if (horas < 1) return "Atualizado há menos de 1h";
  if (horas < 24) return `Atualizado há ${horas}h`;
  const dias = Math.floor(horas / 24);
  return `Atualizado há ${dias} dia${dias !== 1 ? "s" : ""}`;
}

export default async function FinanceiroPage(
  props: {
    searchParams: Promise<{ empresa?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const ambiente = await lerAmbiente();
  const empresaId = await empresaDaPagina(searchParams.empresa);
  // Estrito: com ambiente (ou empresa escolhida) só entram as contas dela — nunca as de outras empresas.
  const [todas, { mostra }] = await Promise.all([coletarFinanceiro(empresaId), lerFiltroDeQuem(empresaId)]);
  const contas = todas.filter((c) => mostra(c.contaId));
  const empresaFiltro = empresaId ? { empresaNome: ambiente?.nome ?? todas[0]?.empresaNome ?? "" } : undefined;
  // O planejamento do mínimo mensal (e a reserva do boost) é coisa de franquia.
  const apenasRede = ambiente?.tipo === "franquia";

  // Totais contam cada conta de anúncio da Meta uma vez só (duas contas locais podem apontar pra mesma).
  const contasUnicas = unicasPorContaDeAnuncio(contas);
  const noCartao = contasUnicas.filter((c) => cobradaDepois(c.saldoDisponivelCentavos, c.contaPrePaga)).length;
  const contasComSaldo = contasUnicas.filter((c) => c.saldoDisponivelCentavos !== null && !cobradaDepois(c.saldoDisponivelCentavos, c.contaPrePaga));
  const totalSaldoDisponivel = contasComSaldo.reduce((s, c) => s + Math.max(c.saldoDisponivelCentavos ?? 0, 0), 0);
  const naoLidas = contasUnicas.length - contasComSaldo.length - noCartao;
  const saldoLidoEm = maisAntigo(contasUnicas.map((c) => (c.contaPrePaga !== false ? c.saldoLidoEm : null)));
  const totalGasto7d = contasUnicas.reduce((s, c) => s + c.gasto7diasCentavos, 0);
  const contasComGastoMes = contasUnicas.filter((c) => c.gastoMesCentavos !== null);
  const totalGastoMes = contasComGastoMes.reduce((s, c) => s + (c.gastoMesCentavos ?? 0), 0);
  const contasComProblema = contasUnicas.filter((c) => {
    const status = descreverSituacaoConta(c.statusConta, c.motivoDesativacao);
    return status.tom === "critico" || status.tom === "atencao";
  });
  // Contas cujo saldo acaba em até 7 dias no ritmo atual de gasto, e as que gastavam e já zeraram.
  const acabam = contasUnicas.filter((c) => {
    const previsao = calcularPrevisaoSaldo(c.saldoDisponivelCentavos, c.mediaDiariaCentavos, new Date(), c.contaPrePaga);
    return previsao.dias !== null && previsao.dias <= 7;
  });
  const jaAcabou = acabam.filter((c) => contaSemSaldo(c.saldoDisponivelCentavos, c.contaPrePaga)).length;
  // Conta pré-paga cujo saldo a Meta não mostrou: aí vale digitar (conta com cartão não tem saldo).
  const semSaldoConfigurado = contasUnicas.filter((c) => c.contaPrePaga !== false && c.saldoDisponivelCentavos === null && !c.erro).length;
  const contasComErro = contasUnicas.filter((c) => c.erro).length;

  // O mês por unidade: gasto até hoje e para onde o mês caminha (gasto + ritmo recente × dias que faltam).
  // Não há valor mínimo a cumprir: cada unidade investe o que quiser; o app só avisa quem ainda não investiu.
  const planejamentoPorConta = new Map(contasUnicas.map((c) => [c.contaId, calcularPlanejamento(c)]));
  const totalBoostReservado = contasUnicas.reduce((s, c) => s + (planejamentoPorConta.get(c.contaId)?.boostReservadoMensalCentavos ?? 0), 0);
  const totalProjecao = contasUnicas.reduce((s, c) => s + c.projecaoMensalCentavos, 0);
  const totalRecarga = contasUnicas.reduce((s, c) => s + (c.recargaMesCentavos ?? 0), 0);
  const semInvestimento = (c: ContaFinanceiro) => !c.erro && c.gastoMesCentavos !== null && (c.recargaMesCentavos ?? 0) === 0 && c.gastoMesCentavos === 0;
  const unidadesSemInvestimento = contasUnicas.filter(semInvestimento).length;

  return (
    <>
      <Cabecalho ativo="/financeiro" />
      <main className="mx-auto max-w-6xl px-4 py-6 pb-24 sm:px-6 sm:py-8 sm:pb-8">
        <AbasResultados />
        <AbasFinanceiro ativa="saldos" />
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold">
              {empresaFiltro?.empresaNome ? `Financeiro · ${empresaFiltro.empresaNome}` : "Financeiro"}
            </h1>
            <p className="mt-1 text-sm text-neutral-400">
              Saldo e situação da conta de cada unidade, ritmo de gasto e previsão de quando o saldo acaba.
            </p>
            {saldoLidoEm && (
              <p className="mt-1 text-xs text-neutral-500">
                <SaldoEmDia empresaId={empresaId} lidoEm={saldoLidoEm} />
              </p>
            )}
          </div>
          <AtualizarAgora rotulo="Atualizar agora" />
        </div>
        <FiltroDaTela empresaId={empresaId} className="mt-4" />

        {contasComProblema.length > 0 && (
          <div className="cartao-vidro mt-3 border border-danger/30 bg-danger/5 px-4 py-3 text-xs text-neutral-200">
            <p className="font-semibold text-danger">
              {contasComProblema.length} conta{contasComProblema.length !== 1 ? "s" : ""} com a situação na Meta
              pedindo atenção
            </p>
            <ul className="mt-1.5 flex flex-col gap-0.5 text-neutral-300">
              {contasComProblema.map((c) => {
                const st = descreverSituacaoConta(c.statusConta, c.motivoDesativacao);
                return (
                  <li key={c.contaId}>
                    <a href={`#conta-${c.contaId}`} className="font-medium underline-offset-2 hover:underline">
                      {c.clienteNome} · {c.contaNome}
                    </a>
                    : {st.texto}
                    {st.detalhe ? ` — ${st.detalhe}` : ""}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {semSaldoConfigurado > 0 && (
          <div className="cartao-vidro mt-3 border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-xs text-warn">
            {semSaldoConfigurado} conta{semSaldoConfigurado !== 1 ? "s" : ""} pré-paga{semSaldoConfigurado !== 1 ? "s" : ""} com o saldo
            não lido: abra o Gerenciador de Anúncios, veja o valor em "Fundos" e digite abaixo, em cada conta.
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="cartao-vidro px-4 py-3.5">
            <p className="text-xs font-medium text-neutral-500 sm:text-[11px] sm:uppercase sm:tracking-wide">Saldo disponível (total)</p>
            <p className="mt-1 text-lg font-bold text-neutral-100">{reais(totalSaldoDisponivel)}</p>
            {(noCartao > 0 || naoLidas > 0) && (
              <p className="mt-0.5 text-xs sm:text-[10.5px] text-neutral-500">
                {[`soma de ${contasComSaldo.length}`, noCartao > 0 && `${noCartao} no cartão`, naoLidas > 0 && `${naoLidas} não lida${naoLidas !== 1 ? "s" : ""}`]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
          </div>
          <div className="cartao-vidro px-4 py-3.5">
            <p className="text-xs font-medium text-neutral-500 sm:text-[11px] sm:uppercase sm:tracking-wide">Gasto últimos 7 dias</p>
            <p className="mt-1 text-lg font-bold text-neutral-100">{reais(totalGasto7d)}</p>
          </div>
          <div className="cartao-vidro px-4 py-3.5">
            <p className="text-xs font-medium text-neutral-500 sm:text-[11px] sm:uppercase sm:tracking-wide">Gasto no mês</p>
            <p className="mt-1 text-lg font-bold text-neutral-100">{reais(totalGastoMes)}</p>
            {contasComGastoMes.length < contasUnicas.length && (
              <p className="mt-0.5 text-xs sm:text-[10.5px] text-neutral-500">
                {contasUnicas.length - contasComGastoMes.length} conta(s) sem leitura do mês
              </p>
            )}
          </div>
          <div className="cartao-vidro px-4 py-3.5">
            <p className="text-xs font-medium text-neutral-500 sm:text-[11px] sm:uppercase sm:tracking-wide">Saldo acabando (até 7 dias)</p>
            <p className={`mt-1 text-lg font-bold ${acabam.length > 0 ? "text-danger" : "text-ok"}`}>
              {acabam.length} {acabam.length === 1 ? "conta" : "contas"}
            </p>
            {jaAcabou > 0 && <p className="mt-0.5 text-xs sm:text-[10.5px] text-danger">{jaAcabou} já sem saldo</p>}
            {contasComErro > 0 && <p className="mt-0.5 text-xs sm:text-[10.5px] text-warn">{contasComErro} com erro de leitura</p>}
          </div>
        </div>

        {apenasRede && contasUnicas.length > 0 && (
          <section className="cartao-vidro mt-6 overflow-hidden">
            <div className="flex items-center gap-2.5 border-b border-white/10 px-5 py-3.5">
              <ChartLine size={16} className="shrink-0 text-neutral-400" />
              <div>
                <h2 className="text-sm font-semibold text-neutral-200">O mês por unidade</h2>
                <p className="mt-0.5 hidden text-[11px] text-neutral-500 sm:block">
                  Quanto cada unidade recarregou e gastou até hoje, e para onde o mês caminha (gasto até hoje + ritmo dos
                  últimos dias × dias que faltam). Cada unidade investe o valor que decidir.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4">
              <div>
                <p className="text-xs font-medium text-neutral-500 sm:text-[10.5px] sm:uppercase sm:tracking-wide">Recarregado no mês</p>
                <p className="mt-0.5 text-sm font-semibold text-neutral-200">{reais(totalRecarga)}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-neutral-500 sm:text-[10.5px] sm:uppercase sm:tracking-wide">Gasto até hoje</p>
                <p className="mt-0.5 text-sm font-semibold text-neutral-200">{reais(totalGastoMes)}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-neutral-500 sm:text-[10.5px] sm:uppercase sm:tracking-wide">Projeção do mês</p>
                <p className="mt-0.5 text-sm font-semibold text-neutral-200">{reais(totalProjecao)}</p>
                <p className="text-xs text-neutral-500 sm:text-[10px]">teto do boost: {reais(totalBoostReservado)}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-neutral-500 sm:text-[10.5px] sm:uppercase sm:tracking-wide">Sem investimento no mês</p>
                <p className={`mt-0.5 text-sm font-semibold ${unidadesSemInvestimento > 0 ? "text-warn" : "text-ok"}`}>
                  {unidadesSemInvestimento} de {contasUnicas.length}
                </p>
              </div>
            </div>

            <div className="hidden overflow-x-auto border-t border-white/10 sm:block">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-xs uppercase tracking-wide text-neutral-500">
                    <th className="px-4 py-3 font-medium">Unidade</th>
                    <th className="px-4 py-3 font-medium">Recarregado</th>
                    <th className="px-4 py-3 font-medium">Gasto até hoje</th>
                    <th className="px-4 py-3 font-medium">Projeção do mês</th>
                    <th className="px-4 py-3 font-medium">Saldo acaba em</th>
                    <th className="px-4 py-3 font-medium">Teto do boost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {contasUnicas.map((conta) => {
                    const p = planejamentoPorConta.get(conta.contaId)!;
                    const prev = calcularPrevisaoSaldo(conta.saldoDisponivelCentavos, conta.mediaDiariaCentavos, new Date(), conta.contaPrePaga);
                    return (
                      <tr key={conta.contaId}>
                        <td className="px-4 py-3">
                          <p className="font-medium text-neutral-100">{conta.clienteNome}</p>
                          <p className="text-[10.5px] text-neutral-600">{conta.contaNome}</p>
                        </td>
                        <td className="px-4 py-3 text-neutral-300">
                          {conta.recargaMesCentavos !== null ? reais(conta.recargaMesCentavos) : "—"}
                          {semInvestimento(conta) && <p className="text-[10px] font-semibold text-warn">sem investimento</p>}
                        </td>
                        <td className="px-4 py-3 text-neutral-300">{conta.gastoMesCentavos !== null ? reais(conta.gastoMesCentavos) : "—"}</td>
                        <td className="px-4 py-3 text-neutral-300">{conta.erro ? "—" : reais(conta.projecaoMensalCentavos)}</td>
                        <td className={`px-4 py-3 text-sm font-medium ${TOM_PREVISAO[prev.nivel]}`}>{prev.texto}</td>
                        <td className="px-4 py-3 text-neutral-300">
                          {conta.boostAutomaticoAtivo ? reais(p.boostReservadoMensalCentavos) : "Boost desligado"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="hidden border-t border-white/10 px-4 py-2.5 text-[10.5px] text-neutral-500 sm:block">
              “Recarregado” é o que a unidade pagou nas recargas deste mês (a Meta registra o valor pago; o que cai de crédito é
              menor por causa dos impostos). “Teto do boost” é o máximo que o boost automático poderia gastar no mês, não o gasto
              real. Contas que dividem a mesma conta de anúncio aparecem uma vez.
            </p>
          </section>
        )}

        {contas.length === 0 ? (
          <p className="cartao-vidro mt-6 px-5 py-8 text-center text-sm text-neutral-500">
            Nenhuma conta de anúncio ativa ainda.
          </p>
        ) : (
          <ListaDeContas
            contas={[...contas].sort((a, b) => urgencia(b) - urgencia(a)).map((conta) => ({
              id: conta.contaId,
              ficha: (
              <ContaQueAbre id={`conta-${conta.contaId}`} resumo={resumir(conta, apenasRede && semInvestimento(conta), contas.filter((c) => c.clienteNome === conta.clienteNome).length > 1)} aberta={contas.length === 1}>
                <div className="flex flex-wrap items-start justify-between gap-3 border-white/10 px-4 py-3.5 max-sm:pb-0 max-sm:pt-1 sm:border-b sm:px-5">
                  <div>
                    <p className="text-sm font-semibold text-neutral-100">{conta.contaNome}</p>
                    <p className="text-xs text-neutral-500 sm:text-[11px]">
                      {conta.empresaNome} · {conta.clienteNome} · {formatarAtualizacao(conta.atualizadoEm)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <SituacaoChip conta={conta} />
                    <AtualizarAgora contaId={conta.contaId} />
                    <a
                      href={conta.linkAdicionarCredito}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex min-h-[44px] items-center rounded-lg bg-accent px-3 text-sm font-semibold text-on-accent hover:bg-accent-strong sm:min-h-0 sm:py-1.5 sm:text-xs"
                    >
                      Adicionar crédito na Meta
                    </a>
                  </div>
                </div>

                {conta.erro ? (
                  <p className="px-4 py-4 text-sm text-danger sm:px-5 sm:text-xs">{conta.erro}</p>
                ) : (
                  <div className="flex flex-col gap-3 px-4 py-4 sm:px-5">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                      <div>
                        <p className="text-xs font-medium text-neutral-500 sm:text-[10.5px] sm:uppercase sm:tracking-wide">Saldo disponível</p>
                        <p className={`mt-0.5 text-sm font-semibold ${contaSemSaldo(conta.saldoDisponivelCentavos, conta.contaPrePaga) ? "text-danger" : "text-accent-strong"}`}>
                          {textoDoSaldo(conta.saldoDisponivelCentavos, conta.contaPrePaga)}
                        </p>
                        {conta.fontePagamentoTexto && (
                          <p className="mt-0.5 text-xs sm:text-[10px] text-neutral-500">Meta: {conta.fontePagamentoTexto}</p>
                        )}
                      </div>
                      <Metrica rotulo="Gasto 7 dias" valor={reais(conta.gasto7diasCentavos)} />
                      <Metrica rotulo="Média diária" valor={reais(conta.mediaDiariaCentavos)} />
                      <Metrica rotulo="Projeção mensal" valor={reais(conta.projecaoMensalCentavos)} />
                      <PrevisaoDoSaldo
                        previsao={calcularPrevisaoSaldo(conta.saldoDisponivelCentavos, conta.mediaDiariaCentavos, new Date(), conta.contaPrePaga)}
                      />
                      {apenasRede && (
                        <div className="sm:hidden">
                          <Metrica rotulo="Teto do boost no mês" valor={conta.boostAutomaticoAtivo ? reais(calcularPlanejamento(conta).boostReservadoMensalCentavos) : "Boost desligado"} />
                        </div>
                      )}
                    </div>
                    {apenasRede && <ResumoDoMes conta={conta} />}
                    <EditarSaldo contaId={conta.contaId} saldoAtualCentavos={conta.saldoDisponivelCentavos} />
                  </div>
                )}
              </ContaQueAbre>
              ),
            }))}
          />
        )}

        <div className="cartao-vidro mt-6 overflow-hidden">
          <Ficha titulo="De onde vêm estes números?">
            <div className="flex max-w-3xl flex-col gap-2 text-sm text-neutral-400">
              <p>
                O saldo das contas pré-pagas vem da forma de pagamento na Meta, o mesmo texto do Gerenciador, e é conferido
                de novo quando você abre esta tela. Conta com cartão não tem saldo: a Meta cobra depois.
              </p>
              <p>
                A projeção do mês é o gasto até hoje mais o ritmo dos últimos dias vezes os dias que faltam. Ela se refaz uma
                vez por dia.
              </p>
              {apenasRede && (
                <>
                  <p>
                    Recarregado é o que a unidade pagou neste mês. O que cai de crédito é menor, por causa dos impostos.
                  </p>
                  <p>Teto do boost é o máximo que o boost automático poderia gastar no mês, não o gasto real.</p>
                </>
              )}
            </div>
          </Ficha>
        </div>
      </main>
    </>
  );
}

const preverSaldo = (c: ContaFinanceiro) => calcularPrevisaoSaldo(c.saldoDisponivelCentavos, c.mediaDiariaCentavos, new Date(), c.contaPrePaga);

/** Quem precisa de alguma coisa vem primeiro; empatadas, vale a ordem do nome. */
function urgencia(c: ContaFinanceiro): number {
  const tons = [descreverSituacaoConta(c.statusConta, c.motivoDesativacao).tom, preverSaldo(c).nivel];
  if (c.erro || tons.includes("critico")) return 3;
  if (tons.includes("atencao")) return 2;
  return c.boostAutomaticoAtivo && contaSemSaldo(c.saldoDisponivelCentavos, c.contaPrePaga) ? 1 : 0;
}

/** A linha da conta no celular: o que está acontecendo com ela, o saldo e o gasto. */
function resumir(c: ContaFinanceiro, semInvestimento: boolean, temOutraConta: boolean): ResumoDaFicha {
  const situacao = descreverSituacaoConta(c.statusConta, c.motivoDesativacao);
  const prev = preverSaldo(c);
  const semSaldo = contaSemSaldo(c.saldoDisponivelCentavos, c.contaPrePaga);
  const detalhe = (() => {
    if (c.erro) return <span className="text-danger">Não consegui ler esta conta</span>;
    if (situacao.tom === "critico" || situacao.tom === "atencao") return <span className={TOM_PREVISAO[situacao.tom]}>{situacao.texto}</span>;
    if (semSaldo && prev.dias !== null) return <span className="text-danger">O saldo acabou</span>;
    if (prev.dias !== null) return <span className={prev.nivel === "ok" ? "" : TOM_PREVISAO[prev.nivel]}>{prev.dias < 1 ? "O saldo acaba hoje" : `Saldo para ${prev.texto.replace("+", "mais de ")}`}</span>;
    if (semSaldo && c.boostAutomaticoAtivo) return <span className="text-warn">Boost ligado, sem saldo</span>;
    return semInvestimento ? "Sem investimento neste mês" : c.gasto7diasCentavos === 0 ? "Sem gasto nos últimos 7 dias" : null;
  })();
  return {
    titulo: c.clienteNome,
    detalhe: temOutraConta ? <>{c.contaNome}{detalhe && " · "}{detalhe}</> : detalhe,
    valor: <span className={semSaldo ? "text-danger" : ""}>{textoDoSaldo(c.saldoDisponivelCentavos, c.contaPrePaga)}</span>,
    notaDoValor: c.gasto7diasCentavos > 0 ? `${reais(c.gasto7diasCentavos)} em 7 dias` : null,
  };
}

const TOM_SITUACAO: Record<TomSituacao, string> = {
  ok: "border-ok/30 bg-ok/10 text-ok",
  atencao: "border-amber-500/30 bg-amber-500/10 text-warn",
  critico: "border-danger/30 bg-danger/10 text-danger",
  neutro: "border-white/10 bg-white/[0.04] text-neutral-400",
};

function SituacaoChip({ conta }: { conta: ContaFinanceiro }) {
  const st = descreverSituacaoConta(conta.statusConta, conta.motivoDesativacao);
  return (
    <span
      title={st.detalhe ?? undefined}
      className={`rounded-full border px-2.5 py-1 text-xs font-semibold sm:text-[10.5px] ${TOM_SITUACAO[st.tom]}`}
    >
      {st.texto}
    </span>
  );
}

const formatoDiaMes = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" });

/** Quanto a unidade recarregou e gastou neste mês. A recarga vem de um ledger diário (a Meta só guarda
 * ~6 dias de atividades), então diz desde quando está contando. */
function ResumoDoMes({ conta }: { conta: ContaFinanceiro }) {
  const recarga = conta.recargaMesCentavos;
  const desde = conta.recargaContadaDesde ? formatoDiaMes.format(new Date(`${conta.recargaContadaDesde}T00:00:00Z`)) : null;
  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-[13px] sm:text-[11.5px]">
        <span className="text-neutral-400">
          Recarregado no mês: <span className="font-semibold text-neutral-100">{recarga !== null ? reais(recarga) : "—"}</span>
        </span>
        <span className="text-neutral-400">
          Gasto no mês:{" "}
          <span className="font-semibold text-neutral-100">{conta.gastoMesCentavos !== null ? reais(conta.gastoMesCentavos) : "—"}</span>
        </span>
      </div>
      <p className="mt-1.5 text-xs sm:text-[10px] text-neutral-500">
        {conta.recargaErro
          ? `Não consegui ler as recargas na Meta: ${conta.recargaErro}`
          : desde
            ? `Recargas contadas desde ${desde} (a Meta só guarda ~6 dias de histórico; o total soma a cada atualização).`
            : "Recargas ainda não contadas — clique em Atualizar agora."}
      </p>
    </div>
  );
}

const TOM_PREVISAO: Record<NivelPrevisao, string> = {
  critico: "text-danger",
  atencao: "text-warn",
  ok: "text-ok",
  neutro: "text-neutral-200",
};

function PrevisaoDoSaldo({ previsao }: { previsao: ReturnType<typeof calcularPrevisaoSaldo> }) {
  return (
    <div>
      <p className="text-xs font-medium text-neutral-500 sm:text-[10.5px] sm:uppercase sm:tracking-wide">Saldo acaba em</p>
      <p className={`mt-0.5 text-sm font-semibold ${TOM_PREVISAO[previsao.nivel]}`}>{previsao.texto}</p>
      {previsao.detalhe && <p className="mt-0.5 text-xs sm:text-[10px] text-neutral-500">{previsao.detalhe}</p>}
    </div>
  );
}

function Metrica({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div>
      <p className="text-xs font-medium text-neutral-500 sm:text-[10.5px] sm:uppercase sm:tracking-wide">{rotulo}</p>
      <p className="mt-0.5 text-sm font-semibold text-neutral-200">{valor}</p>
    </div>
  );
}
