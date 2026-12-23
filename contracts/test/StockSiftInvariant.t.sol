// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {SiftBase} from "./SiftBase.sol";
import {StockSiftDrops} from "../src/StockSiftDrops.sol";
import {MockStock} from "./mocks/MockStock.sol";

/// @dev Random creates, claims, reclaims, pauses, blocks and time jumps over many distributions.
contract Handler is SiftBase {
    uint256[] public ids;
    mapping(uint256 => uint256) public paid;
    mapping(uint256 => uint256) public returned;
    uint256 public earlyReclaims;
    uint256 public lateClaims;
    mapping(uint256 => bytes) lists;
    mapping(uint256 => uint256) sizes;

    function make(uint256 seed) external {
        if (ids.length >= 6) return;
        uint256 n = bound(seed, 1, 9);
        Entry[] memory e = wallets(n, uint128(bound(seed >> 8, 1, 1e20)));
        uint256 id = open(spcx, e, uint40(block.timestamp + bound(seed >> 80, 1 hours, 30 days)));
        ids.push(id);
        lists[id] = abi.encode(e);
        sizes[id] = n;
    }

    function claim(uint256 a, uint256 b) external {
        if (ids.length == 0) return;
        uint256 id = ids[a % ids.length];
        Entry[] memory e = abi.decode(lists[id], (Entry[]));
        uint256 i = b % sizes[id];
        bool late = block.timestamp > drops.drops(id).deadline;
        try drops.claim(id, i, e[i].account, e[i].amount, proofOf(e, i)) {
            paid[id] += e[i].amount;
            if (late) ++lateClaims;
        } catch {}
    }

    function reclaim(uint256 a) external {
        if (ids.length == 0) return;
        uint256 id = ids[a % ids.length];
        bool early = block.timestamp <= drops.drops(id).deadline;
        try drops.reclaim(id) returns (uint256 v) {
            returned[id] += v;
            if (early) ++earlyReclaims;
        } catch {}
    }

    function wait_(uint256 s) external {
        vm.warp(block.timestamp + bound(s, 1 minutes, 5 days));
    }

    function pause(bool v) external {
        spcx.setPaused(v);
    }

    function idsLength() external view returns (uint256) {
        return ids.length;
    }

    function core() external view returns (StockSiftDrops, MockStock) {
        return (drops, spcx);
    }
}

contract StockSiftInvariantTest is SiftBase {
    Handler h;

    function setUp() public override {
        h = new Handler();
        h.setUp();
        (drops, spcx) = h.core();
        bytes4[] memory s = new bytes4[](5);
        s[0] = Handler.make.selector;
        s[1] = Handler.claim.selector;
        s[2] = Handler.reclaim.selector;
        s[3] = Handler.wait_.selector;
        s[4] = Handler.pause.selector;
        targetSelector(FuzzSelector(address(h), s));
        targetContract(address(h));
    }

    /// Every token that went in is in the vault, with a listed recipient, or back with the creator.
    function invariant_EveryTokenIsAccountedForPerDistribution() public view {
        for (uint256 i; i < h.idsLength(); ++i) {
            uint256 id = h.ids(i);
            StockSiftDrops.Drop memory d = drops.drops(id);
            assertEq(spcx.balanceOf(d.vault) + h.paid(id) + h.returned(id), d.total);
            assertEq(d.claimedAmount, h.paid(id));
            assertLe(d.claimedAmount, d.total);
        }
    }

    function invariant_NothingLeavesEarlyOrLate() public view {
        assertEq(h.earlyReclaims(), 0);
        assertEq(h.lateClaims(), 0);
    }

    function invariant_TheDropsContractHoldsNothing() public view {
        assertEq(spcx.balanceOf(address(drops)), 0);
    }
}
