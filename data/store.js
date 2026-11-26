/**
 * 6N EVENT MANAGEMENT — Dual-Mode Persistence Store
 * Connects to MongoDB via Mongoose when MONGO_URI is provided,
 * and falls back seamlessly to an atomic local JSON file (data/db.json).
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import mongoose from 'mongoose';
import { fileURLToPath } from 'url';
import {
  EventModel,
  TaskModel,
  VendorModel,
  ScheduleItemModel,
  BudgetCategoryModel,
  ExpenseModel,
} from '../models/schemas.js';
import { createSeedData } from './seedData.js';
import {
  computeEventKpis,
  computeCategoryBreakdown,
  computeVendorSummary,
  sortScheduleChronologically,
} from '../public/js/eventLogic.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_FILE_PATH = path.resolve(__dirname, 'db.json');

let storageMode = 'json';
let jsonCache = null;

function generateId(prefix) {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function isValidId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(id);
}

function loadJsonStore() {
  if (jsonCache) return jsonCache;
  if (!fs.existsSync(DB_FILE_PATH)) {
    jsonCache = createSeedData();
    persistJsonStore(jsonCache);
    return jsonCache;
  }
  try {
    const raw = fs.readFileSync(DB_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    jsonCache = {
      events: Array.isArray(parsed.events) ? parsed.events : [],
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      vendors: Array.isArray(parsed.vendors) ? parsed.vendors : [],
      schedule: Array.isArray(parsed.schedule) ? parsed.schedule : [],
      budgetCategories: Array.isArray(parsed.budgetCategories) ? parsed.budgetCategories : [],
      expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
    };
    return jsonCache;
  } catch {
    jsonCache = createSeedData();
    persistJsonStore(jsonCache);
    return jsonCache;
  }
}

function persistJsonStore(data) {
  const dir = path.dirname(DB_FILE_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${DB_FILE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_FILE_PATH);
}

async function seedMongoIfEmpty() {
  const existingCount = await EventModel.countDocuments();
  if (existingCount > 0) return;

  const seed = createSeedData();
  const idMap = new Map();

  for (const evt of seed.events) {
    const created = await EventModel.create({
      name: evt.name,
      date: evt.date,
      venue: evt.venue,
      totalBudget: evt.totalBudget,
      description: evt.description,
    });
    idMap.set(evt.id, created.id);
  }

  const vendorIdMap = new Map();
  for (const vnd of seed.vendors) {
    const created = await VendorModel.create({
      eventId: idMap.get(vnd.eventId),
      name: vnd.name,
      serviceCategory: vnd.serviceCategory,
      contactInfo: vnd.contactInfo,
      agreedCost: vnd.agreedCost,
      paymentStatus: vnd.paymentStatus,
    });
    vendorIdMap.set(vnd.id, created.id);
  }

  await TaskModel.insertMany(
    seed.tasks.map((t) => ({
      eventId: idMap.get(t.eventId),
      title: t.title,
      status: t.status,
      priority: t.priority,
      dueDate: t.dueDate,
      assignee: t.assignee,
      notes: t.notes,
    }))
  );

  await ScheduleItemModel.insertMany(
    seed.schedule.map((s) => ({
      eventId: idMap.get(s.eventId),
      timeSlot: s.timeSlot,
      endTime: s.endTime,
      title: s.title,
      location: s.location,
      assignedLead: s.assignedLead,
      notes: s.notes,
    }))
  );

  await BudgetCategoryModel.insertMany(
    seed.budgetCategories.map((c) => ({
      eventId: idMap.get(c.eventId),
      category: c.category,
      allocatedAmount: c.allocatedAmount,
    }))
  );

  await ExpenseModel.insertMany(
    seed.expenses.map((e) => ({
      eventId: idMap.get(e.eventId),
      title: e.title,
      category: e.category,
      vendorId: e.vendorId ? vendorIdMap.get(e.vendorId) || '' : '',
      vendorName: e.vendorName,
      amount: e.amount,
      date: e.date,
      notes: e.notes,
    }))
  );
}

/**
 * Initialize persistence layer. Connects to MongoDB if MONGO_URI is set,
 * otherwise activates the local JSON fallback file store.
 */
export async function initDatabase() {
  const mongoUri = (process.env.MONGO_URI || '').trim();
  if (mongoUri) {
    try {
      await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
      storageMode = 'mongodb';
      await seedMongoIfEmpty();
      console.log('[6N EVENT MANAGEMENT] Connected to MongoDB.');
      return storageMode;
    } catch (err) {
      console.warn(
        '[6N EVENT MANAGEMENT] MongoDB unavailable; falling back to local JSON store:',
        err.message
      );
    }
  }
  storageMode = 'json';
  loadJsonStore();
  console.log('[6N EVENT MANAGEMENT] Running with local JSON store (data/db.json).');
  return storageMode;
}

