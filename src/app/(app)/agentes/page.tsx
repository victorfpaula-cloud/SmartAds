import { redirect } from "next/navigation";
import Cabecalho from "@/components/Cabecalho";
import { lerAcesso } from "@/lib/acesso";
import PainelAgentes from "./PainelAgentes";

export const dynamic = "force-dynamic";

/** Chaves para agentes de IA usarem o app (API e MCP). Só para o administrador. */
export default async function AgentesPage() {
  const acesso = await lerAcesso();
  if (acesso.restrito) redirect("/");
  return (
    <>
      <Cabecalho ativo="/agentes" />
      <main className="mx-auto max-w-3xl px-4 py-6 pb-24 sm:px-6 sm:py-8 sm:pb-8">
        <h1 className="font-display text-3xl font-bold">Acesso para agentes</h1>
        <p className="mt-1 text-sm text-neutral-400">
          Chaves para um agente de IA usar o SmartAds sem abrir o navegador: consultar tudo e, com controle total, fazer o que você faz pelo app.
        </p>
        <PainelAgentes />
      </main>
    </>
  );
}
