"use client";

import { type ReactNode, useEffect, useState } from "react";

/**
 * Renders children only after client-side mount. Required for pages that use
 * Wagmi/scaffold hooks because the static export pre-render does NOT mount the
 * WagmiProvider (see ScaffoldEthAppWithProviders) — so any `useConfig` /
 * `useReadContract` call during prerender throws WagmiProviderNotFoundError.
 */
export const MountedOnly = ({ children, fallback }: { children: ReactNode; fallback?: ReactNode }) => {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) {
    return <>{fallback ?? <div className="p-8 text-center text-base-content/60">Loading…</div>}</>;
  }
  return <>{children}</>;
};
