import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const db = await PGlite.create();
try {
  await db.exec(`
create role anon; create role authenticated; create role service_role bypassrls;
create schema storage;
create table storage.buckets(id text,name text,public boolean,file_size_limit integer);
create table storage.objects(bucket_id text,name text,created_at timestamptz);
grant usage on schema storage to service_role;
grant select on storage.objects to service_role;
`);
  await db.exec(readFileSync("supabase/schema.sql", "utf8"));
  const upgrade = readFileSync("supabase/upgrade-shares.sql", "utf8");
  await db.exec(`alter table public.spaces drop column messages,drop column editing;
    insert into public.spaces values(gen_random_uuid(),'000007','hash','Earlier','Keep me',null,true,false,'[]',1);`);
  await db.exec(upgrade);
  await db.exec(upgrade);
  assert.deepEqual(
    (
      await db.query(
        "select description,editing,messages from public.spaces where code='000007'",
      )
    ).rows,
    [{ description: "Keep me", editing: false, messages: [] }],
  );
  await db.exec("delete from public.spaces where code='000007'");
  assert.equal(
    (await db.query("select public from storage.buckets")).rows[0].public,
    false,
  );
  await db.exec(`insert into storage.objects values ('notedrop','12345678-1111-1111-1111-111111111111/blob',now()-interval '2 hours'),('notedrop','gone/blob',now()-interval '2 hours'),('notedrop','new/blob',now());
set role service_role;
insert into public.spaces values ('12345678-1111-1111-1111-111111111111','ABC123','hash','Example','',null,true,false,'[{"blob":"blob"}]',1),
(gen_random_uuid(),'DEF123','hash','Expired','',now()-interval '1 day',true,false,'[]',1);`);
  for (const n of [1, 2, 3])
    assert.equal(
      (await db.query("select public.hit('sample',60) as n")).rows[0].n,
      n,
    );
  assert.deepEqual((await db.query("select * from public.sweep()")).rows, [
    { path: "gone/blob" },
  ]);
  assert.equal((await db.query("select * from spaces")).rows.length, 1);
  const increment =
    "select public.record_download('12345678-1111-1111-1111-111111111111','ABC123',array['blob'],false) as ok";
  await db.exec(`update spaces set items='[{"blob":"blob","count":0}]'`);
  for (let i = 0; i < 3; i++)
    assert.equal((await db.query(increment)).rows[0].ok, true);
  assert.equal(
    (await db.query("select items from spaces")).rows[0].items[0].count,
    3,
  );
  await db.exec("update spaces set downloads=false");
  assert.equal((await db.query(increment)).rows[0].ok, false);
  for (const role of ["anon", "authenticated"]) {
    await db.exec("reset role; set role " + role);
    await assert.rejects(
      db.query("select * from public.spaces"),
      /permission denied/,
    );
    await assert.rejects(
      db.query("select * from public.sweep()"),
      /permission denied/,
    );
    await db.exec(
      "reset role;grant select on spaces to " + role + ";set role " + role,
    );
    assert.equal((await db.query("select * from spaces")).rows.length, 0);
  }
  console.log("PostgreSQL schema, grants, RLS, throttle and sweep passed");
} finally {
  await db.close();
}
