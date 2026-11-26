/**
 * 6N EVENT MANAGEMENT — Event Schedule / Timeline REST Routes
 */

import { Router } from 'express';
import {
  getEventById,
  listSchedule,
  createScheduleItem,
  updateScheduleItem,
  deleteScheduleItem,
} from '../data/store.js';
import { validateSchedulePayload } from '../public/js/eventLogic.js';

const router = Router();

// GET /api/schedule?eventId=...
router.get('/', async (req, res, next) => {
  try {
    const eventId = String(req.query.eventId || '');
    if (!eventId) return res.status(400).json({ error: 'eventId query parameter is required.' });
    const event = await getEventById(eventId);
    if (!event) return res.status(404).json({ error: 'Event not found.' });
    const schedule = await listSchedule(eventId);
    res.json({ schedule });
  } catch (err) {
    next(err);
  }
});

// POST /api/schedule
router.post('/', async (req, res, next) => {
  try {
    const eventId = String(req.body?.eventId || '');
    if (!eventId) return res.status(400).json({ error: 'eventId is required.' });
    const event = await getEventById(eventId);
    if (!event) return res.status(404).json({ error: 'Event not found.' });

    const { data, error } = validateSchedulePayload(req.body);
    if (error) return res.status(400).json({ error });

    const item = await createScheduleItem(eventId, data);
    res.status(201).json({ item });
  } catch (err) {
    next(err);
  }
});

// PUT /api/schedule/:id
router.put('/:id', async (req, res, next) => {
  try {
    const { data, error } = validateSchedulePayload(req.body);
    if (error) return res.status(400).json({ error });

    const item = await updateScheduleItem(req.params.id, data);
    if (!item) return res.status(404).json({ error: 'Schedule item not found.' });
    res.json({ item });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/schedule/:id
router.delete('/:id', async (req, res, next) => {
  try {
    const removed = await deleteScheduleItem(req.params.id);
    if (!removed) return res.status(404).json({ error: 'Schedule item not found.' });
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});

export default router;
