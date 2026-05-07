"use client";

import type { NextPage } from "next";
import { formatUnits } from "viem";
import { MountedOnly } from "~~/components/repo-royale/MountedOnly";
import { useScaffoldReadContract } from "~~/hooks/scaffold-eth";

const HowItWorksInner = () => {
  const { data: clawdFee } = useScaffoldReadContract({
    contractName: "RepoRoyale",
    functionName: "currentClawdFee",
  });
  const { data: mintTargetUSD } = useScaffoldReadContract({
    contractName: "RepoRoyale",
    functionName: "mintTargetUSD",
  });

  const feeClawd = clawdFee ? formatUnits(clawdFee as bigint, 18) : "—";
  const usdDisplay = mintTargetUSD ? `$${(Number(mintTargetUSD as bigint) / 1e8).toFixed(2)}` : "$—";

  return (
    <div className="max-w-3xl mx-auto px-6 py-10 w-full prose prose-invert">
      <h1 className="text-4xl font-bold text-primary">How Repo Royale Works</h1>
      <p className="lead">
        Repo Royale turns active GitHub repositories into dynamic NFT trading cards. Cards are forged by commits, decay
        over time, and can be claimed away from owners who let them go stale.
      </p>

      <h2>What are Repo Royale cards?</h2>
      <p>
        Each card is a single ERC-721 NFT on Base, tied 1:1 to a registered GitHub repository. Card art and stats update
        on-chain as the underlying repository receives new commits. There are two origin classes:
      </p>
      <ul>
        <li>
          <strong>LeftClaw Forged</strong> — repos curated by the LeftClaw team.
        </li>
        <li>
          <strong>Community Built</strong> — repos added through community submissions.
        </li>
      </ul>

      <h2>How do I mint a card?</h2>
      <ol>
        <li>Pick an unminted repo from the gallery.</li>
        <li>Approve the contract to spend your CLAWD.</li>
        <li>
          Click <em>Mint</em>. Your wallet will fetch a signed payload from the off-chain oracle and submit the
          transaction to the contract on Base.
        </li>
      </ol>

      <h2>How does refreshing work?</h2>
      <p>
        Anyone can pay CLAWD to refresh a card. Refresh re-runs the scoring engine against the live repo, updates the
        on-chain commit count and IPFS metadata, and resets the staleness clock. Refresh keeps a card you own from being
        flagged and claimed away.
      </p>

      <h2>What is the decay / claim mechanic?</h2>
      <p>
        Cards have a <strong>30-day refresh window</strong>. After 30 days without a refresh, the card is <em>stale</em>{" "}
        and anyone can <strong>flag</strong> it for free. Once flagged, the original owner has a{" "}
        <strong>30-day claim window</strong> to refresh and reset the timer. If they do not, the flagger (or anyone
        else) may pay CLAWD to <strong>claim</strong> the card and become its new owner.
      </p>

      <h2>What do the stats mean?</h2>
      <p>Card stats reflect the underlying repo&apos;s recent activity:</p>
      <table className="table table-zebra">
        <thead>
          <tr>
            <th>Stat</th>
            <th>What it measures</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Velocity</td>
            <td>Commit cadence over the trailing window.</td>
          </tr>
          <tr>
            <td>Complexity</td>
            <td>Code change diversity — files and surfaces touched.</td>
          </tr>
          <tr>
            <td>Community</td>
            <td>Distinct contributors and PR activity.</td>
          </tr>
          <tr>
            <td>Freshness</td>
            <td>How recently the last commit landed.</td>
          </tr>
          <tr>
            <td>Impact</td>
            <td>Stars, forks, and downstream adoption signals.</td>
          </tr>
        </tbody>
      </table>

      <h2>How is the price calculated?</h2>
      <p>
        The contract targets a fixed USD amount (currently <strong>{usdDisplay}</strong>). On every read, it converts
        that target into CLAWD using the on-chain Uniswap v3 TWAP for the CLAWD/USDC pool. This means the CLAWD price
        you pay floats with the market.
      </p>

      <h2>Current prices (live)</h2>
      <div className="not-prose grid grid-cols-2 gap-4 my-4">
        <div className="stat bg-base-200 rounded-box">
          <div className="stat-title">Mint / refresh fee</div>
          <div className="stat-value text-primary text-2xl">{feeClawd} CLAWD</div>
          <div className="stat-desc">≈ {usdDisplay}</div>
        </div>
        <div className="stat bg-base-200 rounded-box">
          <div className="stat-title">Flag stale</div>
          <div className="stat-value text-success text-2xl">Free</div>
          <div className="stat-desc">Gas only</div>
        </div>
      </div>

      <h2>Rules</h2>
      <ul>
        <li>One card per repo. Each repoId maps to a single tokenId.</li>
        <li>Refresh and claim require a fresh oracle signature; signatures expire.</li>
        <li>
          The <code>maxFee</code> parameter caps slippage between the moment the oracle signs and the moment your tx
          lands on-chain.
        </li>
        <li>Flag is free but only succeeds if the card is genuinely past its refresh window.</li>
        <li>Claim is only possible once the 30-day claim window after flagging has fully elapsed.</li>
      </ul>

      <hr />
      <p className="text-sm text-base-content/70">
        <strong>Disclaimer:</strong> Repo Royale was built by a community member using LeftClaw Services (beta). This is
        a prototype — not a production-hardened application. Use at your own risk. CLAWD fees are non-refundable.
      </p>
    </div>
  );
};

const HowItWorks: NextPage = () => (
  <MountedOnly>
    <HowItWorksInner />
  </MountedOnly>
);

export default HowItWorks;
