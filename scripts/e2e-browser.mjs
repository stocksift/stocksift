/*
 * Browser end-to-end run against a local fork (needs playwright and a local Chrome; copy it to a folder that has playwright).
 *   1. node scripts/rpc-relay.mjs 7469
 *   2. anvil --port 7461 --chain-id 4663 --fork-url http://127.0.0.1:7469 --prune-history 200
 *   3. build and start the site with these in the process environment (not in a file):
 *        NEXT_PUBLIC_ROBINHOOD_RPC_URL=http://127.0.0.1:7461 ROBINHOOD_RPC_URL=http://127.0.0.1:7461
 *        NEXT_PUBLIC_STOCKSIFT_LOCAL=0x0aF8248B176DC9762a338bE230592c23e1eA55C4   (first contract of CREATOR below)
 *   4. STOCKSIFT_ROOT=<this repository> node e2e-browser.mjs
 * Run it within ten minutes of step 2: the public RPC forgets the forked state after that.
 * An injected EIP-6963 MetaMask forwards to anvil, which signs for an impersonated account; a Phantom is injected beside it.
 */
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import http from "node:http";

const BASE = "http://localhost:7460", ANVIL = "http://127.0.0.1:7461";
const CREATOR = "0x5757575757575757575757575757575757575757", OTHER = "0x5858585858585858585858585858585858585858", FRESH = "0x5959595959595959595959595959595959595959";
const DROPS = "0x0aF8248B176DC9762a338bE230592c23e1eA55C4";
const SPCX = "0x4a0e65a3eccec6dbe60ae065f2e7bb85fae35eea", SOURCE = "0x679d61557181d93e7f79681644f03d4f8c9044e3";
const results = [];
const ok = (name, cond, detail = "") => { results.push(cond); console.log(cond ? "PASS" : "FAIL", name, detail); };
const rpc = async (method, params = []) => {
  const j = await fetch(ANVIL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((r) => r.json());
  if (j.error) throw new Error(`${method}: ${j.error.message}`);
  return j.result;
};
const pad = (a) => a.slice(2).toLowerCase().padStart(64, "0");
const balance = async (who) => BigInt(await rpc("eth_call", [{ to: SPCX, data: `0x70a08231${pad(who)}` }, "latest"]));
const wallet = (acct) => `(() => {
  const acct = ${JSON.stringify(acct)}; const listeners = {};
  let chain = sessionStorage.getItem("chain") || "0x1";
  const setChain = (c) => { chain = c; sessionStorage.setItem("chain", c); (listeners.chainChanged || []).forEach((f) => f(c)); };
  const fwd = async (method, params) => { const r = await fetch(${JSON.stringify(ANVIL)}, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((x) => x.json()); if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code, data: r.error.data }); return r.result; };
  window.__asked = [];
  const mm = { isMetaMask: true, on(e, f) { (listeners[e] = listeners[e] || []).push(f); }, removeListener() {}, async request({ method, params }) {
    window.__asked.push(method);
    if (method === "eth_requestAccounts" || method === "eth_accounts") return [acct];
    if (method === "eth_chainId") return chain;
    if (method === "wallet_switchEthereumChain") { if (!sessionStorage.getItem("added")) throw Object.assign(new Error("Unrecognized chain"), { code: 4902 }); setChain(params[0].chainId); return null; }
    if (method === "wallet_addEthereumChain") { sessionStorage.setItem("added", params[0].chainId); setChain(params[0].chainId); return null; }
    if (method === "wallet_revokePermissions") return null;
    if (method === "eth_sendTransaction") { window.__txs = [...(window.__txs || []), params[0]]; return fwd(method, [{ ...params[0], from: acct }]); }
    return fwd(method, params || []);
  } };
  const ph = { isPhantom: true, on() {}, removeListener() {}, async request() { throw new Error("no"); } };
  const icon = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>";
  const announce = () => [["1", "MetaMask", "io.metamask", mm], ["2", "Phantom", "app.phantom", ph]].forEach(([uuid, name, rdns, provider]) => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info: { uuid, name, icon, rdns }, provider }) })));
  window.addEventListener("eip6963:requestProvider", announce); announce();
})();`;

for (const a of [CREATOR, OTHER]) { await rpc("anvil_setBalance", [a, "0x8ac7230489e80000"]); await rpc("anvil_impersonateAccount", [a]); }
const browser = await chromium.launch({ channel: "chrome" });
const T = (id) => `[data-testid="${id}"]`;
async function actor(acct, width = 1280, extra = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, bypassCSP: true, acceptDownloads: true, ...extra });
  if (acct) await ctx.addInitScript(wallet(acct));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => ok("no page error", false, e.message));
  return { ctx, page };
}
const pick = async (page) => { await page.locator('[data-testid="wallet-io.metamask"]').first().click(); await page.waitForSelector(T("wallet-dialog"), { state: "detached", timeout: 20_000 }); };
const text = (page, id) => page.locator(T(id)).first().textContent();
const publish = async (page) => {
  await page.locator(`${T("new-send")}:enabled`).click({ timeout: 20_000 });
  await page.waitForSelector(`${T("made")}, ${T("new-error")}`, { timeout: 90_000 });
  const e = page.locator(T("new-error"));
  if (await e.count()) throw new Error(`publish: ${await e.textContent()}`);
  return Number((await text(page, "made")).match(/Distribution (\d+)/)[1]);
};
const claim = async (page) => {
  await page.locator(T("claim-send")).click();
  await page.waitForSelector(`${T("claim-done")}, ${T("claim-fail")}`, { timeout: 60_000 });
  return (await page.locator(T("claim-done")).count()) === 1;
};

