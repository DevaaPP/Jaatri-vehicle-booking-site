import { NextResponse } from "next/server";
import { Types } from "mongoose";
import { auth } from "@/auth";
import connectDb from "@/lib/db";
import User from "@/models/user.model";
import Booking from "@/models/booking.model";
import { parseRiderRatingSummary } from "@/lib/riderRating";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id || !Types.ObjectId.isValid(session.user.id)) {
      return NextResponse.json({ success: false }, { status: 401, headers });
    }
    await connectDb();
    const userId = new Types.ObjectId(session.user.id);
    // Read the account role from the database, not a potentially stale session role.
    const rider = await User.exists({ _id: userId, role: "user" });
    if (!rider) return NextResponse.json({ success: false }, { status: 403, headers });
    // Do not use User.rating: it can include ratings received as a driver and defaults to 5.
    // customerRating is the rating submitted BY the assigned driver ABOUT the passenger.
    const [summary] = await Booking.aggregate<{ average: number; count: number }>([
      { $match: { user: userId, status: "completed", driver: { $ne: null }, customerRating: { $type: "number", $gte: 1, $lte: 5 } } },
      { $group: { _id: null, average: { $avg: "$customerRating" }, count: { $sum: 1 } } },
    ]);
    const rating = parseRiderRatingSummary(summary ?? { average: null, count: 0 });
    if (!rating) return NextResponse.json({ success: false }, { status: 500, headers });
    return NextResponse.json({ success: true, rating }, { headers });
  } catch {
    // Unknown must not be rendered as an unrated or perfect account.
    return NextResponse.json({ success: false }, { status: 503, headers });
  }
}
