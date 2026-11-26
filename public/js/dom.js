/**
 * 6N EVENT MANAGEMENT — Safe DOM Builders & UI Helpers
 * Constructs DOM nodes strictly with textContent to eliminate XSS vectors.
 */

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'className') {
      node.className = value;
    } else if (key === 'dataset' && typeof value === 'object') {
      for (const [dk, dv] of Object.entries(value)) {
        if (dv !== undefined && dv !== null) node.dataset[dk] = String(dv);
      }
    } else if (key.startsWith('on') && typeof value === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === 'value' && ('value' in node)) {
      node.value = String(value);
    } else if (key === 'checked' && ('checked' in node)) {
      node.checked = Boolean(value);
    } else if (value === true) {
      node.setAttribute(key, '');
    } else {
      node.setAttribute(key, String(value));
    }
  }

  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    if (typeof child === 'string' || typeof child === 'number') {
      node.appendChild(document.createTextNode(String(child)));
    } else if (child instanceof Node) {
      node.appendChild(child);
    }
  }
  return node;
}

export function clearNode(node) {
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

export function formatDisplayDate(isoDate) {
  if (!isoDate) return 'No date set';
  const parts = String(isoDate).split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return String(isoDate);
  const dateObj = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dateObj);
}

export function statusClassName(status) {
  const normalized = String(status || '')
    .toLowerCase()
    .replace(/\s+/g, '-');
  return `status-tag status-${normalized}`;
}

export function priorityClassName(priority) {
  const normalized = String(priority || '').toLowerCase();
  return `status-tag priority-${normalized}`;
}

export function showToast(message, type = 'info') {
  const region = document.getElementById('toast-region');
  if (!region) return;
  const toast = el('div', { className: type === 'error' ? 'toast toast-error' : 'toast' }, message);
  region.appendChild(toast);
  window.setTimeout(() => {
    toast.remove();
  }, 3200);
}
