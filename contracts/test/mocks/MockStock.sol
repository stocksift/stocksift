// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @dev Behaves like an issuer-controlled stock token: pause, blocklist, burn at any address, a display multiplier. Plus switches
///      for tokens that misbehave.
contract MockStock {
    string public symbol;
    uint8 public constant decimals = 18;
    uint256 public totalSupply;
    uint256 public uiMultiplier = 1e18;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    mapping(address => bool) public isBlocked;
    bool public paused;
    bool public returnFalse;
    uint256 public feeBps;
    address public callTo;
    bytes public callData;

    event Transfer(address indexed from, address indexed to, uint256 value);

    error Blocked(address account);
    error Paused();

    constructor(string memory s) {
        symbol = s;
    }

    function mint(address to, uint256 v) external {
        totalSupply += v;
        balanceOf[to] += v;
        emit Transfer(address(0), to, v);
    }

    function adminBurn(address from, uint256 v) external {
        totalSupply -= v;
        balanceOf[from] -= v;
        emit Transfer(from, address(0), v);
    }

    function setPaused(bool v) external { paused = v; }
    function setBlocked(address a, bool v) external { isBlocked[a] = v; }
    function setMultiplier(uint256 v) external { uiMultiplier = v; }
    function setReturnFalse(bool v) external { returnFalse = v; }
    function setFee(uint256 v) external { feeBps = v; }
    function setCallback(address to, bytes calldata data) external { callTo = to; callData = data; }

    function approve(address s, uint256 v) external returns (bool) {
        allowance[msg.sender][s] = v;
        return true;
    }

    function transfer(address to, uint256 v) external returns (bool) {
        return _move(msg.sender, to, v);
    }

    function transferFrom(address from, address to, uint256 v) external returns (bool) {
        allowance[from][msg.sender] -= v;
        return _move(from, to, v);
    }

    function _move(address from, address to, uint256 v) private returns (bool) {
        if (returnFalse) return false;
        if (paused) revert Paused();
        if (isBlocked[from]) revert Blocked(from);
        if (isBlocked[to]) revert Blocked(to);
        balanceOf[from] -= v;
        uint256 fee = v * feeBps / 10_000;
        balanceOf[to] += v - fee;
        emit Transfer(from, to, v - fee);
        if (callTo != address(0)) {
            (bool ok, bytes memory out) = callTo.call(callData);
            if (!ok) assembly { revert(add(out, 32), mload(out)) }
        }
        return true;
    }
}

contract MockArbSys {
    uint256 public arbBlockNumber = 144_000_000;
}
