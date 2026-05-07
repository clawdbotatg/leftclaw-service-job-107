"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { Address } from "@scaffold-ui/components";
import { formatUnits } from "viem";
import { base } from "viem/chains";
import { useAccount, useChainId, useSwitchChain } from "wagmi";
import { useScaffoldReadContract, useScaffoldWriteContract, useWriteAndOpen } from "~~/hooks/scaffold-eth";
import {
  CLAIM_WINDOW_SECONDS,
  REPO_ROYALE_ADDRESS,
  claimWindowRemaining,
  decodeTokenURI,
  formatCountdown,
  isCardStale,
} from "~~/utils/repo-royale";
import { notification } from "~~/utils/scaffold-eth";

type ActionMode = "refresh" | "flag" | "claim";

const ActionButton = ({
  mode,
  tokenId,
  needsClawd,
  disabled,
}: {
  mode: ActionMode;
  tokenId: bigint;
  needsClawd: boolean;
  disabled?: boolean;
}) => {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const { switchChain } = useSwitchChain();
  const { openConnectModal } = useConnectModal();
  const { writeAndOpen } = useWriteAndOpen();

  const [approvalSubmitting, setApprovalSubmitting] = useState(false);
  const [approveCooldown, setApproveCooldown] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const { data: clawdFee } = useScaffoldReadContract({
    contractName: "RepoRoyale",
    functionName: "currentClawdFee",
  });
  const { data: allowance, refetch: refetchAllowance } = useScaffoldReadContract({
    contractName: "CLAWD",
    functionName: "allowance",
    args: [address, REPO_ROYALE_ADDRESS],
  });

  const { writeContractAsync: writeApprove } = useScaffoldWriteContract({ contractName: "CLAWD" });
  const { writeContractAsync: writeRoyale } = useScaffoldWriteContract({ contractName: "RepoRoyale" });

  if (!isConnected) {
    return (
      <button className="btn btn-primary w-full" onClick={() => openConnectModal?.()}>
        Connect Wallet
      </button>
    );
  }

  if (chainId !== base.id) {
    return (
      <button className="btn btn-warning w-full" onClick={() => switchChain({ chainId: base.id })}>
        Switch to Base
      </button>
    );
  }

  const fee = (clawdFee ?? 0n) as bigint;
  const currentAllowance = (allowance ?? 0n) as bigint;
  const needsApproval = needsClawd && currentAllowance < fee;

  const handleApprove = async () => {
    if (approvalSubmitting || approveCooldown) return;
    setApprovalSubmitting(true);
    try {
      await writeAndOpen(
        () =>
          writeApprove({
            functionName: "approve",
            args: [REPO_ROYALE_ADDRESS, fee],
          }) as Promise<unknown>,
      );
      setApproveCooldown(true);
      setTimeout(() => {
        setApproveCooldown(false);
        refetchAllowance();
      }, 4000);
    } catch (e) {
      notification.error("Approval failed");
      console.error(e);
    } finally {
      setApprovalSubmitting(false);
    }
  };

  const handleAction = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      // TODO: replace with real Val.town endpoint.
      const oracleRes = await fetch(`/api/oracle/${mode}?tokenId=${tokenId.toString()}&caller=${address}`).catch(
        () => null,
      );
      if (!oracleRes || !oracleRes.ok) {
        notification.error("Oracle endpoint unavailable (beta). Wire up Val.town to enable this action.");
        return;
      }
      const data = await oracleRes.json();
      if (mode === "refresh") {
        await writeAndOpen(
          () =>
            writeRoyale({
              functionName: "refresh",
              args: [
                tokenId,
                data.ipfsHash,
                BigInt(data.newCommitCount),
                data.engine,
                BigInt(data.nonce),
                BigInt(data.expiry),
                BigInt(data.maxFee),
                data.signature,
              ],
            }) as Promise<unknown>,
        );
      } else if (mode === "flag") {
        await writeAndOpen(
          () =>
            writeRoyale({
              functionName: "flagStale",
              args: [tokenId, BigInt(data.currentCommitCount), BigInt(data.nonce), BigInt(data.expiry), data.signature],
            }) as Promise<unknown>,
        );
      } else {
        await writeAndOpen(
          () =>
            writeRoyale({
              functionName: "claim",
              args: [
                tokenId,
                data.ipfsHash,
                BigInt(data.newCommitCount),
                BigInt(data.nonce),
                BigInt(data.expiry),
                BigInt(data.maxFee),
                data.signature,
              ],
            }) as Promise<unknown>,
        );
      }
      notification.success("Transaction submitted");
    } catch (e) {
      notification.error(`${mode} failed`);
      console.error(e);
    } finally {
      setSubmitting(false);
    }
  };

  if (needsApproval) {
    return (
      <button
        className="btn btn-accent w-full"
        onClick={handleApprove}
        disabled={approvalSubmitting || approveCooldown}
      >
        {approvalSubmitting ? "Approving..." : approveCooldown ? "Confirming..." : "Approve CLAWD"}
      </button>
    );
  }

  const labels: Record<ActionMode, string> = {
    refresh: "Refresh Card",
    flag: "Flag Stale (free)",
    claim: "Claim Card",
  };

  return (
    <button
      className={`btn w-full ${mode === "claim" ? "btn-error" : mode === "flag" ? "btn-outline" : "btn-primary"}`}
      onClick={handleAction}
      disabled={submitting || disabled}
    >
      {submitting ? "Submitting..." : labels[mode]}
    </button>
  );
};

