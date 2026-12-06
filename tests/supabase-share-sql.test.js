// Провјера supabase/klijent-pristup.sql на правом PostgreSQL-у (PGlite): тренер (A) дијели
// тренинге са клијентом (B); трећи налог (C) не види ништа. Клијент мијења само тренинге и серије.
import { describe, it, expect, beforeAll } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const SETUP = readFileSync(new URL('../supabase/setup.sql', import.meta.url), 'utf8');
const SHARE = readFileSync(new URL('../supabase/klijent-pristup.sql', import.meta.url), 'utf8');
const A = '11111111-1111-1111-1111-111111111111', B = '22222222-2222-2222-2222-222222222222', C = '33333333-3333-3333-3333-333333333333';

const STUB = `
create role anon; create role authenticated;
create schema auth; create schema storage;
grant usage on schema public, auth, storage to anon, authenticated;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean);
create table storage.objects (bucket_id text, name text, primary key (bucket_id, name));
alter table storage.objects enable row level security;
grant select, insert, update, delete on storage.objects to authenticated;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
insert into auth.users values ('${A}', 'trener@x.rs'), ('${B}', 'Supruga@x.rs'), ('${C}', 'treci@x.rs');
`;

let db, share;
async function as(user, fn) {
  await db.exec(user ? `set role authenticated; set request.jwt.claim.sub = '${user}';` : `set role anon; set request.jwt.claim.sub = '';`);
  try { return await fn(); } finally { await db.exec('reset role; reset request.jwt.claim.sub;'); }
}
const push = (recs, sid = share) => db.query('select * from public.trener_share_push($1::uuid, $2::jsonb)', [sid, JSON.stringify(recs)]);
const rec = (tbl, id, updated_at, payload, deleted = false) => ({ tbl, id, updated_at, payload, deleted });

describe('supabase/klijent-pristup.sql', () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(STUB);
    await db.exec(SETUP);
    await db.exec(SHARE);
    await db.exec(SHARE); // поновно покретање не смије пасти
    await as(A, () => db.query("insert into public.trener_keys (salt, check_val) values ('s', 'c')"));
  }, 60000);

  it('тренер проналази налог клијента по е-пошти; клијент то не може', async () => {
    await as(A, async () => {
      expect((await db.query("select public.trener_member_id(' supruga@x.rs ') as id")).rows[0].id).toBe(B);
      expect((await db.query("select public.trener_member_id('nema@x.rs') as id")).rows[0].id).toBe(null);
    });
    await as(B, async () => { await expect(db.query("select public.trener_member_id('trener@x.rs')")).rejects.toThrow(/not allowed/); });
    await as(null, async () => { await expect(db.query("select public.trener_member_id('trener@x.rs')")).rejects.toThrow(); });
  });

  it('тренер прави везу и шаље тренинге; клијент их види, трећи налог не', async () => {
    await as(A, async () => {
      share = (await db.query(`insert into public.trener_shares (member_id, salt, check_val) values ('${B}', 's', 'c') returning id`)).rows[0].id;
      expect((await push([rec('sessions', 's1', '2026-12-06T10:00:00Z', 'plan'), rec('sets', 'x1', '2026-12-06T10:00:00Z', 'set'), rec('exercises', 'ex-e1', '2026-12-06T10:00:00Z', 'ex')])).rows).toEqual([]);
    });
    await as(B, async () => {
      expect((await db.query('select id from public.trener_shares')).rows).toEqual([{ id: share }]);
      expect((await db.query('select tbl, id, author from public.trener_share_records order by tbl')).rows.map((r) => r.tbl)).toEqual(['exercises', 'sessions', 'sets']);
    });
    await as(C, async () => {
      expect((await db.query('select * from public.trener_shares')).rows).toEqual([]);
      expect((await db.query('select * from public.trener_share_records')).rows).toEqual([]);
      await expect(push([rec('sets', 'x1', '2030-01-01T00:00:00Z', 'hack')])).rejects.toThrow();
    });
  });

  it('клијент мијења серије и тренинг (само новија верзија), али не брише и не дира друго', async () => {
    await as(B, async () => {
      expect((await push([rec('sets', 'x1', '2026-12-06T11:00:00Z', 'urađeno 50kg')])).rows).toEqual([]);
      expect((await push([rec('sets', 'x1', '2026-12-06T09:00:00Z', 'stara')])).rows).toEqual([{ r_tbl: 'sets', r_id: 'x1' }]);
      await push([rec('sessions', 's1', '2026-12-06T11:00:00Z', 'potvrđen')]);
      await expect(push([rec('exercises', 'ex-e1', '2030-01-01T00:00:00Z', 'x')])).rejects.toThrow();
      await expect(push([rec('sets', 'x1', '2030-01-01T00:00:00Z', 'x', true)])).rejects.toThrow();
      await expect(db.query('delete from public.trener_share_records where true')).resolves.toBeTruthy();
      await expect(db.query(`update public.trener_shares set revoked = false`)).resolves.toBeTruthy();
    });
    await as(A, async () => {
      const r = (await db.query("select payload, author from public.trener_share_records where id = 'x1'")).rows[0];
      expect(r).toEqual({ payload: 'urađeno 50kg', author: B });
      expect((await db.query('select count(*)::int as n from public.trener_share_records')).rows[0].n).toBe(3); // клијент није обрисао
    });
  });

  it('укинут приступ: клијент више ништа не види и не шаље', async () => {
    await as(A, () => db.query('update public.trener_shares set revoked = true'));
    await as(B, async () => {
      await db.query('update public.trener_shares set revoked = false'); // клијент не може сам да врати приступ
      expect((await db.query('select * from public.trener_share_records')).rows).toEqual([]);
      await expect(push([rec('sets', 'x1', '2031-01-01T00:00:00Z', 'x')])).rejects.toThrow();
    });
    await as(null, async () => { await expect(db.query('select * from public.trener_share_records')).rejects.toThrow(); });
  });
});
