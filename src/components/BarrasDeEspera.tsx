"use client";

import { usePathname } from "next/navigation";
import Barras, { Marca, MolduraTopo } from "@/components/Barras";
import { barrasLembradas, unidadeDoCaminho } from "@/lib/barras";

/** As barras enquanto a página nova carrega: as mesmas da última página, já com a aba tocada acesa.
 * Na primeira abertura do app ainda não há o que lembrar: fica a moldura vazia, no mesmo tamanho. */
export default function BarrasDeEspera() {
  const caminho = usePathname() ?? "/";
  const dados = barrasLembradas(caminho);
  if (caminho === "/login") return null;
  if (dados) return <Barras dados={dados} unidadeId={unidadeDoCaminho(caminho)} />;
  return (
    <>
      <MolduraTopo>
        <div className="flex h-10 items-center sm:h-9">
          <Marca />
        </div>
        <div className="hidden h-[55px] sm:block" />
      </MolduraTopo>
      <div
        aria-hidden="true"
        className="barra-vidro fixed inset-x-0 bottom-0 z-30 border-t sm:hidden"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 6px)" }}
      >
        <div className="h-[52px]" />
      </div>
    </>
  );
}
