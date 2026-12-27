"use client";

import { useSyncExternalStore } from "react";

const mudou = new Set<() => void>();
/** Para o navegador que não deixa guardar nada (aba anônima): a escolha vale até fechar a página. */
const memoria = new Map<string, string>();

function assinar(avisar: () => void) {
  mudou.add(avisar);
  window.addEventListener("storage", avisar);
  return () => {
    mudou.delete(avisar);
    window.removeEventListener("storage", avisar);
  };
}

function ler(chave: string): string | null {
  try {
    return localStorage.getItem(chave) ?? memoria.get(chave) ?? null;
  } catch {
    return memoria.get(chave) ?? null;
  }
}

/** Uma escolha de ligado ou desligado guardada neste aparelho. */
export function usePreferencia(chave: string, padrao: boolean): [boolean, (ligada: boolean) => void] {
  const guardada = useSyncExternalStore(assinar, () => ler(chave), () => null);
  const trocar = (ligada: boolean) => {
    const valor = ligada ? "1" : "0";
    memoria.set(chave, valor);
    try {
      localStorage.setItem(chave, valor);
    } catch {
      // fica só na memória
    }
    mudou.forEach((avisar) => avisar());
  };
  return [guardada === null ? padrao : guardada === "1", trocar];
}
