"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useScaffoldReadContract } from "~~/hooks/scaffold-eth";
import { decodeTokenURI, isCardStale } from "~~/utils/repo-royale";

type RepoCardProps = {
  tokenId: bigint;
};

/**
 * Visual trading card preview tile for the gallery grid.
 * Loads tokenURI for art and the on-chain `cards` struct for stats.
 */
export const RepoCard = ({ tokenId }: RepoCardProps) => {
  const { data: card } = useScaffoldReadContract({
    contractName: "RepoRoyale",
    functionName: "cards",
    args: [tokenId],
  });

  const { data: tokenUri } = useScaffoldReadContract({
    contractName: "RepoRoyale",
    functionName: "tokenURI",
    args: [tokenId],
  });

  const { data: repo } = useScaffoldReadContract({
    contractName: "RepoRoyale",
    functionName: "repos",
    args: card ? [card[0]] : [undefined as unknown as bigint],
  });

  const meta = useMemo(() => decodeTokenURI(tokenUri as string | undefined), [tokenUri]);

  if (!card || !repo) {
    return (
      <div className="card bg-base-200 border border-primary/30 h-[420px] animate-pulse">
        <div className="card-body">
          <div className="h-full bg-base-300 rounded" />
        </div>
      </div>
    );
  }

  const [, storedCommitCount, lastRefreshTimestamp, , , flaggedTimestamp] = card;
  const [githubPath, originType] = repo;
  const stale = isCardStale(lastRefreshTimestamp);

  return (
    <Link
      href={`/card/?id=${tokenId.toString()}`}
      className="card bg-base-200 border-2 border-primary/40 hover:border-primary transition-all hover:scale-[1.02] overflow-hidden"
    >
      <figure className="aspect-[3/4] bg-base-300 relative">
        {meta?.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={meta.image} alt={githubPath} className="w-full h-full object-cover" />
        ) : (
          <div className="flex items-center justify-center w-full h-full text-base-content/40 text-6xl">🃏</div>
        )}
        <div className="absolute top-2 left-2 flex flex-col gap-1">
          <span
            className={`badge badge-sm ${originType === 0 ? "badge-primary" : "badge-secondary"}`}
            title={originType === 0 ? "LeftClaw Forged" : "Community Built"}
          >
            {originType === 0 ? "LeftClaw" : "Community"}
          </span>
          {flaggedTimestamp > 0n && <span className="badge badge-sm badge-error">Flagged</span>}
          {stale && flaggedTimestamp === 0n && <span className="badge badge-sm badge-warning">Stale</span>}
        </div>
      </figure>
      <div className="card-body p-3">
        <h3 className="card-title text-sm truncate" title={githubPath}>
          {githubPath}
        </h3>
        <div className="flex justify-between text-xs text-base-content/70">
          <span>#{tokenId.toString()}</span>
          <span>{storedCommitCount.toString()} commits</span>
        </div>
      </div>
    </Link>
  );
};
