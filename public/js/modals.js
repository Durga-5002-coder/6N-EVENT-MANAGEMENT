/**
 * 6N EVENT MANAGEMENT — Accessible Form & Confirmation Dialogs
 * Uses native <dialog> elements with full client-side and API error handling.
 */

import { el, clearNode } from './dom.js';
import {
  TASK_STATUSES,
  TASK_PRIORITIES,
  PAYMENT_STATUSES,
  DEFAULT_CATEGORIES,
  NATION_CURRENCIES,
  getNationByCode,
  formatCurrency,
} from './eventLogic.js';

const appModal = () => document.getElementById('app-modal');
const modalTitle = () => document.getElementById('modal-title');
const modalBody = () => document.getElementById('modal-body');

const confirmModal = () => document.getElementById('confirm-modal');
const confirmTitle = () => document.getElementById('confirm-title');
const confirmMessage = () => document.getElementById('confirm-message');
const confirmAcceptBtn = () => document.getElementById('confirm-accept-btn');

let activeConfirmResolver = null;

export function initDialogListeners() {
  const modal = appModal();
  const closeBtn = document.getElementById('modal-close-btn');
  closeBtn?.addEventListener('click', () => modal?.close());
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) modal.close();
  });

  const cModal = confirmModal();
  const cClose = document.getElementById('confirm-close-btn');
  const cCancel = document.getElementById('confirm-cancel-btn');
  const cAccept = confirmAcceptBtn();

  const finishConfirm = (result) => {
    cModal?.close();
    if (activeConfirmResolver) {
      const resolve = activeConfirmResolver;
      activeConfirmResolver = null;
      resolve(result);
    }
  };

  cClose?.addEventListener('click', () => finishConfirm(false));
  cCancel?.addEventListener('click', () => finishConfirm(false));
  cAccept?.addEventListener('click', () => finishConfirm(true));
  cModal?.addEventListener('cancel', () => finishConfirm(false));
}

export function openConfirmDialog({ title, message, confirmLabel = 'Delete' }) {
  return new Promise((resolve) => {
    activeConfirmResolver = resolve;
    confirmTitle().textContent = title;
    confirmMessage().textContent = message;
    confirmAcceptBtn().textContent = confirmLabel;
    confirmModal().showModal();
  });
}

function openFormDialog(title, formNode) {
  modalTitle().textContent = title;
  const body = modalBody();
  clearNode(body);
  body.appendChild(formNode);
  appModal().showModal();
}

export function closeFormDialog() {
  appModal()?.close();
}

function buildField(id, label, control) {
  return el(
    'div',
    { className: 'form-field' },
    el('label', { className: 'form-label', for: id }, label),
    control
  );
}

function wireFormSubmit(form, errorBox, submitBtn, onSubmit) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorBox.hidden = true;
    errorBox.textContent = '';

    const originalText = submitBtn.textContent;
    submitBtn.disabled = true;
    submitBtn.textContent = 'Saving...';
    try {
      await onSubmit(new FormData(form));
      closeFormDialog();
    } catch (err) {
      errorBox.textContent = err?.message || 'Unable to save record.';
      errorBox.hidden = false;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = originalText;
    }
  });
}

// ---------------------------------------------------------------------------
// Event Create / Edit Modal
// ---------------------------------------------------------------------------

