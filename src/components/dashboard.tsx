'use client';

import type { Outage } from '@/lib/schemas/outage';
import type { SourceHealthMap } from '@/lib/schemas/source-health';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useSearchParams } from 'next/navigation';
import { ExternalLink, Info, Map as MapIcon, MapPin, Pin, Search, X } from 'lucide-react';

import EnablePush from '@/components/enable-push';
import OutageCard, { useOutageFavorites } from '@/components/outage-card';
import SourceHealthBanner from '@/components/source-health-banner';
import Image from 'next/image';
import Link from 'next/link';
import { getClosestCity } from '@/lib/utils/geo';
import { cleanBarangayName } from '@/lib/utils/barangay-name';
import { cityKey } from '@/lib/utils/barangay-geo';
import { canonicalCityLabels } from '@/lib/utils/city-canonical';
import { splitCityLabels } from '@/lib/utils/city-name';
import { syncPushSubscription } from '@/lib/utils/push-sync';
import { computeStatus } from '@/lib/utils/outage-status';
import { pinnedSummaryText } from '@/lib/utils/pinned-summary';
import { matchesDashboardSearch } from '@/lib/utils/search-match';
import { formatSnapshotStamp } from '@/lib/utils/snapshot-freshness';
import { slugify } from '@/lib/utils/slugify';

// Mounted-flag store: the relative age reads the visitor's clock, so React renders it only after
// hydration and the server markup stays deterministic.
const subscribeToNothing = () => () => {};


type StatusFilter = 'all' | 'active' | 'scheduled';
type ProviderFilter = 'all' | 'maynilad' | 'manila-water';

function statusCounts(outages: Outage[], now: Date): { active: number; scheduled: number } {
  let active = 0;
  let scheduled = 0;
  for (const o of outages) {
    const s = computeStatus(o, now);
    if (s === 'active') active++;
    else if (s === 'scheduled') scheduled++;
  }
  return { active, scheduled };
}

function primaryCityKey(outage: Outage): string {
  const firstArea = outage.affectedAreas[0];
  if (firstArea && firstArea.barangays[0]) {
    return firstArea.barangays[0].city ?? outage.city ?? 'Unknown';
  }
  return outage.city ?? 'Unknown';
}

function parseStatusFilter(raw: string | null): StatusFilter {
  return raw === 'active' || raw === 'scheduled' ? raw : 'all';
}

function parseProviderFilter(raw: string | null): ProviderFilter {
  return raw === 'maynilad' || raw === 'manila-water' ? raw : 'all';
}

function pillClasses(status: StatusFilter, value: StatusFilter): string {
  const active = status === value;
  return active
    ? 'inline-flex items-center justify-center bg-white text-zinc-900 shadow-sm rounded-lg px-2 sm:px-6 py-2.5 text-base sm:text-lg font-medium whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2'
    : 'inline-flex items-center justify-center text-zinc-600 hover:text-zinc-900 rounded-lg px-2 sm:px-6 py-2.5 text-base sm:text-lg font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2';
}

function providerPillClasses(selected: boolean, selectedText: string): string {
  const base =
    'inline-flex w-full sm:w-auto min-h-12 items-center justify-center rounded-lg px-2 sm:px-6 py-2.5 text-base sm:text-lg font-medium whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2';

  return selected
    ? `${base} bg-white ${selectedText} shadow-sm`
    : `${base} text-zinc-600 hover:text-zinc-900 transition-colors`;
}

type DashboardProps = {
  outages: Outage[];
  sourceErrors: Array<string>;
  sourceLabel?: string;
  sourceStatus?: SourceHealthMap;
  /** Server render time in ms, used for deterministic per-source staleness evaluation. */
  referenceNowMs?: number;
  /** Stored snapshot time in ms. Null when nothing was stored (fixtures, or an empty cache). */
  snapshotAt?: number | null;
  fixtures?: boolean;
};