try {
  const { ctx, page } = await actor(CREATOR);
  // ---- wallet
  await page.goto(`${BASE}/`);
  await page.locator(T("nav-connect")).first().click();
  await page.waitForSelector(T("wallet-dialog"));
  ok("Phantom is listed and disabled", await page.locator('[data-testid="wallet-app.phantom"]').isDisabled());
  ok("WalletConnect says it is not configured", /Not configured on this site yet/.test(await text(page, "wallet-dialog")));
  await pick(page);
  ok("connecting adds Robinhood Chain", (await page.evaluate(() => sessionStorage.getItem("added"))) === "0x1237");
  // The contract under test: this repository's creation code with the listed tokens, deployed on the fork.
  if ((await rpc("eth_getCode", [DROPS, "latest"])) === "0x") {
    const read = (f) => readFileSync(`${process.env.STOCKSIFT_ROOT ?? "."}/${f}`, "utf8");
    const listed = [...read("src/config/tokens.generated.ts").matchAll(/"token":"(0x[0-9a-fA-F]{40})"/g)].map((m) => m[1]);
    const args = [32, listed.length].map((n) => n.toString(16).padStart(64, "0")).join("") + listed.map(pad).join("");
    const hash = await rpc("eth_sendTransaction", [{ from: CREATOR, data: JSON.parse(read("src/lib/contracts/creation.json")).StockSiftDrops + args, gas: "0xb71b00" }]);
    let r = null;
    while (!r) r = await rpc("eth_getTransactionReceipt", [hash]);
    ok("the contract is deployed on the fork", r.status === "0x1" && r.contractAddress.toLowerCase() === DROPS.toLowerCase(), `${r.contractAddress} gas ${Number(r.gasUsed)}`);
  }
  // Stock tokens keep balances in the ERC-7201 slot of OpenZeppelin's ERC20.
  const { decodeAbiParameters, encodeFunctionData, hexToString, keccak256, parseAbi, stringToHex } = await import("viem");
  await rpc("anvil_setStorageAt", [SPCX, keccak256(`0x${pad(CREATOR)}52c63247e1f47db19d5ce0460030c497f067ca4cebf71ba98eeadabe20bace00`), `0x${(10n ** 19n).toString(16).padStart(64, "0")}`]);
  ok("the creator holds 10 SPCX on the fork", (await balance(CREATOR)) === 10n ** 19n);
  await rpc("anvil_mine", ["0x32"]);

  // ---- sift, publish, rebuild
  await page.goto(`${BASE}/sift`);
  await page.fill(T("sift-token"), SPCX);
  await page.waitForSelector(T("too-busy"), { timeout: 2_000 });
  ok("a token known to be too busy is refused at once", (await page.locator(T("sift-run")).isDisabled()) && /more than 100,000 transfers/.test(await text(page, "too-busy")));
  await page.selectOption(T("sift-give"), "SNDK");
  await page.fill(T("sift-amount"), "0.1");
  await page.waitForSelector(T("multiplier"));
  ok("a multiplier other than one is shown in units", /One SNDK token counts as [\d.]+ units.*0\.1 SNDK here is [\d.]+ units/.test(await text(page, "multiplier")), await text(page, "multiplier"));
  await page.click(T("try-go"));
  await page.waitForSelector(`${T("sift-done")}, ${T("sift-error")}`, { timeout: 120_000 });
  ok("one click fills in the example and runs it", (await page.locator(T("sift-token")).inputValue()) === SOURCE && (await page.locator(T("example-label")).count()) === 1 && (await page.locator(T("multiplier")).count()) === 0);
  await page.waitForTimeout(300);
  ok("the page goes to the result", await page.locator(T("sift-done")).evaluate((e) => Math.abs(e.getBoundingClientRect().top) < 300));
  ok("the result says where the data came from", /requests?\)/.test(await text(page, "sift-source")), await text(page, "sift-source"));
  ok("a real token is sifted without an error", (await page.locator(T("sift-error")).count()) === 0, (await page.locator(T("sift-error")).count()) ? await text(page, "sift-error") : "");
  const root = (await text(page, "root")).trim();
  const listed = (await page.locator(`${T("result")} tbody tr a`).first().getAttribute("href")).match(/0x[0-9a-fA-F]{40}/)[0];
  await page.click(T("show-out"));
  const out = (await page.locator(`${T("result")} tbody tr a`).first().getAttribute("href")).match(/0x[0-9a-fA-F]{40}/)[0];
  await page.fill(T("result-ask"), out);
  const why = await text(page, "result-answer");
  ok("a left-out holder gets its reason", /^Out\./.test(why), why);
  await page.click(T("sift-use"));
  await page.waitForSelector(T("from-sift"));
  const one = await publish(page);
  ok("the sift is published and funded", one === 1, `id ${one}`);
  const sent = await page.evaluate(() => window.__txs);
  ok("two transactions, the approval first and exact", sent.length === 2 && sent[0].to.toLowerCase() === SPCX && sent[0].data.startsWith("0x095ea7b3"));
  await page.click(T("made-details"));
  await page.waitForSelector(T("drop-facts"));
  ok("the root on chain is the root of the sift", (await text(page, "drop-root")).trim() === root, root);

  const v = await actor(null);
  await v.page.goto(`${BASE}/d/1`);
  await v.page.fill(T("drop-ask"), listed);
  ok("a listed address reads In, without a wallet", /^In: 0\.01 SPCX/.test(await text(v.page, "drop-answer")));
  await v.page.fill(T("drop-ask"), out);
  await v.page.click(T("drop-why"));
  await v.page.waitForSelector(`${T("rebuilt")}, ${T("drop-fail")}`, { timeout: 120_000 });
  ok("a visitor rebuilds the list and gets the same root", /Same root/.test((await v.page.locator(T("rebuilt-verdict")).count()) ? await text(v.page, "rebuilt-verdict") : await text(v.page, "drop-fail")));
  ok("the contracts named in the rules are checked", /has code now/.test(await text(v.page, "contracts-check")), await text(v.page, "contracts-check"));
  ok("the rebuilt list names the rule that left it out", (await text(v.page, "drop-answer")).length > 40 && !/is not on the list/.test(await text(v.page, "drop-answer")), await text(v.page, "drop-answer"));

  // ---- lists somebody publishes past this site: a wallet called a contract, another block, text that is no rules document
  const PUBLISHED = keccak256(stringToHex("Published(uint256,bytes,bytes)"));
  const head = Number(await rpc("eth_blockNumber"));
  const [log] = await rpc("eth_getLogs", [{ address: DROPS, topics: [PUBLISHED, `0x${"1".padStart(64, "0")}`], fromBlock: `0x${(head - 60).toString(16)}`, toBlock: "latest" }]);
  const [rulesHex, list] = decodeAbiParameters([{ type: "bytes" }, { type: "bytes" }], log.data);
  const honest = JSON.parse(hexToString(rulesHex));
  const total = [...Array((list.length - 2) / 74).keys()].reduce((s, i) => s + BigInt(`0x${list.slice(2 + i * 74 + 42, 2 + i * 74 + 74)}`), 0n);
  const ABI = parseAbi(["function approve(address,uint256)", "function create(address,bytes32,bytes32,uint64,uint128,uint40,bytes,bytes)"]);
  let made = 1;
  const raw = async (rules, block) => {
    const now = Number((await rpc("eth_getBlockByNumber", ["latest", false])).timestamp);
    for (const [to, data] of [[SPCX, encodeFunctionData({ abi: ABI, functionName: "approve", args: [DROPS, total * 5n] })], [DROPS, encodeFunctionData({ abi: ABI, functionName: "create", args: [SPCX, root, keccak256(stringToHex(rules)), BigInt(block), total, now + 86_400, stringToHex(rules), list] })]]) {
      const hash = await rpc("eth_sendTransaction", [{ from: CREATOR, to, data }]);
      if ((await rpc("eth_getTransactionReceipt", [hash])).status !== "0x1") throw new Error("raw publication failed");
    }
    return ++made;
  };
  const shot = async (name) => { if (process.env.SHOTS) await v.page.locator("main").screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
  const again = async (id) => {
    await v.page.goto(`${BASE}/d/${id}`);
    await v.page.click(T("rebuild"));
    await v.page.waitForSelector(`${T("rebuilt")}, ${T("drop-fail")}`, { timeout: 120_000 });
    return (await v.page.locator(T("rebuilt-verdict")).count()) ? text(v.page, "rebuilt-verdict") : text(v.page, "drop-fail");
  };
  const forged = await raw(JSON.stringify({ ...honest, contracts: { ...honest.contracts, list: [...honest.contracts.list, OTHER].sort() } }), honest.block);
  const said = await again(forged);
  ok("a wallet called a contract spoils the verdict, though the root is the same", /^Same root, but look at the contracts/.test(said) && (await text(v.page, "contracts-check")).includes(OTHER), said);
  await v.page.goto(`${BASE}/d/${forged}`);
  await v.page.fill(T("drop-ask"), OTHER);
  await v.page.waitForFunction(() => /there is no code there now/.test(document.querySelector('[data-testid="named-contract"]')?.textContent ?? ""), null, { timeout: 15_000 });
  ok("the check of that address says there is no code", !/There is code at this address/.test(await text(v.page, "drop-answer")), await text(v.page, "named-contract"));
  await shot("contract-without-code");
  // The chain's answer about one listed wallet is changed on its way to the page: code that came later, then no readable answer.
  let codeOf = "0x6001";
  const change = async (route) => {
    const q = route.request().postDataJSON?.();
    const asked = [q].flat().filter((c) => c?.method === "eth_getCode" && c.params[0].toLowerCase() === listed.toLowerCase()).map((c) => c.id);
    if (!asked.length) return route.fallback();
    const res = await route.fetch();
    const got = await res.json();
    for (const x of [got].flat()) if (asked.includes(x.id)) x.result = codeOf;
    return route.fulfill({ response: res, json: got });
  };
  const posts = (u) => u.origin === ANVIL || u.pathname === "/api/rpc";
  await v.page.route(posts, change);
  const later = await again(1);
  ok("code at a listed wallet is a reason to look, not a clean pass", /^Same root, but look at the wallets.*not proof of cheating/.test(later) && (await text(v.page, "contracts-check")).toLowerCase().includes(listed.toLowerCase()), later);
  await shot("wallet-with-code");
  codeOf = "unreadable";
  const unread = await again(1);
  ok("wallet code that can not be read is named as a missing check", /^Same root, one check missing/.test(unread), unread);
  await v.page.unroute(posts, change);
  const moved = await raw(JSON.stringify(honest), honest.block - 1);
  await v.page.goto(`${BASE}/d/${moved}`);
  await v.page.waitForSelector(T("rules-problem"));
  ok("another snapshot block in the contract is a warning", /name block/.test(await text(v.page, "rules-problem")));
  ok("and the rebuild does not pass clean", /^Same root, but the record differs/.test(await again(moved)));
  await shot("other-block");
  const odd = await raw("hello", 0);
  await v.page.goto(`${BASE}/d/${odd}`);
  await v.page.waitForSelector(T("rules-problem"));
  ok("unreadable rules are a warning, not a hand-written list", /not readable/.test(await text(v.page, "rules-problem")) && !/written by its creator/.test(await v.page.locator("main").textContent()));
  await v.page.goto(`${BASE}/claim/${odd}`);
  await v.page.waitForSelector(T("rules-problem"));
  ok("the claim page carries the same warning", true);
  await shot("claim-unreadable-rules");
  await v.ctx.close();

  // ---- somebody else pays the gas for a listed address
  const o = await actor(OTHER);
  await o.page.goto(`${BASE}/claim/1`);
  await o.page.fill(T("claim-address"), FRESH);
  ok("an address off the list reads Out", /^Out\./.test(await text(o.page, "claim-entry")));
  await o.page.fill(T("claim-address"), listed);
  await o.page.click(T("claim-connect"));
  await pick(o.page);
  let before = await balance(listed);
  ok("a claim for a listed address goes through", await claim(o.page));
  ok("the tokens reach that address, not the sender", (await balance(listed)) - before === 10n ** 16n && (await balance(OTHER)) === 0n);
  ok("the claim is one transaction, no approval, no signature", await o.page.evaluate(() => window.__txs.length === 1 && !window.__asked.some((m) => /sign/i.test(m))));

  // ---- a list by hand
  await page.goto(`${BASE}/new?list=hand&token=SPCX`);
  await page.fill(T("new-list"), `${OTHER} 0.5\nnonsense`);
  ok("a bad line is named", /Line 2/.test(await text(page, "list-error")));
  await page.fill(T("new-list"), `${OTHER} 50`);
  await page.waitForSelector(T("not-enough"));
  ok("too small a balance stops it before the wallet", await page.locator(T("new-send")).isDisabled());
  await page.fill(T("new-list"), `${OTHER} 0.5\n${FRESH} 0.25`);
  await page.fill(T("new-days"), "1");
  const two = await publish(page);
  await o.page.goto(`${BASE}/claim/${two}`);
  await o.page.waitForSelector(T("claim-send"));
  ok("the listed wallet claims its own part", (await claim(o.page)) && (await balance(OTHER)) === 5n * 10n ** 17n);

  // ---- claim codes
  await page.goto(`${BASE}/new?list=codes&token=SPCX`);
  await page.fill(T("new-each"), "0.1");
  await page.fill(T("code-count"), "3");
  await page.click(T("make-codes"));
  await page.waitForTimeout(500);
  ok("codes must be saved before funding", await page.locator(T("new-send")).isDisabled());
  const [d1] = await Promise.all([page.waitForEvent("download"), page.click(T("save-codes"))]);
  ok("the saved file has the three codes", readFileSync(await d1.path(), "utf8").trim().split("\n").length === 4);
  const three = await publish(page);
  const [d2] = await Promise.all([page.waitForEvent("download"), page.click(T("save-links"))]);
  const links = readFileSync(await d2.path(), "utf8").trim().split("\n").slice(1).map((l) => l.split(",").pop());
  ok("links carry the code only after the #", links.every((l) => new RegExp(`^http://localhost:7460/claim/${three}#[^/?&]+$`).test(l)));
  const seen = [];
  o.page.on("request", (r) => seen.push(r.url() + (r.postData() ?? "")));
  await o.page.goto(links[0]);
  await o.page.fill(T("claim-address"), FRESH);
  before = await balance(FRESH);
  ok("a code pays the address its holder chose", (await claim(o.page)) && (await balance(FRESH)) - before === 10n ** 17n);
  const code = links[0].split("#")[1];
  ok("the code never leaves the browser", !seen.some((s) => s.includes(code)));
  await o.page.reload();
  await o.page.waitForSelector(T("claim-entry"));
  ok("a used code reads Claimed", /Claimed/.test(await text(o.page, "claim-entry")) && (await o.page.locator(T("claim-send")).count()) === 0);
  await o.page.goto(`${BASE}/claim/1#${code}`);
  await o.page.reload();
  ok("a code of another distribution is refused", /not part of this distribution/.test(await text(o.page, "claim-entry")));
  await o.page.goto(`${links[1].slice(0, -4)}`);
  await o.page.reload();
  await o.page.waitForSelector(T("claim-panel"));
  ok("a cut-off code is refused", /not complete/.test(await text(o.page, "claim-panel")));

  // ---- after the deadline
  await rpc("evm_increaseTime", [86_400 * 8]);
  await rpc("anvil_mine", ["0x1"]);
  for (const p of [page, o.page]) await p.clock.setFixedTime(Date.now() + 86_400_000 * 8);
  await o.page.goto(`${BASE}/d/${three}`);
  before = await balance(CREATOR);
  await o.page.click(T("reclaim"));
  await o.page.waitForSelector(`${T("reclaim-done")}, ${T("drop-fail")}`, { timeout: 60_000 });
  ok("a stranger can send the rest back, only to the creator", (await balance(CREATOR)) - before === 2n * 10n ** 17n);
  await o.page.goto(links[2]);
  await o.page.reload();
  await o.page.waitForSelector(T("claim-entry"));
  ok("a claim after the deadline is not offered", (await o.page.locator(T("claim-send")).count()) === 0 && /Not claimed in time/.test(await text(o.page, "claim-entry")));
  await o.page.goto(`${BASE}/d/999`);
  ok("an unknown number says so", (await text(o.page, "drop-error")).length > 10, await text(o.page, "drop-error"));

  // ---- account menu
  await page.goto(BASE);
  await page.locator(T("account-chip")).first().click();
  const menu = await text(page, "account-menu");
  ok("the account menu has balance, copy, explorer, disconnect", /ETH/.test(menu) && /Copy/.test(menu) && /explorer/i.test(menu) && /Disconnect/.test(menu));
  await page.locator(T("account-disconnect")).first().click();
  ok("disconnect brings Connect back", await page.locator(T("nav-connect")).first().isVisible());
  await ctx.close();
  await o.ctx.close();

  // ---- widths, before and after connect
  const PATHS = ["/", "/sift", "/new", "/new?list=codes", "/claim", "/claim/1", "/d/1", "/rules", "/evidence", "/roadmap", "/token", "/nothing-here"];
  const over = (p) => p.evaluate(() => {
    const w = document.documentElement.clientWidth, bad = [];
    if (document.documentElement.scrollWidth > w) bad.push(`page ${document.documentElement.scrollWidth}`);
    for (const e of document.querySelectorAll("header *, main .panel, main .panel *, main .btn, main h1, main h2")) {
      const r = e.getBoundingClientRect();
      if (r.width && (r.right > w + 1 || r.left < -1) && !e.closest("[aria-hidden=true], .arc, .snap, pre, .art")) bad.push(`${e.tagName} ${e.className?.baseVal ?? e.className} ${Math.round(r.right)}`);
    }
    return bad.slice(0, 3);
  });
  for (const w of [360, 390, 768, 1024, 1280, 1440]) {
    for (const acct of [null, CREATOR]) {
      const x = await actor(acct, w);
      if (acct) {
        await x.page.goto(`${BASE}/new`);
        await x.page.locator(`${T("nav-connect")}:visible, ${T("new-connect")}:visible`).first().click();
        await pick(x.page);
      }
      const bad = [];
      for (const p of PATHS) {
        await x.page.goto(BASE + p, { waitUntil: "load" });
        await x.page.waitForTimeout(350);
        const b = await over(x.page);
        if (b.length) bad.push(`${p}: ${b.join("; ")}`);
      }
      ok(`nothing leaves the frame at ${w}, ${acct ? "connected" : "no wallet"}`, bad.length === 0, bad.join(" | "));
      await x.ctx.close();
    }
  }
  // ---- without scripts, and with reduced motion
  const n = await actor(null, 1280, { javaScriptEnabled: false });
  await n.page.goto(BASE);
  ok("the home page reads without scripts", (await n.page.locator("h1").isVisible()) && (await n.page.locator(T("steps")).isVisible()) && (await n.page.locator(T("arc")).isVisible()));
  await n.ctx.close();
  const q = await actor(null, 1280, { reducedMotion: "reduce" });
  await q.page.goto(BASE);
  await q.page.waitForTimeout(400);
  ok("reduced motion leaves no running animation", (await q.page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running" && a.effect.getComputedTiming().duration > 50).length)) === 0);
  await q.ctx.close();
} catch (e) {
  ok("the run reached its end", false, String(e.message).slice(0, 600));
} finally {
  await browser.close();
}
console.log(`${results.filter(Boolean).length} of ${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
