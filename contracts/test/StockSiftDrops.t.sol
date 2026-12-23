// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {SiftBase} from "./SiftBase.sol";
import {StockSiftDrops} from "../src/StockSiftDrops.sol";
import {SiftVault} from "../src/SiftVault.sol";
import {TokenCall} from "../src/TokenCall.sol";
import {MockStock, MockArbSys} from "./mocks/MockStock.sol";

contract StockSiftDropsTest is SiftBase {
    uint256 constant N = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141;

    // ---------------------------------------------------------------- setup

    function test_ConstructorListsTokensAndRecordsHash() public view {
        address[] memory t = new address[](2);
        t[0] = address(spcx);
        t[1] = address(usdg);
        assertEq(drops.tokenListHash(), keccak256(abi.encode(t)));
        assertEq(drops.tokenCount(), 2);
        assertTrue(drops.listed(address(spcx)));
        assertFalse(drops.listed(address(this)));
    }

    function test_ConstructorRefusesEmptyRepeatedOrCodelessTokens() public {
        address[] memory t = new address[](0);
        vm.expectRevert(StockSiftDrops.BadTokenList.selector);
        new StockSiftDrops(t);
        t = new address[](2);
        t[0] = t[1] = address(spcx);
        vm.expectRevert(StockSiftDrops.BadTokenList.selector);
        new StockSiftDrops(t);
        t[1] = address(0xBEEF);
        vm.expectRevert(StockSiftDrops.BadTokenList.selector);
        new StockSiftDrops(t);
    }

    // ---------------------------------------------------------------- create

    function test_CreateStoresEverythingAndFundsItsOwnVault() public {
        Entry[] memory e = wallets(3, 1e15);
        uint256 id = open(spcx, e, soon());
        StockSiftDrops.Drop memory d = drops.drops(id);
        assertEq(id, 1);
        assertEq(d.creator, creator);
        assertEq(d.token, address(spcx));
        assertEq(d.recipients, 3);
        assertEq(d.total, sumOf(e));
        assertEq(d.root, rootOf(e));
        assertEq(d.rulesHash, keccak256(RULES));
        assertEq(d.createdBlock, block.number);
        assertEq(spcx.balanceOf(d.vault), d.total);
        assertEq(spcx.balanceOf(address(drops)), 0);
        assertEq(SiftVault(d.vault).drops(), address(drops));
        (uint256 owed, uint256 held) = drops.funding(id);
        assertEq(owed, held);
    }

    function test_CreatePublishesRulesAndList() public {
        Entry[] memory e = wallets(2, 5);
        fund(spcx, creator, sumOf(e));
        bytes memory list = pack(e);
        bytes32 r = rootOf(e);
        vm.expectEmit(address(drops));
        emit StockSiftDrops.Published(1, RULES, list);
        vm.prank(creator);
        drops.create(address(spcx), r, keccak256(RULES), 0, sumOf(e), soon(), RULES, list);
    }

    function _try(address token, bytes32 root, bytes32 rh, uint64 snap, uint128 total, uint40 dl, bytes memory rules, bytes memory list, bytes memory err) private {
        vm.prank(creator);
        vm.expectRevert(err);
        drops.create(token, root, rh, snap, total, dl, rules, list);
    }

    function test_CreateRefusals() public {
        Entry[] memory e = wallets(3, 100);
        uint128 s = sumOf(e);
        fund(spcx, creator, s);
        bytes memory list = pack(e);
        bytes32 r = rootOf(e);
        bytes32 h = keccak256(RULES);
        uint40 dl = soon();
        _try(address(this), r, h, 0, s, dl, RULES, list, abi.encodeWithSelector(StockSiftDrops.TokenNotListed.selector, address(this)));
        _try(address(spcx), r, h, 0, s, uint40(block.timestamp + 1 hours - 1), RULES, list, abi.encodePacked(StockSiftDrops.BadDeadline.selector));
        _try(address(spcx), r, h, 0, s, uint40(block.timestamp + 365 days + 1), RULES, list, abi.encodePacked(StockSiftDrops.BadDeadline.selector));
        _try(address(spcx), r, h, 0, s, dl, "", list, abi.encodePacked(StockSiftDrops.BadRulesSize.selector));
        _try(address(spcx), r, h, 0, s, dl, new bytes(32_769), list, abi.encodePacked(StockSiftDrops.BadRulesSize.selector));
        _try(address(spcx), r, bytes32(uint256(1)), 0, s, dl, RULES, list, abi.encodeWithSelector(StockSiftDrops.RulesHashMismatch.selector, h));
        _try(address(spcx), bytes32(uint256(1)), h, 0, s, dl, RULES, list, abi.encodeWithSelector(StockSiftDrops.RootMismatch.selector, r));
        _try(address(spcx), r, h, uint64(block.number + 1), s, dl, RULES, list, abi.encodePacked(StockSiftDrops.SnapshotInFuture.selector));
        _try(address(spcx), r, h, 0, s, dl, RULES, "", abi.encodePacked(StockSiftDrops.BadListSize.selector));
        _try(address(spcx), r, h, 0, s, dl, RULES, bytes.concat(list, hex"00"), abi.encodePacked(StockSiftDrops.BadListSize.selector));
        assertEq(drops.dropCount(), 0);
    }

    /// The published total can be neither smaller nor larger than the sum of the list.
    function test_TotalMustEqualTheSumOfTheList() public {
        Entry[] memory e = wallets(4, 1e18);
        uint128 s = sumOf(e);
        fund(spcx, creator, uint256(s) * 2);
        bytes32 r = rootOf(e);
        bytes memory err = abi.encodeWithSelector(StockSiftDrops.TotalMismatch.selector, uint256(s));
        _try(address(spcx), r, keccak256(RULES), 0, s - 1, soon(), RULES, pack(e), err);
        _try(address(spcx), r, keccak256(RULES), 0, s + 1, soon(), RULES, pack(e), err);
    }

    function test_ListRefusesZeroAmountZeroAddressUnknownKindRepeatAndDisorder() public {
        Entry[] memory e = wallets(3, 100);
        e[1].amount = 0;
        vm.expectRevert(abi.encodeWithSelector(StockSiftDrops.EntryInvalid.selector, 1));
        drops.readList(pack(e));
        e = wallets(3, 100);
        e[0].account = address(0);
        vm.expectRevert(abi.encodeWithSelector(StockSiftDrops.EntryInvalid.selector, 0));
        drops.readList(pack(e));
        e = wallets(3, 100);
        e[2].kind = 2;
        vm.expectRevert(abi.encodeWithSelector(StockSiftDrops.EntryInvalid.selector, 2));
        drops.readList(pack(e));
        e = wallets(3, 100);
        e[2].account = e[1].account;
        vm.expectRevert(abi.encodeWithSelector(StockSiftDrops.EntriesNotAscending.selector, 2));
        drops.readList(pack(e));
        e = wallets(3, 100);
        (e[0], e[1]) = (e[1], e[0]);
        vm.expectRevert(abi.encodeWithSelector(StockSiftDrops.EntriesNotAscending.selector, 1));
        drops.readList(pack(e));
    }

    function test_ListTakes500AndRefuses501() public {
        Entry[] memory e = new Entry[](500);
        for (uint256 i; i < 500; ++i) e[i] = Entry(0, address(uint160(i + 1)), uint128(i + 1));
        (bytes32 r, uint256 t, uint256 n) = drops.readList(pack(e));
        assertEq(r, rootOf(e));
        assertEq(t, 125_250);
        assertEq(n, 500);
        vm.expectRevert(StockSiftDrops.BadListSize.selector);
        drops.readList(new bytes(501 * 37));
    }

    function test_CreateNeedsTheFullAmountToArrive() public {
        Entry[] memory e = wallets(2, 1e18);
        spcx.setFee(100);
        uint128 s = sumOf(e);
        fund(spcx, creator, s);
        bytes32 r = rootOf(e);
        uint256 got = s - uint256(s) * 100 / 10_000;
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(StockSiftDrops.AmountReceivedDiffers.selector, got));
        drops.create(address(spcx), r, keccak256(RULES), 0, s, soon(), RULES, pack(e));
    }

    function test_CreateRefusesATokenThatReturnsFalse() public {
        Entry[] memory e = wallets(2, 1e18);
        uint128 s = sumOf(e);
        fund(spcx, creator, s);
        spcx.setReturnFalse(true);
        bytes32 r = rootOf(e);
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(TokenCall.TokenRefused.selector, address(spcx)));
        drops.create(address(spcx), r, keccak256(RULES), 0, s, soon(), RULES, pack(e));
    }

    function test_ChainBlockUsesTheArbSysPrecompileWhenThere() public {
        assertEq(drops.chainBlock(), block.number);
        vm.etch(address(0x64), address(new MockArbSys()).code);
        vm.store(address(0x64), 0, bytes32(uint256(144_000_000)));
        assertEq(drops.chainBlock(), 144_000_000);
        uint256 id = open(spcx, wallets(1, 5), soon());
        assertEq(drops.drops(id).createdBlock, 144_000_000);
    }

    // ---------------------------------------------------------------- claim

    function test_AnyoneCanSendAClaimButTokensOnlyReachTheAccount() public {
        Entry[] memory e = wallets(5, 1e15);
        uint256 id = open(spcx, e, soon());
        for (uint256 i; i < e.length; ++i) {
            vm.prank(stranger);
            drops.claim(id, i, e[i].account, e[i].amount, proofOf(e, i));
            assertEq(spcx.balanceOf(e[i].account), e[i].amount);
            assertTrue(drops.isClaimed(id, i));
        }
        assertEq(spcx.balanceOf(stranger), 0);
        StockSiftDrops.Drop memory d = drops.drops(id);
        assertEq(d.claimedCount, 5);
        assertEq(d.claimedAmount, d.total);
        assertEq(drops.claimedWord(id, 0), 31);
        assertEq(spcx.balanceOf(d.vault), 0);
    }

    function test_SecondClaimIsRefused() public {
        Entry[] memory e = wallets(3, 1e15);
        uint256 id = open(spcx, e, soon());
        drops.claim(id, 1, e[1].account, e[1].amount, proofOf(e, 1));
        vm.expectRevert(StockSiftDrops.AlreadyClaimed.selector);
        drops.claim(id, 1, e[1].account, e[1].amount, proofOf(e, 1));
    }

    function test_WrongProofAmountAccountIndexOrDropIsRefused() public {
        Entry[] memory e = wallets(4, 1e15);
        uint256 id = open(spcx, e, soon());
        bytes32[] memory p = proofOf(e, 2);
        vm.expectRevert(StockSiftDrops.BadProof.selector);
        drops.claim(id, 2, e[2].account, e[2].amount + 1, p);
        vm.expectRevert(StockSiftDrops.BadProof.selector);
        drops.claim(id, 2, stranger, e[2].amount, p);
        vm.expectRevert(StockSiftDrops.BadProof.selector);
        drops.claim(id, 3, e[2].account, e[2].amount, p);
        vm.expectRevert(StockSiftDrops.BadProof.selector);
        drops.claim(id, 2 + 512, e[2].account, e[2].amount, p);
        p[0] ^= bytes32(uint256(1));
        vm.expectRevert(StockSiftDrops.BadProof.selector);
        drops.claim(id, 2, e[2].account, e[2].amount, p);
        vm.expectRevert(StockSiftDrops.UnknownDrop.selector);
        drops.claim(99, 2, e[2].account, e[2].amount, p);
    }

    function test_ClaimWorksUntilTheDeadlineSecondAndNotAfter() public {
        Entry[] memory e = wallets(2, 1e15);
        uint40 dl = soon();
        uint256 id = open(spcx, e, dl);
        vm.warp(dl);
        drops.claim(id, 0, e[0].account, e[0].amount, proofOf(e, 0));
        vm.warp(uint256(dl) + 1);
        vm.expectRevert(StockSiftDrops.ClaimsClosed.selector);
        drops.claim(id, 1, e[1].account, e[1].amount, proofOf(e, 1));
    }

    // ---------------------------------------------------------------- claim codes

    function _keyed() private returns (uint256 id, Entry[] memory e, uint256 pk, uint256 at) {
        address k;
        (k, pk) = makeAddrAndKey("code");
        e = new Entry[](3);
        e[0] = Entry(0, makeAddr("a"), 10);
        e[1] = Entry(1, k, 77);
        e[2] = Entry(1, makeAddr("other-code"), 20);
        e = sortEntries(e);
        while (e[at].account != k) ++at;
        id = open(spcx, e, soon());
    }

    function _sign(uint256 pk, bytes32 digest) private pure returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, digest);
        return abi.encodePacked(r, s, v);
    }

    function test_CodeClaimPaysTheSignedRecipient() public {
        (uint256 id, Entry[] memory e, uint256 pk, uint256 i) = _keyed();
        bytes memory sig = _sign(pk, drops.claimDigest(id, i, stranger));
        drops.claimWithKey(id, i, e[i].account, 77, stranger, proofOf(e, i), sig);
        assertEq(spcx.balanceOf(stranger), 77);
        vm.expectRevert(StockSiftDrops.AlreadyClaimed.selector);
        drops.claimWithKey(id, i, e[i].account, 77, stranger, proofOf(e, i), sig);
    }

    function test_CopiedCodeClaimCannotBeRedirected() public {
        (uint256 id, Entry[] memory e, uint256 pk, uint256 i) = _keyed();
        bytes memory sig = _sign(pk, drops.claimDigest(id, i, stranger));
        vm.expectRevert(StockSiftDrops.BadSignature.selector);
        drops.claimWithKey(id, i, e[i].account, 77, creator, proofOf(e, i), sig);
    }

    function test_SignatureDoesNotCarryToAnotherDropContractOrChain() public {
        (uint256 id, Entry[] memory e, uint256 pk, uint256 i) = _keyed();
        bytes memory sig = _sign(pk, drops.claimDigest(id, i, stranger));
        uint256 id2 = open(spcx, e, soon());
        vm.expectRevert(StockSiftDrops.BadSignature.selector);
        drops.claimWithKey(id2, i, e[i].account, 77, stranger, proofOf(e, i), sig);

        address[] memory t = new address[](1);
        t[0] = address(spcx);
        StockSiftDrops first = drops;
        drops = new StockSiftDrops(t);
        assertEq(open(spcx, e, soon()), id);
        vm.expectRevert(StockSiftDrops.BadSignature.selector);
        drops.claimWithKey(id, i, e[i].account, 77, stranger, proofOf(e, i), sig);
        drops = first;

        vm.chainId(1);
        vm.expectRevert(StockSiftDrops.BadSignature.selector);
        drops.claimWithKey(id, i, e[i].account, 77, stranger, proofOf(e, i), sig);
    }

    function test_MalformedSignaturesAreRefused() public {
        (uint256 id, Entry[] memory e, uint256 pk, uint256 i) = _keyed();
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, drops.claimDigest(id, i, stranger));
        bytes32[] memory p = proofOf(e, i);
        bytes[4] memory bad;
        bad[0] = abi.encodePacked(r, bytes32(N - uint256(s)), v == 27 ? uint8(28) : uint8(27));
        bad[1] = abi.encodePacked(r, s);
        bad[2] = abi.encodePacked(r, s, uint8(0));
        bad[3] = abi.encodePacked(bytes32(0), s, v);
        for (uint256 k; k < 4; ++k) {
            vm.expectRevert(StockSiftDrops.BadSignature.selector);
            drops.claimWithKey(id, i, e[i].account, 77, stranger, p, bad[k]);
        }
        // A zero key can not be combined with a failed recovery.
        vm.expectRevert(StockSiftDrops.BadSignature.selector);
        drops.claimWithKey(id, i, address(0), 77, stranger, p, bad[3]);
    }

    function test_CodeEntryCannotBePushedToTheKeyAddressAndWalletEntryNeedsNoKey() public {
        (uint256 id, Entry[] memory e, uint256 pk, uint256 i) = _keyed();
        vm.expectRevert(StockSiftDrops.BadProof.selector);
        drops.claim(id, i, e[i].account, 77, proofOf(e, i));
        // and a wallet entry can not be claimed through the key path, even by that wallet's key
        (address w, uint256 wpk) = makeAddrAndKey("wallet-owner");
        Entry[] memory f = new Entry[](1);
        f[0] = Entry(0, w, 5);
        uint256 id2 = open(spcx, f, soon());
        bytes memory sig = _sign(wpk, drops.claimDigest(id2, 0, stranger));
        vm.expectRevert(StockSiftDrops.BadProof.selector);
        drops.claimWithKey(id2, 0, w, 5, stranger, proofOf(f, 0), sig);
        pk;
    }

    function test_CodeClaimRefusesUselessRecipients() public {
        (uint256 id, Entry[] memory e, uint256 pk, uint256 i) = _keyed();
        address[3] memory bad = [address(0), address(drops), drops.drops(id).vault];
        for (uint256 k; k < 3; ++k) {
            bytes memory sig = _sign(pk, drops.claimDigest(id, i, bad[k]));
            vm.expectRevert(StockSiftDrops.BadRecipient.selector);
            drops.claimWithKey(id, i, e[i].account, 77, bad[k], proofOf(e, i), sig);
        }
    }

    // ---------------------------------------------------------------- reclaim

    function test_ReclaimOnlyAfterTheDeadlineAndOnlyToTheCreator() public {
        Entry[] memory e = wallets(3, 1e15);
        uint40 dl = soon();
        uint256 id = open(spcx, e, dl);
        drops.claim(id, 0, e[0].account, e[0].amount, proofOf(e, 0));
        vm.warp(dl);
        vm.expectRevert(StockSiftDrops.ClaimsStillOpen.selector);
        drops.reclaim(id);
        vm.warp(uint256(dl) + 1);
        vm.prank(stranger);
        uint256 got = drops.reclaim(id);
        assertEq(got, uint256(e[1].amount) + e[2].amount);
        assertEq(spcx.balanceOf(creator), got);
        assertEq(spcx.balanceOf(stranger), 0);
        vm.expectRevert(StockSiftDrops.NothingLeft.selector);
        drops.reclaim(id);
        vm.expectRevert(StockSiftDrops.UnknownDrop.selector);
        drops.reclaim(99);
    }

    function test_TokensSentToAVaultLaterAreReturnedToo() public {
        uint40 dl = soon();
        uint256 id = open(spcx, wallets(1, 5), dl);
        vm.warp(uint256(dl) + 1);
        drops.reclaim(id);
        spcx.mint(drops.drops(id).vault, 9);
        assertEq(drops.reclaim(id), 9);
    }

    // ---------------------------------------------------------------- the issuer's powers

    function test_BlockedRecipientCanClaimOnceUnblockedAndHoldsNobodyElseUp() public {
        Entry[] memory e = wallets(2, 1e15);
        uint256 id = open(spcx, e, soon());
        spcx.setBlocked(e[0].account, true);
        vm.expectRevert(abi.encodeWithSelector(MockStock.Blocked.selector, e[0].account));
        drops.claim(id, 0, e[0].account, e[0].amount, proofOf(e, 0));
        assertFalse(drops.isClaimed(id, 0));
        drops.claim(id, 1, e[1].account, e[1].amount, proofOf(e, 1));
        spcx.setBlocked(e[0].account, false);
        drops.claim(id, 0, e[0].account, e[0].amount, proofOf(e, 0));
    }

    function test_PauseStopsClaimsAndReclaimUntilLifted() public {
        Entry[] memory e = wallets(2, 1e15);
        uint40 dl = soon();
        uint256 id = open(spcx, e, dl);
        spcx.setPaused(true);
        vm.expectRevert(MockStock.Paused.selector);
        drops.claim(id, 0, e[0].account, e[0].amount, proofOf(e, 0));
        vm.warp(uint256(dl) + 1);
        vm.expectRevert(MockStock.Paused.selector);
        drops.reclaim(id);
        spcx.setPaused(false);
        drops.reclaim(id);
    }

    function test_BlockOrBurnAtOneVaultLeavesOtherDistributionsAlone() public {
        Entry[] memory e = wallets(2, 1e15);
        uint256 a = open(spcx, e, soon());
        uint256 b = open(spcx, e, soon());
        address va = drops.drops(a).vault;
        spcx.setBlocked(va, true);
        drops.claim(b, 0, e[0].account, e[0].amount, proofOf(e, 0));
        spcx.setBlocked(va, false);
        spcx.adminBurn(va, e[0].amount);
        (uint256 owed, uint256 held) = drops.funding(a);
        assertEq(owed - held, e[0].amount);
        drops.claim(b, 1, e[1].account, e[1].amount, proofOf(e, 1));
        // the burned distribution pays while it can, then refuses without marking the entry as claimed
        drops.claim(a, 1, e[1].account, e[1].amount, proofOf(e, 1));
        vm.expectRevert();
        drops.claim(a, 0, e[0].account, e[0].amount, proofOf(e, 0));
        assertFalse(drops.isClaimed(a, 0));
    }

    function test_MultiplierChangeDoesNotTouchRawAmounts() public {
        Entry[] memory e = wallets(1, 1e15);
        uint256 id = open(spcx, e, soon());
        spcx.setMultiplier(2e18);
        drops.claim(id, 0, e[0].account, e[0].amount, proofOf(e, 0));
        assertEq(spcx.balanceOf(e[0].account), e[0].amount);
    }

    // ---------------------------------------------------------------- hostile calls

    function test_VaultOnlyObeysTheDropsContract() public {
        uint256 id = open(spcx, wallets(1, 5), soon());
        SiftVault v = SiftVault(drops.drops(id).vault);
        vm.prank(creator);
        vm.expectRevert(SiftVault.OnlyDrops.selector);
        v.send(creator, 5);
    }

    function test_ReentryFromATokenIsRefused() public {
        Entry[] memory e = wallets(2, 1e15);
        uint256 id = open(spcx, e, soon());
        spcx.setCallback(address(drops), abi.encodeCall(drops.claim, (id, 1, e[1].account, e[1].amount, proofOf(e, 1))));
        vm.expectRevert(StockSiftDrops.Reentered.selector);
        drops.claim(id, 0, e[0].account, e[0].amount, proofOf(e, 0));
        assertFalse(drops.isClaimed(id, 0));
    }

    // ---------------------------------------------------------------- fuzz

    function testFuzz_EveryEntryOfAnyListCanClaimExactlyOnce(uint256 seed, uint8 size) public {
        uint256 n = bound(size, 1, 40);
        Entry[] memory e = new Entry[](n);
        for (uint256 i; i < n; ++i) {
            e[i] = Entry(0, address(uint160(uint256(keccak256(abi.encode(seed, i))))), uint128(bound(uint256(keccak256(abi.encode(i, seed))), 1, 1e24)));
        }
        e = sortEntries(e);
        uint256 id = open(spcx, e, soon());
        (bytes32 r, uint256 t,) = drops.readList(pack(e));
        assertEq(r, rootOf(e));
        assertEq(t, sumOf(e));
        for (uint256 i; i < n; ++i) drops.claim(id, i, e[i].account, e[i].amount, proofOf(e, i));
        assertEq(spcx.balanceOf(drops.drops(id).vault), 0);
        uint256 k = seed % n;
        bytes32[] memory p = proofOf(e, k);
        vm.expectRevert(StockSiftDrops.AlreadyClaimed.selector);
        drops.claim(id, k, e[k].account, e[k].amount, p);
    }

    function testFuzz_NoInventedClaimPasses(address who, uint256 index, uint128 amount, bytes32[] calldata proof) public {
        Entry[] memory e = wallets(7, 1e15);
        uint256 id = open(spcx, e, soon());
        for (uint256 i; i < 7; ++i) vm.assume(who != e[i].account);
        vm.expectRevert(StockSiftDrops.BadProof.selector);
        drops.claim(id, index, who, amount, proof);
    }

    function testFuzz_AnyChangedByteOfTheListChangesTheRoot(uint256 at, uint8 flip) public {
        Entry[] memory e = wallets(6, 1e15);
        bytes memory list = pack(e);
        bytes32 r = rootOf(e);
        at = bound(at, 0, list.length - 1);
        vm.assume(flip != 0);
        list[at] ^= bytes1(flip);
        try drops.readList(list) returns (bytes32 q, uint256, uint256) {
            assertTrue(q != r);
        } catch {}
    }
}
