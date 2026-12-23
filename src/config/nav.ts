export type NavItem = { href: string; label: string; note?: string };
export type NavGroup = { name: string; title: string; items: NavItem[] };

export const CLAIM_MENU: NavGroup = {
  name: "Claim",
  title: "Claim, or see why you are not on a list",
  items: [
    { href: "/claim", label: "Open a claim", note: "With a distribution number or a link" },
    { href: "/claim#check", label: "Check an address", note: "In or out; sifted lists also give the rule" },
    { href: "/rules#without-us", label: "Claim without this site", note: "The whole list is on chain" },
    { href: "/rules#fake", label: "Spot a fake claim page", note: "A claim never asks for an approval" },
  ],
};
export const CREATE_MENU: NavGroup = {
  name: "Create",
  title: "Sift holders, check the list, fund it",
  items: [
    { href: "/sift", label: "Sift a token", note: "Works without a wallet" },
    { href: "/new?list=hand", label: "Hand-written list", note: "Addresses you already have" },
    { href: "/rules", label: "The rules", note: "What each filter does" },
    { href: "/new", label: "New distribution", note: "Publish and fund a list" },
    { href: "/new?list=codes", label: "Claim codes", note: "For people without a wallet yet" },
    { href: "/rules#limits", label: "Limits", note: "History, recipients, deadlines" },
  ],
};
export const ABOUT_MENU: NavGroup = {
  name: "About",
  title: "Contract, evidence, and what comes later",
  items: [
    { href: "/rules", label: "How a sift works" },
    { href: "/evidence", label: "Evidence" },
    { href: "/token", label: "The token" },
    { href: "/roadmap", label: "Roadmap" },
    { href: "/rules#issuer", label: "What the issuer can do" },
    { href: "/rules#honest", label: "Honest limits" },
  ],
};
/** Pages for the sitemap. */
export const ROUTES = ["/", "/sift", "/new", "/claim", "/rules", "/evidence", "/token", "/roadmap"];
