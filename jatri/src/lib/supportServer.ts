import { NextResponse } from "next/server";
import { auth } from "@/auth";
import connectDb from "@/lib/db";
import User from "@/models/user.model";
import AuditLog from "@/models/auditLog.model";
import { validId } from "./supportPolicy";

export class SupportError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export async function currentActor() {
  const session = await auth();
  if (!validId(session?.user?.id)) throw new SupportError(401, "Sign in required");
  if (!await connectDb()) throw new SupportError(503, "Service unavailable");
  const user = await User.findById(session.user.id).select("role isEmailVerified").lean();
  if (!user) throw new SupportError(401, "Sign in required");
  return { id: String(user._id), role: user.role, verified: user.isEmailVerified };
}
export async function requireRole(...roles: string[]) {
  const actor = await currentActor();
  if (!roles.includes(actor.role) || (actor.role === "support" && !actor.verified)) throw new SupportError(403, "Access denied");
  return actor;
}
export const response = (data: object, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
export async function handleSupport(fn: () => Promise<Response>) {
  try { return await fn(); }
  catch (error) {
    if (error instanceof SupportError) return response({ error: error.message }, error.status);
    if (error instanceof SyntaxError) return response({ error: "Invalid request" }, 400);
    return response({ error: "Unable to complete request. Try again." }, 503);
  }
}
export async function audit(actor: string, action: string, targetId: string, targetType = "SUPPORT_CASE") {
  await AuditLog.create({ admin: actor, action, targetId, targetType });
}
