import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Check, LockKeyhole, QrCode, ShieldCheck } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import api from '../services/api.js';

export default function GatePass({ approvedDispatch, completedDispatch, onCompleted }) {
  const { sosId } = useParams();
  const [searchParams] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [localResult, setLocalResult] = useState(null);
  const [error, setError] = useState('');
  const dispatch = approvedDispatch?.sosId === sosId && approvedDispatch.status === 'DISPATCH_READY'
    ? approvedDispatch
    : null;
  const completed = completedDispatch?.sosId === sosId ? completedDispatch : localResult;
  const gatePassCode = dispatch?.gatePassCode || searchParams.get('code') || '';

  async function completePickup() {
    if (!gatePassCode) return setError('The gate-pass code is missing. Open the QR pass from the buyer approval screen.');
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post(`/sos/${sosId}/complete`, { gatePassCode });
      setLocalResult(data);
      onCompleted?.(data);
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Could not complete this pickup.');
    } finally {
      setBusy(false);
    }
  }

  if (completed) {
    return (
      <section className="mx-auto max-w-2xl rounded-2xl border border-[#dce4d2] bg-white p-6 text-center shadow-[0_8px_32px_rgba(25,39,32,0.04)] sm:p-10">
        <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-[#edf4e4] text-[#58743a]"><Check size={25} /></span>
        <p className="mt-5 text-xs font-bold uppercase tracking-[0.18em] text-[#71805a]">Pickup recorded</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight">Gate pass completed</h1>
        <p className="mt-3 text-sm text-[#738079]">{completed.inventoryItem?.normalizedCode || 'The part'} was checked out. Supplier stock now shows {completed.inventoryItem?.qty ?? 0} remaining.</p>
        <Link to="/" className="mt-6 inline-flex rounded-xl bg-[#182426] px-5 py-3 text-sm font-bold text-white">Back to SOS Radar</Link>
      </section>
    );
  }

  if (!gatePassCode) {
    return (
      <section className="mx-auto max-w-2xl rounded-2xl border border-[#e4e6de] bg-white p-8 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-xl bg-[#f1f4eb] text-[#71854e]"><LockKeyhole size={21} /></span>
        <h1 className="mt-5 text-xl font-bold">Gate pass not ready</h1>
        <p className="mt-2 text-sm leading-6 text-[#829088]">Supplier approval unlocks the digital gate pass and contact details.</p>
        <Link to="/" className="mt-5 inline-flex text-sm font-bold text-[#536b36] underline">Return to SOS Radar</Link>
      </section>
    );
  }

  const passUrl = `${window.location.origin}/gate-pass/${encodeURIComponent(sosId)}?code=${encodeURIComponent(gatePassCode)}`;

  return (
    <section className="mx-auto max-w-4xl">
      <div className="mb-7">
        <p className="mb-3 text-xs font-bold uppercase tracking-[0.18em] text-[#71805a]">Dispatch ready</p>
        <h1 className="text-3xl font-bold tracking-tight">Digital gate pass</h1>
        <p className="mt-2 text-sm text-[#738079]">Show this QR at factory security. Scanning opens the pickup confirmation.</p>
      </div>

      <div className="grid gap-5 md:grid-cols-[0.8fr_1.2fr]">
        <div className="rounded-2xl border border-[#e4e6de] bg-white p-6 text-center shadow-[0_8px_32px_rgba(25,39,32,0.04)]">
          <span className="mx-auto grid size-10 place-items-center rounded-xl bg-[#f1f4eb] text-[#71854e]"><QrCode size={19} /></span>
          <div className="mx-auto mt-5 grid w-fit place-items-center rounded-2xl border border-[#edf0e9] bg-white p-4">
            <QRCodeSVG value={passUrl} size={210} level="M" marginSize={2} title="SpareRadar digital factory gate pass" />
          </div>
          <p className="mt-4 text-xs font-semibold text-[#52683b]">One-time pickup code · SOS {sosId.slice(-6).toUpperCase()}</p>
          <p className="mt-2 text-[10px] leading-4 text-[#929d95]">Keep the QR pass within the active pickup handoff.</p>
        </div>

        <div className="rounded-2xl border border-[#e4e6de] bg-white p-6 shadow-[0_8px_32px_rgba(25,39,32,0.04)]">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-[#71805a]"><ShieldCheck size={15} /> Supplier verification</div>
          {dispatch ? (
            <>
              <h2 className="mt-4 text-xl font-bold">{dispatch.supplier?.name || 'Verified supplier'}</h2>
              <p className="mt-1 text-sm text-[#738079]">{dispatch.supplier?.zone}{dispatch.supplier?.plotNo ? ` · Plot ${dispatch.supplier.plotNo}` : ''}</p>
              {dispatch.supplier?.phone && <a className="mt-3 inline-block text-sm font-semibold text-[#536b36] underline" href={`tel:${dispatch.supplier.phone}`}>{dispatch.supplier.phone}</a>}
              {dispatch.verificationPhotoUrl && <img className="mt-5 max-h-56 w-full rounded-xl border border-[#e7e9e2] object-contain" src={dispatch.verificationPhotoUrl} alt="Supplier photo confirming the physical spare part" />}
            </>
          ) : (
            <div className="mt-4 rounded-xl bg-[#f7f8f4] px-4 py-3 text-sm text-[#738079]">Gate-pass code scanned. Confirm the pickup to complete the handoff.</div>
          )}

          {error && <p role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
          <button type="button" disabled={busy} onClick={completePickup} className="mt-6 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#182426] px-5 text-sm font-bold text-white transition hover:bg-[#27383a] disabled:cursor-wait disabled:opacity-60">
            {busy ? 'Verifying gate pass…' : 'Confirm pickup'} <Check size={16} />
          </button>
          <p className="mt-3 flex items-center gap-2 text-[10px] leading-4 text-[#929d95]"><LockKeyhole size={12} /> Confirmation requires the matching one-time code and available supplier stock.</p>
        </div>
      </div>
    </section>
  );
}
