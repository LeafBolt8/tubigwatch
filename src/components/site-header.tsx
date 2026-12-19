'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Building2, LayoutGrid, Map, type LucideIcon } from 'lucide-react';

const NAV_ITEMS: Array<{
  href: string;
  label: string;
  icon: LucideIcon;
  match: (pathname: string) => boolean;
}> = [
  {
    href: '/',
    label: 'Dashboard',
    icon: LayoutGrid,
    match: (pathname: string) => pathname === '/',
  },
  {
    href: '/map',
    label: 'Map',
    icon: Map,
    match: (pathname: string) => pathname === '/map' || pathname.startsWith('/map/'),
  },
  {
    href: '/cities',
    label: 'Cities',
    icon: Building2,
    match: (pathname: string) =>
      pathname === '/cities' ||
      pathname.startsWith('/cities/') ||
      pathname.startsWith('/city/') ||
      pathname.startsWith('/barangay/'),
  },
];

export default function SiteHeader() {
  const pathname = usePathname() ?? '';
  const isHome = pathname === '/';

  const brand = (
    <Link
      href="/"
      data-site-brand-link
      className="inline-flex w-fit rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
    >
      <Image
        src="/tubigwatch.png"
        alt="TubigWatch"
        width={1777}
        height={372}
        priority
        sizes="(min-width: 768px) 200px, 170px"
        className="h-8 w-auto object-contain sm:h-9 md:h-10"
      />
    </Link>
  );

  return (
    <header
      data-site-header
      className="mb-3 rounded-2xl border border-slate-100 bg-white px-4 py-2.5 shadow-xl md:mb-4 md:px-5 md:py-3"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div data-site-brand className="flex flex-col">
          {isHome ? <h1 className="m-0 flex">{brand}</h1> : brand}
          <p className="mt-0.5 text-xs leading-tight text-zinc-600 sm:text-sm">
            Metro Manila water service advisories
          </p>
        </div>

        <nav
          aria-label="Primary"
          className="flex w-fit max-w-full flex-wrap gap-1 rounded-lg bg-slate-200/60 p-1"
        >
          {NAV_ITEMS.map((item) => {
            const active = item.match(pathname);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                data-nav-item={item.label}
                aria-current={active ? 'page' : undefined}
                className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 sm:px-4 sm:text-base ${
                  active
                    ? 'bg-white text-zinc-900 shadow-sm'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
