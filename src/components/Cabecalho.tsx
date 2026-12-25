import { lerAmbiente } from "@/lib/ambiente";
import { lerAcesso } from "@/lib/acesso";
import { PAGINAS_GERAIS, permissoesDasBarras } from "@/lib/barras";
import Barras from "@/components/Barras";

/** Menu do topo. Dois modos, sem misturar: a visão geral (gerenciar as contas) e o ambiente de uma
 * franquia ou de uma conta única. Os parâmetros `rede`, `geralHref` e `empresa` ficam só por
 * compatibilidade com as telas antigas — quem decide o modo é o ambiente aberto (cookie) e a
 * página em que a pessoa está. Aqui só se lê o acesso e a conta aberta; o desenho está em Barras, que
 * também serve à tela de espera (ver BarrasDeEspera). */
export default async function Cabecalho({
  ativo,
  unidade,
}: {
  ativo: string;
  /** Dentro da página de uma unidade a barra vira a dela (Resumo, Boost, Campanhas, Posts,
   * Financeiro), como se fosse uma conta única. */
  unidade?: { id: string; nome: string };
  rede?: boolean;
  geralHref?: string;
  empresa?: { id: string; nome: string };
}) {
  const paginaGeral = PAGINAS_GERAIS.includes(ativo);
  const [acesso, ambiente] = await Promise.all([lerAcesso(), paginaGeral ? Promise.resolve(null) : lerAmbiente()]);
  return (
    <Barras
      lembrar
      paginaGeral={paginaGeral}
      unidadeId={unidade?.id}
      dados={{ ambiente, ...permissoesDasBarras(acesso) }}
    />
  );
}