export function openEventModal(existingEvent, onSave, currencyCode = 'USD') {
  const isEdit = Boolean(existingEvent);
  const errorBox = el('div', { className: 'form-error', role: 'alert', hidden: true });
  const submitBtn = el('button', { type: 'submit', className: 'btn btn-primary' }, isEdit ? 'Save Changes' : 'Create Event');

  const todayIso = new Date().toISOString().slice(0, 10);

  const form = el(
    'form',
    { className: 'form-grid', novalidate: true },
    errorBox,
    buildField(
      'event-name',
      'Event Name *',
      el('input', {
        id: 'event-name',
        name: 'name',
        type: 'text',
        className: 'input-control',
        required: true,
        maxlength: 140,
        placeholder: 'e.g., Spring Product Launch Summit',
        value: existingEvent?.name || '',
      })
    ),
    el(
      'div',
      { className: 'form-row-2' },
      buildField(
        'event-date',
        'Event Date *',
        el('input', {
          id: 'event-date',
          name: 'date',
          type: 'date',
          className: 'input-control',
          required: true,
          value: existingEvent?.date || todayIso,
        })
      ),
      buildField(
        'event-budget',
        `Total Budget (${currencyCode}) *`,
        el('input', {
          id: 'event-budget',
          name: 'totalBudget',
          type: 'number',
          step: '0.01',
          min: '0',
          className: 'input-control mono',
          required: true,
          placeholder: '25000',
          value: existingEvent?.totalBudget ?? '',
        })
      )
    ),
    buildField(
      'event-venue',
      'Venue *',
      el('input', {
        id: 'event-venue',
        name: 'venue',
        type: 'text',
        className: 'input-control',
        required: true,
        maxlength: 160,
        placeholder: 'e.g., Civic Center Auditorium',
        value: existingEvent?.venue || '',
      })
    ),
    buildField(
      'event-description',
      'Description',
      el(
        'textarea',
        {
          id: 'event-description',
          name: 'description',
          className: 'textarea-control',
          maxlength: 800,
          placeholder: 'Outline goals, expected attendance, and key deliverables...',
        },
        existingEvent?.description || ''
      )
    ),
    el(
      'div',
      { className: 'form-actions' },
      el('button', { type: 'button', className: 'btn btn-secondary', onClick: closeFormDialog }, 'Cancel'),
      submitBtn
    )
  );

  wireFormSubmit(form, errorBox, submitBtn, async (fd) => {
    const name = String(fd.get('name') || '').trim();
    const date = String(fd.get('date') || '').trim();
    const venue = String(fd.get('venue') || '').trim();
    const rawBudget = String(fd.get('totalBudget') || '').trim();
    const totalBudget = Number(rawBudget);
    const description = String(fd.get('description') || '').trim();

    if (!name) throw new Error('Event name is required.');
    if (!date) throw new Error('Event date is required.');
    if (!venue) throw new Error('Venue is required.');
    if (!rawBudget || !Number.isFinite(totalBudget) || totalBudget < 0) {
      throw new Error('Enter a valid non-negative total budget.');
    }

    await onSave({ name, date, venue, totalBudget, description });
  });

  openFormDialog(isEdit ? 'Edit Event' : 'Create New Event', form);
}

// ---------------------------------------------------------------------------
// Task Create / Edit Modal
// ---------------------------------------------------------------------------

