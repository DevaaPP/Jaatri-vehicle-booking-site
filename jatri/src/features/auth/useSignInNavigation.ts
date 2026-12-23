"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { signInHref } from "@/lib/authNavigation";

export default function useSignInNavigation() {
  const router = useRouter();
  return useCallback((returnTo?: string, error?: string) => {
    if (window.location.pathname === "/sign-in") return;
    router.push(signInHref(returnTo ?? (window.location.pathname + window.location.search + window.location.hash), error));
  }, [router]);
}
