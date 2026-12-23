"use client";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { anyTable, supabase, type Row, type Tables } from "./supabase";

/** Tables whose key is not "id". */
const KEY: Partial<Record<keyof Tables, string>> = {
  deal_financials: "deal_id", deal_private: "deal_id", tc_transactions: "deal_id", tc_escrow: "deal_id",
};

export type LiveStatus = "connecting" | "live" | "offline";

/**
 * Loads a table and keeps it current. A change event only triggers a re-read, so what
 * is on screen always comes from the database. Also re-reads on reconnect and when the
 * window regains focus: nobody receives an event for a row they just lost access to.
 */
export function useLiveTable<T extends keyof Tables & string>(
  table: T,
  opts: { filter?: { column: keyof Row<T> & string; value: string }; orderBy?: keyof Row<T> & string; newestFirst?: boolean; limit?: number } = {},
) {
  const { filter, orderBy, newestFirst, limit } = opts;
  const column = filter?.column, value = filter?.value;
  const [rows, setRows] = useState<Row<T>[]>();
  const [error, setError] = useState<string>();
  const [status, setStatus] = useState<LiveStatus>("connecting");
  const channelId = useId();
  const latest = useRef(0);

  const refetch = useCallback(async () => {
    const mine = ++latest.current;
    const all: Row<T>[] = [];
    // The API returns at most 1000 rows per request, so read in pages.
    for (let from = 0; ; from += 1000) {
      let q = anyTable(table).select("*");
      if (column && value !== undefined) q = q.eq(column as string, value);
      if (orderBy) q = q.order(orderBy as string, { ascending: !newestFirst });
      const { data, error } = await q.order(KEY[table] ?? "id").range(from, from + 999);
      if (mine !== latest.current) return; // a newer read is on its way
      setError(error?.message);
      if (error) return;
      all.push(...(data as unknown as Row<T>[]));
      if (data.length < 1000 || (limit && all.length >= limit)) break;
    }
    setRows(all);
  }, [table, column, value, orderBy, newestFirst, limit]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = () => { clearTimeout(timer); timer = setTimeout(() => void refetch(), 80); };
    void refetch();
    const channel = supabase()
      .channel(`live:${table}:${channelId}`)
      // Not filtered here: delete events carry only the id, so a filter would drop them.
      .on("postgres_changes", { event: "*", schema: "public", table }, soon)
      .subscribe((s) => {
        setStatus(s === "SUBSCRIBED" ? "live" : "offline");
        if (s === "SUBSCRIBED") soon();
      });
    window.addEventListener("focus", soon);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", soon);
      void supabase().removeChannel(channel);
    };
  }, [table, channelId, refetch]);

  return { rows, error, status, refetch };
}
