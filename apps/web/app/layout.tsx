import type { ReactNode } from "react";
import Link from "next/link";
import { copy } from "../lib/copy";
import "./globals.css";

export const metadata = {
  title: copy.appName,
  description: copy.tagline,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="shell-header">
          <Link href="/">{copy.appName}</Link>
          <span>{copy.tagline}</span>
        </header>
        {children}
      </body>
    </html>
  );
}
