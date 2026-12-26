/** Chama uma rota do app e nunca estoura: resposta de erro, resposta quebrada ou falta de internet voltam como
 * `erro`, com a frase pronta para a tela. Sem isso, a conexão caía no meio e o botão ficava em "Salvando…". */
export async function pedir<T = any>(
  url: string,
  metodo: "GET" | "POST" | "PATCH" | "DELETE" = "GET",
  corpo?: unknown
): Promise<{ dados: T; erro: null } | { dados: null; erro: string }> {
  try {
    const r = await fetch(url, {
      method: metodo,
      ...(corpo === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }),
    });
    const dados = await r.json().catch(() => ({}));
    return r.ok ? { dados, erro: null } : { dados: null, erro: dados?.erro || dados?.motivo || "Não consegui concluir. Tente de novo." };
  } catch {
    return { dados: null, erro: "Sem conexão. Tente de novo." };
  }
}
