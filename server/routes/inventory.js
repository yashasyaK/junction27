import { Router } from 'express';
import mongoose from 'mongoose';
import XLSX from 'xlsx';
import Factory from '../models/Factory.js';
import InventoryItem from '../models/InventoryItem.js';
import { memoryUpload, validateFileSignature } from '../middleware/safeUpload.js';
import { extractInventory, validateInventoryRows } from '../services/geminiService.js';

const router = Router();
const MAX_ROWS = 500;
const MAX_SPREADSHEET_CHARS = 150_000;

const responseProjection = '_id factoryId rawName normalizedCode category brand qty isShareable condition hasPapers priceEstimate';

router.post('/ingest', memoryUpload(), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Choose a file to upload.' });
    validateFileSignature(req.file);

    let spreadsheetRows = null;
    if (req.file.mimetype === 'text/csv' || req.file.mimetype.endsWith('spreadsheetml.sheet')) {
      spreadsheetRows = parseSpreadsheet(req.file);
    }

    const items = await extractInventory({ file: req.file, spreadsheetRows });
    res.json({ items, count: items.length });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    if (error.message.startsWith('Invalid spreadsheet') || error.message.startsWith('Gemini returned')) {
      return res.status(422).json({ error: error.message });
    }
    next(error);
  }
});

router.post('/bulk-save', async (req, res, next) => {
  try {
    const { factoryId, items } = req.body || {};
    if (typeof factoryId !== 'string' || !mongoose.Types.ObjectId.isValid(factoryId)) {
      return res.status(400).json({ error: 'A valid factoryId is required.' });
    }
    if (!Array.isArray(items) || items.length < 1 || items.length > MAX_ROWS) {
      return res.status(400).json({ error: `Provide between 1 and ${MAX_ROWS} inventory rows.` });
    }

    const factoryObjectId = new mongoose.Types.ObjectId(factoryId);
    const factory = await Factory.exists({ _id: factoryObjectId });
    if (!factory) return res.status(404).json({ error: 'Factory not found.' });

    let validatedItems;
    try {
      validatedItems = validateInventoryRows(items);
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }

    const operations = validatedItems.map((item) => ({
      updateOne: {
        filter: { factoryId: factoryObjectId, normalizedCode: item.normalizedCode },
        update: {
          $set: {
            rawName: item.rawName,
            category: item.category,
            brand: item.brand,
            qty: item.qty,
            priceEstimate: item.priceEstimate,
          },
          $setOnInsert: { isShareable: false },
        },
        upsert: true,
      },
    }));

    await InventoryItem.bulkWrite(operations, { ordered: true });
    const normalizedCodes = [...new Set(validatedItems.map((item) => item.normalizedCode))];
    const savedItems = await InventoryItem.find({
      factoryId: factoryObjectId,
      normalizedCode: { $in: normalizedCodes },
    })
      .select(responseProjection)
      .lean();

    res.status(201).json({ count: savedItems.length, items: savedItems });
  } catch (error) {
    next(error);
  }
});

router.patch('/:id/toggle-share', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Inventory item ID is invalid.' });
    }

    const { factoryId, isShareable } = req.body || {};
    if (typeof factoryId !== 'string' || !mongoose.Types.ObjectId.isValid(factoryId)) {
      return res.status(400).json({ error: 'A valid factoryId is required.' });
    }
    if (typeof isShareable !== 'boolean') {
      return res.status(400).json({ error: 'isShareable must be true or false.' });
    }

    const item = await InventoryItem.findOneAndUpdate(
      {
        _id: new mongoose.Types.ObjectId(id),
        factoryId: new mongoose.Types.ObjectId(factoryId),
      },
      { $set: { isShareable } },
      { new: true, runValidators: true }
    )
      .select(responseProjection)
      .lean();

    if (!item) return res.status(404).json({ error: 'Inventory item not found for this factory.' });
    res.json({ item });
  } catch (error) {
    next(error);
  }
});

function parseSpreadsheet(file) {
  let workbook;
  try {
    workbook = XLSX.read(file.buffer, { type: 'buffer', sheetRows: MAX_ROWS + 1 });
  } catch {
    throw new Error('Invalid spreadsheet: the file could not be parsed.');
  }

  const sheetName = workbook.SheetNames[0];
  const sheet = sheetName && workbook.Sheets[sheetName];
  if (!sheet) throw new Error('Invalid spreadsheet: no worksheet was found.');

  const rows = XLSX.utils.sheet_to_json(sheet, {
    defval: '',
    raw: false,
    blankrows: false,
    header: 1,
  });
  if (rows.length < 2) throw new Error('Invalid spreadsheet: add a header row and at least one inventory row.');
  if (rows.length - 1 > MAX_ROWS) throw new Error(`Invalid spreadsheet: limit the file to ${MAX_ROWS} inventory rows.`);

  const headers = rows[0].slice(0, 25).map((value, index) => {
    const header = String(value || '').trim().slice(0, 100);
    return header || `column_${index + 1}`;
  });
  const mappedRows = rows.slice(1).map((row) => {
    const result = {};
    headers.forEach((header, index) => {
      if (index >= 25) return;
      const value = row[index];
      result[header] = String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 500);
    });
    return result;
  });

  if (JSON.stringify(mappedRows).length > MAX_SPREADSHEET_CHARS) {
    throw new Error('Invalid spreadsheet: reduce the extracted cell text to 150KB or less.');
  }
  return mappedRows;
}

export default router;
