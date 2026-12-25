import Link from "next/link";
import Cabecalho from "@/components/Cabecalho";
import { ArrowRight, Buildings, Storefront, WarningCircle, Lightning } from "@phosphor-icons/react/dist/ssr";
import LembrarContas from "@/components/LembrarContas";
import SaldoEmDia from "@/components/SaldoEmDia";
import { lerAcesso } from "@/lib/acesso";
import { juntarNomes } from "@/lib/avisos";
import { permissoesDasBarras } from "@/lib/barras";
import { obterEmpresasParaInicio, type EmpresaInicio } from "@/lib/inicio";
import { maisAntigo } from "@/lib/tempoSaoPaulo";

export const dynamic = "force-dynamic";

const formatoReal = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** Início leve: uma porta de entrada por empresa (franquia ou individual) com o mínimo pra saber se
 * há algo errado antes de entrar. Nada de card por unidade nem requisição depois de abrir — os
 * números vêm prontos do banco (ver obterEmpresasParaInicio). O trabalho de verdade — campanhas,
 * boost, financeiro — fica dentro da central de cada empresa. */
export default async function Home() {
  const [acesso, todas] = await Promise.all([lerAcesso(), obterEmpresasParaInicio()]);
  const empresas = acesso.restrito ? todas.filter((e) => acesso.empresas.includes(e.id)) : todas;
  const comConta = empresas.filter((e) => e.contas > 0);
  const semConta = empresas.filter((e) => e.contas === 0);
  const saldoLidoEm = maisAntigo(empresas.map((e) => e.saldoLidoEm));
  const hoje = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Sao_Paulo" }).format(new Date());
  const nomeMes = new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "America/Sao_Paulo" }).format(new Date());

  return (
    <>
      <Cabecalho ativo="/" />
      <LembrarContas contas={empresas.map(({ id, nome, tipo }) => ({ id, nome, tipo }))} permissoes={permissoesDasBarras(acesso)} />
      <main className="mx-auto max-w-6xl px-4 py-6 pb-24 sm:px-6 sm:py-8 sm:pb-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-3xl font-bold">Início</h1>
            <p className="mt-1 text-sm text-neutral-400 first-letter:uppercase">{hoje}</p>
          </div>
          {!acesso.restrito && (
            <Link
              href="/contas"
              className="shrink-0 rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold text-on-accent hover:bg-accent-strong"
            >
              + Empresa ou cliente
            </Link>
          )}
        </div>

        {empresas.length === 0 ? (
          <div className="cartao-vidro mt-6 flex flex-col items-center gap-3 px-5 py-10 text-center">
            <p className="text-sm text-neutral-400">Nenhuma empresa cadastrada ainda.</p>
            {!acesso.restrito && (
              <Link
                href="/contas"
                className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-strong"
              >
                Cadastrar a primeira
              </Link>
            )}
          </div>
        ) : (
          <>
            <PrecisaDeVoce empresas={empresas} />
            {comConta.length > 0 && (
              <>
                <div className="mt-8 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <h2 className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">Suas contas</h2>
                  {saldoLidoEm && (
                    <p className="text-xs text-neutral-500">
                      <SaldoEmDia lidoEm={saldoLidoEm} />
                    </p>
                  )}
                </div>
                <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
                  {comConta.map((empresa) => (
                    <CardEmpresa key={empresa.id} empresa={empresa} nomeMes={nomeMes} />
                  ))}
                </div>
              </>
            )}
            {semConta.length > 0 && (
              <p className="mt-5 text-[13px] text-neutral-500">
                Sem conta de anúncio: {juntarNomes(semConta.map((e) => e.nome))}.{" "}
                {!acesso.restrito && (
                  <Link href="/contas" className="font-semibold text-accent-strong">
                    Associar ›
                  </Link>
                )}
              </p>
            )}
          </>
        )}

      </main>
    </>
  );
}

type AlertaEmpresa = { texto: string; cor: string; Icone: typeof WarningCircle };

