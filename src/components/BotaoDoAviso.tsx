import Link from "next/link";
import type { Aviso } from "@/lib/avisos";

const FORMA = "shrink-0 rounded-full px-3.5 py-2 text-[13px] font-semibold";

/** O que resolve o aviso: pedir a recarga pelo WhatsApp (a mensagem abre pronta e nada é enviado sozinho)
 * ou a tela onde se mexe. */
export default function BotaoDoAviso({ aviso, rotulo = "Ver" }: { aviso: Pick<Aviso, "pedirRecarga" | "href" | "titulo">; rotulo?: string }) {
  if (aviso.pedirRecarga) {
    return (
      <a href={aviso.pedirRecarga} target="_blank" rel="noreferrer" aria-label={`Pedir recarga: ${aviso.titulo}`} className={`${FORMA} bg-accent text-on-accent hover:bg-accent-strong`}>
        Pedir recarga
      </a>
    );
  }
  return (
    <Link href={aviso.href} aria-label={`${rotulo}: ${aviso.titulo}`} className={`${FORMA} border border-white/10 bg-white/[0.06] text-neutral-100 hover:bg-white/10`}>
      {rotulo}
    </Link>
  );
}
