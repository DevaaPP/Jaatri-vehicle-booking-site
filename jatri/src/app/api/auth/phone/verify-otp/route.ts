import { NextResponse } from "next/server";

// Login must consume an account-bound challenge through Auth.js; linking
// must use the authenticated /phone/link route. Do not mutate a User's OTP
// or verification flag via this deprecated unbound endpoint.
export async function POST() {
  return NextResponse.json({ error: "Start a new verification using the Jaatri sign-in or account verification screen." },
    { status: 410, headers: { "Cache-Control": "no-store" } });
}
