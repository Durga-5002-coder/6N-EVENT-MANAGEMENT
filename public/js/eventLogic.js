/**
 * 6N EVENT MANAGEMENT — Shared Pure Business Logic & Validation Module
 * Used by both the Express backend (Node ESM) and the Vanilla JS frontend.
 */

export const TASK_STATUSES = ['Pending', 'In Progress', 'Completed'];
export const TASK_PRIORITIES = ['Low', 'Medium', 'High'];
export const PAYMENT_STATUSES = ['Paid', 'Partial', 'Pending'];
export const DEFAULT_CATEGORIES = [
  'Venue',
  'Catering',
  'Audio/Visual',
  'Decor',
  'Photography',
  'Marketing',
  'Entertainment',
  'Logistics',
];

export const DEFAULT_NATION_CODE = 'US';

const DEFAULT_NATION = {
  code: 'US',
  name: 'United States',
  currencyCode: 'USD',
  currencyName: 'US Dollar',
  symbol: '$',
  locale: 'en-US',
  maxFractionDigits: 2,
};

export const NATION_CURRENCIES = [
  { code: 'IN', name: 'India', currencyCode: 'INR', currencyName: 'Indian Rupee', symbol: '₹', locale: 'en-IN', maxFractionDigits: 2 },
  DEFAULT_NATION,
  { code: 'GB', name: 'United Kingdom', currencyCode: 'GBP', currencyName: 'British Pound', symbol: '£', locale: 'en-GB', maxFractionDigits: 2 },
  { code: 'EU', name: 'European Union', currencyCode: 'EUR', currencyName: 'Euro', symbol: '€', locale: 'en-IE', maxFractionDigits: 2 },
  { code: 'CA', name: 'Canada', currencyCode: 'CAD', currencyName: 'Canadian Dollar', symbol: 'CA$', locale: 'en-CA', maxFractionDigits: 2 },
  { code: 'AU', name: 'Australia', currencyCode: 'AUD', currencyName: 'Australian Dollar', symbol: 'A$', locale: 'en-AU', maxFractionDigits: 2 },
  { code: 'AE', name: 'United Arab Emirates', currencyCode: 'AED', currencyName: 'UAE Dirham', symbol: 'AED', locale: 'en-AE', maxFractionDigits: 2 },
  { code: 'SG', name: 'Singapore', currencyCode: 'SGD', currencyName: 'Singapore Dollar', symbol: 'S$', locale: 'en-SG', maxFractionDigits: 2 },
  { code: 'JP', name: 'Japan', currencyCode: 'JPY', currencyName: 'Japanese Yen', symbol: '¥', locale: 'ja-JP', maxFractionDigits: 0 },
  { code: 'BR', name: 'Brazil', currencyCode: 'BRL', currencyName: 'Brazilian Real', symbol: 'R$', locale: 'pt-BR', maxFractionDigits: 2 },
  { code: 'ZA', name: 'South Africa', currencyCode: 'ZAR', currencyName: 'South African Rand', symbol: 'R', locale: 'en-ZA', maxFractionDigits: 2 },
  { code: 'MX', name: 'Mexico', currencyCode: 'MXN', currencyName: 'Mexican Peso', symbol: 'MX$', locale: 'es-MX', maxFractionDigits: 2 },
];

/**
 * Look up nation & currency metadata by 2-letter nation code (e.g. "IN", "US")
 * or 3-letter ISO currency code (e.g. "INR", "USD"). Defaults to United States (USD).
 * @param {string} codeOrCurrency
 */
export function getNationByCode(codeOrCurrency) {
  const normalized = String(codeOrCurrency || '').trim().toUpperCase();
  return (
    NATION_CURRENCIES.find((n) => n.code === normalized || n.currencyCode === normalized) ??
    DEFAULT_NATION
  );
}

/**
 * Round a currency figure to 2 decimal places safely.
 * @param {number} value
 * @returns {number}
 */
