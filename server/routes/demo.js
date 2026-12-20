import { Router } from 'express';
import { seedNagpurData } from '../seed/nagpurData.js';

const router = Router();

router.post('/reset', async (_req, res, next) => {
  if (process.env.NODE_ENV === 'production') {
    return res.status(404).json({ error: 'Not found.' });
  }

  try {
    const counts = await seedNagpurData({ reset: true });
    res.json({ status: 'reset', ...counts });
  } catch (error) {
    next(error);
  }
});

export default router;
