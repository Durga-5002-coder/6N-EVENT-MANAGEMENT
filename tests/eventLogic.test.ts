import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeEventKpis,
  computeCategoryBreakdown,
  computeVendorSummary,
  filterAndSortTasks,
  sortScheduleChronologically,
  parseTimeSlotMinutes,
  validateEventPayload,
  validateTaskPayload,
  validateVendorPayload,
  validateExpensePayload,
  hasUnsafeKeys,
  NATION_CURRENCIES,
  getNationByCode,
  formatCurrency,
} from '../public/js/eventLogic.js';

test('computeEventKpis calculates budget, expenses, remaining funds, and task completion', () => {
  const kpis = computeEventKpis(
    { totalBudget: 10000 },
    [{ amount: 2500.5 }, { amount: 1499.5 }],
    [
      { status: 'Completed' },
      { status: 'In Progress' },
      { status: 'Completed' },
      { status: 'Pending' },
    ]
  );

  assert.equal(kpis.totalBudget, 10000);
  assert.equal(kpis.totalExpenses, 4000);
  assert.equal(kpis.remainingFunds, 6000);
  assert.equal(kpis.isOverBudget, false);
  assert.equal(kpis.overageAmount, 0);
  assert.equal(kpis.budgetUsedPercent, 40);
  assert.equal(kpis.completedTasks, 2);
  assert.equal(kpis.totalTasks, 4);
  assert.equal(kpis.taskCompletionPercent, 50);
});

test('computeEventKpis triggers over-budget flag and exact overage when expenses exceed budget', () => {
  const kpis = computeEventKpis(
    { totalBudget: 5000 },
    [{ amount: 3200 }, { amount: 2350.75 }],
    []
  );

  assert.equal(kpis.totalExpenses, 5550.75);
  assert.equal(kpis.remainingFunds, -550.75);
  assert.equal(kpis.isOverBudget, true);
  assert.equal(kpis.overageAmount, 550.75);
  assert.equal(kpis.budgetUsedPercent, 111);
});

test('computeCategoryBreakdown reconciles allocated categories and unallocated expenses', () => {
  const breakdown = computeCategoryBreakdown(
    [
      { id: 'c1', category: 'Venue', allocatedAmount: 5000 },
      { id: 'c2', category: 'Catering', allocatedAmount: 2000 },
    ],
    [
      { category: 'Venue', amount: 3000 },
      { category: 'Catering', amount: 2500 },
      { category: 'Lighting', amount: 400 },
    ]
  );

  assert.equal(breakdown.length, 3);
  const venue = breakdown.find((c) => c.category === 'Venue');
  const catering = breakdown.find((c) => c.category === 'Catering');
  const lighting = breakdown.find((c) => c.category === 'Lighting');

  assert.equal(venue.remaining, 2000);
  assert.equal(venue.isOverBudget, false);
  assert.equal(venue.percentUsed, 60);

  assert.equal(catering.remaining, -500);
  assert.equal(catering.isOverBudget, true);
  assert.equal(catering.barWidthPercent, 100);

  assert.equal(lighting.allocatedAmount, 0);
  assert.equal(lighting.spentAmount, 400);
  assert.equal(lighting.isOverBudget, true);
});

test('computeVendorSummary tallies agreed costs and payment status counts', () => {
  const summary = computeVendorSummary([
    { agreedCost: 4000, paymentStatus: 'Paid' },
    { agreedCost: 2500, paymentStatus: 'Partial' },
    { agreedCost: 1500, paymentStatus: 'Pending' },
    { agreedCost: 1000, paymentStatus: 'Paid' },
  ]);

  assert.equal(summary.totalVendors, 4);
  assert.equal(summary.totalAgreed, 9000);
  assert.equal(summary.paidCount, 2);
  assert.equal(summary.partialCount, 1);
  assert.equal(summary.pendingCount, 1);
});

