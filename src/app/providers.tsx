"use client";

import type { ReactNode } from "react";
import { authClient } from "@/lib/auth-client";

export function Providers({ children }: { children: ReactNode }) {
  // Subscribing at the root keeps the session loaded for client components, and
  // its get-session call is what extends the session cookie while the app is used.
  authClient.useSession();
  return <>{children}</>;
}
