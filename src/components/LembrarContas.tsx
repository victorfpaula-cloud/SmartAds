"use client";

import { useEffect } from "react";
import type { Ambiente } from "@/lib/ambiente";
import { lembrarContas, type PermissoesDasBarras } from "@/lib/barras";

/** Não desenha nada: no Início, guarda o nome e o tipo de cada conta para a tela de espera já abrir com
 * as barras da conta tocada. */
export default function LembrarContas({ contas, permissoes }: { contas: Ambiente[]; permissoes: PermissoesDasBarras }) {
  useEffect(() => lembrarContas(contas, permissoes), [contas, permissoes]);
  return null;
}
