import { z } from "zod";

export const currencies = [
  "INR",
  "USD",
  "EUR",
  "GBP",
  "CAD",
  "AUD",
  "SGD",
  "AED",
] as const;
export type Currency = (typeof currencies)[number];
export const rateSchema = z
  .object({
    company: z.string().trim().max(150),
    role: z.string().trim().min(1).max(180),
    city: z.string().trim().max(100),
    currency: z.enum(currencies),
    low: z.number().positive().max(1e10),
    high: z.number().positive().max(1e10),
    source: z.string().trim().min(1).max(200),
  })
  .refine((item) => item.high >= item.low);
export type Rate = z.infer<typeof rateSchema>;
const annual = z.number().min(0).max(1e10);
export const offerSchema = z.object({
  currency: z.enum(currencies),
  base: annual,
  bonus: annual,
  equity: annual,
  benefits: annual,
  joining: annual,
  cost: annual,
  current: annual,
  target: annual,
  probability: z.number().int().min(0).max(100),
  vesting: z.number().int().min(1).max(10),
});
export type Offer = z.infer<typeof offerSchema>;
export const initialOffer: Offer = {
  currency: "INR",
  base: 0,
  bonus: 0,
  equity: 0,
  benefits: 0,
  joining: 0,
  cost: 0,
  current: 0,
  target: 0,
  probability: 100,
  vesting: 4,
};
export function allIn(offer: Offer) {
  const variable = (offer.bonus * offer.probability) / 100;
  const vest = offer.equity / offer.vesting;
  const ongoing = offer.base + variable + vest + offer.benefits - offer.cost;
  return {
    variable,
    vest,
    ongoing,
    first: ongoing + offer.joining,
    difference: ongoing - offer.current,
    change: offer.current
      ? Math.round(100 * (ongoing / offer.current - 1))
      : undefined,
    ask: Math.max(0, offer.target - offer.base),
  };
}

export const money = (amount: number, currency: Currency = "INR") =>
  new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(amount);

export function payRange(
  text: string,
  defaultCurrency?: Currency,
  period = "",
) {
  const input = text
    .replaceAll(",", "")
    .replace(/[\u2013\u2014]/g, "-")
    .toUpperCase()
    .trim();
  if (!input || /\b(?:HOUR(?:LY)?|HR|DAILY|WEEK(?:LY)?|PER DAY)\b/i.test(input))
    return;
  const codes = currencies.filter((code) => input.includes(code));
  if (codes.length > 1) return;
  const indian = /\u20b9|\bRS\.?\s*\d|\bLPA\b|\bLAKHS?\b/.test(input);
  const currency =
    codes[0] ??
    (indian
      ? "INR"
      : input.includes("\u20ac")
        ? "EUR"
        : input.includes("\u00a3")
          ? "GBP"
          : defaultCurrency);
  if (
    !currency ||
    (defaultCurrency && defaultCurrency !== currency) ||
    (currency === "INR" && /[$\u20ac\u00a3]/.test(input))
  )
    return;
  const cadence = `${input} ${period.toUpperCase()}`;
  const monthly = /MONTH|\/MO\b|PER MO\b/.test(cadence);
  const yearly = /YEAR|ANNUAL|ANNUM|\bLPA\b|\bPA\b|\/YR\b/.test(cadence);
  if (yearly === monthly) return;
  const matches = [
    ...input.matchAll(
      /(\d+(?:\.\d+)?)\s*(K|M(?!O)|LPA|LAKHS?|L\b|CR(?:ORE)?)?/g,
    ),
  ];
  if (!matches.length || matches.length > 2) return;
  if (matches.length === 2) {
    const separator = input.slice(
      matches[0].index! + matches[0][0].length,
      matches[1].index,
    );
    if (!/(?:-|\bTO\b)/.test(separator)) return;
  }
  const values = matches.map((item) => {
    const unit = item[2] ?? matches.at(-1)?.[2] ?? "";
    const factor =
      unit === "K"
        ? 1000
        : unit === "M"
          ? 1000000
          : unit.startsWith("L")
            ? 100000
            : unit.startsWith("CR")
              ? 10000000
              : 1;
    return Number(item[1]) * factor * (monthly ? 12 : 1);
  });
  const low = values[0],
    high = values.at(-1)!;
  if (!Number.isFinite(high) || low <= 0 || high < low || high > 1e10) return;
  return { currency, low, high, monthly };
}

export function importRates(table: unknown[][], source: string) {
  const [headers, ...rows] = table;
  const names = (headers ?? []).map((cell) =>
    String(cell).trim().toLowerCase().replaceAll(" ", "_"),
  );
  const accepted: Rate[] = [];
  for (const row of rows) {
    const get = (field: string) =>
      String(row[names.indexOf(field)] ?? "").trim();
    const stated = get("currency").toUpperCase();
    const currency = z.enum(currencies).safeParse(stated);
    if (stated && !currency.success) continue;
    const amount =
      get("annual") || get("monthly") || get("salary") || get("pay");
    const range = payRange(
      amount,
      currency.data,
      get("annual") ? "year" : get("monthly") ? "month" : get("period"),
    );
    if (!range) continue;
    const rate = rateSchema.safeParse({
      ...range,
      company: get("company"),
      role: get("role") || get("title"),
      city: get("city") || get("location"),
      source: get("source") || source,
    });
    if (rate.success) accepted.push(rate.data);
  }
  return { accepted, skipped: rows.length - accepted.length };
}

export function median(numbers: number[]) {
  if (!numbers.length) return;
  const sorted = [...numbers].sort((left, right) => left - right);
  const mid = Math.floor(numbers.length / 2);
  return numbers.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function benchmark(
  rates: Rate[],
  role: string,
  city: string,
  currency: Currency,
  company = "",
) {
  const matches = (field: string, query: string) =>
    field.toLowerCase().includes(query.trim().toLowerCase());
  const rows = rates.filter(
    (item) =>
      item.currency === currency &&
      matches(item.role, role) &&
      matches(item.city, city) &&
      matches(item.company, company),
  );
  return {
    rows,
    median: median(rows.map((rate) => (rate.low + rate.high) / 2)),
    low: rows.length ? Math.min(...rows.map((rate) => rate.low)) : undefined,
    high: rows.length ? Math.max(...rows.map((rate) => rate.high)) : undefined,
  };
}
