import { useState } from "react";
import { anotarMudanca, tirarVencidas, type Mudancas } from "@/lib/mudancasLocais";

/** O que a pessoa acabou de salvar aparece na hora, por cima do que o servidor mandou, e só até ele mandar
 * outro valor. Sem isso, o que mudou depois em outro aparelho ficava escondido atrás da mudança antiga. */
export function useMudancasLocais<T extends object>(lidos: Record<string, T>) {
  const [mudancas, setMudancas] = useState<Mudancas<T>>({});
  const valem = tirarVencidas(mudancas, lidos);
  if (valem !== mudancas) setMudancas(valem);
  return {
    atual: (id: string): T => ({ ...lidos[id], ...valem[id]?.campos }),
    mudar: (id: string, campos: Partial<T>) => setMudancas((antes) => anotarMudanca(antes, lidos, id, campos)),
  };
}
