import { SiftTool } from "@/components/sift/SiftTool";
import { PageHead } from "@/components/site/PageHead";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ path: "/sift", title: "Sift a token's holders | STOCKSIFT", description: "Find who held a token on Robinhood Chain and passes your rules. Works without a wallet; every holder gets one answer." });
export default function Page() {
  return (
    <>
      <PageHead tag="No wallet needed" title="Sift a token's holders">Set the rules, and the page reads the token&apos;s transfer history from the chain. You see who is in, who is out, and which rule decided.</PageHead>
      <SiftTool />
    </>
  );
}
