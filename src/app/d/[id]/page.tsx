import { DropPage } from "@/components/drop/DropPage";
import { PageHead } from "@/components/site/PageHead";
import { pageMeta } from "@/lib/seo";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ a?: string | string[] }> };
const num = (s: string) => (/^\d{1,9}$/.test(s) ? Number(s) : 0);
export async function generateMetadata({ params }: Props) {
  const id = num((await params).id);
  return pageMeta({ path: `/d/${id}`, title: `Distribution ${id} | STOCKSIFT`, description: "Rules, full list, funding and claims of one distribution, read from the chain.", noindex: true });
}
export default async function Page({ params, searchParams }: Props) {
  const id = num((await params).id);
  const a = (await searchParams).a;
  return (
    <>
      <PageHead tag="Read from the chain" title={`Distribution ${id || ""}`} />
      <DropPage id={id} ask={typeof a === "string" && /^0x[0-9a-fA-F]{40}$/.test(a) ? a : ""} />
    </>
  );
}
