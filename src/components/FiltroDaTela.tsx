import FiltroDeQuem from "@/components/FiltroDeQuem";
import { lerFiltroDeQuem } from "@/lib/administradas";

/** O filtro "Administradas por" pronto para uma tela da franquia. Não aparece em conta única nem para quem tem
 * acesso limitado. */
export default async function FiltroDaTela({ empresaId, className }: { empresaId: string | undefined; className?: string }) {
  const { quem, unidades } = await lerFiltroDeQuem(empresaId);
  return <FiltroDeQuem quem={quem} unidades={unidades} className={className} />;
}
