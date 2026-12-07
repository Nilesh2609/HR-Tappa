import Image from "next/image";
import { cn } from "@/lib/utils";

/**
 * The Hotel Muster "HM" mark (fictional sample hotel): serif H and M, paper on maroon. Same drawing as the app icon (`app/icon.png`), as an image so it looks
 * the same everywhere. Decorative: the hotel name is always written next to it.
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <Image
      src="/hm-mark.png"
      alt=""
      aria-hidden
      width={192}
      height={192}
      priority
      className={cn("size-10 shrink-0", className)}
    />
  );
}
