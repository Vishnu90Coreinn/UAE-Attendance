import { useEffect, useRef, useState } from "react";
// The legacy build also runs on the older phones staff carry.
import { GlobalWorkerOptions, getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { LoadingState } from "../../ui";

GlobalWorkerOptions.workerSrc = workerUrl;

/**
 * Draws a PDF's pages in the app. The browser's own PDF viewer cannot be used: it brings its own download button,
 * and phones do not show a PDF inside a page at all.
 */
export default function StatementViewer({ load }: { load: () => Promise<Blob> }) {
  const holder = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let cancelled = false;
    const target = holder.current;
    let task: ReturnType<typeof getDocument> | undefined;
    void (async () => {
      try {
        const data = await (await load()).arrayBuffer();
        if (cancelled) return;
        task = getDocument({ data });
        const pdf = await task.promise;
        for (let n = 1; n <= pdf.numPages && !cancelled; n++) {
          const page = await pdf.getPage(n);
          // Twice the usual size, so small figures stay sharp when a phone user zooms in.
          const viewport = page.getViewport({ scale: 2 });
          const canvas = document.createElement("canvas");
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          canvas.className = "mb-3 h-auto w-full border border-line bg-white";
          canvas.setAttribute("role", "img");
          canvas.setAttribute("aria-label", `Page ${n} of ${pdf.numPages}`);
          await page.render({ canvas, viewport }).promise;
          if (cancelled) return;
          target?.appendChild(canvas);
          setState("ready");
        }
      } catch {
        if (!cancelled) setState("error");
      }
    })();
    return () => {
      cancelled = true;
      void task?.destroy();
      target?.replaceChildren();
    };
  }, [load]);

  return (
    <div className="mt-3 max-h-[70vh] overflow-auto">
      {state === "loading" && <LoadingState label="Opening the statement..." rows={3} />}
      {state === "error" && <p role="alert" className="text-sm text-red-700">This statement could not be opened.</p>}
      <div ref={holder} />
    </div>
  );
}