export const CardDetail = ({ tokenId }: { tokenId: bigint }) => {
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
  const { data: owner } = useScaffoldReadContract({
    contractName: "RepoRoyale",
    functionName: "ownerOf",
    args: [tokenId],
  });
  const { data: repo } = useScaffoldReadContract({
    contractName: "RepoRoyale",
    functionName: "repos",
    args: card ? [card[0]] : [undefined as unknown as bigint],
  });
  const { data: clawdFee } = useScaffoldReadContract({
    contractName: "RepoRoyale",
    functionName: "currentClawdFee",
  });
  const { data: mintTargetUSD } = useScaffoldReadContract({
    contractName: "RepoRoyale",
    functionName: "mintTargetUSD",
  });

  const meta = useMemo(() => decodeTokenURI(tokenUri as string | undefined), [tokenUri]);

  // Force re-render once per second so countdown ticks. Cheap.
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick(x => x + 1), 1000);
    return () => clearInterval(t);
  }, []);

  if (!card || !repo) {
    return <div className="max-w-4xl mx-auto px-6 py-16 text-center">Loading card…</div>;
  }

  const [repoId, storedCommitCount, lastRefreshTimestamp, , engineType, flaggedTimestamp, flaggedBy] = card;
  const [githubPath, originType] = repo;
  const stale = isCardStale(lastRefreshTimestamp);
  const claimRemaining = claimWindowRemaining(flaggedTimestamp);
  const claimable = flaggedTimestamp > 0n && claimRemaining <= 0;

  const feeClawd = clawdFee ? formatUnits(clawdFee as bigint, 18) : "—";
  const usdDisplay = mintTargetUSD ? `$${(Number(mintTargetUSD as bigint) / 1e8).toFixed(2)}` : "$—";

  return (
    <div className="max-w-5xl mx-auto px-6 py-8 w-full">
      <Link href="/" className="btn btn-ghost btn-sm mb-4">
        ← Back to Gallery
      </Link>
      <div className="grid md:grid-cols-2 gap-8">
        <div className="card bg-base-200 border-2 border-primary/40 overflow-hidden">
          <figure className="aspect-[3/4] bg-base-300">
            {meta?.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={meta.image} alt={githubPath} className="w-full h-full object-cover" />
            ) : (
              <div className="flex items-center justify-center w-full h-full text-base-content/40 text-9xl">🃏</div>
            )}
          </figure>
        </div>

        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-2">
            <span className={`badge ${originType === 0 ? "badge-primary" : "badge-secondary"}`}>
              {originType === 0 ? "LeftClaw Forged" : "Community Built"}
            </span>
            {flaggedTimestamp > 0n ? (
              <span className="badge badge-error">Flagged Stale</span>
            ) : stale ? (
              <span className="badge badge-warning">Stale</span>
            ) : (
              <span className="badge badge-success">Fresh</span>
            )}
            {engineType > 0 && <span className="badge badge-outline">Engine v{engineType}</span>}
          </div>

          <h1 className="text-3xl font-bold text-primary break-words">{githubPath}</h1>
          <p className="text-base-content/70 text-sm">
            Token #{tokenId.toString()} · Repo #{repoId.toString()}
          </p>

          {meta?.description && <p className="text-base-content/80">{meta.description}</p>}

          <div className="bg-base-200 rounded-box p-4 grid grid-cols-2 gap-3 text-sm">
            <div>
              <div className="text-base-content/60">Owner</div>
              <Address address={owner as string | undefined} />
            </div>
            <div>
              <div className="text-base-content/60">Stored commits</div>
              <div className="font-mono text-lg">{storedCommitCount.toString()}</div>
            </div>
            <div>
              <div className="text-base-content/60">Last refresh</div>
              <div>
                {lastRefreshTimestamp > 0n ? new Date(Number(lastRefreshTimestamp) * 1000).toLocaleString() : "Never"}
              </div>
            </div>
            <div>
              <div className="text-base-content/60">Current mint fee</div>
              <div>
                {feeClawd} CLAWD <span className="text-base-content/50">(≈ {usdDisplay})</span>
              </div>
            </div>
            {meta?.attributes?.map(attr => (
              <div key={String(attr.trait_type)}>
                <div className="text-base-content/60">{attr.trait_type}</div>
                <div className="font-mono">{String(attr.value)}</div>
              </div>
            ))}
          </div>

          {flaggedTimestamp > 0n && (
            <div className="alert alert-warning text-sm">
              <div>
                <div className="font-bold">
                  Flagged on {new Date(Number(flaggedTimestamp) * 1000).toLocaleDateString()}
                </div>
                <div>
                  By <Address address={flaggedBy as string} />
                </div>
                <div className="mt-1">
                  Claim window: <span className="font-mono">{formatCountdown(claimRemaining)}</span> / total{" "}
                  {Math.floor(CLAIM_WINDOW_SECONDS / 86400)}d
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-col gap-2">
            <ActionButton mode="refresh" tokenId={tokenId} needsClawd={true} />
            <ActionButton mode="flag" tokenId={tokenId} needsClawd={false} disabled={flaggedTimestamp > 0n} />
            <ActionButton mode="claim" tokenId={tokenId} needsClawd={true} disabled={!claimable} />
            <p className="text-xs text-base-content/60">
              Each action calls the off-chain oracle (Val.town, beta) to fetch a signed payload, then submits the
              on-chain transaction. Refresh and Claim charge CLAWD; Flag is free.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
