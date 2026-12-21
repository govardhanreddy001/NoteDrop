import {
  randomBytes,
  randomUUID,
  createHmac,
  timingSafeEqual,
} from "node:crypto";
import { readFileSync } from "node:fs";
import { z } from "zod";
import {
  check,
  client,
  find,
  currentVersion,
  limit,
  hash,
  save,
  assignCode,
  discard,
  localSave,
  secret,
  sweep,
  Failure,
  type Row,
} from "../../lib/store";
import { formats, ext, max, quota, type Item } from "../../lib/model";
export const maxDuration = 60;
const settings = z.object({
  title: z.string().trim().min(1).max(80),
  description: z.string().max(50000),
  uploads: z.boolean(),
  downloads: z.boolean(),
  expires: z
    .string()
    .datetime()
    .refine((s) => Date.parse(s) > Date.now())
    .nullable(),
});
const filename = z
  .string()
  .trim()
  .min(1)
  .max(150)
  .regex(/^[^\\/:*?"<>|\x00-\x1f]+$/)
  .refine(
    (s) =>
      !s.endsWith(".") &&
      !["__proto__", "constructor", "prototype"].includes(s),
  );
const sign = (s: string) =>
  createHmac("sha256", secret()).update(s).digest("hex");
export async function GET(req: Request) {
  if (client()) return new Response(null, { status: 404 });
  const p = new URL(req.url).searchParams,
    t = p.get("t") || "",
    sig = p.get("s");
  if (!sig || sig !== sign(t)) return new Response(null, { status: 403 });
  const [path, mime, end] = t.split("|");
  if (+end < Date.now()) return new Response(null, { status: 410 });
  try {
    return new Response(new Uint8Array(readFileSync(".data/" + path)), {
      headers: { "Content-Type": mime, "Cache-Control": "private, no-store" },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
function validate(name: string, b: Buffer) {
  const e = ext(name),
    head = b.subarray(0, 16).toString("hex");
  check(name.includes(".") && formats.includes(e), "Unsupported file type");
  if (["txt", "md"].includes(e)) {
    check(
      !b.includes(0) && Buffer.from(b.toString()).equals(b),
      "Use UTF-8 text",
    );
    return "text/plain";
  }
  const signatures: Record<string, string> = {
    pdf: "255044462d",
    jpg: "ffd8ff",
    jpeg: "ffd8ff",
    png: "89504e470d0a1a0a",
    gif: "47494638",
    webp: "52494646",
    zip: "504b0304",
    docx: "504b0304",
    xlsx: "504b0304",
    pptx: "504b0304",
  };
  check(
    head.startsWith(signatures[e]) &&
      (e !== "webp" || b.toString("ascii", 8, 12) === "WEBP"),
    "File contents do not match the extension",
  );
  const office = (
    { docx: "word/", xlsx: "xl/", pptx: "ppt/" } as Record<string, string>
  )[e];
  if (office)
    check(
      b.includes("[Content_Types].xml") && b.includes(office),
      "Invalid Office document",
    );
  return office || e === "zip"
    ? "application/octet-stream"
    : e === "pdf"
      ? "application/pdf"
      : "image/" + (e === "jpg" ? "jpeg" : e);
}
function present(r: Row) {
  const { admin_hash, ...space } = r;
  return { ...space, items: r.items.map((i) => ({ ...i, blob: "" })) };
}
const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
export async function POST(req: Request) {
  try {
    const db = client();
    check(
      req.headers.get("x-notedrop") === "1" &&
        Number(req.headers.get("content-length")) <= max + 50000,
    );
    const polling = req.headers.get("x-notedrop-poll") === "1";
    if (polling) await limit(db, req, "poll", 1200);
    else await limit(db, req, "all", 120);
    if (!db) await sweep(db);
    const form = await req.formData();
    const d = z
      .object({
        action: z.string(),
        shareId: z.string().uuid().optional(),
        version: z.number().int().positive().optional(),
        admin: z.string().uuid().optional(),
        key: z.string().max(100).optional(),
        code: z
          .string()
          .regex(/^[A-Z0-9]{6}$/)
          .optional(),
        settings: settings.optional(),
        id: z.string().optional(),
        revision: z.number().int().optional(),
        permissions: z
          .object({
            editing: z.boolean(),
            uploads: z.boolean(),
            downloads: z.boolean(),
          })
          .partial()
          .strict()
          .optional(),
        name: filename.optional(),
        parent: z.string().default(""),
        text: z.string().max(100000).optional(),
      })
      .parse(JSON.parse(String(form.get("data"))));
    const a = d.action;
    if (!d.admin && a !== "create")
      await limit(db, req, "invalid", 14, 300, true);
    if (polling) {
      check(
        a === "get" &&
          d.shareId &&
          d.version &&
          (!d.admin || d.admin === d.shareId),
      );
      const version = await currentVersion(
        db,
        d.shareId,
        d.admin ? hash(d.key || "") : undefined,
        d.code,
      ).catch(async (e) => {
        if (!d.admin && e instanceof Failure && e.status === 404)
          await limit(db, req, "invalid", 15, 300);
        throw e;
      });
      if (version === d.version) return json({ unchanged: true });
    }
    if (a === "create") {
      await limit(db, req, "create", 15, 3600);
      const key = randomBytes(32).toString("base64url");
      const r: Row = {
        ...settings.parse(d.settings),
        id: randomUUID(),
        code: "",
        admin_hash: hash(key),
        items: [],
        editing: false,
        messages: [],
        version: 0,
      };
      if (r.description.trim()) {
        r.messages.push({
          id: randomUUID(),
          time: Date.now(),
          body: r.description,
          revision: 1,
          author: "Owner",
        });
        r.description = "";
      }
      await assignCode(db, r);
      return json({ space: present(r), key });
    }
    check(d.admin || d.code);
    const r = await find(db, d.admin ? "id" : "code", d.admin || d.code!).catch(
      async (e) => {
        if (!d.admin && e instanceof Failure && e.status === 404)
          await limit(db, req, "invalid", 15, 300);
        throw e;
      },
    );
    const admin = !!d.admin;
    check(!d.shareId || d.shareId === r.id, "Share unavailable", 404);
    if (admin)
      check(
        timingSafeEqual(
          Buffer.from(hash(d.key || "")),
          Buffer.from(r.admin_hash),
        ),
        "Invalid admin key",
        403,
      );
    if (a === "get") return json({ space: present(r) });
    if (a === "permissions") {
      check(admin, "Only the creator can change access", 403);
      check(d.permissions && Object.keys(d.permissions).length === 1);
      Object.assign(r, d.permissions);
      await save(db, r);
      return json({ space: present(r) });
    }
    if (["post", "edit", "removeMessage"].includes(a)) {
      check(
        admin || (r.editing && a !== "removeMessage"),
        "Message editing is off",
        403,
      );
      const who = admin ? "Owner" : "Guest";
      const body = d.text ?? "";
      if (a !== "removeMessage")
        check(
          body.trim() && body.length <= 50000,
          "Enter up to 50,000 characters",
        );
      if (a === "post") {
        check(r.messages.length < 200, "This share has reached 200 messages.");
        r.messages.push({
          id: randomUUID(),
          body,
          time: Date.now(),
          revision: 1,
          author: who,
        });
      } else {
        const msg = r.messages.find((m) => m.id === d.id);
        check(msg, "Message removed", 409);
        check(
          d.revision === msg.revision,
          "This message changed. Reopen it to edit the latest version.",
          409,
        );
        if (a === "removeMessage")
          r.messages = r.messages.filter((m) => m.id !== d.id);
        else {
          msg.body = body;
          msg.revision++;
          msg.editedBy = who;
        }
      }
      check(
        Buffer.byteLength(JSON.stringify(r.messages)) <= 1_000_000,
        "Message storage full. Remove older messages first.",
      );
      await save(db, r);
      return json({ space: present(r) });
    }
    const item = r.items.find((i) => i.id === d.id);
    const path = (i: Item) => r.id + "/" + i.blob;
    if (["preview", "download", "zip"].includes(a)) {
      const files =
        a === "zip" ? r.items.filter((i) => i.blob) : item?.blob ? [item] : [];
      check(files.length, "No files found");
      if (a === "preview")
        check(
          /^(image\/|text\/plain|application\/pdf)/.test(files[0].kind),
          "Preview unavailable",
        );
      else check(admin || r.downloads, "Downloads disabled", 403);
      const links: Record<string, string> = {};
      for (let n = 0; n < files.length; n += 10)
        await Promise.all(
          files.slice(n, n + 10).map(async (i) => {
            if (db) {
              const { data, error } = await db.storage
                .from("notedrop")
                .createSignedUrl(
                  path(i),
                  120,
                  a === "preview" ? {} : { download: i.name },
                );
              if (error) throw error;
              links[i.id] = data.signedUrl;
            } else {
              const t = [path(i), i.kind, Date.now() + 120000].join("|");
              links[i.id] = "/api?t=" + encodeURIComponent(t) + "&s=" + sign(t);
            }
            if (a !== "preview") i.count++;
          }),
        );
      if (a !== "preview") {
        if (db) {
          const { data } = await db
            .rpc("record_download", {
              space_id: r.id,
              expected_code: r.code,
              blobs: files.map((f) => f.blob),
              is_admin: admin,
            })
            .throwOnError();
          check(data, "Space changed. Refresh and retry.", 409);
        } else await save(db, r);
      }
      return json({ links, space: present(r) });
    }
    check(admin || (r.uploads && a === "upload"), "Admin access required", 403);
    const old: string[] = [];
    let staged = "";
    const unique = (name: string, parent: string, except = "") =>
      check(
        !r.items.some(
          (i) =>
            i.id !== except &&
            i.parent === parent &&
            i.name.toLowerCase() === name.toLowerCase(),
        ),
        "Name already exists in this folder",
      );
    const folder = () =>
      check(
        !d.parent || r.items.some((i) => i.id === d.parent && !i.blob),
        "Folder unavailable",
      );
    if (a === "settings") Object.assign(r, settings.parse(d.settings));
    else if (a === "rotate") {
      await assignCode(db, r);
      return json({ space: present(r) });
    } else if (a === "destroy")
      old.push(...r.items.filter((i) => i.blob).map(path));
    else if (["folder", "upload", "note", "replace"].includes(a)) {
      const replace = a === "replace";
      if (replace) check(item?.blob, "File unavailable");
      else check(r.items.length < 100, "Space holds up to 100 items");
      folder();
      const f = form.get("file"),
        isFile = a === "upload" || replace;
      if (isFile)
        check(
          f instanceof File && f.size > 0 && f.size <= max,
          "Choose a non-empty file up to 4 MB",
        );
      const name = filename.parse(isFile ? (f as File).name : d.name);
      const parent = replace ? item!.parent : d.parent;
      unique(name, parent, replace ? item!.id : "");
      const b = isFile
        ? Buffer.from(await (f as File).arrayBuffer())
        : Buffer.from(d.text || "");
      check(
        r.items.reduce((n, i) => n + i.size, 0) +
          b.length -
          (replace ? item!.size : 0) <=
          quota,
        "100 MB storage limit reached",
      );
      const kind = a === "folder" ? "folder" : validate(name, b);
      if (a === "note")
        check(kind === "text/plain" && b.length, "Enter a text note");
      const i = {
        id: replace ? item!.id : randomUUID(),
        name,
        parent,
        kind,
        size: b.length,
        time: Date.now(),
        count: replace ? item!.count : 0,
        blob: a === "folder" ? "" : randomUUID(),
      };
      if (i.blob) {
        staged = path(i);
        if (db) {
          const { error } = await db.storage
            .from("notedrop")
            .upload(staged, b, { contentType: kind, cacheControl: "0" });
          if (error) throw error;
        } else localSave(staged, b);
      }
      if (replace) {
        old.push(path(item!));
        Object.assign(item!, i);
      } else r.items.push(i);
    } else {
      check(item, "Item unavailable");
      if (a === "delete") {
        check(
          !r.items.some((i) => i.parent === item.id),
          "Empty this folder first",
        );
        if (item.blob) old.push(path(item));
        r.items = r.items.filter((i) => i !== item);
      } else if (a === "move") {
        folder();
        check(item.blob, "Only files can be moved");
        unique(item.name, d.parent, item.id);
        item.parent = d.parent;
      } else if (a === "rename") {
        check(
          d.name &&
            (!item.blob ||
              (d.name.includes(".") && ext(item.name) === ext(d.name))),
          "Keep the original extension",
        );
        unique(d.name, item.parent, item.id);
        item.name = d.name;
      } else throw new Failure("Unknown action");
    }
    try {
      await save(db, r, a === "destroy");
    } catch (e) {
      if (staged && e instanceof Failure) await discard(db, [staged]);
      throw e;
    }
    await discard(db, old);
    return json(a === "destroy" ? {} : { space: present(r) });
  } catch (e) {
    if (e instanceof Failure) return json({ error: e.message }, e.status);
    if (
      e instanceof z.ZodError ||
      e instanceof SyntaxError ||
      (e instanceof TypeError && e.message.includes("FormData"))
    )
      return json({ error: "Check the name, code and expiration date." }, 400);
    console.error(
      "NoteDrop request failed",
      e instanceof Error ? e.name : "database",
    );
    return json({ error: "Request failed. Please retry." }, 500);
  }
}
