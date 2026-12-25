import BarrasDeEspera from "@/components/BarrasDeEspera";
import Esqueleto from "@/components/Esqueleto";

/** Tela de espera de todas as páginas (usada pelos loading.tsx): as barras de cima e de baixo ficam no
 * lugar e só o miolo aparece como blocos cinza. */
export default function TelaCarregando() {
  return (
    <>
      <BarrasDeEspera />
      <main className="mx-auto max-w-6xl px-4 py-6 pb-24 sm:px-6 sm:py-8 sm:pb-8">
        <div aria-hidden="true" className="h-9 w-44 animate-pulse rounded-lg bg-white/[0.06] motion-reduce:animate-none" />
        <div aria-hidden="true" className="mt-2 h-4 w-72 max-w-full animate-pulse rounded bg-white/[0.04] motion-reduce:animate-none" />
        <div className="mt-6">
          <Esqueleto alturas={[96, 96, 240, 160]} telaCheia />
        </div>
      </main>
    </>
  );
}
