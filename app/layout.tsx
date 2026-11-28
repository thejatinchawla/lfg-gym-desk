import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "LFG · Front desk",
  description:
    "Lucky’s Fitness Gym member desk, attendance and reader simulator.",
  icons: { icon: "/lfg-mark.webp" },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
