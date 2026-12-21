import { useState, useEffect } from "react";
import { toast } from "sonner";
import { zipSync } from "fflate";
import {
  Share2,
  Download,
  FolderPlus,
  FilePlus2,
  Settings2,
  Search,
  Ellipsis,
  RefreshCw,
  Copy,
  FolderOpen,
  ChevronLeft,
  ArrowLeft,
} from "lucide-react";
import { Button } from "./ui/button";
import { api, accepted, Modal, Settings, settings, type Auth } from "./app";
import { FileIcon } from "./art";
import { Drop } from "./home";
import { type Space, type Item, sizes, quota } from "../lib/model";
function group(i: Item) {
  return i.kind === "folder"
    ? "Folders"
    : i.kind.startsWith("image")
      ? "Images"
      : i.kind === "text/plain"
        ? "Text"
        : i.kind === "application/pdf"
          ? "PDF"
          : i.name.toLowerCase().endsWith(".zip")
            ? "Archives"
            : "Documents";
}
function saveFile(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
async function fetchFile(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw Error("Link expired. Please retry.");
  return r.blob();
}
export default function Dashboard({
  initial,
  auth,
  fresh,
}: {
  initial: Space;
  auth: Auth;
  fresh: boolean;
}) {
  const [s, set] = useState(initial),
    [modal, show] = useState(fresh ? "Share code" : ""),
    [current, select] = useState<Item>(),
    [folder, open] = useState(""),
    [q, search] = useState(""),
    [filter, filterBy] = useState("All types"),
    [sort, sortBy] = useState("Newest"),
    [busy, wait] = useState(""),
    [preview, view] = useState(""),
    [text, write] = useState("");
  const admin = !!auth.admin,
    download = admin || s.downloads;
  const items = s.items,
    dirs = items.filter((i) => i.kind === "folder"),
    files = items.filter((i) => i.kind !== "folder"),
    used = files.reduce((n, i) => n + i.size, 0);
  const visible = items
    .filter(
      (i) =>
        (q
          ? i.name.toLowerCase().includes(q.toLowerCase())
          : i.parent === folder) &&
        (filter === "All types" || group(i) === filter),
    )
    .sort((a, b) =>
      sort === "Name"
        ? a.name.localeCompare(b.name)
        : sort === "Size"
          ? b.size - a.size
          : b.time - a.time,
    );
  const dir = dirs.find((i) => i.id === folder);
  function directory(i: Item, list = dirs): string {
    const p = list.find((d) => d.id === i.parent);
    return p ? directory(p, list) + p.name + "/" : "";
  }
  function navigate(id: string) {
    open(id);
    search("");
    filterBy("All types");
  }
  async function run(fn: () => Promise<void>, label = "Working…") {
    if (busy) return;
    wait(label);
    try {
      await fn();
    } catch (e) {
      toast.error((e as Error).message);
      if ((e as any).status === 404) location.reload();
    } finally {
      wait("");
    }
  }
  async function call(action: string, data: object = {}, file?: File) {
    const out = await api({ ...auth, action, ...data }, file);
    if (out.space) set(out.space);
    return out;
  }
  function pick(list: File[]) {
    run(async () => {
      const good = accepted(list);
      for (const [i, f] of good.entries()) {
        wait("Uploading " + (i + 1) + " of " + good.length);
        try {
          await call("upload", { parent: folder }, f);
          toast.success("Uploaded " + f.name);
        } catch (e) {
          toast.error(f.name + " — " + (e as Error).message);
        }
      }
    });
  }
  function get(i?: Item) {
    run(async () => {
      const { links, space } = await call(i ? "download" : "zip", {
        id: i?.id,
      });
      if (i) saveFile(await fetchFile(links[i.id]), i.name);
      else {
        const archive: Record<string, Uint8Array> = Object.create(null);
        const list = space.items.filter((f) => f.kind !== "folder");
        for (let n = 0; n < list.length; n += 5)
          await Promise.all(
            list.slice(n, n + 5).map(async (f) => {
              archive[directory(f, space.items) + f.name] = new Uint8Array(
                await (await fetchFile(links[f.id])).arrayBuffer(),
              );
            }),
          );
        saveFile(
          new Blob([new Uint8Array(zipSync(archive, { level: 0 }))]),
          "NoteDrop-" + s.code + ".zip",
        );
      }
    }, "Preparing download…");
  }
  function inspect(i: Item) {
    if (i.kind === "folder") {
      navigate(i.id);
      return;
    }
    select(i);
    view("");
    write("");
    if (!["Text", "Images", "PDF"].includes(group(i))) {
      show("File details");
      return;
    }
    history.pushState(null, "", location.pathname + "?preview=" + i.id);
    run(async () => {
      const { links } = await call("preview", { id: i.id });
      const blob = await fetchFile(links[i.id]);
      if (group(i) === "Text") write(await blob.text());
      view(URL.createObjectURL(blob));
    }, "Loading preview…");
  }
  useEffect(() => {
    function sync() {
      const id = new URLSearchParams(location.search).get("preview");
      const i = initial.items.find((i) => i.id === id);
      if (i) {
        history.replaceState(null, "", location.pathname);
        inspect(i);
      } else view("");
    }
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  const actions: Record<string, string> = {
    "New folder": "folder",
    "Add note": "note",
    Rename: "rename",
    Move: "move",
    Replace: "replace",
    Delete: "delete",
    "Space settings": "settings",
    "Regenerate code": "rotate",
    "Delete space": "destroy",
  };
  const action = actions[modal];
  function submit(f: FormData) {
    run(async () => {
      const name = String(f.get("name") || "").trim();
      const data = {
        id: current?.id,
        parent: String(f.get("parent") ?? folder),
        name: name ? (action === "note" ? name + ".txt" : name) : undefined,
        text: f.get("text") || undefined,
        settings: action === "settings" ? settings(f) : undefined,
      };
      await call(action, data, (f.get("file") as File) || undefined);
      if (action === "destroy") {
        location.assign("/");
        return;
      }
      show(action === "rotate" ? "Share code" : "");
      toast.success("Changes saved");
    });
  }
  const downloadButton = (i: Item) => (
    <button
      className="icon"
      aria-label={"Download " + i.name}
      onClick={() => get(i)}
    >
      <Download />
    </button>
  );
  return (
    <main className="dash">
      {busy && (
        <div className="busy" role="status">
          {busy}
        </div>
      )}
      {preview && current ? (
        <section className="card p-5">
          <div className="flex gap-3 items-center mb-6">
            <button
              aria-label="Back"
              className="icon"
              onClick={() => history.back()}
            >
              <ArrowLeft />
            </button>
            <h2 className="truncate grow">{current.name}</h2>
            {download && downloadButton(current)}
          </div>
          {group(current) === "Text" ? (
            <pre className="whitespace-pre-wrap break-words">{text}</pre>
          ) : group(current) === "Images" ? (
            <img
              className="mx-auto max-h-[70vh]"
              src={preview}
              alt={current.name}
            />
          ) : (
            <iframe
              title={current.name}
              src={preview + (download ? "" : "#toolbar=0")}
              className="w-full h-[72vh]"
            />
          )}
        </section>
      ) : (
        <>
          <section className="card p-6 mb-5">
            <div className="flex flex-wrap items-center gap-3">
              <div className="grow min-w-0">
                <small>
                  {admin ? "MANAGE" : "RECEIVED"} · {s.code}
                </small>
                <h2 className="text-2xl break-words mt-1">{s.title}</h2>
              </div>
              {admin && (
                <Button
                  variant="outline"
                  onClick={() => show("Space settings")}
                >
                  <Settings2 />
                  Settings
                </Button>
              )}
              <Button onClick={() => show("Share code")}>
                <Share2 />
                Code
              </Button>
            </div>
            {s.description && (
              <p className="whitespace-pre-wrap break-words my-5 text-base text-slate-800">
                {s.description}
              </p>
            )}
            {s.description && (
              <button
                className="text-indigo-600 font-semibold"
                onClick={() =>
                  navigator.clipboard
                    .writeText(s.description)
                    .then(() => toast.success("Copied"))
                }
              >
                Copy message
              </button>
            )}
            {(admin || items.length > 0) && (
              <div className="flex flex-wrap gap-x-4 mt-4">
                <small>{files.length} files</small>
                {admin && (
                  <>
                    <small>
                      {sizes(used)} of {sizes(quota)} used
                    </small>
                    <small>
                      {files.reduce((n, i) => n + i.count, 0)} downloads
                    </small>
                  </>
                )}
                {s.expires && (
                  <small>Expires {new Date(s.expires).toLocaleString()}</small>
                )}
                {!s.downloads && <small>Recipient downloads off</small>}
              </div>
            )}
          </section>
          {(admin || s.uploads) && <Drop small pick={pick} />}
          {(admin || s.uploads || items.length > 0) && (
            <section className="card p-5 mt-5">
              <div className="flex flex-wrap gap-2 items-center mb-5">
                <h2 className="flex gap-2 grow min-w-0 items-center">
                  {dir && (
                    <button
                      aria-label="Up a folder"
                      onClick={() => navigate(dir.parent)}
                    >
                      <ChevronLeft />
                    </button>
                  )}
                  <span className="truncate">
                    {q ? "Search results" : dir?.name || "All files"}
                  </span>
                </h2>
                <button
                  className="icon"
                  aria-label="Refresh"
                  onClick={() => location.reload()}
                >
                  <RefreshCw />
                </button>
                {admin && (
                  <>
                    <Button
                      variant="outline"
                      onClick={() => show("New folder")}
                    >
                      <FolderPlus />
                      New folder
                    </Button>
                    <Button variant="outline" onClick={() => show("Add note")}>
                      <FilePlus2 />
                      Add note
                    </Button>
                  </>
                )}
                {download && (
                  <Button disabled={!files.length} onClick={() => get()}>
                    <Download />
                    Download all
                  </Button>
                )}
              </div>
              <div className="tools flex gap-2 flex-wrap mb-3">
                <label className="relative flex-1 min-w-44">
                  <Search
                    className="absolute left-3 top-3 text-slate-400"
                    size={18}
                  />
                  <input
                    className="pl-10"
                    placeholder="Search all files"
                    value={q}
                    onChange={(e) => search(e.target.value)}
                  />
                </label>
                <select
                  aria-label="Filter"
                  value={filter}
                  onChange={(e) => filterBy(e.target.value)}
                >
                  {[
                    "All types",
                    "Folders",
                    "PDF",
                    "Text",
                    "Images",
                    "Documents",
                    "Archives",
                  ].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
                <select
                  aria-label="Sort"
                  value={sort}
                  onChange={(e) => sortBy(e.target.value)}
                >
                  {["Newest", "Name", "Size"].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </div>
              {!visible.length && (
                <div className="text-center py-12">
                  <FolderOpen
                    className="mx-auto mb-3 text-indigo-400"
                    size={42}
                  />
                  <b>
                    {q || filter !== "All types"
                      ? "No matches found"
                      : "No files here yet"}
                  </b>
                  <p>
                    {q || filter !== "All types"
                      ? "Try a different search or filter."
                      : admin || s.uploads
                        ? "Drop files above to get started."
                        : "Check back after the creator adds files."}
                  </p>
                </div>
              )}
              {visible.map((i) => (
                <div key={i.id} className="row">
                  <FileIcon name={i.name} folder={i.kind === "folder"} />
                  <button
                    className="min-w-0 grow text-left truncate hover:text-indigo-600"
                    onClick={() => inspect(i)}
                  >
                    {i.name}
                    <small>
                      {i.kind === "folder"
                        ? "Folder"
                        : sizes(i.size) +
                          (admin ? " · " + i.count + " downloads" : "")}
                      {q ? " · /" + directory(i) : ""}
                    </small>
                  </button>
                  {download && i.kind !== "folder" && downloadButton(i)}
                  {admin && (
                    <button
                      className="icon"
                      aria-label={"Manage " + i.name}
                      onClick={() => {
                        select(i);
                        show("Manage");
                      }}
                    >
                      <Ellipsis />
                    </button>
                  )}
                </div>
              ))}
            </section>
          )}
        </>
      )}
      {modal && (
        <Modal title={modal} close={() => show("")}>
          {modal === "Share code" ? (
            <div className="grid gap-4">
              <strong className="code">{s.code}</strong>
              <Button
                onClick={() =>
                  navigator.clipboard
                    .writeText(s.code)
                    .then(() => toast.success("Code copied"))
                }
              >
                <Copy />
                Copy code
              </Button>
            </div>
          ) : modal === "Manage" || modal === "File details" ? (
            <div className="grid gap-3">
              <b className="break-all">{current?.name}</b>
              {modal === "Manage" ? (
                (current?.kind === "folder"
                  ? ["Rename", "Delete"]
                  : ["Rename", "Replace", "Move", "Delete"]
                ).map((v) => (
                  <Button key={v} variant="outline" onClick={() => show(v)}>
                    {v}
                  </Button>
                ))
              ) : (
                <>
                  <p>This file type has no browser preview.</p>
                  {download && (
                    <Button onClick={() => get(current)}>Download</Button>
                  )}
                </>
              )}
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submit(new FormData(e.currentTarget));
              }}
            >
              {action === "settings" && (
                <>
                  <Settings space={s} />
                  <button
                    type="button"
                    className="text-indigo-600"
                    onClick={() => show("Regenerate code")}
                  >
                    Regenerate code
                  </button>
                  <button
                    type="button"
                    className="text-red-600"
                    onClick={() => show("Delete space")}
                  >
                    Delete space
                  </button>
                </>
              )}
              {["rename", "folder", "note"].includes(action) && (
                <label>
                  {action === "note" ? "Note title" : "Name"}
                  <input
                    required
                    name="name"
                    maxLength={action === "note" ? 146 : 150}
                    defaultValue={action === "rename" ? current?.name : ""}
                  />
                </label>
              )}
              {action === "note" && (
                <textarea
                  name="text"
                  required
                  maxLength={100000}
                  rows={8}
                  placeholder="Write a note…"
                />
              )}
              {action === "move" && (
                <select name="parent" defaultValue={current?.parent}>
                  <option value="">All files</option>
                  {dirs.map((d) => (
                    <option key={d.id} value={d.id}>
                      {directory(d) + d.name}
                    </option>
                  ))}
                </select>
              )}
              {action === "replace" && (
                <input required type="file" name="file" />
              )}
              {action === "rotate" && (
                <p>The previous code will stop working.</p>
              )}
              {action === "destroy" && (
                <p>Permanently delete this space and all its contents?</p>
              )}
              {action === "delete" && (
                <p className="break-all">Permanently delete {current?.name}?</p>
              )}
              <Button
                disabled={!!busy}
                variant={action.startsWith("de") ? "destructive" : "default"}
              >
                {["delete", "destroy", "rotate"].includes(action)
                  ? modal
                  : "Save"}
              </Button>
            </form>
          )}
        </Modal>
      )}
    </main>
  );
}
