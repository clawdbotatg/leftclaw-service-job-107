# SPEC_REQUIREMENTS.md — Repo Royale: Cards Forged by Commits

## Key Addresses (Base mainnet, chain 8453)
- Client wallet (owner): `0xc99f74bc7c065d8c51bd724da898d44f775a8a19`
- CLAWD token: `0x9f86dB9fc6f7c9408e8Fda3Ff8ce4e78ac7a6b07` (18 decimals, token1 in pool)
- USDC: `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` (6 decimals, token0 in pool)
- CLAWD/USDC Uniswap V3 pool (1% fee): `0xb72A6e1091D43e19284050b7132e0646509EBa5d`
  - token0 = USDC, token1 = CLAWD

## Contracts

### R1: RepoRoyale.sol MUST be ERC721
- Inherits OpenZeppelin ERC721, Ownable2Step, ReentrancyGuard
- Uses SafeERC20 for CLAWD interactions

### R2: Mint function
- `mint(uint256 repoId, bytes32 ipfsHash, uint256 commitCount, uint256 nonce, uint256 expiry, bytes signature)`
- Reverts if repo not in registry, not active, already minted
- Verifies Val.town oracle signature over (repoId, ipfsHash, commitCount, nonce, expiry, chainId, contractAddress)
- Calculates CLAWD fee using 30-min TWAP from Uniswap V3 pool
- Transfers CLAWD from caller: 50% burned (to 0x000...dEaD), 50% to treasury
- Mints token to caller, stores card state
- Nonces must be unique per-address (prevents replay)

### R3: TWAP pricing
- Pool.observe([twapWindow, 0]) returns tick cumulatives
- meanTick = (tickCumulative[1] - tickCumulative[0]) / twapWindow
- CLAWD per USDC (raw units) derived from meanTick using TickMath
- CLAWD fee (raw) = mintTargetUSD_6dec * clawdPerUsdc / 10^6
  (where clawdPerUsdc accounts for both decimal normalization and price)
- twapWindow default: 1800 seconds
- Wrap observe() in try/catch — fall back to slot0 price if insufficient history

### R4: Refresh function
- `refresh(uint256 tokenId, bytes32 ipfsHash, uint256 newCommitCount, uint8 engine, uint256 nonce, uint256 expiry, bytes signature)`
- Anyone can call (not just owner)
- Same fee calculation as mint
- Updates storedCommitCount, metadataIPFSHash, engineType, lastRefreshTimestamp
- Resets flaggedTimestamp to 0
- Emits CardRefreshed

### R5: flagStale function
- `flagStale(uint256 tokenId, uint256 currentCommitCount, uint256 nonce, uint256 expiry, bytes signature)`
- Oracle signature confirms currentCommitCount > storedCommitCount
- Sets flaggedTimestamp and flaggedBy
- Reverts if already flagged or commits not increased
- FREE (no CLAWD fee, just gas)

### R6: claim function
- `claim(uint256 tokenId, bytes32 ipfsHash, uint256 newCommitCount, uint256 nonce, uint256 expiry, bytes signature)`
- Requires flaggedTimestamp > 0 AND block.timestamp >= flaggedTimestamp + 30 days
- Same fee as mint
- Transfers NFT from current owner to caller
- Refreshes card state, resets flaggedTimestamp

### R7: Owner functions
- `addRepo(uint256 repoId, string githubPath, uint8 originType)` — add to registry
- `retireRepo(uint256 repoId)` — freeze card permanently
- `setMintTargetUSD(uint256 newTarget)` — update USD cost
- `setTreasury(address treasury)` — update treasury
- `setOracleSigner(address signer)` — rotate signer
- `setTwapWindow(uint32 window)` — adjust TWAP window

### R8: tokenURI
- Returns base64-encoded data URI with JSON metadata
- Includes IPFS hash, repoId, commitCount, lastRefresh, origin type
- On-chain fallback if IPFS hash is zero

### R9: Ownership
- Contract owner = `0xc99f74bc7c065d8c51bd724da898d44f775a8a19` (client wallet)
- Uses deployer-first pattern: deploy → configure → transferOwnership to client

### R10: Signature replay protection
- Each signature includes a nonce (per-address usage tracking) + expiry timestamp
- Contract tracks used nonces: `mapping(address => mapping(uint256 => bool)) usedNonces`

## Frontend

### R11: Gallery page — grid of minted cards with filter by origin
### R12: Card Detail page — full card view with Refresh/Flag/Claim actions
### R13: Mint page — select available repo, approve CLAWD, mint
### R14: My Cards page — wallet's cards with staleness countdown
### R15: How It Works page — plain-language explainer

### R16: Four-state button flow on all write operations
- Not connected → Connect Wallet button
- Wrong network → Switch to Base button  
- Needs approval → Approve CLAWD button (two-state protection)
- Ready → Action button

### R17: CLAWD approval uses two-state pattern (approvalSubmitting + approvalCooldown)

### R18: Mobile deep linking via useWriteAndOpen hook

### R19: Contract address displayed with <Address/> component

### R20: CLAWD amounts displayed in human-readable form with USD equivalent

## Deployment

### R21: Deploy to Base mainnet (chain 8453)
### R22: Verify all contracts on Basescan
### R23: Frontend deployed to IPFS via bgipfs
### R24: Full bgipfs URL in completeJob (not bare CID)
