"use client";

import { useRef, useState } from "react";
import CampoDeValor, { paraCampo } from "@/components/CampoDeValor";
import Janela from "@/components/Janela";
import { reais } from "@/lib/campanhasExibicao";
import { reaisDigitadosParaCentavos } from "@/lib/valorEmReais";
import type { CampanhaDaLista } from "@/lib/listaDeCampanhas";

const RAPIDOS = {
  diario: { passo: 500, valores: [1000, 1500, 2000, 3000, 5000] },
  vitalicio: { passo: 5000, valores: [10000, 20000, 30000, 50000, 100000] },
};
/** Acima disto (por dia) o botão pede um segundo toque: pega o "500" digitado no lugar de "50". */
const PEDE_CONFIRMACAO = { diario: 10000, vitalicio: 200000 };
/** Dois toques seguidos no mesmo lugar são um só: não valem como quem parou para conferir. */
const TOQUE_DUPLO_MS = 600;

type Salvar = (conjuntoId: string, tipo: "diario" | "vitalicio", valorCentavos: number) => Promise<string | null>;

/** Mudar o valor de uma campanha: toque num valor pronto, some ou tire de 5 em 5, ou digite. */
export default function JanelaOrcamento({
  campanha,
  atualizando,
  onFechar,
  onSalvar,
}: {
  campanha: CampanhaDaLista;
  /** A leitura ao vivo da Meta ainda está a caminho. */
  atualizando: boolean;
  onFechar: () => void;
  /** Devolve a mensagem de erro, ou null quando a Meta aceitou. */
  onSalvar: Salvar;
}) {
  const [salvando, setSalvando] = useState(false);
  const tipo = campanha.orcamentoDiarioCentavos ? "diario" : "vitalicio";
  const atual = campanha.orcamentoDiarioCentavos || campanha.orcamentoVitalicioCentavos || null;
  const porQuanto = tipo === "diario" ? "por dia" : "no total";
  // A lista guardada não sabe em quantos conjuntos o valor está dividido: só a leitura ao vivo diz.
  const semConferir = campanha.guardada === true && campanha.conjuntoId === undefined;
  // Sem saber o valor de hoje não dá pra saber se ele é por dia ou total: melhor não mudar às cegas.
  const conjuntoId = !atual || semConferir ? null : campanha.conjuntoId !== undefined ? campanha.conjuntoId : campanha.local?.meta_adset_id ?? null;

  return (
    <Janela
      titulo={!conjuntoId ? "Mudar o valor" : tipo === "diario" ? "Mudar o valor por dia" : "Mudar o valor total"}
      onFechar={onFechar}
      ocupada={salvando}
    >
      <p className="mt-1 text-sm text-neutral-400">
        {campanha.name}
        {atual ? ` · hoje ${reais(atual)} ${porQuanto}` : ""}
      </p>
      {conjuntoId ? (
        <Formulario tipo={tipo} atual={atual} salvando={salvando} aoMudarSalvando={setSalvando} onSalvar={(valor) => onSalvar(conjuntoId, tipo, valor)} />
      ) : (
        <p role="status" className="mt-4 text-sm text-neutral-300">
          {!semConferir
            ? "Esta campanha divide o valor entre conjuntos de anúncios. Para não mudar só uma parte, ajuste pelo Gerenciador de Anúncios."
            : atualizando
              ? "Conferindo o valor na Meta. Leva alguns segundos."
              : "Não consegui conferir o valor na Meta agora. Tente de novo daqui a pouco."}
        </p>
      )}
    </Janela>
  );
}

function Formulario({
  tipo,
  atual,
  salvando,
  aoMudarSalvando,
  onSalvar,
}: {
  tipo: "diario" | "vitalicio";
  atual: number | null;
  salvando: boolean;
  aoMudarSalvando: (salvando: boolean) => void;
  onSalvar: (valorCentavos: number) => Promise<string | null>;
}) {
  const [texto, setTexto] = useState(atual ? paraCampo(atual) : "");
  const [erro, setErro] = useState<string | null>(null);
  /** Valor alto que já teve o primeiro toque: o segundo salva. */
  const [conferindo, setConferindo] = useState<number | null>(null);
  const primeiroToque = useRef(0);

  const { passo, valores } = RAPIDOS[tipo];
  const porQuanto = tipo === "diario" ? "por dia" : "no total";
  const novo = texto.trim() ? reaisDigitadosParaCentavos(texto) : null;
  const valido = novo !== null && novo > 0;
  const mudou = valido && novo !== atual;
  const alto = valido && novo > PEDE_CONFIRMACAO[tipo] && novo > (atual ?? 0);

  async function salvar(evento: React.FormEvent) {
    evento.preventDefault();
    if (salvando || !valido || !mudou) return;
    if (alto && conferindo !== novo) {
      primeiroToque.current = Date.now();
      return setConferindo(novo);
    }
    if (alto && Date.now() - primeiroToque.current < TOQUE_DUPLO_MS) return;
    aoMudarSalvando(true);
    setErro(null);
    const falha = await onSalvar(novo);
    if (falha) {
      setErro(falha);
      aoMudarSalvando(false);
    }
  }

  return (
    <form onSubmit={salvar} className="mt-4 flex flex-col gap-4">
      <CampoDeValor
        texto={texto}
        onMudar={(novoTexto) => {
          setErro(null);
          setTexto(novoTexto);
        }}
        atual={atual}
        passo={passo}
        valores={valores}
        porQuanto={porQuanto}
        rotulo={`Novo valor ${porQuanto}, em reais`}
        desligado={salvando}
      />

      {erro && (
        <p role="alert" className="rounded-xl border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-sm text-danger">
          {erro}
        </p>
      )}
      {alto && !erro && (
        <p className="rounded-xl border border-amber-400/40 bg-amber-400/10 px-3.5 py-2.5 text-sm text-warn">
          São {reais(novo)} {porQuanto}. Confira o valor antes de salvar.
        </p>
      )}

      <button
        type="submit"
        disabled={salvando || !mudou}
        className="h-12 rounded-xl bg-accent px-4 text-[15px] font-semibold text-on-accent hover:bg-accent-strong disabled:opacity-40"
      >
        {salvando
          ? "Salvando na Meta…"
          : !mudou || !valido
            ? "Escolha outro valor"
            : alto && conferindo === novo
              ? `Sim, são ${reais(novo)} ${porQuanto}`
              : `Salvar ${reais(novo)} ${porQuanto}`}
      </button>
    </form>
  );
}
