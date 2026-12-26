"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { aoTrocarDeConta } from "@/lib/barras";

/** Feedback imediato ao tocar num link: uma barra fina corre no topo e o botão tocado fica mais
 * apagado até a página nova chegar. Sem isso, páginas que demoram a carregar davam a impressão de
 * que o toque não funcionou. Escuta os cliques em qualquer link interno (não precisa mexer em cada
 * botão) e termina quando o endereço muda. */
export default function FeedbackDeNavegacao() {
  const caminho = usePathname();
  const busca = useSearchParams()?.toString() ?? "";
  const [fase, setFase] = useState<"parado" | "indo" | "fim">("parado");
  const tocado = useRef<HTMLElement | null>(null);
  const limite = useRef<ReturnType<typeof setTimeout> | null>(null);

  function limpar() {
    tocado.current?.removeAttribute("data-nav-pendente");
    tocado.current = null;
    if (limite.current) clearTimeout(limite.current);
    limite.current = null;
  }

  // Tela aberta por um toque começa no topo já na espera: o Next só rola quando a página chega. No "voltar"
  // ninguém tocou em link, e a lista fica onde estava.
  useLayoutEffect(() => {
    const link = tocado.current as HTMLAnchorElement | null;
    if (link && !window.location.hash && new URL(link.href).pathname === caminho) window.scrollTo(0, 0);
  }, [caminho]);

  // O endereço mudou: a página nova chegou.
  useEffect(() => {
    limpar();
    setFase((f) => (f === "indo" ? "fim" : f));
    const t = setTimeout(() => setFase("parado"), 350);
    return () => clearTimeout(t);
  }, [caminho, busca]);

  useEffect(() => {
    function aoClicar(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
      const destino = new URL(link.href, window.location.href);
      if (destino.origin !== window.location.origin) return;
      // Mesma página (ou só âncora): não vai carregar nada.
      if (destino.pathname === window.location.pathname && destino.search === window.location.search) return;
      if (destino.pathname === "/api/ambiente" && aoTrocarDeConta(destino.searchParams)) {
        // Sair de uma conta recarrega o app. O navegador reaproveita por uns segundos as páginas que já
        // abriu: numa troca rápida, a tela mostrava uma conta e a página seguinte abria a outra.
        e.preventDefault();
        window.location.assign(destino.href);
      }

      limpar();
      link.setAttribute("data-nav-pendente", "");
      tocado.current = link;
      setFase("indo");
      // Se a navegação não terminar (erro, download), solta o aviso depois de um tempo.
      limite.current = setTimeout(() => {
        limpar();
        setFase("parado");
      }, 20000);
    }
    document.addEventListener("click", aoClicar, true);
    return () => {
      document.removeEventListener("click", aoClicar, true);
      limpar();
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 z-[60] h-[3px] overflow-hidden"
      style={{ top: "env(safe-area-inset-top)", opacity: fase === "parado" ? 0 : 1, transition: "opacity .3s" }}
    >
      <div
        className="h-full bg-accent-strong shadow-[0_0_8px_rgb(var(--accent))]"
        style={{
          width: fase === "parado" ? "0%" : fase === "fim" ? "100%" : "85%",
          transition: fase === "indo" ? "width 8s cubic-bezier(0.1, 0.7, 0.2, 1)" : fase === "fim" ? "width .2s ease-out" : "none",
        }}
      />
    </div>
  );
}
