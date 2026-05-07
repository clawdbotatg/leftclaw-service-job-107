export const REFRESH_WINDOW_SECONDS = 30 * 24 * 60 * 60; // 30 days
export const CLAIM_WINDOW_SECONDS = 30 * 24 * 60 * 60; // 30 days after flag
export const REPO_ROYALE_ADDRESS = "0xaF75A47345B6B67c94C44a0050959829d2BBD778";
export const CLAWD_ADDRESS = "0x9f86dB9fc6f7c9408e8Fda3Ff8ce4e78ac7a6b07";

export type DecodedTokenMetadata = {
  name?: string;
  description?: string;
  image?: string;
  attributes?: { trait_type: string; value: string | number }[];
};

/**
 * Decodes a base64 data: URI returned by tokenURI() into JSON metadata.
 * Returns undefined for malformed input.
 */
export const decodeTokenURI = (uri: string | undefined): DecodedTokenMetadata | undefined => {
  if (!uri) return undefined;
  try {
    if (uri.startsWith("data:application/json;base64,")) {
      const b64 = uri.slice("data:application/json;base64,".length);
      const decoded =
        typeof atob !== "undefined"
          ? atob(b64)
          : typeof Buffer !== "undefined"
            ? Buffer.from(b64, "base64").toString("utf8")
            : "";
      return JSON.parse(decoded);
    }
    if (uri.startsWith("data:application/json,")) {
      return JSON.parse(decodeURIComponent(uri.slice("data:application/json,".length)));
    }
  } catch {
    return undefined;
  }
  return undefined;
};

export const isCardStale = (lastRefreshTimestamp: bigint | undefined): boolean => {
  if (!lastRefreshTimestamp) return false;
  const now = BigInt(Math.floor(Date.now() / 1000));
  return now - lastRefreshTimestamp > BigInt(REFRESH_WINDOW_SECONDS);
};

/**
 * Returns the seconds remaining in the claim window after a card was flagged.
 * Negative means the claim window has elapsed.
 */
export const claimWindowRemaining = (flaggedTimestamp: bigint | undefined): number => {
  if (!flaggedTimestamp || flaggedTimestamp === 0n) return 0;
  const now = Math.floor(Date.now() / 1000);
  return Number(flaggedTimestamp) + CLAIM_WINDOW_SECONDS - now;
};

export const formatCountdown = (seconds: number): string => {
  if (seconds <= 0) return "Window elapsed";
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  return `${m}m ${s}s`;
};

/** CLAWD has 18 decimals; format with 2 decimals for display. */
export const formatClawd = (wei: bigint | undefined): string => {
  if (!wei) return "0";
  const whole = wei / 10n ** 18n;
  const frac = (wei % 10n ** 18n) / 10n ** 16n; // 2 decimal places
  return `${whole.toString()}.${frac.toString().padStart(2, "0")}`;
};
