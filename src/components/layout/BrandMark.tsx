import React from "react";
import { cn } from "@/components/ui/button";

/**
 * Joykali EV Mobility logo: the round gold "JEM" seal on a white disc.
 * Files: /public/brand/joykali-logo.png (badge, transparent corners), joykali-logo-hd.png (print),
 * joykali-icon-512.png (square app icon).
 */

/** The badge alone — for small spots like the phone header. */
export function BrandLogo({ className }: { className?: string; tile?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/brand/joykali-logo.png?v=2" alt="Joykali EV Mobility" className={cn("h-9 w-9 select-none rounded-full object-contain shadow-sm", className)} draggable={false} />
  );
}

/**
 * Badge with the name beside it (the name inside the badge is too small to read at this size).
 * The height comes from `className` (e.g. h-14); `dark` = light text for the blue sidebar / login
 * hero, `light` = dark text for white backgrounds.
 */
export function BrandMark({ tone = "dark", className }: { tone?: "dark" | "light"; className?: string }) {
  return (
    <span className={cn("inline-flex h-14 items-center gap-3 select-none", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/joykali-logo.png?v=2" alt="" aria-hidden="true" className="h-full w-auto shrink-0 rounded-full object-contain shadow-md" draggable={false} />
      <span className="flex flex-col leading-none">
        <span className={cn("font-display text-[19px] font-extrabold tracking-[0.06em]", tone === "dark" ? "text-white" : "text-ink-900")}>JOYKALI</span>
        <span className={cn("mt-1 text-[11px] font-bold tracking-[0.2em]", tone === "dark" ? "text-[#f0c96b]" : "text-[#b8892a]")}>EV MOBILITY</span>
      </span>
      <span className="sr-only">Joykali EV Mobility</span>
    </span>
  );
}
