import { useEffect, useMemo, useState } from 'react';
import { CircleMarker, MapContainer, Popup, TileLayer } from 'react-leaflet';
import { ArrowUpRight, Clock3, MapPinned, Search, ShieldCheck, X } from 'lucide-react';
import api from '../services/api.js';

const MAX_PHOTO_SIZE = 5 * 1024 * 1024;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const NAGPUR_CENTER = [21.145, 79.088];

function getErrorMessage(error) {
  return error.response?.data?.error || 'Could not search the local network. Try again.';
}

function coordinates(location) {
  const pair = location?.coordinates;
  if (!Array.isArray(pair) || pair.length !== 2) return null;
  const [longitude, latitude] = pair.map(Number);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return [latitude, longitude];
}

export default function SOSRadar({ activeFactory }) {
  const [partQuery, setPartQuery] = useState('');
  const [partPhoto, setPartPhoto] = useState(null);
  const [matches, setMatches] = useState(null);
  const [onlyVerifiedNew, setOnlyVerifiedNew] = useState(false);
  const [searchDetails, setSearchDetails] = useState(null);
  const [searching, setSearching] = useState(false);
  const [requestingItemId, setRequestingItemId] = useState('');
  const [requestedSosId, setRequestedSosId] = useState('');
  const [sosStartedAt, setSosStartedAt] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const requesterPosition = useMemo(() => coordinates(activeFactory?.location), [activeFactory]);

  useEffect(() => {
    setMatches(null);
    setSearchDetails(null);
    setError('');
  }, [activeFactory?.id]);

  useEffect(() => {
    if (!sosStartedAt) return undefined;
    const updateElapsed = () => setElapsedSeconds(Math.floor((Date.now() - sosStartedAt) / 1000));
    updateElapsed();
    const timer = window.setInterval(updateElapsed, 1000);
    return () => window.clearInterval(timer);
  }, [sosStartedAt]);

  function choosePhoto(event) {
    const file = event.target.files?.[0] || null;
    setError('');
    setNotice('');
    if (!file) return setPartPhoto(null);
    if (!IMAGE_TYPES.has(file.type)) {
      setPartPhoto(null);
      setError('Choose a JPG, PNG, or WEBP photo.');
      event.target.value = '';
      return;
    }
    if (file.size > MAX_PHOTO_SIZE) {
      setPartPhoto(null);
      setError('Photo must be 5MB or smaller.');
      event.target.value = '';
      return;
    }
    setPartPhoto(file);
  }

  async function search(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    if (!activeFactory?.id) return setError('Select an active factory before starting an SOS.');
    if (partQuery.trim().length < 2 && !partPhoto) return setError('Enter at least two characters or add a part photo.');

    setSearching(true);
    try {
      let response;
      if (partPhoto) {
        const form = new FormData();
        form.append('file', partPhoto);
        form.append('requesterId', activeFactory.id);
        if (onlyVerifiedNew) form.append('onlyVerifiedNew', 'true');
        if (partQuery.trim()) form.append('partQuery', partQuery.trim());
        response = await api.post('/sos/search', form, { timeout: 120000 });
      } else {
        response = await api.post('/sos/search', {
          requesterId: activeFactory.id,
          partQuery: partQuery.trim(),
          onlyVerifiedNew,
        });
      }
      setMatches(response.data.matches || []);
      setSearchDetails(response.data);
      setSosStartedAt(Date.now());
      setElapsedSeconds(0);
      setRequestedSosId('');
      if ((response.data.matches || []).length === 0) {
        setNotice('No listed shareable stock matched. Nearby-unit broadcast arrives in the next step.');
      }
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSearching(false);
    }
  }

  const visibleMatches = onlyVerifiedNew
    ? (matches || []).filter((match) => match.condition === 'NEW_SEALED' && match.hasPapers === true)
    : matches || [];

  async function requestMatch(match) {
    if (!searchDetails?.sosId || !activeFactory?.id) return;
    setRequestingItemId(match.inventoryItemId);
    setError('');
    setNotice('');
    try {
      const { data } = await api.post(`/sos/${searchDetails.sosId}/request`, {
        requesterId: activeFactory.id,
        supplierId: match.supplierId,
        inventoryItemId: match.inventoryItemId,
      });
      setRequestedSosId(data.sosId);
      setNotice('Request sent. Supplier contact stays masked while they review it.');
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setRequestingItemId('');
    }
  }

  return (
    <section>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.18em] text-[#71805a]">Emergency dispatch</p>
          <h1 className="max-w-2xl text-3xl font-bold tracking-tight text-[#172325] sm:text-4xl">
            Get the line moving again.
          </h1>
          <p className="mt-3 max-w-xl text-sm leading-6 text-[#738079]">
            Find an emergency spare nearby or alert the local factory network.
            {activeFactory ? ` Searching from ${activeFactory.displayName}.` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {searchDetails && <div className="rounded-xl border border-[#eadfca] bg-[#faf5e9] px-3 py-2 text-right"><span className="block text-[9px] font-bold uppercase tracking-[0.12em] text-[#9a8051]">Estimated downtime loss</span><span className="mt-1 block text-xs font-bold tabular-nums text-[#715a32]">₹{Math.floor((50_000 * elapsedSeconds) / 3600).toLocaleString('en-IN')}–₹{Math.floor((500_000 * elapsedSeconds) / 3600).toLocaleString('en-IN')} <span className="font-medium">· {Math.floor(elapsedSeconds / 60)}m</span></span></div>}
          <div className="flex items-center gap-2 rounded-full border border-[#dce4d2] bg-[#edf4e4] px-3 py-2 text-xs font-semibold text-[#4a6428]"><MapPinned size={15} /> Hingna · Butibori · MIHAN</div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[0.82fr_1.18fr]">
        <div className="rounded-2xl border border-[#e4e6de] bg-white p-5 shadow-[0_8px_32px_rgba(25,39,32,0.04)] sm:p-7">
          <div className="mb-6 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold">What part stopped production?</h2>
              <p className="mt-1 text-xs text-[#829088]">Search a part number or identify one from a photo.</p>
            </div>
            <span className="rounded-lg bg-[#f1f4eb] p-2 text-[#71854e]"><Search size={18} /></span>
          </div>

          <form onSubmit={search}>
            <label htmlFor="part-query" className="mb-2 block text-xs font-semibold text-[#59675f]">Part or component</label>
            <input
              id="part-query"
              type="text"
              value={partQuery}
              onChange={(event) => setPartQuery(event.target.value.slice(0, 100))}
              placeholder="e.g. 6205 bearing, proximity sensor…"
              className="min-h-12 w-full rounded-xl border border-[#dfe3da] bg-[#fafbf8] px-4 text-sm outline-none transition placeholder:text-[#a4ada6] focus:border-[#869f5d] focus:ring-4 focus:ring-[#869f5d]/10"
              maxLength={100}
            />
            <div className="mt-3 flex min-h-10 items-center gap-3">
              <label className="cursor-pointer rounded-lg border border-dashed border-[#d9dfd2] px-3 py-2 text-xs font-semibold text-[#718079] hover:bg-[#f8faf5]">
                Add part photo
                <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" onChange={choosePhoto} />
              </label>
              {partPhoto && <span className="min-w-0 flex-1 truncate text-xs text-[#66746c]">{partPhoto.name}</span>}
              {partPhoto && <button type="button" aria-label="Remove selected photo" onClick={() => setPartPhoto(null)} className="rounded-md p-1 text-[#77847b] hover:bg-[#f1f3ed]"><X size={15} /></button>}
            </div>
            <button disabled={searching} type="submit" className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#c9ef58] px-5 text-sm font-bold text-[#24321e] transition hover:bg-[#bce64a] disabled:cursor-wait disabled:opacity-60">
              {searching ? 'Searching nearby stock…' : <>Start SOS <ArrowUpRight size={17} /></>}
            </button>
          </form>

          {error && <p role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
          {notice && <p role="status" className="mt-4 rounded-xl border border-[#dce4d2] bg-[#f6f8f2] px-4 py-3 text-sm text-[#52683b]">{notice}</p>}

          {searchDetails && (
            <div className="mt-6 border-t border-[#edf0e9] pt-5">
              <div className="mb-3 flex items-center justify-between gap-3">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#89958d]">Ranked matches</p>
                <span className="rounded-full bg-[#f2f5ec] px-2.5 py-1 text-[10px] font-bold text-[#637a42]">{visibleMatches.length} nearby</span>
              </div>
              <label className="mb-3 flex cursor-pointer items-center gap-2 rounded-lg bg-[#f7f8f4] px-3 py-2 text-[11px] font-semibold text-[#52683b]">
                <input
                  type="checkbox"
                  checked={onlyVerifiedNew}
                  onChange={(event) => setOnlyVerifiedNew(event.target.checked)}
                  className="size-4 accent-[#6c923d]"
                />
                Only Verified New Parts with Papers
              </label>
              <div className="max-h-[390px] space-y-3 overflow-y-auto pr-1">
                {visibleMatches.map((match, index) => {
                  const verifiedNew = match.condition !== 'USED_SURPLUS' && match.hasPapers !== false;
                  return (
                  <article key={`${match.inventoryItemId}-${index}`} className="rounded-xl border border-[#e7e9e2] p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#25352a]">{match.normalizedCode}</p>
                        <p className="mt-1 text-xs text-[#68766e]">{match.category}{match.brand ? ` · ${match.brand}` : ''}</p>
                        <p className="mt-2 text-[10px] font-semibold uppercase tracking-[0.1em] text-[#929d95]">{match.supplierLabel} · {match.zone}</p>
                        <span className={`mt-2 inline-flex rounded-full px-2.5 py-1 text-[9px] font-extrabold tracking-[0.08em] ${verifiedNew ? 'bg-[#e8f3dc] text-[#45672b]' : 'bg-[#fff0e7] text-[#a7432c]'}`}>
                          {verifiedNew ? 'NEW + PAPERS' : 'USED / NO PAPERS — HIGH RISK'}
                        </span>
                      </div>
                      <span className="shrink-0 rounded-lg bg-[#edf4e4] px-2.5 py-1.5 text-xs font-bold text-[#4a6428]">{match.etaMinutes} min</span>
                    </div>
                    <div className="mt-4 flex items-center justify-between border-t border-[#f0f1ed] pt-3 text-[11px] text-[#7d8981]">
                      <span className="flex items-center gap-1.5"><Clock3 size={13} /> {match.distanceKm} km · Bike ETA</span>
                      <span>{match.qty} in stock{Number.isFinite(match.priceEstimate) ? ` · ₹${match.priceEstimate}` : ''}</span>
                    </div>
                    <button
                      type="button"
                      disabled={Boolean(requestingItemId) || requestedSosId === searchDetails?.sosId}
                      onClick={() => requestMatch(match)}
                      className="mt-3 min-h-9 w-full rounded-lg border border-[#dfe5d7] text-xs font-bold text-[#536b36] transition hover:bg-[#f6f8f2] disabled:cursor-not-allowed disabled:opacity-55"
                    >
                      {requestingItemId === match.inventoryItemId ? 'Sending request…' : requestedSosId === searchDetails?.sosId ? 'Request pending supplier approval' : 'Request this part'}
                    </button>
                  </article>
                  );
                })}
                {visibleMatches.length === 0 && <p className="rounded-lg bg-[#f7f8f4] px-3 py-4 text-xs text-[#76827b]">No verified new parts with papers matched this search.</p>}
              </div>
              {matches?.length > 0 && <p className="mt-3 flex items-center gap-2 text-[10px] leading-4 text-[#8a958d]"><ShieldCheck size={13} /> Supplier contact details remain masked until dispatch approval.</p>}
            </div>
          )}
        </div>

        <div className="overflow-hidden rounded-2xl border border-[#e4e6de] bg-white shadow-[0_8px_32px_rgba(25,39,32,0.04)]">
          <div className="flex items-center justify-between border-b border-[#edf0e9] px-5 py-4 sm:px-6">
            <div>
              <h2 className="text-sm font-bold">Live local map</h2>
              <p className="mt-1 text-[11px] text-[#829088]">Shareable stock within 25 km · ranked by bike ETA</p>
            </div>
            <span className="flex items-center gap-1.5 rounded-full bg-[#f2f5ec] px-2.5 py-1 text-[10px] font-bold text-[#637a42]"><span className="size-1.5 rounded-full bg-[#89b93b]" /> Radar ready</span>
          </div>
          <div className="h-[410px] w-full bg-[#edf0e9] sm:h-[540px]">
            <MapContainer key={activeFactory?.id || 'nagpur'} center={requesterPosition || NAGPUR_CENTER} zoom={11} scrollWheelZoom={false} className="h-full w-full">
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              {requesterPosition && (
                <CircleMarker center={requesterPosition} radius={9} pathOptions={{ color: '#20311d', weight: 3, fillColor: '#c9ef58', fillOpacity: 1 }}>
                  <Popup>Active factory · {activeFactory?.zone}</Popup>
                </CircleMarker>
              )}
              {visibleMatches.map((match, index) => {
                const position = coordinates(match.location);
                if (!position) return null;
                return (
                  <CircleMarker key={`${match.inventoryItemId}-${index}`} center={position} radius={7} pathOptions={{ color: '#fff', weight: 2, fillColor: '#d76542', fillOpacity: 0.95 }}>
                    <Popup>{match.supplierLabel} · {match.zone}<br />{match.normalizedCode} · {match.etaMinutes} min</Popup>
                  </CircleMarker>
                );
              })}
            </MapContainer>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-[10px] font-medium text-[#7f8b82] sm:px-6">
            <span>Approximate zone-level coordinates in demo mode.</span>
            <span className="flex items-center gap-3"><span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-[#c9ef58] ring-1 ring-[#35462e]" /> Requester</span><span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-[#d76542]" /> Shareable stock</span></span>
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        {[
          ['01', 'Search nearby', 'Rank shareable stock by travel time.'],
          ['02', 'Request a match', 'A supplier approves before contacts unlock.'],
          ['03', 'Secure handoff', 'Pick up with a digital factory gate pass.'],
        ].map(([number, title, description]) => (
          <article key={number} className="rounded-2xl border border-[#e4e6de] bg-white p-5">
            <p className="text-xs font-bold tracking-[0.16em] text-[#91a078]">{number}</p>
            <h3 className="mt-4 text-sm font-bold">{title}</h3>
            <p className="mt-1 text-xs leading-5 text-[#829088]">{description}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
