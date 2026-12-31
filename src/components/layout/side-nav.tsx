import { NavLinks } from "./nav-links";

/** Desktop navigation. */
export function SideNav() {
  return (
    <nav
      aria-label="Main"
      className="sticky top-14 hidden h-[calc(100svh-3.5rem)] w-56 shrink-0 overflow-y-auto border-r p-3 md:block print:hidden"
    >
      <NavLinks />
    </nav>
  );
}
