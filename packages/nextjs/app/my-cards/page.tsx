"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import type { NextPage } from "next";
import { useAccount } from "wagmi";
import { MountedOnly } from "~~/components/repo-royale/MountedOnly";
import { RepoCard } from "~~/components/repo-royale/RepoCard";
import { useScaffoldReadContract } from "~~/hooks/scaffold-eth";

/**
 * "My Cards" works by iterating registered repo IDs (1:1 with token IDs in this
 * design) and querying ownerOf() for each. We could index Transfer events for
 * speed, but for the small N of registered repos this is plenty fast and works
 * out-of-the-box for the static export.
 */
const OwnerCheck = ({
  tokenId,
  connected,
  onMatch,
}: {
  tokenId: bigint;
  connected: string;
  onMatch: (id: bigint, flagged: boolean) => void;
}) => {
  const { data: owner } = useScaffoldReadContract({
    contractName: "RepoRoyale",
    functionName: "ownerOf",
    args: [tokenId],
  });
  const { data: card } = useScaffoldReadContract({
    contractName: "RepoRoyale",
    functionName: "cards",
    args: [tokenId],
  });
  useEffect(() => {
    if (typeof owner === "string" && owner.toLowerCase() === connected.toLowerCase()) {
      onMatch(tokenId, !!card && card[5] > 0n);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner, card, connected]);
  return null;
};

const MyCardsInner = () => {
  const { address, isConnected } = useAccount();
  const { openConnectModal } = useConnectModal();
  const { data: repoIds } = useScaffoldReadContract({
    contractName: "RepoRoyale",
    functionName: "getRepoIds",
  });

  const [owned, setOwned] = useState<{ id: bigint; flagged: boolean }[]>([]);

  // Reset list whenever wallet changes.
  useEffect(() => {
    setOwned([]);
  }, [address]);

  const handleMatch = (id: bigint, flagged: boolean) => {
    setOwned(prev => (prev.find(p => p.id === id) ? prev : [...prev, { id, flagged }]));
  };

  if (!isConnected) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-16 text-center flex flex-col items-center gap-4">
        <h1 className="text-3xl font-bold">My Cards</h1>
        <p className="text-base-content/70">Connect your wallet to see the Repo Royale cards you own.</p>
        <button className="btn btn-primary" onClick={() => openConnectModal?.()}>
          Connect Wallet
        </button>
      </div>
    );
  }

  const ids = (repoIds as bigint[] | undefined) ?? [];
  const flagged = owned.filter(o => o.flagged);
  const fresh = owned.filter(o => !o.flagged);

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 w-full flex flex-col gap-6">
      {address &&
        ids.map(id => <OwnerCheck key={id.toString()} tokenId={id} connected={address} onMatch={handleMatch} />)}

      <h1 className="text-3xl font-bold">My Cards</h1>

      {flagged.length > 0 && (
        <section className="flex flex-col gap-3">
          <div className="alert alert-warning">
            <span>
              You have {flagged.length} flagged card{flagged.length > 1 ? "s" : ""}. Refresh before the claim window
              elapses!
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {flagged.map(({ id }) => (
              <RepoCard key={id.toString()} tokenId={id} />
            ))}
          </div>
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-bold">{flagged.length > 0 ? "Other cards" : "Owned cards"}</h2>
        {fresh.length === 0 && flagged.length === 0 ? (
          <div className="text-center py-12 text-base-content/60">
            <p>You don&apos;t own any Repo Royale cards yet.</p>
            <Link href="/" className="btn btn-primary mt-4">
              Browse the Gallery
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {fresh.map(({ id }) => (
              <RepoCard key={id.toString()} tokenId={id} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

const MyCards: NextPage = () => (
  <MountedOnly>
    <MyCardsInner />
  </MountedOnly>
);

export default MyCards;
