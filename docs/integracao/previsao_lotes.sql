-- Guarda a última rodada ECMWF + ICON do botão "Rodar" quando o painel roda fora da máquina do operador (Vercel).
-- Execute uma vez no SQL Editor do Supabase do projeto. A rota usa a chave de serviço, então não precisa de política RLS.
create table if not exists public.previsao_lotes (
  id bigint generated always as identity primary key,
  criado_em timestamptz not null default now(),
  ciclo text,
  modelo text,
  municipios_processados int,
  origem text,
  lote jsonb not null
);
alter table public.previsao_lotes enable row level security;
create index if not exists previsao_lotes_criado_em_idx on public.previsao_lotes (criado_em desc);
