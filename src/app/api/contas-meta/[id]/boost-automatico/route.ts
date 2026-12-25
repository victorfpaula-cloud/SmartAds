import { barrarGastoDeAgente } from "@/lib/agente/limite";
import { NextResponse, type NextRequest } from "next/server";
import { criarClienteAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const DURACOES_VALIDAS = [3, 5, 7];
const TIPOS = ["engajamento", "alcance", "ambos"];

/** Configuração atual do boost da conta (tipo de entrega, posts por dia) — o modal carrega daqui. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { data, error } = await criarClienteAdmin()
    .from("smartads_contas_meta")
    .select("boost_tipo_entrega, boost_posts_por_dia, boost_posicionamento, boost_todos_os_posts")
    .eq("id", id)
    .maybeSingle();
  if (error) return NextResponse.json({ erro: "Não consegui ler a configuração do boost." }, { status: 500 });
  return NextResponse.json({ tipoEntrega: data?.boost_tipo_entrega ?? "engajamento", postsPorDia: data?.boost_posts_por_dia ?? 1, soFeed: data?.boost_posicionamento === "feed", todosOsPosts: data?.boost_todos_os_posts === true });
}

/** Liga/desliga o boost automático de uma conta e grava público + orçamento diário + duração — ver
 * src/lib/automacao/boostAutomatico.ts pra lógica de disparo (cron diário). Vale igual pra conta de
 * franquia e de empresa individual — não tem distinção de tipo aqui. */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const corpo = await request.json().catch(() => null);
  const ativo = Boolean(corpo?.ativo);
  const publicoId = corpo?.publicoId ?? null;
  const orcamentoCentavos = corpo?.orcamentoCentavos != null ? Number(corpo.orcamentoCentavos) : null;
  const tipoEntrega = TIPOS.includes(corpo?.tipoEntrega) ? corpo.tipoEntrega : "engajamento";
  const postsPorDia = Number.isInteger(Number(corpo?.postsPorDia)) && Number(corpo.postsPorDia) >= 1 && Number(corpo.postsPorDia) <= 10 ? Number(corpo.postsPorDia) : 1;
  const duracaoDias = DURACOES_VALIDAS.includes(Number(corpo?.duracaoDias)) ? Number(corpo.duracaoDias) : 3;

  if (ativo && (!publicoId || !Number.isFinite(orcamentoCentavos) || (orcamentoCentavos ?? 0) <= 0)) {
    return NextResponse.json(
      { erro: "Pra ligar, selecione um público salvo e informe um orçamento diário maior que zero." },
      { status: 400 }
    );
  }

  // Agente de IA: o teto conta o gasto real do boost (2 campanhas no tipo "ambos", vários posts por
  // dia e a duração, que se sobrepõem). Desligar o boost não tem teto.
  // Vale também com ativo=false: um valor gravado "desligado" poderia ser religado depois no toggle rápido.
  if (ativo || corpo?.orcamentoCentavos != null) {
    const multiplicador = (tipoEntrega === "ambos" ? 2 : 1) * postsPorDia * duracaoDias;
    const barrado = barrarGastoDeAgente(request, corpo?.orcamentoCentavos, "diario", multiplicador);
    if (barrado) return barrado;
  }

  const supabase = criarClienteAdmin();
  const { error } = await supabase
    .from("smartads_contas_meta")
    .update({
      boost_automatico_ativo: ativo,
      boost_automatico_publico_id: publicoId,
      boost_automatico_orcamento_centavos: orcamentoCentavos,
      boost_automatico_duracao_dias: duracaoDias,
      boost_tipo_entrega: tipoEntrega,
      boost_posts_por_dia: postsPorDia,
      // Só muda quando a tela manda (o toggle rápido da lista de unidades não manda e não pode apagar).
      ...(typeof corpo?.soFeed === "boolean" ? { boost_posicionamento: corpo.soFeed ? "feed" : null } : {}),
      ...(typeof corpo?.todosOsPosts === "boolean" ? { boost_todos_os_posts: corpo.todosOsPosts } : {}),
    })
    .eq("id", id);

  if (error) {
    return NextResponse.json({ erro: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
