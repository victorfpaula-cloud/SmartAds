import Link from "next/link";
import type { Alerta } from "@/lib/alertas";

const COR_PONTO: Record<Alerta["severidade"], string> = { critico: "bg-danger", atencao: "bg-warn", info: "bg-neutral-500" };

/** "N coisas precisam de você": os alertas que pedem ação, cada um com o botão de resolver. Os
 * alertas já vêm prontos do que o app guarda (nunca chama a Meta). */
export default function FilaDeAlertas({ alertas }: { alertas: Alerta[] }) {
  const fila = alertas.filter((a) => a.severidade !== "info");
  const primeiros = fila.slice(0, 6);
  return (
    <section aria-labelledby="precisa">
      <h2 id="precisa" className={`font-display text-xl font-bold ${fila.length ? "text-neutral-100" : "text-ok"}`}>
        {fila.length === 0 ? "Tudo certo por hoje" : `${fila.length} ${fila.length === 1 ? "coisa precisa" : "coisas precisam"} de você`}
      </h2>
      {fila.length === 0 ? (
        <p className="mt-1 text-sm text-neutral-400">Nada precisa de você agora.</p>
      ) : (
        <ul className="cartao-vidro mt-3 divide-y divide-white/5 overflow-hidden">
          {primeiros.map((a) => (
            <li key={a.id} className="flex items-center gap-3 px-4 py-3">
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${COR_PONTO[a.severidade]}`} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold text-neutral-100">{a.titulo}</p>
                <p className="truncate text-xs text-neutral-400">
                  {a.unidade}
                  {a.detalhe ? ` · ${a.detalhe}` : ""}
                </p>
              </div>
              <Link
                href={a.href}
                className="shrink-0 rounded-full border border-white/10 bg-white/[0.06] px-3.5 py-1.5 text-[13px] font-semibold text-neutral-100 hover:bg-white/10"
              >
                Resolver
              </Link>
            </li>
          ))}
        </ul>
      )}
      {fila.length > primeiros.length && (
        <Link href="/estrategias/alertas" className="mt-2 inline-block text-[13px] font-semibold text-accent-strong">
          Ver todos os {fila.length} alertas ›
        </Link>
      )}
    </section>
  );
}
