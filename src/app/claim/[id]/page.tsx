import { ClaimPage } from "@/components/drop/ClaimPage";
import { PageHead } from "@/components/site/PageHead";
import { pageMeta } from "@/lib/seo";

type Props = { params: Promise<{ id: string }> };
const num = (s: string) => (/^\d{1,9}$/.test(s) ? Number(s) : 0);
export async function generateMetadata({ params }: Props) {
  const id = num((await params).id);
  return pageMeta({ path: `/claim/${id}`, title: `Claim from distribution ${id} | STOCKSIFT`, description: "Claim your part, or see that an address is not on the list.", noindex: true });
}
export default async function Page({ params }: Props) {
  return (
    <>
      <PageHead tag="Claim" title="Claim your part" />
      <ClaimPage id={num((await params).id)} />
    </>
  );
}
