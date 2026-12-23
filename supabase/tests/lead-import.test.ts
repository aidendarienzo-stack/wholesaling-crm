import assert from "node:assert/strict";
import { test } from "node:test";
import { amount, duplicateFinder, guessMapping, guessStage, toLead, type Cell, type Sheet } from "../../src/lib/lead-import.ts";
import { freshDb } from "./db.ts";

const heads = ["Stage", "Seller Name", "Phone", "Alt Phone", "Property Address", "City", "State", "Zip", "Property Type", "Asking Price", "Condition", "Notes", "Upload Date"];
const row = (o: Record<string, Cell>): Cell[] => heads.map((h) => o[h] ?? null);
const base = { Stage: "Declined", "Seller Name": "Pat Doe", Phone: "(555) 010-0001", "Alt Phone": "(555) 010-0002", "Property Address": "1 Test St", City: "Tampa", State: "fl", Zip: 7735, "Property Type": "Duplex / multifamily", "Asking Price": "$No asking price", Notes: "Call later", "Upload Date": new Date("2026-11-05T00:00:00Z") };
const sheet: Sheet = { name: "Leads", heads, rows: [] };
const map = guessMapping(heads);

test("matches columns and never uses one twice", () => {
  assert.equal(map.street_address, "Property Address");
  assert.equal(map.phone, "Phone");
  assert.equal(map.asset_class, "Property Type");
  const used = Object.values(map).filter(Boolean);
  assert.equal(new Set(used).size, used.length);
});
test("keeps what has no field of its own in the private notes", () => {
  const l = toLead(sheet, row(base), map, { Declined: "dead" })!;
  assert.equal(l.deal.stage, "dead");
  assert.equal(l.deal.state, "FL");
  assert.equal(l.deal.zip, "07735");
  assert.equal(l.deal.asset_class, "multifamily");
  assert.equal(l.deal.created_at?.slice(0, 10), "2026-11-05");
  assert.equal(l.asking, null);
  for (const t of ["Stage: Declined", "Alt Phone: (555) 010-0002", "Asking Price: $No asking price", "Call later"]) assert.ok(l.priv.motivation_notes?.includes(t), t);
  assert.equal(toLead(sheet, row(base), map, { Declined: "skip" }), null);
});
test("reads clean amounts only", () => {
  assert.deepEqual(["$130,000", "95k", "$0", "$n/a", "80-90k", 5000].map(amount), [130000, 95000, null, null, null, 5000]);
});
test("signed deals never land in a contract stage", () => {
  for (const s of ["Signed", "Under contract", "Pictures"]) assert.equal(guessStage(s), "offer_sent");
});
test("skips repeats but keeps two sellers at one address", () => {
  const dup = duplicateFinder([{ address: "1 Test St.", city: "Tampa", zip: null, phone: "555-010-0001" }]);
  assert.equal(dup({ address: "1 test st", city: "Tampa", zip: "33601", phone: "(555) 010-0001" }), true);
  assert.equal(dup({ address: "1 Test St", city: "Tampa", zip: "33601", phone: "(555) 010-0009" }), false);
  assert.equal(dup({ address: "1 Test St", city: "Ocala", zip: "34470", phone: null }), false);
});
test("the database accepts an imported lead from an admin and from nobody else", async () => {
  const db = await freshDb();
  const user = async (role: string) => {
    const { rows } = await db.query<{ id: string }>("insert into auth.users (email) values ($1) returning id", [`${role}@crm.test`]);
    await db.query("update profiles set role = $2::team_role, is_active = true where id = $1", [rows[0]!.id, role]);
    return rows[0]!.id;
  };
  const admin = await user("admin"), dispo = await user("dispo");
  const l = toLead(sheet, row(base), map, { Declined: "dead" })!;
  const add = async (who: string) => {
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [who]);
    await db.exec("set role authenticated");
    try {
      await db.query("insert into deals select * from jsonb_populate_record(null::deals, $1::jsonb || '{\"exit_strategy\":\"assignment\",\"updated_at\":\"2026-01-01\"}')", [JSON.stringify(l.deal)]);
      await db.query("insert into deal_private (deal_id, lead_source, motivation_notes) values ($1, $2, $3) on conflict (deal_id) do update set lead_source = excluded.lead_source, motivation_notes = excluded.motivation_notes", [l.deal.id, l.priv.lead_source, l.priv.motivation_notes]);
      await db.query("insert into deal_financials (deal_id, asking_price) values ($1, 5) on conflict (deal_id) do update set asking_price = excluded.asking_price", [l.deal.id]);
    } finally { await db.exec("reset role"); }
  };
  await assert.rejects(add(dispo), /row-level security/);
  await add(admin);
  const { rows } = await db.query<{ motivation_notes: string }>("select motivation_notes from deal_private where deal_id = $1", [l.deal.id]);
  assert.match(rows[0]!.motivation_notes, /Call later/);
});
