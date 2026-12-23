import assert from "node:assert/strict";
import { before, beforeEach, afterEach, test } from "node:test";
import type { PGlite } from "@electric-sql/pglite";
import { freshDb } from "./db.ts";

let db: PGlite;
const id: Record<string, string> = {};
type Who = "admin" | "dispo" | "tc" | "stranger" | "disabled";

/** Run as a signed-in person, through the same role the Supabase API uses. */
async function as<T = Record<string, unknown>>(who: Who, sql: string, params: unknown[] = []) {
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id[who]]);
  await db.exec("savepoint s; set role authenticated");
  try {
    const r = await db.query<T>(sql, params);
    await db.exec("reset role");
    return r;
  } catch (e) {
    await db.exec("rollback to savepoint s; reset role");
    throw e;
  }
}
const count = async (who: Who, sql: string, p: unknown[] = []) => (await as(who, sql, p)).rows.length;
const changed = async (who: Who, sql: string, p: unknown[] = []) => (await as(who, sql, p)).affectedRows;
const denied = (who: Who, sql: string, p: unknown[] = []) =>
  assert.rejects(as(who, sql, p), /row-level security|permission denied|cannot move|Admins only|not found|own access/i);
const one = async (sql: string, p: unknown[] = []) =>
  Object.values((await db.query<Record<string, string>>(sql, p)).rows[0]!)[0]!;

before(async () => {
  db = await freshDb();
  for (const who of ["admin", "dispo", "tc", "stranger", "disabled"]) {
    id[who] = await one("insert into auth.users (email, raw_user_meta_data) values ($1, '{\"role\":\"admin\"}') returning id", [`${who}@crm.test`]);
  }
  await db.query("update profiles set role = 'admin', is_active = true where id = $1", [id.admin]);
  await db.query("update profiles set role = 'dispo', is_active = true where id = $1", [id.dispo]);
  await db.query("update profiles set role = 'tc', is_active = true where id = $1", [id.tc]);
  await db.query("update profiles set role = 'dispo', is_active = false where id = $1", [id.disabled]);

  id.lead = await one("insert into deals (street_address) values ('1 Lead St') returning id");
  id.deal = await one("insert into deals (street_address, stage) values ('2 Contract Ave', 'under_contract') returning id");
  await db.query("update deal_financials set contract_price = 100000, accepted_buyer_price = 112000 where deal_id = $1", [id.deal]);
  for (const d of [id.lead, id.deal]) {
    await db.query("insert into sellers (deal_id, full_name) values ($1, 'Seller')", [d]);
    await db.query("insert into tc_transactions (deal_id) values ($1) on conflict do nothing", [d]);
    await db.query("insert into tc_escrow (deal_id) values ($1) on conflict do nothing", [d]);
    await db.query("delete from tc_checklist_items where deal_id = $1", [d]);
    await db.query("insert into tc_checklist_items (deal_id, title, category) values ($1, 'Open title', 'title_lien')", [d]);
    await db.query("insert into activities (deal_id, body, visibility) values ($1, 'private', 'admin'), ($1, 'shared', 'team')", [d]);
    for (const c of ["psa", "photos"]) {
      await db.query("insert into documents (deal_id, category, file_name, storage_path) values ($1, $2, 'f', $3)", [d, c, `${d}/${c}/f`]);
      await db.query("insert into storage.objects (bucket_id, name) values ('deal-files', $1)", [`${d}/${c}/f`]);
    }
  }
  id.buyerA = await one("insert into buyers (entity_name) values ('A LLC') returning id");
  id.buyerB = await one("insert into buyers (entity_name) values ('B LLC') returning id");
  await db.query("insert into offers (deal_id, buyer_id, offer_amount, status) values ($1, $2, 112000, 'accepted'), ($1, $3, 90000, 'rejected')", [id.deal, id.buyerA, id.buyerB]);
});
beforeEach(() => db.exec("begin"));
afterEach(() => db.exec("rollback"));

/** Everything the Assigned gate asks for, apart from the accepted offer. */
async function readyToAssign() {
  await db.query("update buyers set pof_date = current_date where id = $1", [id.buyerA]);
  await db.query("insert into documents (deal_id, category, file_name, storage_path) values ($1::uuid, 'assignment', 'a', $1::text || '/assignment/a')", [id.deal]);
}

