// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {TokenCall} from "./TokenCall.sol";

/// @title SiftVault
/// @notice Holds the tokens of exactly one distribution. Only the StockSiftDrops contract that made it can move them, and
///         that contract only sends them to a listed recipient or, after the deadline, back to the creator.
/// @dev One address per distribution on purpose: stock tokens let their issuer block or burn at an address, and with a shared
///      pool one blocked distribution would freeze everybody else's.
contract SiftVault {
    address public immutable drops;
    address public immutable token;

    error OnlyDrops();

    constructor(address token_) {
        drops = msg.sender;
        token = token_;
    }

    function send(address to, uint256 amount) external {
        if (msg.sender != drops) revert OnlyDrops();
        TokenCall.transfer(token, to, amount);
    }
}
