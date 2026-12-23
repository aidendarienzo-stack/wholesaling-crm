import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/lib/database.types.ts";

config({ path: ".env.local", quiet: true });
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Fill in NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.");
  process.exit(1);
}
export const db = createClient<Database>(url, key, { auth: { persistSession: false } });

export function must<T>(r: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (r.error) throw new Error(r.error.message);
  return r.data as NonNullable<T>;
}

type Role = Database["public"]["Enums"]["team_role"];
export async function createMember(email: string, password: string, full_name: string, role: Role) {
  const { data: { user }, error } = await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name } });
  if (error || !user) throw new Error(error?.message ?? "Could not create the login");
  must(await db.from("profiles").update({ role, is_active: true, full_name }).eq("id", user.id).select());
  return user.id;
}
