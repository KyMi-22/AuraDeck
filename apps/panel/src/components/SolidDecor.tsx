/** Flat off-canvas colour blocks; GSAP-ish, no blur, no particles, no motion. Hidden on phones. */
export function SolidDecor() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 hidden overflow-hidden md:block">
      <div className="absolute -right-36 -top-16 h-64 w-64 rounded-full bg-accent" />
      <div className="absolute left-1/2 top-0 h-1 w-36 -translate-x-1/2 rounded-b-full bg-warn" />
    </div>
  );
}