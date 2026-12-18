import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { Compass, Home, MapPin } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Page not found · TubigWatch',
  robots: { index: false, follow: false },
};

const actionClass =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-base font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2';

export default function NotFound() {
  return (
    <main className="mx-4 my-12 flex min-h-[70vh] items-center justify-center px-4 text-zinc-900">
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm md:p-10">
        <Image
          src="/tubigwatch.png"
          alt="TubigWatch"
          width={1777}
          height={372}
          priority
          sizes="(min-width: 640px) 320px, 220px"
          className="mx-auto h-10 w-auto object-contain min-[360px]:h-12 sm:h-14"
        />
        <p className="mt-6 text-sm font-bold uppercase tracking-wider text-blue-700">404</p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900 md:text-4xl">
          Page not found
        </h1>
        <p className="mx-auto mt-3 max-w-md text-lg leading-relaxed text-zinc-600">
          This link may be old or mistyped. Return to the dashboard or browse advisories by city or
          map.
        </p>
        <nav
          aria-label="Useful links"
          className="mt-8 flex flex-col justify-center gap-3 sm:flex-row sm:flex-wrap"
        >
          <Link href="/" className={`${actionClass} bg-blue-700 text-white hover:bg-blue-800`}>
            <Home className="h-5 w-5" aria-hidden="true" /> Back to Dashboard
          </Link>
          <Link
            href="/cities"
            className={`${actionClass} border border-slate-300 bg-white text-slate-900 hover:bg-slate-50`}
          >
            <Compass className="h-5 w-5" aria-hidden="true" /> Browse Cities
          </Link>
          <Link
            href="/map"
            className={`${actionClass} border border-slate-300 bg-white text-slate-900 hover:bg-slate-50`}
          >
            <MapPin className="h-5 w-5" aria-hidden="true" /> View Map
          </Link>
        </nav>
      </div>
    </main>
  );
}
