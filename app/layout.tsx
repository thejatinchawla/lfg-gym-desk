import type { Metadata } from "next";
import "./globals.css";
import CheckInToastProvider from "./check-in-toast";

export const metadata: Metadata = {
  title: "LFG · Front desk",
  description:
    "Lucky’s Fitness Gym member desk, attendance and reader simulator.",
  icons: { icon: "/lfg-mark.webp" },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body><CheckInToastProvider>{children}</CheckInToastProvider></body>
    </html>
  );
}
