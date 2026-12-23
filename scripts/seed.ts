// npm run seed        creates 3 test logins and 2 sample deals
// npm run seed:clean  removes exactly those and nothing else
import { randomBytes } from "node:crypto";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { createMember, db, must } from "./admin-client.ts";

const file = ".seed-logins.txt";
const logins = (["admin", "dispo", "tc"] as const).map((role) => ({ role, email: `test-${role}@crm.test` }));
const SAMPLE = "[SAMPLE]";

async function clean() {
  must(await db.from("deals").delete().like("street_address", `${SAMPLE}%`).select("id"));
  must(await db.from("buyers").delete().like("entity_name", `${SAMPLE}%`).select("id"));
  const found = must(await db.from("profiles").select("id").in("email", logins.map((l) => l.email)));
  for (const { id } of found) {
    const { error } = await db.auth.admin.deleteUser(id);
    if (error) throw new Error(error.message);
  }
  if (existsSync(file)) rmSync(file);
}

await clean();
if (process.argv.includes("--clean")) {
  console.log("Test logins and sample records removed.");
  process.exit(0);
}

const lines: string[] = [];
for (const { role, email } of logins) {
  const password = randomBytes(9).toString("base64url");
  await createMember(email, password, `Test ${role}`, role);
  lines.push(`${role.padEnd(6)} ${email}  ${password}`);
}
const deals = must(await db.from("deals").insert([
  { street_address: `${SAMPLE} 100 New Lead Ln`, city: "Tampa", state: "FL", county: "Hillsborough", stage: "new_lead" },
  { street_address: `${SAMPLE} 200 Under Contract Ave`, city: "Birmingham", state: "AL", county: "Jefferson",
    stage: "under_contract", closing_date: new Date(Date.now() + 12 * 864e5).toISOString().slice(0, 10),
    inspection_deadline: new Date(Date.now() + 4 * 864e5).toISOString(), arv_or_value: 200000, rehab_estimate: 30000, target_dispo_price: 100000 },
]).select("id, stage"));
const contracted = deals.find((d) => d.stage === "under_contract")!;
must(await db.from("deal_financials").update({ asking_price: 105000, contract_price: 88000 }).eq("deal_id", contracted.id).select());
must(await db.from("buyers").insert({ entity_name: `${SAMPLE} Buyer LLC`, asset_classes: ["sfr"], target_states: ["AL"] }).select());

writeFileSync(file, lines.join("\n") + "\n", { mode: 0o600 });
console.log(`Done. The three test logins are in ${file}`);
process.exit(0);
