"use client";

import { useMemo, useState } from "react";
import type { NextPage } from "next";
import { formatUnits } from "viem";
import { MountedOnly } from "~~/components/repo-royale/MountedOnly";
import { RepoCard } from "~~/components/repo-royale/RepoCard";
import { UnmintedRepo } from "~~/components/repo-royale/UnmintedRepo";
import { useScaffoldReadContract } from "~~/hooks/scaffold-eth";

type Filter = "all" | "leftclaw" | "community";

const RepoRow = ({ repoId, filter }: { repoId: bigint; filter: Filter }) => {
  const { data: repo } = useScaffoldReadContract({
    contractName: "RepoRoyale",
    functionName: "repos",
    args: [repoId],
  });

  if (!repo) return null;
  const [, originType, , minted] = repo;
  if (filter === "leftclaw" && originType !== 0) return null;
  if (filter === "community" && originType !== 1) return null;

  if (minted) {
    // The contract increments tokenIds in mint order; for the gallery we display
    // by repoId since one repo == one card (the contract enforces single-mint).
    // tokenId == repoId in this design (repo IDs and token IDs are 1:1 in mints).
    return <RepoCard tokenId={repoId} />;
  }
  return <UnmintedRepo repoId={repoId} />;
};

const HomeInner = () => {
  const [filter, setFilter] = useState<Filter>("all");

  const { data: repoIds } = useScaffoldReadContract({
    contractName: "RepoRoyale",
    functionName: "getRepoIds",
  });

  const { data: clawdFee } = useScaffoldReadContract({
    contractName: "RepoRoyale",
    functionName: "currentClawdFee",
  });

  const { data: mintTargetUSD } = useScaffoldReadContract({
    contractName: "RepoRoyale",
    functionName: "mintTargetUSD",
  });

  const ids = useMemo<bigint[]>(() => (repoIds as bigint[] | undefined) ?? [], [repoIds]);

  const feeClawd = clawdFee ? formatUnits(clawdFee as bigint, 18) : "—";
  // mintTargetUSD has 8 decimals (Chainlink-style) by convention; default to 6 if unknown.
  const usdDisplay = mintTargetUSD ? `$${(Number(mintTargetUSD as bigint) / 1e8).toFixed(2)}` : "$—";

  return (
    <div className="flex flex-col grow w-full">
      <section className="bg-gradient-to-b from-base-300 to-base-200 border-b border-primary/30 py-12 px-6">
        <div className="max-w-6xl mx-auto flex flex-col items-center text-center gap-4">
          <h1 className="text-4xl md:text-6xl font-bold text-primary tracking-tight">Repo Royale</h1>
          <p className="text-lg md:text-xl text-base-content/80 max-w-2xl">
            Cards Forged by Commits — dynamic NFT trading cards backed by real GitHub repositories on Base.
          </p>
          <div className="flex flex-wrap justify-center gap-4 text-sm mt-2">
            <div className="badge badge-lg badge-primary">Mint price: {feeClawd} CLAWD</div>
            <div className="badge badge-lg badge-outline">≈ {usdDisplay}</div>
          </div>
        </div>
      </section>

      <section className="max-w-6xl mx-auto w-full px-6 py-8 flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-2xl font-bold">Card Gallery</h2>
          <div className="join">
            <button
              className={`join-item btn btn-sm ${filter === "all" ? "btn-primary" : "btn-ghost"}`}
              onClick={() => setFilter("all")}
            >
              All
            </button>
            <button
              className={`join-item btn btn-sm ${filter === "leftclaw" ? "btn-primary" : "btn-ghost"}`}
              onClick={() => setFilter("leftclaw")}
            >
              LeftClaw Forged
            </button>
            <button
              className={`join-item btn btn-sm ${filter === "community" ? "btn-primary" : "btn-ghost"}`}
              onClick={() => setFilter("community")}
            >
              Community Built
            </button>
          </div>
        </div>

        {ids.length === 0 ? (
          <div className="text-center py-16 text-base-content/60">
            <p className="text-lg">No repos registered yet.</p>
            <p className="text-sm mt-2">Check back once the first cards are minted.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {ids.map(id => (
              <RepoRow key={id.toString()} repoId={id} filter={filter} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

const Home: NextPage = () => (
  <MountedOnly>
    <HomeInner />
  </MountedOnly>
);

export default Home;
