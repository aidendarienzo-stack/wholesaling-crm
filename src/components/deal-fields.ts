import type { Field } from "./fields";
export const ASSETS = [{ value: "sfr", label: "Single family" }, { value: "multifamily", label: "Multifamily" }, { value: "commercial", label: "Commercial" }, { value: "land", label: "Land" }];
export const EXITS = ["assignment", "double_close", "novation", "subto", "seller_finance"] as const;
export const PROPERTY: Field[] = [
  { name: "street_address", label: "Street address", wide: true }, { name: "city", label: "City" }, { name: "state", label: "State" }, { name: "zip", label: "ZIP" }, { name: "county", label: "County" },
  { name: "parcel_apn", label: "Parcel number" }, { name: "asset_class", label: "Asset class", type: "select", options: ASSETS }, { name: "exit_strategy", label: "Exit strategy", type: "select", options: EXITS }];
export const DATES: Field[] = [
  { name: "next_follow_up_at", label: "Next follow-up", type: "datetime" }, { name: "psa_signed_date", label: "PSA signed", type: "date" },
  { name: "inspection_deadline", label: "Inspection deadline", type: "datetime" }, { name: "emd_due_at", label: "EMD due", type: "datetime" }, { name: "closing_date", label: "Closing date", type: "date" }];
export const VALUE: Field[] = [
  { name: "arv_or_value", label: "ARV or value", type: "money" }, { name: "rehab_estimate", label: "Rehab estimate", type: "money" }, { name: "target_dispo_price", label: "Price to buyers", type: "money" }];
export const INCOME: Field[] = [
  { name: "noi", label: "NOI (yearly)", type: "money" }, { name: "cap_rate", label: "Target cap rate %", type: "number" }, { name: "occupancy_pct", label: "Occupancy %", type: "number" },
  { name: "lease_type", label: "Lease type", type: "select", options: [{ value: "nnn", label: "NNN" }, { value: "gross", label: "Gross" }, { value: "modified_gross", label: "Modified gross" }, { value: "vacant", label: "Vacant" }] }];
export const LAND: Field[] = [{ name: "acreage", label: "Acreage", type: "number" }, { name: "zoning", label: "Zoning" }];
export const PRICES: Field[] = [
  { name: "asking_price", label: "Seller asking", type: "money" }, { name: "contract_price", label: "Contract price", type: "money" }, { name: "actual_net_fee", label: "Actual net fee", type: "money" }];
export const SELLER: Field[] = [
  { name: "full_name", label: "Name" }, { name: "phone", label: "Phone", type: "tel" }, { name: "email", label: "Email", type: "email" }, { name: "preferred_contact_method", label: "Best way to reach" },
  { name: "mailing_address", label: "Mailing address", wide: true }, { name: "dnc_flag", label: "Do not call", type: "check" }];
export const PRIVATE: Field[] = [{ name: "lead_source", label: "Lead source" }, { name: "motivation_notes", label: "Motivation and private notes", type: "area", wide: true }];
export const BUYER: Field[] = [
  { name: "entity_name", label: "LLC or trust" }, { name: "managing_member", label: "Managing member" }, { name: "contact_name", label: "Contact name" }, { name: "phone", label: "Phone", type: "tel" },
  { name: "email", label: "Email", type: "email" }, { name: "source", label: "Source", type: "select", options: [{ value: "investorlift_artemis", label: "InvestorLift Artemis" }, { value: "investorlift_god_mode", label: "InvestorLift God Mode" }, { value: "crexi", label: "Crexi" }, { value: "broker", label: "Broker" }, { value: "direct", label: "Direct" }, { value: "other", label: "Other" }] },
  { name: "asset_classes", label: "Asset types (sfr, multifamily, commercial, land)", type: "list" }, { name: "target_states", label: "States (FL, AL)", type: "list" }, { name: "target_counties", label: "Counties", type: "list" }, { name: "tags", label: "Tags", type: "list" },
  { name: "min_price", label: "Lowest price", type: "money" }, { name: "max_price", label: "Highest price", type: "money" }, { name: "pof_date", label: "Proof of funds date", type: "date" },
  { name: "is_vip", label: "VIP buyer", type: "check" }, { name: "notes", label: "Notes", type: "area", wide: true }];
export const ESCROW: Field[] = [
  { name: "title_company", label: "Title company" }, { name: "file_number", label: "File number" }, { name: "escrow_officer_name", label: "Escrow officer" },
  { name: "escrow_officer_phone", label: "Phone", type: "tel" }, { name: "escrow_officer_email", label: "Email", type: "email" }];
export const TRANSACTION: Field[] = [
  { name: "emd_status", label: "EMD status", type: "select", options: ["pending", "wired", "cleared", "forfeited"] }, { name: "emd_received_at", label: "EMD received", type: "datetime" },
  { name: "closing_type", label: "Closing type", type: "select", options: [{ value: "mail_away", label: "Mail away" }, { value: "in_person", label: "In person" }, { value: "ron", label: "Remote online notary" }] }];
