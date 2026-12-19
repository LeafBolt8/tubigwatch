import SiteHeader from '@/components/site-header';
import { PAGE_CONTAINER } from '@/components/site-shell';

export default function MapLoading() {
  return (
    <main className={PAGE_CONTAINER}>
      <SiteHeader />

      <div className="mb-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:p-8">
        <div className="h-10 w-56 animate-pulse motion-reduce:animate-none rounded bg-slate-200 md:h-12 md:w-72" />
        <div className="mt-3 h-5 w-64 animate-pulse motion-reduce:animate-none rounded bg-slate-100" />
        <p role="status" className="mt-4 text-sm font-medium text-zinc-600">
          Loading outage map…
        </p>
      </div>

      <div className="mb-8 space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:p-8">
        <div className="h-10 w-full animate-pulse motion-reduce:animate-none rounded-xl bg-slate-100" />
        <div className="h-10 w-full animate-pulse motion-reduce:animate-none rounded-xl bg-slate-100" />
      </div>

      <div className="h-[70vh] min-h-[600px] w-full animate-pulse motion-reduce:animate-none rounded-2xl border border-slate-200 bg-slate-100" />
    </main>
  );
}
