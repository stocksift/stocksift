// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {StockSiftDrops} from "../src/StockSiftDrops.sol";
import {SiftVault} from "../src/SiftVault.sol";
import {MockStock} from "./mocks/MockStock.sol";

abstract contract SiftBase is Test {
    struct Entry {
        uint8 kind;
        address account;
        uint128 amount;
    }

    StockSiftDrops drops;
    MockStock spcx;
    MockStock usdg;
    address creator = makeAddr("creator");
    address stranger = makeAddr("stranger");
    bytes constant RULES = bytes('{"v":1,"kind":"list","chain":4663}');

    function setUp() public virtual {
        vm.warp(1_800_000_000);
        spcx = new MockStock("SPCX");
        usdg = new MockStock("USDG");
        address[] memory t = new address[](2);
        t[0] = address(spcx);
        t[1] = address(usdg);
        drops = new StockSiftDrops(t);
    }

    // ---- list helpers: an independent Merkle implementation (recursive, not the contract's loop)

    function pack(Entry[] memory e) internal pure returns (bytes memory out) {
        for (uint256 i; i < e.length; ++i) out = bytes.concat(out, abi.encodePacked(e[i].kind, e[i].account, e[i].amount));
    }

    function sortEntries(Entry[] memory e) internal pure returns (Entry[] memory) {
        for (uint256 i = 1; i < e.length; ++i) {
            for (uint256 j = i; j > 0 && key(e[j]) < key(e[j - 1]); --j) (e[j], e[j - 1]) = (e[j - 1], e[j]);
        }
        return e;
    }

    function key(Entry memory e) internal pure returns (uint256) {
        return (uint256(e.kind) << 160) | uint160(e.account);
    }

    function leaf(uint256 i, Entry memory e) internal pure returns (bytes32) {
        return keccak256(abi.encodePacked(keccak256(abi.encode(i, uint256(e.kind), e.account, uint256(e.amount)))));
    }

    function leaves(Entry[] memory e) internal pure returns (bytes32[] memory l) {
        l = new bytes32[](e.length);
        for (uint256 i; i < e.length; ++i) l[i] = leaf(i, e[i]);
    }

    function up(bytes32[] memory l) internal pure returns (bytes32[] memory o) {
        o = new bytes32[]((l.length + 1) / 2);
        for (uint256 i; i < o.length; ++i) {
            if (2 * i + 1 == l.length) o[i] = l[2 * i];
            else o[i] = l[2 * i] < l[2 * i + 1] ? keccak256(abi.encodePacked(l[2 * i], l[2 * i + 1])) : keccak256(abi.encodePacked(l[2 * i + 1], l[2 * i]));
        }
    }

    function rootOf(Entry[] memory e) internal pure returns (bytes32) {
        bytes32[] memory l = leaves(e);
        while (l.length > 1) l = up(l);
        return l[0];
    }

    function proofOf(Entry[] memory e, uint256 i) internal pure returns (bytes32[] memory p) {
        bytes32[] memory l = leaves(e);
        while (l.length > 1) {
            uint256 s = i ^ 1;
            if (s < l.length) {
                bytes32[] memory q = new bytes32[](p.length + 1);
                for (uint256 k; k < p.length; ++k) q[k] = p[k];
                q[p.length] = l[s];
                p = q;
            }
            l = up(l);
            i >>= 1;
        }
    }

    function sumOf(Entry[] memory e) internal pure returns (uint128 s) {
        for (uint256 i; i < e.length; ++i) s += e[i].amount;
    }

    function wallets(uint256 n, uint128 each) internal returns (Entry[] memory e) {
        e = new Entry[](n);
        for (uint256 i; i < n; ++i) e[i] = Entry(0, makeAddr(string.concat("w", vm.toString(i))), each + uint128(i));
        return sortEntries(e);
    }

    function fund(MockStock t, address who, uint256 v) internal {
        t.mint(who, v);
        vm.prank(who);
        t.approve(address(drops), v);
    }

    function open(MockStock t, Entry[] memory e, uint40 deadline) internal returns (uint256 id) {
        uint128 s = sumOf(e);
        fund(t, creator, s);
        bytes memory list = pack(e);
        bytes32 r = rootOf(e);
        vm.prank(creator);
        id = drops.create(address(t), r, keccak256(RULES), 0, s, deadline, RULES, list);
    }

    function soon() internal view returns (uint40) {
        return uint40(block.timestamp + 7 days);
    }
}
