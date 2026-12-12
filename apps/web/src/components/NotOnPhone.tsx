/** Shown on a phone in place of a page the user's role leaves out there. */
export function NotOnPhone() {
  return (
    <section>
      <h2 className="text-2xl font-bold text-ink-800">Open this on a computer</h2>
      <p className="mt-1 text-sm text-ink-600">This page is not shown on phones for your role.</p>
    </section>
  );
}
