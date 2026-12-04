import { decretoReconhecido, decretos2026Do, esferaTexto, vigenciaDecreto, type EventoDecreto } from "@/lib/decretos";
import { hydroTodayIso } from "@/lib/hydro-series";
import { cn } from "@/lib/utils";

const dataBr = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "—");

/** Decretos de 2026 do município (COP + reconhecimento estadual/federal), do mais recente ao mais antigo. */
export function DecretosLista({
  codigo,
  evento,
  titulo = "Decretos de 2026",
  className,
}: {
  codigo: string;
  evento?: EventoDecreto;
  titulo?: string;
  className?: string;
}) {
  const decretos = decretos2026Do(codigo, evento);
  const hoje = hydroTodayIso();
  return (
    <div className={cn("text-[11px]", className)}>
      <p className="font-bold text-text">
        {titulo} · {decretos.length}
      </p>
      {decretos.length === 0 ? (
        <p className="text-text-mute">Nenhum decreto registrado no COP.</p>
      ) : (
        <ul className="mt-1 grid gap-1">
          {decretos.map((d) => {
            const vig = vigenciaDecreto(d, hoje);
            return (
              <li key={`${d.cobrade}-${d.decretoMunicipal.dataPublicacao}-${d.decretoMunicipal.numero}`} className="rounded-md border border-border bg-panel-2 px-2 py-1">
                <span className="font-semibold text-text">{d.evento}</span>
                <span className="text-text-mute"> · decreto {d.decretoMunicipal.numero ?? "s/n"} · {dataBr(d.decretoMunicipal.dataPublicacao)}</span>
                <span className="block text-text-mute">
                  <b className={cn(decretoReconhecido(d) ? "text-risco-baixo" : "text-risco-alto")}>{esferaTexto(d)}</b>
                  {" · "}
                  {vig === "SEM DATA" ? "sem data de validade" : `${vig === "VENCIDO" ? "venceu" : "vale"} até ${dataBr(d.decretoMunicipal.validoAte)}${vig === "PRESTES A VENCER" ? " (prestes a vencer)" : ""}`}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
