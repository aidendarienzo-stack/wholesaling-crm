"use client";
import { useState } from "react";
import { words } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";
import { Input, Select } from "./ui/input";

export type Field = {
  name: string; label: string; wide?: boolean;
  type?: "text" | "money" | "number" | "date" | "datetime" | "select" | "check" | "area" | "list" | "tel" | "email";
  options?: readonly string[] | { value: string; label: string }[];
};
type Values = Record<string, unknown>;

const localInput = (iso: string) => { const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };
const show = (f: Field, v: unknown) =>
  v == null ? "" : f.type === "datetime" ? localInput(String(v)) : Array.isArray(v) ? v.join(", ") : String(v);
function parse(f: Field, s: string): unknown {
  const t = s.trim();
  if (f.type === "list") return t.split(/[,;]/).map((x) => x.trim()).filter(Boolean);
  if (!t) return null;
  if (f.type === "money" || f.type === "number") {
    const n = Number(t.replace(/[$,%\s]/g, ""));
    if (Number.isNaN(n)) throw new Error(`${f.label} must be a number`);
    return n;
  }
  return f.type === "datetime" ? new Date(t).toISOString() : t;
}
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Edits one record. Only changed fields are saved, so two people can work on different
 * fields at once. If someone else changed the same field meanwhile, it asks first.
 */
export function Fields({ fields, row, onSave, readOnly, saveLabel = "Save changes", always }: {
  fields: Field[]; row: Values; onSave: (changes: Values) => Promise<string | void>; readOnly?: boolean; saveLabel?: string; always?: boolean;
}) {
  const [draft, setDraft] = useState<Record<string, { text: string; base: unknown }>>({});
  const [msg, setMsg] = useState<string>();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const dirty = Object.keys(draft).length > 0;

  const edit = (f: Field, text: string) => {
    setMsg(undefined); setConfirm(false);
    setDraft((d) => ({ ...d, [f.name]: { text, base: d[f.name] ? d[f.name]!.base : row[f.name] } }));
  };
  async function save() {
    const changes: Values = {};
    const clash: string[] = [];
    try {
      for (const f of fields) {
        const d = draft[f.name];
        if (!d) continue;
        changes[f.name] = f.type === "check" ? d.text === "true" : parse(f, d.text);
        if (!same(row[f.name], d.base)) clash.push(`${f.label} is now "${show(f, row[f.name])}"`);
      }
    } catch (e) { return setMsg((e as Error).message); }
    if (clash.length && !confirm) {
      setConfirm(true);
      return setMsg(`A teammate just changed this. ${clash.join(". ")}. Save again to replace it with yours.`);
    }
    setBusy(true);
    const err = await onSave(changes);
    setBusy(false);
    if (err) return setMsg(err);
    setDraft({}); setMsg(undefined); setConfirm(false);
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map((f) => {
          const value = draft[f.name]?.text ?? show(f, row[f.name]);
          const opts = f.options?.map((o) => (typeof o === "string" ? { value: o, label: words(o) } : o));
          if (readOnly) return (
            <div key={f.name} className={cn("text-sm", f.wide && "sm:col-span-2")}>
              <p className="text-muted-foreground">{f.label}</p>
              <p className="whitespace-pre-wrap break-words">
                {value === "" ? "—" : f.type === "money" ? `$${Number(value).toLocaleString("en-US")}` : f.type === "check" ? (value === "true" ? "Yes" : "No")
                  : f.type === "datetime" ? new Date(String(row[f.name])).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }) : opts?.find((o) => o.value === value)?.label ?? value}
              </p>
            </div>);
          if (f.type === "check") return (
            <label key={f.name} className="flex items-center gap-2 self-end pb-2 text-sm">
              <input type="checkbox" className="size-4 accent-primary" checked={value === "true"} onChange={(e) => edit(f, String(e.target.checked))} />{f.label}
            </label>);
          return (
            <label key={f.name} className={cn("grid content-start gap-1 text-sm", f.wide && "sm:col-span-2")}>
              <span className="text-muted-foreground">{f.label}</span>
              {f.type === "select" ? (
                <Select value={value} onChange={(e) => edit(f, e.target.value)}><option value="">—</option>{opts?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
              ) : f.type === "area" ? (
                <textarea className="min-h-20 rounded-md border bg-card p-3 text-base sm:text-sm" value={value} onChange={(e) => edit(f, e.target.value)} />
              ) : (
                <Input type={f.type === "date" ? "date" : f.type === "datetime" ? "datetime-local" : f.type === "tel" || f.type === "email" ? f.type : "text"}
                  inputMode={f.type === "money" || f.type === "number" ? "decimal" : undefined} value={value} onChange={(e) => edit(f, e.target.value)} />
              )}
            </label>);
        })}
      </div>
      {msg && <p role="alert" className="text-sm text-destructive">{msg}</p>}
      {!readOnly && (dirty || always) && (
        <div className="flex gap-2"><Button size="sm" disabled={busy || !dirty}>{busy ? "Saving…" : saveLabel}</Button>
          {dirty && !always && <Button type="button" size="sm" variant="ghost" onClick={() => { setDraft({}); setMsg(undefined); }}>Discard</Button>}</div>
      )}
    </form>
  );
}
