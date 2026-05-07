"use client";

import { MintButton } from "~~/components/repo-royale/MintButton";
import { useScaffoldReadContract } from "~~/hooks/scaffold-eth";

type UnmintedRepoProps = {
  repoId: bigint;
};

export const UnmintedRepo = ({ repoId }: UnmintedRepoProps) => {
  const { data: repo } = useScaffoldReadContract({
    contractName: "RepoRoyale",
    functionName: "repos",
    args: [repoId],
  });

  if (!repo) {
    return <div className="card bg-base-200/50 border border-dashed border-base-content/20 h-[420px] animate-pulse" />;
  }

  const [githubPath, originType, active, minted] = repo;
  if (minted || !active) return null;

  return (
    <div className="card bg-base-200/40 border-2 border-dashed border-primary/20 hover:border-primary/60 transition-all overflow-hidden">
      <div className="aspect-[3/4] bg-base-300/40 flex items-center justify-center text-7xl text-base-content/20">
        +
      </div>
      <div className="card-body p-3 gap-2">
        <h3 className="card-title text-sm truncate text-base-content/80" title={githubPath}>
          {githubPath}
        </h3>
        <span
          className={`badge badge-sm ${originType === 0 ? "badge-primary" : "badge-secondary"} self-start`}
          title={originType === 0 ? "LeftClaw Forged" : "Community Built"}
        >
          {originType === 0 ? "LeftClaw" : "Community"}
        </span>
        <MintButton repoId={repoId} />
      </div>
    </div>
  );
};
