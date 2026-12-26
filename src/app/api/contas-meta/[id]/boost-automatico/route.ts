import { barrarGastoDeAgente } from "@/lib/agente/limite";
import { NextResponse, type NextRequest } from "next/server";
import { criarClienteAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const DURACOES_VALIDAS = [3, 5, 7];
const TIPOS = ["engajamento", "alcance", "ambos"];

/** Configuração do boost como está gravada. O modal carrega daqui, e os agentes (ver_boost) também. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { data, error } = await criarClienteAdmin()
    .from("smartads_contas_meta")
    .select(
      "boost_automatico_ativo, boost_automatico_publico_id, boost_automatico_orcamento_centavos, boost_automatico_duracao_dias, boost_tipo_entrega, boost_posts_por_dia, boost_posicionamento, boost_todos_os_posts"
    )
    .eq("id", id)
    .maybeSingle();
  if (error) return NextResponse.json({ erro: "Não consegui ler a configuração do boost." }, { status: 500 });
  return NextResponse.json({
    ativo: data?.boost_automatico_ativo ?? false,
    publicoId: data?.boost_automatico_publico_id ?? null,
    orcamentoCentavos: data?.boost_automatico_orcamento_centavos ?? null,
    duracaoDias: data?.boost_automatico_duracao_dias ?? 3,
    tipoEntrega: data?.boost_tipo_entrega ?? "engajamento",
    postsPorDia: data?.boost_posts_por_dia ?? 1,
    soFeed: data?.boost_posicionamento === "feed",
    todosOsPosts: data?.boost_todos_os_posts === true,
  });
}

/** Liga/desliga o boost automático de uma conta e grava público + orçamento diário + duração — ver
 * src/lib/automacao/boostAutomatico.ts pra lógica de disparo (cron diário). Vale igual pra conta de
 * franquia e de empresa individual — não tem distinção de tipo aqui. O que não vier no pedido fica como
 * está gravado: a chave rápida das telas manda só o ligado/desligado e não pode apagar o resto. */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const corpo = await request.json().catch(() => null);
  if (typeof corpo?.ativo !== "boolean") {
    return NextResponse.json({ erro: "Diga se o boost fica ligado ou desligado (ativo: true ou false)." }, { status: 400 });
  }
  const supabase = criarClienteAdmin();
  const { data: atual, error: erroLeitura } = await supabase
    .from("smartads_contas_meta")
    .select("boost_automatico_publico_id, boost_automatico_orcamento_centavos, boost_automatico_duracao_dias, boost_tipo_entrega, boost_posts_por_dia")
    .eq("id", id)
    .maybeSingle();
  if (erroLeitura) return NextResponse.json({ erro: erroLeitura.message }, { status: 500 });
  if (!atual) return NextResponse.json({ erro: "Conta não encontrada." }, { status: 404 });

  const ativo: boolean = corpo.ativo;
  const publicoId = corpo.publicoId === undefined ? atual.boost_automatico_publico_id : corpo.publicoId || null;
  const orcamentoCentavos: number | null =
    corpo.orcamentoCentavos === undefined ? atual.boost_automatico_orcamento_centavos : corpo.orcamentoCentavos === null ? null : Number(corpo.orcamentoCentavos);
  const tipoEntrega = TIPOS.includes(corpo.tipoEntrega) ? corpo.tipoEntrega : atual.boost_tipo_entrega ?? "engajamento";
  const posts = Number(corpo.postsPorDia);
  const postsPorDia = Number.isInteger(posts) && posts >= 1 && posts <= 10 ? posts : atual.boost_posts_por_dia ?? 1;
  const duracaoDias = DURACOES_VALIDAS.includes(Number(corpo.duracaoDias)) ? Number(corpo.duracaoDias) : atual.boost_automatico_duracao_dias ?? 3;

  if (ativo && (!publicoId || !Number.isFinite(orcamentoCentavos) || (orcamentoCentavos ?? 0) <= 0)) {
    return NextResponse.json(
      { erro: "Pra ligar, selecione um público salvo e informe um orçamento diário maior que zero." },
      { status: 400 }
    );
  }

  // Agente de IA: o teto conta o gasto real do boost (2 campanhas no tipo "ambos", vários posts por
  // dia e a duração, que se sobrepõem). Só desligar não tem teto. Desligar mudando o valor (ou o que o
  // multiplica) tem: o que fica gravado "desligado" poderia ser religado depois na chave rápida.
  const mudaGasto = [corpo.orcamentoCentavos, corpo.tipoEntrega, corpo.postsPorDia, corpo.duracaoDias].some((v) => v != null);
  if (ativo || (mudaGasto && orcamentoCentavos !== null)) {
    const multiplicador = (tipoEntrega === "ambos" ? 2 : 1) * postsPorDia * duracaoDias;
    const barrado = barrarGastoDeAgente(request, corpo.orcamentoCentavos ?? orcamentoCentavos, "diario", multiplicador);
    if (barrado) return barrado;
  }

  const { error } = await supabase
    .from("smartads_contas_meta")
    .update({
      boost_automatico_ativo: ativo,
      boost_automatico_publico_id: publicoId,
      boost_automatico_orcamento_centavos: orcamentoCentavos,
      boost_automatico_duracao_dias: duracaoDias,
      boost_tipo_entrega: tipoEntrega,
      boost_posts_por_dia: postsPorDia,
      ...(typeof corpo.soFeed === "boolean" ? { boost_posicionamento: corpo.soFeed ? "feed" : null } : {}),
      ...(typeof corpo.todosOsPosts === "boolean" ? { boost_todos_os_posts: corpo.todosOsPosts } : {}),
    })
    .eq("id", id);

  if (error) {
    return NextResponse.json({ erro: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