export function openTaskModal(existingTask, onSave) {
  const isEdit = Boolean(existingTask);
  const errorBox = el('div', { className: 'form-error', role: 'alert', hidden: true });
  const submitBtn = el('button', { type: 'submit', className: 'btn btn-primary' }, isEdit ? 'Save Task' : 'Add Task');

  const form = el(
    'form',
    { className: 'form-grid', novalidate: true },
    errorBox,
    buildField(
      'task-title',
      'Task Title *',
      el('input', {
        id: 'task-title',
        name: 'title',
        type: 'text',
        className: 'input-control',
        required: true,
        maxlength: 180,
        placeholder: 'e.g., Confirm keynote microphone setup',
        value: existingTask?.title || '',
      })
    ),
    el(
      'div',
      { className: 'form-row-2' },
      buildField(
        'task-status',
        'Status',
        el(
          'select',
          { id: 'task-status', name: 'status', className: 'select-control' },
          TASK_STATUSES.map((s) =>
            el('option', { value: s, selected: (existingTask?.status || 'Pending') === s }, s)
          )
        )
      ),
      buildField(
        'task-priority',
        'Priority',
        el(
          'select',
          { id: 'task-priority', name: 'priority', className: 'select-control' },
          TASK_PRIORITIES.map((p) =>
            el('option', { value: p, selected: (existingTask?.priority || 'Medium') === p }, p)
          )
        )
      )
    ),
    el(
      'div',
      { className: 'form-row-2' },
      buildField(
        'task-due',
        'Due Date',
        el('input', {
          id: 'task-due',
          name: 'dueDate',
          type: 'date',
          className: 'input-control',
          value: existingTask?.dueDate || '',
        })
      ),
      buildField(
        'task-assignee',
        'Assignee / Lead',
        el('input', {
          id: 'task-assignee',
          name: 'assignee',
          type: 'text',
          className: 'input-control',
          maxlength: 100,
          placeholder: 'e.g., Elena Rostova',
          value: existingTask?.assignee || '',
        })
      )
    ),
    buildField(
      'task-notes',
      'Notes',
      el(
        'textarea',
        {
          id: 'task-notes',
          name: 'notes',
          className: 'textarea-control',
          maxlength: 500,
          placeholder: 'Additional context or handoff details...',
        },
        existingTask?.notes || ''
      )
    ),
    el(
      'div',
      { className: 'form-actions' },
      el('button', { type: 'button', className: 'btn btn-secondary', onClick: closeFormDialog }, 'Cancel'),
      submitBtn
    )
  );

  wireFormSubmit(form, errorBox, submitBtn, async (fd) => {
    const title = String(fd.get('title') || '').trim();
    if (!title) throw new Error('Task title is required.');
    await onSave({
      title,
      status: String(fd.get('status') || 'Pending'),
      priority: String(fd.get('priority') || 'Medium'),
      dueDate: String(fd.get('dueDate') || '').trim(),
      assignee: String(fd.get('assignee') || '').trim(),
      notes: String(fd.get('notes') || '').trim(),
    });
  });

  openFormDialog(isEdit ? 'Edit Task' : 'Add Task', form);
}

// ---------------------------------------------------------------------------
// Vendor Create / Edit Modal
// ---------------------------------------------------------------------------

