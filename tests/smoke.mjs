import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
const port = 3317,
  base = "http://127.0.0.1:" + port;
const server = spawn(
  process.execPath,
  [
    createRequire(import.meta.url).resolve("next/dist/bin/next"),
    "start",
    "-H",
    "127.0.0.1",
    "-p",
    String(port),
  ],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      NOTEDROP_LOCAL: "true",
      VERCEL: "",
      CRON_SECRET: randomUUID(),
    },
  },
);
async function post(action, data = {}, file, status = 200, poll = false) {
  const body = new FormData();
  body.set("data", JSON.stringify({ action, ...data }));
  if (file) body.set("file", file);
  const r = await fetch(base + "/api", {
    method: "POST",
    body,
    headers: { "x-notedrop": "1", ...(poll ? { "x-notedrop-poll": "1" } : {}) },
  });
  const out = await r.json();
  assert.equal(r.status, status, action + ": " + JSON.stringify(out));
  return out;
}
try {
  for (let i = 0; i < 40; i++) {
    try {
      if ((await fetch(base)).ok) break;
    } catch {}
    await delay(500);
  }
  const settings = {
    title: "Testing",
    description: "",
    expires: null,
    downloads: false,
    uploads: false,
  };
  const { space, key } = await post("create", { settings });
  const auth = { admin: space.id, key },
    guest = { code: space.code };
  assert.match(space.code, /^[0-9]{6}$/);
  assert(!("admin_hash" in space));
  assert.equal(space.editing, false);
  assert.deepEqual(
    await post(
      "get",
      { ...guest, shareId: space.id, version: space.version },
      null,
      200,
      true,
    ),
    { unchanged: true },
  );
  await post("get", { ...guest, shareId: randomUUID() }, null, 404);
  await post("post", { ...guest, text: "denied" }, null, 403);
  await post(
    "permissions",
    { ...guest, permissions: { editing: true } },
    null,
    403,
  );
  await post("permissions", { ...auth, permissions: { editing: true } });
  const message = (await post("post", { ...guest, text: "first" })).space
    .messages[0];
  const edit = { ...guest, text: "updated", revision: 1, id: message.id };
  await post("edit", edit);
  await post("edit", edit, null, 409);
  await post("removeMessage", { ...edit, revision: 2 }, null, 403);
  const permissions = (
    await post("permissions", { ...auth, permissions: { uploads: true } })
  ).space;
  assert(permissions.editing && permissions.uploads && !permissions.downloads);
  await post("permissions", { ...auth, permissions: { uploads: false } });
  await post("permissions", { ...auth, permissions: { editing: false } });
  await post("edit", { ...edit, revision: 2 }, null, 403);
  await post("removeMessage", { ...auth, id: message.id, revision: 2 });
  await post("get", { ...auth, key: "wrong" }, null, 403);
  await post("settings", { ...guest, settings }, null, 403);
  const file = new File(["First"], "one.txt");
  await post("upload", guest, file, 403);
  await post("upload", auth, new File(["wrong"], "wrong.pdf"), 400);
  await post("settings", { ...auth, settings: { ...settings, uploads: true } });
  const {
    space: {
      items: [{ id }],
    },
  } = await post("upload", guest, file);
  await post("delete", { ...guest, id }, null, 403);
  await post("download", { ...guest, id }, null, 403);
  await post("zip", guest, null, 403);
  const { links } = await post("preview", { ...guest, id });
  assert.equal(await (await fetch(base + links[id])).text(), "First");
  assert.equal((await fetch(base + links[id] + "x")).status, 403);
  const {
    space: {
      items: [, folder],
    },
  } = await post("folder", { ...auth, name: "Folder" });
  await post("move", { ...auth, id, parent: folder.id });
  await post("rename", { ...auth, id, name: "two.txt" });
  await post("replace", { ...auth, id }, new File(["Updated"], "updated.txt"));
  await post("note", { ...auth, name: "Note.txt", text: "A note" });
  for (const name of [
    "Lecture Notes.pdf",
    "Design Mockup.png",
    "Project Proposal.docx",
    "Study Materials.zip",
  ])
    await post(
      "upload",
      auth,
      new File([readFileSync("public/samples/" + name)], name),
    );
  await post("settings", {
    ...auth,
    settings: { ...settings, downloads: true },
  });
  const z = await post("zip", guest);
  assert.equal(Object.keys(z.links).length, 6);
  assert.equal(await (await fetch(base + z.links[id])).text(), "Updated");
  assert.equal(z.space.items[0].count, 1);
  await post("delete", { ...auth, id });
  const rotated = await post("rotate", auth);
  await post("get", guest, null, 404);
  assert.match(rotated.space.code, /^[0-9]{6}$/);
  assert.notEqual(rotated.space.code, space.code);
  await post("get", { code: rotated.space.code });
  await post("destroy", auth);
  await post("get", auth, null, 404);
  const temp = await post("create", {
    settings: {
      ...settings,
      expires: new Date(Date.now() + 1500).toISOString(),
    },
  });
  await delay(1600);
  await post("get", { code: temp.space.code }, null, 404);
  if (process.env.UI_TEST) {
    process.env.TEST_URL = base;
    await import("./browser.mjs");
    await import("./session.mjs");
  }
  // Closed shares may have already consumed a few attempts in the browser.
  let blocked = false;
  for (let n = 0; n < 16; n++) {
    const body = new FormData();
    body.set("data", JSON.stringify({ action: "get", code: "AAAAA0" }));
    const res = await fetch(base + "/api", {
      method: "POST",
      headers: { "x-notedrop": "1" },
      body,
    });
    if (res.status === 429) {
      blocked = true;
      break;
    }
    assert.equal(res.status, 404);
  }
  assert(blocked);
  console.log("API workflow passed");
} finally {
  server.kill();
}
