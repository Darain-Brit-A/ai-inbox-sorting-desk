import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/public-sans";
import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Sorting Desk",
  description: "Sort, prioritise and answer your email with AI help.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

// Applied before first paint so the page never flashes the wrong theme.
const themeScript = `try{var t=localStorage.getItem("desk-theme")||(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
