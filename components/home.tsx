import { useState } from "react";
import { CloudUpload } from "lucide-react";
import { Art } from "./art";
import { formats } from "../lib/model";
export function Drop({
  pick,
  small = false,
}: {
  pick: (f: File[]) => void;
  small?: boolean;
}) {
  const [over, set] = useState(false);
  return (
    <label
      className={"drop " + (small ? "small " : "") + (over ? "over" : "")}
      onDragOver={(e) => {
        e.preventDefault();
        set(true);
      }}
      onDragLeave={() => set(false)}
      onDrop={(e) => {
        e.preventDefault();
        set(false);
        pick(Array.from(e.dataTransfer.files));
      }}
    >
      <input
        type="file"
        multiple
        className="sr-only"
        aria-label="Browse files"
        accept={formats.map((e) => "." + e).join(",")}
        onChange={(e) => {
          pick(Array.from(e.target.files || []));
          e.target.value = "";
        }}
      />
      {small ? <CloudUpload color="#4f46e5" /> : <Art />}
      <strong>{over ? "Drop to add files" : "Drag & drop files here"}</strong>
      <span>
        or <b className="text-indigo-600">browse files</b>
      </span>
      <small>PDF, images, documents, ZIP & more</small>
    </label>
  );
}
