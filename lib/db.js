import pg from 'pg';
let pool, ready;
const url = () => process.env.DATABASE_URL || process.env.POSTGRES_URL;
export function query(sql, args) {
  if (!url()) throw new Error('DATABASE_URL is missing');
  pool ??= new pg.Pool({ connectionString: url(), max: 3, idleTimeoutMillis: 10000, connectionTimeoutMillis: 10000 });
  return pool.query(sql, args);
}
export function schema() {
  ready ??= query(`
    create table if not exists glucose (who text not null, t bigint not null, v smallint not null, trend smallint, primary key (who, t));
    create table if not exists kv (k text primary key, v jsonb not null, at bigint not null);
    create table if not exists devices (id text primary key, tag text not null, box text not null, kinds jsonb not null, at bigint not null);
    create table if not exists attempts (who text not null, at bigint not null);
    create index if not exists attempts_at on attempts (at);`).catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}
export async function get(k) {
  return (await query('select v from kv where k=$1', [k])).rows[0]?.v ?? null;
}
export async function set(k, v) {
  await query('insert into kv(k,v,at) values($1,$2,$3) on conflict (k) do update set v=excluded.v, at=excluded.at', [
    k,
    JSON.stringify(v),
    Date.now(),
  ]);
}
// True for one caller per period, so a burst of page loads makes one LibreLinkUp request
export async function claim(k, ms) {
  const now = Date.now();
  const r = await query(
    "insert into kv(k,v,at) values($1,'{}',$2) on conflict (k) do update set at=excluded.at where kv.at < $3 returning k",
    [k, now, now - ms],
  );
  return r.rowCount === 1;
}
export const close = () => pool?.end();