export function getStorageMode() {
  return storageMode;
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

export async function listEvents() {
  if (storageMode === 'mongodb') {
    const docs = await EventModel.find().sort({ date: 1, createdAt: 1 });
    return docs.map((d) => d.toJSON());
  }
  const db = loadJsonStore();
  return db.events.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
}

export async function getEventById(eventId) {
  if (!isValidId(eventId)) return null;
  if (storageMode === 'mongodb') {
    if (!mongoose.isValidObjectId(eventId)) return null;
    const doc = await EventModel.findById(eventId);
    return doc ? doc.toJSON() : null;
  }
  const db = loadJsonStore();
  return db.events.find((e) => e.id === eventId) || null;
}

export async function createEvent(payload) {
  if (storageMode === 'mongodb') {
    const doc = await EventModel.create(payload);
    return doc.toJSON();
  }
  const db = loadJsonStore();
  const created = {
    id: generateId('evt'),
    ...payload,
    createdAt: new Date().toISOString(),
  };
  db.events.push(created);
  persistJsonStore(db);
  return created;
}

export async function updateEvent(eventId, payload) {
  if (!isValidId(eventId)) return null;
  if (storageMode === 'mongodb') {
    if (!mongoose.isValidObjectId(eventId)) return null;
    const doc = await EventModel.findByIdAndUpdate(eventId, payload, {
      new: true,
      runValidators: true,
    });
    return doc ? doc.toJSON() : null;
  }
  const db = loadJsonStore();
  const idx = db.events.findIndex((e) => e.id === eventId);
  if (idx === -1) return null;
  db.events[idx] = { ...db.events[idx], ...payload };
  persistJsonStore(db);
  return db.events[idx];
}

export async function deleteEvent(eventId) {
  if (!isValidId(eventId)) return false;
  if (storageMode === 'mongodb') {
    if (!mongoose.isValidObjectId(eventId)) return false;
    const deleted = await EventModel.findByIdAndDelete(eventId);
    if (!deleted) return false;
    await Promise.all([
      TaskModel.deleteMany({ eventId }),
      VendorModel.deleteMany({ eventId }),
      ScheduleItemModel.deleteMany({ eventId }),
      BudgetCategoryModel.deleteMany({ eventId }),
      ExpenseModel.deleteMany({ eventId }),
    ]);
    return true;
  }
  const db = loadJsonStore();
  const before = db.events.length;
  db.events = db.events.filter((e) => e.id !== eventId);
  if (db.events.length === before) return false;
  db.tasks = db.tasks.filter((t) => t.eventId !== eventId);
  db.vendors = db.vendors.filter((v) => v.eventId !== eventId);
  db.schedule = db.schedule.filter((s) => s.eventId !== eventId);
  db.budgetCategories = db.budgetCategories.filter((c) => c.eventId !== eventId);
  db.expenses = db.expenses.filter((x) => x.eventId !== eventId);
  persistJsonStore(db);
  return true;
}

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

export async function listTasks(eventId) {
  if (!isValidId(eventId)) return [];
  if (storageMode === 'mongodb') {
    const docs = await TaskModel.find({ eventId }).sort({ dueDate: 1, createdAt: 1 });
    return docs.map((d) => d.toJSON());
  }
  return loadJsonStore().tasks.filter((t) => t.eventId === eventId);
}

export async function createTask(eventId, payload) {
  if (storageMode === 'mongodb') {
    const doc = await TaskModel.create({ eventId, ...payload });
    return doc.toJSON();
  }
  const db = loadJsonStore();
  const created = { id: generateId('tsk'), eventId, ...payload };
  db.tasks.push(created);
  persistJsonStore(db);
  return created;
}

export async function updateTask(taskId, payload) {
  if (!isValidId(taskId)) return null;
  if (storageMode === 'mongodb') {
    if (!mongoose.isValidObjectId(taskId)) return null;
    const doc = await TaskModel.findByIdAndUpdate(taskId, payload, {
      new: true,
      runValidators: true,
    });
    return doc ? doc.toJSON() : null;
  }
  const db = loadJsonStore();
  const idx = db.tasks.findIndex((t) => t.id === taskId);
  if (idx === -1) return null;
  db.tasks[idx] = { ...db.tasks[idx], ...payload };
  persistJsonStore(db);
  return db.tasks[idx];
}

export async function deleteTask(taskId) {
  if (!isValidId(taskId)) return false;
  if (storageMode === 'mongodb') {
    if (!mongoose.isValidObjectId(taskId)) return false;
    const deleted = await TaskModel.findByIdAndDelete(taskId);
    return Boolean(deleted);
  }
  const db = loadJsonStore();
  const before = db.tasks.length;
  db.tasks = db.tasks.filter((t) => t.id !== taskId);
  if (db.tasks.length === before) return false;
  persistJsonStore(db);
  return true;
}

// ---------------------------------------------------------------------------
// Vendors
// ---------------------------------------------------------------------------

export async function listVendors(eventId) {
  if (!isValidId(eventId)) return [];
  if (storageMode === 'mongodb') {
    const docs = await VendorModel.find({ eventId }).sort({ name: 1 });
    return docs.map((d) => d.toJSON());
  }
  return loadJsonStore().vendors.filter((v) => v.eventId === eventId);
}

export async function createVendor(eventId, payload) {
  if (storageMode === 'mongodb') {
    const doc = await VendorModel.create({ eventId, ...payload });
    return doc.toJSON();
  }
  const db = loadJsonStore();
  const created = { id: generateId('vnd'), eventId, ...payload };
  db.vendors.push(created);
  persistJsonStore(db);
  return created;
}

export async function updateVendor(vendorId, payload) {
  if (!isValidId(vendorId)) return null;
  if (storageMode === 'mongodb') {
    if (!mongoose.isValidObjectId(vendorId)) return null;
    const doc = await VendorModel.findByIdAndUpdate(vendorId, payload, {
      new: true,
      runValidators: true,
    });
    return doc ? doc.toJSON() : null;
  }
  const db = loadJsonStore();
  const idx = db.vendors.findIndex((v) => v.id === vendorId);
  if (idx === -1) return null;
  db.vendors[idx] = { ...db.vendors[idx], ...payload };
  persistJsonStore(db);
  return db.vendors[idx];
}

export async function deleteVendor(vendorId) {
  if (!isValidId(vendorId)) return false;
  if (storageMode === 'mongodb') {
    if (!mongoose.isValidObjectId(vendorId)) return false;
    const deleted = await VendorModel.findByIdAndDelete(vendorId);
    return Boolean(deleted);
  }
  const db = loadJsonStore();
  const before = db.vendors.length;
  db.vendors = db.vendors.filter((v) => v.id !== vendorId);
  if (db.vendors.length === before) return false;
  persistJsonStore(db);
  return true;
}

// ---------------------------------------------------------------------------
// Schedule / Timeline
// ---------------------------------------------------------------------------

export async function listSchedule(eventId) {
  if (!isValidId(eventId)) return [];
  let items;
  if (storageMode === 'mongodb') {
    const docs = await ScheduleItemModel.find({ eventId });
    items = docs.map((d) => d.toJSON());
  } else {
    items = loadJsonStore().schedule.filter((s) => s.eventId === eventId);
  }
  return sortScheduleChronologically(items);
}

export async function createScheduleItem(eventId, payload) {
  if (storageMode === 'mongodb') {
    const doc = await ScheduleItemModel.create({ eventId, ...payload });
    return doc.toJSON();
  }
  const db = loadJsonStore();
  const created = { id: generateId('sch'), eventId, ...payload };
  db.schedule.push(created);
  persistJsonStore(db);
  return created;
}

export async function updateScheduleItem(itemId, payload) {
  if (!isValidId(itemId)) return null;
  if (storageMode === 'mongodb') {
    if (!mongoose.isValidObjectId(itemId)) return null;
    const doc = await ScheduleItemModel.findByIdAndUpdate(itemId, payload, {
      new: true,
      runValidators: true,
    });
    return doc ? doc.toJSON() : null;
  }
  const db = loadJsonStore();
  const idx = db.schedule.findIndex((s) => s.id === itemId);
  if (idx === -1) return null;
  db.schedule[idx] = { ...db.schedule[idx], ...payload };
  persistJsonStore(db);
  return db.schedule[idx];
}

export async function deleteScheduleItem(itemId) {
  if (!isValidId(itemId)) return false;
  if (storageMode === 'mongodb') {
    if (!mongoose.isValidObjectId(itemId)) return false;
    const deleted = await ScheduleItemModel.findByIdAndDelete(itemId);
    return Boolean(deleted);
  }
  const db = loadJsonStore();
  const before = db.schedule.length;
  db.schedule = db.schedule.filter((s) => s.id !== itemId);
  if (db.schedule.length === before) return false;
  persistJsonStore(db);
  return true;
}

// ---------------------------------------------------------------------------
// Budget Categories
// ---------------------------------------------------------------------------

export async function listBudgetCategories(eventId) {
  if (!isValidId(eventId)) return [];
  if (storageMode === 'mongodb') {
    const docs = await BudgetCategoryModel.find({ eventId }).sort({ category: 1 });
    return docs.map((d) => d.toJSON());
  }
  return loadJsonStore().budgetCategories.filter((c) => c.eventId === eventId);
}

export async function upsertBudgetCategory(eventId, payload) {
  if (storageMode === 'mongodb') {
    const existing = await BudgetCategoryModel.findOne({
      eventId,
      category: new RegExp(`^${payload.category.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
    });
    if (existing) {
      existing.category = payload.category;
      existing.allocatedAmount = payload.allocatedAmount;
      await existing.save();
      return existing.toJSON();
    }
    const created = await BudgetCategoryModel.create({ eventId, ...payload });
    return created.toJSON();
  }
  const db = loadJsonStore();
  const target = payload.category.toLowerCase();
  const idx = db.budgetCategories.findIndex(
    (c) => c.eventId === eventId && c.category.toLowerCase() === target
  );
  if (idx !== -1) {
    db.budgetCategories[idx] = {
      ...db.budgetCategories[idx],
      category: payload.category,
      allocatedAmount: payload.allocatedAmount,
    };
    persistJsonStore(db);
    return db.budgetCategories[idx];
  }
  const created = { id: generateId('cat'), eventId, ...payload };
  db.budgetCategories.push(created);
  persistJsonStore(db);
  return created;
}

export async function deleteBudgetCategory(categoryId) {
  if (!isValidId(categoryId)) return false;
  if (storageMode === 'mongodb') {
    if (!mongoose.isValidObjectId(categoryId)) return false;
    const deleted = await BudgetCategoryModel.findByIdAndDelete(categoryId);
    return Boolean(deleted);
  }
  const db = loadJsonStore();
  const before = db.budgetCategories.length;
  db.budgetCategories = db.budgetCategories.filter((c) => c.id !== categoryId);
  if (db.budgetCategories.length === before) return false;
  persistJsonStore(db);
  return true;
}

// ---------------------------------------------------------------------------
// Expenses
// ---------------------------------------------------------------------------

export async function listExpenses(eventId) {
  if (!isValidId(eventId)) return [];
  if (storageMode === 'mongodb') {
    const docs = await ExpenseModel.find({ eventId }).sort({ date: -1, createdAt: -1 });
    return docs.map((d) => d.toJSON());
  }
  return loadJsonStore()
    .expenses.filter((x) => x.eventId === eventId)
    .slice()
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

export async function createExpense(eventId, payload) {
  if (storageMode === 'mongodb') {
    const doc = await ExpenseModel.create({ eventId, ...payload });
    return doc.toJSON();
  }
  const db = loadJsonStore();
  const created = { id: generateId('exp'), eventId, ...payload };
  db.expenses.push(created);
  persistJsonStore(db);
  return created;
}

export async function updateExpense(expenseId, payload) {
  if (!isValidId(expenseId)) return null;
  if (storageMode === 'mongodb') {
    if (!mongoose.isValidObjectId(expenseId)) return null;
    const doc = await ExpenseModel.findByIdAndUpdate(expenseId, payload, {
      new: true,
      runValidators: true,
    });
    return doc ? doc.toJSON() : null;
  }
  const db = loadJsonStore();
  const idx = db.expenses.findIndex((x) => x.id === expenseId);
  if (idx === -1) return null;
  db.expenses[idx] = { ...db.expenses[idx], ...payload };
  persistJsonStore(db);
  return db.expenses[idx];
}

export async function deleteExpense(expenseId) {
  if (!isValidId(expenseId)) return false;
  if (storageMode === 'mongodb') {
    if (!mongoose.isValidObjectId(expenseId)) return false;
    const deleted = await ExpenseModel.findByIdAndDelete(expenseId);
    return Boolean(deleted);
  }
  const db = loadJsonStore();
  const before = db.expenses.length;
  db.expenses = db.expenses.filter((x) => x.id !== expenseId);
  if (db.expenses.length === before) return false;
  persistJsonStore(db);
  return true;
}

// ---------------------------------------------------------------------------
// Aggregated Event Workspace Bundle
// ---------------------------------------------------------------------------

export async function getEventWorkspace(eventId) {
  const event = await getEventById(eventId);
  if (!event) return null;

  const [tasks, vendors, schedule, budgetCategories, expenses] = await Promise.all([
    listTasks(eventId),
    listVendors(eventId),
    listSchedule(eventId),
    listBudgetCategories(eventId),
    listExpenses(eventId),
  ]);

  const kpis = computeEventKpis(event, expenses, tasks);
  const categoryBreakdown = computeCategoryBreakdown(budgetCategories, expenses);
  const vendorSummary = computeVendorSummary(vendors);

  return {
    event,
    kpis,
    categoryBreakdown,
    vendorSummary,
    tasks,
    vendors,
    schedule,
    budgetCategories,
    expenses,
  };
}
