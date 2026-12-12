import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** As sugestões por IA saíram do app. E-mails antigos ainda têm links de aprovar/rejeitar apontando
 * para cá (esta rota fica fora do login, por causa do token no link): em vez de um erro, mostra um aviso claro. */
function aviso() {
  const html = `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Função desativada</title>
<style>
body{font-family:-apple-system,sans-serif;background:#07080a;color:#f5f5f5;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px}
.cartao{max-width:420px;background:#111214;border:1px solid rgba(255,255,255,.1);border-radius:16px;padding:28px;text-align:center}
h1{font-size:18px;margin:0 0 12px}
p{font-size:14px;color:#a3a3a3;line-height:1.5}
</style></head>
<body><div class="cartao"><h1>Função desativada</h1><p>As sugestões automáticas não existem mais no SmartAds. Nenhuma ação foi aplicada.</p></div></body></html>`;
  return new NextResponse(html, { status: 410, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

export const GET = aviso;
export const POST = aviso;
