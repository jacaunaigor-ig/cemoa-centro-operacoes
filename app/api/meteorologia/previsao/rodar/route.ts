import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

type ResultadoRodada = {
  status?: string;
  mensagem?: string;
  ciclo?: string;
  municipios_processados?: number;
  tempo_segundos?: number;
};

let emCurso: Promise<ResultadoRodada> | null = null;

function pastaBackend() {
  const candidatos = [
    process.env.CEMOA_BACKEND?.trim() ?? "",
    path.join(process.cwd(), "previsao", "backend"),
    path.join(process.cwd(), "..", "cemoa-plataforma", "backend"),
    path.join(process.cwd(), "cemoa-plataforma", "backend"),
  ];
  return candidatos.find((pasta) => pasta && fs.existsSync(path.join(pasta, "rodar_previsao.py"))) ?? null;
}

function executar(pasta: string, comando: string, args: string[]) {
  return new Promise<ResultadoRodada>((resolve, reject) => {
    const processo = spawn(comando, args, { cwd: pasta, windowsHide: true });
    let saida = "";
    let erro = "";
    const limite = setTimeout(() => {
      processo.kill();
      reject(new Error("A rodada passou de 4 minutos."));
    }, 4 * 60_000);
    processo.stdout.on("data", (parte) => {
      saida += String(parte);
    });
    processo.stderr.on("data", (parte) => {
      erro += String(parte);
    });
    processo.on("error", (falha) => {
      clearTimeout(limite);
      reject(falha);
    });
    processo.on("close", (codigo) => {
      clearTimeout(limite);
      const linha = saida
        .split(/\r?\n/)
        .map((item) => item.trim())
        .filter((item) => item.startsWith("{"))
        .at(-1);
      if (linha) {
        try {
          resolve(JSON.parse(linha) as ResultadoRodada);
          return;
        } catch {
          /* a saída não veio em JSON */
        }
      }
      if (/ModuleNotFoundError|No module named/i.test(erro)) {
        reject(new Error("Faltam bibliotecas do Python. No terminal, rode: py -3 -m pip install -r previsao/backend/requirements.txt"));
        return;
      }
      reject(new Error(erro.trim().slice(-400) || `A rodada encerrou com código ${codigo ?? "desconhecido"}.`));
    });
  });
}

async function rodar() {
  const pasta = pastaBackend();
  if (!pasta) throw new Error("A rotina do ECMWF e do ICON não está nesta máquina.");
  try {
    return await executar(pasta, "py", ["-3", "rodar_previsao.py"]);
  } catch (falha) {
    if (falha instanceof Error && "code" in falha && falha.code === "ENOENT") {
      return executar(pasta, "python", ["rodar_previsao.py"]);
    }
    throw falha;
  }
}

export async function POST() {
  if (emCurso) {
    return NextResponse.json(
      { status: "ocupado", mensagem: "ECMWF e ICON já estão rodando." },
      { status: 409 },
    );
  }
  emCurso = rodar();
  try {
    const resultado = await emCurso;
    const ok = resultado.status === "sucesso";
    return NextResponse.json(resultado, { status: ok ? 200 : 502 });
  } catch (falha) {
    const mensagem = falha instanceof Error ? falha.message : "Não foi possível rodar a previsão.";
    return NextResponse.json({ status: "falha", mensagem }, { status: 502 });
  } finally {
    emCurso = null;
  }
}
