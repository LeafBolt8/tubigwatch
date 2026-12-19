import SiteHeader from '@/components/site-header';
import { PAGE_CONTAINER } from '@/components/site-shell';

export default function Loading() {
  return (
    <main className={PAGE_CONTAINER}>
      <SiteHeader />

      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 md:p-8 mb-8">
        <p role="status" className="mb-6 text-zinc-700">
          Loading water service advisories…
        </p>

        <ul className="space-y-4">
          {Array.from({ length: 3 }).map((_, index) => (
            <li key={index} className="rounded border border-zinc-200 bg-white p-4 shadow-sm">
              <div className="flex flex-col gap-2">
                <div className="h-5 w-16 bg-zinc-200 animate-pulse motion-reduce:animate-none rounded" />
                <div className="h-3 w-full bg-zinc-100 animate-pulse motion-reduce:animate-none rounded" />
                <div className="h-3 w-5/6 bg-zinc-100 animate-pulse motion-reduce:animate-none rounded" />
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                  <div className="h-3 w-10 bg-zinc-200 animate-pulse motion-reduce:animate-none rounded" />
                  <div className="h-3 w-16 bg-zinc-200 animate-pulse motion-reduce:animate-none rounded" />
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
