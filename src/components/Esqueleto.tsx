/** Blocos cinza no lugar do que ainda está chegando. As alturas (em px) imitam o conteúdo de verdade,
 * para a tela não pular quando ele aparece. */
export default function Esqueleto({
  alturas,
  telaCheia = false,
}: {
  alturas: number[];
  /** Miolo da página: comprido como a lista mais longa. Se fosse mais curto, o navegador não tinha para onde
   * rolar: ao voltar para uma lista ela abria mais em cima, e a tela nova abria no meio (o Next só volta ao
   * topo quando o começo está fora da vista). */
  telaCheia?: boolean;
}) {
  const blocos = telaCheia ? [...alturas, ...alturas, ...alturas, ...alturas, ...alturas] : alturas;
  return (
    <div className={`flex flex-col gap-3 ${telaCheia ? "min-h-[500dvh]" : ""}`}>
      <span className="sr-only">Carregando…</span>
      {blocos.map((altura, i) => (
        <div key={i} aria-hidden="true" className="cartao-vidro animate-pulse motion-reduce:animate-none" style={{ height: altura }} />
      ))}
    </div>
  );
}
