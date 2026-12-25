import 'dotenv/config';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { io } from 'socket.io-client';

const apiBase = (process.env.API_BASE_URL || `http://127.0.0.1:${process.env.PORT || 5001}/api`).replace(/\/$/, '');
const origin = new URL(apiBase).origin;
const checks = [];
let socket;
let resetResult;
let health;

function record(name, error = null) {
  checks.push({ name, passed: !error, error });
  console.log(`${error ? '[FAIL]' : '[PASS]'} ${name}${error ? ` — ${error}` : ''}`);
}

async function check(name, fn) {
  try {
    await fn();
    record(name);
  } catch (error) {
    record(name, error instanceof Error ? error.message : String(error));
    throw error;
  }
}

async function request(path, options = {}) {
  const response = await fetch(`${apiBase}${path}`, options);
  let data = {};
  try { data = await response.json(); } catch { /* keep empty response */ }
  return { response, data };
}

async function upload(path, filePath, mimeType, fields = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  const file = await readFile(resolve(process.cwd(), '..', 'demo-assets', filePath));
  form.append('file', new Blob([file], { type: mimeType }), filePath);
  return request(path, { method: 'POST', body: form });
}

function assertStructuredRows(payload) {
  assert.ok(Array.isArray(payload.items) && payload.items.length > 0, 'items must be a non-empty array');
  for (const [index, item] of payload.items.entries()) {
    assert.equal(typeof item.rawName, 'string', `item ${index} rawName`);
    assert.equal(typeof item.normalizedCode, 'string', `item ${index} normalizedCode`);
    assert.equal(typeof item.category, 'string', `item ${index} category`);
    assert.ok(Number.isInteger(item.qty) && item.qty >= 0, `item ${index} qty`);
    assert.ok(item.brand === null || typeof item.brand === 'string', `item ${index} brand`);
    assert.ok(item.priceEstimate === null || (typeof item.priceEstimate === 'number' && Number.isFinite(item.priceEstimate)), `item ${index} priceEstimate`);
  }
}

