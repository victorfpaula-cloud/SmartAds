import Link from "next/link";
import { lerFiltroDeQuem } from "@/lib/administradas";
import { obterResumoPorUnidade, type UnidadeRedeResumo } from "@/lib/campanhasRede";
import { gerarAlertas, type Alerta } from "@/lib/alertas";
import { juntarNomes } from "@/lib/avisos";
import { coletarFinanceiro, type ContaFinanceiro } from "@/lib/financeiro/coletarFinanceiro";
import { textoDoSaldo } from "@/lib/financeiro/situacaoConta";
import { nomeCurto } from "@/lib/pedirRecarga";
import { ehUnidadeFora } from "@/lib/saudeRede";
import { maisAntigo } from "@/lib/tempoSaoPaulo";
import { reaisCurto } from "@/lib/valorEmReais";
import FilaDeAlertas from "@/components/FilaDeAlertas";
import SaldoEmDia from "@/components/SaldoEmDia";
import SeloDoBoost, { COR_DA_BARRA } from "@/components/EstadoDoBoost";
import { estadoDoBoost, gastoDoBoostPorDia, type EstadoBoost } from "@/lib/boostResumo";

const formatoReal = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const reais = (centavos: number) => formatoReal.format(centavos / 100);

/** Tem algo acontecendo: boost ligado, dinheiro gasto no mês ou campanha rodando. */
const emMovimento = (u: UnidadeRedeResumo) => u.boost.ativo || (u.gastoMesCentavos ?? 0) > 0 || ((u.campanhasAtivas ?? 0) > 0 && !u.semSaldo);

/** Início de uma franquia: o que precisa de você agora (com o botão de resolver), o boost de hoje
 * numa linha só e uma ficha por unidade. O resto (análise, financeiro...) vive nas outras abas. */
export default async function PainelEstrategias({ empresaId }: { empresaId: string }) {
  const [{ mostra }, { unidades }, todosOsAlertas, todasAsContas] = await Promise.all([
    lerFiltroDeQuem(empresaId),
    obterResumoPorUnidade({ apenasFranquia: false, empresaId }),
    gerarAlertas(empresaId).catch(() => [] as Alerta[]),
    coletarFinanceiro(empresaId).catch(() => [] as ContaFinanceiro[]),
  ]);
  // O aviso que não é de uma unidade (conexão com a Meta, rotina) aparece com qualquer filtro.
  const alertas = todosOsAlertas.filter((a) => a.contaId === null || mostra(a.contaId));
  const financeiro = todasAsContas.filter((c) => mostra(c.contaId));
  const financeiroDe = new Map(financeiro.map((c) => [c.contaId, c]));
  const lista = unidades.filter((u) => !ehUnidadeFora(u.clienteNome) && mostra(u.contaId));
  const ativas = lista.filter(emMovimento);
  const paradas = lista.filter((u) => !emMovimento(u)).sort((a, b) => a.clienteNome.localeCompare(b.clienteNome, "pt-BR"));
  const saldoLidoEm = maisAntigo(financeiro.map((c) => (c.contaPrePaga !== false ? c.saldoLidoEm : null)));

  return (
    <div className="flex flex-col gap-6">
      <FilaDeAlertas alertas={alertas} verTodos />
      <BoostDeHoje unidades={lista} />

      <section aria-labelledby="unidades">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 id="unidades" className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
            Unidades
          </h2>
          {saldoLidoEm && (
            <p className="text-xs text-neutral-500">
              <SaldoEmDia empresaId={empresaId} lidoEm={saldoLidoEm} />
            </p>
          )}
        </div>
        {lista.length === 0 && <p className="cartao-vidro mt-3 px-5 py-6 text-sm text-neutral-400">Nenhuma unidade com conta de anúncio ainda.</p>}
        {ativas.length > 0 && (
          <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {ativas.map((u) => (
              <li key={u.contaId}>
                <FichaDaUnidade u={u} financeiro={financeiroDe.get(u.contaId)} />
              </li>
            ))}
          </ul>
        )}
        {paradas.length > 0 && <UnidadesParadas unidades={paradas} />}
      </section>
    </div>
  );
}

