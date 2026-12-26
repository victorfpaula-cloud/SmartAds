/** Grava o boost de uma conta. O que não for mandado fica como está no servidor: a chave rápida das telas
 * manda só { ativo }, porque a tela pode estar aberta há horas, com um valor antigo. Devolve o motivo quando
 * não deu certo; null = salvo. */
export async function salvarBoost(contaId: string, mudancas: { ativo: boolean } & Record<string, unknown>): Promise<string | null> {
  try {
    const r = await fetch(`/api/contas-meta/${contaId}/boost-automatico`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(mudancas),
    });
    if (r.ok) return null;
    const corpo = await r.json().catch(() => ({}));
    return corpo.erro || "Não consegui salvar. Tente de novo.";
  } catch {
    return "Sem conexão. Tente de novo.";
  }
}
