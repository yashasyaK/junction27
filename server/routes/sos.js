import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import BreakdownSOS from '../models/BreakdownSOS.js';
import Factory from '../models/Factory.js';
import InventoryItem from '../models/InventoryItem.js';
import { IMAGE_MIME_TYPES, memoryUpload, validateFileSignature } from '../middleware/safeUpload.js';
import { identifyPartFromImage } from '../services/geminiService.js';

const router = Router();
const approvalUpload = memoryUpload({
  allowedMimeTypes: IMAGE_MIME_TYPES,
  fields: 1,
  unsupportedMessage: 'Attach a JPG, PNG, or WEBP verification photo.',
});
const searchUpload = memoryUpload({
  allowedMimeTypes: IMAGE_MIME_TYPES,
  fields: 2,
  unsupportedMessage: 'Upload a JPG, PNG, or WEBP photo of the broken part.',
});

router.post('/:id/request', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'SOS request ID is invalid.' });
    }

    const { requesterId, supplierId, inventoryItemId } = req.body || {};
    if (
      typeof requesterId !== 'string' || !mongoose.Types.ObjectId.isValid(requesterId) ||
      typeof supplierId !== 'string' || !mongoose.Types.ObjectId.isValid(supplierId) ||
      typeof inventoryItemId !== 'string' || !mongoose.Types.ObjectId.isValid(inventoryItemId)
    ) {
      return res.status(400).json({ error: 'Valid requester, supplier, and inventory item IDs are required.' });
    }

    const sosObjectId = new mongoose.Types.ObjectId(id);
    const requesterObjectId = new mongoose.Types.ObjectId(requesterId);
    const supplierObjectId = new mongoose.Types.ObjectId(supplierId);
    const inventoryObjectId = new mongoose.Types.ObjectId(inventoryItemId);
    const sos = await BreakdownSOS.findById(sosObjectId)
      .select('_id requesterId partQuery status matchedSupplierId')
      .lean();
    if (!sos) return res.status(404).json({ error: 'SOS request not found.' });
    if (!sos.requesterId.equals(requesterObjectId)) {
      return res.status(403).json({ error: 'This SOS request belongs to another factory.' });
    }
    if (sos.status !== 'SEARCHING' || sos.matchedSupplierId) {
      return res.status(409).json({ error: 'This SOS request already has a supplier decision in progress.' });
    }

    const partExpression = new RegExp(escapeRegex(sos.partQuery), 'i');
    const inventoryItem = await InventoryItem.findOne({
      _id: inventoryObjectId,
      factoryId: supplierObjectId,
      isShareable: true,
      qty: { $gt: 0 },
      $or: [
        { normalizedCode: partExpression },
        { rawName: partExpression },
        { category: partExpression },
        { brand: partExpression },
      ],
    })
      .select('_id normalizedCode category brand qty')
      .lean();
    if (!inventoryItem) {
      return res.status(404).json({ error: 'That shareable part is no longer available.' });
    }

    const supplier = await Factory.findById(supplierObjectId).select('_id zone').lean();
    if (!supplier) return res.status(404).json({ error: 'Supplier factory not found.' });

    const updatedSOS = await BreakdownSOS.findOneAndUpdate(
      {
        _id: sosObjectId,
        requesterId: requesterObjectId,
        status: 'SEARCHING',
        matchedSupplierId: null,
      },
        { $set: {
          matchedSupplierId: supplierObjectId,
          matchedInventoryItemId: inventoryObjectId,
          status: 'PENDING_APPROVAL',
        } },
      { new: true, runValidators: true }
    )
      .select('_id status partQuery matchedSupplierId')
      .lean();
    if (!updatedSOS) return res.status(409).json({ error: 'Another supplier request was already accepted.' });

    const io = req.app.get('io');
    io?.to(supplierObjectId.toString()).emit('INCOMING_REQUEST', {
      sosId: updatedSOS._id.toString(),
      partQuery: updatedSOS.partQuery,
      item: inventoryItem,
      requesterLabel: 'Nearby factory',
      requesterZone: 'Nagpur industrial network',
      status: updatedSOS.status,
    });

    res.status(202).json({ sosId: updatedSOS._id, status: updatedSOS.status, message: 'Request sent to the supplier.' });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/approve', approvalUpload, async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'SOS request ID is invalid.' });
    }
    if (!req.file) return res.status(400).json({ error: 'A verification photo is required.' });
    validateFileSignature(req.file);

    const supplierId = typeof req.body?.supplierId === 'string' ? req.body.supplierId : '';
    if (!mongoose.Types.ObjectId.isValid(supplierId)) {
      return res.status(400).json({ error: 'A valid supplierId is required.' });
    }
    const sosObjectId = new mongoose.Types.ObjectId(id);
    const supplierObjectId = new mongoose.Types.ObjectId(supplierId);
    const existingSOS = await BreakdownSOS.findById(sosObjectId)
      .select('_id requesterId partQuery matchedSupplierId status')
      .lean();
    if (!existingSOS) return res.status(404).json({ error: 'SOS request not found.' });
    if (!existingSOS.matchedSupplierId?.equals(supplierObjectId)) {
      return res.status(403).json({ error: 'This supplier does not own the pending request.' });
    }
    if (existingSOS.status !== 'PENDING_APPROVAL') {
      return res.status(409).json({ error: 'This request is no longer awaiting supplier approval.' });
    }

    const gatePassCode = randomBytes(24).toString('hex');
    const verificationPhotoUrl = `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`;
    const approvedSOS = await BreakdownSOS.findOneAndUpdate(
      { _id: sosObjectId, matchedSupplierId: supplierObjectId, status: 'PENDING_APPROVAL' },
      { $set: { status: 'DISPATCH_READY', gatePassCode, verificationPhotoUrl } },
      { new: true, runValidators: true }
    )
      .select('_id requesterId partQuery matchedSupplierId status verificationPhotoUrl +gatePassCode')
      .lean();
    if (!approvedSOS) return res.status(409).json({ error: 'Another supplier decision was already recorded.' });

    const supplier = await Factory.findById(supplierObjectId)
      .select('name plotNo zone +phone')
      .lean();
    if (!supplier) return res.status(404).json({ error: 'Supplier factory not found.' });

    const approvalPayload = {
      sosId: approvedSOS._id.toString(),
      partQuery: approvedSOS.partQuery,
      status: approvedSOS.status,
      gatePassCode: approvedSOS.gatePassCode,
      verificationPhotoUrl: approvedSOS.verificationPhotoUrl,
      supplier: {
        name: supplier.name,
        phone: supplier.phone,
        plotNo: supplier.plotNo,
        zone: supplier.zone,
      },
    };
    const io = req.app.get('io');
    io?.to(approvedSOS.requesterId.toString()).emit('REQUEST_APPROVED', approvalPayload);

    res.json({ sosId: approvedSOS._id, status: approvedSOS.status, message: 'Dispatch is ready.' });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    next(error);
  }
});

