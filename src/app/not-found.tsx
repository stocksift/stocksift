import Link from "next/link";
import { PageHead } from "@/components/site/PageHead";

export default function NotFound() {
  return (
    <>
      <PageHead tag="404" title="This page did not pass">There is nothing at this address.</PageHead>
      <p className="pb-28 text-center"><Link href="/" className="btn big">Back to the start</Link></p>
    </>
  );
}
