// npm run team:add -- --email you@company.com --name "Full Name" --role admin|dispo|tc
import { randomBytes } from "node:crypto";
import { parseArgs } from "node:util";
import { createMember } from "./admin-client.ts";

const { values: v } = parseArgs({ options: { email: { type: "string" }, name: { type: "string" }, role: { type: "string" } } });
if (!v.email || !v.name || (v.role !== "admin" && v.role !== "dispo" && v.role !== "tc")) {
  console.error('Usage: npm run team:add -- --email you@company.com --name "Full Name" --role admin|dispo|tc');
  process.exit(1);
}
const password = randomBytes(12).toString("base64url");
await createMember(v.email, password, v.name, v.role);
console.log(`Added ${v.name} as ${v.role}.\nTemporary password: ${password}\nThey can change it from the app after signing in.`);
process.exit(0);
