import { CalendarCheck, FileText, Landmark, Receipt, Users, Wallet, type LucideIcon } from "lucide-react";
import { installation } from "../../branding";
import type { CSSProperties } from "react";

interface Floor {
  icon: LucideIcon;
  title: string;
}

/** The tower from the top down: the books stand on the people. */
const BLOCKS: { name: string; accent: string; floors: Floor[] }[] = [
  {
    name: "Finance",
    accent: "text-pistachio",
    floors: [
      { icon: Landmark, title: "Accounts & VAT" },
      { icon: FileText, title: "Income & invoices" },
      { icon: Receipt, title: "Expenses & bills" },
    ],
  },
  {
    name: "People",
    accent: "text-mint-100",
    floors: [
      { icon: Wallet, title: "Payroll" },
      { icon: CalendarCheck, title: "Attendance & leave" },
      { icon: Users, title: "Workers" },
    ],
  },
];

/** A delay for the CSS entrance animations. */
export function delay(ms: number): CSSProperties {
  return { "--delay": `${ms}ms` } as CSSProperties;
}

/**
 * Two panes to one side of a floor's name. Which are lit is fixed, so the tower looks the same every visit; more are
 * lit, and brighter, on the finance floors, which are also the last to come on.
 */
function Windows({ level, floors, side }: { level: number; floors: number; side: 0 | 1 }) {
  const upper = level >= floors / 2;
  return (
    <>
      {[0, 1].map((n) => {
        const seed = (level * 3 + n * 5 + side * 7) % 8;
        const lit = seed < (upper ? 5 : 3);
        return (
          <span
            key={n}
            aria-hidden="true"
            className="relative border-l border-white/25 bg-[linear-gradient(115deg,rgb(255_255_255/0.16)_40%,rgb(255_255_255/0.04)_40%)]"
          >
            {lit && (
              <span
                className={`anim-light absolute inset-x-[3px] inset-y-1 ${
                  upper
                    ? "bg-[linear-gradient(180deg,#fff3cf,#ffc95c)] shadow-[0_0_18px_rgb(255_201_92/0.65)]"
                    : "bg-[linear-gradient(180deg,#ffe3a3,#f0ac4a)] shadow-[0_0_12px_rgb(240_172_74/0.45)]"
                }`}
                style={delay(600 + level * 190 + (side * 2 + n) * 60)}
              />
            )}
          </span>
        );
      })}
    </>
  );
}

/**
 * A glass tower with one floor for each part of the system, lit from the ground up. It takes the height it is given,
 * so a large screen gets a tall building rather than a small one under an empty sky.
 */
export function Tower() {
  // A finance-only installation has no People floors.
  const blocks = installation.financeOnly ? BLOCKS.filter((block) => block.name === "Finance") : BLOCKS;
  const floorCount = blocks.reduce((count, block) => count + block.floors.length, 0);
  let fromTop = 0;
  return (
    <div className="anim-rise mx-auto flex min-h-0 w-full max-w-[29rem] flex-1 flex-col justify-end 2xl:max-w-[36rem]" style={delay(150)}>
      {/* The mast and the slanted crown. */}
      <div aria-hidden="true" className="ml-9 flex flex-col">
        <span className="mr-[18%] flex flex-col items-center self-end">
          <span className="size-1.5 rounded-full bg-amber-100 shadow-[0_0_16px_5px_rgb(253_230_138/0.6)]" />
          <span className="h-[clamp(0.75rem,3.5vh,3rem)] w-px bg-white/60" />
        </span>
        <span className="-mt-1 h-[clamp(1.25rem,6vh,5rem)] bg-[linear-gradient(115deg,rgb(255_255_255/0.12)_30%,rgb(255_255_255/0.5)_58%,rgb(255_255_255/0.14)_80%),linear-gradient(#14666b,#14666b)] [clip-path:polygon(0_100%,0_82%,100%_0,100%_100%)]" />
      </div>

      <div className="flex min-h-0 max-h-[36rem] flex-1 flex-col shadow-[0_0_60px_rgb(4_24_31/0.45)]">
        {blocks.map((block) => (
          <div key={block.name} className="flex flex-1 items-stretch">
            {/* The block's name runs up a dark spine on the side of the building. */}
            <div className={`flex w-9 shrink-0 items-center justify-center border-t border-white/25 bg-[#04181f] ${block.accent}`}>
              <p id={`block-${block.name}`} className="rotate-180 text-[11px] font-semibold uppercase tracking-[0.2em] [writing-mode:vertical-rl]">
                {block.name}
              </p>
            </div>
            <ul aria-labelledby={`block-${block.name}`} className="flex min-w-0 flex-1 flex-col">
              {block.floors.map(({ icon: Icon, title }) => {
                const level = floorCount - 1 - fromTop++;
                return (
                  <li
                    key={title}
                    className="grid min-h-9 flex-1 grid-cols-[1fr_1fr_minmax(11.5rem,2.4fr)_1fr_1fr] border-r border-t border-white/25 bg-[#0a4247] xl:grid-cols-[1fr_1fr_minmax(13rem,2.2fr)_1fr_1fr]"
                  >
                    <Windows level={level} floors={floorCount} side={0} />
                    {/* The name is signage set into the facade, in one column from top to bottom. */}
                    <span className="flex items-center gap-2.5 whitespace-nowrap border-l border-white/25 bg-[#06262c] px-3 text-sm font-semibold xl:text-base">
                      <Icon aria-hidden="true" size={17} className={`shrink-0 ${block.accent}`} />
                      {title}
                    </span>
                    <Windows level={level} floors={floorCount} side={1} />
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

/** The city behind the tower, anchored to the bottom edge of whatever holds it. */
export function Skyline({ className }: { className: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 800 220"
      preserveAspectRatio="xMidYMax slice"
      className={`pointer-events-none absolute inset-x-0 bottom-0 w-full ${className}`}
    >
      {/* Far towers */}
      <path
        fill="rgb(6 40 48 / 0.45)"
        d="M0 220V150h26v-34h30v52h18V96l18-14 18 14v72h22v-44h34v60h30V70h8V40h3V8h2v32h3v30h8v114h28v-72h36v48h20V104h30v80h40v-52h24V86h30v98h26v-60h38v42h22V78l30-22v128h28v-88h34v60h26v-36h40v62h24v36z"
      />
      {/* Lights on across the city */}
      <path
        fill="rgb(255 214 140 / 0.75)"
        d="M40 128h3v4h-3zm8 14h3v4h-3zm112-30h3v4h-3zm116 6h3v4h-3zm6 16h3v4h-3zm134-18h3v4h-3zm96 22h3v4h-3zm124-26h3v4h-3zm8 18h3v4h-3zm70-6h3v4h-3z"
      />
      {/* Near towers */}
      <path
        fill="rgb(4 30 34 / 0.85)"
        d="M0 220v-36h40v-22h34v30h42v-48h28v56h50v-28h46v34h38v-62h12l10-12 10 12h10v52h60v-24h44v36h36v-70h34v60h40v-34h52v44h30v-58h26v34h38v-18h40v54h30v20z"
      />
    </svg>
  );
}
