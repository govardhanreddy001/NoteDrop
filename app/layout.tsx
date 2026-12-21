import "@fontsource-variable/inter";
import "./globals.css";
import { Toaster } from "sonner";
export const metadata = {
  title: "NoteDrop — Share Anything. Instantly.",
  description: "Share notes and files with a six-character code.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <Toaster richColors position="bottom-center" />
      </body>
    </html>
  );
}
