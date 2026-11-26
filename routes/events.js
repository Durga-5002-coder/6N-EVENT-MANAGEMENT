/**
 * 6N EVENT MANAGEMENT — Events & Budget Categories REST Routes
 */

import { Router } from 'express';
import {
  listEvents,
  getEventById,
  createEvent,
  updateEvent,
  deleteEvent,
  getEventWorkspace,
  listBudgetCategories,
  upsertBudgetCategory,
  deleteBudgetCategory,
} from '../data/store.js';
import {
  validateEventPayload,
  validateBudgetCategoryPayload,
} from '../public/js/eventLogic.js';

const router = Router();

// GET /api/events — List all events with live KPI summaries
router.get('/', async (_req, res, next) => {
  try {
    const events = await listEvents();
    const enriched = await Promise.all(
      events.map(async (evt) => {
        const ws = await getEventWorkspace(evt.id);
        return {
          ...evt,
          kpis: ws ? ws.kpis : null,
        };
      })
    );
    res.json({ events: enriched });
  } catch (err) {
    next(err);
  }
});

// GET /api/events/:eventId — Single event details
router.get('/:eventId', async (req, res, next) => {
  try {
    const event = await getEventById(req.params.eventId);
    if (!event) return res.status(404).json({ error: 'Event not found.' });
    res.json({ event });
  } catch (err) {
    next(err);
  }
});

// GET /api/events/:eventId/workspace — Full workspace bundle for an event
router.get('/:eventId/workspace', async (req, res, next) => {
  try {
    const workspace = await getEventWorkspace(req.params.eventId);
    if (!workspace) return res.status(404).json({ error: 'Event not found.' });
    res.json(workspace);
  } catch (err) {
    next(err);
  }
});

// POST /api/events — Create a new event
router.post('/', async (req, res, next) => {
  try {
    const { data, error } = validateEventPayload(req.body);
    if (error) return res.status(400).json({ error });
    const event = await createEvent(data);
    res.status(201).json({ event });
  } catch (err) {
    next(err);
  }
});

// PUT /api/events/:eventId — Update an existing event
router.put('/:eventId', async (req, res, next) => {
  try {
    const { data, error } = validateEventPayload(req.body);
    if (error) return res.status(400).json({ error });
    const event = await updateEvent(req.params.eventId, data);
    if (!event) return res.status(404).json({ error: 'Event not found.' });
    res.json({ event });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/events/:eventId — Delete an event and all associated records
router.delete('/:eventId', async (req, res, next) => {
  try {
    const removed = await deleteEvent(req.params.eventId);
    if (!removed) return res.status(404).json({ error: 'Event not found.' });
    res.json({ deleted: true, id: req.params.eventId });
  } catch (err) {
    next(err);
  }
});

// GET /api/events/:eventId/categories — List budget category limits for an event
router.get('/:eventId/categories', async (req, res, next) => {
  try {
    const event = await getEventById(req.params.eventId);
    if (!event) return res.status(404).json({ error: 'Event not found.' });
    const categories = await listBudgetCategories(req.params.eventId);
    res.json({ categories });
  } catch (err) {
    next(err);
  }
});

// POST /api/events/:eventId/categories — Create or update a category budget allocation
router.post('/:eventId/categories', async (req, res, next) => {
  try {
    const event = await getEventById(req.params.eventId);
    if (!event) return res.status(404).json({ error: 'Event not found.' });
    const { data, error } = validateBudgetCategoryPayload(req.body);
    if (error) return res.status(400).json({ error });
    const category = await upsertBudgetCategory(req.params.eventId, data);
    res.status(201).json({ category });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/events/:eventId/categories/:categoryId — Remove a budget category allocation
router.delete('/:eventId/categories/:categoryId', async (req, res, next) => {
  try {
    const removed = await deleteBudgetCategory(req.params.categoryId);
    if (!removed) return res.status(404).json({ error: 'Budget category not found.' });
    res.json({ deleted: true, id: req.params.categoryId });
  } catch (err) {
    next(err);
  }
});

export default router;
