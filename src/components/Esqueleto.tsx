/** Blocos cinza no lugar do que ainda está chegando. As alturas (em px) imitam o conteúdo de verdade,
 * para a tela não pular quando ele aparece. */
export default function Esqueleto({
  alturas,
  telaCheia = false,
}: {
  alturas: number[];
  /** Miolo da página: ocupa ao menos a altura da tela. Se fosse mais curto, o navegador guardava a rolagem
   * da tela anterior e a nova abria no meio (o Next só volta ao topo quando o começo está fora da vista). */
  telaCheia?: boolean;
}) {
  return (
    <div aria-busy="true" className={`flex flex-col gap-3 ${telaCheia ? "min-h-[100dvh]" : ""}`}>
      <span className="sr-only">Carregando…</span>
      {alturas.map((altura, i) => (
        <div key={i} aria-hidden="true" className="cartao-vidro animate-pulse motion-reduce:animate-none" style={{ height: altura }} />
      ))}
    </div>
  );
}