router.post('/:id/complete', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'SOS request ID is invalid.' });
    }
    const gatePassCode = typeof req.body?.gatePassCode === 'string' ? req.body.gatePassCode : '';
    if (!/^[a-f0-9]{48}$/.test(gatePassCode)) {
      return res.status(400).json({ error: 'A valid gatePassCode is required.' });
    }

    const sosObjectId = new mongoose.Types.ObjectId(id);
    const readySOS = await BreakdownSOS.findOne({
      _id: sosObjectId,
      status: 'DISPATCH_READY',
      gatePassCode,
    })
      .select('_id requesterId matchedSupplierId matchedInventoryItemId status')
      .lean();
    if (!readySOS) return res.status(409).json({ error: 'Gate pass is invalid, already used, or not ready for pickup.' });

    const updatedItem = await InventoryItem.findOneAndUpdate(
      {
        _id: readySOS.matchedInventoryItemId,
        factoryId: readySOS.matchedSupplierId,
        qty: { $gt: 0 },
      },
      { $inc: { qty: -1 } },
      { new: true, runValidators: true }
    )
      .select('_id normalizedCode qty')
      .lean();
    if (!updatedItem) return res.status(409).json({ error: 'Supplier inventory is no longer available.' });

    const completedSOS = await BreakdownSOS.findOneAndUpdate(
      { _id: sosObjectId, status: 'DISPATCH_READY', gatePassCode },
      { $set: { status: 'COMPLETED' } },
      { new: true, runValidators: true }
    )
      .select('_id requesterId matchedSupplierId status')
      .lean();
    if (!completedSOS) {
      // A concurrent scan won the status transition. Restore this request's stock decrement.
      await InventoryItem.findOneAndUpdate(
        { _id: readySOS.matchedInventoryItemId, factoryId: readySOS.matchedSupplierId },
        { $inc: { qty: 1 } },
        { runValidators: true }
      );
      return res.status(409).json({ error: 'Gate pass is invalid, already used, or not ready for pickup.' });
    }

    const completionPayload = {
      sosId: completedSOS._id.toString(),
      status: completedSOS.status,
      inventoryItem: {
        normalizedCode: updatedItem.normalizedCode,
        qty: updatedItem.qty,
      },
    };
    const io = req.app.get('io');
    io?.to(completedSOS.requesterId.toString()).emit('GATE_PASS_COMPLETED', completionPayload);
    io?.to(completedSOS.matchedSupplierId.toString()).emit('GATE_PASS_COMPLETED', completionPayload);
    res.json(completionPayload);
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    next(error);
  }
});

