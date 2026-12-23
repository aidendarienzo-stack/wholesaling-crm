import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

// Hosted copies read public/config.js, so the same build works for any project.
// Both values are safe to publish. The secret key never goes here.
declare global { interface Window { CRM_CONFIG?: { url?: string; key?: string } } }
const hosted = typeof window === "undefined" ? undefined : window.CRM_CONFIG;
const url = hosted?.url || process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = hosted?.key || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const isConfigured = Boolean(url && key);

let client: SupabaseClient<Database> | undefined;
/** The one browser client. Every permission is enforced by the database. */
export function supabase() {
  if (!url || !key) throw new Error("Supabase is not configured. See README.md.");
  return (client ??= createClient<Database>(url, key));
}

/** For code that takes the table name as a variable, where the client cannot infer row types. */
export const anyTable = (name: keyof Tables) => (supabase() as unknown as SupabaseClient).from(name);

export type Tables = Database["public"]["Tables"];
export type Row<T extends keyof Tables> = Tables[T]["Row"];
export type Enum<E extends keyof Database["public"]["Enums"]> = Database["public"]["Enums"][E];