export function openVendorModal(existingVendor, onSave, currencyCode = 'USD') {
  const isEdit = Boolean(existingVendor);
  const errorBox = el('div', { className: 'form-error', role: 'alert', hidden: true });
  const submitBtn = el('button', { type: 'submit', className: 'btn btn-primary' }, isEdit ? 'Save Vendor' : 'Add Vendor');

  const categoryDatalist = el(
    'datalist',
    { id: 'vendor-category-options' },
    DEFAULT_CATEGORIES.map((c) => el('option', { value: c }))
  );

  const form = el(
    'form',
    { className: 'form-grid', novalidate: true },
    errorBox,
    categoryDatalist,
    buildField(
      'vendor-name',
      'Vendor Name *',
      el('input', {
        id: 'vendor-name',
        name: 'name',
        type: 'text',
        className: 'input-control',
        required: true,
        maxlength: 140,
        placeholder: 'e.g., Saffron & Slate Culinary',
        value: existingVendor?.name || '',
      })
    ),
    el(
      'div',
      { className: 'form-row-2' },
      buildField(
        'vendor-category',
        'Service Category *',
        el('input', {
          id: 'vendor-category',
          name: 'serviceCategory',
          type: 'text',
          list: 'vendor-category-options',
          className: 'input-control',
          required: true,
          maxlength: 80,
          placeholder: 'Catering, Decor, Venue...',
          value: existingVendor?.serviceCategory || '',
        })
      ),
      buildField(
        'vendor-cost',
        `Agreed Cost (${currencyCode}) *`,
        el('input', {
          id: 'vendor-cost',
          name: 'agreedCost',
          type: 'number',
          step: '0.01',
          min: '0',
          className: 'input-control mono',
          required: true,
          placeholder: '5000',
          value: existingVendor?.agreedCost ?? '',
        })
      )
    ),
    el(
      'div',
      { className: 'form-row-2' },
      buildField(
        'vendor-contact',
        'Contact Info *',
        el('input', {
          id: 'vendor-contact',
          name: 'contactInfo',
          type: 'text',
          className: 'input-control',
          required: true,
          maxlength: 180,
          placeholder: 'email@vendor.com · (555) 123-4567',
          value: existingVendor?.contactInfo || '',
        })
      ),
      buildField(
        'vendor-payment',
        'Payment Status',
        el(
          'select',
          { id: 'vendor-payment', name: 'paymentStatus', className: 'select-control' },
          PAYMENT_STATUSES.map((s) =>
            el('option', { value: s, selected: (existingVendor?.paymentStatus || 'Pending') === s }, s)
          )
        )
      )
    ),
    el(
      'div',
      { className: 'form-actions' },
      el('button', { type: 'button', className: 'btn btn-secondary', onClick: closeFormDialog }, 'Cancel'),
      submitBtn
    )
  );

  wireFormSubmit(form, errorBox, submitBtn, async (fd) => {
    const name = String(fd.get('name') || '').trim();
    const serviceCategory = String(fd.get('serviceCategory') || '').trim();
    const contactInfo = String(fd.get('contactInfo') || '').trim();
    const rawCost = String(fd.get('agreedCost') || '').trim();
    const agreedCost = Number(rawCost);
    const paymentStatus = String(fd.get('paymentStatus') || 'Pending');

    if (!name) throw new Error('Vendor name is required.');
    if (!serviceCategory) throw new Error('Service category is required.');
    if (!contactInfo) throw new Error('Contact info is required.');
    if (!rawCost || !Number.isFinite(agreedCost) || agreedCost < 0) {
      throw new Error('Enter a valid non-negative agreed cost.');
    }

    await onSave({ name, serviceCategory, contactInfo, agreedCost, paymentStatus });
  });

  openFormDialog(isEdit ? 'Edit Vendor' : 'Add Vendor', form);
}

// ---------------------------------------------------------------------------
// Schedule Item Create / Edit Modal
// ---------------------------------------------------------------------------

export function openScheduleModal(existingItem, vendors, onSave) {
  const isEdit = Boolean(existingItem);
  const errorBox = el('div', { className: 'form-error', role: 'alert', hidden: true });
  const submitBtn = el('button', { type: 'submit', className: 'btn btn-primary' }, isEdit ? 'Save Time Slot' : 'Add Time Slot');

  const leadDatalist = el(
    'datalist',
    { id: 'schedule-lead-options' },
    (vendors || []).map((v) => el('option', { value: v.name }))
  );

  const form = el(
    'form',
    { className: 'form-grid', novalidate: true },
    errorBox,
    leadDatalist,
    el(
      'div',
      { className: 'form-row-2' },
      buildField(
        'schedule-start',
        'Start Time *',
        el('input', {
          id: 'schedule-start',
          name: 'timeSlot',
          type: 'time',
          className: 'input-control mono',
          required: true,
          value: existingItem?.timeSlot || '09:00',
        })
      ),
      buildField(
        'schedule-end',
        'End Time',
        el('input', {
          id: 'schedule-end',
          name: 'endTime',
          type: 'time',
          className: 'input-control mono',
          value: existingItem?.endTime || '',
        })
      )
    ),
    buildField(
      'schedule-title',
      'Activity Title *',
      el('input', {
        id: 'schedule-title',
        name: 'title',
        type: 'text',
        className: 'input-control',
        required: true,
        maxlength: 180,
        placeholder: 'e.g., Opening Keynote & Welcome',
        value: existingItem?.title || '',
      })
    ),
    el(
      'div',
      { className: 'form-row-2' },
      buildField(
        'schedule-location',
        'Location / Stage *',
        el('input', {
          id: 'schedule-location',
          name: 'location',
          type: 'text',
          className: 'input-control',
          required: true,
          maxlength: 140,
          placeholder: 'e.g., Main Auditorium — Stage A',
          value: existingItem?.location || '',
        })
      ),
      buildField(
        'schedule-lead',
        'Assigned Vendor / Lead',
        el('input', {
          id: 'schedule-lead',
          name: 'assignedLead',
          type: 'text',
          list: 'schedule-lead-options',
          className: 'input-control',
          maxlength: 140,
          placeholder: 'Vendor or staff lead',
          value: existingItem?.assignedLead || '',
        })
      )
    ),
    buildField(
      'schedule-notes',
      'Run-of-Show Notes',
      el(
        'textarea',
        {
          id: 'schedule-notes',
          name: 'notes',
          className: 'textarea-control',
          maxlength: 400,
          placeholder: 'Stage cues, AV checklist, setup timing...',
        },
        existingItem?.notes || ''
      )
    ),
    el(
      'div',
      { className: 'form-actions' },
      el('button', { type: 'button', className: 'btn btn-secondary', onClick: closeFormDialog }, 'Cancel'),
      submitBtn
    )
  );

  wireFormSubmit(form, errorBox, submitBtn, async (fd) => {
    const timeSlot = String(fd.get('timeSlot') || '').trim();
    const endTime = String(fd.get('endTime') || '').trim();
    const title = String(fd.get('title') || '').trim();
    const location = String(fd.get('location') || '').trim();
    const assignedLead = String(fd.get('assignedLead') || '').trim();
    const notes = String(fd.get('notes') || '').trim();

    if (!timeSlot) throw new Error('Start time slot is required.');
    if (!title) throw new Error('Activity title is required.');
    if (!location) throw new Error('Location or stage is required.');

    await onSave({ timeSlot, endTime, title, location, assignedLead, notes });
  });

  openFormDialog(isEdit ? 'Edit Schedule Slot' : 'Add Schedule Slot', form);
}

