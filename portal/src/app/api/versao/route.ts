import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Versão publicada agora (o aparelho compara com a que carregou para oferecer "Atualizar"). */
export function GET() {
  return NextResponse.json({ versao: process.env.NEXT_PUBLIC_VERSAO_APP ?? "local" }, { headers: { "Cache-Control": "no-store" } });
}
