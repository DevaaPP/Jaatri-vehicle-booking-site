import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { normalizeCouponCode, parseCouponCreation } from "@/lib/coupons/adminCouponRules";

const mock = vi.hoisted(() => ({
  auth: vi.fn(), db: vi.fn(), find: vi.fn(), findById: vi.fn(),
  create: vi.fn(), update: vi.fn(), audit: vi.fn(), adminExists: vi.fn(),
}));
vi.mock("@/auth", () => ({ auth: mock.auth }));
vi.mock("@/lib/db", () => ({ default: mock.db }));
vi.mock("@/lib/auditLogger", () => ({ recordAuditLog: mock.audit }));
vi.mock("@/models/user.model", () => ({ default: { exists: mock.adminExists } }));
vi.mock("@/models/coupon.model", () => ({
  default: { find: mock.find, findById: mock.findById, create: mock.create, findOneAndUpdate: mock.update },
}));
import { GET, PATCH, POST } from "@/app/api/admin/coupons/route";

const staff = { user: { id: "0123456789abcdef01234567", role: "admin" } };
const exampleCoupon = {
  code: " first-ride ",
  title: "Welcome to Jaatri",
  description: "First ride offer",
  discountType: "percentage",
  discountValue: 10,
  maximumDiscount: 25.13,
  startsAt: "2099-01-01T00:00:00.000Z",
  endsAt: "2099-01-02T00:00:00.000Z",
};
const row = {
  ...parseCouponCreation(exampleCoupon), _id: "FIRST-RIDE", status: "draft", version: 0,
  createdAt: new Date("2026-12-16T00:00:00Z"), updatedAt: new Date("2026-12-16T00:00:00Z"),
};
const request = (method: "GET" | "POST" | "PATCH", data?: unknown, query = "") =>
  new NextRequest(`https://example.invalid/api/admin/coupons${query}`, {
    method, headers: { "Content-Type": "application/json" },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
  });
const draftLookup = (document: unknown = row) => mock.findById.mockReturnValue({ lean: async () => document });

beforeEach(() => {
  vi.resetAllMocks();
  mock.auth.mockResolvedValue(staff);
  mock.db.mockResolvedValue({});
  mock.adminExists.mockResolvedValue({ _id: staff.user.id });
  mock.audit.mockResolvedValue({});
});

describe("admin coupon validation", () => {
  it("canonicalizes ASCII codes without Unicode folding", () => {
    expect(normalizeCouponCode(" first-ride-2 ")).toBe("FIRST-RIDE-2");
    for (const code of ["ßale", "Ｆirst", "số 23", "a", "-hi", "test_ride", "a".repeat(33), []]) {
      expect(normalizeCouponCode(code)).toBeNull();
    }
  });

  it("rejects invalid dates, coercion, precision, percentages without caps and unknown settings", () => {
    for (const fields of [
      { startsAt: "2099-02-31T00:00:00.000Z" },
      { startsAt: exampleCoupon.endsAt },
      { discountValue: "10" },
      { discountValue: true },
      { discountValue: 0.011 },
      { discountValue: 100.01 },
      { maximumDiscount: null },
      { maximumDiscount: 10000.01 },
      { maximumDiscount: "25" },
      { discountType: "fixed" },
      { discountType: "fixed", maximumDiscount: null, discountValue: 10001 },
      { scope: "all-rides" },
      { title: "a".repeat(81) },
      { description: 10 },
      { status: "published" },
    ]) expect(() => parseCouponCreation({ ...exampleCoupon, ...fields })).toThrow();
    expect(parseCouponCreation({
      ...exampleCoupon, discountType: "fixed", maximumDiscount: null, discountValue: 30.05,
    })).toMatchObject({ discountValue: 30.05, maximumDiscount: null });
  });
});

