"use client";
import { useEffect, useState, useRef } from "react";
import {
  Send,
  Copy,
  ArrowRight,
  KeyRound,
  X,
  ShieldCheck,
  CheckCircle2,
  Paperclip,
} from "lucide-react";
import { toast } from "sonner";
import { Dialog } from "radix-ui";
import { Drop } from "./home";
import { Button } from "./ui/button";
import { type Space, max, formats, ext, sizes } from "../lib/model";
import { motion } from "framer-motion";
import Dashboard from "./dashboard";
export type Auth = { admin?: string; key?: string; code?: string };
export type Result = {
  space: Space;
  key?: string;
  links: Record<string, string>;
};
export async function api(data: object, file?: File): Promise<Result> {
  const f = new FormData();
  f.set("data", JSON.stringify(data));
  if (file) f.set("file", file);
  const res = await fetch("/api", {
    method: "POST",
    body: f,
    headers: { "x-notedrop": "1" },
  });
  const result = await res
    .json()
    .catch(() => ({ error: "Server unavailable" }));
  if (!res.ok)
    throw Object.assign(new Error(result.error), { status: res.status });
  return result;
}
export function accepted(files: File[]) {
  return files.filter((f) => {
    if (
      f.size &&
      f.size <= max &&
      f.name.includes(".") &&
      formats.includes(ext(f.name))
    )
      return true;
    toast.error(f.name + " — choose a supported file up to 4 MB");
    return false;
  });
}
export function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: React.ReactNode;
  close: () => void;
}) {
  return (
    <Dialog.Root
      open
      onOpenChange={(v) => {
        if (!v) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="modal card" aria-describedby={undefined}>
          <div className="flex justify-between items-center mb-5">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close className="icon" aria-label="Close">
              <X />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function Settings({ space }: { space?: Space }) {
  const date = space?.expires ? new Date(space.expires) : null;
  return (
    <>
      <label>
        Title
        <input
          name="title"
          placeholder="e.g. Biology study group"
          required
          maxLength={80}
          defaultValue={space?.title}
        />
      </label>
      <label>
        Message
        <textarea
          name="description"
          rows={2}
          maxLength={50000}
          placeholder="Type a note or message"
          defaultValue={space?.description}
        />
      </label>

      <label className="check">
        <input
          name="downloads"
          type="checkbox"
          defaultChecked={space?.downloads ?? true}
        />
        Allow downloads
      </label>
      <label className="check">
        <input name="uploads" type="checkbox" defaultChecked={space?.uploads} />
        Allow recipients to upload files
      </label>
    </>
  );
}
export function settings(f: FormData) {
  const date = String(f.get("expires") || "");
  return {
    title: f.get("title"),
    description: f.get("description"),
    downloads: f.has("downloads"),
    uploads: f.has("uploads"),
    expires: date ? new Date(date).toISOString() : null,
  };
}
export default function App() {
  const [route, setRoute] = useState("loading"),
    [legacy, setLegacy] = useState(false),
    [message, write] = useState(""),
    [error, fail] = useState(""),
    [files, setFiles] = useState<File[]>([]),
    [busy, setBusy] = useState(""),
    [space, setSpace] = useState<Space>(),
    [auth, setAuth] = useState<Auth>({}),
    [fresh, setFresh] = useState(false);
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    const [, page, id] = location.pathname.split("/");
    if (page === "s" || page === "admin") {
      const admin = page === "admin";
      const key =
        location.hash.slice(1) || sessionStorage.getItem("key:" + id) || "";
      const a = admin ? { admin: id, key } : { code: id };
      if (admin && location.hash)
        history.replaceState(null, "", location.pathname);
      setAuth(a);
      api({ ...a, action: "get" })
        .then(({ space }) => {
          if (admin) sessionStorage.setItem("key:" + id, key);
          setSpace(space);
          setRoute("space");
        })
        .catch((e) =>
          setRoute(
            e.status === 403
              ? "key"
              : e.status === 404 || e.status === 400
                ? "expired"
                : "retry",
          ),
        );
    } else setRoute(page === "access" ? "access" : "home");
  }, []);

  function pick(list: File[]) {
    const additions = accepted(list);
    const next = [...files, ...additions];
    if (
      next.length > 100 ||
      next.reduce((n, f) => n + f.size, 0) > 100 * 1024 * 1024
    )
      return toast.error("Choose up to 100 files and 100 MB");
    if (
      new Set(next.map((f) => f.name.toLowerCase().trim())).size !== next.length
    )
      return toast.error("Choose files with different names");
    setFiles(next);
  }
  async function share() {
    if (busy || (!message.trim() && !files.length)) return;
    setBusy("Sharing…");
    fail("");
    let a: Auth | undefined;
    try {
      const out = await api({
        action: "create",
        settings: {
          title: files.length
            ? message.trim()
              ? "Message & files"
              : "Shared files"
            : "Message",
          description: message.trim() ? message : "",
          downloads: true,
          uploads: false,
          expires: null,
        },
      });
      a = { admin: out.space.id, key: out.key! };
      let latest = out.space;
      for (const [i, file] of files.entries()) {
        setBusy("Uploading " + (i + 1) + " of " + files.length);
        latest = (await api({ ...a, action: "upload" }, file)).space;
      }
      try {
        sessionStorage.setItem("key:" + a.admin, a.key!);
      } catch {}
      setAuth(a);
      setSpace(latest);
      setRoute("done");
      window.scrollTo(0, 0);
    } catch (e) {
      if (a) await api({ ...a, action: "destroy" }).catch(() => {});
      fail((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  return (
    <>
      <header>
        <nav>
          <a className="brand" href="/">
            <img alt="" src="/icon.svg" />
            Note<span>Drop</span>
          </a>
          <Button
            variant="outline"
            disabled={!!busy}
            onClick={() => {
              fail("");
              setRoute(route === "home" ? "access" : "home");
              if (route !== "home" && route !== "access") {
                write("");
                setFiles([]);
              }
              history.replaceState(null, "", "/");
            }}
          >
            {route === "home" ? (
              <>
                <KeyRound />
                Enter code
              </>
            ) : (
              <>
                <Send />
                Share
              </>
            )}
          </Button>
        </nav>
      </header>
      {route === "home" ? (
        <motion.main
          className="home quick"
          initial={{ opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <h1>
            Share Anything.{" "}
            <span>
              Instantly.
              <svg viewBox="0 0 250 16" aria-hidden>
                <path
                  d="M3 13Q100 -6 246 9Q251 11 246 12Q120 4 4 16Z"
                  fill="#62bcff"
                />
              </svg>
            </span>
          </h1>
          <p>Share a message, notes, or files with a simple code.</p>
          <form
            className="card compose"
            onSubmit={(e) => {
              e.preventDefault();
              share();
            }}
          >
            <fieldset className="grid gap-4 min-w-0" disabled={!!busy}>
              <textarea
                aria-label="Message"
                placeholder="Type or paste a message, notes, or a link…"
                rows={4}
                maxLength={50000}
                value={message}
                onChange={(e) => write(e.target.value)}
              />
              <Drop pick={pick} />
              {files.map((f, i) => (
                <div
                  className="flex gap-2 items-center text-left min-w-0"
                  key={i}
                >
                  <Paperclip size={17} />
                  <span className="truncate flex-1">{f.name}</span>
                  <small>{sizes(f.size)}</small>
                  <button
                    aria-label={"Remove " + f.name}
                    type="button"
                    onClick={() => setFiles(files.filter((_, j) => i !== j))}
                  >
                    <X size={18} />
                  </button>
                </div>
              ))}
              {error && (
                <p role="alert" className="text-red-600">
                  {error}
                </p>
              )}
              <Button disabled={!!busy || (!message.trim() && !files.length)}>
                <Send />
                {busy || "Share"}
              </Button>
            </fieldset>
          </form>
          <div className="trust">
            <span>
              <ShieldCheck color="#10b981" />
              Anyone with the code can view what you share.
            </span>
          </div>
        </motion.main>
      ) : route === "done" && space ? (
        <main className="panel card text-center grid gap-5">
          <CheckCircle2 size={42} className="mx-auto text-emerald-500" />
          <h2>Your share code</h2>
          <output className="code select-all rounded-xl bg-indigo-50 p-5">
            {space.code}
          </output>
          <Button
            onClick={() =>
              navigator.clipboard
                .writeText(space.code)
                .then(() => toast.success("Code copied"))
                .catch(() => toast.error("Select the code to copy it"))
            }
          >
            <Copy />
            Copy code
          </Button>
          <button
            className="text-slate-500"
            onClick={() => {
              history.replaceState(null, "", "/admin/" + space.id);
              setRoute("space");
            }}
          >
            Manage
          </button>
        </main>
      ) : route === "space" && space ? (
        <Dashboard key={space.id} initial={space} auth={auth} fresh={fresh} />
      ) : route === "loading" ? (
        <main className="panel card animate-pulse h-72" />
      ) : (
        <main className="panel card">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const v = String(
                new FormData(e.currentTarget).get("code"),
              ).trim();
              if (route === "key") {
                sessionStorage.setItem("key:" + auth.admin, v);
                location.reload();
              } else location.assign("/s/" + v.toUpperCase());
            }}
          >
            <KeyRound color="#4f46e5" />
            <h2>
              {route === "key"
                ? "Admin key"
                : legacy
                  ? "Enter previous code"
                  : "Enter 6-digit code"}
            </h2>
            {route === "expired" && (
              <p role="alert">Invalid code. Check the code and try again.</p>
            )}
            {route === "retry" && (
              <p role="alert">Unable to load. Try again in a few minutes.</p>
            )}
            <input
              autoFocus
              required
              aria-label="Code"
              name="code"
              className={route === "key" ? "" : "code"}
              key={String(legacy)}
              inputMode={route === "key" || legacy ? "text" : "numeric"}
              onInput={(e) => {
                if (route !== "key" && !legacy)
                  e.currentTarget.value = e.currentTarget.value.replace(
                    /[^0-9]/g,
                    "",
                  );
              }}
              placeholder={
                route === "key"
                  ? "Private key"
                  : legacy
                    ? "Previous code"
                    : "123456"
              }
              pattern={
                route === "key"
                  ? undefined
                  : legacy
                    ? "[A-Za-z0-9]{6}"
                    : "[0-9]{6}"
              }
              maxLength={route === "key" ? 100 : 6}
            />
            <Button>
              Open
              <ArrowRight />
            </Button>
            {route !== "key" && (
              <button
                type="button"
                className="text-slate-500 text-xs"
                onClick={() => setLegacy(!legacy)}
              >
                {legacy
                  ? "Use a 6-digit code"
                  : "Have an older code with letters?"}
              </button>
            )}
          </form>
        </main>
      )}
    </>
  );
}
