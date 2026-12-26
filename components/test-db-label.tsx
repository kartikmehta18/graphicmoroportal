/** Shown on every page while TEST_DB is on, so test and real data are never confused. */
export function TestDbLabel() {
  if (process.env.NEXT_PUBLIC_TEST_DB_LABEL !== "1") return null;
  return <div role="note" className="pointer-events-none fixed left-1/2 top-0 z-[100] -translate-x-1/2 rounded-b-md bg-[#facc15] px-2.5 py-0.5 text-[11px] font-semibold leading-4 text-black">Test database</div>;
}