describe("admin coupon routes", () => {
  it("denies non-admin list, create and mutation before storage access", async () => {
    for (const session of [null, { user: { role: "admin" } }, { user: { id: "fixture", role: "user" } }, { user: { id: "fixture", role: "vendor" } }]) {
      mock.auth.mockResolvedValue(session);
      expect((await GET(request("GET"))).status).toBe(403);
      expect((await POST(request("POST", exampleCoupon))).status).toBe(403);
      expect((await PATCH(request("PATCH", { id: row._id, version: 0, status: "published" }))).status).toBe(403);
    }
    expect(mock.db).not.toHaveBeenCalled();
  });

  it("denies cached admin sessions when the persisted admin role was revoked", async () => {
    mock.adminExists.mockResolvedValue(null);
    expect((await GET(request("GET"))).status).toBe(403);
    expect((await POST(request("POST", exampleCoupon))).status).toBe(403);
    expect((await PATCH(request("PATCH", { id: row._id, version: 0, status: "published" }))).status).toBe(403);
    expect(mock.adminExists).toHaveBeenCalledWith({ _id: staff.user.id, role: "admin" });
    expect(mock.find).not.toHaveBeenCalled();
    expect(mock.create).not.toHaveBeenCalled();
    expect(mock.update).not.toHaveBeenCalled();
  });

  it("returns a private, bounded, cursor-paged list without writing", async () => {
    const ids = Array.from({ length: 101 }, (_, n) => `COUPON-${String(n).padStart(3, "0")}`);
    const limit = vi.fn().mockReturnValue({ lean: async () => ids.map((_id) => ({ ...row, _id })) });
    const sort = vi.fn().mockReturnValue({ limit });
    mock.find.mockReturnValue({ sort });
    const response = await GET(request("GET", undefined, "?cursor=COUPON-000"));
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mock.find).toHaveBeenCalledWith({ _id: { $gt: "COUPON-000" } });
    expect(sort).toHaveBeenCalledWith({ _id: 1 });
    expect(limit).toHaveBeenCalledWith(101);
    const result = await response.json();
    expect(result.coupons).toHaveLength(100);
    expect(result.nextCursor).toBe("COUPON-099");
    expect(mock.create).not.toHaveBeenCalled();
  });

  it("fails closed when storage is unavailable or a mutation is not JSON", async () => {
    mock.db.mockResolvedValue(null);
    expect((await POST(new NextRequest("https://example.invalid/api/admin/coupons", {
      method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify(exampleCoupon),
    }))).status).toBe(400);
    expect(mock.db).not.toHaveBeenCalled();
    expect((await GET(request("GET"))).status).toBe(503);
    expect((await POST(request("POST", exampleCoupon))).status).toBe(503);
    expect((await PATCH(request("PATCH", { id: row._id, version: 0, status: "published" }))).status).toBe(503);
    expect(mock.find).not.toHaveBeenCalled();
    expect(mock.findById).not.toHaveBeenCalled();
    expect(mock.create).not.toHaveBeenCalled();
  });

  it("creates and audits only a normalized draft; handles duplicate identity", async () => {
    mock.create.mockResolvedValueOnce(row).mockRejectedValueOnce({ code: 11000 });
    const created = await POST(request("POST", exampleCoupon));
    expect(created.status).toBe(201);
    expect(await created.json()).toMatchObject({
      coupon: { code: "FIRST-RIDE", id: "FIRST-RIDE", status: "draft", version: 0 },
      auditRecorded: true,
    });
    expect(mock.create).toHaveBeenCalledWith(expect.objectContaining({ _id: "FIRST-RIDE", code: "FIRST-RIDE", status: "draft" }));
    expect(mock.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "CREATE_COUPON_DRAFT", targetId: row._id }));
    expect((await POST(request("POST", exampleCoupon))).status).toBe(409);
    expect((await POST(request("POST", { ...exampleCoupon, status: "published" }))).status).toBe(400);
    expect(mock.create).toHaveBeenCalledTimes(2);
  });

  it("allows only draft term edits, without code or mixed status changes", async () => {
    draftLookup();
    mock.update.mockResolvedValue({ ...row, discountValue: 20, version: 1 });
    const body = { id: row._id, version: 0 };
    expect((await PATCH(request("PATCH", { ...body, discountValue: 20 }))).status).toBe(200);
    expect(mock.update).toHaveBeenCalledWith(
      { _id: row._id, status: "draft", version: 0 },
      { $set: expect.objectContaining({ discountValue: 20, maximumDiscount: 25.13 }), $inc: { version: 1 } },
      expect.anything(),
    );
    for (const edit of [
      { ...body, code: "OTHER-CODE" }, { ...body, status: "published", discountValue: 50 }, { ...body, status: "draft" },
    ]) expect((await PATCH(request("PATCH", edit))).status).toBe(400);
    draftLookup({ ...row, status: "paused" });
    expect((await PATCH(request("PATCH", { ...body, title: "New title" }))).status).toBe(409);
    expect(mock.update).toHaveBeenCalledTimes(1);
  });

  it("requires valid transition windows and protects against stale or concurrent writes", async () => {
    const publish = { id: row._id, version: 0, status: "published" };
    draftLookup({ ...row, endsAt: new Date("2000-01-01T00:00:00Z") });
    expect((await PATCH(request("PATCH", publish))).status).toBe(409);
    draftLookup();
    expect((await PATCH(request("PATCH", { ...publish, status: "paused" }))).status).toBe(409);
    expect((await PATCH(request("PATCH", { ...publish, version: 9 }))).status).toBe(409);
    expect(mock.update).not.toHaveBeenCalled();
    mock.update.mockResolvedValueOnce(null).mockResolvedValueOnce({ ...row, status: "published", version: 1 });
    expect((await PATCH(request("PATCH", publish))).status).toBe(409);
    const response = await PATCH(request("PATCH", publish));
    expect(await response.json()).toMatchObject({ coupon: { status: "published", version: 1 } });
    expect(mock.update).toHaveBeenCalledWith(
      { _id: row._id, version: 0, status: "draft" },
      { $set: { status: "published" }, $inc: { version: 1 } },
      expect.anything(),
    );
    expect(mock.audit).toHaveBeenCalledOnce();
    expect(mock.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "PUBLISH_COUPON" }));
  });

  it("can pause and resume a live coupon without changing its terms", async () => {
    for (const [before, after, version] of [["published", "paused", 1], ["paused", "published", 2]] as const) {
      draftLookup({ ...row, status: before, version });
      mock.update.mockResolvedValue({ ...row, status: after, version: version + 1 });
      const response = await PATCH(request("PATCH", { id: row._id, version, status: after }));
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ coupon: { status: after, discountValue: 10 } });
      expect(mock.update).toHaveBeenCalledWith(
        { _id: row._id, status: before, version },
        { $set: { status: after }, $inc: { version: 1 } },
        expect.anything(),
      );
    }
  });
});
