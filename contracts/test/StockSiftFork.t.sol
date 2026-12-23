// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test, stdStorage, StdStorage} from "forge-std/Test.sol";
import {StockSiftDrops} from "../src/StockSiftDrops.sol";

interface IStock {
    function ACCESS_CONTROLLED_REGISTRY() external view returns (address);
    function balanceOf(address) external view returns (uint256);
    function approve(address, uint256) external returns (bool);
    function pause() external;
    function unpause() external;
    function adminBurn(address, uint256) external;
    function uiMultiplier() external view returns (uint256);
    function updateMultiplier(uint256) external;
}

interface IRegistry {
    function blockAccounts(address[] calldata) external;
    function unblockAccounts(address[] calldata) external;
}

/// @notice The contract with the real token list and the real SPCX and USDG on a fork. Skipped without FORK_URL and LISTED
///         (npm run test:fork sets both).
contract StockSiftForkTest is Test {
    using stdStorage for StdStorage;

    address constant SPCX = 0x4a0E65A3EcceC6dBe60AE065F2e7bb85Fae35eEa;
    address constant USDG = 0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168;
    bytes constant RULES = bytes('{"v":1,"kind":"list","chain":4663}');
    StockSiftDrops drops;
    address creator = makeAddr("fork creator");
    address issuer = makeAddr("fork issuer");
    address a = address(0x1111111111111111111111111111111111111111);
    address b = address(0x2222222222222222222222222222222222222222);
    uint256 deployGas;

    function setUp() public {
        string memory url = vm.envOr("FORK_URL", string(""));
        address[] memory none;
        address[] memory list = vm.envOr("LISTED", ",", none);
        if (bytes(url).length == 0 || list.length == 0) {
            vm.skip(true);
            return;
        }
        vm.createSelectFork(url);
        uint256 before = gasleft();
        drops = new StockSiftDrops(list);
        deployGas = before - gasleft();
    }

    /// @dev Calls as the issuer. When the token names a missing role, the fork's storage gives the issuer that role, as the real
    ///      issuer has it, and the call is made again.
    function _asIssuer(address registry, address to, bytes memory data) private {
        vm.prank(issuer);
        (bool ok, bytes memory err) = to.call(data);
        if (!ok) {
            assertEq(bytes4(err), bytes4(0xe2517d3f), "not a role check");
            bytes32 role;
            assembly {
                role := mload(add(err, 0x44))
            }
            stdstore.target(registry).sig("hasRole(bytes32,address)").with_key(role).with_key(issuer).checked_write(true);
            vm.prank(issuer);
            (ok,) = to.call(data);
        }
        assertTrue(ok, "issuer call failed");
    }

    function _open(address token, uint128 each) private returns (uint256 id, bytes32[] memory pa, bytes32[] memory pb) {
        bytes memory list = abi.encodePacked(uint8(0), a, each, uint8(0), b, each);
        (bytes32 root,,) = drops.readList(list);
        deal(token, creator, uint256(each) * 2);
        vm.startPrank(creator);
        IStock(token).approve(address(drops), uint256(each) * 2);
        id = drops.create(token, root, keccak256(RULES), 0, each * 2, uint40(block.timestamp + 1 days), RULES, list);
        vm.stopPrank();
        pa = new bytes32[](1);
        pb = new bytes32[](1);
        pa[0] = drops.leafOf(1, 0, b, each);
        pb[0] = drops.leafOf(0, 0, a, each);
    }

    function test_Fork_DeploysWithTheWholeTokenList() public {
        emit log_named_uint("constructor execution gas", deployGas);
        emit log_named_uint("tokens", drops.tokenCount());
        assertTrue(drops.listed(SPCX) && drops.listed(USDG));
        assertLt(deployGas, 20_000_000);
    }

    function test_Fork_SpcxAndUsdgClaimAndReturn() public {
        address[2] memory tokens = [SPCX, USDG];
        for (uint256 i; i < 2; ++i) {
            uint128 each = i == 0 ? 0.25 ether : 5e6;
            (uint256 id, bytes32[] memory pa,) = _open(tokens[i], each);
            uint256 had = IStock(tokens[i]).balanceOf(a);
            drops.claim(id, 0, a, each, pa);
            assertEq(IStock(tokens[i]).balanceOf(a) - had, each);
            vm.warp(block.timestamp + 1 days + 1);
            drops.reclaim(id);
            assertEq(IStock(tokens[i]).balanceOf(creator), each);
        }
    }

    function test_Fork_PauseStopsClaimsAndTheyWorkAfterIt() public {
        address reg = IStock(SPCX).ACCESS_CONTROLLED_REGISTRY();
        (uint256 id, bytes32[] memory pa,) = _open(SPCX, 1 ether);
        _asIssuer(reg, SPCX, abi.encodeCall(IStock.pause, ()));
        vm.expectRevert();
        drops.claim(id, 0, a, 1 ether, pa);
        _asIssuer(reg, SPCX, abi.encodeCall(IStock.unpause, ()));
        drops.claim(id, 0, a, 1 ether, pa);
        assertTrue(drops.isClaimed(id, 0));
    }

    function test_Fork_ABlockedRecipientDoesNotStopTheOther() public {
        address reg = IStock(SPCX).ACCESS_CONTROLLED_REGISTRY();
        (uint256 id, bytes32[] memory pa, bytes32[] memory pb) = _open(SPCX, 1 ether);
        address[] memory who = new address[](1);
        who[0] = a;
        _asIssuer(reg, reg, abi.encodeCall(IRegistry.blockAccounts, (who)));
        vm.expectRevert();
        drops.claim(id, 0, a, 1 ether, pa);
        assertFalse(drops.isClaimed(id, 0));
        drops.claim(id, 1, b, 1 ether, pb);
        assertTrue(drops.isClaimed(id, 1));
    }

    function test_Fork_ABlockedVaultStopsOnlyItsOwnDistribution() public {
        address reg = IStock(SPCX).ACCESS_CONTROLLED_REGISTRY();
        (uint256 one, bytes32[] memory pa,) = _open(SPCX, 1 ether);
        (uint256 two,,) = _open(SPCX, 1 ether);
        address[] memory who = new address[](1);
        who[0] = drops.drops(one).vault;
        _asIssuer(reg, reg, abi.encodeCall(IRegistry.blockAccounts, (who)));
        vm.expectRevert();
        drops.claim(one, 0, a, 1 ether, pa);
        drops.claim(two, 0, a, 1 ether, pa);
        assertTrue(drops.isClaimed(two, 0));
    }

    function test_Fork_AnIssuerBurnAtTheVaultShowsInFunding() public {
        address reg = IStock(SPCX).ACCESS_CONTROLLED_REGISTRY();
        (uint256 id, bytes32[] memory pa, bytes32[] memory pb) = _open(SPCX, 1 ether);
        _asIssuer(reg, SPCX, abi.encodeCall(IStock.adminBurn, (drops.drops(id).vault, 0.5 ether)));
        (uint256 owed, uint256 held) = drops.funding(id);
        assertEq(owed, 2 ether);
        assertEq(held, 1.5 ether);
        drops.claim(id, 0, a, 1 ether, pa);
        vm.expectRevert();
        drops.claim(id, 1, b, 1 ether, pb);
        vm.warp(block.timestamp + 1 days + 1);
        drops.reclaim(id);
        assertEq(IStock(SPCX).balanceOf(creator), 0.5 ether);
    }

    function test_Fork_AMultiplierChangeLeavesAmountsAlone() public {
        address reg = IStock(SPCX).ACCESS_CONTROLLED_REGISTRY();
        (uint256 id, bytes32[] memory pa,) = _open(SPCX, 1 ether);
        uint256 had = IStock(SPCX).balanceOf(a);
        _asIssuer(reg, SPCX, abi.encodeCall(IStock.updateMultiplier, (IStock(SPCX).uiMultiplier() * 2)));
        drops.claim(id, 0, a, 1 ether, pa);
        assertEq(IStock(SPCX).balanceOf(a) - had, 1 ether);
    }
}
