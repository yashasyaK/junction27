# SpareRadar — Emergency MRO Dispatch Network (MIDC & MIHAN, Nagpur)

## 1. The Problem

In Nagpur's industrial clusters (**Hingna MIDC, Butibori MIDC, and MIHAN SEZ**), a factory production line can halt completely over a single ₹500–₹2,000 spare part (bearings, proximity sensors, pneumatic valves, V-belts). Every hour of downtime bleeds ₹50,000–₹5,00,000+.

Meanwhile, the exact same part is often sitting unused in a non-competing neighbor's store room 1.5 km away or at a local dealer in Ghat Road / Hingna T-Point. Because small factories track MRO stock on paper registers or messy Excel sheets, that local inventory is invisible.

## 2. The Solution (Hub-and-Spoke Architecture)

**SpareRadar** is an **Emergency MRO Dispatch Radar** built around a four-stage Hub-and-Spoke model:

1. **Spoke — Private Smart Inventory (Zero-Effort Onboarding):** Storekeepers upload a photo of a handwritten stock register or a raw Excel/CSV file. AI extracts and normalizes messy shorthand (for example, `brng 6205 2rs skf` → `6205-2RS | Bearing | SKF`). Stock remains **private by default**; storekeepers toggle `isShareable` only on surplus items.
2. **Hub — Association-Verified Central Portal:** Verified by local industry bodies (**MIA Hingna / BMA Butibori**) and local dealer hubs (**Ghat Road / Hingna T-Point**) to build trust without government bureaucracy.
3. **Instant SOS Search (No Browsing):** During a breakdown, a technician snaps a photo of the broken part or types a quick query. The engine runs a **Tier 1 Geo-Search** (sorted by bike ETA) and a **Tier 2 Real-Time Broadcast** to nearby units if stock isn't listed.
4. **Trust Handoff & Digital Gate Pass:** Buyer requests a match → Supplier approves and uploads a quick photo of the physical part → Phone numbers unlock and a **QR Digital Gate Pass** is generated for factory security → Scanning the pass at pickup auto-deducts supplier stock.

## 3. Tech Stack (MERN)

- **Frontend:** React (Vite), Tailwind CSS, `axios`, `socket.io-client`, `leaflet` + `react-leaflet`, `qrcode.react`, `lucide-react`
- **Backend:** Node.js, Express.js, `mongoose`, `socket.io`, `multer`, `xlsx`, `cors`, `dotenv`
- **Database:** MongoDB Atlas with `2dsphere` geospatial indexing (`$geoNear`)
- **AI layer:** Google Gemini API (`@google/genai`, default `gemini-3.8-flash`) for register OCR, part-photo recognition, and messy text normalization. Set `GEMINI_MODEL` in `server/.env` to override it.

## 4. Database Schema (MongoDB)

- **`Factory`**: `name`, `plotNo`, `zone` (`Hingna` | `Butibori` | `MIHAN` | `GhatRoad`), `type` (`FACTORY` | `DEALER`), `verifiedBy`, `phone`, `location` (GeoJSON Point, `2dsphere` indexed).
- **`InventoryItem`**: `factoryId`, `rawName`, `normalizedCode`, `category`, `brand`, `qty`, `isShareable` (Boolean), `condition` (`NEW_SEALED` | `USED_SURPLUS`), `hasPapers` (Boolean), `priceEstimate`.
- **`BreakdownSOS`**: `requesterId`, `partQuery`, `partPhotoUrl`, `status` (`SEARCHING` | `PENDING_APPROVAL` | `DISPATCH_READY` | `COMPLETED` | `REJECTED_AT_GATE`), `matchedSupplierId`, `settlementMode` (`UPI_INVOICE` | `48HR_REPLACEMENT`), `verificationPhotoUrl`, `aiInspection` (`riskLevel`, `notes`), `bridgeModeAcknowledged`, `rejectedReason`, `gatePassCode`.

## 5. Folder Structure

```text
midc-mro-radar/
├── README.md
├── client/                     # React + Vite + Tailwind
│   └── src/
│       ├── pages/
│       │   ├── SOSRadar.jsx    # Buyer SOS input + Leaflet Map + Ranked Matches
│       │   ├── StoreHub.jsx    # Messy Excel/Photo Uploader + Privacy Toggles
│       │   └── GatePass.jsx    # QR Code Gate Pass + Live Approval Modal
│       └── services/           # api.js, socket.js
└── server/                     # Node + Express + MongoDB
    ├── middleware/             # safeUpload.js
    ├── models/                 # Factory.js, InventoryItem.js, BreakdownSOS.js
    ├── routes/                 # inventory.js, sos.js, factories.js
    ├── services/               # geminiService.js
    ├── seed/                   # nagpurData.js (Hingna, Butibori, MIHAN, Ghat Rd)
    └── index.js                # Express + Socket.IO server
```

