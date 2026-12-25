"use client";

import { useRef, useState, type ReactNode } from "react";
import Janela from "@/components/Janela";

interface Pergunta {
  titulo: string;
  texto?: ReactNode;
  /** O que o botão faz: "Apagar", "Pausar", "Enviar". */
  botao: string;
  /** Apaga ou corta alguma coisa: botão vermelho. */
  perigo?: boolean;
}

/** "Tem certeza?" com a cara do app, no lugar da caixinha do navegador:
 *
 *   const { confirmar, janelaDeConfirmar } = useConfirmar();
 *   if (!(await confirmar({ titulo: "Apagar este evento?", botao: "Apagar", perigo: true }))) return;
 *
 * e {janelaDeConfirmar} em qualquer lugar da tela. */
export function useConfirmar() {
  const [pergunta, setPergunta] = useState<Pergunta | null>(null);
  const responder = useRef<(sim: boolean) => void>(() => {});

  function confirmar(nova: Pergunta): Promise<boolean> {
    responder.current(false); // uma pergunta por vez
    setPergunta(nova);
    return new Promise((ok) => {
      responder.current = ok;
    });
  }

  function fechar(sim: boolean) {
    setPergunta(null);
    responder.current(sim);
  }

  const janelaDeConfirmar = pergunta && (
    <Janela titulo={pergunta.titulo} onFechar={() => fechar(false)}>
      {pergunta.texto && <p className="mt-1 text-sm leading-relaxed text-neutral-300">{pergunta.texto}</p>}
      <div className="mt-5 grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => fechar(false)}
          className="h-12 rounded-xl border border-white/14 bg-white/[0.06] text-[15px] font-semibold text-neutral-200"
        >
          Cancelar
        </button>
        <button
          type="button"
          data-foco
          onClick={() => fechar(true)}
          className={`h-12 rounded-xl text-[15px] font-semibold ${
            pergunta.perigo ? "border border-danger/40 bg-danger/15 text-danger hover:bg-danger/25" : "bg-accent text-on-accent hover:bg-accent-strong"
          }`}
        >
          {pergunta.botao}
        </button>
      </div>
    </Janela>
  );

  return { confirmar, janelaDeConfirmar };
}
