"use client";

import { signInHref } from "@/lib/authNavigation";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { partnerAction } from "./PartnerWorkspace";

export default function StartDriverRegistration({ signedIn }: { signedIn: boolean }) {
  if (signedIn) return <Link href="/partner/onboard/vehicle" className={partnerAction}>
    Start registration <ArrowRight size={16} aria-hidden="true" />
  </Link>;

  return <Link href={signInHref("/partner/onboard/vehicle")} className={partnerAction}>
    Sign in to start <ArrowRight size={16} aria-hidden="true" />
  </Link>;
}
