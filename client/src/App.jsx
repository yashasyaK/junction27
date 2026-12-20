import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Route, Routes } from 'react-router-dom';
import { Activity, Boxes, ChevronDown, Radar, RotateCcw, Wrench, X } from 'lucide-react';
import api from './services/api.js';
import socket from './services/socket.js';
import StoreHub from './pages/StoreHub.jsx';
import ActiveRequests from './pages/ActiveRequests.jsx';
import GatePass from './pages/GatePass.jsx';

const SOSRadar = lazy(() => import('./pages/SOSRadar.jsx'));

const STORAGE_KEY = 'sparreradar.activeFactoryId';

const navigation = [
  { to: '/', label: 'SOS Radar', icon: Radar, end: true },
  { to: '/store', label: 'Store Hub', icon: Boxes },
  { to: '/requests', label: 'Active Requests', icon: Activity },
];

export default function App() {
  const [factories, setFactories] = useState([]);
  const [activeFactoryId, setActiveFactoryId] = useState(
    () => window.localStorage.getItem(STORAGE_KEY) || ''
  );
  const [factoriesLoading, setFactoriesLoading] = useState(true);
  const [factoriesError, setFactoriesError] = useState('');
  const [liveNotification, setLiveNotification] = useState(null);
  const [incomingRequests, setIncomingRequests] = useState([]);
  const [approvedDispatch, setApprovedDispatch] = useState(null);
  const [completedDispatch, setCompletedDispatch] = useState(null);
  const [resettingDemo, setResettingDemo] = useState(false);
  const [resetError, setResetError] = useState('');

  useEffect(() => {
    let mounted = true;
    api
      .get('/factories')
      .then(({ data }) => {
        if (!mounted) return;
        const availableFactories = data.factories || [];
        setFactories(availableFactories);
        setActiveFactoryId((currentId) => {
          const stillAvailable = availableFactories.some((factory) => factory.id === currentId);
          const nextId = stillAvailable ? currentId : availableFactories[0]?.id || '';
          if (nextId) window.localStorage.setItem(STORAGE_KEY, nextId);
          else window.localStorage.removeItem(STORAGE_KEY);
          return nextId;
        });
        setFactoriesError('');
      })
      .catch(() => {
        if (mounted) setFactoriesError('Factory list unavailable. Start the API and refresh.');
      })
      .finally(() => {
        if (mounted) setFactoriesLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!activeFactoryId) return undefined;

    setIncomingRequests([]);
    setApprovedDispatch(null);
    setCompletedDispatch(null);

    const showIncoming = (payload) => {
      setIncomingRequests((current) => [payload, ...current.filter((request) => request.sosId !== payload.sosId)]);
      setLiveNotification({ type: 'INCOMING_REQUEST', payload });
    };
    const showBroadcast = (payload) => setLiveNotification({ type: 'SOS_BROADCAST', payload });
    const showApproval = (payload) => {
      setApprovedDispatch(payload);
      setCompletedDispatch(null);
      setLiveNotification({ type: 'REQUEST_APPROVED', payload });
    };
    const showCompletion = (payload) => {
      setApprovedDispatch(null);
      setCompletedDispatch(payload);
      setLiveNotification({ type: 'GATE_PASS_COMPLETED', payload });
    };
    const showSocketError = (payload) => setLiveNotification({ type: 'SOCKET_ERROR', payload });

    socket.connect();
    socket.emit('JOIN_FACTORY', { factoryId: activeFactoryId });
    socket.on('INCOMING_REQUEST', showIncoming);
    socket.on('SOS_BROADCAST', showBroadcast);
    socket.on('REQUEST_APPROVED', showApproval);
    socket.on('GATE_PASS_COMPLETED', showCompletion);
    socket.on('SOCKET_ERROR', showSocketError);

    return () => {
      socket.off('INCOMING_REQUEST', showIncoming);
      socket.off('SOS_BROADCAST', showBroadcast);
      socket.off('REQUEST_APPROVED', showApproval);
      socket.off('GATE_PASS_COMPLETED', showCompletion);
      socket.off('SOCKET_ERROR', showSocketError);
      socket.disconnect();
    };
  }, [activeFactoryId]);

  function handleFactoryChange(event) {
    const nextId = event.target.value;
    setActiveFactoryId(nextId);
    if (nextId) window.localStorage.setItem(STORAGE_KEY, nextId);
    else window.localStorage.removeItem(STORAGE_KEY);
  }

  function dismissIncomingRequest(sosId) {
    setIncomingRequests((current) => current.filter((request) => request.sosId !== sosId));
    setLiveNotification((current) => current?.payload?.sosId === sosId ? null : current);
  }

  async function resetDemo() {
    if (!window.confirm('Reset the demo? This clears SOS requests and restores the 22 seeded factories and inventory rows.')) return;
    setResettingDemo(true);
    setResetError('');
    try {
      await api.post('/demo/reset');
      window.location.reload();
    } catch (error) {
      setResetError(error.response?.data?.error || 'Could not reset the demo.');
      setResettingDemo(false);
    }
  }

  const activeFactory = factories.find((factory) => factory.id === activeFactoryId);

  return (
    <div className="min-h-screen bg-[#f4f4ef] text-[#182426]">
      <header className="border-b border-white/10 bg-[#10191b] text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-5 px-5 py-4 lg:px-8">
          <Link to="/" className="flex items-center gap-3" aria-label="SpareRadar home">
            <span className="grid size-10 place-items-center rounded-xl bg-[#c9ef58] text-[#16201d]">
              <Radar size={22} strokeWidth={2.5} />
            </span>
            <span>
              <span className="block text-lg font-bold tracking-tight">SpareRadar</span>
              <span className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-[#a5b2ad]">
                Nagpur · Emergency MRO Network
              </span>
            </span>
          </Link>

          <label className="relative flex min-w-64 items-center gap-3 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2">
            <span className="grid size-8 place-items-center rounded-lg bg-white/10 text-[#c9ef58]">
              <Wrench size={16} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#9eaaa6]">
                Active factory
              </span>
              <select
                aria-label="Active factory"
                className="w-full appearance-none bg-transparent pr-5 text-sm font-semibold text-white outline-none disabled:opacity-50"
                value={activeFactoryId}
                onChange={handleFactoryChange}
                disabled={factoriesLoading || factories.length === 0}
              >
                {factoriesLoading && <option value="">Loading units…</option>}
                {!factoriesLoading && factories.length === 0 && <option value="">No units available</option>}
                {factories.map((factory) => (
                  <option className="bg-[#182426]" key={factory.id} value={factory.id}>
                    {factory.displayName} · {factory.zone}
                  </option>
                ))}
              </select>
            </span>
            <ChevronDown size={15} className="pointer-events-none absolute right-3 text-[#a5b2ad]" />
          </label>
          {import.meta.env.DEV && (
            <button
              type="button"
              onClick={resetDemo}
              disabled={resettingDemo}
              className="flex items-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-xs font-semibold text-[#b4c0b8] transition hover:border-white/20 hover:bg-white/[0.06] hover:text-white disabled:opacity-50"
              title="Restore the seeded demo dataset"
            >
              <RotateCcw size={14} className={resettingDemo ? 'animate-spin' : ''} />
              {resettingDemo ? 'Resetting…' : 'Reset Demo'}
            </button>
          )}
        </div>
      </header>

      <div className="border-b border-[#e2e4dc] bg-white">
        <nav className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-5 lg:px-8" aria-label="Main navigation">
          {navigation.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex shrink-0 items-center gap-2 border-b-2 px-4 py-4 text-sm font-semibold transition ${
                  isActive
                    ? 'border-[#405b20] text-[#273b18]'
                    : 'border-transparent text-[#7a8580] hover:text-[#273b18]'
                }`
              }
            >
              <Icon size={16} />
              {label}
            </NavLink>
          ))}
          <span className="ml-auto hidden items-center gap-2 text-xs font-medium text-[#76827b] md:flex">
            <span className="size-2 rounded-full bg-[#89b93b]" />
            {activeFactory ? `${activeFactory.zone} network` : 'Demo network'}
          </span>
        </nav>
      </div>

      <main className="mx-auto max-w-7xl px-5 py-8 lg:px-8 lg:py-10">
        {resetError && <div role="alert" className="mb-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{resetError}</div>}
        {liveNotification && (
          <aside role="status" className="mb-6 flex items-start justify-between gap-4 rounded-xl border border-[#dce4d2] bg-[#edf4e4] px-4 py-3 text-sm text-[#40562c]">
            <div>
              <p className="font-bold">{liveNotification.type === 'SOS_BROADCAST' ? 'Nearby SOS broadcast' : liveNotification.type === 'SOCKET_ERROR' ? 'Live connection notice' : liveNotification.type === 'REQUEST_APPROVED' ? 'Dispatch ready' : liveNotification.type === 'GATE_PASS_COMPLETED' ? 'Pickup completed' : 'Incoming emergency request'}</p>
              <p className="mt-1 text-xs leading-5">
                {liveNotification.type === 'SOCKET_ERROR'
                  ? liveNotification.payload.error
                  : liveNotification.type === 'GATE_PASS_COMPLETED'
                    ? `${liveNotification.payload.inventoryItem?.normalizedCode || 'Part'} · ${liveNotification.payload.inventoryItem?.qty ?? 0} remaining`
                  : `${liveNotification.payload.partQuery || 'MRO spare part'} · ${liveNotification.payload.requesterLabel || 'Nearby factory'}`}
              </p>
              {liveNotification.type === 'REQUEST_APPROVED' && (
                <Link className="mt-2 inline-block text-xs font-bold underline" to={`/gate-pass/${liveNotification.payload.sosId}`}>Open digital gate pass</Link>
              )}
            </div>
            <button type="button" onClick={() => setLiveNotification(null)} aria-label="Dismiss notification" className="rounded-lg p-1 text-[#647757] hover:bg-white/60"><X size={16} /></button>
          </aside>
        )}
        {factoriesError && (
          <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
            {factoriesError}
          </div>
        )}
        <Suspense fallback={<div className="rounded-xl border border-[#e4e6de] bg-white p-6 text-sm text-[#738079]">Loading dispatch workspace…</div>}>
          <Routes>
            <Route path="/" element={<SOSRadar activeFactory={activeFactory} />} />
            <Route path="/store" element={<StoreHub activeFactory={activeFactory} />} />
            <Route path="/requests" element={<ActiveRequests activeFactory={activeFactory} incomingRequests={incomingRequests} onDismissIncoming={dismissIncomingRequest} />} />
            <Route path="/gate-pass/:sosId" element={<GatePass approvedDispatch={approvedDispatch} completedDispatch={completedDispatch} onCompleted={setCompletedDispatch} />} />
          </Routes>
        </Suspense>
      </main>
      <footer className="mx-auto max-w-7xl px-5 pb-8 text-xs text-[#89938d] lg:px-8">
        SpareRadar demo · Factory identities and inventory are for demonstration only.
      </footer>
    </div>
  );
}
