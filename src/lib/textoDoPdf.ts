/** O texto como a letra do PDF (Helvetica) consegue escrever: só o alfabeto latino. Emoji viraria lixo e sai; o
 * travessão vira hífen, senão "—" (número que a Meta não mandou) deixava o cartão em branco. */
export const textoDoPdf = (t: string): string =>
  t
    .replace(/[–—]/g, "-")
    .replace(/[^\u0000-\u00FF]/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