export function roundCurrency(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

/**
 * Format a numeric value in the active nation's currency and locale.
 * @param {number} amount
 * @param {string} [nationOrCurrency='US']
 * @returns {string}
 */
export function formatCurrency(amount, nationOrCurrency = DEFAULT_NATION_CODE) {
  const nation = getNationByCode(nationOrCurrency);
  const num = roundCurrency(amount);
  const abs = Math.abs(num);
  const allowDecimals = nation.maxFractionDigits > 0;
  const minFraction = allowDecimals && abs % 1 !== 0 ? 2 : 0;
  const maxFraction = allowDecimals ? 2 : 0;

  const formatted = new Intl.NumberFormat(nation.locale, {
    style: 'currency',
    currency: nation.currencyCode,
    minimumFractionDigits: minFraction,
    maximumFractionDigits: maxFraction,
  }).format(abs);
  return num < 0 ? `-${formatted}` : formatted;
}

/**
 * Parse a time slot string like "09:30", "14:00", or "09:30 - 10:15" into minutes since midnight for sorting.
 * @param {string} timeSlot
 * @returns {number}
 */
export function parseTimeSlotMinutes(timeSlot) {
  if (typeof timeSlot !== 'string') return Number.MAX_SAFE_INTEGER;
  const trimmed = timeSlot.trim();
  // Match 12-hour format e.g. "9:30 AM" or "2:15 PM"
  const ampmMatch = trimmed.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (ampmMatch) {
    let hours = parseInt(ampmMatch[1], 10);
    const minutes = parseInt(ampmMatch[2], 10);
    const period = ampmMatch[3].toUpperCase();
    if (period === 'PM' && hours < 12) hours += 12;
    if (period === 'AM' && hours === 12) hours = 0;
    return hours * 60 + minutes;
  }
  // Match 24-hour format e.g. "09:30" or "09:30 - 10:30"
  const match24 = trimmed.match(/^(\d{1,2}):(\d{2})/);
  if (match24) {
    const hours = parseInt(match24[1], 10);
    const minutes = parseInt(match24[2], 10);
    if (hours >= 0 && hours <= 24 && minutes >= 0 && minutes < 60) {
      return hours * 60 + minutes;
    }
  }
  return Number.MAX_SAFE_INTEGER;
}

/**
 * Compute top-level KPI metrics for an event.
 * @param {{ totalBudget?: number }} event
 * @param {Array<{ amount: number }>} expenses
 * @param {Array<{ status: string }>} tasks
 */
export function computeEventKpis(event, expenses = [], tasks = []) {
  const totalBudget = roundCurrency(event?.totalBudget ?? 0);
  const totalExpenses = roundCurrency(
    expenses.reduce((sum, item) => sum + (Number(item?.amount) || 0), 0)
  );
  const remainingFunds = roundCurrency(totalBudget - totalExpenses);
  const isOverBudget = remainingFunds < 0;
  const overageAmount = isOverBudget ? roundCurrency(Math.abs(remainingFunds)) : 0;
  const budgetUsedPercent =
    totalBudget > 0
      ? Math.round((totalExpenses / totalBudget) * 1000) / 10
      : totalExpenses > 0
        ? 100
        : 0;

  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t?.status === 'Completed').length;
  const taskCompletionPercent =
    totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  return {
    totalBudget,
    totalExpenses,
    remainingFunds,
    isOverBudget,
    overageAmount,
    budgetUsedPercent,
    totalTasks,
    completedTasks,
    taskCompletionPercent,
  };
}

/**
 * Compute per-category budget allocation vs. actual expenses breakdown.
 * Includes categories that have expenses even if no explicit limit was set yet.
 * @param {Array<{ id?: string, category: string, allocatedAmount: number }>} categories
 * @param {Array<{ category: string, amount: number }>} expenses
 */
export function computeCategoryBreakdown(categories = [], expenses = []) {
  const map = new Map();

  for (const cat of categories) {
    const name = String(cat.category || '').trim();
    if (!name) continue;
    map.set(name.toLowerCase(), {
      id: cat.id || null,
      category: name,
      allocatedAmount: roundCurrency(cat.allocatedAmount ?? 0),
      spentAmount: 0,
      expenseCount: 0,
    });
  }

  for (const exp of expenses) {
    const name = String(exp.category || 'Uncategorized').trim() || 'Uncategorized';
    const key = name.toLowerCase();
    if (!map.has(key)) {
      map.set(key, {
        id: null,
        category: name,
        allocatedAmount: 0,
        spentAmount: 0,
        expenseCount: 0,
      });
    }
    const entry = map.get(key);
    entry.spentAmount = roundCurrency(entry.spentAmount + (Number(exp.amount) || 0));
    entry.expenseCount += 1;
  }

  return Array.from(map.values()).map((row) => {
    const remaining = roundCurrency(row.allocatedAmount - row.spentAmount);
    const isOverBudget =
      row.allocatedAmount > 0 ? row.spentAmount > row.allocatedAmount : row.spentAmount > 0;
    const rawPercent =
      row.allocatedAmount > 0
        ? Math.round((row.spentAmount / row.allocatedAmount) * 1000) / 10
        : row.spentAmount > 0
          ? 100
          : 0;
    return {
      ...row,
      remaining,
      isOverBudget,
      percentUsed: rawPercent,
      barWidthPercent: Math.min(100, Math.max(0, rawPercent)),
    };
  });
}

