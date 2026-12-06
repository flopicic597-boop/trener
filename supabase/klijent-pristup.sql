-- ============================================================================
-- Тренер – приступ за клијента (телефон). Покреће се ЈЕДНОМ, послије setup.sql:
-- Supabase → SQL Editor → New query → налијепите цијели садржај → Run.
-- Безбједно за поновно покретање (ништа се не брише).
--
-- Тренер дијели са клијентом САМО његове тренинге (вјежбе, серије, план). Садржај се шифрује
-- на уређају посебним кључем те везе (из кода за повезивање), па ни сервер ни други налози
-- не могу да га прочитају. Клијент може само да мијења тренинге и серије које му је тренер
-- послао (потврда, понављања, килаже) — не може да брише ни да види било шта друго.
-- ============================================================================

-- 1) Веза тренер → клијент (један ред по клијенту са налогом)
create table if not exists public.trener_shares (
  id         uuid        primary key default gen_random_uuid(),
  owner_id   uuid        not null default auth.uid() references auth.users(id) on delete cascade,
  member_id  uuid        not null references auth.users(id) on delete cascade,
  salt       text        not null,
  check_val  text        not null,
  revoked    boolean     not null default false,
  created_at timestamptz not null default now(),
  check (member_id <> owner_id)
);

-- 2) Шифровани записи везе (тренинзи, вјежбе у тренингу, серије, називи вјежби)
create table if not exists public.trener_share_records (
  share_id   uuid        not null references public.trener_shares(id) on delete cascade,
  tbl        text        not null check (tbl ~ '^[a-zA-Z]{1,40}$'),
  id         text        not null check (length(id) between 1 and 100),
  updated_at timestamptz not null,
  deleted    boolean     not null default false,
  payload    text        not null,
  author     uuid        not null default auth.uid(),
  server_at  timestamptz not null default clock_timestamp(),
  primary key (share_id, tbl, id)
);
create index if not exists trener_share_records_pull on public.trener_share_records (share_id, server_at);

-- 3) Правила приступа
alter table public.trener_shares enable row level security;
alter table public.trener_share_records enable row level security;

-- тренер (власник) управља својим везама; клијент види само своју активну везу
drop policy if exists trener_shares_owner on public.trener_shares;
create policy trener_shares_owner on public.trener_shares
  for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists trener_shares_member on public.trener_shares;
create policy trener_shares_member on public.trener_shares
  for select to authenticated
  using (member_id = auth.uid() and not revoked);

-- читање записа: власник или клијент активне везе
drop policy if exists trener_share_records_read on public.trener_share_records;
create policy trener_share_records_read on public.trener_share_records
  for select to authenticated
  using (exists (select 1 from public.trener_shares s where s.id = share_id
    and (s.owner_id = auth.uid() or (s.member_id = auth.uid() and not s.revoked))));

-- упис: власник било шта у својој вези; клијент само тренинге и серије, без брисања
drop policy if exists trener_share_records_insert on public.trener_share_records;
create policy trener_share_records_insert on public.trener_share_records
  for insert to authenticated
  with check (author = auth.uid() and exists (select 1 from public.trener_shares s where s.id = share_id
    and (s.owner_id = auth.uid()
      or (s.member_id = auth.uid() and not s.revoked and tbl in ('sessions', 'sets') and not deleted))));
drop policy if exists trener_share_records_update on public.trener_share_records;
create policy trener_share_records_update on public.trener_share_records
  for update to authenticated
  using (exists (select 1 from public.trener_shares s where s.id = share_id
    and (s.owner_id = auth.uid() or (s.member_id = auth.uid() and not s.revoked and tbl in ('sessions', 'sets')))))
  with check (author = auth.uid() and exists (select 1 from public.trener_shares s where s.id = share_id
    and (s.owner_id = auth.uid()
      or (s.member_id = auth.uid() and not s.revoked and tbl in ('sessions', 'sets') and not deleted))));
drop policy if exists trener_share_records_delete on public.trener_share_records;
create policy trener_share_records_delete on public.trener_share_records
  for delete to authenticated
  using (exists (select 1 from public.trener_shares s where s.id = share_id and s.owner_id = auth.uid()));

revoke all on public.trener_shares, public.trener_share_records from anon;
grant select, insert, update, delete on public.trener_shares, public.trener_share_records to authenticated;

-- 4) Слање измјена у везу: уписује се само НОВИЈА верзија записа; враћа одбијене
create or replace function public.trener_share_push(p_share uuid, records jsonb)
returns table (r_tbl text, r_id text)
language plpgsql
security invoker
set search_path = public
as $$
declare r jsonb; n int;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if jsonb_typeof(records) <> 'array' or jsonb_array_length(records) > 500 then
    raise exception 'records must be an array of at most 500 items';
  end if;
  for r in select * from jsonb_array_elements(records) loop
    insert into public.trener_share_records as t (share_id, tbl, id, updated_at, deleted, payload, author, server_at)
    values (p_share, r->>'tbl', r->>'id', (r->>'updated_at')::timestamptz, coalesce((r->>'deleted')::boolean, false), r->>'payload', auth.uid(), clock_timestamp())
    on conflict (share_id, tbl, id) do update
      set updated_at = excluded.updated_at, deleted = excluded.deleted, payload = excluded.payload, author = excluded.author, server_at = clock_timestamp()
      where excluded.updated_at > t.updated_at;
    get diagnostics n = row_count;
    if n = 0 then r_tbl := r->>'tbl'; r_id := r->>'id'; return next; end if;
  end loop;
end $$;
revoke all on function public.trener_share_push(uuid, jsonb) from public, anon;
grant execute on function public.trener_share_push(uuid, jsonb) to authenticated;

-- 5) Тренер проналази налог клијента по е-пошти (само налог тренера, тј. са лозинком за шифровање)
create or replace function public.trener_member_id(p_email text)
returns uuid
language plpgsql
security definer
set search_path = public, auth
as $$
declare uid uuid;
begin
  if auth.uid() is null or not exists (select 1 from public.trener_keys k where k.user_id = auth.uid()) then
    raise exception 'not allowed';
  end if;
  select u.id into uid from auth.users u where lower(u.email) = lower(trim(p_email)) limit 1;
  return uid;
end $$;
revoke all on function public.trener_member_id(text) from public, anon;
grant execute on function public.trener_member_id(text) to authenticated;
