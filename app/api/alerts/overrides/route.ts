import { NextResponse } from "next/server";
import { ALERT_TYPES, parseAlertType, productOf, type AlertType } from "@/lib/alert-types";
import {
  clearOverrides,
  getOverride,
  getOverrides,
  marcarNaoGravado,
  mergeOverrides,
  removeOverrides,
  replaceOverrides,
  serializeOverrides,
} from "@/lib/overrides";
import { invalidate } from "@/lib/cache";
import { requireAdmin } from "@/lib/auth";
import { withOperatorRole } from "@/lib/equipe";
import { parseAlertTtlMs } from "@/lib/alert-duration";
import { linhasDeAuditoria } from "@/lib/classification-audit";
import {
  appendClassificationAudit,
  deleteRemoteAlertOverrideIds,
  deleteRemoteAlertOverrides,
  upsertRemoteAlertOverrides,
} from "@/lib/supabase-ops";

export const dynamic = "force-dynamic";

function parseTipo(value: unknown): AlertType {
  return parseAlertType(typeof value === "string" ? value : null);
}

export function GET(request: Request) {
  const url = new URL(request.url);
  const tipo = parseAlertType(url.searchParams.get("tipo"));
  return NextResponse.json({ tipo, overrides: getOverrides(tipo), all: serializeOverrides() });
}

export async function POST(request: Request) {
  const gate = await requireAdmin(request);
  if (!gate.ok) return gate.response;
  try {
    const body = (await request.json()) as {
      tipo?: string;
      updates?: Record<string, unknown>;
      remove?: unknown;
      replace?: boolean;
      source?: string;
      ttlMs?: unknown;
    };
    const tipo = parseTipo(body.tipo);
    const product = productOf(tipo);
    const raw = body.updates ?? {};
    const updates: Record<string, string> = {};
    for (const [id, value] of Object.entries(raw)) {
      if (typeof value === "string" && product.levels.includes(value)) updates[id] = value;
    }
    const remove = Array.isArray(body.remove)
      ? body.remove.filter((id): id is string => typeof id === "string")
      : [];
    const who = withOperatorRole(gate.user);
    const ttlMs = parseAlertTtlMs(body.ttlMs);
    const meta = { issuedBy: who.name, issuedById: who.id, ttlMs };
    const removidosNaTroca = body.replace
      ? Object.keys(getOverrides(tipo)).filter((id) => !(id in updates))
      : [];
    const previousById: Record<string, string | undefined> = {};
    for (const id of [...Object.keys(updates), ...remove]) previousById[id] = getOverride(id, tipo);
    if (body.replace) replaceOverrides(tipo, updates, Date.now(), meta);
    else if (Object.keys(updates).length) mergeOverrides(tipo, updates, Date.now(), meta);
    if (remove.length) removeOverrides(tipo, remove);
    const apagar = [...new Set([...remove, ...removidosNaTroca])];
    const [gravou, apagou] = await Promise.all([
      upsertRemoteAlertOverrides(tipo, updates, Date.now(), meta, previousById),
      deleteRemoteAlertOverrideIds(tipo, apagar),
    ]);
    if (!gravou) marcarNaoGravado(tipo, Object.keys(updates));
    if (!apagou) marcarNaoGravado(tipo, apagar);
    const sincronizado = gravou && apagou;
    const source =
      typeof body.source === "string" && body.source.trim()
        ? body.source.trim()
        : body.replace
          ? "lote"
          : "clique";
    await appendClassificationAudit(
      linhasDeAuditoria({
        tipo,
        updates,
        remove,
        previous: previousById,
        issuedBy: who.name,
        source,
      }),
    );
    invalidate(`alerts:${tipo}`);
    invalidate("alerts");
    return NextResponse.json({
      ok: true,
      sincronizado,
      aviso: sincronizado ? null : "Classificação aplicada neste servidor, mas não gravada no banco. Outras telas podem não ver.",
      tipo,
      overrides: getOverrides(tipo),
    });
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const gate = await requireAdmin(request);
  if (!gate.ok) return gate.response;
  const url = new URL(request.url);
  const tipoRaw = url.searchParams.get("tipo");
  const tipo = tipoRaw ? parseAlertType(tipoRaw) : undefined;
  const who = withOperatorRole(gate.user);
  const tipos = tipo ? [tipo] : [...ALERT_TYPES];
  const limpeza = tipos.flatMap((item) =>
    linhasDeAuditoria({
      tipo: item,
      updates: {},
      remove: Object.keys(getOverrides(item)),
      previous: getOverrides(item),
      issuedBy: who.name,
      source: "limpar",
    }),
  );
  await appendClassificationAudit(limpeza);
  clearOverrides(tipo);
  const sincronizado = await deleteRemoteAlertOverrides(tipo);
  invalidate("alerts");
  for (const t of ALERT_TYPES) invalidate(`alerts:${t}`);
  if (!sincronizado) {
    return NextResponse.json({ ok: false, error: "O banco não confirmou a limpeza. Tente de novo." }, { status: 502 });
  }
  return NextResponse.json({ ok: true, overrides: tipo ? getOverrides(tipo) : {} });
}
