import { useState } from 'react';
import { Activity, Check, ShieldCheck, UploadCloud } from 'lucide-react';
import api from '../services/api.js';

const MAX_PHOTO_SIZE = 5 * 1024 * 1024;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function IncomingRequest({ request, activeFactory, onDismiss }) {
  const [photo, setPhoto] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function selectPhoto(event) {
    const candidate = event.target.files?.[0] || null;
    setError('');
    if (!candidate) return setPhoto(null);
    if (!IMAGE_TYPES.has(candidate.type)) {
      setPhoto(null);
      setError('Choose a JPG, PNG, or WEBP photo.');
      event.target.value = '';
      return;
    }
    if (candidate.size > MAX_PHOTO_SIZE) {
      setPhoto(null);
      setError('Photo must be 5MB or smaller.');
      event.target.value = '';
      return;
    }
    setPhoto(candidate);
  }

  async function approve(event) {
    event.preventDefault();
    if (!photo || !activeFactory?.id) return setError('Select a verification photo and active supplier factory.');
    setBusy(true);
    setError('');
    const form = new FormData();
    form.append('file', photo);
    form.append('supplierId', activeFactory.id);
    try {
      await api.post(`/sos/${request.sosId}/approve`, form, { timeout: 120000 });
      onDismiss(request.sosId);
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Could not approve this request.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="rounded-2xl border border-[#dfe5d7] bg-white p-5 shadow-[0_8px_32px_rgba(25,39,32,0.04)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="rounded-full bg-[#fff0e8] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[#a95539]">Supplier action needed</span>
          <h2 className="mt-3 text-lg font-bold">{request.item?.normalizedCode || request.partQuery}</h2>
          <p className="mt-1 text-sm text-[#718079]">{request.item?.category || 'Emergency spare part'}{request.item?.brand ? ` · ${request.item.brand}` : ''}</p>
        </div>
        <div className="rounded-lg bg-[#f6f8f2] px-3 py-2 text-right text-xs text-[#67766c]">
          <span className="block font-semibold">{request.requesterLabel}</span>
          <span className="mt-1 block">{request.requesterZone}</span>
        </div>
      </div>
      <p className="mt-4 text-xs leading-5 text-[#859088]">Your shareable listing has been requested. Confirm the physical part with a quick photo to unlock the dispatch handoff.</p>
      {error && <p role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      <form onSubmit={approve} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-2 rounded-xl border border-dashed border-[#d8dfd0] px-3 text-xs font-semibold text-[#66746c] hover:bg-[#fafbf8]">
          <UploadCloud size={15} />
          <span className="truncate">{photo?.name || 'Add physical part photo (max 5MB)'}</span>
          <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" onChange={selectPhoto} />
        </label>
        <button disabled={!photo || busy} type="submit" className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#182426] px-5 text-xs font-bold text-white transition hover:bg-[#27383a] disabled:cursor-not-allowed disabled:opacity-50">
          {busy ? 'Approving…' : <>Approve dispatch <Check size={15} /></>}
        </button>
      </form>
    </article>
  );
}

export default function ActiveRequests({ activeFactory, incomingRequests = [], onDismissIncoming }) {
  return (
    <section className="max-w-4xl">
      <p className="mb-3 text-xs font-bold uppercase tracking-[0.18em] text-[#71805a]">Dispatch activity</p>
      <h1 className="text-3xl font-bold tracking-tight">Active Requests</h1>
      <p className="mt-3 text-sm leading-6 text-[#738079]">Track SOS requests and supplier approvals for {activeFactory?.displayName || 'your active factory'}.</p>

      {incomingRequests.length > 0 ? (
        <div className="mt-8 space-y-4">
          {incomingRequests.map((request) => <IncomingRequest key={request.sosId} request={request} activeFactory={activeFactory} onDismiss={onDismissIncoming} />)}
        </div>
      ) : (
        <div className="mt-8 rounded-2xl border border-[#e4e6de] bg-white p-8 text-center">
          <span className="mx-auto grid size-12 place-items-center rounded-xl bg-[#f1f4eb] text-[#71854e]"><Activity size={22} /></span>
          <h2 className="mt-5 text-base font-bold">No active requests</h2>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-[#829088]">New emergency requests and supplier responses will appear here while this factory is connected.</p>
          <p className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#f6f8f2] px-3 py-2 text-[11px] font-semibold text-[#63734b]"><ShieldCheck size={14} /> Supplier details unlock after approval</p>
        </div>
      )}
    </section>
  );
}
