import Link from "next/link";
import type { Alerta } from "@/lib/alertas";
import { juntarAvisos } from "@/lib/avisos";
import BotaoDoAviso from "@/components/BotaoDoAviso";

const COR_PONTO: Record<Alerta["severidade"], string> = { critico: "bg-danger", atencao: "bg-warn", info: "bg-neutral-500" };
const NA_TELA = 6;

/** "N coisas precisam de você": um aviso por assunto (ver juntarAvisos), com o botão que resolve. Os alertas
 * já vêm prontos do que o app guarda (nunca chama a Meta). */
export default function FilaDeAlertas({
  alertas,
  verTodos = false,
  soMinha = false,
}: {
  alertas: Alerta[];
  /** Franquia: a tela de Alertas também mostra o que é só para ficar de olho. */
  verTodos?: boolean;
  /** Já estamos dentro da unidade (ou da conta única): o assunto vem na frente, sem repetir o nome dela. */
  soMinha?: boolean;
}) {
  const avisos = juntarAvisos(alertas.filter((a) => a.severidade !== "info"));
  return (
    <section aria-labelledby="precisa">
      <h2 id="precisa" className={`font-display text-xl font-bold ${avisos.length ? "text-neutral-100" : "text-ok"}`}>
        {avisos.length === 0 ? "Tudo certo por hoje" : `${avisos.length} ${avisos.length === 1 ? "coisa precisa" : "coisas precisam"} de você`}
      </h2>
      {avisos.length === 0 ? (
        <p className="mt-1 text-sm text-neutral-400">Nada precisa de você agora.</p>
      ) : (
        <ul className="cartao-vidro mt-3 divide-y divide-white/5 overflow-hidden">
          {avisos.slice(0, verTodos ? NA_TELA : undefined).map((a) => (
            <li key={a.id} className="flex items-center gap-3 px-4 py-3">
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${COR_PONTO[a.severidade]}`} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className={`text-[15px] font-semibold text-neutral-100 ${soMinha ? "" : "truncate"}`}>{soMinha ? a.texto : a.titulo}</p>
                <p className={`text-[13px] text-neutral-400 ${soMinha ? "line-clamp-2" : "truncate"}`}>{soMinha ? a.alertas[0].detalhe : a.texto}</p>
              </div>
              <BotaoDoAviso aviso={a} />
            </li>
          ))}
        </ul>
      )}
      {verTodos && alertas.length > 0 && (
        <Link href="/estrategias/alertas" className="mt-2 inline-block py-1 text-[13px] font-semibold text-accent-strong">
          {avisos.length > NA_TELA ? `Ver os ${avisos.length} avisos` : "Ver detalhes"} ›
        </Link>
      )}
    </section>
  );
}
