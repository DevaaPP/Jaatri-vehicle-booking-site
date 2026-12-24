export type AccountRole = "user" | "vendor" | "admin" | "support" | undefined | null;

const hiddenRoutes = [/^\/sign-in$/, /^\/support(?:\/|$)/, /^\/book$/, /^\/checkout$/, /^\/ride\//, /^\/track\//, /^\/video-kyc\//, /^\/admin/, /^\/partner\/active-ride/, /^\/partner\/onboard/];

export function showsMobileBottomNav(path: string | null | undefined): boolean {
  return Boolean(path && !hiddenRoutes.some((pattern) => pattern.test(path)));
}

export function isAccountDestination(path: string): boolean {
  return ["/account", "/profile", "/settings", "/wallet", "/referral"].some(root => path === root || path.startsWith(root + "/"));
}

export function getAccountDestinations(role: AccountRole) {
  const destinations = [
    { id: "profile", href: "/profile", title: "Profile", description: "Personal information, verification and family." },
    ...(role === "admin" || role === "support" ? [] : [{
      id: "wallet",
      href: role === "vendor" ? "/partner/wallet" : "/wallet",
      title: role === "vendor" ? "Wallet & earnings" : "Wallet",
      description: role === "vendor" ? "Earnings, remittances and withdrawals." : "Ride balance, payments and refunds.",
    }]),
    { id: "settings", href: "/settings", title: "Settings", description: "Appearance, language, notifications and privacy." },
  ];
  return destinations;
}

export function staffWorkspace(role: AccountRole) {
  if (role === "admin") return { href: "/admin/dashboard", title: "Admin dashboard" };
  if (role === "support") return { href: "/support/dashboard", title: "Support workspace" };
  return null;
}