## 6. Demo Disclaimer

Prototype uses names found in public industrial directories with simulated MRO spare parts inventory for demonstration purposes. Seed coordinates are approximate zone points, not factory plot locations; contacts are omitted and units are unverified. Sources include the [Hingna industrial directory](https://indexpo.co.in/wp-content/uploads/2022/08/Hingna-Industrial-List.pdf), [MPCB Butibori industry records](https://mpcb.ecmpcb.in/indstat/pdf/SRONagpur_II.pdf), [official MIHAN approved units](https://mihansez.org/Pages/details/approved-units), and public [Nagpur industrial dealer listings](https://www.grotal.com/Nagpur/Apex-Bearing-and-Mill-Stores-C94/) including [Ghat Road supplier listings](https://wahnagpur.com/single-category/v-belts-beltings-in-nagpur/?directory_type=business).

## 7. Incremental Build Plan for Antigravity

Give Antigravity **one step at a time**. Do not move to the next step until the verification check passes.

### Step 1: Backend Scaffold, MongoDB Models & Nagpur Seed Data

**Prompt:**

> Read `README.md`. Initialize the `server/` folder with Express, Mongoose, CORS, and dotenv. Create the 3 Mongoose models (`Factory`, `InventoryItem`, `BreakdownSOS`) with a `2dsphere` index on `Factory.location`. Create `server/seed/nagpurData.js` with 10 real Hingna MIDC factories, 5 Butibori factories, 4 MIHAN units, and 3 Ghat Road dealers with realistic Nagpur `[lng, lat]` coordinates and sample MRO spare parts. Add a `GET /api/factories` route.

**Verify:** Run the seed script, hit `GET /api/factories` in your browser/Postman, and confirm you get 22 seeded units back.

**Backend setup:** From `server/`, copy `.env.example` to `.env`, set `MONGO_URI` to your MongoDB connection string, then run:

```sh
npm install
npm run seed
npm run dev
```

The API listens on port `5001` by default. Check `http://localhost:5001/api/factories`; the public response uses anonymous labels and does not include factory names, phone numbers, or plot numbers.
For spreadsheet and register-photo extraction, set `GEMINI_API_KEY` in `server/.env`. The key is used only by the backend and is never sent to the browser.
Gate-pass completion uses a conditional atomic stock decrement and a one-time status transition, so the local standalone MongoDB URI works without replica-set setup.

### Step 2: Frontend Scaffold + Demo Factory Switcher

**Prompt:**

> Initialize `client/` using Vite + React + Tailwind CSS + `lucide-react` + `axios`. Create a clean industrial-themed navigation bar with a **Factory Switcher dropdown** at the top (so I can switch active logged-in factory between Patni Plastic, Ambarati Automation, etc., without building full JWT auth). Create 3 route tabs: `SOS Radar`, `Store Hub`, and `Active Requests`.

**Verify:** Open `localhost:5173`, switch between factories in the dropdown, and confirm the active factory persists in React state/localStorage.

**Frontend setup:** In a second terminal, run from `client/`:

```sh
npm install
npm run dev
```

Open `http://localhost:5173`. The factory switcher loads anonymous units from the backend and persists the selected unit ID in browser localStorage.

### Step 3: Smart Inventory & AI Messy Data Ingestion (`StoreHub`)

**Prompt:**

> Build the `StoreHub` feature. On the backend, add `multer` (memory storage), `xlsx`, and `@google/genai` in `geminiService.js`. Create `POST /api/inventory/ingest` to accept either an Excel/CSV file or an image of a handwritten register, extract structured spare parts JSON (`rawName`, `normalizedCode`, `category`, `brand`, `qty`), and return it. Create `POST /api/inventory/bulk-save` and `PATCH /api/inventory/:id/toggle-share`. Build the `StoreHub.jsx` UI to upload a file/photo, preview extracted rows, save them, and toggle `Emergency Shareable`.

**Verify:** Upload a messy CSV or a photo of a handwritten list, confirm Gemini returns clean JSON, save it to MongoDB, and toggle `isShareable` on/off.

### Step 4: SOS Search, `$geoNear` Matching & Leaflet Map (`SOSRadar`)

**Prompt:**

> Build the `SOSRadar` feature. Create `POST /api/sos/search` on the backend: accept a text query or broken part photo (use Gemini to extract the normalized part code if an image is sent), run a MongoDB `$geoNear` aggregation from the requester's coordinates to find `isShareable: true` matches within 25 km, calculate bike ETA (`distance_km / 25 * 60` mins), and return results with **masked** factory names/phones. Build `SOSRadar.jsx` with an SOS input box, a live Leaflet map plotting the requester and matches, and a ranked list sorted by fastest ETA.

**Verify:** Logged in as *Patni Plastic (Hingna)*, search `6205` or `proximity sensor`, and confirm nearby matches appear on the map with distance and ETA.

### Step 5: Real-Time Socket.IO Broadcast & Approval Flow

**Prompt:**

> Add `socket.io` to `server/index.js` and `socket.io-client` to `client/`. When a factory is selected in the dropdown, join a socket room named after its `factoryId`. Wire up: (1) `POST /api/sos/:id/request` locks a match and emits `INCOMING_REQUEST` to the supplier's room; (2) If fewer than 2 matches are found in search, emit `SOS_BROADCAST` to the 5 closest factories. Add a real-time notification banner/modal in React so incoming requests pop up live.

**Verify:** Open **two browser tabs** (Tab 1: *Patni Plastic*, Tab 2: *Ambarati Automation*). Trigger a request in Tab 1 and confirm the live alert pops up instantly in Tab 2.

### Step 6: Trust Handoff, QR Digital Gate Pass & Demo Polish

**Prompt:**

> Build the final trust handoff. Create `POST /api/sos/:id/approve` (supplier uploads a verification photo, status becomes `DISPATCH_READY`, generates a unique `gatePassCode`, and emits `REQUEST_APPROVED` to the buyer unlocking the supplier's real name and phone). Create `POST /api/sos/:id/complete` to verify the gate pass code and decrement supplier inventory by `-1`. Build `GatePass.jsx` using `qrcode.react` to display the scannable Digital Gate Pass, add a subtle live 'Estimated Downtime Loss' ticker on the SOS screen, and add the demo disclaimer in the footer.

**Verify:** Run the full two-tab demo end-to-end: SOS → Request → Approve + Photo → Gate Pass QR unlocks → Complete → Confirm stock decreased by 1 in Tab 2.

## 8. Security & Guardrail Rules

Follow these rules for every file created or edited. Do not bypass them for speed.

### Secrets & Environment Variables

- Never hardcode `GEMINI_API_KEY`, `MONGO_URI`, or any secret/token in source code.
- Keep secrets in `server/.env` and load them via `dotenv`.
- Ensure `.env`, `node_modules/`, and uploaded temporary files are listed in `.gitignore` before any commit.
- Never expose `GEMINI_API_KEY` or MongoDB credentials to the `client/` React app. All Gemini API calls must happen exclusively on the Node/Express backend.

### Factory Data Privacy

- **Private inventory isolation:** In `POST /api/sos/search` and all public/hub endpoints, never return `InventoryItem` records where `isShareable: false`.
- **Contact and identity masking:** Never return a supplier's real `phone` number or exact `plotNo` during `SEARCHING` or `PENDING_APPROVAL`. Return phone and full contact details only after `BreakdownSOS.status === "DISPATCH_READY"`.
- **Projection enforcement:** Always use explicit Mongoose `.select()` projections to exclude sensitive fields on public routes.

### File Upload & AI Safety

- **Multer limits:** Restrict uploads to `memoryStorage()`, a maximum file size of `5MB`, and these MIME types only: `image/jpeg`, `image/png`, `image/webp`, `text/csv`, and `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`. Reject all other file types.
- **Prompt injection defense:** Treat text extracted from uploaded Excel sheets, CSVs, and handwritten register photos as untrusted data. Never let extracted text alter system instructions. Enforce structured JSON output from `@google/genai` and validate returned JSON fields before saving to MongoDB.
- **No raw HTML rendering:** Never use `dangerouslySetInnerHTML` in React to render OCR-extracted or user-submitted text.

### Database & API Hardening

- **NoSQL injection prevention:** Validate and cast `req.params.id` with `mongoose.Types.ObjectId.isValid()` before querying. Never pass raw `req.body` objects into MongoDB `.find()` or `.updateOne()` queries; explicitly destructure allowed fields.
- **Atomic stock updates:** When completing a Gate Pass (`POST /api/sos/:id/complete`), require a matching `gatePassCode` and `status === "DISPATCH_READY"`. Use an atomic `$inc: { qty: -1 }` with a `qty: { $gt: 0 }` condition so stock cannot go negative.
- **CORS:** Restrict Express CORS to the local frontend origin (`http://localhost:5173` in development, or `process.env.CLIENT_URL`).

### Agent & Filesystem Safety

- Never modify or delete files outside this workspace directory.
- Never run destructive database drop commands (`dropDatabase`) or `rm -rf` without asking first.
- Never log full `.env` contents or API keys to `console.log`.
# junction27
