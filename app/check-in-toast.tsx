"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { Check, X } from "lucide-react";
import { browserAuth } from "../lib/supabase-browser";
import { memberCode, type Entry } from "../lib/gym";

const OverviewContext = createContext<(active: boolean) => void>(() => {});

export function useOverviewCheckInHighlight(active: boolean) {
  const setOverviewActive = useContext(OverviewContext);
  useEffect(() => {
    setOverviewActive(active);
    return () => setOverviewActive(false);
  }, [active, setOverviewActive]);
}

export default function CheckInToastProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const enabled = pathname !== "/login" && pathname !== "/reset-password";
  const [overviewActive, setOverviewActive] = useState(pathname === "/");
  const [arrival, setArrival] = useState<Entry | null>(null);
  const newestId = useRef<string | null | undefined>(undefined);
  const suppressToast = useRef(false);
  useEffect(() => {
    suppressToast.current = pathname === "/" && overviewActive;
    if (suppressToast.current) setArrival(null);
  }, [pathname, overviewActive]);

  useEffect(() => {
    if (!enabled) {
      newestId.current = undefined;
      return;
    }
    let live = true;
    let inFlight = false;
    let queued = false;
    const controller = new AbortController();
    const refresh = async () => {
      if (document.hidden) return;
      if (inFlight) { queued = true; return; }
      inFlight = true;
      try {
        const response = await fetch("/api/arrivals", { cache: "no-store", signal: controller.signal });
        if (!response.ok) return;
        const result = await response.json() as { entries: Entry[] };
        if (!live) return;
        const newest = result.entries[0];
        if (newestId.current !== undefined && newest && newest.id !== newestId.current && Date.now() - Date.parse(newest.at) < 120000 && !suppressToast.current)
          setArrival(newest);
        newestId.current = newest?.id ?? null;
      } catch {
        // A reconnect, focus, or the next live event will retry.
      } finally {
        inFlight = false;
        if (queued && live) { queued = false; void refresh(); }
      }
    };
    void refresh();
    const client = browserAuth();
    const changed = () => {
      void refresh();
      window.dispatchEvent(new Event("gym-desk:changed"));
    };
    const channel = client.channel("gym-desk-ui")
      .on("broadcast", { event: "changed" }, changed)
      .subscribe((state) => { if (state === "SUBSCRIBED") changed(); });
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      live = false;
      controller.abort();
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      void client.removeChannel(channel);
    };
  }, [enabled]);

  useEffect(() => {
    if (!arrival) return;
    const timer = window.setTimeout(() => setArrival(null), 12000);
    return () => window.clearTimeout(timer);
  }, [arrival]);

  return (
    <OverviewContext.Provider value={setOverviewActive}>
      {children}
      {arrival && !(pathname === "/" && overviewActive) && (
        <div className="check-in-toast" role="status" aria-live="polite">
          <span className="check-in-toast-icon" aria-hidden="true"><Check size={20} strokeWidth={3} /></span>
          <div className="check-in-toast-details">
            <strong>Just checked in</strong>
            <span>{arrival.name} · {memberCode(arrival.readerId)}</span>
            <Link href={`/members/${arrival.readerId}`} onClick={() => setArrival(null)}>View member</Link>
          </div>
          <button type="button" aria-label="Dismiss check-in notification" onClick={() => setArrival(null)}><X size={18} /></button>
        </div>
      )}
    </OverviewContext.Provider>
  );
}
