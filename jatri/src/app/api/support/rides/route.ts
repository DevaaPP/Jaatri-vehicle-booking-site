import Booking from "@/models/booking.model";
import { validId } from "@/lib/supportPolicy";
import { handleSupport, requireRole, response, SupportError } from "@/lib/supportServer";
const limit = 6;
export async function GET(req: Request) {
  return handleSupport(async()=>{
    const actor=await requireRole("user","vendor");
    const cursor=new URL(req.url).searchParams.get("cursor");
    const filter: Record<string,unknown> = { [actor.role==="vendor"?"driver":"user"]: actor.id };
    if(cursor) {
      const [time,id,...rest]=cursor.split("|");
      if(rest.length||!validId(id)||!Number.isFinite(Date.parse(time)))throw new SupportError(400,"Invalid trip history cursor");
      filter.$or=[{createdAt:{$lt:new Date(time)}},{createdAt:new Date(time),_id:{$lt:id}}];
    }
    const rides=await Booking.find(filter).select("_id status createdAt scheduledPickupTime pickupAddress dropAddress fare").sort({createdAt:-1,_id:-1}).limit(limit+1).lean();
    const page=rides.slice(0,limit), last=page.at(-1);
    return response({rides:page.map(r=>({id:String(r._id),status:r.status,createdAt:r.createdAt,scheduledPickupTime:r.scheduledPickupTime,pickupAddress:r.pickupAddress,dropAddress:r.dropAddress,fare:r.fare})),
      nextCursor:rides.length>limit&&last?new Date(last.createdAt).toISOString()+"|"+String(last._id):null});
  });
}
