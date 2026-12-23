import { NewDrop } from "@/components/drop/NewDrop";
import { PageHead } from "@/components/site/PageHead";
import { LISTED_TOKENS } from "@/config/tokens.generated";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ path: "/new", title: "New distribution | STOCKSIFT", description: "Publish and fund a list of recipients for stock tokens or USDG, from a sift, by hand or with claim codes." });
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
export default async function Page({ searchParams }: Props) {
  const q = await searchParams;
  const mode = q.list === "sift" || q.list === "hand" || q.list === "codes" ? q.list : null;
  const token = LISTED_TOKENS.some((t) => t.symbol === q.token) ? (q.token as string) : null;
  return (
    <>
      <PageHead tag="No fee" title="New distribution">Choose who receives, set a deadline, and pay in the full amount.</PageHead>
      <NewDrop key={`${mode}-${token}`} start={mode} token={token} />
    </>
  );
}
