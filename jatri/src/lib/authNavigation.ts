/** Only allow application page paths, never absolute or protocol-relative URLs. */
export function safeAuthReturn(value?: string | null): string {
  if (!value || value.length > 4096 || !value.startsWith("/") || value.startsWith("//") ||
      /[\\\u0000-\u001f\u007f]/.test(value)) return "/";
  try {
    const parsed = new URL(value, "https://jaatri.invalid");
    const decoded = decodeURIComponent(parsed.pathname);
    if (parsed.origin !== "https://jaatri.invalid" || decoded.startsWith("//") ||
        /[\\%\u0000-\u001f\u007f]/.test(decoded) ||
        /^\/(?:sign-in|api|_next)(?:\/|$)/i.test(decoded)) return "/";
    const knownPage = /^(?:\/|\/(?:book|booking|bookings|cancellation-refund|checkout|contact|cookies|explore|faq|fleet|grievance|group\/join|help\/requests|partner-terms|payment-terms|photo-credits|privacy|profile(?:\/student-verification)?|referral|safety|search|settings|terms|wallet)\/?|\/(?:admin|support|partner|partners|ride|track|video-kyc)(?:\/.*)?)$/.test(decoded);
    if (!knownPage) return "/";
    return parsed.pathname + parsed.search + parsed.hash;
  } catch { return "/"; }
}

export function signInHref(returnTo?: string | null, error?: string | null): string {
  const params = new URLSearchParams({ returnTo: safeAuthReturn(returnTo) });
  if (error) params.set("error", error);
  return "/sign-in?" + params.toString();
}

export function authDestination(role?: string | null, returnTo?: string | null): string {
  const target = safeAuthReturn(returnTo);
  const pathname = new URL(target, "https://jaatri.invalid").pathname;
  if (role === "admin") return pathname.startsWith("/admin/") ? target : "/admin/dashboard";
  if (role === "support") return pathname.startsWith("/support/") ? target : "/support/dashboard";
  if (role === "vendor") return /^\/partners?(?:\/|$)/.test(pathname) || pathname === "/help/requests" ? target : "/partners/dashboard";
  if (/^\/(?:admin|support|partners?)(?:\/|$)/.test(pathname) &&
      !/^\/partner\/onboard(?:\/|$)/.test(pathname)) return "/";
  return target;
}

export function isStaffAccount(role?: string | null): boolean {
  return role === "admin" || role === "support";
}
