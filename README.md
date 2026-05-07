# Repo Royale: Cards Forged by Commits

**Live URL:** https://bafybeig6bha4kzkxeahydy4fxm3nd4o3qe7tkovwzroya5hkynrmyjrydm.ipfs.community.bgipfs.com/

Dynamic NFT trading cards where each 1-of-1 card represents a GitHub repository. Card art and stats are generated through a GitHub → AI → DALL-E pipeline and update every time someone pays CLAWD to refresh. Cards decay if their repo gets new commits and the owner doesn't refresh within 30 days, at which point anyone can claim ownership.

## Contracts on Base

| Contract | Address | Verified |
|----------|---------|---------|
| RepoRoyale (ERC-721) | [0xaF75A47345B6B67c94C44a0050959829d2BBD778](https://basescan.org/address/0xaF75A47345B6B67c94C44a0050959829d2BBD778) | ✅ |

## Architecture

**RepoRoyale.sol** — ERC-721 with dynamic metadata. Key mechanics:
- **Mint:** Pay CLAWD fee (USD-pegged via Uniswap V3 TWAP). 50% burned, 50% to treasury.
- **Refresh:** Anyone can refresh any card by paying the same CLAWD fee.
- **Flag Stale:** Anyone can flag a card if the repo has new commits since last refresh.
- **Claim:** If 30 days pass after a flag, anyone can claim ownership by paying the mint fee.
- **Dynamic pricing:** Reads CLAWD/USDC pool 30-minute TWAP to compute CLAWD amount from a USD target.

**Oracle (out of scope — client deploys separately):** Val.town endpoint that calls GitHub REST API, generates card stats + image prompt via OpenAI, generates art via DALL-E, pins to IPFS, and returns a signed proof.

## Frontend Pages

- **/** — Gallery of all minted cards plus available repos
- **/card** — Full card detail view with Refresh / Flag / Claim actions
- **/my-cards** — Wallet-connected view of cards you own
- **/how-it-works** — Plain-language explainer for non-crypto users

## Client Actions Required

1. **Accept ownership:** Call `acceptOwnership()` on `RepoRoyale` from `0xc99f74bc7c065d8c51bd724da898d44f775a8a19`
2. **Set oracle signer:** Call `setOracleSigner(valTownWalletAddress)` after deploying Val.town endpoint
3. **Add repos:** Call `addRepo(repoId, "org/repo", originType)` for each curated repo
4. **Set treasury:** Call `setTreasuryAddress(your_treasury_address)` if different from current owner

## Running Locally

```bash
yarn install
yarn fork --network base   # Terminal 1
yarn deploy                 # Terminal 2
yarn start                  # Terminal 3 — http://localhost:3000
```

## CLAWD Token

- Address on Base: `0x9f86dB9fc6f7c9408e8Fda3Ff8ce4e78ac7a6b07`
- Used for all mint/refresh/claim fees; 50% burned to `0xdead`

## Out of Scope

See `NEXT_STEPS.md` for Val.town endpoint interface specification and production hardening checklist.
