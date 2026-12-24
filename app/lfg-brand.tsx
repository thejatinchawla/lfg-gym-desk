import Image from "next/image";

export default function LfgBrand() {
  return (
    <>
      <Image src="/lfg-mark.webp" alt="" width={44} height={44} loading="eager" unoptimized />
      <span>LFG <span className="lfg-brand-accent">FITNESS</span></span>
    </>
  );
}
