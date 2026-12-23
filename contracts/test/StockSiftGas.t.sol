// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {SiftBase} from "./SiftBase.sol";

/// @notice Gas of the largest things the contract accepts, so the site's relay cap (src/lib/relay.ts, MAX_GAS) has a source.
contract StockSiftGasTest is SiftBase {
    function _create(uint256 n, uint256 rulesSize) private returns (uint256 used, uint256 calldataGas) {
        bytes memory list;
        for (uint256 i; i < n; ++i) list = bytes.concat(list, abi.encodePacked(uint8(0), address(uint160(0x1111111111111111 + i)), uint128(1 ether)));
        bytes memory rules = new bytes(rulesSize);
        for (uint256 i; i < rulesSize; ++i) rules[i] = "x";
        (bytes32 root, uint256 total,) = drops.readList(list);
        spcx.mint(creator, total);
        vm.startPrank(creator);
        spcx.approve(address(drops), total);
        bytes memory data = abi.encodeCall(
            drops.create, (address(spcx), root, keccak256(rules), 0, uint128(total), uint40(block.timestamp + 1 days), rules, list)
        );
        uint256 before = gasleft();
        (bool ok,) = address(drops).call(data);
        used = before - gasleft();
        vm.stopPrank();
        assertTrue(ok);
        for (uint256 i; i < data.length; ++i) calldataGas += data[i] == 0 ? 4 : 16;
    }

    function test_GasOfTheLargestCreate() public {
        (uint256 used, uint256 data) = _create(500, 32_768);
        emit log_named_uint("create, 500 recipients, 32 KB rules: execution", used);
        emit log_named_uint("create, 500 recipients, 32 KB rules: calldata", data);
        assertLt(21_000 + used + data, 6_000_000);
    }

    function test_GasOfAnOrdinaryCreate() public {
        (uint256 used, uint256 data) = _create(100, 1_000);
        emit log_named_uint("create, 100 recipients, 1 KB rules: total", 21_000 + used + data);
    }

    /// @dev On a node without the ArbSys precompile the address holds 0xfe, which burns all gas it receives.
    function test_AMissingPrecompileCostsLittle() public {
        vm.etch(address(0x64), hex"fe");
        uint256 before = gasleft();
        assertEq(drops.chainBlock(), block.number);
        assertLt(before - gasleft(), 70_000);
        _create(10, 100);
    }
}
