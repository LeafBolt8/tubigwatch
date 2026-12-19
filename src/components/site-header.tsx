'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const NAV_ITEMS = [
  {
    href: '/',
    label: 'Dashboard',
    match: (pathname: string) => pathname === '/',
  },
  {
    href: '/map',
    label: 'Map',
    match: (pathname: string) => pathname === '/map' || pathname.startsWith('/map/'),
  },
  {
    href: '/cities',
    label: 'Cities',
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
        sizes="(min-width: 640px) 340px, 250px"
        className="h-10 w-auto object-contain min-[360px]:h-12 sm:h-16 md:h-[70px]"
      />
    </Link>
  );

  return (
    <header
      data-site-header
      className="mb-8 rounded-2xl border border-slate-100 bg-white p-6 shadow-xl md:p-8"
    >
      <div className="flex flex-col justify-between gap-6 border-b border-slate-200 pb-6 xl:flex-row xl:items-start">
        <div data-site-brand className="flex flex-col">
          {isHome ? <h1 className="m-0 flex">{brand}</h1> : brand}
          <p className="mt-2 text-xl text-zinc-600">Metro Manila water service advisories</p>
        </div>

        <nav
          aria-label="Primary"
          className="flex w-fit max-w-full flex-wrap gap-1 rounded-lg bg-slate-200/60 p-1"
        >
          {NAV_ITEMS.map((item) => {
            const active = item.match(pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                data-nav-item={item.label}
                aria-current={active ? 'page' : undefined}
                className={`inline-flex min-h-11 min-w-11 items-center justify-center whitespace-nowrap rounded-lg px-3 py-2.5 text-base font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 sm:px-5 ${
                  active
                    ? 'bg-white text-zinc-900 shadow-sm'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
