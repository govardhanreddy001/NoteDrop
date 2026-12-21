import { useState } from "react";
import {
  Check,
  Copy,
  Link2,
  Send,
  Paperclip,
  MessageSquareText,
  Files,
  Download,
  Pencil,
  Trash2,
  X,
  Power,
  ShieldCheck,
  ArrowUpRight,
  Eye,
  ChevronDown,
} from "lucide-react";
import { toast } from "sonner";
import { type Space, type Message, sizes, formats } from "../lib/model";
import { Modal, accepted } from "./app";
import { Button } from "./ui/button";

type Send = (action: string, data?: object, file?: File) => Promise<unknown>;
function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, tick] = useState(false);
  const [manual, open] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      tick(true);
      setTimeout(() => tick(false), 1800);
    } catch {
      open(true);
    }
  }
  return (
    <>
      <button
        className="copyBtn"
        title={label}
        aria-label={label}
        onClick={copy}
      >
        {copied ? <Check /> : label === "Copy link" ? <Link2 /> : <Copy />}
        {label !== "Copy message" && (copied ? "Copied" : label)}
      </button>
      {manual && (
        <Modal title={label} close={() => open(false)}>
          <textarea
            readOnly
            autoFocus
            onFocus={(e) => e.target.select()}
            value={value}
          />
        </Modal>
      )}
    </>
  );
}
export function Access({
  s,
  admin,
  send,
  online,
}: {
  s: Space;
  admin: boolean;
  send: Send;
  online: boolean;
}) {
  const [closing, close] = useState(false),
    [expanded, expand] = useState(false),
    [saving, wait] = useState(false);
  async function change(k: "editing" | "uploads" | "downloads") {
    wait(true);
    try {
      await send("permissions", {
        permissions: { [k]: !s[k] },
      });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const url = location.origin + "/s/" + s.code + "/" + s.id;
  return (
    <aside className="access">
      <section className="card pass">
        <div className="flex items-center justify-between">
          <h2>Share code</h2>
          <span className={"pill " + (!online ? "offline" : "")}>
            <i />
            {online ? "Live" : "Reconnecting"}
          </span>
        </div>
        <output className="digits" aria-label="Share code">
          {s.code}
        </output>
        <div className="copyBar">
          <CopyButton value={s.code} label="Copy code" />
          <CopyButton value={url} label="Copy link" />
        </div>
        {admin && (
          <a
            className="previewAs"
            href={url}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Eye />
            Preview as recipient
            <ArrowUpRight />
          </a>
        )}
      </section>
      <div className={"accessOptions" + (expanded ? " expanded" : "")}>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls="accessDetails"
          className="accessSummary"
          onClick={() => expand(!expanded)}
        >
          <ShieldCheck />
          Recipient access
          <small>{s.editing ? "Editing on" : "Editing off"}</small>
          <ChevronDown />
        </button>
        <div id="accessDetails">
          <section className="card rights">
            <h2>
              <ShieldCheck />
              Recipient access
            </h2>
            {admin ? (
              <>
                {(
                  [
                    ["editing", "Edit messages", MessageSquareText],
                    ["uploads", "Upload files", Files],
                    ["downloads", "Download files", Download],
                  ] as const
                ).map(([k, label, Icon]) => (
                  <button
                    key={k}
                    disabled={saving}
                    role="switch"
                    aria-checked={s[k]}
                    onClick={() => change(k)}
                  >
                    <Icon />
                    {label}
                    <span />
                  </button>
                ))}
                <p>
                  {s.editing
                    ? "Anyone with the code or link can add and edit messages. Only you can delete them."
                    : "Only you can add or edit messages."}
                </p>
              </>
            ) : (
              <p>
                {s.editing
                  ? "You can add and edit messages."
                  : "Messages are read-only."}{" "}
                {s.uploads ? "You can upload files." : ""}{" "}
                {s.downloads ? "Downloads are on." : "Downloads are off."}
              </p>
            )}
          </section>
          {admin && (
            <button className="end" onClick={() => close(true)}>
              <Power />
              Close share
            </button>
          )}
        </div>
      </div>
      {closing && (
        <Modal title="Close this share?" close={() => close(false)}>
          <p>
            This will permanently remove the messages and files. The code and
            link will stop working for everyone.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => close(false)}>
              Cancel
            </Button>
            <Button
              disabled={saving}
              variant="destructive"
              onClick={async () => {
                wait(true);
                try {
                  await send("destroy");
                  sessionStorage.removeItem("key:" + s.id);
                  sessionStorage.removeItem("active");
                  location.replace("/");
                } catch (e) {
                  toast.error((e as Error).message);
                  wait(false);
                }
              }}
            >
              Close share
            </Button>
          </div>
        </Modal>
      )}
    </aside>
  );
}
export function Compose({
  s,
  admin,
  send,
  folder,
}: {
  s: Space;
  admin: boolean;
  send: Send;
  folder: string;
}) {
  const [text, write] = useState(""),
    [files, pick] = useState<File[]>([]),
    [busy, wait] = useState(""),
    [drag, hover] = useState(false);
  const allowText = admin || s.editing,
    allowFiles = admin || s.uploads;
  function attach(fs: File[]) {
    if (!allowFiles || busy) return;
    const next = [...files, ...accepted(fs)];
    if (new Set(next.map((f) => f.name.toLowerCase())).size !== next.length)
      return toast.error("Select files with different names");
    pick(next);
  }
  async function submit() {
    if (busy) return;
    wait("Sending…");
    try {
      if (text.trim() && allowText) {
        await send("post", { text });
        write("");
      }
      if (allowFiles)
        for (const [i, f] of files.entries()) {
          wait("Uploading " + (i + 1) + " of " + files.length);
          await send("upload", { parent: folder }, f);
          pick((old) => old.filter((v) => v !== f));
        }
      toast.success("Shared with everyone here");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      wait("");
    }
  }
  if (!allowText && !allowFiles) return null;
  return (
    <form
      className={"card postBox " + (drag ? "dragging" : "")}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      onDragOver={(e) => {
        e.preventDefault();
        if (allowFiles) hover(true);
      }}
      onDrop={(e) => {
        e.preventDefault();
        hover(false);
        attach(Array.from(e.dataTransfer.files));
      }}
      onDragLeave={() => hover(false)}
    >
      {allowText && (
        <textarea
          disabled={!!busy}
          aria-label="New message"
          placeholder="Write a message or paste a link…"
          rows={3}
          maxLength={50000}
          value={text}
          onChange={(e) => write(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && text.trim()) {
              e.preventDefault();
              submit();
            }
          }}
        />
      )}
      {allowFiles &&
        files.map((f) => (
          <div className="flex gap-3 items-center" key={f.name}>
            <span className="truncate">{f.name}</span>
            <small>{sizes(f.size)}</small>
            <button
              type="button"
              aria-label={"Remove " + f.name}
              disabled={!!busy}
              onClick={() => pick(files.filter((x) => x !== f))}
            >
              <X size={16} />
            </button>
          </div>
        ))}
      <div className="flex justify-between gap-3 items-center">
        {allowFiles ? (
          <label className="attach">
            <Paperclip />
            Attach files
            <input
              aria-label="Attach files"
              className="sr-only"
              disabled={!!busy}
              type="file"
              multiple
              accept={formats.map((v) => "." + v).join(",")}
              onChange={(e) => {
                attach(Array.from(e.target.files || []));
                e.target.value = "";
              }}
            />
          </label>
        ) : (
          <span />
        )}
        <Button
          disabled={
            !!busy ||
            (!(allowText && text.trim()) && !(allowFiles && files.length))
          }
        >
          <Send />
          {busy || "Send"}
        </Button>
      </div>
    </form>
  );
}
function LinkedText({ body }: { body: string }) {
  return (
    <p>
      {body.split(/(https?:\/\/[^\s<>"']+)/gi).map((chunk, i) => {
        if (i % 2 === 0) return chunk;
        try {
          const u = new URL(chunk);
          if (!u.username && !u.password)
            return (
              <a
                key={i}
                href={u.href}
                rel="noreferrer noopener"
                target="_blank"
              >
                {chunk}
                <ArrowUpRight size={14} />
              </a>
            );
        } catch {}
        return chunk;
      })}
    </p>
  );
}
export function Messages({
  s,
  admin,
  send,
}: {
  s: Space;
  admin: boolean;
  send: Send;
}) {
  const [draft, edit] = useState<Message>(),
    [remove, ask] = useState<Message>(),
    [saving, wait] = useState(false);
  const allow = admin || s.editing;
  async function change(m: Message, del = false) {
    wait(true);
    try {
      await send(del ? "removeMessage" : "edit", {
        id: m.id,
        revision: m.revision,
        text: m.body,
      });
      ask(undefined);
      edit(undefined);
      toast.success(del ? "Message deleted" : "Message updated");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      wait(false);
    }
  }
  if (!s.messages.length) return null;
  return (
    <section className="card stream">
      <h2>
        Messages <small>{s.messages.length}</small>
      </h2>
      {s.messages
        .slice()
        .reverse()
        .map((m) => (
          <article key={m.id}>
            <div className="meta">
              <b>{m.author === "Owner" ? "User" : m.author}</b>
              {m.time > 0 && (
                <time title={new Date(m.time).toLocaleString()}>
                  {new Date(m.time).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </time>
              )}
              {m.editedBy && (
                <small>
                  Edited by {m.editedBy === "Owner" ? "User" : m.editedBy}
                </small>
              )}
              <div className="ml-auto flex">
                <CopyButton value={m.body} label="Copy message" />
                {allow && (
                  <button
                    title="Edit message"
                    aria-label="Edit message"
                    onClick={() => edit(m)}
                  >
                    <Pencil />
                  </button>
                )}
                {admin && (
                  <button
                    title="Delete message"
                    aria-label="Delete message"
                    onClick={() => ask(m)}
                  >
                    <Trash2 />
                  </button>
                )}
              </div>
            </div>
            <LinkedText body={m.body} />
          </article>
        ))}
      {draft && (
        <Modal title="Edit message" close={() => edit(undefined)}>
          <textarea
            autoFocus
            rows={6}
            value={draft.body}
            maxLength={50000}
            onChange={(e) => edit({ ...draft, body: e.target.value })}
          />
          {!allow && <p>Editing is now off.</p>}
          <Button
            className="mt-4"
            disabled={!allow || saving || !draft.body.trim()}
            onClick={() => change(draft)}
          >
            Save changes
          </Button>
        </Modal>
      )}
      {remove && (
        <Modal title="Delete message?" close={() => ask(undefined)}>
          <p>This removes the message for everyone.</p>
          <Button
            className="mt-4"
            variant="destructive"
            disabled={saving}
            onClick={() => change(remove, true)}
          >
            Delete
          </Button>
        </Modal>
      )}
    </section>
  );
}
