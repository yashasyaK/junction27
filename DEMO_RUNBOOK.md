# SpareRadar judge demo runbook

## Start the app

Use the demo database from `server/.env` and make sure local MongoDB is running. Start the API and frontend in separate terminals:

```sh
cd server
npm start
```

```sh
cd client
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Before the panel, check [http://localhost:5001/api/health](http://localhost:5001/api/health); expect `dbConnected: true`, `geminiConfigured: true`, and `factoryCount: 22`.

## Optional: show smart inventory ingestion

1. Select **Store Hub**.
2. Upload `demo-assets/messy_stock.csv` to show messy part names normalized into structured rows. Use `demo-assets/handwritten_register.png` for the photo path.
3. Preview the extraction. Saving inventory is optional for the SOS demo because the seed already contains shareable `6205-2RS` stock.

Gemini requests can take a little time. Keep both fixtures available as backup visuals if the model service is slow.

## Two-tab SOS and gate-pass demo

1. In Tab 1, select **Hingna Unit 01** (the seeded Patni Plastic demo role).
2. Open `http://localhost:5173` in Tab 2 and select **Butibori Unit 01** (the seeded Ambarati Automation demo role). Leave Tab 2 on **Active Requests** so it can receive the live supplier alert. Factory labels remain anonymous in the UI.
3. In Tab 1, open **SOS Radar**, search for `6205-2RS`, and request a matching **Butibori** result.
4. In Tab 2, confirm the incoming request, choose `demo-assets/broken_part.png` as the physical-part photo, and approve dispatch.
5. In Tab 1, use the **Dispatch ready** notification’s **Open digital gate pass** link. Show the QR and Gemini visual inspection banner, then click **Confirm pickup**.
6. Point out the completion confirmation and the remaining stock count.

## Twist S5: used part vs. sealed fallback

1. Search `6205-2RS` from the Hingna buyer. The nearby Hingna results include two lower-priced **USED / NO PAPERS — HIGH RISK** listings. Ghat Road includes a **NEW + PAPERS** dealer option; use the filter to show only verified new listings.
2. For the rejection path, open a second tab as the used supplier, approve its request with the part photo, then open the buyer’s gate pass. The AI visual assessment and provenance warning appear there.
3. Choose **Reject at Gate (Used / No Papers)**. SpareRadar records the rejection and supplier warning strike, then sends the closest matching sealed listing to its supplier as a pending fallback request.
4. To demonstrate the temporary bridge path instead, reset the demo, repeat the used-part request, check **Temporary Bridge Mode (48h OEM Replacement Queued)**, and confirm pickup.

The seed contacts are simulated and empty, and the public factory names and exact plots remain masked. The QR opens the app’s pickup confirmation; this prototype does not use a device camera scanner.

## Reset between panels

Click **Reset Demo** in the navigation and confirm. This clears SpareRadar SOS records and restores its 22 seeded units and 66 inventory rows. The reset endpoint is disabled when `NODE_ENV=production`; use it only with the isolated demo database because it resets the app’s collections.

To run the complete API, Gemini, and SOS verification before the event:

```sh
cd server
npm run verify:demo
```

The verifier also resets the demo data at the beginning and end. Do not point it at a database containing non-demo data.
