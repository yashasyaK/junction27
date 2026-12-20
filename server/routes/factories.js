import { Router } from 'express';
import Factory from '../models/Factory.js';

const router = Router();

// Public factory discovery intentionally exposes only anonymous demo labels
// and approximate zone coordinates. Names, phones, and plot numbers stay private.
router.get('/', async (_req, res, next) => {
  try {
    const factories = await Factory.find()
      .select('_id zone type location verifiedBy')
      .sort({ zone: 1, _id: 1 })
      .lean();

    const zoneCounts = new Map();

    res.json({
      count: factories.length,
      factories: factories.map((factory) => {
        const zoneIndex = (zoneCounts.get(factory.zone) || 0) + 1;
        zoneCounts.set(factory.zone, zoneIndex);

        return {
        id: factory._id,
        displayName: `${factory.zone} Unit ${String(zoneIndex).padStart(2, '0')}`,
        zone: factory.zone,
        type: factory.type,
        verificationStatus: factory.verifiedBy,
        location: factory.location,
        };
      }),
    });
  } catch (error) {
    next(error);
  }
});

export default router;
