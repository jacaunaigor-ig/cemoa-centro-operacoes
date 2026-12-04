"use client";

import { AirQualityStrip } from "@/components/alerts/AirQualityStrip";
import type { AlertType } from "@/lib/alert-types";
import type { AirFilter, AirQualityPayload } from "@/lib/types";

export function ProductMonitorStrip({
  tipo,
  air,
  airFilter,
  loadingAir,
  className,
  onAirFilter,
  modo24h,
  podeVer24h,
  onModo,
}: {
  tipo: AlertType;
  air: AirQualityPayload | null;
  airFilter: AirFilter;
  loadingAir: boolean;
  className?: string;
  onAirFilter: (next: AirFilter) => void;
  modo24h?: boolean;
  podeVer24h?: boolean;
  onModo?: (modo24h: boolean) => void;
}) {
  if (tipo !== "INCENDIO") return null;
  return (
    <AirQualityStrip
      className={className}
      air={air}
      loading={loadingAir}
      filter={airFilter}
      onFilter={onAirFilter}
      modo24h={modo24h}
      podeVer24h={podeVer24h}
      onModo={onModo}
    />
  );
}
