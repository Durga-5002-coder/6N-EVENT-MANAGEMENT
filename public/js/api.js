/**
 * 6N EVENT MANAGEMENT — Modular Fetch REST API Client
 */

async function request(path, options = {}) {
  const config = {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  };

  if (config.body && typeof config.body !== 'string') {
    config.body = JSON.stringify(config.body);
  }

  const response = await fetch(path, config);
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message = payload?.error || `Request failed with status ${response.status}`;
    throw new Error(message);
  }
  return payload;
}

export const api = {
  health: () => request('/api/health'),

  // Events
  listEvents: () => request('/api/events'),
  getWorkspace: (eventId) => request(`/api/events/${encodeURIComponent(eventId)}/workspace`),
  createEvent: (data) => request('/api/events', { method: 'POST', body: data }),
  updateEvent: (eventId, data) =>
    request(`/api/events/${encodeURIComponent(eventId)}`, { method: 'PUT', body: data }),
  deleteEvent: (eventId) =>
    request(`/api/events/${encodeURIComponent(eventId)}`, { method: 'DELETE' }),

  // Budget Categories
  saveBudgetCategory: (eventId, data) =>
    request(`/api/events/${encodeURIComponent(eventId)}/categories`, {
      method: 'POST',
      body: data,
    }),
  deleteBudgetCategory: (eventId, categoryId) =>
    request(
      `/api/events/${encodeURIComponent(eventId)}/categories/${encodeURIComponent(categoryId)}`,
      { method: 'DELETE' }
    ),

  // Tasks
  createTask: (data) => request('/api/tasks', { method: 'POST', body: data }),
  updateTask: (id, data) =>
    request(`/api/tasks/${encodeURIComponent(id)}`, { method: 'PUT', body: data }),
  deleteTask: (id) =>
    request(`/api/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Vendors
  createVendor: (data) => request('/api/vendors', { method: 'POST', body: data }),
  updateVendor: (id, data) =>
    request(`/api/vendors/${encodeURIComponent(id)}`, { method: 'PUT', body: data }),
  deleteVendor: (id) =>
    request(`/api/vendors/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Schedule
  createScheduleItem: (data) => request('/api/schedule', { method: 'POST', body: data }),
  updateScheduleItem: (id, data) =>
    request(`/api/schedule/${encodeURIComponent(id)}`, { method: 'PUT', body: data }),
  deleteScheduleItem: (id) =>
    request(`/api/schedule/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Expenses
  createExpense: (data) => request('/api/expenses', { method: 'POST', body: data }),
  updateExpense: (id, data) =>
    request(`/api/expenses/${encodeURIComponent(id)}`, { method: 'PUT', body: data }),
  deleteExpense: (id) =>
    request(`/api/expenses/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};