test('filterAndSortTasks filters by status, priority, search text, and orders by status/dueDate', () => {
  const tasks = [
    { title: 'Print badges', status: 'Pending', priority: 'Low', dueDate: '2026-12-10' },
    { title: 'Finalize AV cues', status: 'In Progress', priority: 'High', dueDate: '2026-12-08' },
    { title: 'Approve menu', status: 'Completed', priority: 'High', dueDate: '2026-12-01' },
    { title: 'Confirm microphones', status: 'Pending', priority: 'High', dueDate: '2026-12-05' },
  ];

  const highOnly = filterAndSortTasks(tasks, { priority: 'High' });
  assert.deepEqual(
    highOnly.map((t) => t.title),
    ['Finalize AV cues', 'Confirm microphones', 'Approve menu']
  );

  const pendingHigh = filterAndSortTasks(tasks, { status: 'Pending', priority: 'High' });
  assert.equal(pendingHigh.length, 1);
  assert.equal(pendingHigh[0].title, 'Confirm microphones');

  const searched = filterAndSortTasks(tasks, { query: 'badge' });
  assert.equal(searched.length, 1);
  assert.equal(searched[0].title, 'Print badges');
});

test('sortScheduleChronologically sorts 24h and 12h time slots accurately', () => {
  assert.equal(parseTimeSlotMinutes('08:30'), 510);
  assert.equal(parseTimeSlotMinutes('2:15 PM'), 855);
  assert.equal(parseTimeSlotMinutes('12:00 AM'), 0);

  const sorted = sortScheduleChronologically([
    { timeSlot: '14:00', title: 'Afternoon Panel' },
    { timeSlot: '08:00', title: 'Registration' },
    { timeSlot: '11:30', title: 'Showcase' },
  ]);

  assert.deepEqual(
    sorted.map((s) => s.title),
    ['Registration', 'Showcase', 'Afternoon Panel']
  );
});

test('payload validators reject invalid inputs and NoSQL operator keys', () => {
  assert.equal(hasUnsafeKeys({ $gt: '' }), true);
  assert.equal(hasUnsafeKeys({ nested: { $where: '1==1' } }), true);
  assert.equal(hasUnsafeKeys({ title: 'Safe Title' }), false);

  const badEvent = validateEventPayload({ name: '', date: '2026-12-01', venue: 'Hall', totalBudget: -50 });
  assert.ok(badEvent.error);

  const badExpense = validateExpensePayload({ title: 'Test', category: 'Venue', amount: 0, date: '2026-12-01' });
  assert.ok(badExpense.error);

  const badTask = validateTaskPayload({ title: 'Test', status: 'InvalidStatus' });
  assert.ok(badTask.error);

  const badVendor = validateVendorPayload({
    name: 'Acme',
    serviceCategory: 'Decor',
    contactInfo: 'a@b.com',
    agreedCost: 100,
    paymentStatus: 'Unknown',
  });
  assert.ok(badVendor.error);

  const goodEvent = validateEventPayload({
    name: 'Launch Gala',
    date: '2026-12-10',
    venue: 'North Hall',
    totalBudget: 12000,
    description: 'Annual celebration',
  });
  assert.equal(goodEvent.error, undefined);
  assert.equal(goodEvent.data.totalBudget, 12000);
});

test('nation currency lookup and formatting switch accurately for India, USA, UK, EU, and Japan', () => {
  assert.ok(NATION_CURRENCIES.length >= 10);

  const india = getNationByCode('IN');
  assert.equal(india.name, 'India');
  assert.equal(india.currencyCode, 'INR');
  assert.equal(formatCurrency(150000, 'IN'), '₹1,50,000');
  assert.equal(formatCurrency(-1830, 'IN'), '-₹1,830');

  const usa = getNationByCode('US');
  assert.equal(usa.currencyCode, 'USD');
  assert.equal(formatCurrency(48000, 'US'), '$48,000');

  const uk = getNationByCode('GB');
  assert.equal(uk.currencyCode, 'GBP');
  assert.equal(formatCurrency(48000, 'GB'), '£48,000');

  const eu = getNationByCode('EU');
  assert.equal(eu.currencyCode, 'EUR');
  assert.equal(formatCurrency(48000, 'EU'), '€48,000');

  const japan = getNationByCode('JP');
  assert.equal(japan.currencyCode, 'JPY');
  assert.equal(formatCurrency(48000, 'JP'), '￥48,000');

  // Unknown codes gracefully default to US / USD
  assert.equal(getNationByCode('UNKNOWN').code, 'US');
});
