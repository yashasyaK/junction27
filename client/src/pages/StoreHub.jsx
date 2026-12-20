import { useRef, useState } from 'react';
import { Boxes, Check, FileSpreadsheet, ImagePlus, LockKeyhole, RefreshCw, UploadCloud } from 'lucide-react';
import api from '../services/api.js';

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const ACCEPTED_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

function getErrorMessage(error, fallback) {
  return error.response?.data?.error || fallback;
}

export default function StoreHub({ activeFactory }) {
  const fileInput = useRef(null);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState([]);
  const [savedItems, setSavedItems] = useState([]);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  function chooseFile(event) {
    const candidate = event.target.files?.[0] || null;
    setError('');
    setNotice('');
    setPreview([]);
    setSavedItems([]);

    if (!candidate) {
      setFile(null);
      return;
    }
    if (!ACCEPTED_TYPES.has(candidate.type)) {
      setFile(null);
      setError('Choose a JPG, PNG, WEBP, CSV, or XLSX file.');
      event.target.value = '';
      return;
    }
    if (candidate.size > MAX_FILE_SIZE) {
      setFile(null);
      setError('File must be 5MB or smaller.');
      event.target.value = '';
      return;
    }
    setFile(candidate);
  }

  async function extractInventory(event) {
    event.preventDefault();
    if (!file) return setError('Choose a file first.');
    setBusy(true);
    setError('');
    setNotice('');
    const payload = new FormData();
    payload.append('file', file);

    try {
      const { data } = await api.post('/inventory/ingest', payload, { timeout: 120000 });
      setPreview(data.items || []);
      setNotice(`${data.count || 0} inventory rows extracted. Review them before saving.`);
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Could not read this file. Try another register or spreadsheet.'));
    } finally {
      setBusy(false);
    }
  }

  async function saveInventory() {
    if (!activeFactory?.id) return setError('Select an active factory before saving inventory.');
    if (preview.length === 0) return setError('Extract and review inventory rows first.');
    setSaving(true);
    setError('');
    setNotice('');

    try {
      const { data } = await api.post('/inventory/bulk-save', {
        factoryId: activeFactory.id,
        items: preview,
      });
      setSavedItems(data.items || []);
      setPreview([]);
      setNotice(`${data.count || 0} inventory rows saved. Sharing remains off until you enable it.`);
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Could not save inventory. Please try again.'));
    } finally {
      setSaving(false);
    }
  }

  async function toggleShare(item) {
    if (!activeFactory?.id || !item?._id) return;
    setError('');
    try {
      const { data } = await api.patch(`/inventory/${item._id}/toggle-share`, {
        factoryId: activeFactory.id,
        isShareable: !item.isShareable,
      });
      setSavedItems((current) => current.map((row) => (row._id === item._id ? data.item : row)));
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Could not update sharing status.'));
    }
  }

  return (
    <section>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.18em] text-[#71805a]">Private inventory</p>
          <h1 className="text-3xl font-bold tracking-tight">Store Hub</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-[#738079]">
            Turn a handwritten register or spreadsheet into a searchable spare-parts list for {activeFactory?.displayName || 'your active factory'}.
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-[#dce4d2] bg-[#edf4e4] px-3 py-2 text-xs font-semibold text-[#4a6428]">
          <LockKeyhole size={14} /> Private by default
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[0.82fr_1.18fr]">
        <form onSubmit={extractInventory} className="rounded-2xl border border-[#e4e6de] bg-white p-5 shadow-[0_8px_32px_rgba(25,39,32,0.04)] sm:p-7">
          <div className="flex size-12 items-center justify-center rounded-xl bg-[#f1f4eb] text-[#71854e]"><UploadCloud size={22} /></div>
          <h2 className="mt-5 text-lg font-bold">Import your stock register</h2>
          <p className="mt-2 text-sm leading-6 text-[#829088]">Upload a photo or a raw spreadsheet. Gemini extracts part names, quantities, and identifiers for review.</p>

          <input
            ref={fileInput}
            className="sr-only"
            type="file"
            accept="image/jpeg,image/png,image/webp,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={chooseFile}
          />
          <button type="button" onClick={() => fileInput.current?.click()} className="mt-6 flex w-full items-center gap-3 rounded-xl border border-dashed border-[#d7ded0] bg-[#fafbf8] px-4 py-4 text-left transition hover:border-[#9bb278] hover:bg-[#f7faf2]">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-white text-[#71854e] shadow-sm">
              {file?.type.startsWith('image/') ? <ImagePlus size={18} /> : <FileSpreadsheet size={18} />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-[#34433a]">{file?.name || 'Choose a photo, CSV, or XLSX'}</span>
              <span className="mt-1 block text-xs text-[#929d95]">Maximum 5MB · Stored in memory only</span>
            </span>
            <span className="text-xs font-bold text-[#637a42]">Browse</span>
          </button>

          <button disabled={!file || busy} type="submit" className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#c9ef58] px-5 text-sm font-bold text-[#24321e] transition hover:bg-[#bce64a] disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? <><RefreshCw size={16} className="animate-spin" /> Reading inventory…</> : <>Extract inventory <UploadCloud size={16} /></>}
          </button>
          <p className="mt-4 text-[11px] leading-5 text-[#929d95]">Only JPG, PNG, WEBP, CSV, and XLSX files are accepted. Keep the original file if you need to correct an extraction.</p>
        </form>

        <div className="rounded-2xl border border-[#e4e6de] bg-white p-5 shadow-[0_8px_32px_rgba(25,39,32,0.04)] sm:p-7">
          <div className="mb-5 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold">Review extracted stock</h2>
              <p className="mt-1 text-xs text-[#829088]">Check the part details and quantity before saving.</p>
            </div>
            <span className="rounded-lg bg-[#f1f4eb] p-2 text-[#71854e]"><Boxes size={18} /></span>
          </div>

          {error && <p role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
          {notice && <p role="status" className="mb-4 rounded-xl border border-[#dce4d2] bg-[#f6f8f2] px-4 py-3 text-sm text-[#52683b]">{notice}</p>}

          {preview.length > 0 ? (
            <>
              <div className="overflow-x-auto rounded-xl border border-[#e7e9e2]">
                <table className="w-full min-w-[560px] text-left text-xs">
                  <thead className="bg-[#f7f8f4] text-[10px] uppercase tracking-[0.12em] text-[#87928a]">
                    <tr><th className="px-3 py-3">Raw name</th><th className="px-3 py-3">Normalized part</th><th className="px-3 py-3">Brand</th><th className="px-3 py-3">Qty</th></tr>
                  </thead>
                  <tbody className="divide-y divide-[#eef0eb]">
                    {preview.map((item, index) => (
                      <tr key={`${item.normalizedCode}-${index}`}>
                        <td className="px-3 py-3 font-medium text-[#59675f]">{item.rawName}</td>
                        <td className="px-3 py-3"><span className="font-bold text-[#24342a]">{item.normalizedCode}</span><span className="mt-1 block text-[10px] text-[#8b958e]">{item.category}</span></td>
                        <td className="px-3 py-3 text-[#59675f]">{item.brand || '—'}</td>
                        <td className="px-3 py-3 font-semibold text-[#34433a]">{item.qty}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button disabled={saving || !activeFactory?.id} onClick={saveInventory} type="button" className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#182426] px-5 text-sm font-bold text-white transition hover:bg-[#27383a] disabled:cursor-not-allowed disabled:opacity-50">
                {saving ? 'Saving to private inventory…' : 'Save inventory rows'} <Check size={16} />
              </button>
            </>
          ) : savedItems.length > 0 ? (
            <div className="overflow-x-auto rounded-xl border border-[#e7e9e2]">
              <table className="w-full min-w-[560px] text-left text-xs">
                <thead className="bg-[#f7f8f4] text-[10px] uppercase tracking-[0.12em] text-[#87928a]">
                  <tr><th className="px-3 py-3">Part</th><th className="px-3 py-3">Brand</th><th className="px-3 py-3">Qty</th><th className="px-3 py-3">Emergency share</th></tr>
                </thead>
                <tbody className="divide-y divide-[#eef0eb]">
                  {savedItems.map((item) => (
                    <tr key={item._id}>
                      <td className="px-3 py-3"><span className="font-bold text-[#24342a]">{item.normalizedCode}</span><span className="mt-1 block text-[10px] text-[#8b958e]">{item.rawName}</span></td>
                      <td className="px-3 py-3 text-[#59675f]">{item.brand || '—'}</td>
                      <td className="px-3 py-3 font-semibold text-[#34433a]">{item.qty}</td>
                      <td className="px-3 py-3"><button type="button" role="switch" aria-checked={item.isShareable} aria-label={`Emergency share ${item.normalizedCode}`} onClick={() => toggleShare(item)} className={`rounded-full px-3 py-1.5 text-[10px] font-bold transition ${item.isShareable ? 'bg-[#e8f3d4] text-[#4a6428]' : 'bg-[#f0f1ee] text-[#78847c]'}`}>{item.isShareable ? 'Shareable' : 'Private'}</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="border-t border-[#eef0eb] px-3 py-3 text-[10px] text-[#87928a]">Only shareable rows are eligible for emergency matching.</p>
            </div>
          ) : (
            <div className="grid min-h-56 place-items-center rounded-xl border border-dashed border-[#e0e4dc] bg-[#fafbf8] px-6 text-center">
              <div>
                <span className="mx-auto grid size-11 place-items-center rounded-xl bg-white text-[#a1ad98] shadow-sm"><FileSpreadsheet size={19} /></span>
                <p className="mt-4 text-sm font-semibold text-[#637168]">Your preview will appear here</p>
                <p className="mt-1 text-xs text-[#929d95]">Upload a register or spreadsheet to begin.</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
