"use client";

import { useSyncExternalStore } from "react";
import { onConsentChange, readConsent } from "./consent";

/** "granted" | "declined" | null (not answered, and always on the server). */
export function useConsent() {
  return useSyncExternalStore(onConsentChange, readConsent, () => null);
}
