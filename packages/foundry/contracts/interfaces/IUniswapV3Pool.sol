// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title Minimal Uniswap V3 pool interface
/// @notice Only exposes the functions Repo Royale needs (TWAP observation + token-ordering check).
interface IUniswapV3Pool {
    /// @notice Returns the cumulative tick and liquidity values as of each timestamp `secondsAgos` from the current block timestamp.
    function observe(uint32[] calldata secondsAgos)
        external
        view
        returns (int56[] memory tickCumulatives, uint160[] memory secondsPerLiquidityCumulativeX128s);

    /// @notice The 0th storage slot in the pool stores many values, exposed as a single method.
    function slot0()
        external
        view
        returns (
            uint160 sqrtPriceX96,
            int24 tick,
            uint16 observationIndex,
            uint16 observationCardinality,
            uint16 observationCardinalityNext,
            uint8 feeProtocol,
            bool unlocked
        );

    /// @notice The first of the two tokens of the pool, sorted by address.
    function token0() external view returns (address);

    /// @notice The second of the two tokens of the pool, sorted by address.
    function token1() external view returns (address);
}
