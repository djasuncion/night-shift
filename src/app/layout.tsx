import "@fontsource-variable/newsreader";
import "@fontsource-variable/source-sans-3";
import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "The Night Shift",
  description: "AI staff run an invented shop overnight. Replay of a recorded run with demo data.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
