"use client";

import { useEffect, useState } from "react";

type Escolha = "auto" | "claro" | "escuro";

const OPCOES: { valor: Escolha; rotulo: string }[] = [
  { valor: "auto", rotulo: "Automático" },
  { valor: "claro", rotulo: "Claro" },
  { valor: "escuro", rotulo: "Escuro" },
];

// Escolha do tema: "Automático" segue o iPhone (claro de dia, escuro à noite); Claro e Escuro
// fixam um dos dois. A escolha fica só neste aparelho (localStorage) e o script do layout a
// aplica antes da primeira pintura.
export default function SeletorTema() {
  const [escolha, setEscolha] = useState<Escolha>("auto");

  useEffect(() => {
    try {
      const guardado = localStorage.getItem("smartads-tema");
      if (guardado === "claro" || guardado === "escuro") setEscolha(guardado);
    } catch {
      /* sem armazenamento: fica no automático */
    }
  }, []);

  function escolher(v: Escolha) {
    setEscolha(v);
    // A barra de status do iPhone também precisa acompanhar a escolha manual.
    const cor = v === "claro" ? "#f4f6ff" : v === "escuro" ? "#0d1228" : null;
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
      const media = m.getAttribute("media") ?? "";
      if (cor) m.setAttribute("content", cor);
      else m.setAttribute("content", media.includes("light") ? "#f4f6ff" : "#0d1228");
    });
    try {
      if (v === "auto") {
        localStorage.removeItem("smartads-tema");
        document.documentElement.removeAttribute("data-tema");
      } else {
        localStorage.setItem("smartads-tema", v);
        document.documentElement.setAttribute("data-tema", v);
      }
    } catch {
      /* ignora: a troca vale só até recarregar */
    }
  }

  return (
    <div role="radiogroup" aria-label="Aparência" className="flex gap-1 rounded-2xl border border-white/10 bg-white/[0.04] p-1">
      {OPCOES.map((o) => (
        <button
          key={o.valor}
          type="button"
          role="radio"
          aria-checked={escolha === o.valor}
          onClick={() => escolher(o.valor)}
          className={`flex-1 rounded-xl px-3 py-2 text-sm font-semibold transition ${
            escolha === o.valor ? "pilula-ativa text-neutral-100" : "text-neutral-400 hover:text-neutral-200"
          }`}
        >
          {o.rotulo}
        </button>
      ))}
    </div>
  );
}