// ---------------------------------------------------------------------------
// Budget Category Allocation Modal
// ---------------------------------------------------------------------------

export function openBudgetCategoryModal(existingCategory, onSave, currencyCode = 'USD') {
  const isEdit = Boolean(existingCategory);
  const errorBox = el('div', { className: 'form-error', role: 'alert', hidden: true });
  const submitBtn = el('button', { type: 'submit', className: 'btn btn-primary' }, 'Save Allocation');

  const datalist = el(
    'datalist',
    { id: 'budget-cat-options' },
    DEFAULT_CATEGORIES.map((c) => el('option', { value: c }))
  );

  const form = el(
    'form',
    { className: 'form-grid', novalidate: true },
    errorBox,
    datalist,
    buildField(
      'cat-name',
      'Category Name *',
      el('input', {
        id: 'cat-name',
        name: 'category',
        type: 'text',
        list: 'budget-cat-options',
        className: 'input-control',
        required: true,
        maxlength: 80,
        placeholder: 'e.g., Venue, Catering, Audio/Visual',
        value: existingCategory?.category || '',
      })
    ),
    buildField(
      'cat-limit',
      `Allocated Budget Limit (${currencyCode}) *`,
      el('input', {
        id: 'cat-limit',
        name: 'allocatedAmount',
        type: 'number',
        step: '0.01',
        min: '0',
        className: 'input-control mono',
        required: true,
        placeholder: '10000',
        value: existingCategory?.allocatedAmount ?? '',
      })
    ),
    el(
      'div',
      { className: 'form-actions' },
      el('button', { type: 'button', className: 'btn btn-secondary', onClick: closeFormDialog }, 'Cancel'),
      submitBtn
    )
  );

  wireFormSubmit(form, errorBox, submitBtn, async (fd) => {
    const category = String(fd.get('category') || '').trim();
    const rawAmt = String(fd.get('allocatedAmount') || '').trim();
    const allocatedAmount = Number(rawAmt);

    if (!category) throw new Error('Category name is required.');
    if (!rawAmt || !Number.isFinite(allocatedAmount) || allocatedAmount < 0) {
      throw new Error('Enter a valid non-negative budget allocation.');
    }

    await onSave({ category, allocatedAmount });
  });

  openFormDialog(isEdit ? 'Edit Category Allocation' : 'Allocate Category Budget', form);
}

