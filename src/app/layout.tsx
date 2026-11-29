import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "The Night Shift", description: "Replay of a recorded run. Demo data." };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
