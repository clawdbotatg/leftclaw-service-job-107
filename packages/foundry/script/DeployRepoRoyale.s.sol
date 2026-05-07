// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./DeployHelpers.s.sol";
import { RepoRoyale } from "../contracts/RepoRoyale.sol";

/**
 * @notice Deploys RepoRoyale on Base mainnet (chain id 8453) wired to the live CLAWD/USDC pool.
 *
 * Constructor arguments (Base mainnet):
 *   _clawd          = 0x9f86dB9fc6f7c9408e8Fda3Ff8ce4e78ac7a6b07
 *   _usdc           = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913
 *   _pool           = 0xb72A6e1091D43e19284050b7132e0646509EBa5d  (CLAWD/USDC 1% fee)
 *   _oracleSigner   = 0x0000000000000000000000000000000000001234  (placeholder, owner sets via setOracleSigner)
 *   _treasury       = 0xc99f74bc7c065d8c51bd724da898d44f775a8a19  (client wallet)
 *   _mintTargetUSD  = 5_000_000                                   ($5, 6-dec)
 *   _owner          = deployer                                    (transferred to client at end of run)
 *
 * Ownership note: Ownable2Step requires the new owner (client) to call acceptOwnership() before
 * the transfer is final. Until then the deployer remains the active owner.
 *
 * Example:
 *   yarn deploy --file DeployRepoRoyale.s.sol
 *   yarn deploy --file DeployRepoRoyale.s.sol --network base
 */
contract DeployRepoRoyale is ScaffoldETHDeploy {
    // Base mainnet token + pool addresses.
    address constant CLAWD = 0x9f86dB9fc6f7c9408e8Fda3Ff8ce4e78ac7a6b07;
    address constant USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    address constant CLAWD_USDC_POOL = 0xb72A6e1091D43e19284050b7132e0646509EBa5d;

    address constant CLIENT_WALLET = 0xC99F74bC7c065d8c51BD724Da898d44F775a8a19;
    address constant ORACLE_SIGNER_PLACEHOLDER = 0x0000000000000000000000000000000000001234;

    uint256 constant MINT_TARGET_USD = 5_000_000; // $5, 6-decimal precision

    function run() external ScaffoldEthDeployerRunner {
        RepoRoyale royale = new RepoRoyale(
            CLAWD, USDC, CLAWD_USDC_POOL, ORACLE_SIGNER_PLACEHOLDER, CLIENT_WALLET, MINT_TARGET_USD, deployer
        );

        // NOTE: Do NOT add repos here. The oracle signer is a placeholder at deploy time, so any
        // repo seeded now would be mintable by anyone who can forge a signature against the
        // placeholder key. Client must: 1) call acceptOwnership(), 2) call setOracleSigner(realSigner),
        // 3) then call addRepo(...) for each launch repo.

        // Hand the contract over to the client. They must call acceptOwnership() to finalize.
        royale.transferOwnership(CLIENT_WALLET);

        deployments.push(Deployment({ name: "RepoRoyale", addr: address(royale) }));
    }
}
