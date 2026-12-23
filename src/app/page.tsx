"use client";
import { useEffect, useState } from "react";
import { SignIn } from "@/components/sign-in";
import { Crm } from "@/components/crm";
import { Button } from "@/components/ui/button";
import { isConfigured, supabase } from "@/lib/supabase";
import { useSession } from "@/lib/use-session";

export default function Home() {
  const { state, reload } = useSession();
  // The page is built before config.js is known, so the first render must not depend on it.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return <Notice title="Loading…" />;
  if (!isConfigured)
    return <Notice title="Connect your database">Add your Supabase URL and publishable key to <code>config.js</code>. The steps are in README.md.</Notice>;
  switch (state.status) {
    case "loading": return <Notice title="Loading…" />;
    case "signed-out": return <SignIn />;
    case "error": return <Notice title="Could not load your account" action={<Button onClick={() => void reload()}>Try again</Button>}>{state.message}</Notice>;
    case "no-access": return (
      <Notice title="Your login has no access yet" action={<Button variant="outline" onClick={() => void supabase().auth.signOut()}>Sign out</Button>}>
        Ask your admin to give you a role.
      </Notice>);
    case "ready": return <Crm key={state.profile.id} profile={state.profile} />;
  }
}

function Notice({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center gap-3 p-6">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {children && <p className="text-muted-foreground">{children}</p>}
      {action && <div>{action}</div>}
    </main>
  );
}
