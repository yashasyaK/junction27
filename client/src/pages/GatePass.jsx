import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Check, LockKeyhole, QrCode, ShieldCheck, XCircle } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import api from '../services/api.js';

export default function GatePass({ approvedDispatch, completedDispatch, onCompleted }) {
  const { sosId } = useParams();
  const [searchParams] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [localResult, setLocalResult] = useState(null);
  const [error, setError] = useState('');
  const [passData, setPassData] = useState(null);
  const [bridgeAcknowledged, setBridgeAcknowledged] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [rejectionResult, setRejectionResult] = useState(null);
  const dispatch = approvedDispatch?.sosId === sosId && approvedDispatch.status === 'DISPATCH_READY'
    ? approvedDispatch
    : null;
  const completed = completedDispatch?.sosId === sosId ? completedDispatch : localResult;
  const gatePassCode = dispatch?.gatePassCode || searchParams.get('code') || '';
  const pass = dispatch || passData;
  const item = pass?.item;
  const bridgeRequired = item?.condition === 'USED_SURPLUS' && item.hasPapers !== true;

  useEffect(() => {
    if (dispatch || !gatePassCode) return undefined;
    let active = true;
    api.get(`/sos/${sosId}/gate-pass`, { params: { code: gatePassCode } })
      .then(({ data }) => { if (active) setPassData(data); })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.error || 'Could not load this gate pass.');
      });
    return () => { active = false; };
  }, [dispatch, gatePassCode, sosId]);

  async function completePickup() {
    if (!gatePassCode) return setError('The gate-pass code is missing. Open the QR pass from the buyer approval screen.');
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post(`/sos/${sosId}/complete`, {
        gatePassCode,
        bridgeModeAcknowledged: bridgeAcknowledged,
      });
      setLocalResult(data);
      onCompleted?.(data);
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Could not complete this pickup.');
    } finally {
      setBusy(false);
    }
  }

  async function rejectAtGate() {
    if (!gatePassCode) return setError('The gate-pass code is missing.');
    setRejecting(true);
    setError('');
    try {
      const { data } = await api.post(`/sos/${sosId}/reject-at-gate`, { gatePassCode });
      setRejectionResult(data);
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Could not reject this part at the gate.');
    } finally {
      setRejecting(false);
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

  if (rejectionResult) {
    return (
      <section className="mx-auto max-w-2xl rounded-2xl border border-rose-200 bg-white p-6 shadow-[0_8px_32px_rgba(25,39,32,0.04)] sm:p-10">
        <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-rose-50 text-rose-700"><XCircle size={25} /></span>
        <p className="mt-5 text-center text-xs font-bold uppercase tracking-[0.18em] text-rose-700">Gate rejection recorded</p>
        <h1 className="mt-2 text-center text-2xl font-bold tracking-tight">Used part rejected · supplier warning logged</h1>
        {rejectionResult.fallback ? (
          <div className="mt-6 rounded-xl border border-[#dce4d2] bg-[#f5f8ef] p-5">
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#59763b]">New sealed fallback requested</p>
            <p className="mt-2 text-lg font-bold">{rejectionResult.fallback.normalizedCode} · {rejectionResult.fallback.zone}</p>
            <p className="mt-1 text-sm text-[#68766e]">NEW + PAPERS · {rejectionResult.fallback.distanceKm} km away</p>
            <p className="mt-3 text-xs leading-5 text-[#77847b]">The closest matching sealed supplier received the fallback request. Their approval will send a new dispatch-ready notification.</p>
          </div>
        ) : (
          <p className="mt-5 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">No nearby new sealed part with papers was available. Run a fresh SOS search or contact the dealer network.</p>
        )}
        <Link to="/" className="mt-6 inline-flex w-full justify-center rounded-xl bg-[#182426] px-5 py-3 text-sm font-bold text-white">Back to SOS Radar</Link>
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
          {pass ? (
            <>
              <h2 className="mt-4 text-xl font-bold">{pass.supplier?.name || 'Verified supplier'}</h2>
              <p className="mt-1 text-sm text-[#738079]">{pass.supplier?.zone}{pass.supplier?.plotNo ? ` · Plot ${pass.supplier.plotNo}` : ''}</p>
              {pass.supplier?.phone && <a className="mt-3 inline-block text-sm font-semibold text-[#536b36] underline" href={`tel:${pass.supplier.phone}`}>{pass.supplier.phone}</a>}
              {pass.verificationPhotoUrl && <img className="mt-5 max-h-56 w-full rounded-xl border border-[#e7e9e2] object-contain" src={pass.verificationPhotoUrl} alt="Supplier photo confirming the physical spare part" />}
            </>
          ) : (
            <div className="mt-4 rounded-xl bg-[#f7f8f4] px-4 py-3 text-sm text-[#738079]">Gate-pass code scanned. Confirm the pickup to complete the handoff.</div>
          )}

          {pass?.aiInspection && (
            <div className={`mt-5 rounded-xl border px-4 py-3 ${pass.aiInspection.riskLevel === 'HIGH' ? 'border-rose-200 bg-rose-50 text-rose-900' : pass.aiInspection.riskLevel === 'MEDIUM' ? 'border-amber-200 bg-amber-50 text-amber-950' : 'border-[#dce4d2] bg-[#f3f7ec] text-[#40562c]'}`}>
              <p className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.1em]"><AlertTriangle size={15} /> Gemini visual inspection · {pass.aiInspection.riskLevel} RISK</p>
              <p className="mt-2 text-xs leading-5">{pass.aiInspection.notes}</p>
            </div>
          )}

          {bridgeRequired && (
            <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-4">
              <p className="text-xs font-extrabold uppercase tracking-[0.08em] text-rose-800">USED / NO PAPERS — HIGH RISK</p>
              <label className="mt-3 flex cursor-pointer items-start gap-3 text-xs leading-5 text-rose-950">
                <input
                  type="checkbox"
                  checked={bridgeAcknowledged}
                  onChange={(event) => setBridgeAcknowledged(event.target.checked)}
                  className="mt-0.5 size-4 shrink-0 accent-rose-700"
                />
                <span>Temporary Bridge Mode (48h OEM Replacement Queued)</span>
              </label>
              <p className="mt-2 text-[10px] leading-4 text-rose-800">Pickup remains blocked until the buyer acknowledges the temporary replacement plan.</p>
            </div>
          )}

          {error && <p role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
          {bridgeRequired && <button type="button" disabled={rejecting || busy} onClick={rejectAtGate} className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-rose-300 bg-rose-700 px-5 text-sm font-bold text-white transition hover:bg-rose-800 disabled:cursor-wait disabled:opacity-60">
            {rejecting ? 'Rejecting and finding fallback…' : <>Reject at Gate (Used / No Papers) <XCircle size={16} /></>}
          </button>}
          <button type="button" disabled={busy || rejecting || (bridgeRequired && !bridgeAcknowledged)} onClick={completePickup} className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#182426] px-5 text-sm font-bold text-white transition hover:bg-[#27383a] disabled:cursor-wait disabled:opacity-60">
            {busy ? 'Verifying gate pass…' : 'Confirm pickup'} <Check size={16} />
          </button>
          <p className="mt-3 flex items-center gap-2 text-[10px] leading-4 text-[#929d95]"><LockKeyhole size={12} /> Confirmation requires the matching one-time code and available supplier stock.</p>
        </div>
      </div>
    </section>
  );
}
