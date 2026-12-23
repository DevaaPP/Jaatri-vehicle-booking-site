import { redirect } from "next/navigation";
import { signInHref } from "@/lib/authNavigation";
import Link from "next/link";
import { requireRole, SupportError } from "@/lib/supportServer";
import { validId } from "@/lib/supportPolicy";
import { getSupportIssue } from "@/lib/supportIssues";
import Booking from "@/models/booking.model";
import HelpRequests from "@/features/support/components/HelpRequests";
export const dynamic = "force-dynamic";
export const metadata = { title: "Help centre & support tickets | Jaatri", robots: { index: false, follow: false } };
export default async function HelpPage({ searchParams }: { searchParams: Promise<{ bookingId?: string; ticketId?: string; new?:string; issue?:string }> }) {
  const { bookingId = "", ticketId = "", new:compose, issue="" } = await searchParams;
  const query = new URLSearchParams(); if(validId(bookingId))query.set("bookingId",bookingId);if(validId(ticketId))query.set("ticketId",ticketId);if(compose==="1")query.set("new","1");if(issue)query.set("issue",issue);
  const actor = await requireRole("user", "vendor").catch((error:unknown) => error instanceof SupportError && error.status===503 ? "unavailable" as const : null);
  if(actor==="unavailable") return <main className="mx-auto max-w-xl p-6"><h1 className="text-2xl font-semibold">Help centre temporarily unavailable</h1><p className="mt-3">Your tickets have not been changed. Try again later or use our contact options.</p><Link className="mt-4 inline-flex min-h-11 items-center underline" href="/contact">Contact options</Link></main>;
  if (!actor) redirect(signInHref("/help/requests"+(query.size?"?"+query:"")));
  const linked = validId(bookingId) && await Booking.exists({_id:bookingId,[actor.role==="vendor"?"driver":"user"]:actor.id}) ? bookingId : "";
  return <HelpRequests bookingId={linked} invalidRide={!!bookingId&&!linked} partner={actor.role==="vendor"} initialTicket={validId(ticketId)?ticketId:undefined} initialCompose={compose==="1"} initialIssue={getSupportIssue(issue,actor.role,!!linked)?.key}/>;
}
