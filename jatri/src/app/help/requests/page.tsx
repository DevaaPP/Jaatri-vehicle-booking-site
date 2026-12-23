import { redirect } from "next/navigation";
import { requireRole } from "@/lib/supportServer";
import HelpRequests from "@/features/support/components/HelpRequests";
export const dynamic = "force-dynamic";
export const metadata = { title: "My support requests | Jaatri", robots: { index: false, follow: false } };
export default async function HelpPage({ searchParams }: { searchParams: Promise<{ bookingId?: string }> }) {
  const actor = await requireRole("user", "vendor").catch(() => null);
  if (!actor) redirect("/");
  const { bookingId = "" } = await searchParams;
  return <HelpRequests bookingId={bookingId} />;
}
