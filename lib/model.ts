export type Item = {
  id: string;
  name: string;
  parent: string;
  kind: string;
  size: number;
  time: number;
  count: number;
  blob: string;
};
export type Message = {
  id: string;
  body: string;
  time: number;
  revision: number;
  author: "Owner" | "Guest";
  editedBy?: "Owner" | "Guest";
};
export type Space = {
  messages: Message[];
  editing: boolean;
  id: string;
  code: string;
  title: string;
  description: string;
  expires: string | null;
  downloads: boolean;
  uploads: boolean;
  items: Item[];
  version: number;
};
export const max = 4 * 1024 * 1024,
  quota = 100 * 1024 * 1024;
export const sizes = (n: number) =>
  n >= 1048576
    ? (n / 1048576).toFixed(1) + " MB"
    : n >= 1024
      ? Math.ceil(n / 1024) + " KB"
      : n + " B";
export const formats =
  "pdf jpg jpeg png webp gif txt md docx pptx xlsx zip".split(" ");
export const ext = (s: string) => s.split(".").pop()!.toLowerCase();
