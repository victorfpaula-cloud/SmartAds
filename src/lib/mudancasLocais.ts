/** O que a pessoa salvou em cada item, e o que o servidor dizia (`lido`) naquela hora. */
export type Mudancas<T> = Record<string, { lido: string; campos: Partial<T> }>;

/** Tira as mudanças de quem o servidor já respondeu com outro valor: dali em diante, ele manda. Sem nada
 * vencido, devolve o mesmo objeto. */
export function tirarVencidas<T>(mudancas: Mudancas<T>, lidos: Record<string, T>): Mudancas<T> {
  const valem = Object.entries(mudancas).filter(([id, m]) => m.lido === JSON.stringify(lidos[id]));
  return valem.length === Object.keys(mudancas).length ? mudancas : Object.fromEntries(valem);
}

export function anotarMudanca<T>(mudancas: Mudancas<T>, lidos: Record<string, T>, id: string, campos: Partial<T>): Mudancas<T> {
  return { ...mudancas, [id]: { lido: JSON.stringify(lidos[id]), campos: { ...mudancas[id]?.campos, ...campos } } };
}