let failed = false;
try {
  await check('development demo reset initializes clean seed', async () => {
    const { response, data } = await request('/demo/reset', { method: 'POST' });
    assert.equal(response.status, 200, `expected 200, received ${response.status}`);
    assert.equal(data.factories, 22);
    assert.equal(data.inventoryItems, 66);
    assert.equal(data.breakdownSOS, 0);
    resetResult = data;
  });

  await check('GET /api/health reports connected database and 22 factories', async () => {
    const { response, data } = await request('/health');
    assert.equal(response.status, 200);
    assert.equal(data.dbConnected, true);
    assert.equal(data.factoryCount, 22);
    assert.equal(typeof data.geminiConfigured, 'boolean');
    health = data;
  });

  await check('CORS allows the configured localhost frontend', async () => {
    const response = await fetch(`${apiBase}/health`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:5173',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type',
      },
    });
    assert.equal(response.headers.get('access-control-allow-origin'), 'http://localhost:5173');
  });

  for (const [filename, mimeType] of [
    ['messy_stock.csv', 'text/csv'],
    ['handwritten_register.png', 'image/png'],
  ]) {
    await check(`POST /api/inventory/ingest accepts ${filename} with safe structured result`, async () => {
      const { response, data } = await upload('/inventory/ingest', filename, mimeType);
      if (health.geminiConfigured) {
        assert.equal(response.status, 200, `expected 200, received ${response.status}`);
        assertStructuredRows(data);
      } else {
        assert.equal(response.status, 503, `expected clean 503, received ${response.status}`);
        assert.equal(typeof data.error, 'string');
        assert.ok(!JSON.stringify(data).match(/AIza|GEMINI_API_KEY|api.?key/i), '503 response must not disclose credentials');
      }
    });
  }

  let requesterId;
  let supplierId;
  let sosId;
  let selectedMatch;
  let stockBefore;
  let approvedEvent;
  await check('SOS search returns a shareable 6205-2RS match without supplier phone or plot number', async () => {
    const factoriesResult = await request('/factories');
    assert.equal(factoriesResult.response.status, 200);
    const factories = factoriesResult.data.factories;
    requesterId = factories.find((factory) => factory.zone === 'Hingna')?.id;
    supplierId = factories.find((factory) => factory.zone === 'Butibori')?.id;
    assert.ok(requesterId && supplierId, 'Patni Plastic and Ambarati Automation demo roles must be seeded');

    const { response, data } = await request('/sos/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requesterId, partQuery: '6205-2RS' }),
    });
    assert.equal(response.status, 200, `expected 200, received ${response.status}`);
    sosId = data.sosId;
    assert.equal(data.status, 'SEARCHING');
    selectedMatch = data.matches.find((match) => match.supplierId === supplierId && match.normalizedCode === '6205-2RS');
    assert.ok(selectedMatch, 'Ambarati Automation must have a matching shareable item');
    assert.ok(
      data.matches.filter((match) => match.zone === 'Hingna' && match.condition === 'USED_SURPLUS' && match.hasPapers === false).length >= 2,
      'two nearby Hingna matches must be used surplus without papers'
    );
    assert.ok(data.matches.some((match) => match.zone === 'GhatRoad' && match.condition === 'NEW_SEALED' && match.hasPapers === true), 'dealer match must be new and have papers');
    for (const match of data.matches) {
      assert.ok(!Object.hasOwn(match, 'phone'), 'search match must not return phone');
      assert.ok(!Object.hasOwn(match, 'plotNo'), 'search match must not return plotNo');
    }
  });

  await check('verified-new filter returns only sealed parts with papers', async () => {
    const { response, data } = await request('/sos/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requesterId, partQuery: '6205-2RS', onlyVerifiedNew: true }),
    });
    assert.equal(response.status, 200);
    assert.ok(data.matches.length > 0);
    assert.ok(data.matches.every((match) => match.condition === 'NEW_SEALED' && match.hasPapers === true));
  });

  await check('request enters PENDING_APPROVAL with contact and plot masked', async () => {
    const { response, data } = await request(`/sos/${sosId}/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requesterId, supplierId, inventoryItemId: selectedMatch.inventoryItemId }),
    });
    assert.equal(response.status, 202);
    assert.equal(data.status, 'PENDING_APPROVAL');
    assert.ok(!Object.hasOwn(data, 'phone'));
    assert.ok(!Object.hasOwn(data, 'plotNo'));
  });

  socket = io(origin, { transports: ['websocket'], timeout: 5000 });
  await new Promise((resolvePromise, reject) => {
    socket.once('connect', resolvePromise);
    socket.once('connect_error', reject);
  });
  socket.emit('JOIN_FACTORY', { factoryId: requesterId });
  await new Promise((resolvePromise, reject) => {
    const timeout = setTimeout(() => reject(new Error('factory room join timed out')), 5000);
    socket.once('FACTORY_JOINED', () => { clearTimeout(timeout); resolvePromise(); });
    socket.once('SOCKET_ERROR', (payload) => { clearTimeout(timeout); reject(new Error(payload?.error || 'socket room join failed')); });
  });
  const approvalPromise = new Promise((resolvePromise, reject) => {
    const timeout = setTimeout(() => reject(new Error('REQUEST_APPROVED event timed out')), 10000);
    socket.once('REQUEST_APPROVED', (payload) => { clearTimeout(timeout); resolvePromise(payload); });
  });

  await check('Ambarati approval emits DISPATCH_READY with gate pass and unlocks supplier details', async () => {
    const { response, data } = await upload(`/sos/${sosId}/approve`, 'broken_part.png', 'image/png', { supplierId });
    assert.equal(response.status, 200, `expected 200, received ${response.status}`);
    assert.equal(data.status, 'DISPATCH_READY');
    approvedEvent = await approvalPromise;
    assert.equal(approvedEvent.status, 'DISPATCH_READY');
    assert.ok(['LOW', 'MEDIUM', 'HIGH'].includes(approvedEvent.aiInspection?.riskLevel));
    assert.equal(typeof approvedEvent.aiInspection?.notes, 'string');
    assert.match(approvedEvent.gatePassCode, /^[a-f0-9]{48}$/);
    assert.ok(approvedEvent.supplier && Object.hasOwn(approvedEvent.supplier, 'phone'), 'phone field should unlock only after approval');
    assert.ok(Object.hasOwn(approvedEvent.supplier, 'plotNo'), 'plot number field should unlock only after approval');
  });

  await check('gate pass pickup completes and decrements stock by exactly one', async () => {
    const before = await request('/factories');
    assert.equal(before.response.status, 200);
    const { response: searchResponse, data: searchData } = await request('/sos/search', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requesterId, partQuery: '6205-2RS' }),
    });
    assert.equal(searchResponse.status, 200);
    stockBefore = searchData.matches.find((match) => match.supplierId === supplierId && match.inventoryItemId === selectedMatch.inventoryItemId)?.qty;
    assert.ok(Number.isInteger(stockBefore));
    const { response, data } = await request(`/sos/${sosId}/complete`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gatePassCode: approvedEvent.gatePassCode }),
    });
    assert.equal(response.status, 200, `expected 200, received ${response.status}`);
    assert.equal(data.status, 'COMPLETED');
    assert.equal(data.inventoryItem.qty, stockBefore - 1);
  });

  await check('reusing the completed gate pass is rejected', async () => {
    const { response } = await request(`/sos/${sosId}/complete`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gatePassCode: approvedEvent.gatePassCode }),
    });
    assert.equal(response.status, 409, `expected 409, received ${response.status}`);
  });

  await check('rejecting used no-paper stock logs a strike and auto-dispatches the closest sealed fallback', async () => {
    const { response: searchResponse, data: searchData } = await request('/sos/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requesterId, partQuery: '6205-2RS' }),
    });
    assert.equal(searchResponse.status, 200);
    const usedMatch = searchData.matches.find((match) => match.zone === 'Hingna' && match.condition === 'USED_SURPLUS' && match.hasPapers === false);
    assert.ok(usedMatch, 'expected a used, no-paper Hingna match');
    const { response: requestResponse, data: requestData } = await request(`/sos/${searchData.sosId}/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requesterId, supplierId: usedMatch.supplierId, inventoryItemId: usedMatch.inventoryItemId }),
    });
    assert.equal(requestResponse.status, 202);
    const usedApprovalPromise = new Promise((resolvePromise, reject) => {
      const timeout = setTimeout(() => reject(new Error('used-item REQUEST_APPROVED event timed out')), 120_000);
      socket.once('REQUEST_APPROVED', (payload) => { clearTimeout(timeout); resolvePromise(payload); });
    });
    const { response: approvalResponse, data: approvalData } = await upload(`/sos/${requestData.sosId}/approve`, 'broken_part.png', 'image/png', { supplierId: usedMatch.supplierId });
    assert.equal(approvalResponse.status, 200);
    assert.equal(approvalData.status, 'DISPATCH_READY');
    const usedApproval = await usedApprovalPromise;

    const missingBridge = await request(`/sos/${requestData.sosId}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gatePassCode: usedApproval.gatePassCode }),
    });
    assert.equal(missingBridge.response.status, 400, 'used no-paper pickup must require bridge acknowledgement');

    const { response: rejectResponse, data: rejection } = await request(`/sos/${requestData.sosId}/reject-at-gate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gatePassCode: usedApproval.gatePassCode }),
    });
    assert.equal(rejectResponse.status, 200);
    assert.equal(rejection.status, 'REJECTED_AT_GATE');
    assert.equal(rejection.warningStrikeLogged, true);
    assert.ok(rejection.fallback, 'a sealed fallback should be auto-dispatched');
    assert.equal(rejection.fallback.status, 'PENDING_APPROVAL');
    assert.equal(rejection.fallback.condition, 'NEW_SEALED');
    assert.equal(rejection.fallback.hasPapers, true);
    const eligibleFallbacks = searchData.matches.filter((match) => match.condition === 'NEW_SEALED' && match.hasPapers === true);
    assert.equal(rejection.fallback.distanceKm, Math.min(...eligibleFallbacks.map((match) => match.distanceKm)));
  });
} catch {
  failed = true;
} finally {
  if (socket) socket.disconnect();
  try {
    const { response, data } = await request('/demo/reset', { method: 'POST' });
    assert.equal(response.status, 200);
    assert.equal(data.factories, 22);
    assert.equal(data.inventoryItems, 66);
    assert.equal(data.breakdownSOS, 0);
    resetResult = data;
    record('POST /api/demo/reset restores 22 factories, 66 inventory rows, and clears SOS requests');
  } catch (error) {
    record('POST /api/demo/reset restores clean seed state at end', error.message);
    failed = true;
  }
}

if (failed || checks.some((entry) => !entry.passed)) process.exitCode = 1;
else console.log(`All ${checks.length} verification checks passed. Gemini configured: ${Boolean(health?.geminiConfigured)}.`);
