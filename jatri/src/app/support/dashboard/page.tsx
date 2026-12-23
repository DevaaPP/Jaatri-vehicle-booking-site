import { redirect } from "next/navigation";
import { requireRole } from "@/lib/supportServer";
import SupportWorkspace from "@/features/support/components/SupportWorkspace";
export const dynamic = "force-dynamic";
export const metadata = { title: "Support operations | Jaatri", robots: { index: false, follow: false } };
export default async function SupportDashboard() {
  const actor = await requireRole("support", "admin").catch(() => null);
  if (!actor) redirect("/");
  return <SupportWorkspace admin={actor.role === "admin"} />;
}