/** Quem está turbinando de verdade agora e quanto isso gasta por dia. */
function BoostDeHoje({ unidades }: { unidades: UnidadeRedeResumo[] }) {
  const ORDEM: EstadoBoost[] = ["rodando", "espera", "falha", "semsaldo"];
  const comBoost = unidades
    .filter((u) => u.boost.ativo)
    .map((u) => ({ u, estado: estadoDoBoost(u.boost, u.semSaldo) }))
    .sort((a, b) => ORDEM.indexOf(a.estado) - ORDEM.indexOf(b.estado));
  if (comBoost.length === 0) return null;
  const quantos = (e: EstadoBoost) => comBoost.filter((x) => x.estado === e).length;
  const [rodando, espera, falha, semSaldo] = ORDEM.map(quantos);
  // Todo boost que ainda roda gasta, mesmo o da unidade que desligou o automático ou falhou no último post.
  const porDia = unidades.filter((u) => !u.semSaldo).reduce((t, u) => t + u.boost.porDiaCentavos, 0);
  const partes = [
    { texto: `${rodando} rodando`, cor: rodando ? "text-ok" : "text-neutral-400", mostrar: true },
    { texto: `${espera} aguardando post`, cor: "text-warn", mostrar: espera > 0 },
    { texto: `${falha} com falha`, cor: "text-danger", mostrar: falha > 0 },
    { texto: `${semSaldo} ${semSaldo === 1 ? "parado" : "parados"} sem saldo`, cor: "text-danger", mostrar: semSaldo > 0 },
  ].filter((p) => p.mostrar);
  return (
    <Link href="/boost" className="cartao-vidro block px-4 py-3.5">
      <div className="flex items-center justify-between">
        <p className="text-[15px] font-semibold text-neutral-100">Boost de hoje</p>
        <span className="text-xs text-neutral-500">Ver tudo ›</span>
      </div>
      <div className="mt-3 flex gap-1.5" aria-hidden="true">
        {comBoost.map(({ u, estado }) => (
          <span key={u.contaId} className={`h-2 flex-1 rounded-full ${COR_DA_BARRA[estado]}`} />
        ))}
      </div>
      <p className="mt-2 text-[13px] font-semibold text-neutral-500">
        {partes.map((p, i) => (
          <span key={p.texto}>
            {i > 0 && " · "}
            <span className={p.cor}>{p.texto}</span>
          </span>
        ))}
      </p>
      {porDia > 0 && <p className="mt-0.5 text-[13px] text-neutral-400">Gastando até {reaisCurto(porDia)} por dia</p>}
    </Link>
  );
}

function FichaDaUnidade({ u, financeiro }: { u: UnidadeRedeResumo; financeiro: ContaFinanceiro | undefined }) {
  const dados = [
    { rotulo: "Boost", valor: u.boost.ativo || (u.boost.noAr > 0 && !u.semSaldo) ? gastoDoBoostPorDia(u.boost) : "—" },
    { rotulo: "Saldo", valor: financeiro ? textoDoSaldo(financeiro.saldoDisponivelCentavos, financeiro.contaPrePaga) : "—", cor: u.semSaldo ? "text-danger" : undefined },
    { rotulo: "No mês", valor: u.gastoMesCentavos === null ? "—" : reais(u.gastoMesCentavos) },
  ];
  return (
    <Link href={`/unidade/${u.contaId}`} className="cartao-vidro block px-4 py-3.5 transition hover:border-accent/40">
      <div className="flex items-center justify-between gap-3">
        <p className="truncate text-base font-semibold text-neutral-100">{u.clienteNome}</p>
        <SeloDoBoost estado={estadoDoBoost(u.boost, u.semSaldo)} />
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-white/10 pt-3 text-sm">
        {dados.map((d) => (
          <div key={d.rotulo}>
            <dt className="text-[11px] text-neutral-500">{d.rotulo}</dt>
            <dd className={`font-semibold ${d.cor ?? "text-neutral-100"}`}>{d.valor}</dd>
          </div>
        ))}
      </dl>
    </Link>
  );
}

/** Sem boost, sem gasto no mês e sem campanha rodando: uma linha só, que abre a lista. */
function UnidadesParadas({ unidades }: { unidades: UnidadeRedeResumo[] }) {
  const nomes = unidades.map((u) => nomeCurto(u.clienteNome));
  const repetidas = new Set(unidades.map((u) => u.clienteNome).filter((n, i, todos) => todos.indexOf(n) !== i));
  return (
    <details className="cartao-vidro group mt-3 overflow-hidden">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block text-base font-semibold text-neutral-100">
            {unidades.length} {unidades.length === 1 ? "unidade parada" : "unidades paradas"}
          </span>
          <span className="block truncate text-[13px] text-neutral-400">
            {nomes.length > 4 ? `${nomes.slice(0, 3).join(", ")} e mais ${nomes.length - 3}` : juntarNomes(nomes)}
          </span>
        </span>
        <span className="shrink-0 text-[13px] font-semibold text-accent-strong">
          <span className="group-open:hidden">Mostrar</span>
          <span className="hidden group-open:inline">Recolher</span>
        </span>
      </summary>
      <ul className="divide-y divide-white/5 border-t border-white/10">
        {unidades.map((u) => (
          <li key={u.contaId}>
            <Link href={`/unidade/${u.contaId}`} className="flex items-center justify-between gap-3 px-4 py-3 text-[15px] text-neutral-100 hover:bg-white/[0.04]">
              <span className="min-w-0 truncate">
                {u.clienteNome}
                {repetidas.has(u.clienteNome) && <span className="text-[13px] text-neutral-500"> · {u.contaNome}</span>}
              </span>
              <span className="text-neutral-500" aria-hidden="true">›</span>
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}