export default function Dashboard({
  outages,
  sourceErrors,
  sourceLabel,
  sourceStatus,
  referenceNowMs,
  snapshotAt,
  fixtures = false,
}: DashboardProps) {
  const currentTime = new Date();
  const [now, setNow] = useState(currentTime);
  const mounted = useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );
  const searchParams = useSearchParams();
  const sourceParam = searchParams.get('source');
  const [searchQuery, setSearchQuery] = useState(searchParams.get('q') || '');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(parseStatusFilter(searchParams.get('status')));
  const [providerFilter, setProviderFilter] = useState<ProviderFilter>(
    parseProviderFilter(searchParams.get('provider')),
  );
  const { favorites, isFavorited, toggleFavorite, outageHasFavorite } = useOutageFavorites();
  const [showOnlyFavorites, setShowOnlyFavorites] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [userCity, setUserCity] = useState<string | null>(null);
  const [nearMeEnabled, setNearMeEnabled] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  // Read into state so "Clear filters" can drop the map hand-off even though replaceState
  // does not remount the dashboard.
  const [cityParam, setCityParam] = useState(searchParams.get('city'));
  const [barangayParam, setBarangayParam] = useState(searchParams.get('barangay'));

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  const requestLocation = () => {
    if (!('geolocation' in navigator)) return;
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const closest = getClosestCity(position.coords.latitude, position.coords.longitude);
        if (closest) setUserCity(closest);
        setNearMeEnabled(true);
        localStorage.setItem('tubigwatch_near_me', 'true');
        setIsLocating(false);
      },
      (error) => {
        console.warn('Location permission denied', error);
        setNearMeEnabled(false);
        localStorage.removeItem('tubigwatch_near_me');
        setIsLocating(false);
      },
    );
  };

  const toggleNearMe = () => {
    if (isLocating) return;
    if (nearMeEnabled) {
      setNearMeEnabled(false);
      setUserCity(null);
      localStorage.removeItem('tubigwatch_near_me');
    } else {
      requestLocation();
    }
  };

  useEffect(() => {
    const savedPref = localStorage.getItem('tubigwatch_near_me');
    if (savedPref === 'true' && 'geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const closest = getClosestCity(position.coords.latitude, position.coords.longitude);
          if (closest) {
            setUserCity(closest);
            setNearMeEnabled(true);
          }
        },
        (error) => {
          console.warn('Location permission denied', error);
          localStorage.removeItem('tubigwatch_near_me');
        },
      );
    }
  }, []);

  useEffect(() => {
    if (cityParam) {
      const timer = setTimeout(() => {
        const el = document.getElementById(`city-${encodeURIComponent(cityParam)}`);
        if (el) {
          const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
        }
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [cityParam]);

  const updateUrl = (newStatus: StatusFilter, newQuery: string, newProvider: ProviderFilter) => {
    if (typeof window === 'undefined') return;

    // Carry unrelated params (notably the `source=fixtures` dev/test switch) instead of dropping them.
    const params = new URLSearchParams(window.location.search);
    params.delete('status');
    params.delete('q');
    params.delete('provider');
    if (newStatus !== 'all') params.set('status', newStatus);
    if (newQuery.trim()) params.set('q', newQuery.trim());
    if (newProvider !== 'all') params.set('provider', newProvider);

    const queryString = params.toString();
    const newUrl = `${window.location.pathname}${queryString ? `?${queryString}` : ''}`;

    // replaceState keeps the URL in sync without a router navigation, so typing costs no requests.
    window.history.replaceState(null, '', newUrl);
  };

  const clearFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setProviderFilter('all');
    setShowOnlyFavorites(false);
    setCityParam(null);
    setBarangayParam(null);

    if (typeof window === 'undefined') return;

    // Drop the map hand-off params (city/barangay) that updateUrl deliberately preserves.
    const params = new URLSearchParams(window.location.search);
    params.delete('status');
    params.delete('q');
    params.delete('provider');
    params.delete('city');
    params.delete('barangay');
    const queryString = params.toString();
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${queryString ? `?${queryString}` : ''}`,
    );
  };

  useEffect(() => {
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      setSearchQuery(params.get('q') || '');
      setStatusFilter(parseStatusFilter(params.get('status')));
      setProviderFilter(parseProviderFilter(params.get('provider')));
      setCityParam(params.get('city'));
      setBarangayParam(params.get('barangay'));
    };

    window.addEventListener('popstate', handlePopState);

    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  useEffect(() => {
    const handleOffline = () => setIsOffline(true);
    const handleOnline = () => setIsOffline(false);

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  useEffect(() => {
    // Skip the initial mount so enabling notifications and pinning in quick succession does not
    // immediately re-post the same record. Later pin changes refresh the stored favorites.
    const syncedBefore = sessionStorage.getItem('favorites-synced');
    if (syncedBefore) {
      syncPushSubscription().catch((error) => {
        console.warn('Could not sync push favorites', error);
      });
    } else {
      sessionStorage.setItem('favorites-synced', 'true');
    }
  }, [favorites]);

  const mayniladError = sourceErrors.find((e) => e.startsWith('maynilad:'));

  const activeAndUpcoming = outages.filter((outage) => {
    const status = computeStatus(outage, now);
    return status === 'active' || status === 'scheduled' || status === 'unknown';
  });

  const filteredOutages = activeAndUpcoming.filter((outage) => {
    if (showOnlyFavorites && !outageHasFavorite(outage)) return false;

    const matchesStatus = statusFilter === 'all' || computeStatus(outage, now) === statusFilter;

    if (!matchesStatus) return false;

    const matchesProvider = providerFilter === 'all' || outage.concessionaire === providerFilter;
    if (!matchesProvider) return false;

    if (cityParam) {
      const targetCity = cityKey(cityParam);
      // Canonical labels, so a pin on "Binangonan, Rizal" also finds a row spelled "Binganonan".
      const matchesCity = outage.affectedAreas.some((area) =>
        area.barangays.some(
          (b) => b.city && canonicalCityLabels(b.city).some((label) => cityKey(label) === targetCity),
        ),
      );
      if (!matchesCity) return false;
    }

    if (barangayParam) {
      const targetBarangay = cleanBarangayName(barangayParam);
      const matchesBarangay = outage.affectedAreas.some((area) =>
        area.barangays.some((b) => cleanBarangayName(b.name) === targetBarangay),
      );
      if (!matchesBarangay) return false;
    }

    if (!searchQuery.trim()) return true;

    // One folded haystack per row: the reason plus every barangay name and city it names, so a
    // query like "las pinas" or "montalban" still finds the advisory.
    const searchFields: string[] = [outage.reason];
    for (const area of outage.affectedAreas) {
      for (const b of area.barangays) {
        if (b.city) searchFields.push(b.city);
        searchFields.push(b.name);
      }
    }

    return matchesDashboardSearch(searchQuery, searchFields);
  });

  const { active, scheduled } = statusCounts(activeAndUpcoming, now);
  const total = activeAndUpcoming.length;
  const statusUnknown = activeAndUpcoming.some((o) => computeStatus(o, now) === 'unknown');

  // The strip counts the pins the resident already has, through the same matcher the cards use.
  const pinnedOutageCount = activeAndUpcoming.filter((outage) => outageHasFavorite(outage)).length;
  const pinnedText = pinnedSummaryText(favorites.length, pinnedOutageCount);
  const snapshotStamp = formatSnapshotStamp(snapshotAt ?? null, now.getTime(), { fixtures });
  // An error with an empty outage list is an outage of the data pipeline, not a calm day.
  const dataUnavailable = sourceErrors.length > 0 && outages.length === 0;

  const groupedByCity = new Map<string, Outage[]>();
  for (const outage of filteredOutages) {
    for (const city of splitCityLabels(primaryCityKey(outage))) {
      const grouped = groupedByCity.get(city) ?? [];
      grouped.push(outage);
      groupedByCity.set(city, grouped);
    }
  }

  const sortedCities = Array.from(groupedByCity.keys()).sort((a, b) => {
    // 1. Geolocation Priority (Highest)
    if (userCity && a === userCity) return -1;
    if (userCity && b === userCity) return 1;

    // 2. Explicit City Pin
    const aIsPinnedCity = favorites.some(f => f.type === 'city' && f.name === a);
    const bIsPinnedCity = favorites.some(f => f.type === 'city' && f.name === b);
    if (aIsPinnedCity && !bIsPinnedCity) return -1;
    if (bIsPinnedCity && !aIsPinnedCity) return 1;

    // 3. Contains a Pinned Barangay
    const aHasPinnedBarangay = (groupedByCity.get(a) || []).some(o =>
      o.affectedAreas.some(area =>
        area.barangays.some(bg =>
          favorites.some(f => f.type === 'barangay' && f.name === cleanBarangayName(bg.name))
        )
      )
    );
    const bHasPinnedBarangay = (groupedByCity.get(b) || []).some(o =>
      o.affectedAreas.some(area =>
        area.barangays.some(bg =>
          favorites.some(f => f.type === 'barangay' && f.name === cleanBarangayName(bg.name))
        )
      )
    );

    if (aHasPinnedBarangay && !bHasPinnedBarangay) return -1;
    if (bHasPinnedBarangay && !aHasPinnedBarangay) return 1;

    // 4. Alphabetical Fallback
    return a.localeCompare(b);
  });

  return (
    <>
      {isOffline && (
        <div
          role="status"
          className="bg-amber-50 border border-amber-200 text-amber-900 px-4 py-3 rounded-md mb-4 text-sm font-medium"
        >
          You are currently offline. Showing cached data from {now.toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit' })}.
        </div>
      )}

      <SourceHealthBanner sourceStatus={sourceStatus} referenceNowMs={referenceNowMs} />

      {pinnedText !== null && (
        <div className="mb-8 flex flex-col gap-3 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p role="status" className="flex items-start gap-2 text-base font-semibold text-blue-900">
            <Pin className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" aria-hidden="true" />
            <span>{pinnedText}</span>
          </p>
          <button
            type="button"
            aria-pressed={showOnlyFavorites}
            onClick={() => {
              setStatusFilter('all');
              updateUrl('all', searchQuery, providerFilter);
              setShowOnlyFavorites((value) => !value);
            }}
            className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-blue-300 bg-white px-4 py-2.5 text-base font-semibold text-blue-800 transition-colors hover:bg-blue-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 sm:w-auto"
          >
            {showOnlyFavorites ? 'Show all areas' : 'Show pinned only'}
          </button>
        </div>
      )}

      <div className="bg-white rounded-2xl shadow-xl border border-slate-100 p-6 md:p-8 mb-8 flex flex-col gap-6">
        <header className="flex flex-col justify-between gap-6 border-b border-slate-200 pb-6 xl:flex-row xl:items-start">
          {/* LEFT SIDE: Branding and Metadata */}
          <div className="flex flex-col">
            <h1 className="m-0">
              <Image
                src="/tubigwatch.png"
                alt="TubigWatch"
                width={1777}
                height={372}
                priority
                sizes="(min-width: 640px) 340px, 250px"
                className="h-10 w-auto object-contain min-[360px]:h-12 sm:h-16 md:h-[70px]"
              />
            </h1>
            <p className="mt-2 text-xl text-zinc-600">Metro Manila water service advisories</p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm font-medium text-zinc-500">
              <span>
                {sourceLabel ?? (
                  <>
                    Source: Maynilad and Manila Water · Updated:{' '}
                    {snapshotStamp.kind === 'exact' ? (
                      <>
                        <time dateTime={snapshotStamp.iso}>{snapshotStamp.time}</time>
                        {mounted ? <span> ({snapshotStamp.relative})</span> : null}
                      </>
                    ) : (
                      snapshotStamp.label
                    )}
                  </>
                )}
              </span>
            </div>
          </div>

          {/* RIGHT SIDE: Actions and Status */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={isLocating}
              title={nearMeEnabled ? 'Disable Near Me' : 'Enable Near Me'}
              onClick={toggleNearMe}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 ${
                isLocating
                  ? 'cursor-not-allowed border-zinc-200 bg-zinc-100 text-zinc-400'
                  : nearMeEnabled
                    ? 'border-blue-200 bg-blue-50 text-blue-700 shadow-sm'
                    : 'border-zinc-200 bg-white text-zinc-600 shadow-sm hover:bg-zinc-50'
              }`}
            >
              <MapPin className="h-4 w-4" />
              {isLocating ? 'Locating...' : nearMeEnabled ? `Prioritizing ${userCity ?? 'Near Me'}` : 'Near Me'}
              {nearMeEnabled && !isLocating && <X className="ml-1 h-4 w-4" />}
            </button>

            <EnablePush />

            <Link
              href={sourceParam === 'fixtures' ? '/map?source=fixtures' : '/map'}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-zinc-900 text-white rounded-xl text-sm font-medium shadow-sm hover:bg-zinc-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
            >
              <MapIcon className="h-4 w-4" /> View Map
            </Link>

            <Link
              href={sourceParam === 'fixtures' ? '/cities?source=fixtures' : '/cities'}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-zinc-900 text-white rounded-xl text-sm font-medium shadow-sm hover:bg-zinc-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
            >
              Browse all cities
            </Link>
          </div>
        </header>

        {mayniladError && (
          <div className="bg-red-50 border border-red-200 text-red-800 p-4 rounded-md">
            <p className="font-bold">Data currently unavailable</p>
            <ul className="list-disc pl-5 mt-1 text-base">
              <li>{mayniladError}</li>
            </ul>
          </div>
        )}

        {statusUnknown && (
          <p className="text-sm font-medium text-zinc-600">Some outages have an unknown status.</p>
        )}

        {sourceErrors.some((e) => e.startsWith('manila-water:')) && (
          <p className="text-base font-medium text-amber-800">
            Manila Water advisories could not be fetched right now.
          </p>
        )}

        <div className="mt-6 flex flex-col gap-4">
          {/* Row 1: Search and status filters */}
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4">
                <Search className="h-6 w-6 text-zinc-400" />
              </div>
              <input
                type="text"
                className="block w-full rounded-xl border border-transparent bg-slate-50 py-3 pl-12 pr-4 text-lg leading-6 placeholder-zinc-500 transition-all focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                aria-label="Search advisories"
                placeholder="Search by city, barangay, or reason…"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  updateUrl(statusFilter, e.target.value, providerFilter);
                }}
              />
            </div>

            <div className="grid w-full grid-cols-2 gap-1 rounded-lg bg-slate-200/60 p-1 md:inline-flex md:w-auto md:flex-wrap md:items-center">
              <button
                type="button"
                // Pinned overrides the status pills; without this, All and Pinned would both look active.
                className={pillClasses(showOnlyFavorites ? 'active' : statusFilter, 'all')}
                onClick={() => {
                  setStatusFilter('all');
                  setShowOnlyFavorites(false);
                  updateUrl('all', searchQuery, providerFilter);
                }}
              >
                All <span className="ml-1.5 px-2 py-0.5 rounded-full bg-zinc-200 text-zinc-700 text-base">{total}</span>
              </button>
              <button
                type="button"
                className={pillClasses(statusFilter, 'active')}
                onClick={() => {
                  setStatusFilter('active');
                  setShowOnlyFavorites(false);
                  updateUrl('active', searchQuery, providerFilter);
                }}
              >
                <span className="w-2 h-2 rounded-full bg-red-500 mr-1.5 inline-block"></span> Active{' '}
                <span className="ml-1.5 px-2 py-0.5 rounded-full bg-red-100 text-red-700 text-base">{active}</span>
              </button>
              <button
                type="button"
                className={pillClasses(statusFilter, 'scheduled')}
                onClick={() => {
                  setStatusFilter('scheduled');
                  setShowOnlyFavorites(false);
                  updateUrl('scheduled', searchQuery, providerFilter);
                }}
              >
                <span className="w-2 h-2 rounded-full bg-amber-500 mr-1.5 inline-block"></span> Scheduled{' '}
                <span className="ml-1.5 px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 text-base">{scheduled}</span>
              </button>
              <button
                type="button"
                aria-pressed={showOnlyFavorites}
                onClick={() => {
                  setStatusFilter('all');
                  updateUrl('all', searchQuery, providerFilter);
                  setShowOnlyFavorites((value) => !value);
                }}
                className={pillClasses(showOnlyFavorites ? 'active' : 'all', 'active')}
              >
                <Pin className="w-4 h-4 mr-1.5" /> Pinned
              </button>
            </div>
          </div>

          {/* Row 2: Provider filters */}
          <div className="grid w-full grid-cols-2 gap-1 self-start rounded-lg bg-slate-200/60 p-1 sm:inline-flex sm:w-auto sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={() => {
                setProviderFilter('all');
                updateUrl(statusFilter, searchQuery, 'all');
              }}
              className={`${providerPillClasses(providerFilter === 'all', 'text-zinc-900')} col-span-2 sm:col-span-1`}
            >
              All Providers
            </button>
            <button
              type="button"
              onClick={() => {
                setProviderFilter('maynilad');
                updateUrl(statusFilter, searchQuery, 'maynilad');
              }}
              className={providerPillClasses(providerFilter === 'maynilad', 'text-blue-700')}
            >
              Maynilad
            </button>
            <button
              type="button"
              onClick={() => {
                setProviderFilter('manila-water');
                updateUrl(statusFilter, searchQuery, 'manila-water');
              }}
              className={providerPillClasses(providerFilter === 'manila-water', 'text-cyan-700')}
            >
              Manila Water
            </button>
          </div>
        </div>
      </div>

      {dataUnavailable ? (
        <div
          role="status"
          className="text-center py-16 px-8 bg-white rounded-2xl border border-slate-300 mt-6 shadow-sm"
        >
          <p className="text-zinc-900 text-2xl font-bold">Outage data is currently unavailable</p>
          <p className="text-zinc-600 mt-2 text-lg leading-relaxed">
            Live and stored advisories could not be loaded. Snapshot time unavailable.
          </p>
        </div>
      ) : filteredOutages.length === 0 && activeAndUpcoming.length === 0 ? (
        <div className="text-center py-16 px-8 bg-white rounded-2xl border border-slate-200 mt-6 shadow-sm">
          <p className="text-zinc-900 text-2xl font-bold">All clear!</p>
          <p className="text-zinc-600 mt-2 text-lg leading-relaxed">There are currently no active or scheduled water outages.</p>
          <Link
            href={sourceParam === 'fixtures' ? '/cities?source=fixtures' : '/cities'}
            className="mt-4 inline-block rounded-lg text-blue-600 font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
          >
            Browse all cities
          </Link>
        </div>
      ) : filteredOutages.length === 0 ? (
        <div className="text-center py-12 px-8 bg-white rounded-2xl border border-slate-200 mt-6 shadow-sm">
          <p className="text-zinc-500 text-lg leading-relaxed">No outages found matching your criteria.</p>
          <button
            type="button"
            onClick={clearFilters}
            className="mt-4 rounded-lg text-blue-600 font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <ul className="space-y-16">
          {sortedCities.map((city) => (
            <li key={city}>
              <h2
                id={`city-${encodeURIComponent(city)}`}
                className="bg-white text-slate-900 inline-flex items-center gap-2 px-6 py-3 rounded-2xl border border-slate-200 shadow-sm text-2xl md:text-3xl font-extrabold mb-6 scroll-mt-24 hover:border-slate-300 transition-colors"
              >
                <Link
                  href={`/city/${slugify(city)}${sourceParam === 'fixtures' ? '?source=fixtures' : ''}`}
                  title="View city details"
                  className="inline-flex items-center gap-2 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
                >
                  {city.split(',')[0]?.trim() || 'Unknown'}
                  <Info className="w-5 h-5 text-blue-600 hover:text-blue-800 transition-colors" aria-hidden="true" />
                </Link>
                <button
                  type="button"
                  aria-label={isFavorited('city', city) ? `Unpin ${city}` : `Pin ${city}`}
                  title={isFavorited('city', city) ? 'Unpin city' : 'Pin city'}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    toggleFavorite('city', city);
                  }}
                  className="rounded text-slate-400 transition-colors hover:text-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
                >
                  <Pin
                    className={`w-6 h-6 transition-colors ${
                      isFavorited('city', city)
                        ? 'fill-blue-600 text-blue-600'
                        : 'text-slate-400 hover:text-blue-600'
                    }`}
                  />
                </button>
              </h2>
              <ul className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {groupedByCity.get(city)?.map((outage) => (
                  <li key={outage.id} className="flex flex-col">
                    <OutageCard outage={outage} now={now} />
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}

      <section
        aria-labelledby="official-advisories-heading"
        className="mt-10 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:p-8"
      >
        <h2 id="official-advisories-heading" className="text-2xl font-extrabold text-slate-900">
          Official advisories &amp; hotlines
        </h2>
        <p className="mt-2 max-w-3xl text-base leading-relaxed text-zinc-600">
          Breaking plant emergencies sometimes appear first on official social channels. Check the
          concessionaire directly, especially when a source has 0 active outages here.
        </p>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <a
              href="https://www.facebook.com/MayniladWater"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg text-base font-semibold text-blue-700 underline underline-offset-2 hover:text-blue-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
            >
              Maynilad on Facebook
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
            <p className="mt-1 text-base text-zinc-700">
              Hotline:{' '}
              <a
                href="tel:1626"
                className="inline-flex min-h-11 items-center font-bold text-zinc-900 underline underline-offset-2 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
              >
                1626
              </a>
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <a
              href="https://www.facebook.com/manilawater"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg text-base font-semibold text-blue-700 underline underline-offset-2 hover:text-blue-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
            >
              Manila Water on Facebook
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
            <p className="mt-1 text-base text-zinc-700">
              Hotline:{' '}
              <a
                href="tel:1627"
                className="inline-flex min-h-11 items-center font-bold text-zinc-900 underline underline-offset-2 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
              >
                1627
              </a>
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
