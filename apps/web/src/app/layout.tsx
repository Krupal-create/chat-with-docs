import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/hanken-grotesk";
import "@fontsource-variable/bricolage-grotesque";
import "./globals.css";

export const metadata: Metadata = {
  title: "Chat with your documents",
  description: "Ask questions and see where each answer came from.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-night text-chalk antialiased">{children}</body>
    </html>
  );
}
