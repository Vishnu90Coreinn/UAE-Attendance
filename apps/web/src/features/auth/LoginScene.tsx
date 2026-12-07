import { CalendarCheck, FileText, Landmark, Receipt, Users, Wallet, type LucideIcon } from "lucide-react";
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

const FLOOR_COUNT = BLOCKS.reduce((count, block) => count + block.floors.length, 0);

/** A delay for the CSS entrance animations. */
export function delay(ms: number): CSSProperties {
  return { "--delay": `${ms}ms` } as CSSProperties;
}

/**
 * Two panes to one side of a floor's name. Which are lit is fixed, so the tower looks the same every visit; more are
 * lit, and brighter, on the finance floors, which are also the last to come on.
 */
function Windows({ level, side }: { level: number; side: 0 | 1 }) {
  const upper = level >= FLOOR_COUNT / 2;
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
  let fromTop = 0;
  return (
    <div className="anim-rise mx-auto flex min-h-0 w-full max-w-[29rem] flex-1 flex-col justify-end 2xl:max-w-[36rem]" style={delay(150)}>
      {/* Topping out: a tower crane behind the building lowers the last piece, the glass crown, onto the roof. */}
      <div aria-hidden="true" className="relative ml-9 flex flex-col">
        <Crane />
        {/* Below the jib. Anything above its line is cut off, so the hoist rope runs from the jib, never past it. */}
        <div className="relative flex flex-col pt-[clamp(3.5rem,11vh,8rem)] [clip-path:inset(0_-100vw_-100vw_-100vw)]">
          <div className="anim-lower flex flex-col [--lift:calc(-1*clamp(2.75rem,10vh,7rem))]" style={delay(300)}>
            <span className="relative mr-[18%] flex flex-col items-center self-end">
              {/* The hoist rope and its hook. */}
              <span className="absolute bottom-full left-1/2 mb-1 h-screen w-px -translate-x-1/2 bg-white/55" />
              <span className="absolute bottom-full left-1/2 h-1.5 w-2.5 -translate-x-1/2 rounded-[1px] bg-amber-200" />
              <span className="anim-light size-1.5 rounded-full bg-amber-100 shadow-[0_0_16px_5px_rgb(253_230_138/0.6)]" style={delay(2700)} />
              <span className="h-[clamp(0.75rem,3.5vh,3rem)] w-px bg-white/60" />
            </span>
            <span className="-mt-1 h-[clamp(1.25rem,6vh,5rem)] bg-[linear-gradient(115deg,rgb(255_255_255/0.12)_30%,rgb(255_255_255/0.5)_58%,rgb(255_255_255/0.14)_80%),linear-gradient(#14666b,#14666b)] [clip-path:polygon(0_100%,0_82%,100%_0,100%_100%)]" />
          </div>
        </div>
      </div>

      <div className="relative z-10 flex min-h-0 max-h-[36rem] flex-1 flex-col shadow-[0_0_60px_rgb(4_24_31/0.45)]">
        {BLOCKS.map((block) => (
          <div key={block.name} className="flex flex-1 items-stretch">
            {/* The block's name runs up a dark spine on the side of the building. */}
            <div className={`flex w-9 shrink-0 items-center justify-center border-t border-white/25 bg-[#04181f] ${block.accent}`}>
              <p id={`block-${block.name}`} className="rotate-180 text-[11px] font-semibold uppercase tracking-[0.2em] [writing-mode:vertical-rl]">
                {block.name}
              </p>
            </div>
            <ul aria-labelledby={`block-${block.name}`} className="flex min-w-0 flex-1 flex-col">
              {block.floors.map(({ icon: Icon, title }) => {
                const level = FLOOR_COUNT - 1 - fromTop++;
                return (
                  <li
                    key={title}
                    className="grid min-h-9 flex-1 grid-cols-[1fr_1fr_minmax(11.5rem,2.4fr)_1fr_1fr] border-r border-t border-white/25 bg-[#0a4247] xl:grid-cols-[1fr_1fr_minmax(13rem,2.2fr)_1fr_1fr]"
                  >
                    <Windows level={level} side={0} />
                    {/* The name is signage set into the facade, in one column from top to bottom. */}
                    <span className="flex items-center gap-2.5 whitespace-nowrap border-l border-white/25 bg-[#06262c] px-3 text-sm font-semibold xl:text-base">
                      <Icon aria-hidden="true" size={17} className={`shrink-0 ${block.accent}`} />
                      {title}
                    </span>
                    <Windows level={level} side={1} />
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

const LATTICE = "bg-[repeating-linear-gradient(45deg,transparent_0_5px,rgb(227_197_138/0.9)_5px_6px),repeating-linear-gradient(-45deg,transparent_0_5px,rgb(227_197_138/0.9)_5px_6px)]";

/**
 * A tower crane standing behind the building: its mast rises past the roof on the right, and its jib reaches back over
 * the tower to the trolley the crown hangs from. The jib's top edge is the top of the box it is drawn in.
 */
function Crane() {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 -bottom-10">
      {/* The jib, from over the roof out past the mast, and the trolley the rope runs from. */}
      <span className={`absolute left-[44%] -right-12 top-0 h-2 border-y border-[#e3c58a] ${LATTICE}`} />
      <span className="absolute left-[calc(82%-3px)] top-2 h-1.5 w-3 -translate-x-1/2 bg-[#e3c58a]" />
      {/* The counterweight on the short arm. */}
      <span className="absolute -right-12 top-2 h-3 w-5 rounded-[1px] bg-[#7d6a4a]" />
      {/* The operator's cab, just under the jib. */}
      <span className="absolute -right-[1.1rem] top-2 h-3 w-3.5 rounded-[2px] border border-[#e3c58a] bg-[#06262c] shadow-[inset_0_0_0_2px_rgb(255_201_92/0.5)]" />
      {/* The peak and its ties down to both arms. */}
      <span className="absolute -right-[0.86rem] -top-6 h-6 w-3 bg-[#e3c58a] [clip-path:polygon(50%_0,100%_100%,0_100%)]" />
      <svg className="absolute left-[44%] -right-[0.49rem] -top-6 h-6 overflow-visible" viewBox="0 0 100 10" preserveAspectRatio="none">
        <line x1="0" y1="10" x2="100" y2="0" stroke="#e3c58a" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      </svg>
      <svg className="absolute -right-12 -top-6 h-6 w-[2.51rem] overflow-visible" viewBox="0 0 100 10" preserveAspectRatio="none">
        <line x1="0" y1="0" x2="100" y2="10" stroke="#e3c58a" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      </svg>
      {/* The mast, down behind the building. */}
      <span className={`absolute -right-[0.8rem] top-2 bottom-0 w-2.5 border-x border-[#e3c58a] ${LATTICE}`} />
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