// ---------------------------------------------------------------------------
// Expense Create / Edit Modal
// ---------------------------------------------------------------------------

export function openExpenseModal(existingExpense, categories, vendors, onSave, currencyCode = 'USD') {
  const isEdit = Boolean(existingExpense);
  const errorBox = el('div', { className: 'form-error', role: 'alert', hidden: true });
  const submitBtn = el('button', { type: 'submit', className: 'btn btn-primary' }, isEdit ? 'Save Expense' : 'Log Expense');

  const todayIso = new Date().toISOString().slice(0, 10);
  const mergedCategories = Array.from(
    new Set([
      ...(categories || []).map((c) => c.category),
      ...DEFAULT_CATEGORIES,
    ])
  );

  const vendorSelect = el(
    'select',
    { id: 'expense-vendor', name: 'vendorSelect', className: 'select-control' },
    el('option', { value: '' }, 'Unlinked / Direct Purchase'),
    (vendors || []).map((v) =>
      el(
        'option',
        {
          value: v.id,
          selected: existingExpense?.vendorId === v.id,
        },
        `${v.name} (${v.serviceCategory})`
      )
    )
  );

  const customVendorInput = el('input', {
    id: 'expense-vendor-custom',
    name: 'customVendorName',
    type: 'text',
    className: 'input-control',
    maxlength: 140,
    placeholder: 'Optional payee name if not in vendor list',
    value: existingExpense?.vendorId ? '' : existingExpense?.vendorName || '',
  });

  const catDatalist = el(
    'datalist',
    { id: 'expense-cat-options' },
    mergedCategories.map((c) => el('option', { value: c }))
  );

  const form = el(
    'form',
    { className: 'form-grid', novalidate: true },
    errorBox,
    catDatalist,
    buildField(
      'expense-title',
      'Expense Title *',
      el('input', {
        id: 'expense-title',
        name: 'title',
        type: 'text',
        className: 'input-control',
        required: true,
        maxlength: 180,
        placeholder: 'e.g., Final Catering Deposit',
        value: existingExpense?.title || '',
      })
    ),
    el(
      'div',
      { className: 'form-row-2' },
      buildField(
        'expense-category',
        'Category *',
        el('input', {
          id: 'expense-category',
          name: 'category',
          type: 'text',
          list: 'expense-cat-options',
          className: 'input-control',
          required: true,
          maxlength: 80,
          placeholder: 'Venue, Catering...',
          value: existingExpense?.category || mergedCategories[0] || '',
        })
      ),
      buildField(
        'expense-amount',
        `Amount (${currencyCode}) *`,
        el('input', {
          id: 'expense-amount',
          name: 'amount',
          type: 'number',
          step: '0.01',
          min: '0.01',
          className: 'input-control mono',
          required: true,
          placeholder: '1250.00',
          value: existingExpense?.amount ?? '',
        })
      )
    ),
    el(
      'div',
      { className: 'form-row-2' },
      buildField(
        'expense-date',
        'Expense Date *',
        el('input', {
          id: 'expense-date',
          name: 'date',
          type: 'date',
          className: 'input-control',
          required: true,
          value: existingExpense?.date || todayIso,
        })
      ),
      buildField('expense-vendor', 'Linked Vendor', vendorSelect)
    ),
    buildField('expense-vendor-custom', 'Or Direct Payee Name', customVendorInput),
    buildField(
      'expense-notes',
      'Notes',
      el(
        'textarea',
        {
          id: 'expense-notes',
          name: 'notes',
          className: 'textarea-control',
          maxlength: 500,
          placeholder: 'Invoice number, payment method, or notes...',
        },
        existingExpense?.notes || ''
      )
    ),
    el(
      'div',
      { className: 'form-actions' },
      el('button', { type: 'button', className: 'btn btn-secondary', onClick: closeFormDialog }, 'Cancel'),
      submitBtn
    )
  );

  wireFormSubmit(form, errorBox, submitBtn, async (fd) => {
    const title = String(fd.get('title') || '').trim();
    const category = String(fd.get('category') || '').trim();
    const rawAmount = String(fd.get('amount') || '').trim();
    const amount = Number(rawAmount);
    const date = String(fd.get('date') || '').trim();
    const selectedVendorId = String(fd.get('vendorSelect') || '').trim();
    const customVendor = String(fd.get('customVendorName') || '').trim();
    const notes = String(fd.get('notes') || '').trim();

    if (!title) throw new Error('Expense title is required.');
    if (!category) throw new Error('Expense category is required.');
    if (!rawAmount || !Number.isFinite(amount) || amount <= 0) {
      throw new Error('Expense amount must be greater than zero.');
    }
    if (!date) throw new Error('Expense date is required.');

    const matchedVendor = (vendors || []).find((v) => v.id === selectedVendorId);
    const vendorId = matchedVendor ? matchedVendor.id : '';
    const vendorName = matchedVendor ? matchedVendor.name : customVendor;

    await onSave({ title, category, vendorId, vendorName, amount, date, notes });
  });

  openFormDialog(isEdit ? 'Edit Expense' : 'Log Expense', form);
}

