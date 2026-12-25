import { randomBytes } from "node:crypto";

export class SessionConfigError extends Error {
  constructor(message = "CEMOA_SESSION_SECRET ausente ou muito curta (mínimo 16 caracteres).") {
    super(message);
    this.name = "SessionConfigError";
  }
}

export function sessionSecret(): string {
  const env = process.env.CEMOA_SESSION_SECRET?.trim();
  if (env && env.length >= 16) return env;
  // Contingência: só a chave de serviço, que é secreta e fica no servidor.
  // A chave anon é pública (vai para o navegador) e nunca pode assinar sessões.
  const derived = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "";
  if (derived.length >= 16) return `cemoa-derived:${derived.slice(0, 80)}`;
  if (process.env.NODE_ENV !== "production") {
    // Aleatório por processo: um segredo fixo no código público deixaria forjar sessão pelo túnel.
    const g = globalThis as { __cemoaDevSecret?: string };
    g.__cemoaDevSecret ??= `cemoa-dev:${randomBytes(32).toString("hex")}`;
    return g.__cemoaDevSecret;
  }
  throw new SessionConfigError();
}
