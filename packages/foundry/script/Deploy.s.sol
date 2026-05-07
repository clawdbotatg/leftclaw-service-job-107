//SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./DeployHelpers.s.sol";
import { DeployRepoRoyale } from "./DeployRepoRoyale.s.sol";

/**
 * @notice Main deployment script for all contracts
 * @dev Run this when you want to deploy multiple contracts at once
 *
 * Example: yarn deploy # runs this script(without`--file` flag)
 */
contract DeployScript is ScaffoldETHDeploy {
    function run() external {
        DeployRepoRoyale deployRepoRoyale = new DeployRepoRoyale();
        deployRepoRoyale.run();
    }
}
