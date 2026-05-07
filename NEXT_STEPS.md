# Next Steps for Production

## Client Actions (Required Before Use)

1. **Accept contract ownership:**
   Call `acceptOwnership()` on `0xaF75A47345B6B67c94C44a0050959829d2BBD778` from wallet `0xc99f74bc7c065d8c51bd724da898d44f775a8a19`

2. **Configure oracle signer:**
   Call `setOracleSigner(valTownSignerAddress)` with the address of your Val.town signing wallet

3. **Set treasury address:**
   Call `setTreasuryAddress(yourTreasuryAddress)` to receive the 50% fee split

4. **Populate repo registry:**
   Call `addRepo(repoId, "org/repo", originType)` for each curated repository
   - `originType = 0` → LeftClaw Forged
   - `originType = 1` → Community Built

## Val.town Endpoint Interface

The contract expects a signed oracle payload. Your Val.town endpoint must produce:

### For mint/refresh/claim:
```
POST /sign-card
Body: { repoId, tokenId?, ipfsHash, commitCount, engine }
Returns: { ipfsHash, commitCount, engine, signature }
```

The signature must be:
```solidity
abi.encodePacked(tokenId_or_repoId, ipfsHash, commitCount, engine, timestamp)
```
signed by the `oracleSigner` address. Include a `timestamp` with ±5 minute expiry.

### For flag:
```
POST /verify-commits
Body: { tokenId, repoId }
Returns: { currentCommitCount, signature }
```

Signature over: `abi.encodePacked(tokenId, currentCommitCount, timestamp)`

## Operational Dependencies

- Val.town endpoint needs: GitHub PAT, OpenAI API key, DALL-E credits, Pinata/IPFS pinning
- Monitor OpenAI credit balance (depleted = silent mint failures)
- Monitor CLAWD/USDC pool liquidity on Base for TWAP reliability

## Production Hardening (via HumanQA)

- Add ENS subdomain pointing to IPFS CID
- Pin IPFS content via Pinata for permanence
- Set up monitoring/alerts on contract events
- Consider multisig for owner role
