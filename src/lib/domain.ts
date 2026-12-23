import type { Enum } from "./supabase";

export const ROLE_LABEL: Record<Enum<"team_role">, string> = {
  admin: "Admin / Acquisitions", dispo: "Dispositions", tc: "Transaction Coordinator",
};
export const STAGE_LABEL: Record<Enum<"deal_stage">, string> = {
  new_lead: "New lead", contacted: "Contacted / follow-up", underwriting: "Underwriting", offer_sent: "Offer sent",
  under_contract: "Under contract", dispo_prep: "Dispo prep", active_marketing: "Active marketing",
  offers_received: "Offers received", assigned: "Assigned", emd_title_open: "EMD and title open",
  due_diligence: "Due diligence", clear_to_close: "Clear to close", closed_funded: "Closed and funded", dead: "Dead",
};
type Stage = Enum<"deal_stage">;
const DISPO: Stage[] = ["dispo_prep", "active_marketing", "offers_received", "assigned"];
const TC: Stage[] = ["emd_title_open", "due_diligence", "clear_to_close", "closed_funded"];

/** Mirrors move_deal_stage() in the database, which has the final say. */
export function stagesFor(role: Enum<"team_role">, current: Stage): Stage[] {
  if (role === "admin") return (Object.keys(STAGE_LABEL) as Stage[]).filter((s) => s !== "dead" || current === "dead");
  if (role === "dispo") return current === "under_contract" || DISPO.includes(current) ? DISPO : [];
  return current === "assigned" || TC.includes(current) ? TC : [];
}
