/** "DB - Rio Preto" vira "Rio Preto": o prefixo só serve para quem vê a rede inteira. */
export const nomeCurto = (unidade: string): string => unidade.replace(/^DB\s*-\s*/i, "");

/** Abre o WhatsApp com o pedido de recarga escrito. Sem número: quem toca escolhe o contato e envia. */
export function linkPedirRecarga(unidade: string, jaAcabou: boolean): string {
  const mensagem = jaAcabou
    ? `Oi! O saldo dos anúncios de ${nomeCurto(unidade)} acabou e as campanhas pararam. Quando puder, faça a recarga para voltar a rodar. Qualquer dúvida, me chama!`
    : `Oi! O saldo dos anúncios de ${nomeCurto(unidade)} está acabando. Quando puder, faça a recarga para as campanhas não pararem. Qualquer dúvida, me chama!`;
  return `https://wa.me/?text=${encodeURIComponent(mensagem)}`;
}

/** A cobrança da conta de anúncios na Meta, onde se paga a recarga (Pix, cartão ou boleto). */
export const linkAdicionarSaldo = (adAccountId: string): string =>
  `https://www.facebook.com/ads/manager/account_settings/account_billing/?act=${adAccountId.replace(/^act_/, "")}`;
