import { ASSETS } from "@/config/assets";

/** The logo without the name. */
export function Mark({ size = 24 }: { size?: number }) {
  return <img src={ASSETS.mark.src ?? ""} alt="" width={size} height={size} />;
}
export function Logo() {
  return (
    <span className="inline-flex items-center gap-1.5">
      <Mark size={26} />
      <span className="font-head text-[21px] leading-none font-extrabold tracking-[-0.02em] text-night">STOCKSIFT</span>
    </span>
  );
}
