import { describe, expect, it } from "vitest";
import Coupon from "@/models/coupon.model";

const fixture = {
  _id: "FIRST-RIDE", code: "FIRST-RIDE", title: "Welcome",
  discountType: "percentage", discountValue: 25, maximumDiscount: 20,
  startsAt: new Date("2099-01-01T00:00:00Z"), endsAt: new Date("2099-01-02T00:00:00Z"),
};

describe("coupon model", () => {
  it("uses the normalized code as immutable identity and starts as a draft", async () => {
    const coupon = new Coupon(fixture);
    await expect(coupon.validate()).resolves.toBeUndefined();
    expect(coupon).toMatchObject({ _id: "FIRST-RIDE", code: "FIRST-RIDE", status: "draft", version: 0 });
    expect(Coupon.schema.path("code").options.immutable).toBe(true);
    expect(Coupon.schema.indexes()).toEqual(expect.arrayContaining([
      [{ code: 1 }, expect.objectContaining({ unique: true })],
    ]));
  });

  it("validates cross-field rules even for direct model saves", async () => {
    for (const invalid of [
      { code: "ALTERNATE-CODE" },
      { _id: "lowercase-code", code: "lowercase-code" },
      { status: "archived" },
      { discountValue: 101 },
      { maximumDiscount: null },
      { maximumDiscount: 0 },
      { discountType: "fixed" },
      { endsAt: fixture.startsAt },
    ]) await expect(new Coupon({ ...fixture, ...invalid }).validate()).rejects.toThrow(/validation failed/i);
  });
});
