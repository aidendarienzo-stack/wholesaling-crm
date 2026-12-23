"use client";
import { useState, type FormEvent } from "react";
import { ROLE_LABEL } from "@/lib/domain";
import { supabase, type Enum, type Row, type Tables } from "@/lib/supabase";
import { useData } from "./data";
import { Fields } from "./fields";
import { patch } from "./deal-panel";
import { Button } from "./ui/button";
import { Card, CardTitle } from "./ui/card";
import { Input, Select } from "./ui/input";

export function Team() {
  const { me, people, loadPeople, settings, refetchSettings, say } = useData();
  async function access(p: Row<"profiles">, role: string) {
    const { error } = await supabase().rpc("set_member_access", { p_user: p.id, p_role: (role || p.role || "dispo") as Enum<"team_role">, p_active: Boolean(role) });
    say(error?.message ?? "Access updated", Boolean(error)); await loadPeople();
  }
  async function set(c: Tables["team_settings"]["Update"]) {
    const { error } = await supabase().from("team_settings").update(c).eq("id", true);
    if (error) say(error.message, true);
    await refetchSettings(); return error?.message;
  }
  return (
    <div className="grid max-w-3xl gap-4">
      {me.role === "admin" && <>
        <Card className="grid gap-3"><CardTitle>Team</CardTitle>
          <p className="text-sm text-muted-foreground">Add a person in Supabase under Authentication, then give them a role here. New logins have no access until you do.</p>
          <ul className="divide-y">{people.map((p) => <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"><span><span className="font-medium">{p.full_name || p.email}</span><span className="block text-muted-foreground">{p.email}</span></span>
            {p.id === me.id ? <span>{ROLE_LABEL[me.role]} (you)</span> : <Select aria-label={`Role for ${p.email}`} className="h-9 w-56" value={p.is_active ? p.role ?? "" : ""} onChange={(e) => void access(p, e.target.value)}><option value="">No access</option>{Object.entries(ROLE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>}</li>)}</ul></Card>
        {settings && <Card className="grid gap-4"><CardTitle>Rules</CardTitle>
          <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 size-4 accent-primary" checked={settings.dispo_can_see_contract_price} onChange={(e) => void set({ dispo_can_see_contract_price: e.target.checked })} />
            <span>Let Dispo see the contract price, plus the PSA, addenda, payoffs and settlement statements that show it</span></label>
          <Fields row={settings} fields={[{ name: "max_all_in_pct", label: "Highest purchase plus rehab, as % of ARV", type: "number" }]} onSave={async (c) => (c.max_all_in_pct == null ? "Enter a percent" : set(c))} /></Card>}
      </>}
      <Profile me={people.find((p) => p.id === me.id) ?? me} reload={loadPeople} />
    </div>
  );
}

function Profile({ me, reload }: { me: Row<"profiles">; reload: () => Promise<void> }) {
  const { say } = useData();
  async function password(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const { error } = await supabase().auth.updateUser({ password: String(new FormData(form).get("password")) });
    say(error?.message ?? "Password changed", Boolean(error));
    if (!error) form.reset();
  }
  return (
    <Card className="grid gap-4"><CardTitle>Your profile</CardTitle>
      <Fields row={me} fields={[{ name: "full_name", label: "Name" }, { name: "phone", label: "Phone", type: "tel" }]} onSave={async (c) => { if ("full_name" in c) c.full_name ??= ""; const e = await patch("profiles", "id", me.id, c); await reload(); return e; }} />
      <form onSubmit={password} className="flex max-w-md items-end gap-2"><label className="grid flex-1 gap-1 text-sm"><span className="text-muted-foreground">New password (at least 12 characters)</span><Input name="password" type="password" autoComplete="new-password" minLength={12} required /></label><Button variant="outline">Change</Button></form></Card>
  );
}
