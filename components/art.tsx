import {
  Folder,
  Image as Picture,
  FileText,
  FileArchive,
  Sheet,
} from "lucide-react";
import { ext } from "../lib/model";
export function FileIcon({
  name,
  folder = false,
}: {
  name: string;
  folder?: boolean;
}) {
  const e = ext(name),
    pdf = e === "pdf",
    doc = e === "docx",
    zip = e === "zip",
    img = ["png", "jpg", "jpeg", "webp", "gif"].includes(e);
  const Icon = img
    ? Picture
    : zip
      ? FileArchive
      : e === "xlsx"
        ? Sheet
        : FileText;
  return folder ? (
    <Folder size={34} fill="#c7d2fe" color="#6366f1" />
  ) : (
    <span
      className="fileIcon"
      style={{
        color: pdf
          ? "#ef4444"
          : doc
            ? "#2876ed"
            : zip
              ? "#ea9305"
              : img
                ? "#9254e9"
                : "#059669",
      }}
    >
      {pdf ? "PDF" : doc ? <b>W</b> : <Icon size={19} />}
    </span>
  );
}
export function Art() {
  return (
    <svg className="art" viewBox="0 0 270 150" fill="none" aria-hidden>
      <defs>
        <linearGradient id="cloud" x2=".3" y2="1">
          <stop stopColor="#929aff" />
          <stop offset=".55" stopColor="#6866f8" />
          <stop offset="1" stopColor="#4f46e5" />
        </linearGradient>
        <linearGradient id="paper" x2=".1" y2="1">
          <stop stopColor="white" />
          <stop offset="1" stopColor="#e5eaff" />
        </linearGradient>
        <filter id="shadow" x="-60%" y="-60%" width="220%" height="250%">
          <feDropShadow
            dx="0"
            dy="6"
            stdDeviation="6"
            floodColor="#4944ce"
            floodOpacity=".22"
          />
        </filter>
      </defs>
      <path
        d="M10 107C-8 55 88 53 52 99C28 124 28 72 94 82M183 89C255 66 236 41 222 54C196 82 270 91 259 53"
        stroke="#a5b4fc"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeDasharray="4 6"
      />
      <path
        d="M63 18q1 8 8 8-7 1-8 9-1-8-8-9 7 0 8-8M213 104q1 8 8 8-7 1-8 9-1-8-8-9 7 0 8-8"
        fill="#8388ff"
      />
      <circle cx="37" cy="116" r="3" fill="#7dd3fc" />
      <circle cx="193" cy="19" r="3" fill="#a5b4fc" />
      <g filter="url(#shadow)" transform="rotate(-21 92 80)">
        <rect x="61" y="43" width="61" height="73" rx="8" fill="white" />
        <rect x="67" y="50" width="49" height="47" rx="5" fill="#8bd7ff" />
        <circle cx="79" cy="62" r="5" fill="white" />
        <path d="M67 89L82 73L93 84L103 69L116 82V96H67Z" fill="#408af8" />
      </g>
      <g filter="url(#shadow)" transform="rotate(21 179 75)">
        <rect x="152" y="38" width="57" height="74" rx="8" fill="url(#paper)" />
        <rect x="164" y="51" width="47" height="23" rx="5" fill="#ff656c" />
        <text x="172" y="67" fill="white" fontSize="14" fontWeight="800">
          PDF
        </text>
      </g>
      <g filter="url(#shadow)">
        <path
          d="M103 22Q103 13 112 13H148L168 33V100H103Z"
          fill="url(#paper)"
        />
        <path d="M148 13V26Q148 33 155 33H168" fill="#c4caff" />
        <path
          d="M116 35h19M116 45h38M116 55h32"
          stroke="#9ca7ff"
          strokeWidth="4"
          strokeLinecap="round"
        />
      </g>
      <g filter="url(#shadow)">
        <path
          d="M100 132a24 24 0 0 1-2-48 36 36 0 0 1 70-3 26 26 0 1 1 4 51Z"
          fill="url(#cloud)"
          stroke="#d2d6ff"
          strokeWidth="1.4"
        />
        <path
          d="M135 115V79M120 94L135 79L150 94"
          stroke="white"
          strokeWidth="7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}
