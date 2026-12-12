import Link from "next/link";
import { obterResumoPorUnidade, type UnidadeRedeResumo } from "@/lib/campanhasRede";
import { gerarAlertas, type Alerta } from "@/lib/alertas";
import { coletarFinanceiro } from "@/lib/financeiro/coletarFinanceiro";
import { ehUnidadeFora } from "@/lib/saudeRede";
import FilaDeAlertas from "@/components/FilaDeAlertas";

const formatoReal = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const reais = (centavos: number) => formatoReal.format(centavos / 100);

type Estado = "ok" | "espera" | "falha" | "off";

/** Como está o boost da unidade agora (só o que o app já guarda; nada de chamar a Meta). */
function estadoDoBoost(u: UnidadeRedeResumo): Estado {
  if (!u.boost.ativo) return "off";
  // Sem Instagram vinculado o boost não tem de onde tirar o post: conta como falha, não como espera.
  if (u.boost.falha || !u.boost.temInstagram) return "falha";
  return u.boost.noAr > 0 ? "ok" : "espera";
}

const ROTULO: Record<Estado, string> = { ok: "Turbinando", espera: "Aguardando post", falha: "Falhou", off: "Desligado" };
const COR_PILULA: Record<Estado, string> = {
  ok: "bg-ok/15 text-ok",
  espera: "bg-warn/15 text-warn",
  falha: "bg-danger/15 text-danger",
  off: "bg-white/10 text-neutral-400",
};
const COR_BARRA: Record<Estado, string> = { ok: "bg-ok", espera: "bg-warn", falha: "bg-danger", off: "bg-white/10" };

/** Início de uma franquia: o que precisa de você agora (com o botão de resolver), o boost de hoje
 * numa linha só e uma ficha por unidade. O resto (análise, financeiro...) vive nas outras abas. */
export default async function PainelEstrategias({ empresaId }: { empresaId: string }) {
  const [{ unidades }, alertas, financeiro] = await Promise.all([
    obterResumoPorUnidade({ apenasFranquia: false, empresaId }),
    gerarAlertas(empresaId).catch(() => [] as Alerta[]),
    coletarFinanceiro(empresaId).catch(() => []),
  ]);
  const saldoPorConta = new Map(financeiro.map((c) => [c.contaId, c.saldoDisponivelCentavos]));
  const lista = unidades.filter((u) => !ehUnidadeFora(u.clienteNome));

  const comBoost = lista.filter((u) => u.boost.ativo);
  const turbinando = comBoost.filter((u) => estadoDoBoost(u) === "ok").length;
  const porDia = comBoost.reduce((t, u) => t + (u.boost.orcamentoCentavos ?? 0), 0);

  return (
    <div className="flex flex-col gap-6">
      <FilaDeAlertas alertas={alertas} />

      {comBoost.length > 0 && (
        <Link href="/boost" className="cartao-vidro block px-4 py-3.5">
          <div className="flex items-center justify-between">
            <p className="text-[15px] font-semibold text-neutral-100">Boost de hoje</p>
            <span className="text-xs text-neutral-500">Ver tudo ›</span>
          </div>
          <div className="mt-3 flex gap-1.5" role="img" aria-label={`${turbinando} de ${comBoost.length} unidades turbinando`}>
            {comBoost.map((u) => (
              <span key={u.contaId} className={`h-2 flex-1 rounded-full ${COR_BARRA[estadoDoBoost(u)]}`} />
            ))}
          </div>
          <p className="mt-2 text-xs text-neutral-400">
            {turbinando} de {comBoost.length} turbinando · {reais(porDia)} por dia em andamento
          </p>
        </Link>
      )}

      <section aria-labelledby="unidades">
        <h2 id="unidades" className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
          Unidades
        </h2>
        {lista.length === 0 ? (
          <p className="cartao-vidro mt-3 px-5 py-6 text-sm text-neutral-400">Nenhuma unidade com conta de anúncio ainda.</p>
        ) : (
          <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {lista.map((u) => {
              const estado = estadoDoBoost(u);
              const saldo = saldoPorConta.get(u.contaId) ?? null;
              return (
                <li key={u.contaId}>
                  <Link href={`/unidade/${u.contaId}`} className="cartao-vidro block px-4 py-3.5 transition hover:border-accent/40">
                    <div className="flex items-center justify-between gap-3">
                      <p className="truncate text-base font-semibold text-neutral-100">{u.clienteNome}</p>
                      <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${COR_PILULA[estado]}`}>{ROTULO[estado]}</span>
                    </div>
                    <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-white/10 pt-3 text-sm">
                      <div>
                        <dt className="text-[11px] text-neutral-500">Boost</dt>
                        <dd className="font-semibold text-neutral-100">{u.boost.ativo && u.boost.orcamentoCentavos ? `${reais(u.boost.orcamentoCentavos)}/dia` : "—"}</dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-neutral-500">Saldo</dt>
                        <dd className={`font-semibold ${u.semSaldo ? "text-danger" : "text-neutral-100"}`}>{saldo === null ? "—" : reais(saldo)}</dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-neutral-500">No mês</dt>
                        <dd className="font-semibold text-neutral-100">{u.gastoMesCentavos === null ? "—" : reais(u.gastoMesCentavos)}</dd>
                      </div>
                    </dl>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
