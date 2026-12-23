// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {SiftVault} from "./SiftVault.sol";
import {TokenCall, IERC20Min} from "./TokenCall.sol";

interface IArbSys {
    function arbBlockNumber() external view returns (uint256);
}

/// @title StockSiftDrops
/// @notice Distributions of listed stock tokens (and USDG) to a published list of recipients.
///
///         A creator publishes the rules, the block they were applied at and the complete list in one transaction. The contract
///         reads that list itself: it adds up the amounts, builds the Merkle root, and refuses the distribution unless both match
///         and the full total arrives. Recipients claim until the deadline; afterwards the rest can only go back to the creator.
///
///         No owner, no admin, no fee, no pause, no upgrade, no early cancel.
///
/// @dev    What the contract cannot check: that the list really follows from the rules. Anyone can redo that from Transfer events
///         with the published rules, and compare the root.
contract StockSiftDrops {
    // ------------------------------------------------------------------ types

    struct Drop {
        address creator;
        uint40 deadline;
        uint40 createdAt;
        uint16 recipients;
        address token;
        uint64 snapshotBlock;
        address vault;
        uint16 claimedCount;
        uint64 createdBlock;
        uint128 total;
        uint128 claimedAmount;
        bytes32 root;
        bytes32 rulesHash;
    }

    /// @dev Entry kinds in a list: a wallet address, or the address of a one-time claim key.
    uint8 public constant KIND_WALLET = 0;
    uint8 public constant KIND_KEY = 1;

    /// @dev One list entry: kind (1 byte), account or key address (20), amount (16).
    uint256 public constant ENTRY_SIZE = 37;
    uint256 public constant MAX_RECIPIENTS = 500;
    uint256 public constant MAX_RULES_SIZE = 32_768;
    uint256 public constant MIN_DURATION = 1 hours;
    uint256 public constant MAX_DURATION = 365 days;

    bytes32 public constant CLAIM_TYPEHASH = keccak256("ClaimWithKey(uint256 id,uint256 index,address recipient)");
    bytes32 private constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    uint256 private constant HALF_N = 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0;

    // ------------------------------------------------------------------ storage

    /// @notice Tokens this contract accepts. Written once in the constructor.
    mapping(address token => bool) public listed;
    /// @notice keccak256(abi.encode(tokens)) of the constructor list, in its original order.
    bytes32 public immutable tokenListHash;
    uint256 public immutable tokenCount;

    /// @notice Number of distributions; ids run from 1 to this number.
    uint256 public dropCount;

    mapping(uint256 id => Drop) private _drops;
    mapping(uint256 id => mapping(uint256 word => uint256)) private _claimed;

    bool private transient _entered;

    // ------------------------------------------------------------------ events

    event TokenListed(address indexed token);
    event Created(
        uint256 indexed id,
        address indexed creator,
        address indexed token,
        address vault,
        bytes32 root,
        bytes32 rulesHash,
        uint64 snapshotBlock,
        uint256 total,
        uint256 recipients,
        uint256 deadline
    );
    /// @notice The complete rules and list, so claims and re-checks need nothing but the chain.
    event Published(uint256 indexed id, bytes rules, bytes list);
    event Claimed(uint256 indexed id, uint256 indexed index, address indexed recipient, address account, uint256 amount);
    event Reclaimed(uint256 indexed id, address indexed creator, uint256 amount);

    // ------------------------------------------------------------------ errors

    error BadTokenList();
    error TokenNotListed(address token);
    error BadDeadline();
    error SnapshotInFuture();
    error BadListSize();
    error BadRulesSize();
    error EntryInvalid(uint256 index);
    error EntriesNotAscending(uint256 index);
    error RootMismatch(bytes32 computed);
    error RulesHashMismatch(bytes32 computed);
    error TotalMismatch(uint256 computed);
    error AmountReceivedDiffers(uint256 received);
    error UnknownDrop();
    error ClaimsClosed();
    error ClaimsStillOpen();
    error AlreadyClaimed();
    error BadProof();
    error BadRecipient();
    error BadSignature();
    error NothingLeft();
    error Reentered();

    modifier nonReentrant() {
        if (_entered) revert Reentered();
        _entered = true;
        _;
        _entered = false;
    }

    // ------------------------------------------------------------------ setup

    constructor(address[] memory tokens) {
        if (tokens.length == 0) revert BadTokenList();
        for (uint256 i; i < tokens.length; ++i) {
            address t = tokens[i];
            if (t.code.length == 0 || listed[t]) revert BadTokenList();
            listed[t] = true;
            emit TokenListed(t);
        }
        tokenCount = tokens.length;
        tokenListHash = keccak256(abi.encode(tokens));
    }

    // ------------------------------------------------------------------ create

    /// @notice Publishes a list and funds it in full. The caller must have approved at least `total` of `token`;
    ///         exactly `total` is taken.
    /// @param root Merkle root of `list`; recomputed here and refused when different.
    /// @param rulesHash keccak256 of `rules`; recomputed here.
    /// @param snapshotBlock Chain block the rules were applied at, 0 for a hand-written list.
    /// @param total Sum of every amount in `list`; recomputed here.
    /// @param rules The rules document (canonical JSON, see the site's /rules page). Not interpreted by the contract.
    /// @param list Packed entries of 37 bytes, strictly ascending by (kind, address), so no address can be listed twice.
    function create(
        address token,
        bytes32 root,
        bytes32 rulesHash,
        uint64 snapshotBlock,
        uint128 total,
        uint40 deadline,
        bytes calldata rules,
        bytes calldata list
    ) external nonReentrant returns (uint256 id) {
        if (!listed[token]) revert TokenNotListed(token);
        if (deadline < block.timestamp + MIN_DURATION || deadline > block.timestamp + MAX_DURATION) revert BadDeadline();
        if (rules.length == 0 || rules.length > MAX_RULES_SIZE) revert BadRulesSize();
        bytes32 h = keccak256(rules);
        if (h != rulesHash) revert RulesHashMismatch(h);

        (bytes32 r, uint256 sum, uint256 n) = readList(list);
        if (r != root) revert RootMismatch(r);
        if (sum != total) revert TotalMismatch(sum);

        uint64 here = chainBlock();
        if (snapshotBlock > here) revert SnapshotInFuture();

        id = ++dropCount;
        address vault = address(new SiftVault{salt: bytes32(id)}(token));
        _drops[id] = Drop({
            creator: msg.sender,
            deadline: deadline,
            createdAt: uint40(block.timestamp),
            recipients: uint16(n),
            token: token,
            snapshotBlock: snapshotBlock,
            vault: vault,
            claimedCount: 0,
            createdBlock: here,
            total: total,
            claimedAmount: 0,
            root: root,
            rulesHash: rulesHash
        });

        uint256 before = IERC20Min(token).balanceOf(vault);
        TokenCall.transferFrom(token, msg.sender, vault, total);
        uint256 received = IERC20Min(token).balanceOf(vault) - before;
        if (received != total) revert AmountReceivedDiffers(received);

        emit Created(id, msg.sender, token, vault, root, rulesHash, snapshotBlock, total, n, deadline);
        emit Published(id, rules, list);
    }

    // ------------------------------------------------------------------ claim

    /// @notice Sends a wallet entry its tokens. Anyone may pay the gas; the tokens only ever go to `account`.
    function claim(uint256 id, uint256 index, address account, uint256 amount, bytes32[] calldata proof) external nonReentrant {
        _settle(id, index, KIND_WALLET, account, amount, account, proof);
    }

    /// @notice Sends a claim-code entry to `recipient`. The one-time key signs the recipient, the distribution, the entry, this
    ///         contract and this chain, so a copied transaction cannot redirect the tokens.
    function claimWithKey(
        uint256 id,
        uint256 index,
        address key,
        uint256 amount,
        address recipient,
        bytes32[] calldata proof,
        bytes calldata sig
    ) external nonReentrant {
        if (recipient == address(0) || recipient == address(this) || recipient == _drops[id].vault) revert BadRecipient();
        if (_recover(claimDigest(id, index, recipient), sig) != key) revert BadSignature();
        _settle(id, index, KIND_KEY, key, amount, recipient, proof);
    }

    function _settle(
        uint256 id,
        uint256 index,
        uint8 kind,
        address account,
        uint256 amount,
        address to,
        bytes32[] calldata proof
    ) private {
        Drop storage d = _drops[id];
        if (d.creator == address(0)) revert UnknownDrop();
        if (block.timestamp > d.deadline) revert ClaimsClosed();
        uint256 word = index >> 8;
        uint256 bit = 1 << (index & 255);
        if (_claimed[id][word] & bit != 0) revert AlreadyClaimed();
        if (_climb(leafOf(index, kind, account, amount), proof) != d.root) revert BadProof();

        _claimed[id][word] |= bit;
        d.claimedCount += 1;
        d.claimedAmount += uint128(amount);
        SiftVault(d.vault).send(to, amount);
        emit Claimed(id, index, to, account, amount);
    }

    // ------------------------------------------------------------------ after the deadline

    /// @notice Returns whatever the distribution still holds to its creator. Anyone may call it, only after the deadline, and
    ///         again if tokens arrive at the vault later.
    function reclaim(uint256 id) external nonReentrant returns (uint256 amount) {
        Drop storage d = _drops[id];
        if (d.creator == address(0)) revert UnknownDrop();
        if (block.timestamp <= d.deadline) revert ClaimsStillOpen();
        amount = IERC20Min(d.token).balanceOf(d.vault);
        if (amount == 0) revert NothingLeft();
        SiftVault(d.vault).send(d.creator, amount);
        emit Reclaimed(id, d.creator, amount);
    }

    // ------------------------------------------------------------------ views

    function drops(uint256 id) external view returns (Drop memory d) {
        d = _drops[id];
        if (d.creator == address(0)) revert UnknownDrop();
    }

    function isClaimed(uint256 id, uint256 index) external view returns (bool) {
        return _claimed[id][index >> 8] & (1 << (index & 255)) != 0;
    }

    /// @notice 256 claim flags at once: bit i of word w is entry w * 256 + i.
    function claimedWord(uint256 id, uint256 word) external view returns (uint256) {
        return _claimed[id][word];
    }

    /// @notice Tokens the distribution should still hold, and tokens it does hold. They differ only when the issuer burned some
    ///         at the vault or somebody sent extra.
    function funding(uint256 id) external view returns (uint256 owed, uint256 held) {
        Drop storage d = _drops[id];
        if (d.creator == address(0)) revert UnknownDrop();
        owed = d.total - d.claimedAmount;
        held = IERC20Min(d.token).balanceOf(d.vault);
    }

    /// @notice Root, sum and number of entries of a packed list, exactly as `create` computes them.
    function readList(bytes calldata list) public pure returns (bytes32 root, uint256 total, uint256 count) {
        count = list.length / ENTRY_SIZE;
        if (count == 0 || count > MAX_RECIPIENTS || list.length != count * ENTRY_SIZE) revert BadListSize();
        bytes32[] memory nodes = new bytes32[](count);
        uint256 last;
        for (uint256 i; i < count; ++i) {
            uint256 word;
            uint256 amount;
            assembly ("memory-safe") {
                let at := add(list.offset, mul(i, 37))
                word := shr(88, calldataload(at)) // kind and address, 21 bytes
                amount := shr(128, calldataload(add(at, 21)))
            }
            uint8 kind = uint8(word >> 160);
            address account = address(uint160(word));
            if (kind > KIND_KEY || account == address(0) || amount == 0) revert EntryInvalid(i);
            if (i != 0 && word <= last) revert EntriesNotAscending(i);
            last = word;
            total += amount;
            nodes[i] = leafOf(i, kind, account, amount);
        }
        if (total > type(uint128).max) revert TotalMismatch(total);
        uint256 n = count;
        while (n > 1) {
            uint256 half = n >> 1;
            for (uint256 i; i < half; ++i) nodes[i] = _pair(nodes[2 * i], nodes[2 * i + 1]);
            if (n & 1 == 1) {
                nodes[half] = nodes[n - 1];
                ++half;
            }
            n = half;
        }
        root = nodes[0];
    }

    /// @dev Hashed twice, so a leaf can never be read as an inner node.
    function leafOf(uint256 index, uint8 kind, address account, uint256 amount) public pure returns (bytes32) {
        return keccak256(bytes.concat(keccak256(abi.encode(index, kind, account, amount))));
    }

    function claimDigest(uint256 id, uint256 index, address recipient) public view returns (bytes32) {
        return keccak256(abi.encodePacked("\x19\x01", domainSeparator(), keccak256(abi.encode(CLAIM_TYPEHASH, id, index, recipient))));
    }

    function domainSeparator() public view returns (bytes32) {
        return keccak256(abi.encode(DOMAIN_TYPEHASH, keccak256("StockSiftDrops"), keccak256("1"), block.chainid, address(this)));
    }

    /// @notice The chain's own block number. On Robinhood Chain `block.number` is an Ethereum block, so the ArbSys precompile is
    ///         asked; other networks have no such precompile and use `block.number`. The gas is bounded because a node without the
    ///         precompile (some wallets dry-run on one) finds an invalid opcode there, which would burn everything it is given.
    function chainBlock() public view returns (uint64) {
        (bool ok, bytes memory out) = address(0x64).staticcall{gas: 50_000}(abi.encodeCall(IArbSys.arbBlockNumber, ()));
        return uint64(ok && out.length == 32 ? abi.decode(out, (uint256)) : block.number);
    }

    // ------------------------------------------------------------------ hashing

    function _climb(bytes32 node, bytes32[] calldata proof) private pure returns (bytes32) {
        for (uint256 i; i < proof.length; ++i) node = _pair(node, proof[i]);
        return node;
    }

    function _pair(bytes32 a, bytes32 b) private pure returns (bytes32 h) {
        if (a > b) (a, b) = (b, a);
        assembly ("memory-safe") {
            mstore(0, a)
            mstore(32, b)
            h := keccak256(0, 64)
        }
    }

    function _recover(bytes32 digest, bytes calldata sig) private pure returns (address signer) {
        if (sig.length != 65) revert BadSignature();
        bytes32 r = bytes32(sig[0:32]);
        bytes32 s = bytes32(sig[32:64]);
        uint8 v = uint8(sig[64]);
        if (uint256(s) > HALF_N || (v != 27 && v != 28)) revert BadSignature();
        signer = ecrecover(digest, v, r, s);
        if (signer == address(0)) revert BadSignature();
    }
}
