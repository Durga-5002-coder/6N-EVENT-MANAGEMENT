/**
 * 6N EVENT MANAGEMENT — Tasks REST Routes
 */

import { Router } from 'express';
import {
  getEventById,
  listTasks,
  createTask,
  updateTask,
  deleteTask,
} from '../data/store.js';
import {
  validateTaskPayload,
  filterAndSortTasks,
} from '../public/js/eventLogic.js';

const router = Router();

// GET /api/tasks?eventId=...&status=...&priority=...
router.get('/', async (req, res, next) => {
  try {
    const eventId = String(req.query.eventId || '');
    if (!eventId) return res.status(400).json({ error: 'eventId query parameter is required.' });
    const event = await getEventById(eventId);
    if (!event) return res.status(404).json({ error: 'Event not found.' });
    const rawTasks = await listTasks(eventId);
    const tasks = filterAndSortTasks(rawTasks, {
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      priority: typeof req.query.priority === 'string' ? req.query.priority : undefined,
      query: typeof req.query.q === 'string' ? req.query.q : undefined,
    });
    res.json({ tasks });
  } catch (err) {
    next(err);
  }
});

// POST /api/tasks
router.post('/', async (req, res, next) => {
  try {
    const eventId = String(req.body?.eventId || '');
    if (!eventId) return res.status(400).json({ error: 'eventId is required.' });
    const event = await getEventById(eventId);
    if (!event) return res.status(404).json({ error: 'Event not found.' });

    const { data, error } = validateTaskPayload(req.body);
    if (error) return res.status(400).json({ error });

    const task = await createTask(eventId, data);
    res.status(201).json({ task });
  } catch (err) {
    next(err);
  }
});

// PUT /api/tasks/:id
router.put('/:id', async (req, res, next) => {
  try {
    const { data, error } = validateTaskPayload(req.body);
    if (error) return res.status(400).json({ error });

    const task = await updateTask(req.params.id, data);
    if (!task) return res.status(404).json({ error: 'Task not found.' });
    res.json({ task });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/tasks/:id
router.delete('/:id', async (req, res, next) => {
  try {
    const removed = await deleteTask(req.params.id);
    if (!removed) return res.status(404).json({ error: 'Task not found.' });
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});

export default router;
