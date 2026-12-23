# STOCKSIFT

STOCKSIFT is for people who want to hand out stock tokens to a community on Robinhood Chain and have to answer one question afterwards: why is this address in, and that one out? It reads a token's whole transfer history, applies rules that anyone can see, and gives a list with a Merkle root. On such a list every address can look up its answer. A contract takes the rules, the list and the full amount in one transaction. Recipients claim until a deadline, and the rest goes back to the creator.

## Read this before anything else

This repository is the working code behind https://stocksift.xyz.

- **Sifting works today, without a wallet.** The page reads Transfer events and applies the rules in your browser. "Try it with KEYSIGHT" on `/sift` does it in one click with a real token by the same team. The browser asks the public RPC directly and falls back to this site's relay when it can not use the answers; each result says which way it came. The command-line tool in `scripts/` runs the same code.
- **The contract is deployed on Robinhood Chain**, and its source is verified on the explorer. `npm run verify-deployment` compares it with this repository, byte by byte. Publishing, claiming and returning were run on a local fork; no distribution exists on the real chain for this snapshot.
- **A read that fails or does not add up is an error.** There is no partial list. One gap is known: a transfer out and the same amount back that the RPC leaves out in two separate reads is not noticed.
- **Busy tokens are refused.** More than 100,000 transfers can not be sifted in a browser, and that includes the busiest stock tokens (`src/config/busy.generated.ts`).
- **Reasons and rebuilding are for sifted lists.** A list written by hand, or claim codes, have no rules to check. Which addresses are contracts is the creator's word; the site reads the code there again and says so when there is none.
- **Stock tokens are debt notes.** They are tokenised notes of Robinhood Assets (Jersey) Limited without shareholder rights, not offered to US persons. Their issuer can pause them, block an address and burn tokens, also inside this contract. This project has no agreement with the issuer or with any company named on a token, and it is not a government program.
- **Planned, not built:** one list from several tokens, and repeating distributions.
- **Nothing here claims** that the contract is free of faults, that a list is fair, or that $STOCKSIFT has a value.

## Layout

| Path | What it is |
|---|---|
| `src/app/` | Pages and API routes (Next.js App Router). |
| `src/components/` | Interface components. |
| `src/config/` | `brand.ts` (name, ticker, token address, links), `contracts.ts` (deployed address, limits), `tokens.generated.ts` (the 214 accepted tokens), `busy.generated.ts` (those too busy to sift), `assets.ts` (picture slots). |
| `src/lib/sift/` | The sift: reading, balances, rules, Merkle list. Pure code, shared by the site, the API and the command line. |
| `src/lib/` | Chain access, the RPC relay rules, claim codes, amounts. |
| `contracts/` | `StockSiftDrops` and `SiftVault` (`src/`) and Foundry tests (`test/`). |
| `scripts/` | The command-line sift, `verify-deployment`, explorer kit, browser run, artifact builder. |
| `public/` | Static images. |

## Run the tests

Node.js 22 or newer.

```
npm install
npm run typecheck
npm test
```

