import { receberAviso } from "@/lib/honorarios/aviso-pix";

export async function POST(req: Request, { params }: RouteContext<"/api/pix/sicredi/[segredo]">) {
  return receberAviso(req, (await params).segredo, "sicredi");
}
