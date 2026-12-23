import type { Metadata } from "next";
export const metadata: Metadata = { title: "Referral rewards | Jaatri", robots: { index: false, follow: false } };
export default function ReferralLayout({ children }: Readonly<{ children: React.ReactNode }>) { return children; }