router.post('/search', searchUpload, async (req, res, next) => {
  try {
    const requesterId = typeof req.body?.requesterId === 'string' ? req.body.requesterId : '';
    if (!mongoose.Types.ObjectId.isValid(requesterId)) {
      return res.status(400).json({ error: 'A valid requesterId is required.' });
    }

    const requesterObjectId = new mongoose.Types.ObjectId(requesterId);
    const requester = await Factory.findById(requesterObjectId)
      .select('_id zone location')
      .lean();
    if (!requester) return res.status(404).json({ error: 'Requester factory not found.' });

    let partQuery = typeof req.body?.partQuery === 'string' ? req.body.partQuery.trim().slice(0, 100) : '';
    let recognizedPart = null;
    if (req.file) {
      validateFileSignature(req.file);
      recognizedPart = await identifyPartFromImage(req.file);
      partQuery = recognizedPart.normalizedCode || recognizedPart.category || partQuery;
    }
    if (partQuery.length < 2) {
      return res.status(400).json({ error: 'Enter at least two characters or upload a part photo.' });
    }

    const searchTerms = [...new Set([
      partQuery,
      recognizedPart?.normalizedCode,
      recognizedPart?.category,
      recognizedPart?.brand,
    ].filter(Boolean))];
    const queryExpressions = searchTerms.map((term) => new RegExp(escapeRegex(term), 'i'));
    const locatedMatches = await Factory.aggregate([
      {
        $geoNear: {
          near: requester.location,
          key: 'location',
          distanceField: 'distanceMeters',
          maxDistance: 25_000,
          spherical: true,
          query: { _id: { $ne: requesterObjectId } },
        },
      },
      {
        $lookup: {
          from: InventoryItem.collection.name,
          let: { supplierId: '$_id' },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ['$factoryId', '$$supplierId'] },
                    { $eq: ['$isShareable', true] },
                    { $gt: ['$qty', 0] },
                  ],
                },
              },
            },
            {
              $match: {
                $or: queryExpressions.flatMap((queryExpression) => [
                  { normalizedCode: queryExpression },
                  { rawName: queryExpression },
                  { category: queryExpression },
                  { brand: queryExpression },
                ]),
              },
            },
            {
              $project: {
                _id: 1,
                rawName: 1,
                normalizedCode: 1,
                category: 1,
                brand: 1,
                qty: 1,
                priceEstimate: 1,
              },
            },
          ],
          as: 'shareableItems',
        },
      },
      { $unwind: '$shareableItems' },
      {
        $addFields: {
          distanceKm: { $divide: ['$distanceMeters', 1000] },
          etaMinutes: { $multiply: [{ $divide: ['$distanceMeters', 1000 * 25] }, 60] },
        },
      },
      { $sort: { etaMinutes: 1, _id: 1 } },
      { $limit: 30 },
      {
        $project: {
          _id: 0,
          supplierId: '$_id',
          zone: 1,
          location: 1,
          distanceKm: 1,
          etaMinutes: 1,
          item: '$shareableItems',
        },
      },
    ]);

    const breakdown = await BreakdownSOS.create({
      requesterId: requesterObjectId,
      partQuery,
      status: 'SEARCHING',
    });

    if (locatedMatches.length < 2) {
      const nearestFactories = await Factory.aggregate([
        {
          $geoNear: {
            near: requester.location,
            key: 'location',
            distanceField: 'distanceMeters',
            maxDistance: 25_000,
            spherical: true,
            query: { _id: { $ne: requesterObjectId } },
          },
        },
        { $limit: 5 },
        { $project: { _id: 1 } },
      ]);
      const io = req.app.get('io');
      for (const factory of nearestFactories) {
        io?.to(factory._id.toString()).emit('SOS_BROADCAST', {
          sosId: breakdown._id.toString(),
          partQuery,
          requesterZone: requester.zone,
          requesterLabel: 'Nearby factory',
          status: 'SEARCHING',
        });
      }
    }

    res.json({
      sosId: breakdown._id,
      status: breakdown.status,
      partQuery,
      recognizedPart,
      matches: locatedMatches.map((match) => ({
        supplierId: match.supplierId,
        supplierLabel: 'Nearby supplier',
        zone: match.zone,
        location: match.location,
        inventoryItemId: match.item._id,
        normalizedCode: match.item.normalizedCode,
        category: match.item.category,
        brand: match.item.brand,
        qty: match.item.qty,
        priceEstimate: match.item.priceEstimate,
        distanceKm: Number(match.distanceKm.toFixed(2)),
        etaMinutes: Math.max(1, Math.ceil(match.etaMinutes)),
      })),
    });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    if (error.message.startsWith('Gemini returned') || error.message.startsWith('No part identifier')) {
      return res.status(422).json({ error: error.message });
    }
    next(error);
  }
});

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export default router;
