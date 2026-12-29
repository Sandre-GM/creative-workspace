import horizontal from "../assets/branding/logo-horizontal.svg?inline";
import vertical from "../assets/branding/vertical_logo.svg?inline";

export function BrandLogo({ stacked = false }: { stacked?: boolean }) {
  // Fit the supplied artboards by trimming only their empty outer margins.
  return stacked ? (
    <img src={vertical + "#svgView(viewBox(15,245,1050,590))"}
      width={112} height={63} className="block aspect-[112/63] h-auto max-w-full" alt="Effic Work" />
  ) : (
    <img src={horizontal + "#svgView(viewBox(40,415,1000,250))"}
      width={144} height={36} className="block aspect-[4/1] h-auto max-w-full" alt="Effic Work" />
  );
}
