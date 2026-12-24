import { NextResponse } from "next/server";

// Retired public Baileys proxy: phone authentication now originates from the
// rate-limited Smart OTP gateway, not a public unofficial transport proxy.
export async function POST() {
  return NextResponse.json({ error: "Use the Jaatri sign-in or phone verification screen to request a code." },
    { status: 410, headers: { "Cache-Control": "no-store" } });
}
