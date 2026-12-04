"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconCoach, IconPlan, IconProfile, IconToday } from "./icons";

const ITEMS = [
  { href: "/today", label: "Сьогодні", Icon: IconToday },
  { href: "/plan", label: "План", Icon: IconPlan },
  { href: "/coach", label: "Тренер", Icon: IconCoach },
  { href: "/profile", label: "Профіль", Icon: IconProfile },
];

export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-10 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <ul
        className="mx-auto grid max-w-md grid-cols-4 gap-1 rounded-2xl border border-border p-1.5 shadow-card backdrop-blur-xl"
        style={{ background: "var(--nav-bg)" }}
      >
        {ITEMS.map(({ href, label, Icon }) => {
          const active =
            pathname === href || pathname.startsWith(`${href}/`) || (href === "/today" && pathname.startsWith("/log")) || (href === "/profile" && pathname.startsWith("/settings"));
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center gap-0.5 rounded-xl py-2 text-[10px] font-bold tracking-wider uppercase transition ${
                  active ? "bg-accent text-accent-text" : "text-muted"
                }`}
              >
                <Icon width={22} height={22} />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