const tables = ["deals", "deal_financials", "deal_private", "sellers", "buyers", "offers", "tc_transactions",
  "tc_escrow", "tc_checklist_items", "activities", "documents", "team_settings", "notifications"];

test("every public table has row security on", async () => {
  const r = await db.query("select tablename from pg_tables where schemaname = 'public' and not rowsecurity");
  assert.deepEqual(r.rows, []);
});
test("new sign-ups and switched-off people see nothing, even if they claim to be admin", async () => {
  for (const who of ["stranger", "disabled"] as const)
    for (const t of tables) assert.equal(await count(who, `select * from ${t}`), 0, `${who} ${t}`);
});
test("signed-out visitors are refused", async () => {
  await db.exec("set role anon");
  await assert.rejects(db.query("select * from deals"), /permission denied/);
  await db.exec("rollback; begin");
});
test("nobody can promote themselves", async () => {
  for (const who of ["dispo", "tc", "stranger"] as const) {
    await denied(who, "update profiles set role = 'admin', is_active = true where id = auth.uid()");
    await denied(who, "select set_member_access($1, 'admin', true)", [id[who]]);
  }
  await denied("admin", "select set_member_access($1, 'tc', true)", [id.admin]);
});
test("admin sees every table and can switch people on", async () => {
  assert.equal(await count("admin", "select * from deals"), 2);
  assert.equal(await count("admin", "select * from deal_private"), 2);
  assert.equal(await count("admin", "select * from activities where body = 'private'"), 2);
  await as("admin", "select set_member_access($1, 'tc', true)", [id.stranger]);
  assert.equal(await count("stranger", "select * from deals"), 1);
});
test("Dispo and TC see contracted deals only", async () => {
  for (const who of ["dispo", "tc"] as const) {
    for (const t of ["deals", "sellers", "tc_transactions"])
      assert.equal(await count(who, `select * from ${t}`), 1, `${who} ${t}`);
    assert.equal(await count(who, "select * from deal_private"), 0);
    assert.equal(await count(who, "select * from activities where body = 'private'"), 0);
    assert.equal(await count(who, "select * from activities where body = 'shared'"), 1);
  }
});
test("Dispo and TC cannot edit, add or delete deals or prices", async () => {
  for (const who of ["dispo", "tc"] as const) {
    assert.equal(await changed(who, "update deals set arv_or_value = 1"), 0);
    assert.equal(await changed(who, "delete from deals"), 0);
    assert.equal(await changed(who, "update deal_financials set contract_price = 1"), 0);
    assert.equal(await changed(who, "update team_settings set dispo_can_see_contract_price = true"), 0);
    await denied(who, "insert into deals (street_address) values ('x')");
  }
});
test("contract price and the papers showing it stay hidden from Dispo until the toggle is on", async () => {
  const docs = "select * from documents where category = 'psa'";
  const files = "select * from storage.objects where name like '%/psa/%'";
  for (const q of ["select * from deal_financials", docs, files]) assert.equal(await count("dispo", q), 0, q);
  assert.equal(await count("dispo", "select * from documents where category = 'photos'"), 1);
  await as("admin", "update team_settings set dispo_can_see_contract_price = true");
  for (const q of ["select * from deal_financials", docs, files]) assert.equal(await count("dispo", q), 1, q);
});
test("TC reads price, spread and files on contracted deals", async () => {
  const r = await as<{ projected_spread: string }>("tc", "select projected_spread from deal_financials");
  assert.deepEqual(r.rows.map((x) => Number(x.projected_spread)), [12000]);
  assert.equal(await count("tc", "select * from storage.objects"), 2);
});
test("buyers: Dispo adds and edits but cannot delete; TC sees only the accepted buyer", async () => {
  assert.equal(await count("dispo", "select * from buyers"), 2);
  await as("dispo", "insert into buyers (entity_name) values ('C LLC')");
  assert.equal(await changed("dispo", "update buyers set is_vip = true"), 3);
  assert.equal(await changed("dispo", "delete from buyers"), 0);
  const r = await as<{ id: string }>("tc", "select id from buyers");
  assert.deepEqual(r.rows.map((x) => x.id), [id.buyerA]);
  assert.equal(await changed("tc", "update buyers set is_vip = true"), 0);
});
test("offers: Dispo manages them on contracted deals; TC sees the accepted one; one acceptance per deal", async () => {
  assert.equal(await count("dispo", "select * from offers"), 2);
  assert.equal(await count("tc", "select * from offers"), 1);
  await denied("dispo", "insert into offers (deal_id, buyer_id, offer_amount) values ($1, $2, 5)", [id.lead, id.buyerA]);
  await denied("tc", "insert into offers (deal_id, buyer_id, offer_amount) values ($1, $2, 5)", [id.deal, id.buyerA]);
  await assert.rejects(as("dispo", "update offers set status = 'accepted'"), /one_accepted_offer/);
});
test("TC runs checklist and escrow; Dispo sees EMD status only", async () => {
  const r = await as<{ completed_by: string }>("tc", "update tc_checklist_items set is_completed = true returning completed_by");
  assert.deepEqual(r.rows.map((x) => x.completed_by), [id.tc]);
  assert.equal(await changed("tc", "update tc_escrow set title_company = 'T'"), 1);
  assert.equal(await count("dispo", "select * from tc_checklist_items"), 0);
  assert.equal(await count("dispo", "select * from tc_escrow"), 0);
  assert.equal(await changed("dispo", "update tc_transactions set emd_status = 'cleared'"), 0);
});
test("stage moves stay inside each role's part of the pipeline", async () => {
  const move = "select move_deal_stage($1, $2)";
  await denied("tc", move, [id.deal, "emd_title_open"]);
  await denied("dispo", move, [id.deal, "closed_funded"]);
  await denied("dispo", move, [id.lead, "dispo_prep"]);
  await readyToAssign();
  await as("dispo", move, [id.deal, "assigned"]);
  await as("tc", move, [id.deal, "emd_title_open"]);
  await denied("dispo", move, [id.deal, "dispo_prep"]);
  assert.equal(await count("tc", "select * from activities where type = 'stage_change'"), 2);
  await denied("stranger", move, [id.deal, "assigned"]);
});
test("a deal moved back before contract disappears for Dispo and TC; dead needs a reason", async () => {
  await assert.rejects(as("admin", "update deals set stage = 'dead' where id = $1", [id.deal]), /dead_needs_reason/);
  await as("admin", "update deals set stage = 'dead', dead_reason = 'title_defect' where id = $1", [id.deal]);
  assert.equal(await count("dispo", "select * from deals"), 1);
  await as("admin", "update deals set stage = 'offer_sent' where id = $1", [id.deal]);
  assert.equal(await count("dispo", "select * from deals"), 0);
});
test("uploads are limited by role, category and folder", async () => {
  const put = "insert into storage.objects (bucket_id, name) values ('deal-files', $1)";
  await as("dispo", put, [`${id.deal}/assignment/a.pdf`]);
  await as("tc", put, [`${id.deal}/hud_alta/a.pdf`]);
  await denied("dispo", put, [`${id.deal}/psa/a.pdf`]);
  await denied("tc", put, [`${id.deal}/psa/a.pdf`]);
  await denied("dispo", put, [`${id.lead}/photos/a.jpg`]);
  await denied("dispo", put, ["not-a-deal/photos/a.jpg"]);
  assert.equal(await changed("tc", "delete from storage.objects"), 0);
  await denied("dispo", "insert into documents (deal_id, category, file_name, storage_path) values ($1, 'photos', 'x', $2)", [id.deal, `${id.deal}/psa/x`]);
});
test("people cannot write notes as someone else or rewrite history", async () => {
  const add = "insert into activities (deal_id, actor_id, visibility, body) values ($1, $2, 'team', 'hi')";
  await as("dispo", add, [id.deal, id.dispo]);
  await denied("dispo", add, [id.deal, id.admin]);
  assert.equal(await changed("dispo", "update activities set body = 'x'"), 0);
});
test("live sync covers the shared tables, and delete events carry only the id", async () => {
  const r = await db.query<{ tablename: string }>("select tablename from pg_publication_tables where pubname = 'supabase_realtime'");
  const live = r.rows.map((x) => x.tablename);
  for (const t of ["deals", "offers", "tc_transactions", "tc_checklist_items", "activities", "documents"]) assert.ok(live.includes(t), t);
  const full = await db.query("select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relreplident = 'f'");
  assert.deepEqual(full.rows, []);
});
test("a deal cannot go under contract until the terms and PSA are in, then the closing file is created", async () => {
  const go = () => as("admin", "select move_deal_stage($1, 'under_contract')", [id.lead]);
  await assert.rejects(go(), /inspection deadline, closing date/);
  await as("admin", "update deals set inspection_deadline = now(), closing_date = current_date where id = $1", [id.lead]);
  await assert.rejects(go(), /add: contract price$/);
  await as("admin", "update deal_financials set contract_price = 5 where deal_id = $1", [id.lead]);
  await db.query("delete from tc_checklist_items where deal_id = $1", [id.lead]);
  await go();
  assert.equal(await count("tc", "select * from tc_checklist_items where deal_id = $1", [id.lead]), 8);
  assert.equal(await count("tc", "select * from notifications where deal_id = $1", [id.lead]), 1);
  assert.equal(await count("dispo", "select * from notifications where user_id <> auth.uid()"), 0);
});
test("assigning needs paperwork and starts the EMD clock", async () => {
  const go = () => as("dispo", "select move_deal_stage($1, 'assigned')", [id.deal]);
  await assert.rejects(go(), /signed assignment file, buyer proof-of-funds date/);
  await readyToAssign();
  await go();
  const h = await one("select round(extract(epoch from emd_due_at - now()) / 3600)::text from deals where id = $1", [id.deal]);
  assert.equal(h, "48");
  assert.equal(await count("admin", "select * from notifications where body like 'Buyer assigned%'"), 1);
});
test("accepting an offer sets the spread; undoing it clears it", async () => {
  await as("dispo", "update offers set status = 'backup' where status = 'accepted'");
  await as("dispo", "update offers set status = 'accepted' where buyer_id = $1", [id.buyerB]);
  assert.equal(Number(await one("select projected_spread::text from deal_financials where deal_id = $1", [id.deal])), -10000);
});
test("private notes do not leak through mentions", async () => {
  const add = "insert into activities (deal_id, visibility, body, mentions) values ($1, $2, 'secret', array[$3]::uuid[])";
  await as("admin", add, [id.deal, "admin", id.tc]);
  await as("admin", add, [id.lead, "team", id.tc]);
  assert.equal(await count("tc", "select * from notifications where body like '%secret%'"), 0);
  await as("admin", add, [id.deal, "team", id.tc]);
  assert.equal(await count("tc", "select * from notifications where body like '%secret%'"), 1);
});
test("buyer import skips duplicates and is closed to TC; matching respects the buy box", async () => {
  const rows = JSON.stringify([
    { entity_name: "D", email: "D@x.com", asset_classes: ["sfr"], target_states: ["AL"] }, { entity_name: "D2", email: "d@x.com" },
    { entity_name: "E", phone: "1", target_states: ["TX"] }, { email: "nameless@x.com" }]);
  const run = (w: Who) => as<{ n: number }>(w, "select import_buyers($1) n", [rows]);
  assert.equal((await run("dispo")).rows[0]!.n, 2);
  assert.equal((await run("dispo")).rows[0]!.n, 0);
  await denied("tc", "select import_buyers($1)", [JSON.stringify([{ entity_name: "Z" }])]);
  await as("admin", "update deals set state = 'AL' where id = $1", [id.deal]);
  const m = await as<{ entity_name: string }>("dispo", "select entity_name from match_buyers($1)", [id.deal]);
  const names = m.rows.map((r) => r.entity_name);
  assert.ok(names.includes("D") && !names.includes("E"));
});
test("the first-admin function is out of reach from the app", async () => {
  await denied("tc", "select app.make_admin('tc@crm.test')");
});
