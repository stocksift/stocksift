import { OpenClaim } from "@/components/drop/OpenClaim";
import { PageHead } from "@/components/site/PageHead";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ path: "/claim", title: "Claim or check an address | STOCKSIFT", description: "Open a claim with its link or number, or check whether an address is on a list and, for a sifted list, why. A claim never asks for an approval." });
export default function Page() {
  return (
    <>
      <PageHead tag="Never an approval" title="Claim, or see why not">Open the link you were given, or check an address without a wallet. Lists made by a sift also give the reason.</PageHead>
      <OpenClaim />
    </>
  );
}
