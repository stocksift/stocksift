// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

interface IERC20Min {
    function balanceOf(address account) external view returns (uint256);
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// @notice ERC-20 calls that treat "returned false" and "no code there" as failures and pass the token's own error through.
library TokenCall {
    error TokenRefused(address token);

    function transfer(address token, address to, uint256 amount) internal {
        _call(token, abi.encodeCall(IERC20Min.transfer, (to, amount)));
    }

    function transferFrom(address token, address from, address to, uint256 amount) internal {
        _call(token, abi.encodeCall(IERC20Min.transferFrom, (from, to, amount)));
    }

    function _call(address token, bytes memory data) private {
        (bool ok, bytes memory out) = token.call(data);
        if (!ok) {
            if (out.length == 0) revert TokenRefused(token);
            assembly ("memory-safe") {
                revert(add(out, 32), mload(out))
            }
        }
        if (out.length == 0 ? token.code.length == 0 : !abi.decode(out, (bool))) revert TokenRefused(token);
    }
}
