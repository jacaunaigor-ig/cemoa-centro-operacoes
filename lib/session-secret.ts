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
    return "cemoa-dev-session-secret-change-me";
  }
  throw new SessionConfigError();
}
