import { createClient } from "@supabase/supabase-js";
import { createHash, randomUUID, randomBytes, randomInt } from "node:crypto";
import fs from "node:fs";
import type { Space } from "./model";
export type Row = Space & { admin_hash: string };
export class Failure extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export function check(
  ok: unknown,
  message = "Invalid request",
  status = 400,
): asserts ok {
  if (!ok) throw new Failure(message, status);
}
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export const code = () => randomInt(1_000_000).toString().padStart(6, "0");
class CodeTaken extends Failure {}
export async function assignCode(db: DB, row: Row) {
  // The unique constraint resolves races between simultaneous shares.
  for (let attempt = 0; attempt < 12; attempt++) {
    const candidate = code();
    if (candidate === row.code) continue;
    const next = { ...row, code: candidate };
    try {
      await save(db, next);
      Object.assign(row, next);
      return;
    } catch (e) {
      if (!(e instanceof CodeTaken)) throw e;
    }
  }
  throw new Failure("No code available. Please retry.", 503);
}
const env = process.env,
  dir = ".data/",
  file = dir + "spaces.json";
export function client() {
  if (!env.VERCEL && env.NOTEDROP_LOCAL === "true") {
    fs.mkdirSync(dir, { recursive: true });
    return null;
  }
  check(
    env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY,
    "Storage is not configured",
    503,
  );
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
export type DB = ReturnType<typeof client>;
function rows(): Row[] {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : [];
}
function write(data: Row[]) {
  const tmp = file + randomUUID();
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, file);
}
export const expired = (r: Row) =>
  r.expires && Date.parse(r.expires) <= Date.now();
// Poll only the version and expiry. Match both credentials so a recycled
// six-digit code cannot reconnect an open tab to an unrelated share.
export async function currentVersion(
  db: DB,
  id: string,
  adminHash: string | undefined,
  code: string | undefined,
) {
  const field = adminHash ? "admin_hash" : "code";
  const value = adminHash || code;
  check(value);
  const row = db
    ? (
        await db
          .from("spaces")
          .select("version,expires")
          .eq("id", id)
          .eq(field, value)
          .maybeSingle()
          .throwOnError()
      ).data
    : rows().find((r) => r.id === id && r[field] === value);
  check(
    row && (!row.expires || Date.parse(row.expires) > Date.now()),
    "Share unavailable",
    404,
  );
  return row.version;
}
export async function find(
  db: DB,
  field: "id" | "code",
  value: string,
): Promise<Row> {
  const row = db
    ? (
        await db
          .from("spaces")
          .select("*")
          .eq(field, value)
          .maybeSingle()
          .throwOnError()
      ).data
    : rows().find((r) => r[field] === value);
  check(row && !expired(row), "Space unavailable", 404);
  const result = row as Row;
  result.messages ??= [];
  result.editing ??= false;
  // Also handle shares created by older clients during a rolling upgrade.
  if (result.description && !result.messages.length) {
    result.messages.push({
      id: result.id,
      body: result.description,
      time: 0,
      revision: 1,
      author: "Owner",
    });
    result.description = "";
  }
  return result;
}
export async function save(db: DB, row: Row, remove = false) {
  const prev = row.version++;
  if (db) {
    const table = db.from("spaces");
    const q = !prev
      ? table.insert(row)
      : (remove ? table.delete() : table.update(row))
          .eq("id", row.id)
          .eq("version", prev);
    const { data, error } = await q.select("id");
    if (error?.code === "23505") throw new CodeTaken("Code in use", 409);
    if (error) throw error;
    check(data?.length, "Space changed. Refresh and retry.", 409);
  } else {
    let all = rows();
    if (all.some((r) => r.id !== row.id && r.code === row.code))
      throw new CodeTaken("Code in use", 409);
    check(
      (all.find((r) => r.id === row.id)?.version ?? 0) === prev,
      "Space changed. Refresh and retry.",
      409,
    );
    all = all.filter((r) => r.id !== row.id);
    if (!remove) all.push(row);
    write(all);
  }
}
export async function discard(db: DB, paths: string[]) {
  if (!paths.length) return;
  if (db) {
    const { error } = await db.storage.from("notedrop").remove(paths);
    if (error) console.error("Storage cleanup deferred");
  } else paths.forEach((p) => fs.rmSync(dir + p, { force: true }));
}
export function secret() {
  const path = dir + "key";
  if (!fs.existsSync(path))
    fs.writeFileSync(path, randomBytes(32), { flag: "wx" });
  return fs.readFileSync(path);
}
export function localSave(path: string, b: Buffer) {
  fs.mkdirSync(dir + path.split("/")[0], { recursive: true });
  fs.writeFileSync(dir + path, b);
}
export async function sweep(db: DB) {
  if (db) {
    const { data } = await db.rpc("sweep").throwOnError();
    await discard(
      db,
      data.map((r: { path: string }) => r.path),
    );
  } else {
    const all = rows(),
      live = all.filter((r) => !expired(r));
    if (live.length !== all.length) {
      write(live);
      for (const r of all.filter(expired))
        fs.rmSync(dir + r.id, { recursive: true, force: true });
    }
  }
}
const hits = new Map<string, { n: number; end: number }>();
export async function limit(
  db: DB,
  req: Request,
  kind: string,
  n: number,
  seconds = 60,
  inspect = false,
) {
  const ip = env.VERCEL
    ? req.headers.get("x-vercel-forwarded-for")?.split(",")[0] || "unknown"
    : "local";
  const k = hash(ip + ":" + kind);
  let total: number;
  if (db) {
    if (inspect)
      total =
        (
          await db
            .from("throttles")
            .select("hits")
            .eq("k", k)
            .gt("until_at", new Date().toISOString())
            .maybeSingle()
            .throwOnError()
        ).data?.hits ?? 0;
    else
      total = (await db.rpc("hit", { bucket_key: k, seconds }).throwOnError())
        .data;
  } else {
    const v = hits.get(k);
    const entry =
      v && v.end > Date.now() ? v : { n: 0, end: Date.now() + seconds * 1000 };
    hits.set(k, entry);
    total = inspect ? entry.n : ++entry.n;
  }
  check(total <= n, "Too many attempts. Please try again later.", 429);
}