function alertasDaEmpresa(empresa: EmpresaInicio): AlertaEmpresa[] {
  const alertas: AlertaEmpresa[] = [];
  if (empresa.boostsComErro > 0) {
    alertas.push({
      texto: `${empresa.boostsComErro} boost${empresa.boostsComErro > 1 ? "s" : ""} com erro`,
      cor: "bg-danger/15 text-danger",
      Icone: WarningCircle,
    });
  }
  if (empresa.campanhasSemSaldo > 0) {
    alertas.push({
      texto: `${empresa.campanhasSemSaldo} campanha${empresa.campanhasSemSaldo > 1 ? "s" : ""} parada${empresa.campanhasSemSaldo > 1 ? "s" : ""} sem saldo`,
      cor: "bg-danger/15 text-danger",
      Icone: WarningCircle,
    });
  }
  if (empresa.saldoAcabando > 0) {
    alertas.push({
      texto: `${empresa.saldoAcabando} ${empresa.saldoAcabando > 1 ? "contas" : "conta"} com saldo acabando`,
      cor: "bg-amber-500/15 text-warn",
      Icone: WarningCircle,
    });
  }
  return alertas;
}

function CardEmpresa({ empresa, nomeMes }: { empresa: EmpresaInicio; nomeMes: string }) {
  const Icone = empresa.tipo === "franquia" ? Buildings : Storefront;

  return (
    <Link
      prefetch={false}
      href={empresa.href}
      className="cartao-vidro group flex flex-col gap-4 p-5 transition hover:border-accent/40"
    >
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] text-neutral-300">
          <Icone size={20} weight="fill" />
        </div>
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold text-neutral-100">{empresa.nome}</h2>
          <p className="text-xs text-neutral-500">
            {empresa.tipo === "franquia" ? "Franquia" : "Empresa individual"} · {empresa.contas}{" "}
            {empresa.tipo === "franquia" ? (empresa.contas === 1 ? "unidade" : "unidades") : empresa.contas === 1 ? "conta" : "contas"}
          </p>
        </div>
        <ArrowRight size={18} className="ml-auto shrink-0 text-neutral-600 transition group-hover:text-accent-strong" />
      </div>

      <div className="grid grid-cols-3 gap-3">
        <Numero rotulo="Campanhas no ar" valor={String(empresa.campanhasNoAr)} />
        <Numero
          rotulo={`Gasto em ${nomeMes}`}
          valor={empresa.gastoMesCentavos !== null ? formatoReal.format(empresa.gastoMesCentavos / 100) : "—"}
        />
        <Numero
          rotulo="Boosts no ar"
          valor={String(empresa.boostsNoAr)}
          icone={<Lightning size={12} weight="fill" className="text-ok" />}
        />
      </div>
      {empresa.contasSemDados > 0 && (
        <p className="text-xs text-neutral-500">
          {empresa.contasSemDados} {empresa.contasSemDados > 1 ? "contas" : "conta"} aguardando dados
        </p>
      )}
    </Link>
  );
}

function Numero({ rotulo, valor, icone }: { rotulo: string; valor: string; icone?: React.ReactNode }) {
  return (
    <div>
      <p className="flex items-center gap-1 text-[10.5px] font-medium uppercase tracking-wide text-neutral-500">
        {icone}
        {rotulo}
      </p>
      <p className="mt-0.5 text-lg font-bold leading-tight text-neutral-100">{valor}</p>
    </div>
  );
}

/** O que pede atenção em todas as contas, no topo do Início (só com o que ele já carrega). */
function PrecisaDeVoce({ empresas }: { empresas: EmpresaInicio[] }) {
  const pendencias = empresas
    .map((e) => ({ empresa: e, alertas: alertasDaEmpresa(e) }))
    .filter((p) => p.alertas.length > 0);

  return (
    <section className="mt-6" aria-labelledby="precisa">
      <h2 id="precisa" className={`font-display text-xl font-bold ${pendencias.length ? "text-neutral-100" : "text-ok"}`}>
        {pendencias.length === 0
          ? "Tudo certo por hoje"
          : `${pendencias.length} ${pendencias.length === 1 ? "conta precisa" : "contas precisam"} de você`}
      </h2>
      {pendencias.length === 0 ? (
        <p className="mt-1 text-sm text-neutral-400">Nenhuma conta pede atenção agora.</p>
      ) : (
        <ul className="cartao-vidro mt-3 divide-y divide-white/5 overflow-hidden">
          {pendencias.map(({ empresa, alertas }) => (
            <li key={empresa.id}>
              <Link prefetch={false} href={empresa.href} className="flex items-center gap-3 px-4 py-3 hover:bg-white/[0.04]">
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold text-neutral-100">{empresa.nome}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {alertas.map((a) => (
                      <span key={a.texto} className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${a.cor}`}>
                        <a.Icone size={12} weight="fill" />
                        {a.texto}
                      </span>
                    ))}
                  </div>
                </div>
                <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.06] px-3.5 py-1.5 text-[13px] font-semibold text-neutral-100">
                  Abrir
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
