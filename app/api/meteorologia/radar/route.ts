import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

type Quadro = { time: number; path: string };

/** Quadros recentes do radar composto, para o recorte de Manaus. */
export async function GET() {
  try {
    const resposta = await fetch("https://api.rainviewer.com/public/weather-maps.json", {
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
    if (!resposta.ok) {
      return NextResponse.json({ error: "O radar não respondeu." }, { status: 502 });
    }
    const dados = (await resposta.json()) as {
      host?: string;
      radar?: { past?: Quadro[]; nowcast?: Quadro[] };
    };
    const host = dados.host ?? "";
    const observados = (dados.radar?.past ?? []).slice(-10);
    const previstos = (dados.radar?.nowcast ?? []).slice(0, 3);
    if (!host || !observados.length) {
      return NextResponse.json({ error: "Sem quadro de radar neste momento." }, { status: 502 });
    }
    return NextResponse.json(
      {
        host,
        quadros: [
          ...observados.map((quadro) => ({ em: quadro.time * 1000, path: quadro.path })),
          ...previstos.map((quadro) => ({ em: quadro.time * 1000, path: quadro.path, previsto: true })),
        ],
        geradoEm: Date.now(),
        fonte: "RainViewer",
      },
      { headers: { "Cache-Control": "private, max-age=60" } },
    );
  } catch {
    return NextResponse.json({ error: "Não foi possível ler o radar." }, { status: 502 });
  }
}
