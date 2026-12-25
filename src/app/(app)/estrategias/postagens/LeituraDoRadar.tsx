"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { quandoFoi } from "@/lib/campanhasExibicao";
import { atualizarRadar, podeLerSozinha } from "./atualizarRadar";

/** "Posts lidos hoje às 09:00". A tela abre com a última leitura; se ela já passou de meia hora, busca a
 * nova por trás e troca só o que mudou, sem deixar ninguém esperando. */
export default function LeituraDoRadar({ lidoEm, velha }: { lidoEm: string | null; velha: boolean }) {
  const router = useRouter();
  const [estado, setEstado] = useState<"parado" | "lendo" | "falhou">("parado");

  useEffect(() => {
    if (!velha) return;
    // Já foi lido há pouco nesta aba (saiu no meio e voltou): só pega o que ficou guardado.
    if (!podeLerSozinha()) return router.refresh();
    let naTela = true;
    setEstado("lendo");
    atualizarRadar().then((r) => {
      if (!naTela) return;
      setEstado(r.ok ? "parado" : "falhou");
      if (r.ok) router.refresh();
    });
    return () => {
      naTela = false;
    };
  }, [velha, router]);

  return (
    <span role="status">
      {lidoEm ? (
        // "hoje"/"ontem" pode virar entre o servidor e o aparelho, perto da meia-noite.
        <span suppressHydrationWarning>Posts lidos {quandoFoi(lidoEm)}</span>
      ) : (
        "Posts ainda não lidos"
      )}
      {estado === "lendo" && " · atualizando…"}
      {estado === "falhou" && <span className="text-warn"> · não consegui atualizar agora</span>}
    </span>
  );
}
