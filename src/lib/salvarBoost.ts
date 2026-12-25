import { pedir } from "@/lib/pedir";

/** Grava o boost de uma conta. O que não for mandado fica como está no servidor: a chave rápida das telas
 * manda só { ativo }, porque a tela pode estar aberta há horas, com um valor antigo. Devolve o motivo quando
 * não deu certo; null = salvo. */
export async function salvarBoost(contaId: string, mudancas: { ativo: boolean } & Record<string, unknown>): Promise<string | null> {
  return (await pedir(`/api/contas-meta/${contaId}/boost-automatico`, "PATCH", mudancas)).erro;
}
