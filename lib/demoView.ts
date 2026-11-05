"use client";

import { useSyncExternalStore } from "react";

// Which view the temporary demo tabs show (test site only): admin, manager or workers.
// Kept in this browser only (localStorage); it changes what the nav shows, never what the
// server allows. Wrapped in try/catch because storage can be blocked (private windows).

export type DemoView = "admin" | "manager" | "worker";
const KEY = "hr-tappa-demo-view";
const listeners = new Set<() => void>();

function read(): DemoView {
  try {
    const v = window.localStorage.getItem(KEY);
    return v === "manager" || v === "worker" ? v : "admin";
  } catch {
    return "admin";
  }
}

export function setDemoView(view: DemoView) {
  try {
    window.localStorage.setItem(KEY, view);
  } catch {
    // Storage blocked: the tab still navigates, it just isn't remembered.
  }
  listeners.forEach((l) => l());
}

export function useDemoView(): DemoView {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    read,
    () => "admin",
  );
}
