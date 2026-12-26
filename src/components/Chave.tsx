/** A chave de ligar e desligar. A área de toque tem 44 px mesmo com o desenho menor. */
export default function Chave({
  ligada,
  onTrocar,
  rotulo,
  ocupada = false,
}: {
  ligada: boolean;
  onTrocar: () => void;
  /** Para quem usa leitor de tela: "Boost de DB - Matão". */
  rotulo: string;
  ocupada?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligada}
      aria-label={rotulo}
      aria-busy={ocupada || undefined}
      disabled={ocupada}
      onClick={onTrocar}
      className="-my-1.5 flex h-11 w-14 shrink-0 items-center disabled:opacity-50"
    >
      <span
        className={`relative h-8 w-14 rounded-full transition motion-reduce:transition-none ${ligada ? "bg-accent" : "bg-white/20"}`}
      >
        <span
          className={`absolute left-1 top-1 h-6 w-6 rounded-full bg-on-accent shadow transition-transform motion-reduce:transition-none ${
            ligada ? "translate-x-6" : ""
          }`}
        />
      </span>
    </button>
  );
}
