import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { SessionConfigError, sessionSecret } from "./session-secret";

const KEYS = ["CEMOA_SESSION_SECRET", "SUPABASE_SERVICE_ROLE_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "NODE_ENV"] as const;
const saved: Record<string, string | undefined> = {};
for (const k of KEYS) saved[k] = process.env[k];

function set(env: Partial<Record<(typeof KEYS)[number], string>>) {
  for (const k of KEYS) delete process.env[k];
  for (const [k, v] of Object.entries(env)) (process.env as Record<string, string>)[k] = v as string;
}

afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else (process.env as Record<string, string>)[k] = saved[k] as string;
  }
});

test("usa CEMOA_SESSION_SECRET quando definido", () => {
  set({ CEMOA_SESSION_SECRET: "segredo-com-mais-de-16", NODE_ENV: "production" });
  assert.equal(sessionSecret(), "segredo-com-mais-de-16");
});

test("em produção, a chave anon pública não assina sessões", () => {
  set({ NEXT_PUBLIC_SUPABASE_ANON_KEY: "chave-anon-publica-0123456789", NODE_ENV: "production" });
  assert.throws(() => sessionSecret(), SessionConfigError);
});

test("em produção, a chave de serviço serve de contingência", () => {
  set({ SUPABASE_SERVICE_ROLE_KEY: "chave-de-servico-0123456789", NODE_ENV: "production" });
  assert.match(sessionSecret(), /^cemoa-derived:/);
});

test("em desenvolvimento, usa um segredo aleatório por processo", () => {
  set({ NEXT_PUBLIC_SUPABASE_ANON_KEY: "chave-anon-publica-0123456789", NODE_ENV: "development" });
  assert.match(sessionSecret(), /^cemoa-dev:[0-9a-f]{64}$/);
  assert.equal(sessionSecret(), sessionSecret());
});
