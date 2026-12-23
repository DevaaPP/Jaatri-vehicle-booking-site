import { NextResponse } from "next/server";
import { auth } from "@/auth";
import connectDb from "@/lib/db";
import Booking, { type BookingStatus } from "@/models/booking.model";
import SafetyIncident from "@/models/safetyIncident.model";
import User from "@/models/user.model";
import Withdrawal from "@/models/withdrawal.model";
import { type OperationsSnapshot } from "@/features/admin/operationsSnapshot";

export const dynamic = "force-dynamic";

const responseHeaders = { "Cache-Control": "private, no-store" };
const queryTimeoutMs = 2_500;

function countRides(statuses: BookingStatus[]) {
  return Booking.countDocuments({ status: { $in: statuses } }).maxTimeMS(queryTimeoutMs).exec();
}

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id || session.user.role !== "admin") {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401, headers: responseHeaders });
    }

    await connectDb();

    const [dispatching, pickup, inProgress, online, withdrawals, safety] = await Promise.allSettled([
      countRides(["requested", "searching_driver", "auto_rematching"]),
      countRides(["driver_assigned", "confirmed", "driver_arriving", "driver_arrived", "arrived"]),
      countRides(["started", "ride_started", "ride_in_progress"]),
      User.countDocuments({ role: "vendor", isOnline: true }).maxTimeMS(queryTimeoutMs).exec(),
      Withdrawal.countDocuments({ status: "pending" }).maxTimeMS(queryTimeoutMs).exec(),
      SafetyIncident.countDocuments({ status: { $in: ["active", "investigating"] } }).maxTimeMS(queryTimeoutMs).exec(),
    ]);
    const count = (result: PromiseSettledResult<number>) => result.status === "fulfilled" ? result.value : null;

    const snapshot: OperationsSnapshot = {
      capturedAt: new Date().toISOString(),
      counts: {
        dispatchingRides: count(dispatching),
        pickupRides: count(pickup),
        inProgressRides: count(inProgress),
        onlineVendorAccounts: count(online),
        pendingWithdrawals: count(withdrawals),
        openSafetyIncidents: count(safety),
      },
    };
    return NextResponse.json(snapshot, { headers: responseHeaders });
  } catch {
    return NextResponse.json({ message: "Overview unavailable" }, { status: 503, headers: responseHeaders });
  }
}
