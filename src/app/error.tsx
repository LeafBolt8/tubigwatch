'use client';

import Link from 'next/link';
import { Home, RefreshCw } from 'lucide-react';

type ErrorBoundaryProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

export default function ErrorBoundary({ reset }: ErrorBoundaryProps) {
  return (
    <main className="mx-4 my-12 flex min-h-[70vh] items-center justify-center px-4 text-zinc-900">
      <div
        role="alert"
        className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm md:p-10"
      >
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 md:text-4xl">
          Something went wrong
        </h1>
        <p className="mx-auto mt-3 max-w-md text-lg leading-relaxed text-zinc-600">
          We could not load this page right now. Try again, or return to the dashboard for the
          latest advisories.
        </p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row sm:flex-wrap">
          <button
            type="button"
            onClick={reset}
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-base font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
          >
            <RefreshCw className="h-5 w-5" aria-hidden="true" /> Try again
          </button>
          <Link
            href="/"
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-base font-semibold text-slate-900 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
          >
            <Home className="h-5 w-5" aria-hidden="true" /> Back to Dashboard
          </Link>
        </div>
      </div>
    </main>
  );
}
