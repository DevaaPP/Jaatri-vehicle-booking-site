export const dynamic = "force-dynamic";
export const revalidate = 0;

import { auth } from "@/auth";
import dbConnect from "@/lib/db";
import Booking from "@/models/booking.model";
import User from "@/models/user.model";
import { driverDayBounds, driverEarningsSeries } from "@/lib/driverDashboardMetrics";

export async function GET() {
  try {
    const session = await auth();
    const driverId = session?.user?.id;
    if (!driverId) return Response.json({ message: "Unauthorized" }, { status: 401 });
    await dbConnect();
    const user = await User.findById(driverId).select("role").lean();
    if (!user || !["vendor", "driver"].includes(String(user.role))) return Response.json({ message: "Forbidden" }, { status: 403 });
    const now = new Date();
    const { start, end } = driverDayBounds(now);
    const first = new Date(start.getTime() - 6 * 86_400_000);
    const trips = await Booking.find({
      driver: driverId,
      status: "completed",
      $or: [
        { completedAt: { $gte: first, $lt: end } },
        { completedAt: null, actualDropoffTime: { $gte: first, $lt: end } },
      ],
    }).select("completedAt actualDropoffTime partnerAmount fare").lean();
    return Response.json({ earnings: driverEarningsSeries(trips, now) });
  } catch (error) {
    console.error("Driver earnings query failed", error);
    return Response.json({ message: "Earnings unavailable" }, { status: 500 });
  }
}
