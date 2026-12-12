import Link from "next/link";
import { lerAcesso } from "@/lib/acesso";

/** "← Todas as contas": volta ao Início geral (os cartões das contas) de dentro de uma franquia ou
 * conta única. Só aparece para quem tem mais de uma empresa. */
export default async function VoltarParaContas() {
  const acesso = await lerAcesso();
  if (acesso.restrito && acesso.empresas.length <= 1) return null;
  return (
    <Link
      prefetch={false}
      href={`/api/ambiente?limpar=1&ir=${encodeURIComponent("/")}`}
      className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-neutral-400 hover:text-neutral-200"
    >
      ← Todas as contas
    </Link>
  );
}
