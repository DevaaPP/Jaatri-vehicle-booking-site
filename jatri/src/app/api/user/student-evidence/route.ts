import { createHash } from "node:crypto";
import Evidence, { evidenceMime } from "@/models/studentPrivateEvidence.model";
import { handleSupport, requireRole, response, SupportError } from "@/lib/supportServer";
import { rateLimiter } from "@/lib/rateLimit";

export async function POST(req: Request) {
  return handleSupport(async () => {
    const actor = await requireRole("user", "vendor");
    if (!actor.verified) throw new SupportError(403, "Verify your account email before submitting evidence.");
    if (!rateLimiter.check("student:evidence:"+actor.id, 5, 3600000).allowed) throw new SupportError(429, "Please try again later.");
    const form = await req.formData();
    const file = form.get("evidence");
    if (!(file instanceof Blob) || file.size > 2 * 1024 * 1024 || file.size < 12) throw new SupportError(400, "Choose a JPEG or PNG image up to 2 MB.");
    const bytes = Buffer.from(await file.arrayBuffer());
    const mime = evidenceMime(bytes);
    if (!mime || file.type !== mime) throw new SupportError(400, "Only genuine JPEG or PNG images are supported.");
    if (await Evidence.countDocuments({ owner: actor.id, expiresAt: { $gt: new Date() } }) >= 5) throw new SupportError(429, "Too many private evidence files. Contact support.");
    const saved = await Evidence.create({ owner: actor.id, bytes, mime, sha256: createHash("sha256").update(bytes).digest("hex"), expiresAt: new Date(Date.now()+30*86400000) });
    return response({ evidenceId: String(saved._id) }, 201);
  });
}
