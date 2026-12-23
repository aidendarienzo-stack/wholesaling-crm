"use client";
import { useCallback, useEffect, useState } from "react";
import { isConfigured, supabase, type Row } from "./supabase";

export type SessionState =
  | { status: "loading" | "signed-out" | "no-access" }
  | { status: "error"; message: string }
  | { status: "ready"; profile: Row<"profiles"> & { role: NonNullable<Row<"profiles">["role"]> } };

export function useSession() {
  const [state, setState] = useState<SessionState>({ status: "loading" });
  const [userId, setUserId] = useState<string | null>();

  useEffect(() => {
    if (!isConfigured) return;
    // Fires once with the stored session, then on every sign-in and sign-out.
    const { data } = supabase().auth.onAuthStateChange((_e, s) => setUserId(s?.user.id ?? null));
    return () => data.subscription.unsubscribe();
  }, []);

  const load = useCallback(async () => {
    if (userId === undefined) return;
    if (userId === null) return setState({ status: "signed-out" });
    const { data, error } = await supabase().from("profiles").select("*").eq("id", userId).maybeSingle();
    if (error) return setState({ status: "error", message: error.message });
    if (!data?.role || !data.is_active) return setState({ status: "no-access" });
    setState({ status: "ready", profile: { ...data, role: data.role } });
  }, [userId]);
  useEffect(() => { void load(); }, [load]);

  return { state, reload: load };
}