/**
 * Compute vendor summary statistics for an event.
 * @param {Array<{ agreedCost: number, paymentStatus: string }>} vendors
 */
export function computeVendorSummary(vendors = []) {
  const totalAgreed = roundCurrency(
    vendors.reduce((sum, v) => sum + (Number(v?.agreedCost) || 0), 0)
  );
  const paidCount = vendors.filter((v) => v?.paymentStatus === 'Paid').length;
  const partialCount = vendors.filter((v) => v?.paymentStatus === 'Partial').length;
  const pendingCount = vendors.filter((v) => v?.paymentStatus === 'Pending').length;

  return {
    totalVendors: vendors.length,
    totalAgreed,
    paidCount,
    partialCount,
    pendingCount,
  };
}

/**
 * Filter and sort tasks by status, priority, search text, and due date.
 * @param {Array} tasks
 * @param {{ status?: string, priority?: string, query?: string }} filters
 */
export function filterAndSortTasks(tasks = [], filters = {}) {
  const statusFilter = filters.status && filters.status !== 'All' ? filters.status : null;
  const priorityFilter = filters.priority && filters.priority !== 'All' ? filters.priority : null;
  const query = (filters.query || '').trim().toLowerCase();

  const priorityRank = { High: 0, Medium: 1, Low: 2 };
  const statusRank = { 'In Progress': 0, Pending: 1, Completed: 2 };

  return tasks
    .filter((task) => {
      if (statusFilter && task.status !== statusFilter) return false;
      if (priorityFilter && task.priority !== priorityFilter) return false;
      if (query) {
        const hay = `${task.title || ''} ${task.assignee || ''} ${task.notes || ''}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    })
    .slice()
    .sort((a, b) => {
      const sDiff = (statusRank[a.status] ?? 9) - (statusRank[b.status] ?? 9);
      if (sDiff !== 0) return sDiff;
      const dateA = a.dueDate || '9999-12-31';
      const dateB = b.dueDate || '9999-12-31';
      if (dateA !== dateB) return dateA.localeCompare(dateB);
      return (priorityRank[a.priority] ?? 9) - (priorityRank[b.priority] ?? 9);
    });
}

/**
 * Sort schedule items chronologically by start time slot.
 * @param {Array<{ timeSlot: string, title?: string }>} items
 */
export function sortScheduleChronologically(items = []) {
  return items.slice().sort((a, b) => {
    const minA = parseTimeSlotMinutes(a.timeSlot);
    const minB = parseTimeSlotMinutes(b.timeSlot);
    if (minA !== minB) return minA - minB;
    return String(a.title || '').localeCompare(String(b.title || ''));
  });
}

/**
 * Reject unsafe prototype-pollution or MongoDB operator keys in user objects.
 * @param {unknown} obj
 */
export function hasUnsafeKeys(obj) {
  if (!obj || typeof obj !== 'object') return false;
  for (const key of Object.keys(obj)) {
    if (
      key.startsWith('$') ||
      key.includes('.') ||
      key === '__proto__' ||
      key === 'constructor' ||
      key === 'prototype'
    ) {
      return true;
    }
    if (typeof obj[key] === 'object' && obj[key] !== null && hasUnsafeKeys(obj[key])) {
      return true;
    }
  }
  return false;
}

/**
 * Sanitize a trimmed string within bounds.
 */
export function cleanString(val, maxLen = 200) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

/**
 * Validate event create/update payload.
 */
export function validateEventPayload(body) {
  if (!body || typeof body !== 'object' || hasUnsafeKeys(body)) {
    return { error: 'Invalid event payload.' };
  }
  const name = cleanString(body.name, 140);
  const date = cleanString(body.date, 30);
  const venue = cleanString(body.venue, 160);
  const description = cleanString(body.description || '', 800);
  const totalBudget = Number(body.totalBudget);

  if (!name) return { error: 'Event name is required.' };
  if (!date) return { error: 'Event date is required.' };
  if (!venue) return { error: 'Venue is required.' };
  if (!Number.isFinite(totalBudget) || totalBudget < 0) {
    return { error: 'Total budget must be a valid non-negative number.' };
  }

  return {
    data: {
      name,
      date,
      venue,
      totalBudget: roundCurrency(totalBudget),
      description,
    },
  };
}

/**
 * Validate task create/update payload.
 */
export function validateTaskPayload(body) {
  if (!body || typeof body !== 'object' || hasUnsafeKeys(body)) {
    return { error: 'Invalid task payload.' };
  }
  const title = cleanString(body.title, 180);
  const status = cleanString(body.status || 'Pending', 30);
  const priority = cleanString(body.priority || 'Medium', 20);
  const dueDate = cleanString(body.dueDate || '', 30);
  const assignee = cleanString(body.assignee || '', 100);
  const notes = cleanString(body.notes || '', 500);

  if (!title) return { error: 'Task title is required.' };
  if (!TASK_STATUSES.includes(status)) {
    return { error: `Task status must be one of: ${TASK_STATUSES.join(', ')}.` };
  }
  if (!TASK_PRIORITIES.includes(priority)) {
    return { error: `Task priority must be one of: ${TASK_PRIORITIES.join(', ')}.` };
  }

  return {
    data: { title, status, priority, dueDate, assignee, notes },
  };
}

/**
 * Validate vendor create/update payload.
 */
export function validateVendorPayload(body) {
  if (!body || typeof body !== 'object' || hasUnsafeKeys(body)) {
    return { error: 'Invalid vendor payload.' };
  }
  const name = cleanString(body.name, 140);
  const serviceCategory = cleanString(body.serviceCategory, 80);
  const contactInfo = cleanString(body.contactInfo, 180);
  const agreedCost = Number(body.agreedCost);
  const paymentStatus = cleanString(body.paymentStatus || 'Pending', 30);

  if (!name) return { error: 'Vendor name is required.' };
  if (!serviceCategory) return { error: 'Service category is required.' };
  if (!contactInfo) return { error: 'Contact info is required.' };
  if (!Number.isFinite(agreedCost) || agreedCost < 0) {
    return { error: 'Agreed cost must be a valid non-negative number.' };
  }
  if (!PAYMENT_STATUSES.includes(paymentStatus)) {
    return { error: `Payment status must be one of: ${PAYMENT_STATUSES.join(', ')}.` };
  }

  return {
    data: {
      name,
      serviceCategory,
      contactInfo,
      agreedCost: roundCurrency(agreedCost),
      paymentStatus,
    },
  };
}

/**
 * Validate schedule item create/update payload.
 */
export function validateSchedulePayload(body) {
  if (!body || typeof body !== 'object' || hasUnsafeKeys(body)) {
    return { error: 'Invalid schedule item payload.' };
  }
  const timeSlot = cleanString(body.timeSlot, 40);
  const endTime = cleanString(body.endTime || '', 40);
  const title = cleanString(body.title, 180);
  const location = cleanString(body.location, 140);
  const assignedLead = cleanString(body.assignedLead || '', 140);
  const notes = cleanString(body.notes || '', 400);

  if (!timeSlot) return { error: 'Time slot is required.' };
  if (!title) return { error: 'Activity title is required.' };
  if (!location) return { error: 'Location or stage is required.' };

  return {
    data: { timeSlot, endTime, title, location, assignedLead, notes },
  };
}

/**
 * Validate expense create/update payload.
 */
export function validateExpensePayload(body) {
  if (!body || typeof body !== 'object' || hasUnsafeKeys(body)) {
    return { error: 'Invalid expense payload.' };
  }
  const title = cleanString(body.title, 180);
  const category = cleanString(body.category, 80);
  const vendorName = cleanString(body.vendorName || '', 140);
  const vendorId = cleanString(body.vendorId || '', 64);
  const amount = Number(body.amount);
  const date = cleanString(body.date, 30);
  const notes = cleanString(body.notes || '', 500);

  if (!title) return { error: 'Expense title is required.' };
  if (!category) return { error: 'Expense category is required.' };
  if (!Number.isFinite(amount) || amount <= 0) {
    return { error: 'Expense amount must be greater than zero.' };
  }
  if (!date) return { error: 'Expense date is required.' };

  return {
    data: {
      title,
      category,
      vendorId,
      vendorName,
      amount: roundCurrency(amount),
      date,
      notes,
    },
  };
}

/**
 * Validate budget category allocation create/update payload.
 */
export function validateBudgetCategoryPayload(body) {
  if (!body || typeof body !== 'object' || hasUnsafeKeys(body)) {
    return { error: 'Invalid budget category payload.' };
  }
  const category = cleanString(body.category, 80);
  const allocatedAmount = Number(body.allocatedAmount);

  if (!category) return { error: 'Category name is required.' };
  if (!Number.isFinite(allocatedAmount) || allocatedAmount < 0) {
    return { error: 'Allocated budget must be a valid non-negative number.' };
  }

  return {
    data: {
      category,
      allocatedAmount: roundCurrency(allocatedAmount),
    },
  };
}
