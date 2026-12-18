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
 * A box to sign in with a finger, pen or mouse. The ink is drawn on a transparent canvas so the saved picture can sit on
 * the agreement's signature line. "Clear" starts again.
 */
export function SignaturePad({ onChange, label = "Signature box", disabled = false, invalid = false }: SignaturePadProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [signed, setSigned] = useState(false);

  // Match the canvas's pixel size to the box, so lines are sharp on dense screens.
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const ratio = window.devicePixelRatio || 1;
    el.width = Math.max(1, Math.round(el.clientWidth * ratio));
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

  const point = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const start = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    drawing.current = true;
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
    onChange(event.currentTarget.toDataURL("image/png"));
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
    setSigned(false);
    onChange(null);
  }, [onChange]);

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
