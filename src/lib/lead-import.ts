import type { Enum, Tables } from "./supabase";

export type Cell = string | number | boolean | Date | null | undefined;
export type Sheet = { name: string; heads: string[]; rows: Cell[][] };

/** Fields a lead file can fill, with the column names each one is matched to. */
export const TARGETS = [
  ["street_address", "Street address", /address|street/i], ["city", "City", /city/i], ["state", "State", /^state$|property.?state/i], ["zip", "ZIP", /zip|postal/i], ["county", "County", /county/i],
  ["asset_class", "Asset class", /asset|property.?type/i], ["full_name", "Seller name", /^(seller|owner|full)?\s*name$|^(seller|owner)$/i], ["phone", "Seller phone", /^(?!.*(alt|second|other)).*(phone|mobile|cell)/i], ["email", "Seller email", /e-?mail/i],
  ["dnc", "Do not call", /\bdnc\b|do.?not.?call/i], ["contact", "Best way to reach", /best.*(contact|time|way)/i], ["asking_price", "Asking price", /asking/i], ["arv", "ARV", /\barv\b|after.?repair/i], ["rehab", "Repairs", /repair|rehab/i],
  ["lead_source", "Lead source", /source/i], ["added", "Date added", /upload.?date|date.?added|created/i], ["stage", "Stage", /^(stage|status|pipeline.?stage)$/i], ["notes", "Notes", /notes|comments/i],
] as const satisfies readonly (readonly [string, string, RegExp])[];
export type Target = (typeof TARGETS)[number][0];
export type Mapping = Record<Target, string>;

/**
 * Stages a file may import into. Contract stages are left out: a deal has to pass the
 * price, dates and PSA checks to get there, and those only run when a deal is moved.
 */
export const IMPORT_STAGES = ["new_lead", "contacted", "underwriting", "offer_sent", "dead"] as const satisfies readonly Enum<"deal_stage">[];
export type StageChoice = (typeof IMPORT_STAGES)[number] | "skip";

export const text = (v: Cell) => (v == null ? "" : v instanceof Date ? v.toISOString().slice(0, 10) : String(v)).trim();

export function guessMapping(heads: string[]): Mapping {
  const used = new Set<string>();
  return Object.fromEntries(TARGETS.map(([k, , re]) => {
    const h = heads.find((x) => !used.has(x) && re.test(x.replaceAll("_", " "))) ?? "";
    if (h) used.add(h);
    return [k, h];
  })) as Mapping;
}

export function guessStage(s: string): StageChoice {
  if (/dead|declin|lost|reject|not interested/i.test(s)) return "dead";
  if (/sent|offer|sign|contract|pictures/i.test(s)) return "offer_sent";
  if (/ready|underwrit|analy/i.test(s)) return "underwriting";
  if (/think|contact|follow|nurtur|call/i.test(s)) return "contacted";
  return "new_lead";
}

/** Only a clean amount counts. Zero means "none given" in lead exports. */
export function amount(v: Cell): number | null {
  const m = text(v).replace(/[$,\s]/g, "").match(/^(\d+(?:\.\d+)?)([km]?)$/i);
  const n = m ? Number(m[1]) * ({ k: 1e3, m: 1e6 }[m[2]!.toLowerCase()] ?? 1) : 0;
  return n > 0 && n < 1e12 ? n : null;
}
const asset = (s: string): Enum<"asset_class"> =>
  /single|sfr|sfh/i.test(s) ? "sfr" : /multi|plex|apartment/i.test(s) ? "multifamily" : /commercial|retail|office|industrial/i.test(s) ? "commercial" : /land|\blot\b|acre/i.test(s) ? "land" : "sfr";
/** Midday, so the date is the same in every US time zone. */
function added(v: Cell): string | undefined {
  if (!text(v)) return;
  const d = v instanceof Date ? new Date(`${text(v)}T17:00:00Z`) : new Date(text(v));
  return Number.isNaN(d.getTime()) || d.getTime() > Date.now() ? undefined : d.toISOString();
}

export type Lead = {
  deal: Tables["deals"]["Insert"] & { id: string };
  seller: Tables["sellers"]["Insert"] | null;
  asking: number | null;
  priv: Tables["deal_private"]["Insert"];
};

export function toLead(sheet: Sheet, row: Cell[], map: Mapping, stages: Record<string, StageChoice>): Lead | null {
  const cell = (k: Target) => (map[k] ? row[sheet.heads.indexOf(map[k])] : undefined);
  const get = (k: Target) => text(cell(k)) || null;
  const stage = stages[get("stage") ?? ""] ?? "new_lead";
  if (stage === "skip") return null;
  const id = crypto.randomUUID();
  const name = get("full_name"), phone = get("phone"), email = get("email");
  const asking = amount(cell("asking_price")), arv = amount(cell("arv")), rehab = amount(cell("rehab"));
  const st = get("state")?.toUpperCase();
  const zip = get("zip");

  // Whatever has no field of its own, or did not fit its field, is kept in the private notes.
  const kept = new Set<string>([map.street_address, map.city, map.zip, map.county, map.full_name, map.phone, map.email, map.dnc, map.contact, map.lead_source, map.added, map.notes]);
  if (asking != null) kept.add(map.asking_price);
  if (arv != null) kept.add(map.arv);
  if (rehab != null) kept.add(map.rehab);
  if (st?.length === 2) kept.add(map.state);
  const seen = new Set<string>();
  const extra = sheet.heads.flatMap((h, i) => {
    const v = text(row[i]);
    if (!h || !v || kept.has(h) || (v.length > 12 && seen.has(v))) return [];
    seen.add(v);
    return [`${h}: ${v}`];
  });
  return {
    deal: { id, street_address: get("street_address") ?? `No address (${name ?? phone ?? "unknown seller"})`, city: get("city"), state: st?.length === 2 ? st : null, zip: zip && /^\d{3,4}$/.test(zip) ? zip.padStart(5, "0") : zip,
      county: get("county")?.replace(/\s+county$/i, "") ?? null, asset_class: asset(get("asset_class") ?? ""), stage, dead_reason: stage === "dead" ? "other" : null, arv_or_value: arv, rehab_estimate: rehab, created_at: added(cell("added")) ?? new Date().toISOString() },
    seller: name || phone || email ? { deal_id: id, full_name: name ?? "Unknown", phone, email, dnc_flag: /^(y|yes|true|1|dnc|x)$/i.test(get("dnc") ?? ""), preferred_contact_method: get("contact") } : null,
    asking,
    priv: { deal_id: id, lead_source: get("lead_source"), motivation_notes: [extra.join("\n"), get("notes")].filter(Boolean).join("\n\n") || null },
  };
}

export type Known = { address: string; city: string | null | undefined; zip: string | null | undefined; phone: string | null | undefined };
const squash = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const digits = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "").slice(-10);
/** Same street, no conflicting ZIP or city, and no conflicting phone: two sellers at one address both stay. */
export function duplicateFinder(existing: Known[]) {
  const by = new Map<string, Known[]>();
  const add = (k: Known) => { const a = squash(k.address); by.set(a, [...(by.get(a) ?? []), k]); };
  existing.forEach(add);
  const clash = (a: string, b: string) => Boolean(a && b && a !== b);
  return (k: Known) => {
    const hit = (by.get(squash(k.address)) ?? []).some((e) => !clash(digits(e.phone), digits(k.phone))
      && !(e.zip && k.zip ? clash(squash(e.zip), squash(k.zip)) : clash(squash(e.city), squash(k.city))));
    if (!hit) add(k);
    return hit;
  };
}
