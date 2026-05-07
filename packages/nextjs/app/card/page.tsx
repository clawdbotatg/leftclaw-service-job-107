"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { NextPage } from "next";
import { CardDetail } from "~~/components/repo-royale/CardDetail";
import { MountedOnly } from "~~/components/repo-royale/MountedOnly";

/**
 * Card detail page driven by a search param so that it works with Next.js
 * static export (`output: "export"`). Use the URL pattern: /card/?id=<tokenId>
 */
const CardPageInner = () => {
  const search = useSearchParams();
  const idParam = search.get("id");
  if (!idParam) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-16 text-center">
        <p className="text-lg">No card selected.</p>
        <Link href="/" className="btn btn-primary mt-4">
          Back to Gallery
        </Link>
      </div>
    );
  }
  let tokenId: bigint;
  try {
    tokenId = BigInt(idParam);
  } catch {
    return <div className="max-w-3xl mx-auto px-6 py-16 text-center">Invalid token id.</div>;
  }
  return <CardDetail tokenId={tokenId} />;
};

const CardPage: NextPage = () => {
  return (
    <MountedOnly>
      <Suspense fallback={<div className="p-8 text-center">Loading…</div>}>
        <CardPageInner />
      </Suspense>
    </MountedOnly>
  );
};

export default CardPage;
