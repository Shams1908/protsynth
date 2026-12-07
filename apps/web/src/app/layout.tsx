import type { Metadata } from "next";
import type { ReactNode } from "react";

import { AppShell } from "@/components/layout/AppShell";
import "@/styles/globals.css";

export const metadata: Metadata = {
  title: "ProtSynth — Evidence-Driven Protein Construct & Structural Intelligence",
  description:
    "Investigate arbitrary protein targets across sequences, constructs, 3D structures, and claim-level scientific literature.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
