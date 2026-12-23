export const money = (n: number | null | undefined) =>
  n == null ? "—" : Number(n).toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
/** A plain date (no time) is a calendar day, not midnight UTC. */
export const toDate = (v: string) => new Date(v.length === 10 ? `${v}T23:59:59` : v);
export const day = (v: string | null | undefined) =>
  v ? toDate(v).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—";
export const when = (v: string | null | undefined) =>
  v ? new Date(v).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—";
export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const hoursUntil = (v: string) => (toDate(v).getTime() - Date.now()) / 36e5;
export function countdown(v: string) {
  const h = hoursUntil(v), a = Math.abs(h);
  const t = a < 1 ? `${Math.round(a * 60)} min` : a < 48 ? `${Math.floor(a)} hr` : `${Math.floor(a / 24)} days`;
  return h < 0 ? `${t} overdue` : `${t} left`;
}
export const urgency = (v: string) => { const h = hoursUntil(v); return h < 24 ? "text-destructive" : h < 96 ? "text-warning" : "text-success"; };
export const words = (s: string) => { const t = s.replaceAll("_", " "); return t[0]!.toUpperCase() + t.slice(1); };
export const pofFresh = (d: string | null) => d != null && hoursUntil(d) > -30 * 24;

export function downloadCsv(name: string, rows: Record<string, unknown>[]) {
  if (!rows[0]) return;
  const cols = Object.keys(rows[0]);
  const cell = (v: unknown) => {
    let s = v == null ? "" : Array.isArray(v) ? v.join("; ") : String(v);
    if (typeof v === "string" && /^[=+\-@]/.test(s)) s = `'${s}`; // keep spreadsheets from running it as a formula
    return `"${s.replaceAll('"', '""')}"`;
  };
  const text = [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff", text], { type: "text/csv" }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
