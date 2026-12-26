"use client";

/** ok = pelo menos uma unidade foi lida agora. naoLidas = nomes das que continuam com a última leitura. */
export type ResultadoDoRadar = { ok: true; lidas: number; naoLidas: string[]; storiesComErro: string[] } | { ok: false };

const DE_NOVO_SOZINHA_MS = 10 * 60 * 1000;
let emAndamento: Promise<ResultadoDoRadar> | null = null;
let ultimaVez = 0;

/** Lê posts e stories de novo. O botão e a atualização da tela dividem o mesmo pedido: tocar em
 * "Atualizar agora" com a leitura já em andamento espera por ela em vez de começar outra. */
export function atualizarRadar(): Promise<ResultadoDoRadar> {
  if (!emAndamento) {
    ultimaVez = Date.now();
    emAndamento = pedir().finally(() => {
      emAndamento = null;
    });
  }
  return emAndamento;
}

async function pedir(): Promise<ResultadoDoRadar> {
  try {
    const r = await fetch("/api/estrategias/postagens/atualizar", { method: "POST" });
    if (!r.ok) return { ok: false };
    const c = await r.json();
    if (!c.lidas && c.naoLidas?.length) return { ok: false }; // o Instagram não respondeu para nenhuma
    return { ok: true, lidas: c.lidas ?? 0, naoLidas: c.naoLidas ?? [], storiesComErro: c.contasComErro ?? [] };
  } catch {
    return { ok: false };
  }
}

/** A tela só insiste sozinha de 10 em 10 minutos (ou entra na leitura que já está em andamento). */
export const podeLerSozinha = (): boolean => emAndamento !== null || Date.now() - ultimaVez > DE_NOVO_SOZINHA_MS;
