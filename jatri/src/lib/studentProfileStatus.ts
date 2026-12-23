export function studentStatusLabel(status: string | null, unavailable = false): string {
  if (unavailable) return "Status unavailable";
  switch (status) {
    case "verified": return "Verified · concession active";
    case "pending": return "Application under review";
    case "rejected": return "Application not approved";
    case "expired": return "Verification expired";
    case "not_verified": return "Not verified";
    default: return "View verification status";
  }
}
