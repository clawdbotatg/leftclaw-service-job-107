// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { ERC721 } from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import { ERC721URIStorage } from "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import { Ownable } from "@openzeppelin/contracts/access/Ownable.sol";
import { Ownable2Step } from "@openzeppelin/contracts/access/Ownable2Step.sol";
import { ReentrancyGuard } from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import { ECDSA } from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import { MessageHashUtils } from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";
import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import { SafeERC20 } from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import { Base64 } from "@openzeppelin/contracts/utils/Base64.sol";
import { Strings } from "@openzeppelin/contracts/utils/Strings.sol";

import { IUniswapV3Pool } from "./interfaces/IUniswapV3Pool.sol";

/// @title Repo Royale
/// @notice Dynamic ERC-721 cards backed by an oracle-signed snapshot of GitHub repository state.
/// @dev Mint/refresh/flag/claim are gated by EIP-191 signatures from `oracleSigner`. CLAWD fees
///      are sized in real time off the CLAWD/USDC Uniswap V3 pool TWAP and split 50/50 between
///      a treasury wallet and the dead address (burn). All ERC-20 movement uses SafeERC20 and
///      every state-changing entry-point follows checks-effects-interactions with a reentrancy
///      guard.
contract RepoRoyale is ERC721URIStorage, Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;
    using MessageHashUtils for bytes32;
    using Strings for uint256;

    // ---------------------------------------------------------------------
    // Types
    // ---------------------------------------------------------------------

    struct RepoData {
        string githubPath; // e.g. "austintgriffith/scaffold-eth-2"
        uint8 originType; // 0 = LeftClaw, 1 = Organic
        bool active;
        bool minted;
    }

    struct CardData {
        uint256 repoId;
        uint256 storedCommitCount;
        uint256 lastRefreshTimestamp;
        bytes32 metadataIPFSHash;
        uint8 engineType;
        uint256 flaggedTimestamp;
        address flaggedBy;
    }

    // ---------------------------------------------------------------------
    // Storage
    // ---------------------------------------------------------------------

    mapping(uint256 => RepoData) public repos;
    mapping(uint256 => CardData) public cards;
    mapping(address => mapping(uint256 => bool)) public usedNonces;

    /// @notice Token addresses are immutable to lock the economic surface at deploy time.
    address public immutable CLAWD;
    address public immutable USDC;
    address public immutable uniswapPool;

    address public treasuryAddress;
    address public oracleSigner;
    uint256 public mintTargetUSD; // 6-decimal precision (e.g. 5_000_000 = $5)
    uint32 public twapWindow; // seconds

    uint256 private _nextTokenId;
    uint256[] private _repoIds;

    address private constant DEAD = 0x000000000000000000000000000000000000dEaD;

    /// @notice Window after a flag in which the original holder may rescue the card by refreshing.
    uint256 public constant CLAIM_WINDOW = 30 days;

    /// @notice Hard cap on the TWAP window. Uniswap observations beyond this are unlikely to be available.
    uint32 public constant MAX_TWAP_WINDOW = 1 days;

    // ---------------------------------------------------------------------
    // Events
    // ---------------------------------------------------------------------

    event CardMinted(
        uint256 indexed tokenId,
        uint256 indexed repoId,
        address indexed minter,
        uint256 commitCount,
        bytes32 ipfsHash
    );
    event CardRefreshed(
        uint256 indexed tokenId,
        address indexed refresher,
        uint256 newCommitCount,
        bytes32 ipfsHash,
        uint8 engine
    );
    event CardFlagged(uint256 indexed tokenId, address indexed flagger, uint256 currentCommitCount);
    event CardClaimed(
        uint256 indexed tokenId,
        address indexed oldOwner,
        address indexed newOwner,
        uint256 newCommitCount,
        bytes32 ipfsHash
    );
    event RepoAdded(uint256 indexed repoId, string githubPath, uint8 originType);
    event RepoRetired(uint256 indexed repoId);
    event TreasuryUpdated(address indexed oldTreasury, address indexed newTreasury);
    event OracleSignerUpdated(address indexed oldSigner, address indexed newSigner);
    event MintTargetUpdated(uint256 oldTarget, uint256 newTarget);
    event TwapWindowUpdated(uint32 oldWindow, uint32 newWindow);

    // ---------------------------------------------------------------------
    // Errors
    // ---------------------------------------------------------------------

    error InvalidAddress();
    error InvalidOriginType();
    error RepoUnknown();
    error RepoInactive();
    error RepoAlreadyMinted();
    error RepoAlreadyRegistered();
    error CommitCountNotIncreased();
    error CardNotFlagged();
    error CardAlreadyFlagged();
    error ClaimWindowNotElapsed();
    error CommitCountUnchanged();
    error NotCardOwner();
    error SignatureExpired();
    error InvalidSignature();
    error NonceAlreadyUsed();
    error InvalidTwapWindow();
    error InvalidMintTarget();
    error TokenDoesNotExist();
    error InsufficientTwapHistory();
    error FeeTooHigh();

    // ---------------------------------------------------------------------
    // Constructor
    // ---------------------------------------------------------------------

    constructor(
        address _clawd,
        address _usdc,
        address _pool,
        address _oracleSigner,
        address _treasury,
        uint256 _mintTargetUSD,
        address _owner
    ) ERC721("Repo Royale", "ROYALE") Ownable(_owner) {
        if (
            _clawd == address(0) || _usdc == address(0) || _pool == address(0) || _oracleSigner == address(0)
                || _treasury == address(0) || _owner == address(0)
        ) {
            revert InvalidAddress();
        }
        if (_mintTargetUSD == 0) revert InvalidMintTarget();

        CLAWD = _clawd;
        USDC = _usdc;
        uniswapPool = _pool;
        oracleSigner = _oracleSigner;
        treasuryAddress = _treasury;
        mintTargetUSD = _mintTargetUSD;
        twapWindow = 1800;

        // Verify pool token ordering: token0 must be USDC, token1 must be CLAWD. The price math in
        // _tickToClawdAmount assumes this ordering (USDC=token0 at 6-dec, CLAWD=token1 at 18-dec).
        if (IUniswapV3Pool(_pool).token0() != _usdc || IUniswapV3Pool(_pool).token1() != _clawd) {
            revert InvalidAddress();
        }
    }

    // ---------------------------------------------------------------------
    // Owner config
    // ---------------------------------------------------------------------

    function addRepo(uint256 repoId, string calldata githubPath, uint8 originType) external onlyOwner {
        if (originType > 1) revert InvalidOriginType();
        RepoData storage r = repos[repoId];
        if (bytes(r.githubPath).length != 0) revert RepoAlreadyRegistered();

        r.githubPath = githubPath;
        r.originType = originType;
        r.active = true;
        r.minted = false;
        _repoIds.push(repoId);

        emit RepoAdded(repoId, githubPath, originType);
    }

    function retireRepo(uint256 repoId) external onlyOwner {
        RepoData storage r = repos[repoId];
        if (bytes(r.githubPath).length == 0) revert RepoUnknown();
        r.active = false;
        emit RepoRetired(repoId);
    }

    function setMintTargetUSD(uint256 newTarget) external onlyOwner {
        if (newTarget == 0) revert InvalidMintTarget();
        emit MintTargetUpdated(mintTargetUSD, newTarget);
        mintTargetUSD = newTarget;
    }

    function setTreasury(address newTreasury) external onlyOwner {
        if (newTreasury == address(0)) revert InvalidAddress();
        emit TreasuryUpdated(treasuryAddress, newTreasury);
        treasuryAddress = newTreasury;
    }

    function setOracleSigner(address newSigner) external onlyOwner {
        if (newSigner == address(0)) revert InvalidAddress();
        emit OracleSignerUpdated(oracleSigner, newSigner);
        oracleSigner = newSigner;
    }

    function setTwapWindow(uint32 newWindow) external onlyOwner {
        if (newWindow == 0 || newWindow > MAX_TWAP_WINDOW) revert InvalidTwapWindow();
        emit TwapWindowUpdated(twapWindow, newWindow);
        twapWindow = newWindow;
    }

    // ---------------------------------------------------------------------
    // Mint / refresh / flag / claim
    // ---------------------------------------------------------------------

    /// @notice Mint a new card for an active repo. Splits the CLAWD fee 50/50 between treasury and burn.
    /// @dev CEI: oracle-signed payload is verified, state is mutated, then SafeERC20 transfers run last.
    function mint(
        uint256 repoId,
        bytes32 ipfsHash,
        uint256 commitCount,
        uint256 nonce,
        uint256 expiry,
        uint256 maxFee,
        bytes calldata signature
    ) external nonReentrant {
        if (block.timestamp > expiry) revert SignatureExpired();
        if (usedNonces[msg.sender][nonce]) revert NonceAlreadyUsed();

        RepoData storage r = repos[repoId];
        if (bytes(r.githubPath).length == 0) revert RepoUnknown();
        if (!r.active) revert RepoInactive();
        if (r.minted) revert RepoAlreadyMinted();

        // Bind signature to msg.sender so an attacker can't front-run a victim's oracle-signed
        // payload and steal the mint.
        bytes32 messageHash = keccak256(
            abi.encodePacked(
                "RepoRoyale mint:",
                repoId,
                ipfsHash,
                commitCount,
                nonce,
                expiry,
                msg.sender,
                block.chainid,
                address(this)
            )
        );
        _verifyOracleSignature(messageHash, signature);

        // Effects: mark nonce + repo before any external call (CEI + replay protection).
        usedNonces[msg.sender][nonce] = true;
        r.minted = true;

        uint256 tokenId = ++_nextTokenId;
        cards[tokenId] = CardData({
            repoId: repoId,
            storedCommitCount: commitCount,
            lastRefreshTimestamp: block.timestamp,
            metadataIPFSHash: ipfsHash,
            engineType: 0,
            flaggedTimestamp: 0,
            flaggedBy: address(0)
        });

        // _mint (not _safeMint) — recipient is msg.sender (an EOA-driven transaction). _safeMint would
        // open an onERC721Received reentrancy vector that nonReentrant + CEI mitigate, but since the
        // recipient is the caller themselves there is no UX win from _safeMint here.
        _mint(msg.sender, tokenId);

        // Interactions: collect fee last.
        _checkAndCollectFee(msg.sender, maxFee);

        emit CardMinted(tokenId, repoId, msg.sender, commitCount, ipfsHash);
    }

    /// @notice Refresh a card with a new commit count + metadata hash. Anyone can call (not just owner).
    /// @dev Paying the fee incentivises community members to keep cards up to date.
    function refresh(
        uint256 tokenId,
        bytes32 ipfsHash,
        uint256 newCommitCount,
        uint8 engine,
        uint256 nonce,
        uint256 expiry,
        uint256 maxFee,
        bytes calldata signature
    ) external nonReentrant {
        if (block.timestamp > expiry) revert SignatureExpired();
        if (usedNonces[msg.sender][nonce]) revert NonceAlreadyUsed();
        if (_ownerOf(tokenId) == address(0)) revert TokenDoesNotExist();

        CardData storage c = cards[tokenId];
        if (!repos[c.repoId].active) revert RepoInactive();
        if (newCommitCount <= c.storedCommitCount) revert CommitCountNotIncreased();

        bytes32 messageHash = keccak256(
            abi.encodePacked(
                "RepoRoyale refresh:",
                tokenId,
                ipfsHash,
                newCommitCount,
                engine,
                nonce,
                expiry,
                msg.sender,
                block.chainid,
                address(this)
            )
        );
        _verifyOracleSignature(messageHash, signature);

        usedNonces[msg.sender][nonce] = true;

        // Refresh clears any pending flag — a fresher snapshot moots the staleness claim.
        c.storedCommitCount = newCommitCount;
        c.metadataIPFSHash = ipfsHash;
        c.engineType = engine;
        c.lastRefreshTimestamp = block.timestamp;
        c.flaggedTimestamp = 0;
        c.flaggedBy = address(0);

        // Interactions: collect fee last (CEI). Same 50/50 split as mint.
        _checkAndCollectFee(msg.sender, maxFee);

        emit CardRefreshed(tokenId, msg.sender, newCommitCount, ipfsHash, engine);
    }

    /// @notice Flag a card as stale by proving (via oracle signature) the on-chain count is behind GitHub.
    /// @dev Once flagged, the holder has CLAIM_WINDOW to refresh; after that, anyone can claim().
    function flagStale(
        uint256 tokenId,
        uint256 currentCommitCount,
        uint256 nonce,
        uint256 expiry,
        bytes calldata signature
    ) external nonReentrant {
        if (block.timestamp > expiry) revert SignatureExpired();
        if (usedNonces[msg.sender][nonce]) revert NonceAlreadyUsed();
        if (_ownerOf(tokenId) == address(0)) revert TokenDoesNotExist();

        CardData storage c = cards[tokenId];
        if (!repos[c.repoId].active) revert RepoInactive();
        if (c.flaggedTimestamp != 0) revert CardAlreadyFlagged();
        if (currentCommitCount <= c.storedCommitCount) revert CommitCountNotIncreased();

        bytes32 messageHash = keccak256(
            abi.encodePacked(
                "RepoRoyale flagStale:",
                tokenId,
                currentCommitCount,
                nonce,
                expiry,
                msg.sender,
                block.chainid,
                address(this)
            )
        );
        _verifyOracleSignature(messageHash, signature);

        usedNonces[msg.sender][nonce] = true;
        c.flaggedTimestamp = block.timestamp;
        c.flaggedBy = msg.sender;

        emit CardFlagged(tokenId, msg.sender, currentCommitCount);
    }

    /// @notice After CLAIM_WINDOW, any user may pay the CLAWD fee to seize a flagged, un-refreshed card.
    function claim(
        uint256 tokenId,
        bytes32 ipfsHash,
        uint256 newCommitCount,
        uint256 nonce,
        uint256 expiry,
        uint256 maxFee,
        bytes calldata signature
    ) external nonReentrant {
        if (block.timestamp > expiry) revert SignatureExpired();
        if (usedNonces[msg.sender][nonce]) revert NonceAlreadyUsed();
        if (_ownerOf(tokenId) == address(0)) revert TokenDoesNotExist();

        CardData storage c = cards[tokenId];
        if (!repos[c.repoId].active) revert RepoInactive();
        if (c.flaggedTimestamp == 0) revert CardNotFlagged();
        if (block.timestamp < c.flaggedTimestamp + CLAIM_WINDOW) revert ClaimWindowNotElapsed();
        if (newCommitCount <= c.storedCommitCount) revert CommitCountNotIncreased();

        bytes32 messageHash = keccak256(
            abi.encodePacked(
                "RepoRoyale claim:",
                tokenId,
                ipfsHash,
                newCommitCount,
                nonce,
                expiry,
                msg.sender,
                block.chainid,
                address(this)
            )
        );
        _verifyOracleSignature(messageHash, signature);

        address oldOwner = ownerOf(tokenId);

        // Effects first: mark nonce, update card state, transfer ownership.
        usedNonces[msg.sender][nonce] = true;
        c.storedCommitCount = newCommitCount;
        c.metadataIPFSHash = ipfsHash;
        c.lastRefreshTimestamp = block.timestamp;
        c.flaggedTimestamp = 0;
        c.flaggedBy = address(0);

        // _transfer skips the ERC721Receiver hook so we keep the surface tight; the new owner is
        // msg.sender, who initiated the transaction and is by definition expecting the token.
        _transfer(oldOwner, msg.sender, tokenId);

        // Interactions: collect fee last (CEI).
        _checkAndCollectFee(msg.sender, maxFee);

        emit CardClaimed(tokenId, oldOwner, msg.sender, newCommitCount, ipfsHash);
    }

    // ---------------------------------------------------------------------
    // Views
    // ---------------------------------------------------------------------

    function getRepoIds() external view returns (uint256[] memory) {
        return _repoIds;
    }

    /// @notice Returns the current CLAWD fee (18-dec) sized off the pool TWAP.
    function currentClawdFee() external view returns (uint256) {
        return _calcClawdFee();
    }

    function tokenURI(uint256 tokenId)
        public
        view
        override(ERC721URIStorage)
        returns (string memory)
    {
        if (_ownerOf(tokenId) == address(0)) revert TokenDoesNotExist();
        CardData memory c = cards[tokenId];
        RepoData memory r = repos[c.repoId];

        string memory originLabel = r.originType == 0 ? "LeftClaw Forged" : "Community Built";

        // On-chain SVG fallback when the IPFS hash hasn't been written yet (card pending generation).
        // Prevents a freshly-claimed/refreshed card from rendering as a broken IPFS link.
        string memory imageURI = c.metadataIPFSHash == bytes32(0)
            ? "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>&#x1F0CF;</text></svg>"
            : string.concat("ipfs://", _bytes32ToHexString(c.metadataIPFSHash));

        // Built in pieces to dodge stack-too-deep when the optimizer is off.
        string memory header = string.concat(
            '{"name":"Repo Royale: ',
            r.githubPath,
            '","description":"A dynamic NFT representing ',
            r.githubPath,
            '","image":"',
            imageURI,
            '"'
        );

        string memory attrs = string.concat(
            ',"attributes":[',
            '{"trait_type":"Commit Count","value":',
            c.storedCommitCount.toString(),
            "},",
            '{"trait_type":"Origin","value":"',
            originLabel,
            '"},',
            '{"trait_type":"Engine","value":',
            uint256(c.engineType).toString(),
            "},",
            '{"trait_type":"Last Refresh","value":',
            c.lastRefreshTimestamp.toString(),
            "}",
            "]}"
        );

        bytes memory json = bytes(string.concat(header, attrs));
        return string.concat("data:application/json;base64,", Base64.encode(json));
    }

    function supportsInterface(bytes4 interfaceId)
        public
        view
        override(ERC721URIStorage)
        returns (bool)
    {
        return super.supportsInterface(interfaceId);
    }

    // ---------------------------------------------------------------------
    // Internal helpers
    // ---------------------------------------------------------------------

    function _verifyOracleSignature(bytes32 messageHash, bytes calldata signature) internal view {
        bytes32 digest = messageHash.toEthSignedMessageHash();
        address recovered = ECDSA.recover(digest, signature);
        if (recovered == address(0) || recovered != oracleSigner) revert InvalidSignature();
    }

    /// @dev Pulls CLAWD from `payer`, halves to treasury and dead address. SafeERC20 reverts on failure.
    /// Reverts if the live fee exceeds the caller's `maxFee` (owner front-running protection) or if
    /// the fee resolves to zero (broken oracle / mint target).
    function _checkAndCollectFee(address payer, uint256 maxFee) internal {
        uint256 fee = _calcClawdFee();
        if (fee == 0) revert InvalidMintTarget();
        if (fee > maxFee) revert FeeTooHigh();

        uint256 toTreasury = fee / 2;
        // Use subtraction so any odd wei flows to the burn side rather than rounding the total.
        uint256 toBurn = fee - toTreasury;

        IERC20 clawd = IERC20(CLAWD);
        if (toTreasury > 0) {
            clawd.safeTransferFrom(payer, treasuryAddress, toTreasury);
        }
        if (toBurn > 0) {
            clawd.safeTransferFrom(payer, DEAD, toBurn);
        }
    }

    /// @dev Returns CLAWD (18-dec) needed to equal `mintTargetUSD` (USDC 6-dec) at the pool TWAP.
    function _calcClawdFee() internal view returns (uint256 clawdAmount) {
        uint32[] memory secondsAgos = new uint32[](2);
        secondsAgos[0] = twapWindow;
        secondsAgos[1] = 0;

        int56 meanTick;
        try IUniswapV3Pool(uniswapPool).observe(secondsAgos) returns (
            int56[] memory tickCumulatives,
            uint160[] memory
        ) {
            int56 tickDelta = tickCumulatives[1] - tickCumulatives[0];
            meanTick = tickDelta / int56(uint56(twapWindow));
            // Round toward negative infinity to match Uniswap's OracleLibrary.consult, which avoids
            // a tiny upward bias in the price for negative-tick pools.
            if (tickDelta < 0 && (tickDelta % int56(uint56(twapWindow)) != 0)) {
                meanTick--;
            }
        } catch {
            // No slot0 fallback: spot price is flash-loan manipulable, so a missing observation
            // history must surface as a hard revert rather than silently switch pricing modes.
            revert InsufficientTwapHistory();
        }

        clawdAmount = _tickToClawdAmount(meanTick, mintTargetUSD);
    }

    /// @dev Converts a tick + 6-dec USDC target into a CLAWD (18-dec) amount via sqrtPriceX96.
    function _tickToClawdAmount(int56 tick, uint256 usdTarget6dec) internal pure returns (uint256) {
        // Cast to int24 — pool ticks live in [MIN_TICK, MAX_TICK] = [-887272, 887272], well inside int24.
        int24 tickI24;
        if (tick > int56(uint56(uint24(int24(MAX_TICK))))) {
            tickI24 = int24(MAX_TICK);
        } else if (tick < int56(int24(MIN_TICK))) {
            tickI24 = int24(MIN_TICK);
        } else {
            tickI24 = int24(tick);
        }

        uint160 sqrtPriceX96 = _getSqrtRatioAtTick(tickI24);

        // price (token1/token0, raw) = sqrtPriceX96^2 / 2^192. With token0=USDC (6-dec) and
        // token1=CLAWD (18-dec): clawd_raw = usdc_raw * price. Apply the multiplication in two
        // 96-bit shifts to dodge a uint256 overflow on sqrtPriceX96^2 for large ticks.
        uint256 priceStep1 = (uint256(sqrtPriceX96) * usdTarget6dec) >> 96;
        return (priceStep1 * uint256(sqrtPriceX96)) >> 96;
    }

    /// @dev Convert bytes32 → 64-char lowercase hex string (no 0x prefix). Used for IPFS image URI.
    function _bytes32ToHexString(bytes32 value) internal pure returns (string memory) {
        bytes16 HEX = 0x30313233343536373839616263646566;
        bytes memory out = new bytes(64);
        for (uint256 i = 0; i < 32; i++) {
            uint8 b = uint8(value[i]);
            out[2 * i] = HEX[b >> 4];
            out[2 * i + 1] = HEX[b & 0x0f];
        }
        return string(out);
    }

    // ---------------------------------------------------------------------
    // TickMath (inlined from Uniswap v3-core/contracts/libraries/TickMath.sol)
    //
    // Only `getSqrtRatioAtTick` is included; reproduced verbatim modulo the unchecked block
    // (the original Solidity 0.7 file relies on implicit overflow which 0.8.x disables).
    // ---------------------------------------------------------------------

    int24 internal constant MIN_TICK = -887272;
    int24 internal constant MAX_TICK = -MIN_TICK;

    function _getSqrtRatioAtTick(int24 tick) internal pure returns (uint160 sqrtPriceX96) {
        unchecked {
            uint256 absTick = tick < 0 ? uint256(-int256(tick)) : uint256(int256(tick));
            require(absTick <= uint256(int256(MAX_TICK)), "T");

            uint256 ratio = absTick & 0x1 != 0
                ? 0xfffcb933bd6fad37aa2d162d1a594001
                : 0x100000000000000000000000000000000;
            if (absTick & 0x2 != 0) ratio = (ratio * 0xfff97272373d413259a46990580e213a) >> 128;
            if (absTick & 0x4 != 0) ratio = (ratio * 0xfff2e50f5f656932ef12357cf3c7fdcc) >> 128;
            if (absTick & 0x8 != 0) ratio = (ratio * 0xffe5caca7e10e4e61c3624eaa0941cd0) >> 128;
            if (absTick & 0x10 != 0) ratio = (ratio * 0xffcb9843d60f6159c9db58835c926644) >> 128;
            if (absTick & 0x20 != 0) ratio = (ratio * 0xff973b41fa98c081472e6896dfb254c0) >> 128;
            if (absTick & 0x40 != 0) ratio = (ratio * 0xff2ea16466c96a3843ec78b326b52861) >> 128;
            if (absTick & 0x80 != 0) ratio = (ratio * 0xfe5dee046a99a2a811c461f1969c3053) >> 128;
            if (absTick & 0x100 != 0) ratio = (ratio * 0xfcbe86c7900a88aedcffc83b479aa3a4) >> 128;
            if (absTick & 0x200 != 0) ratio = (ratio * 0xf987a7253ac413176f2b074cf7815e54) >> 128;
            if (absTick & 0x400 != 0) ratio = (ratio * 0xf3392b0822b70005940c7a398e4b70f3) >> 128;
            if (absTick & 0x800 != 0) ratio = (ratio * 0xe7159475a2c29b7443b29c7fa6e889d9) >> 128;
            if (absTick & 0x1000 != 0) ratio = (ratio * 0xd097f3bdfd2022b8845ad8f792aa5825) >> 128;
            if (absTick & 0x2000 != 0) ratio = (ratio * 0xa9f746462d870fdf8a65dc1f90e061e5) >> 128;
            if (absTick & 0x4000 != 0) ratio = (ratio * 0x70d869a156d2a1b890bb3df62baf32f7) >> 128;
            if (absTick & 0x8000 != 0) ratio = (ratio * 0x31be135f97d08fd981231505542fcfa6) >> 128;
            if (absTick & 0x10000 != 0) ratio = (ratio * 0x9aa508b5b7a84e1c677de54f3e99bc9) >> 128;
            if (absTick & 0x20000 != 0) ratio = (ratio * 0x5d6af8dedb81196699c329225ee604) >> 128;
            if (absTick & 0x40000 != 0) ratio = (ratio * 0x2216e584f5fa1ea926041bedfe98) >> 128;
            if (absTick & 0x80000 != 0) ratio = (ratio * 0x48a170391f7dc42444e8fa2) >> 128;

            if (tick > 0) ratio = type(uint256).max / ratio;

            // this divides by 1<<32 rounding up to go from a Q128.128 to a Q128.96.
            // we then downcast because we know the result always fits within 160 bits due to our tick input constraint
            // we round up in the division so getTickAtSqrtRatio of the output price is always consistent
            sqrtPriceX96 = uint160((ratio >> 32) + (ratio % (1 << 32) == 0 ? 0 : 1));
        }
    }
}