// ---------------------------------------------------------------------------
// Google Sign-Up / Sign-In with Nation & Automatic Currency Modal
// ---------------------------------------------------------------------------

function createRegionPreview(initialCode) {
  const previewLabel = el('span', { className: 'region-preview-label' });
  const previewSample = el('span', { className: 'region-preview-sample' });
  const box = el('div', { className: 'region-preview-box' }, previewLabel, previewSample);

  const update = (code) => {
    const nation = getNationByCode(code);
    previewLabel.textContent = `${nation.name} · ${nation.currencyName} (${nation.currencyCode})`;
    previewSample.textContent = formatCurrency(48000, nation.code);
  };

  update(initialCode);
  return { box, update };
}

function createGoogleIconSvg() {
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('width', '18');
  svg.setAttribute('height', '18');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');

  const paths = [
    ['#4285F4', 'M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z'],
    ['#34A853', 'M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z'],
    ['#FBBC05', 'M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z'],
    ['#EA4335', 'M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z'],
  ];

  for (const [fill, d] of paths) {
    const p = document.createElementNS(svgNS, 'path');
    p.setAttribute('fill', fill);
    p.setAttribute('d', d);
    svg.appendChild(p);
  }
  return svg;
}

export function openGoogleSignUpModal({ currentNationCode, onGoogleSignIn, onApplyRegionOnly }) {
  const errorBox = el('div', { className: 'form-error', role: 'alert', hidden: true });
  const initialNation = getNationByCode(currentNationCode);
  const { box: previewBox, update: updatePreview } = createRegionPreview(initialNation.code);

  const nationSelect = el(
    'select',
    {
      id: 'signup-nation-select',
      name: 'nationCode',
      className: 'select-control',
      onChange: (e) => updatePreview(e.target.value),
    },
    NATION_CURRENCIES.map((n) =>
      el(
        'option',
        { value: n.code, selected: n.code === initialNation.code },
        `${n.name} — ${n.currencyCode} (${n.symbol})`
      )
    )
  );

  const googleBtn = el(
    'button',
    { type: 'submit', className: 'btn btn-google' },
    createGoogleIconSvg(),
    'Continue with Google'
  );

  const applyOnlyBtn = el(
    'button',
    {
      type: 'button',
      className: 'btn btn-secondary',
      onClick: () => {
        const chosen = getNationByCode(nationSelect.value);
        onApplyRegionOnly(chosen);
        closeFormDialog();
      },
    },
    'Apply Region Currency Only'
  );

  const form = el(
    'form',
    { className: 'form-grid', novalidate: true },
    errorBox,
    el(
      'p',
      { className: 'auth-intro' },
      'Select your nation before signing up with Google. All budgets, vendor costs, and expenses automatically update to your region’s currency.'
    ),
    buildField('signup-nation-select', 'Select Your Nation / Region *', nationSelect),
    previewBox,
    googleBtn,
    el('div', { className: 'auth-divider' }, 'or continue without signing in'),
    el(
      'div',
      { className: 'form-actions' },
      el('button', { type: 'button', className: 'btn btn-ghost', onClick: closeFormDialog }, 'Cancel'),
      applyOnlyBtn
    )
  );

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorBox.hidden = true;
    errorBox.textContent = '';
    const chosen = getNationByCode(nationSelect.value);

    googleBtn.disabled = true;
    try {
      await onGoogleSignIn(chosen);
      closeFormDialog();
    } catch (err) {
      errorBox.textContent = err?.message || 'Google sign-in could not be completed.';
      errorBox.hidden = false;
    } finally {
      googleBtn.disabled = false;
    }
  });

  openFormDialog('Sign Up / Sign In with Google', form);
}

