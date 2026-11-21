import Image from "next/image";
import { cn } from "@/lib/utils";

/**
 * The Hotel Rennschuh "HR" mark (Nilesh 2026-11-21, like rennschuh.de): serif H and R sharing a
 * stem, paper on maroon. Same drawing as the app icon (`app/icon.png`), as an image so it looks
 * the same everywhere. Decorative: the hotel name is always written next to it.
 */
export function HRMark({ className }: { className?: string }) {
  return (
    <Image
      src="/hr-mark.png"
      alt=""
      aria-hidden
      width={192}
      height={192}
      priority
      className={cn("size-10 shrink-0", className)}
    />
  );
}
