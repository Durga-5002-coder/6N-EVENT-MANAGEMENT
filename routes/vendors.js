/**
 * 6N EVENT MANAGEMENT — Vendors REST Routes
 */

import { Router } from 'express';
import {
  getEventById,
  listVendors,
  createVendor,
  updateVendor,
  deleteVendor,
} from '../data/store.js';
import { validateVendorPayload } from '../public/js/eventLogic.js';

const router = Router();

// GET /api/vendors?eventId=...
router.get('/', async (req, res, next) => {
  try {
    const eventId = String(req.query.eventId || '');
    if (!eventId) return res.status(400).json({ error: 'eventId query parameter is required.' });
    const event = await getEventById(eventId);
    if (!event) return res.status(404).json({ error: 'Event not found.' });
    const vendors = await listVendors(eventId);
    res.json({ vendors });
  } catch (err) {
    next(err);
  }
});

// POST /api/vendors
router.post('/', async (req, res, next) => {
  try {
    const eventId = String(req.body?.eventId || '');
    if (!eventId) return res.status(400).json({ error: 'eventId is required.' });
    const event = await getEventById(eventId);
    if (!event) return res.status(404).json({ error: 'Event not found.' });

    const { data, error } = validateVendorPayload(req.body);
    if (error) return res.status(400).json({ error });

    const vendor = await createVendor(eventId, data);
    res.status(201).json({ vendor });
  } catch (err) {
    next(err);
  }
});

// PUT /api/vendors/:id
router.put('/:id', async (req, res, next) => {
  try {
    const { data, error } = validateVendorPayload(req.body);
    if (error) return res.status(400).json({ error });

    const vendor = await updateVendor(req.params.id, data);
    if (!vendor) return res.status(404).json({ error: 'Vendor not found.' });
    res.json({ vendor });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/vendors/:id
router.delete('/:id', async (req, res, next) => {
  try {
    const removed = await deleteVendor(req.params.id);
    if (!removed) return res.status(404).json({ error: 'Vendor not found.' });
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});

export default router;
