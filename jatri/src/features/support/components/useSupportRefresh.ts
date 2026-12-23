"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { nextSupportRefreshDelay, SUPPORT_REFRESH_WINDOW_MS } from "@/lib/supportRefreshPolicy";

/** Single-flight recursive timeout, never a setInterval. Pauses when hidden,
 * offline, disabled, unmounted, or after five minutes without an explicit resume.
 * Visibility, focus, reconnect or a manual refresh start a fresh bounded window. */
export function useSupportRefresh({ enabled, active, refresh }: {
  enabled: boolean; active: boolean; refresh: (signal: AbortSignal) => Promise<void>;
}) {
  const refreshRef = useRef(refresh);
  const [paused, setPaused] = useState(false);
  const [offline, setOffline] = useState(false);
  const trigger = useRef<(hint?: boolean) => void>(() => {});
  const resume = useCallback(() => trigger.current(false), []);
  const hint = useCallback(() => trigger.current(true), []);
  useEffect(() => { refreshRef.current = refresh; }, [refresh]);
  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let deadline = Date.now() + SUPPORT_REFRESH_WINDOW_MS;
    let lastRefresh = Date.now();
    let controller: AbortController | undefined;
    let disposed = false;
    const visible = () => document.visibilityState === "visible";
    const clear = () => { if (timer !== undefined) clearTimeout(timer); timer = undefined; };
    const schedule = (isHint = false) => {
      clear();
      if (disposed || controller) return;
      const now = Date.now();
      const delay = nextSupportRefreshDelay({ visible: visible(), online: navigator.onLine, active, now, deadline, lastRefresh, hint: isHint });
      setOffline(!navigator.onLine);
      if (delay === null) {
        setPaused(now >= deadline || (visible() && navigator.onLine));
        return;
      }
      setPaused(false);
      timer = setTimeout(() => { void run(); }, delay);
    };
    const run = async () => {
      if (disposed || controller || !visible() || !navigator.onLine || Date.now() >= deadline) { schedule(); return; }
      controller = new AbortController();
      lastRefresh = Date.now();
      try { await refreshRef.current(controller.signal); }
      catch { /* UI owns the visible error state */ }
      finally { controller = undefined; if (!disposed) schedule(); }
    };
    const restart = (isHint = false) => {
      if (disposed) return;
      if (!isHint) { deadline = Date.now() + SUPPORT_REFRESH_WINDOW_MS; lastRefresh = 0; }
      schedule(isHint);
    };
    trigger.current = restart;
    const stateChanged = () => {
      if (!visible() || !navigator.onLine) { clear(); controller?.abort(); setOffline(!navigator.onLine); }
      else restart();
    };
    const focus = () => { if (visible() && navigator.onLine) restart(); };
    document.addEventListener("visibilitychange", stateChanged);
    window.addEventListener("online", stateChanged);
    window.addEventListener("offline", stateChanged);
    window.addEventListener("focus", focus);
    schedule();
    return () => {
      disposed = true; clear(); controller?.abort(); trigger.current = () => {};
      document.removeEventListener("visibilitychange", stateChanged);
      window.removeEventListener("online", stateChanged);
      window.removeEventListener("offline", stateChanged);
      window.removeEventListener("focus", focus);
    };
  }, [enabled, active]);
  return { paused, offline, resume, hint };
}
