"use client";

import { useState } from "react";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { base } from "viem/chains";
import { useAccount, useChainId, useSwitchChain } from "wagmi";
import { useScaffoldReadContract, useScaffoldWriteContract, useWriteAndOpen } from "~~/hooks/scaffold-eth";
import { REPO_ROYALE_ADDRESS } from "~~/utils/repo-royale";
import { notification } from "~~/utils/scaffold-eth";

type MintButtonProps = {
  repoId: bigint;
};

/**
 * Four-state mint flow:
 *   1. not connected -> Connect button
 *   2. wrong chain -> Switch to Base
 *   3. needs CLAWD allowance -> Approve CLAWD (two-state guard)
 *   4. ready -> Mint (calls oracle for signature, then submits tx)
 */
export const MintButton = ({ repoId }: MintButtonProps) => {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const { switchChain } = useSwitchChain();
  const { openConnectModal } = useConnectModal();
  const { writeAndOpen } = useWriteAndOpen();

  const [approvalSubmitting, setApprovalSubmitting] = useState(false);
  const [approveCooldown, setApproveCooldown] = useState(false);
  const [minting, setMinting] = useState(false);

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
  const { writeContractAsync: writeMint } = useScaffoldWriteContract({ contractName: "RepoRoyale" });

  if (!isConnected) {
    return (
      <button
        className="btn btn-primary btn-sm w-full"
        onClick={() => {
          if (openConnectModal) openConnectModal();
        }}
      >
        Connect Wallet
      </button>
    );
  }

  if (chainId !== base.id) {
    return (
      <button className="btn btn-warning btn-sm w-full" onClick={() => switchChain({ chainId: base.id })}>
        Switch to Base
      </button>
    );
  }

  const fee = (clawdFee ?? 0n) as bigint;
  const currentAllowance = (allowance ?? 0n) as bigint;
  const needsApproval = currentAllowance < fee;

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

  const handleMint = async () => {
    if (minting) return;
    setMinting(true);
    try {
      // TODO: replace with real Val.town endpoint.
      // The Val.town oracle returns: { ipfsHash, commitCount, nonce, expiry, maxFee, signature }.
      const oracleRes = await fetch(`/api/oracle/mint?repoId=${repoId.toString()}&minter=${address}`).catch(() => null);
      if (!oracleRes || !oracleRes.ok) {
        notification.error("Oracle endpoint unavailable (beta). Wire up Val.town to enable minting.");
        return;
      }
      const { ipfsHash, commitCount, nonce, expiry, maxFee, signature } = await oracleRes.json();
      await writeAndOpen(
        () =>
          writeMint({
            functionName: "mint",
            args: [repoId, ipfsHash, BigInt(commitCount), BigInt(nonce), BigInt(expiry), BigInt(maxFee), signature],
          }) as Promise<unknown>,
      );
      notification.success("Card minted!");
    } catch (e) {
      notification.error("Mint failed");
      console.error(e);
    } finally {
      setMinting(false);
    }
  };

  if (needsApproval) {
    return (
      <button
        className="btn btn-accent btn-sm w-full"
        onClick={handleApprove}
        disabled={approvalSubmitting || approveCooldown}
      >
        {approvalSubmitting ? "Approving..." : approveCooldown ? "Confirming..." : "Approve CLAWD"}
      </button>
    );
  }

  return (
    <button className="btn btn-primary btn-sm w-full" onClick={handleMint} disabled={minting}>
      {minting ? "Minting..." : "Mint Card"}
    </button>
  );
};
