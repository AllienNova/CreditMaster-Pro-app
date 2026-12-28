"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MARKETPLACE_SECTIONS } from "./sections";

export default function MarketplaceNav() {
  const pathname = usePathname();
  const links = [
    { name: "Overview", href: "/marketplace" },
    ...MARKETPLACE_SECTIONS,
  ];
  return (
    <nav aria-label="Marketplace sections" className="overflow-x-auto">
      <ul className="flex gap-1 border-b border-gray-200 pb-2 dark:border-slate-700">
        {links.map(({ name, href }) => {
          const current = pathname === href;
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={current ? "page" : undefined}
                className={`inline-flex min-h-[44px] items-center whitespace-nowrap rounded-lg px-3 text-sm ${
                  current
                    ? "bg-emerald-50 font-medium text-emerald-700"
                    : "text-gray-600 hover:bg-gray-100 dark:text-slate-300 dark:hover:bg-slate-700"
                }`}
              >
                {name}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
