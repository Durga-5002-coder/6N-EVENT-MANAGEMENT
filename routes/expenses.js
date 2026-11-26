/**
 * 6N EVENT MANAGEMENT — Budget Expenses REST Routes
 */

import { Router } from 'express';
import {
  getEventById,
  listExpenses,
  createExpense,
  updateExpense,
  deleteExpense,
} from '../data/store.js';
import { validateExpensePayload } from '../public/js/eventLogic.js';

const router = Router();

// GET /api/expenses?eventId=...
router.get('/', async (req, res, next) => {
  try {
    const eventId = String(req.query.eventId || '');
    if (!eventId) return res.status(400).json({ error: 'eventId query parameter is required.' });
    const event = await getEventById(eventId);
    if (!event) return res.status(404).json({ error: 'Event not found.' });
    const expenses = await listExpenses(eventId);
    res.json({ expenses });
  } catch (err) {
    next(err);
  }
});

// POST /api/expenses
router.post('/', async (req, res, next) => {
  try {
    const eventId = String(req.body?.eventId || '');
    if (!eventId) return res.status(400).json({ error: 'eventId is required.' });
    const event = await getEventById(eventId);
    if (!event) return res.status(404).json({ error: 'Event not found.' });

    const { data, error } = validateExpensePayload(req.body);
    if (error) return res.status(400).json({ error });

    const expense = await createExpense(eventId, data);
    res.status(201).json({ expense });
  } catch (err) {
    next(err);
  }
});

// PUT /api/expenses/:id
router.put('/:id', async (req, res, next) => {
  try {
    const { data, error } = validateExpensePayload(req.body);
    if (error) return res.status(400).json({ error });

    const expense = await updateExpense(req.params.id, data);
    if (!expense) return res.status(404).json({ error: 'Expense not found.' });
    res.json({ expense });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/expenses/:id
router.delete('/:id', async (req, res, next) => {
  try {
    const removed = await deleteExpense(req.params.id);
    if (!removed) return res.status(404).json({ error: 'Expense not found.' });
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});

export default router;
