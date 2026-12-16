import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { recordAuditLog } from "@/lib/auditLogger";
import {
  applyCouponDraftEdit,
  COUPON_CODE_PATTERN,
  CouponInputError,
  parseCouponCreation,
  parseCouponEdit,
} from "@/lib/coupons/adminCouponRules";
import connectDb from "@/lib/db";
import Coupon, { type ICoupon } from "@/models/coupon.model";
import User from "@/models/user.model";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 100;
const json = (data: unknown, status = 200) => NextResponse.json(data, {
  status,
  headers: { "Cache-Control": "private, no-store" },
});
const failure = (error: string, status: number) => json({ error }, status);
const unauthorized = () => failure("Admin access required.", 403);
const unavailable = () => failure("Coupon storage is temporarily unavailable. Try again shortly.", 503);
const conflict = () => failure("This coupon changed. Reload it before trying again.", 409);

async function verifyAdminRole(adminId: string): Promise<NextResponse | null> {
  if (!/^[0-9a-f]{24}$/i.test(adminId)) return unauthorized();
  if (!await connectDb()) return unavailable();
  // The JWT may still contain a role that was recently revoked or removed.
  if (!await User.exists({ _id: adminId, role: "admin" })) return unauthorized();
  return null;
}

function serializeCoupon(coupon: ICoupon) {
  return {
    id: coupon._id,
    code: coupon.code,
    title: coupon.title,
    description: coupon.description,
    discountType: coupon.discountType,
    discountValue: coupon.discountValue,
    maximumDiscount: coupon.maximumDiscount ?? null,
    startsAt: coupon.startsAt.toISOString(),
    endsAt: coupon.endsAt.toISOString(),
    status: coupon.status,
    version: coupon.version,
    createdAt: coupon.createdAt.toISOString(),
    updatedAt: coupon.updatedAt.toISOString(),
  };
}

async function readInput(req: NextRequest): Promise<unknown> {
  const contentType = req.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") throw new CouponInputError("Send coupon details as JSON.");
  return req.json().catch(() => { throw new CouponInputError("Enter valid coupon details."); });
}

function unexpected(error: unknown, operation: string) {
  if (error instanceof CouponInputError) return failure(error.message, 400);
  console.error(`Admin coupon ${operation} failed`, error);
  return failure("Coupons could not be updated or loaded. Try again shortly.", 500);
}

export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id || session.user.role !== "admin") return unauthorized();
    const cursor = req.nextUrl.searchParams.get("cursor");
    if (cursor !== null && !COUPON_CODE_PATTERN.test(cursor)) return failure("Select a valid coupon page.", 400);
    const denied = await verifyAdminRole(session.user.id);
    if (denied) return denied;
    const rows = await Coupon.find(cursor ? { _id: { $gt: cursor } } : {})
      .sort({ _id: 1 }).limit(PAGE_SIZE + 1).lean();
    const page = rows.slice(0, PAGE_SIZE);
    return json({
      coupons: page.map(serializeCoupon),
      nextCursor: rows.length > PAGE_SIZE ? page[PAGE_SIZE - 1]._id : null,
    });
  } catch (error) {
    return unexpected(error, "list");
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id || session.user.role !== "admin") return unauthorized();
    const terms = parseCouponCreation(await readInput(req));
    const denied = await verifyAdminRole(session.user.id);
    if (denied) return denied;
    const row = await Coupon.create({ ...terms, _id: terms.code, status: "draft" });
    const coupon = serializeCoupon(row);
    const audit = await recordAuditLog({
      adminId: session.user.id, adminEmail: session.user.email ?? undefined,
      action: "CREATE_COUPON_DRAFT", targetType: "COUPON", targetId: row._id, afterState: coupon, req,
    });
    return json({ coupon, auditRecorded: Boolean(audit) }, 201);
  } catch (error) {
    if (typeof error === "object" && error && "code" in error && error.code === 11000) {
      return failure("That code already belongs to a coupon. Choose a different code.", 409);
    }
    return unexpected(error, "create");
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id || session.user.role !== "admin") return unauthorized();
    const edit = parseCouponEdit(await readInput(req));
    const denied = await verifyAdminRole(session.user.id);
    if (denied) return denied;
    const before = await Coupon.findById(edit.id).lean();
    if (!before) return failure("Coupon not found.", 404);
    if (before.version !== edit.version) return conflict();

    let changes: Partial<ICoupon>;
    let action: string;
    if (edit.type === "terms") {
      if (before.status !== "draft") return failure("Only draft coupons can be edited. Create a new code to change published terms.", 409);
      changes = applyCouponDraftEdit(before, edit.changes);
      action = "UPDATE_COUPON_DRAFT";
    } else {
      if (before.status === edit.status) return json({ coupon: serializeCoupon(before) });
      if (edit.status === "paused" && before.status !== "published") {
        return failure("Publish a coupon before pausing it.", 409);
      }
      if (edit.status === "published" && before.endsAt <= new Date()) {
        return failure("Update the end date or create a new code before publishing.", 409);
      }
      changes = { status: edit.status };
      action = edit.status === "published" ? "PUBLISH_COUPON" : "PAUSE_COUPON";
    }

    const updated = await Coupon.findOneAndUpdate(
      { _id: edit.id, status: before.status, version: edit.version },
      { $set: changes, $inc: { version: 1 } },
      { returnDocument: "after", runValidators: true },
    );
    if (!updated) return conflict();

    const coupon = serializeCoupon(updated);
    const audit = await recordAuditLog({
      adminId: session.user.id, adminEmail: session.user.email ?? undefined,
      action, targetType: "COUPON", targetId: edit.id,
      beforeState: serializeCoupon(before), afterState: coupon, req,
    });
    return json({ coupon, auditRecorded: Boolean(audit) });
  } catch (error) {
    return unexpected(error, "edit");
  }
}
