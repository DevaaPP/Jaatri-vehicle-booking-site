export const COUPON_DISCOUNT_TYPES = ["fixed", "percentage"] as const;
export const COUPON_STATUSES = ["draft", "published", "paused"] as const;
export const COUPON_CODE_PATTERN = /^[A-Z0-9][A-Z0-9-]{2,31}$/;
const INPUT_CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9-]{2,31}$/;
const MONEY_LIMIT = 10_000;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;

export type CouponDiscountType = typeof COUPON_DISCOUNT_TYPES[number];
export type CouponStatus = typeof COUPON_STATUSES[number];

export interface CouponTerms {
  title: string;
  description: string;
  discountType: CouponDiscountType;
  discountValue: number;
  maximumDiscount: number | null;
  startsAt: Date;
  endsAt: Date;
}

const TERM_FIELDS = ["title", "description", "discountType", "discountValue", "maximumDiscount", "startsAt", "endsAt"] as const;

export class CouponInputError extends Error {}

export function normalizeCouponCode(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 128) return null;
  const code = value.trim();
  return INPUT_CODE_PATTERN.test(code) ? code.toUpperCase() : null;
}

export function couponObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new CouponInputError("Enter valid coupon details.");
  }
  return value as Record<string, unknown>;
}

function requireAllowedKeys(input: Record<string, unknown>, fields: readonly string[]) {
  if (Object.keys(input).some((key) => !fields.includes(key))) {
    throw new CouponInputError("This request contains an unsupported coupon field.");
  }
}

function validatedText(value: unknown, label: string, maximum: number, required: boolean): string {
  if (typeof value !== "string" || value.length > maximum) {
    throw new CouponInputError(`${label} must be ${maximum} characters or fewer.`);
  }
  const text = value.trim();
  if (required && !text) throw new CouponInputError(`Enter a ${label.toLowerCase()}.`);
  return text;
}

export function isCouponAmount(value: unknown, limit = MONEY_LIMIT): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0.01
    && value <= limit && Number(value.toFixed(2)) === value;
}

function couponDate(value: unknown, label: string): Date {
  if (typeof value !== "string" || !DATE_PATTERN.test(value)) {
    throw new CouponInputError(`Enter a valid ${label} in UTC.`);
  }
  const date = new Date(value);
  const canonical = value.length === 24 ? value : value.replace("Z", ".000Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== canonical) {
    throw new CouponInputError(`Enter a valid ${label}.`);
  }
  return date;
}

function validateTerms(input: Record<string, unknown>): CouponTerms {
  const title = validatedText(input.title, "Title", 80, true);
  const description = validatedText(input.description === undefined ? "" : input.description, "Description", 240, false);
  const { discountType, discountValue } = input;
  if (discountType !== "fixed" && discountType !== "percentage") {
    throw new CouponInputError("Choose a fixed or percentage discount.");
  }
  if (!isCouponAmount(discountValue, discountType === "percentage" ? 100 : MONEY_LIMIT)) {
    throw new CouponInputError(discountType === "percentage"
      ? "Enter a discount from 0.01% to 100% with up to two decimal places."
      : "Enter a discount from ₹0.01 to ₹10,000 with up to two decimal places.");
  }
  let maximumDiscount: number | null = null;
  if (discountType === "percentage") {
    if (!isCouponAmount(input.maximumDiscount)) {
      throw new CouponInputError("Enter a maximum discount from ₹0.01 to ₹10,000 with up to two decimal places.");
    }
    maximumDiscount = input.maximumDiscount;
  } else if (input.maximumDiscount !== undefined && input.maximumDiscount !== null) {
    throw new CouponInputError("A fixed discount does not need a maximum discount.");
  }
  const startsAt = couponDate(input.startsAt, "start date");
  const endsAt = couponDate(input.endsAt, "end date");
  if (endsAt <= startsAt) throw new CouponInputError("The end date must be after the start date.");
  return { title, description, discountType, discountValue, maximumDiscount, startsAt, endsAt };
}

export function parseCouponCreation(value: unknown): CouponTerms & { code: string } {
  const input = couponObject(value);
  requireAllowedKeys(input, ["code", ...TERM_FIELDS]);
  const code = normalizeCouponCode(input.code);
  if (!code) throw new CouponInputError("Use 3–32 letters, numbers or hyphens for the code, starting with a letter or number.");
  return { code, ...validateTerms(input) };
}

type CouponEdit = { id: string; version: number } & (
  { type: "status"; status: "published" | "paused" }
  | { type: "terms"; changes: Record<string, unknown> }
);

export function parseCouponEdit(value: unknown): CouponEdit {
  const input = couponObject(value);
  const { id, version } = input;
  if (typeof id !== "string" || !COUPON_CODE_PATTERN.test(id)) {
    throw new CouponInputError("Select a valid coupon.");
  }
  if (typeof version !== "number" || !Number.isSafeInteger(version) || version < 0) {
    throw new CouponInputError("Reload the coupon before changing it.");
  }
  if (Object.hasOwn(input, "status")) {
    requireAllowedKeys(input, ["id", "version", "status"]);
    if (input.status !== "published" && input.status !== "paused") {
      throw new CouponInputError("Choose whether to publish or pause this coupon.");
    }
    return { type: "status", id, version, status: input.status };
  }
  requireAllowedKeys(input, ["id", "version", ...TERM_FIELDS]);
  const changes = Object.fromEntries(TERM_FIELDS.filter((key) => Object.hasOwn(input, key)).map((key) => [key, input[key]]));
  if (!Object.keys(changes).length) throw new CouponInputError("Enter at least one change.");
  return { type: "terms", id, version, changes };
}

export function applyCouponDraftEdit(before: CouponTerms, changes: Record<string, unknown>): CouponTerms {
  return validateTerms({
    title: before.title,
    description: before.description,
    discountType: before.discountType,
    discountValue: before.discountValue,
    maximumDiscount: before.maximumDiscount,
    startsAt: before.startsAt.toISOString(),
    endsAt: before.endsAt.toISOString(),
    ...changes,
  });
}
