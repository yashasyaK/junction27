import 'dotenv/config';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import mongoose from 'mongoose';
import Factory from '../models/Factory.js';
import InventoryItem from '../models/InventoryItem.js';
import BreakdownSOS from '../models/BreakdownSOS.js';

// Company names are drawn from public industrial directories and official
// MIHAN lists. Coordinates are approximate zone points, not plot locations.
// All contacts and demo inventory are simulated; no organization is verified.
const units = [
  { name: 'Patni Plastic (demo)', zone: 'Hingna', type: 'FACTORY', coordinates: [78.992, 21.108] },
  { name: 'Jayaswal Neco Industries Ltd.', zone: 'Hingna', type: 'FACTORY', coordinates: [78.994, 21.111] },
  { name: 'Pix Transmissions Ltd.', zone: 'Hingna', type: 'FACTORY', coordinates: [78.989, 21.105] },
  { name: 'R C Plasto Tanks and Pipes Pvt Ltd.', zone: 'Hingna', type: 'FACTORY', coordinates: [78.996, 21.103] },
  { name: 'International Combustion India Ltd.', zone: 'Hingna', type: 'FACTORY', coordinates: [78.986, 21.112] },
  { name: 'Akash Furnitech Private Limited', zone: 'Hingna', type: 'FACTORY', coordinates: [78.999, 21.109] },
  { name: 'Shreenath Engineering Industries', zone: 'Hingna', type: 'FACTORY', coordinates: [78.982, 21.107] },
  { name: 'Sanjivani Agro Machinery', zone: 'Hingna', type: 'FACTORY', coordinates: [78.991, 21.101] },
  { name: 'AIA Engineering Ltd.', zone: 'Hingna', type: 'FACTORY', coordinates: [78.979, 21.113] },
  { name: 'Amit Transformers', zone: 'Hingna', type: 'FACTORY', coordinates: [78.984, 21.100] },
  { name: 'Ambarati Automation (demo)', zone: 'Butibori', type: 'FACTORY', coordinates: [79.006, 20.948] },
  { name: 'Indo Rama Synthetics (India) Ltd.', zone: 'Butibori', type: 'FACTORY', coordinates: [79.010, 20.951] },
  { name: 'Grindwell Norton Ltd.', zone: 'Butibori', type: 'FACTORY', coordinates: [79.002, 20.945] },
  { name: 'Johnson Lifts Pvt. Ltd.', zone: 'Butibori', type: 'FACTORY', coordinates: [79.014, 20.947] },
  { name: 'Dinshaws Dairy Foods Limited', zone: 'Butibori', type: 'FACTORY', coordinates: [79.008, 20.941] },
  { name: 'TAL Manufacturing Solutions Ltd.', zone: 'MIHAN', type: 'FACTORY', coordinates: [79.052, 21.034] },
  { name: 'Zim Laboratories Ltd.', zone: 'MIHAN', type: 'FACTORY', coordinates: [79.057, 21.038] },
  { name: 'Cenosphere India Pvt. Ltd.', zone: 'MIHAN', type: 'FACTORY', coordinates: [79.048, 21.030] },
  { name: 'Metatech Airsystems India Pvt. Ltd.', zone: 'MIHAN', type: 'FACTORY', coordinates: [79.061, 21.032] },
  { name: 'Raajdhani Mill Stores', zone: 'GhatRoad', type: 'DEALER', coordinates: [79.105, 21.158] },
  { name: 'Shreenath Engineering', zone: 'GhatRoad', type: 'DEALER', coordinates: [79.102, 21.159] },
  { name: 'Vidarbha Sales Corporation', zone: 'GhatRoad', type: 'DEALER', coordinates: [79.104, 21.163] },
];

const sampleInventory = [
  { rawName: 'brng 6205 2rs skf', normalizedCode: '6205-2RS', category: 'Bearing', brand: 'SKF', qty: 4, isShareable: true, condition: 'NEW_SEALED', hasPapers: true, priceEstimate: 450 },
  { rawName: 'prox sensor M18 PNP', normalizedCode: 'PROX-M18-PNP', category: 'Proximity Sensor', brand: 'Generic', qty: 2, isShareable: false, priceEstimate: 1800 },
  { rawName: 'V belt A42', normalizedCode: 'V-BELT-A42', category: 'V-Belt', brand: 'PIX', qty: 6, isShareable: true, priceEstimate: 320 },
];

export async function seedNagpurData({ reset = false } = {}) {
  if (reset) {
    await BreakdownSOS.deleteMany({});
    await InventoryItem.deleteMany({});
    await Factory.deleteMany({});
  }

  for (const [unitIndex, unit] of units.entries()) {
    const factory = await Factory.findOneAndUpdate(
      { name: unit.name, zone: unit.zone },
      {
        $setOnInsert: {
          ...unit,
          location: { type: 'Point', coordinates: unit.coordinates },
          verifiedBy: 'Demo seed — unverified',
          phone: null,
          plotNo: null,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).select('_id');

    for (const item of sampleInventory) {
      const demoKey = `${unit.zone}:${unit.name}:${item.normalizedCode}`;
      const usedBearing = item.normalizedCode === '6205-2RS' && unit.zone === 'Hingna' && [1, 2].includes(unitIndex);
      await InventoryItem.updateOne(
        { factoryId: factory._id, normalizedCode: item.normalizedCode },
        {
          $setOnInsert: {
            factoryId: factory._id,
            ...item,
            condition: usedBearing ? 'USED_SURPLUS' : 'NEW_SEALED',
            hasPapers: !usedBearing,
            priceEstimate: usedBearing ? 250 : item.priceEstimate,
            demoKey,
          },
        },
        { upsert: true }
      );
    }
  }

  return {
    factories: await Factory.countDocuments({}),
    inventoryItems: await InventoryItem.countDocuments({}),
    breakdownSOS: await BreakdownSOS.countDocuments({}),
  };
}

const isMainModule = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is required. Copy server/.env.example to server/.env and configure it.');
  }

  await mongoose.connect(process.env.MONGO_URI);
  try {
    const counts = await seedNagpurData();
    console.log(`Seeded ${counts.factories} demo units and ${counts.inventoryItems} inventory rows.`);
  } catch (error) {
    console.error('Seed failed:', error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
