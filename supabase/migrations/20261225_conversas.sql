-- Conversas com o Claude guardadas no Painel da Vida (aba Claude).
-- Tabela própria, e não docs: uma conversa passa fácil de 64 KB e o app carrega docs inteira ao abrir.
create table if not exists public.conversas (
  id         uuid        primary key default gen_random_uuid(),
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  titulo     text        not null check (char_length(titulo) between 1 and 120),
  mensagens  jsonb       not null default '[]'::jsonb check (jsonb_typeof(mensagens) = 'array' and pg_column_size(mensagens) <= 1048576),
  criado_em  timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists conversas_dono on public.conversas (user_id, updated_at desc);

create or replace function public.conversas_touch() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); new.criado_em := old.criado_em; new.user_id := old.user_id; return new; end $$;
revoke execute on function public.conversas_touch() from public, anon, authenticated;
drop trigger if exists conversas_touch on public.conversas;
create trigger conversas_touch before update on public.conversas for each row execute function public.conversas_touch();

-- cada pessoa só lê e mexe nas próprias conversas
alter table public.conversas enable row level security;
alter table public.conversas force row level security;
drop policy if exists "conversas: ver as minhas" on public.conversas;
drop policy if exists "conversas: criar" on public.conversas;
drop policy if exists "conversas: mudar as minhas" on public.conversas;
drop policy if exists "conversas: apagar as minhas" on public.conversas;
create policy "conversas: ver as minhas" on public.conversas for select to authenticated using (user_id = (select auth.uid()));
create policy "conversas: criar" on public.conversas for insert to authenticated with check (user_id = (select auth.uid()));
create policy "conversas: mudar as minhas" on public.conversas for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "conversas: apagar as minhas" on public.conversas for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.conversas from anon, authenticated;
grant select, insert, update, delete on public.conversas to authenticated;
