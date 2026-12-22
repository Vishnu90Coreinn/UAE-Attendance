import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Eraser } from "lucide-react";
import { cx } from "../ui";

interface SignaturePadProps {
  /** Called with the drawn signature as a PNG data URL when a stroke ends, and with null once it is cleared. */
  onChange: (png: string | null) => void;
  /** Read out for screen readers; the box itself can only be drawn on with a finger, pen or mouse. */
  label?: string;
  disabled?: boolean;
  invalid?: boolean;
}

const HEIGHT = 150;

/**
 * The drawn picture cut to its ink (with a small margin), as a PNG data URL. The whole box would print with the empty space
 * around the signature, lifting it off the line it is placed on. Falls back to the whole box when the pixels cannot be read.
 */
function trimmed(source: HTMLCanvasElement): string {
  const ctx = source.getContext("2d");
  const { width, height } = source;
  if (!ctx || width === 0 || height === 0) return source.toDataURL("image/png");
  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, width, height).data;
  } catch {
    return source.toDataURL("image/png");
  }
  let left = width, right = -1, top = height, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] === 0) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  if (right < left || bottom < top) return source.toDataURL("image/png");
  const margin = Math.round(4 * (window.devicePixelRatio || 1));
  left = Math.max(0, left - margin);
  top = Math.max(0, top - margin);
  right = Math.min(width - 1, right + margin);
  bottom = Math.min(height - 1, bottom + margin);
  const out = document.createElement("canvas");
  out.width = right - left + 1;
  out.height = bottom - top + 1;
  out.getContext("2d")?.drawImage(source, left, top, out.width, out.height, 0, 0, out.width, out.height);
  return out.toDataURL("image/png");
}

/**
 * A box to sign in with a finger, pen or mouse. The ink is drawn on a transparent canvas so the saved picture can sit on
 * the agreement's signature line. "Clear" starts again.
 */
export function SignaturePad({ onChange, label = "Signature box", disabled = false, invalid = false }: SignaturePadProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const hasInk = useRef(false);
  const [signed, setSigned] = useState(false);

  // Match the canvas's pixel size to the box, so lines are sharp on dense screens. The box can be hidden when this mounts (a
  // dialog shows its content only after it has rendered it), when it measures 0 wide; so it is measured again once it shows,
  // and before the first stroke. A drawn signature is never resized.
  const fit = useCallback(() => {
    const el = canvas.current;
    if (!el || hasInk.current || el.clientWidth === 0) return;
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(el.clientWidth * ratio);
    if (el.width === width && el.height === Math.round(HEIGHT * ratio)) return;
    el.width = width;
    el.height = Math.round(HEIGHT * ratio);
    const ctx = el.getContext("2d");
    if (ctx) {
      ctx.scale(ratio, ratio);
      ctx.lineWidth = 2.4;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#0f172a";
    }
  }, []);

  useEffect(() => {
    fit();
    const el = canvas.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const watcher = new ResizeObserver(fit);
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [fit]);

  const point = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const start = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    fit();
    drawing.current = true;
    hasInk.current = true;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const ctx = event.currentTarget.getContext("2d");
    const { x, y } = point(event);
    ctx?.beginPath();
    ctx?.moveTo(x, y);
    // A tap leaves a dot.
    ctx?.lineTo(x + 0.01, y + 0.01);
    ctx?.stroke();
    setSigned(true);
  };

  const move = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const ctx = event.currentTarget.getContext("2d");
    const { x, y } = point(event);
    ctx?.lineTo(x, y);
    ctx?.stroke();
  };

  const end = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    drawing.current = false;
    onChange(trimmed(event.currentTarget));
  };

  const clear = useCallback(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (el && ctx) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, el.width, el.height);
      ctx.restore();
    }
    hasInk.current = false;
    setSigned(false);
    onChange(null);
    fit();
  }, [onChange, fit]);

  return (
    <div>
      <div className={cx("relative overflow-hidden rounded-lg border bg-white", invalid ? "border-red-400" : "border-line")}>
        <canvas
          ref={canvas}
          role="img"
          aria-label={label}
          style={{ height: HEIGHT, touchAction: "none" }}
          className={cx("block w-full", disabled ? "cursor-not-allowed opacity-60" : "cursor-crosshair")}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
        />
        {!signed && <span aria-hidden="true" className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-ink-400">Sign here</span>}
        <span aria-hidden="true" className="pointer-events-none absolute inset-x-4 bottom-8 border-b border-dashed border-ink-200" />
      </div>
      <div className="mt-1.5 flex justify-end">
        <button type="button" onClick={clear} disabled={!signed || disabled}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-ink-700 hover:bg-ink-100 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500">
          <Eraser aria-hidden="true" size={15} />Clear signature
        </button>
      </div>
    </div>
  );
}
