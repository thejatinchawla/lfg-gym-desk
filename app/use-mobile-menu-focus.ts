"use client";

import type { Dispatch, KeyboardEvent, RefObject, SetStateAction } from "react";

export function useMobileMenuFocus(sidebarRef: RefObject<HTMLElement | null>, setOpen: Dispatch<SetStateAction<boolean>>) {
  return (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") { setOpen(false); return; }
    if (event.key !== "Tab") return;
    const focusable = Array.from(sidebarRef.current?.querySelectorAll<HTMLElement>("button:not(:disabled), a[href]") ?? []);
    if (!focusable.length) return;
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };
}
