import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { invalidarPrevisaoCemoa } from "@/lib/cemoa-previsao";
import { rodarPrevisaoCemoa } from "@/lib/previsao-motor";
import { guardarRodada, MODELO_RODADA } from "@/lib/previsao-store";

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
/** Os modelos saem a cada 6–12 h; sem sessão de operador, uma rodada por intervalo basta. */
const INTERVALO_PUBLICO_MS = 15 * 60_000;
let ultimaBoa = 0;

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

function cicloManaus() {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Manaus",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date())
      .map((parte) => [parte.type, parte.value]),
  );
  return `${p.year}${p.month}${p.day}${p.hour}`;
}

/** Fora da máquina do operador (Vercel): baixa ECMWF e ICON no Open-Meteo e grava a rodada no Supabase. */
async function rodarNaNuvem(): Promise<ResultadoRodada> {
  const inicio = Date.now();
  const rodada = await rodarPrevisaoCemoa();
  const segundos = (Date.now() - inicio) / 1000;
  if (rodada.municipiosProcessados === 0) {
    return {
      status: "falha",
      municipios_processados: 0,
      mensagem: `Não foi possível baixar ECMWF e ICON (${rodada.erros[0] ?? "sem resposta do Open-Meteo"}). A última rodada válida foi mantida.`,
    };
  }
  const ciclo = cicloManaus();
  const gravacao = await guardarRodada(
    { ciclo, modelo: MODELO_RODADA, municipiosProcessados: rodada.municipiosProcessados, dias: rodada.dias },
    "Painel de previsão (nuvem)",
  );
  invalidarPrevisaoCemoa();
  const parcial = rodada.municipiosProcessados < rodada.total ? ` (${rodada.municipiosProcessados}/${rodada.total} municípios)` : "";
  return {
    status: "sucesso",
    ciclo,
    municipios_processados: rodada.municipiosProcessados,
    tempo_segundos: segundos,
    mensagem: `Rodada concluída em ${segundos.toFixed(0)} s${parcial}.${gravacao.aviso ? ` ${gravacao.aviso}` : ""}`,
  };
}

async function rodarComPython(pasta: string) {
  try {
    return await executar(pasta, "py", ["-3", "rodar_previsao.py"]);
  } catch (falha) {
    if (falha instanceof Error && "code" in falha && falha.code === "ENOENT") {
      return executar(pasta, "python", ["rodar_previsao.py"]);
    }
    throw falha;
  }
}

async function rodar() {
  const pasta = process.env.VERCEL ? null : pastaBackend();
  if (!pasta) return rodarNaNuvem();
  // Computador sem Python, sem as bibliotecas ou com banco incompleto: o motor interno faz a mesma rodada.
  try {
    const resultado = await rodarComPython(pasta);
    if (resultado.status === "sucesso" || resultado.status === "aguardando_dados") return resultado;
    const interno = await rodarNaNuvem();
    return { ...interno, mensagem: `${interno.mensagem ?? ""} (Python indisponível: ${resultado.mensagem ?? "sem detalhe"})`.trim() };
  } catch (falha) {
    const interno = await rodarNaNuvem();
    const motivo = falha instanceof Error ? falha.message : "erro";
    return { ...interno, mensagem: `${interno.mensagem ?? ""} Rodou pelo motor interno porque o Python não funcionou (${motivo}).`.trim() };
  }
}

export async function POST() {
  const espera = ultimaBoa + INTERVALO_PUBLICO_MS - Date.now();
  if (espera > 0 && !(await getSession())) {
    return NextResponse.json(
      { status: "recente", mensagem: `A rodada acabou de ser feita. Tente de novo em ${Math.ceil(espera / 60_000)} min ou entre como operador.` },
      { status: 429 },
    );
  }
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
    if (ok) ultimaBoa = Date.now();
    return NextResponse.json(resultado, { status: ok ? 200 : 502 });
  } catch (falha) {
    const mensagem = falha instanceof Error ? falha.message : "Não foi possível rodar a previsão.";
    return NextResponse.json({ status: "falha", mensagem }, { status: 502 });
  } finally {
    emCurso = null;
  }
}
