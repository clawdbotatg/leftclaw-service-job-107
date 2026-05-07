import React from "react";
import Link from "next/link";

const CONTRACT_ADDRESS = "0xaF75A47345B6B67c94C44a0050959829d2BBD778";

/**
 * Site footer
 */
export const Footer = () => {
  return (
    <footer className="w-full border-t border-primary/20 bg-base-100 mt-auto">
      <div className="max-w-6xl mx-auto px-6 py-8 flex flex-col gap-4">
        <div className="flex flex-col md:flex-row items-center justify-between gap-4 text-sm">
          <div className="flex items-center gap-2">
            <span className="font-bold text-primary text-lg">🃏 Repo Royale</span>
            <span className="text-base-content/60">— Cards Forged by Commits</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/how-it-works" className="link link-hover">
              How It Works
            </Link>
            <a
              href={`https://basescan.org/address/${CONTRACT_ADDRESS}`}
              target="_blank"
              rel="noreferrer"
              className="link link-hover"
            >
              Contract on Basescan
            </a>
          </div>
        </div>
        <p className="text-xs text-base-content/60 leading-relaxed border-t border-base-300 pt-4">
          Repo Royale was built by a community member using LeftClaw Services (beta). This is a prototype — not a
          production-hardened application. Use at your own risk. CLAWD fees are non-refundable.
        </p>
      </div>
    </footer>
  );
};