// ---------------------------------------------------------------------------
// Signed-In Account & Region Preferences Modal (Also used for First-Time Setup)
// ---------------------------------------------------------------------------

export function openAccountRegionModal({
  user,
  currentNationCode,
  isFirstTimeSetup = false,
  onSaveNation,
  onSignOut,
}) {
  const errorBox = el('div', { className: 'form-error', role: 'alert', hidden: true });
  const initialNation = getNationByCode(currentNationCode);
  const { box: previewBox, update: updatePreview } = createRegionPreview(initialNation.code);

  const nationSelect = el(
    'select',
    {
      id: 'account-nation-select',
      name: 'nationCode',
      className: 'select-control',
      onChange: (e) => updatePreview(e.target.value),
    },
    NATION_CURRENCIES.map((n) =>
      el(
        'option',
        { value: n.code, selected: n.code === initialNation.code },
        `${n.name} — ${n.currencyCode} (${n.symbol})`
      )
    )
  );

  const submitBtn = el(
    'button',
    { type: 'submit', className: 'btn btn-primary' },
    isFirstTimeSetup ? 'Save Nation & Continue' : 'Save Region & Currency'
  );

  const form = el(
    'form',
    { className: 'form-grid', novalidate: true },
    errorBox,
    el(
      'div',
      { className: 'account-summary-bar' },
      el(
        'div',
        {},
        el('div', { className: 'account-name' }, user?.displayName || 'Google Account'),
        el('div', { className: 'account-sub' }, user?.email || 'Signed in with Google')
      ),
      !isFirstTimeSetup
        ? el(
            'button',
            {
              type: 'button',
              className: 'btn btn-danger-ghost btn-sm',
              onClick: async () => {
                await onSignOut();
                closeFormDialog();
              },
            },
            'Sign Out'
          )
        : null
    ),
    isFirstTimeSetup
      ? el(
          'p',
          { className: 'auth-intro' },
          'Welcome! Choose your nation (India, USA, UK, etc.) so 6N EVENT MANAGEMENT formats all event budgets and expenses in your local currency.'
        )
      : null,
    buildField('account-nation-select', 'Nation / Region *', nationSelect),
    previewBox,
    el(
      'div',
      { className: 'form-actions' },
      !isFirstTimeSetup
        ? el('button', { type: 'button', className: 'btn btn-secondary', onClick: closeFormDialog }, 'Cancel')
        : null,
      submitBtn
    )
  );

  wireFormSubmit(form, errorBox, submitBtn, async (fd) => {
    const chosen = getNationByCode(String(fd.get('nationCode') || initialNation.code));
    await onSaveNation(chosen);
  });

  openFormDialog(
    isFirstTimeSetup ? 'Choose Your Nation & Currency' : 'Account & Region Currency',
    form
  );
}

