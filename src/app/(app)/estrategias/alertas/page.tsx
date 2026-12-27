import Cabecalho from "@/components/Cabecalho";
import Link from "next/link";
import BotaoDoAviso from "@/components/BotaoDoAviso";
import FiltroDaTela from "@/components/FiltroDaTela";
import { lerFiltroDeQuem } from "@/lib/administradas";
import { exigirAmbiente } from "@/lib/ambiente";
import { gerarAlertas, gerarAlertasConexao, type SeveridadeAlerta } from "@/lib/alertas";
import { juntarAvisos, type Aviso } from "@/lib/avisos";
import { nomeCurto } from "@/lib/pedirRecarga";

export const dynamic = "force-dynamic";

const GRUPOS: Array<{ sev: SeveridadeAlerta; titulo: string; ponto: string }> = [
  { sev: "critico", titulo: "Urgente", ponto: "bg-danger" },
  { sev: "atencao", titulo: "Pede atenção", ponto: "bg-warn" },
  { sev: "info", titulo: "Para ficar de olho", ponto: "bg-neutral-500" },
];

export default async function AlertasPage() {
  const ambiente = await exigirAmbiente("franquia");
  const [doAmbiente, conexao, { mostra }] = await Promise.all([gerarAlertas(ambiente.id), gerarAlertasConexao(), lerFiltroDeQuem(ambiente.id)]);
  const avisos = juntarAvisos([...conexao, ...doAmbiente.filter((a) => a.contaId === null || mostra(a.contaId))]);

  return (
    <>
      <Cabecalho ativo="/estrategias" />
      <main className="mx-auto max-w-6xl px-4 py-6 pb-24 sm:px-6 sm:py-8 sm:pb-8">
        <h1 className="font-display text-2xl font-bold">Alertas · {ambiente.nome}</h1>
        <p className="mt-1 max-w-2xl text-sm text-neutral-400">Tudo que pede atenção na rede. O que for urgente também chega por e-mail de manhã.</p>
        <FiltroDaTela empresaId={ambiente.id} className="mt-4" />

        {avisos.length === 0 ? (
          <p className="cartao-vidro mt-6 px-5 py-8 text-center text-sm text-ok">Tudo em dia. Nenhum alerta agora.</p>
        ) : (
          GRUPOS.map((g) => {
            const lista = avisos.filter((a) => a.severidade === g.sev);
            if (lista.length === 0) return null;
            return (
              <section key={g.sev} className="mt-6" aria-labelledby={`alertas-${g.sev}`}>
                <h2 id={`alertas-${g.sev}`} className="flex items-center gap-2 text-[15px] font-semibold text-neutral-200">
                  <span className={`h-2.5 w-2.5 rounded-full ${g.ponto}`} aria-hidden="true" /> {g.titulo}
                </h2>
                <ul className="cartao-vidro mt-3 divide-y divide-white/5 overflow-hidden">
                  {lista.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2.5 px-4 py-3.5">
                      <Detalhes aviso={a} />
                      <span className="flex shrink-0 items-center gap-2">
                        {a.pedirRecarga && <BotaoDoAviso aviso={{ ...a, pedirRecarga: null }} rotulo="Abrir" />}
                        <BotaoDoAviso aviso={a} rotulo="Abrir" />
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })
        )}
      </main>
    </>
  );
}

/** O aviso com a explicação. Várias unidades: uma explicação só quando ela é a mesma, senão uma por nome. */
function Detalhes({ aviso }: { aviso: Aviso }) {
  const [primeiro] = aviso.alertas;
  const variasUnidades = new Set(aviso.alertas.map((x) => x.unidade)).size > 1;
  const mesma = aviso.alertas.every((x) => x.detalhe === primeiro.detalhe);
  return (
    <div className="min-w-0 flex-1 basis-60">
      <p className="text-[15px] font-semibold text-neutral-100">{aviso.titulo}</p>
      {!variasUnidades && <p className="text-[13px] text-neutral-200">{aviso.texto}</p>}
      {(mesma || !variasUnidades) && <p className="mt-0.5 text-[13px] text-neutral-400">{primeiro.detalhe}</p>}
      {variasUnidades && (
        <ul className={mesma ? "mt-1.5 flex flex-wrap gap-x-3 gap-y-1" : "mt-1.5 flex flex-col gap-1.5"}>
          {aviso.alertas.map((x) => (
            <li key={x.id} className="text-[13px] text-neutral-400">
              <Link href={x.href} className="font-semibold text-neutral-200 underline-offset-2 hover:underline">
                {nomeCurto(x.unidade)}
              </Link>
              {!mesma && `: ${x.detalhe}`}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
