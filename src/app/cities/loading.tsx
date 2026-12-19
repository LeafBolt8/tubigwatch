import SiteHeader from '@/components/site-header';
import { PAGE_CONTAINER } from '@/components/site-shell';

export default function CitiesLoading() {
  return (
    <main className={PAGE_CONTAINER}>
      <SiteHeader />

      <div className="mb-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:p-8">
        <div className="h-8 w-40 animate-pulse motion-reduce:animate-none rounded bg-slate-200" />
        <div className="mt-4 h-4 w-full max-w-xl animate-pulse motion-reduce:animate-none rounded bg-slate-100" />
        <div className="mt-2 h-4 w-2/3 max-w-md animate-pulse motion-reduce:animate-none rounded bg-slate-100" />
        <p role="status" className="mt-4 text-sm font-medium text-zinc-600">
          Loading city directory…
        </p>
      </div>

      <ul className="space-y-3">
        {Array.from({ length: 5 }).map((_, index) => (
          <li key={index} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="w-full">
                <div className="h-5 w-40 animate-pulse motion-reduce:animate-none rounded bg-slate-200" />
                <div className="mt-2 h-3 w-56 animate-pulse motion-reduce:animate-none rounded bg-slate-100" />
              </div>
              <div className="h-7 w-20 shrink-0 animate-pulse motion-reduce:animate-none rounded-full bg-slate-100" />
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