Contracts use [Foundry](https://book.getfoundry.sh/):

```
cd contracts
bash setup.sh
forge test
```

The fork tests use the real tokens and are skipped without an RPC. Start `node scripts/rpc-relay.mjs 7469`, then run `npm run test:fork`.

### What was checked for this snapshot

23 December 2026 (UTC), Node.js 25.8.2:

- `npm run typecheck` exit code 0, `npm test` 73 pass / 0 fail, `npm run build` 22 routes.
- `forge test`: 38 passed (32 unit and fuzz, 3 invariants, 3 gas). `npm run test:fork`: 7 passed against real SPCX and USDG, including the issuer's pause, block, burn and multiplier.
- `scripts/e2e-browser.mjs` on a local fork: 61 of 61 checks, from sifting a real token to the return after the deadline, at six widths.
- Not run: publishing, claiming and returning on mainnet (the deployment itself was checked with `verify-deployment`), and WalletConnect with a real project id.

## Look at the site

```
npm install
npm run build
npm start
```

Open http://localhost:7460. Sifting works with no configuration. WalletConnect shows "Not configured on this site yet" until `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` is set (32 hexadecimal characters).

To sift on the command line:

```
npm run sift -- --token 0x… --min 1000 --each 0.002 --give-decimals 18
npm run sift -- --rules rules.json
```

## Contracts

| Contract | Address | Explorer |
|---|---|---|
| StockSiftDrops | `0x8415160c43457fb287451adf920be6a192140a74` | [Verified source](https://robinhoodchain.blockscout.com/address/0x8415160c43457fb287451adf920be6a192140a74?tab=contract) |

`StockSiftDrops` has no owner, no admin, no fee, no pause and no upgrade. It holds funds: every distribution has its own `SiftVault`, which can only pay a listed recipient or, after the deadline, the creator. The contract computes the root and the sum from the list itself and refuses the distribution if either differs or if less than the full amount arrives. It accepts 213 stock tokens and USDG, fixed at deployment. A vault can only send the token of its own distribution, so any other token sent to it by mistake stays there for good.

It can not check that a list follows from its rules. For that, "Rebuild this list" repeats a sift and compares the root. The page also warns when the snapshot block in the contract differs from the one in the rules, and when the rules can not be read.

## Verify a deployment

```
npm run verify-deployment -- --address 0x…
```

The script runs the creation code of this repository as a read-only call and compares the result with the code on Robinhood Chain, byte for byte. Without `--address` it uses `src/config/contracts.ts`.

## Add the network to your wallet

| Field | Value |
|---|---|
| Network | Robinhood Chain |
| Chain ID | 4663 |
| Currency | ETH |
| RPC | https://rpc.mainnet.chain.robinhood.com |
| Explorer | https://robinhoodchain.blockscout.com |

The site offers to add it when you connect.

## Data sources and limits

- Robinhood Chain RPC: events, balances, code, supply. One answer holds at most 10,000 events and 10,000,000 blocks. The site's own relay (`/api/rpc`) accepts a short list of reads and counts them per network.
- Chainlink feeds on Robinhood Chain: prices on the home page. When a feed does not answer, the page says so instead of showing a number.
- The public RPC forgets old state after about ten minutes. Whether an address was a contract can not be read back later, so the contracts found are published with the rules, and a rebuild compares them with today.
- History limits: 100,000 transfers in a browser, 20,000 through `/api/sift`, 2,000,000 on the command line (`--max`). A read stops as soon as the refusals of the RPC prove that the limit is passed.
- The blocks of a holding period, and those after an older snapshot, are read twice in different pieces, and both reads must agree event by event.
- At most 500 recipients, and a claim period from one hour to 365 days.

## Token

$STOCKSIFT is the STOCKSIFT token on Robinhood Chain. Contract address: `0x131e8333318fe043285014fbdaa46379f172f0e5`, the only one, also shown on https://stocksift.xyz/token. It has no promised value, and nothing on the site needs it. Token features (Concept, not built): distributions with more than 500 recipients, and claim pages with the giver's own look.

## Deploy your own

1. Token list: run `node scripts/stocks.mjs` right before the deployment, because the list can not change afterwards, then `npx tsx scripts/busy.mts --new`. Tokens left out by choice are named in `EXCLUDED` at the top of the first script.
2. Contract: `cd contracts && forge build`, then deploy `StockSiftDrops` with one argument, the token list of `src/config/tokens.generated.ts` in its order (about 7.8 million gas).
3. Put the address and the block into `src/config/contracts.ts` and run `npm run verify-deployment`.
4. Site: import the repository into a Next.js host (root `./`), or build the `Dockerfile` (port 7460).
5. Check that `/` answers 200 and `/api/health` says `"ok":true`.

All variables are optional:

| Variable | What it is for | Format |
|---|---|---|
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | WalletConnect in the wallet dialog | 32 hexadecimal characters |
| `ROBINHOOD_RPC_URL` | RPC the server uses | https URL that answers `eth_getLogs` |
| `NEXT_PUBLIC_ROBINHOOD_RPC_URL` | RPC the browser uses; visible to everyone, so never with a key | https URL |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Shared request counters when there is more than one instance | https URL and token |
| `REDIS_URL` | The same over TCP | `redis://` or `rediss://` URL |
| `TRUST_PROXY_HEADERS` | Read the visitor's address from the proxy, for example behind Traefik | `1` |
| `TRUSTED_PROXY_HOPS` | Number of own proxies in front | whole number |

## Contributing

Fork the repository, branch from `main`, and run `npm run typecheck`, `npm test` and `npm run build`, and `bash setup.sh && forge test` in `contracts/` before opening a pull request. For a bug, open an issue with the expected and actual behavior and minimal steps. Keep private keys, seed phrases, claim links and environment values out of issues.

## Security

Please do not open a public issue for a suspected vulnerability. Use GitHub private vulnerability reporting: open the **Security** tab of this repository and choose **Report a vulnerability**. The contracts, the sift, the API routes and transaction building are in scope; wallets, RPC providers, explorers and the tokens themselves are not. There is no bug bounty.

## Notices and license

This project's original code is released under the [MIT License](LICENSE). The fonts Gabarito and Figtree are self-hosted under the SIL Open Font License (`src/fonts/OFL-*.txt`). Wallet logos and company marks in `public/` belong to their owners and are used only to identify a wallet or the token that tracks a company. The STOCKSIFT name, logo and artwork belong to the project and are not licensed for reuse as a brand.
