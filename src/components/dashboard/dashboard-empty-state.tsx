import Image from "next/image";
import type { CSSProperties } from "react";

import { cn } from "@/lib/utils";

import { dashboardArtwork } from "./dashboard-artwork";

const frameAspectRatio = 3 / 2;
const artworkWidths = {
  regular: { mobile: 208, desktop: 240 },
  compact: { mobile: 128, desktop: 144 },
};
const themes = [
  { name: "light", className: "dark:hidden" },
  { name: "dark", className: "hidden dark:block" },
] as const;

export function DashboardEmptyState({
  artwork,
  title,
  titleAs: Title = "p",
  description,
  compact = false,
  className,
}: {
  artwork: keyof typeof dashboardArtwork;
  title: string;
  titleAs?: "p" | "h2";
  description?: string;
  compact?: boolean;
  className?: string;
}) {
  const illustration = dashboardArtwork[artwork];
  const source = `/Dashboards/${illustration.path.replaceAll(" ", "%20")}`;
  const frame = compact ? artworkWidths.compact : artworkWidths.regular;

  return (
    <div
      className={cn(
        "flex min-w-0 flex-col items-center justify-center gap-2 whitespace-normal text-center",
        compact ? "px-3 py-3" : "px-4 py-6 sm:px-6 sm:py-8",
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="grid w-[var(--artwork-mobile-width)] max-w-full place-items-center sm:w-[var(--artwork-desktop-width)]"
        style={{
          "--artwork-mobile-width": `${frame.mobile}px`,
          "--artwork-desktop-width": `${frame.desktop}px`,
          aspectRatio: frameAspectRatio,
        } as CSSProperties}
      >
        {themes.map(({ name, className: themeClass }) => {
          const [sourceRatio, left, top, width, height] = illustration[name];
          const cropRatio = sourceRatio * width / height;
          const frameWidthFraction = Math.min(1, cropRatio / frameAspectRatio);
          // The source is scaled up behind the crop, so sizes accounts for its full width.
          const sourceWidthFraction = frameWidthFraction * 100 / width;
          const mobileSize = Math.ceil(frame.mobile * sourceWidthFraction);
          const desktopSize = Math.ceil(frame.desktop * sourceWidthFraction);

          return (
            <div
              key={name}
              className={cn("relative overflow-hidden", themeClass)}
              style={{
                width: `${frameWidthFraction * 100}%`,
                aspectRatio: cropRatio,
                opacity: illustration.opacity[name],
              }}
            >
              <div
                className="absolute"
                style={{
                  left: `${-left * 100 / width}%`,
                  top: `${-top * 100 / height}%`,
                  width: `${10000 / width}%`,
                  height: `${10000 / height}%`,
                }}
              >
                <Image
                  src={`${source}-${name}-transparent.png`}
                  alt=""
                  fill
                  sizes={`(min-width: 640px) ${desktopSize}px, ${mobileSize}px`}
                  className="object-contain"
                />
              </div>
            </div>
          );
        })}
      </div>
      <Title className={cn("max-w-lg font-semibold text-foreground", compact && "text-sm")}>
        {title}
      </Title>
      {description && (
        <p className="max-w-lg text-sm leading-6 text-muted-foreground">{description}</p>
      )}
    </div>
  );
}
