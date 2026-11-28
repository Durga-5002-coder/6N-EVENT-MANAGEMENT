/**
 * 6N EVENT MANAGEMENT — Main Vanilla JS Application Controller
 * Manages multi-event workspace state, persistent KPI bar, over-budget warnings,
 * and all 5 CRUD modules (Overview, Tasks, Vendors, Schedule, Budget & Expenses).
 */

import { api } from './js/api.js';
import {
  el,
  clearNode,
  formatDisplayDate,
  statusClassName,
  priorityClassName,
  showToast,
} from './js/dom.js';
import {
  TASK_STATUSES,
  TASK_PRIORITIES,
  PAYMENT_STATUSES,
  DEFAULT_NATION_CODE,
  getNationByCode,
  formatCurrency,
  filterAndSortTasks,
  sortScheduleChronologically,
} from './js/eventLogic.js';
import {
  initDialogListeners,
  openConfirmDialog,
  openEventModal,
  openTaskModal,
  openVendorModal,
  openScheduleModal,
  openBudgetCategoryModal,
  openExpenseModal,
  openGoogleSignUpModal,
  openAccountRegionModal,
} from './js/modals.js';
import {
  signInWithGoogle,
  signOutUser,
  subscribeAuth,
  loadUserProfile,
  saveUserProfile,
} from './js/firebase-bundle.js';

const NATION_STORAGE_KEY = '6n_event_nation_code';

function loadSavedGuestNation() {
  try {
    const saved = window.localStorage.getItem(NATION_STORAGE_KEY);
    return saved ? getNationByCode(saved).code : DEFAULT_NATION_CODE;
  } catch {
    return DEFAULT_NATION_CODE;
  }
}

function persistGuestNation(code) {
  try {
    window.localStorage.setItem(NATION_STORAGE_KEY, code);
  } catch {
    // Ignore storage restriction in private iframes
  }
}

const state = {
  events: [],
  activeEventId: null,
  workspace: null,
  activeView: 'overview',
  loading: true,
  error: null,
  user: null,
  userProfile: null,
  nationCode: loadSavedGuestNation(),
  pendingSignupNation: null,
  taskFilters: {
    status: 'All',
    priority: 'All',
    query: '',
  },
  vendorFilters: {
    paymentStatus: 'All',
    query: '',
  },
  expenseFilters: {
    category: 'All',
    query: '',
  },
};

function money(amount) {
  return formatCurrency(amount, state.nationCode);
}

function activeCurrencyCode() {
  return getNationByCode(state.nationCode).currencyCode;
}

function applyNationCode(code) {
  const nation = getNationByCode(code);
  state.nationCode = nation.code;
  persistGuestNation(nation.code);
  renderAuthAndRegionControls();
  renderAll();
}

// ---------------------------------------------------------------------------
// Initialization & Navigation
// ---------------------------------------------------------------------------

async function bootstrap() {
  initDialogListeners();
  bindGlobalControls();
  renderAuthAndRegionControls();
  initFirebaseAuth();
  await loadStorageMode();
  await refreshAll();
}

function initFirebaseAuth() {
  subscribeAuth(async (user) => {
    state.user = user;
    if (!user) {
      state.userProfile = null;
      renderAuthAndRegionControls();
      return;
    }

    try {
      // If user just selected a nation inside the Google Sign-Up modal, save it immediately
      if (state.pendingSignupNation) {
        const chosen = state.pendingSignupNation;
        state.pendingSignupNation = null;
        const saved = await saveUserProfile(user, chosen);
        state.userProfile = saved;
        applyNationCode(saved.nationCode);
        showToast(`Signed in as ${saved.displayName} · Currency set to ${saved.currencyCode}.`);
        return;
      }

      const profile = await loadUserProfile(user.uid);
      if (profile) {
        state.userProfile = profile;
        applyNationCode(profile.nationCode);
      } else {
        // First-time Google sign-up without pre-selected region: prompt immediately
        renderAuthAndRegionControls();
        openAccountRegionModal({
          user,
          currentNationCode: state.nationCode,
          isFirstTimeSetup: true,
          onSaveNation: async (chosenNation) => {
            const saved = await saveUserProfile(user, chosenNation);
            state.userProfile = saved;
            applyNationCode(saved.nationCode);
            showToast(`Region set to ${saved.nationName} (${saved.currencyCode}).`);
          },
          onSignOut: handleSignOut,
        });
      }
    } catch (err) {
      renderAuthAndRegionControls();
      showToast('Signed in with Google. Using selected region currency.', 'info');
    }
  });
}

function renderAuthAndRegionControls() {
  const nation = getNationByCode(state.nationCode);
  const authBtn = document.getElementById('btn-auth-action');
  const regionBtn = document.getElementById('sidebar-region-btn');

  if (regionBtn) {
    regionBtn.textContent = `Region: ${nation.name} · ${nation.currencyCode} (${nation.symbol})`;
  }

  if (authBtn) {
    if (state.user) {
      const firstName = (state.user.displayName || state.user.email || 'Account').split(' ')[0];
      authBtn.textContent = `${firstName} · ${nation.currencyCode}`;
      authBtn.setAttribute('aria-label', `Account settings for ${firstName} (${nation.name}, ${nation.currencyCode})`);
    } else {
      authBtn.textContent = 'Sign in with Google';
      authBtn.setAttribute('aria-label', 'Sign up or sign in with Google and choose region currency');
    }
  }
}

async function handleSignOut() {
  try {
    await signOutUser();
    state.user = null;
    state.userProfile = null;
    renderAuthAndRegionControls();
    showToast('Signed out of Google account.');
  } catch (err) {
    showToast(err?.message || 'Unable to sign out.', 'error');
  }
}

function openAuthOrRegionDialog() {
  closeMobileSidebar();
  if (state.user) {
    openAccountRegionModal({
      user: state.user,
      currentNationCode: state.nationCode,
      isFirstTimeSetup: false,
      onSaveNation: async (chosenNation) => {
        const saved = await saveUserProfile(state.user, chosenNation);
        state.userProfile = saved;
        applyNationCode(saved.nationCode);
        showToast(`Currency updated to ${saved.nationName} (${saved.currencyCode}).`);
      },
      onSignOut: handleSignOut,
    });
    return;
  }

  openGoogleSignUpModal({
    currentNationCode: state.nationCode,
    onGoogleSignIn: async (chosenNation) => {
      state.pendingSignupNation = chosenNation;
      try {
        await signInWithGoogle();
      } catch (err) {
        state.pendingSignupNation = null;
        throw err;
      }
    },
    onApplyRegionOnly: (chosenNation) => {
      applyNationCode(chosenNation.code);
      showToast(`Currency switched to ${chosenNation.name} (${chosenNation.currencyCode} · ${chosenNation.symbol}).`);
    },
  });
}

async function loadStorageMode() {
  try {
    const health = await api.health();
    const label = document.getElementById('storage-mode-label');
    if (label) {
      label.textContent =
        health.storageMode === 'mongodb'
          ? 'MongoDB Connected'
          : 'Local JSON Storage';
    }
  } catch {
    // Keep default label
  }
}

function bindGlobalControls() {
  // Desktop & mobile module nav buttons
  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const view = btn.getAttribute('data-view');
      if (view) setActiveView(view);
    });
  });

  // Brand link returns to overview
  document.getElementById('brand-home-link')?.addEventListener('click', (e) => {
    e.preventDefault();
    setActiveView('overview');
  });

  // Google Sign-In & Region Currency controls
  document.getElementById('btn-auth-action')?.addEventListener('click', openAuthOrRegionDialog);
  document.getElementById('sidebar-region-btn')?.addEventListener('click', openAuthOrRegionDialog);

  // New Event CTAs
  const handleCreateEvent = () => {
    closeMobileSidebar();
    openEventModal(
      null,
      async (payload) => {
        const { event } = await api.createEvent(payload);
        state.activeEventId = event.id;
        showToast(`Created event "${event.name}".`);
        await refreshAll(event.id);
      },
      activeCurrencyCode()
    );
  };

  document.getElementById('btn-new-event')?.addEventListener('click', handleCreateEvent);
  document.getElementById('sidebar-new-event-btn')?.addEventListener('click', handleCreateEvent);

  // Mobile sidebar drawer
  const menuBtn = document.getElementById('mobile-menu-btn');
  const closeBtn = document.getElementById('mobile-close-sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');

  menuBtn?.addEventListener('click', openMobileSidebar);
  closeBtn?.addEventListener('click', closeMobileSidebar);
  backdrop?.addEventListener('click', closeMobileSidebar);
}

function openMobileSidebar() {
  const sidebar = document.getElementById('events-sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  const menuBtn = document.getElementById('mobile-menu-btn');
  sidebar?.classList.add('open');
  if (backdrop) backdrop.hidden = false;
  menuBtn?.setAttribute('aria-expanded', 'true');
}

function closeMobileSidebar() {
  const sidebar = document.getElementById('events-sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  const menuBtn = document.getElementById('mobile-menu-btn');
  sidebar?.classList.remove('open');
  if (backdrop) backdrop.hidden = true;
  menuBtn?.setAttribute('aria-expanded', 'false');
}

function setActiveView(view) {
  state.activeView = view;
  document.querySelectorAll('[data-view]').forEach((btn) => {
    const isCurrent = btn.getAttribute('data-view') === view;
    btn.classList.toggle('active', isCurrent);
    if (isCurrent) {
      btn.setAttribute('aria-current', 'page');
    } else {
      btn.removeAttribute('aria-current');
    }
  });
  renderModuleView();
}

// ---------------------------------------------------------------------------
// Data Loading
// ---------------------------------------------------------------------------

async function refreshAll(preferredEventId = null) {
  state.loading = true;
  state.error = null;
  try {
    const { events } = await api.listEvents();
    state.events = events || [];

    const targetId =
      preferredEventId ||
      (state.events.some((e) => e.id === state.activeEventId)
        ? state.activeEventId
        : state.events[0]?.id || null);

    state.activeEventId = targetId;

    if (targetId) {
      state.workspace = await api.getWorkspace(targetId);
    } else {
      state.workspace = null;
    }
  } catch (err) {
    state.error = err?.message || 'Unable to load events from the server.';
    showToast(state.error, 'error');
  } finally {
    state.loading = false;
    renderAll();
  }
}

async function selectEvent(eventId) {
  if (!eventId || eventId === state.activeEventId) {
    closeMobileSidebar();
    return;
  }
  state.activeEventId = eventId;
  closeMobileSidebar();
  try {
    state.workspace = await api.getWorkspace(eventId);
    renderAll();
  } catch (err) {
    showToast(err?.message || 'Failed to switch event.', 'error');
  }
}

// ---------------------------------------------------------------------------
// Root Renderers (Sidebar, Event Context, KPI Summary Bar, Over-Budget Alert)
// ---------------------------------------------------------------------------

function renderAll() {
  renderSidebarEvents();
  renderContextBar();
  renderKpiBar();
  renderModuleView();
}

function renderSidebarEvents() {
  const container = document.getElementById('sidebar-events-list');
  if (!container) return;
  clearNode(container);

  if (state.events.length === 0) {
    container.appendChild(
      el(
        'p',
        { className: 'sidebar-event-meta', style: 'padding: 12px 14px;' },
        'No events yet. Create your first event below.'
      )
    );
    return;
  }

  for (const evt of state.events) {
    const isActive = evt.id === state.activeEventId;
    const isOver = Boolean(evt.kpis?.isOverBudget);
    const spentText = evt.kpis
      ? `${money(evt.kpis.totalExpenses)} / ${money(evt.totalBudget)}`
      : money(evt.totalBudget);

    const btn = el(
      'button',
      {
        type: 'button',
        className: isActive ? 'sidebar-event-btn active' : 'sidebar-event-btn',
        'aria-current': isActive ? 'true' : null,
        onClick: () => selectEvent(evt.id),
      },
      el('span', { className: 'sidebar-event-name' }, evt.name),
      el(
        'span',
        { className: 'sidebar-event-meta' },
        el('span', {}, formatDisplayDate(evt.date))
      ),
      el(
        'span',
        { className: isOver ? 'sidebar-event-budget over' : 'sidebar-event-budget' },
        isOver ? `${spentText} · Over` : spentText
      )
    );

    container.appendChild(el('li', {}, btn));
  }
}

function renderContextBar() {
  const bar = document.getElementById('event-context-bar');
  if (!bar) return;
  clearNode(bar);

  if (!state.workspace?.event) {
    bar.appendChild(
      el(
        'div',
        {},
        el('h1', { className: 'event-context-title' }, 'Welcome to 6N EVENT MANAGEMENT'),
        el(
          'div',
          { className: 'event-context-meta' },
          'Create an event to start managing tasks, vendors, timelines, and budgets.'
        )
      )
    );
    return;
  }

  const evt = state.workspace.event;
  bar.appendChild(
    el(
      'div',
      {},
      el('h1', { className: 'event-context-title' }, evt.name),
      el(
        'div',
        { className: 'event-context-meta' },
        el('span', {}, formatDisplayDate(evt.date)),
        el('span', { 'aria-hidden': 'true' }, '·'),
        el('span', {}, evt.venue)
      )
    )
  );

  bar.appendChild(
    el(
      'div',
      { className: 'event-context-actions' },
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => handleEditEvent(evt),
        },
        'Edit Event'
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-danger-ghost btn-sm',
          'aria-label': `Delete event ${evt.name}`,
          onClick: () => handleDeleteEvent(evt),
        },
        'Delete Event'
      )
    )
  );
}

function renderKpiBar() {
  const kpiBar = document.getElementById('kpi-bar');
  const alertEl = document.getElementById('over-budget-alert');
  if (!kpiBar || !alertEl) return;

  clearNode(kpiBar);
  clearNode(alertEl);

  if (!state.workspace?.kpis) {
    alertEl.hidden = true;
    kpiBar.hidden = true;
    return;
  }

  kpiBar.hidden = false;
  const k = state.workspace.kpis;

  // 1. Total Budget
  kpiBar.appendChild(
    el(
      'div',
      { className: 'kpi-cell', dataset: { testid: 'kpi-total-budget' } },
      el('span', { className: 'kpi-label' }, 'Total Budget'),
      el('span', { className: 'kpi-value' }, money(k.totalBudget)),
      el('span', { className: 'kpi-sub' }, `Allocated ceiling (${activeCurrencyCode()})`)
    )
  );

  // 2. Total Expenses
  kpiBar.appendChild(
    el(
      'div',
      { className: 'kpi-cell', dataset: { testid: 'kpi-total-expenses' } },
      el('span', { className: 'kpi-label' }, 'Total Expenses'),
      el('span', { className: 'kpi-value' }, money(k.totalExpenses)),
      el('span', { className: 'kpi-sub' }, `${k.budgetUsedPercent}% of total budget`)
    )
  );

  // 3. Remaining Funds (Crimson alert when over budget)
  kpiBar.appendChild(
    el(
      'div',
      {
        className: k.isOverBudget ? 'kpi-cell kpi-danger' : 'kpi-cell',
        dataset: { testid: 'kpi-remaining-funds' },
      },
      el('span', { className: 'kpi-label' }, 'Remaining Funds'),
      el('span', { className: 'kpi-value' }, money(k.remainingFunds)),
      el(
        'span',
        { className: 'kpi-sub' },
        k.isOverBudget
          ? `Over budget by ${money(k.overageAmount)}`
          : 'Available balance'
      )
    )
  );

  // 4. Tasks Completed
  const fill = el('div', { className: 'kpi-mini-fill' });
  fill.style.width = `${k.taskCompletionPercent}%`;

  kpiBar.appendChild(
    el(
      'div',
      { className: 'kpi-cell', dataset: { testid: 'kpi-tasks-completed' } },
      el('span', { className: 'kpi-label' }, 'Tasks Completed'),
      el('span', { className: 'kpi-value' }, `${k.completedTasks} / ${k.totalTasks}`),
      el('span', { className: 'kpi-sub' }, `${k.taskCompletionPercent}% completion rate`),
      el('div', { className: 'kpi-mini-track', 'aria-hidden': 'true' }, fill)
    )
  );

  // Over-Budget Alert Banner
  if (k.isOverBudget) {
    alertEl.hidden = false;
    alertEl.appendChild(
      el(
        'div',
        { className: 'alert-banner-text' },
        el(
          'span',
          { className: 'alert-banner-title' },
          `Budget Exceeded by ${money(k.overageAmount)}`
        ),
        el(
          'span',
          {},
          `Total logged expenses (${money(k.totalExpenses)}) exceed the event budget (${money(k.totalBudget)}). Review category spending or adjust the event budget.`
        )
      )
    );
    if (state.activeView !== 'budget') {
      alertEl.appendChild(
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-danger btn-sm',
            onClick: () => setActiveView('budget'),
          },
          'Review Budget'
        )
      );
    }
  } else {
    alertEl.hidden = true;
  }
}

// ---------------------------------------------------------------------------
// Module View Router
// ---------------------------------------------------------------------------

function renderModuleView() {
  const container = document.getElementById('module-view');
  if (!container) return;
  clearNode(container);

  if (state.loading && !state.workspace) {
    container.appendChild(
      el(
        'div',
        { className: 'panel empty-state' },
        el('p', { className: 'empty-state-text' }, 'Loading event workspace...')
      )
    );
    return;
  }

  if (!state.workspace) {
    container.appendChild(
      el(
        'div',
        { className: 'panel empty-state' },
        el('h2', { className: 'empty-state-title' }, 'No Events Configured'),
        el(
          'p',
          { className: 'empty-state-text' },
          'Start by creating your first event to track budgets, tasks, vendors, and run-of-show timelines.'
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-primary',
            onClick: () =>
              openEventModal(
                null,
                async (payload) => {
                  const { event } = await api.createEvent(payload);
                  state.activeEventId = event.id;
                  showToast(`Created event "${event.name}".`);
                  await refreshAll(event.id);
                },
                activeCurrencyCode()
              ),
          },
          'Create First Event'
        )
      )
    );
    return;
  }

  switch (state.activeView) {
    case 'tasks':
      renderTasksModule(container);
      break;
    case 'vendors':
      renderVendorsModule(container);
      break;
    case 'schedule':
      renderScheduleModule(container);
      break;
    case 'budget':
      renderBudgetModule(container);
      break;
    case 'overview':
    default:
      renderOverviewModule(container);
      break;
  }
}

// ---------------------------------------------------------------------------
// 1. Events Overview Module
// ---------------------------------------------------------------------------

function renderOverviewModule(container) {
  const { event, tasks, categoryBreakdown } = state.workspace;

  // Event Brief Panel
  const descPanel = el(
    'section',
    { className: 'panel' },
    el(
      'div',
      { className: 'panel-header' },
      el(
        'div',
        { className: 'panel-title-group' },
        el('h2', { className: 'panel-title' }, 'Event Brief'),
        el('p', { className: 'panel-subtitle' }, `${formatDisplayDate(event.date)} · ${event.venue}`)
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => handleEditEvent(event),
        },
        'Edit Details'
      )
    ),
    el(
      'div',
      { className: 'panel-body' },
      el(
        'p',
        { className: 'event-desc-text' },
        event.description || 'No description added for this event yet.'
      )
    )
  );

  // Two-Column Snapshot: Upcoming Tasks + Budget Allocation Snapshot
  const openTasks = filterAndSortTasks(tasks, {}).filter((t) => t.status !== 'Completed').slice(0, 4);

  const tasksCard = el(
    'section',
    { className: 'panel' },
    el(
      'div',
      { className: 'panel-header' },
      el(
        'div',
        { className: 'panel-title-group' },
        el('h2', { className: 'panel-title' }, 'Upcoming Open Tasks'),
        el('p', { className: 'panel-subtitle' }, `${openTasks.length} priority items shown`)
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-ghost btn-sm',
          onClick: () => setActiveView('tasks'),
        },
        'Open Task Manager'
      )
    ),
    openTasks.length === 0
      ? el(
          'div',
          { className: 'empty-state' },
          el('p', { className: 'empty-state-text' }, 'All tasks for this event are completed or none have been added yet.'),
          el(
            'button',
            { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => handleAddTask() },
            'Add Task'
          )
        )
      : el(
          'div',
          { className: 'compact-list' },
          openTasks.map((task) =>
            el(
              'div',
              { className: 'compact-item' },
              el(
                'div',
                {},
                el('div', { className: 'row-title' }, task.title),
                el(
                  'div',
                  { className: 'row-sub' },
                  `${task.priority} priority · Due ${formatDisplayDate(task.dueDate)}`
                )
              ),
              el(
                'button',
                {
                  type: 'button',
                  className: 'btn btn-secondary btn-sm',
                  'aria-label': `Mark task "${task.title}" completed`,
                  onClick: () => handleQuickTaskStatus(task, 'Completed'),
                },
                'Complete'
              )
            )
          )
        )
  );

  const topCategories = categoryBreakdown.slice(0, 4);
  const budgetCard = el(
    'section',
    { className: 'panel' },
    el(
      'div',
      { className: 'panel-header' },
      el(
        'div',
        { className: 'panel-title-group' },
        el('h2', { className: 'panel-title' }, 'Budget Utilization'),
        el('p', { className: 'panel-subtitle' }, `${categoryBreakdown.length} active categories`)
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-ghost btn-sm',
          onClick: () => setActiveView('budget'),
        },
        'Manage Budget'
      )
    ),
    topCategories.length === 0
      ? el(
          'div',
          { className: 'empty-state' },
          el('p', { className: 'empty-state-text' }, 'No category budgets or expenses recorded yet.'),
          el(
            'button',
            { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => setActiveView('budget') },
            'Set Up Budget'
          )
        )
      : el(
          'div',
          { className: 'category-list' },
          topCategories.map((cat) => renderCategoryProgressRow(cat, false))
        )
  );

  // All Events Directory Table (Full multi-event CRUD)
  const allEventsPanel = el(
    'section',
    { className: 'panel' },
    el(
      'div',
      { className: 'panel-header' },
      el(
        'div',
        { className: 'panel-title-group' },
        el('h2', { className: 'panel-title' }, 'All Events'),
        el('p', { className: 'panel-subtitle' }, `${state.events.length} managed events`)
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-primary btn-sm',
          onClick: () =>
            openEventModal(
              null,
              async (payload) => {
                const { event: created } = await api.createEvent(payload);
                state.activeEventId = created.id;
                showToast(`Created event "${created.name}".`);
                await refreshAll(created.id);
              },
              activeCurrencyCode()
            ),
        },
        'New Event'
      )
    ),
    el(
      'div',
      { className: 'table-wrap' },
      el(
        'table',
        { className: 'data-table' },
        el(
          'thead',
          {},
          el(
            'tr',
            {},
            el('th', {}, 'Event Name'),
            el('th', {}, 'Date'),
            el('th', {}, 'Venue'),
            el('th', { className: 'col-num' }, 'Budget'),
            el('th', { className: 'col-num' }, 'Expenses'),
            el('th', { className: 'col-num' }, 'Remaining'),
            el('th', { className: 'col-actions' }, 'Actions')
          )
        ),
        el(
          'tbody',
          {},
          state.events.map((evt) => {
            const k = evt.kpis;
            const isCurrent = evt.id === state.activeEventId;
            return el(
              'tr',
              {},
              el(
                'td',
                {},
                el('div', { className: 'row-title' }, evt.name),
                isCurrent ? el('div', { className: 'row-sub' }, 'Active workspace') : null
              ),
              el('td', { className: 'tabular' }, formatDisplayDate(evt.date)),
              el('td', {}, evt.venue),
              el('td', { className: 'col-num' }, money(evt.totalBudget)),
              el('td', { className: 'col-num' }, money(k?.totalExpenses ?? 0)),
              el(
                'td',
                {
                  className: k?.isOverBudget ? 'col-num text-danger' : 'col-num text-success',
                },
                money(k?.remainingFunds ?? evt.totalBudget)
              ),
              el(
                'td',
                { className: 'col-actions' },
                !isCurrent
                  ? el(
                      'button',
                      {
                        type: 'button',
                        className: 'btn btn-ghost btn-sm',
                        'aria-label': `Open event ${evt.name}`,
                        onClick: () => selectEvent(evt.id),
                      },
                      'Open'
                    )
                  : null,
                el(
                  'button',
                  {
                    type: 'button',
                    className: 'btn btn-ghost btn-sm',
                    'aria-label': `Edit event ${evt.name}`,
                    onClick: () => handleEditEvent(evt),
                  },
                  'Edit'
                ),
                el(
                  'button',
                  {
                    type: 'button',
                    className: 'btn btn-danger-ghost btn-sm',
                    'aria-label': `Delete event ${evt.name}`,
                    onClick: () => handleDeleteEvent(evt),
                  },
                  'Delete'
                )
              )
            );
          })
        )
      )
    )
  );

  container.appendChild(descPanel);
  container.appendChild(el('div', { className: 'overview-grid' }, tasksCard, budgetCard));
  container.appendChild(allEventsPanel);
}

// ---------------------------------------------------------------------------
// 2. Task Manager Module
// ---------------------------------------------------------------------------

function renderTasksModule(container) {
  const allTasks = state.workspace.tasks || [];
  const filtered = filterAndSortTasks(allTasks, state.taskFilters);

  const statusFilterGroup = el(
    'div',
    { className: 'segmented-control', role: 'group', 'aria-label': 'Filter tasks by status' },
    ['All', ...TASK_STATUSES].map((status) =>
      el(
        'button',
        {
          type: 'button',
          className:
            state.taskFilters.status === status ? 'segment-btn active' : 'segment-btn',
          'aria-pressed': String(state.taskFilters.status === status),
          onClick: () => {
            state.taskFilters.status = status;
            renderModuleView();
          },
        },
        status
      )
    )
  );

  const prioritySelect = el(
    'select',
    {
      className: 'select-control',
      'aria-label': 'Filter tasks by priority',
      onChange: (e) => {
        state.taskFilters.priority = e.target.value;
        renderModuleView();
      },
    },
    ['All', ...TASK_PRIORITIES].map((p) =>
      el(
        'option',
        { value: p, selected: state.taskFilters.priority === p },
        p === 'All' ? 'All Priorities' : `${p} Priority`
      )
    )
  );

  const searchInput = el('input', {
    type: 'search',
    className: 'input-control search-input',
    placeholder: 'Search tasks or assignees...',
    'aria-label': 'Search tasks',
    value: state.taskFilters.query,
    onInput: (e) => {
      state.taskFilters.query = e.target.value;
      renderModuleView();
    },
  });

  const panel = el(
    'section',
    { className: 'panel' },
    el(
      'div',
      { className: 'panel-header' },
      el(
        'div',
        { className: 'panel-title-group' },
        el('h2', { className: 'panel-title' }, 'Task Manager'),
        el(
          'p',
          { className: 'panel-subtitle' },
          `Showing ${filtered.length} of ${allTasks.length} tasks`
        )
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-primary btn-sm',
          onClick: () => handleAddTask(),
        },
        'Add Task'
      )
    ),
    el(
      'div',
      { className: 'toolbar' },
      el('div', { className: 'toolbar-filters' }, statusFilterGroup, prioritySelect),
      searchInput
    ),
    filtered.length === 0
      ? el(
          'div',
          { className: 'empty-state' },
          el('h3', { className: 'empty-state-title' }, allTasks.length === 0 ? 'No tasks added yet' : 'No matching tasks'),
          el(
            'p',
            { className: 'empty-state-text' },
            allTasks.length === 0
              ? 'Add tasks with due dates and priority levels to keep event preparation on schedule.'
              : 'Adjust your status, priority, or search filters to view tasks.'
          ),
          allTasks.length === 0
            ? el('button', { type: 'button', className: 'btn btn-primary', onClick: () => handleAddTask() }, 'Add First Task')
            : el(
                'button',
                {
                  type: 'button',
                  className: 'btn btn-secondary btn-sm',
                  onClick: () => {
                    state.taskFilters = { status: 'All', priority: 'All', query: '' };
                    renderModuleView();
                  },
                },
                'Reset Filters'
              )
        )
      : el(
          'div',
          { className: 'table-wrap' },
          el(
            'table',
            { className: 'data-table' },
            el(
              'thead',
              {},
              el(
                'tr',
                {},
                el('th', {}, 'Task'),
                el('th', {}, 'Assignee'),
                el('th', {}, 'Due Date'),
                el('th', {}, 'Priority'),
                el('th', {}, 'Status'),
                el('th', { className: 'col-actions' }, 'Actions')
              )
            ),
            el(
              'tbody',
              {},
              filtered.map((task) =>
                el(
                  'tr',
                  { className: task.status === 'Completed' ? 'row-completed' : '' },
                  el(
                    'td',
                    {},
                    el('div', { className: 'row-title' }, task.title),
                    task.notes ? el('div', { className: 'row-sub' }, task.notes) : null
                  ),
                  el('td', {}, task.assignee || 'Unassigned'),
                  el('td', { className: 'tabular' }, formatDisplayDate(task.dueDate)),
                  el('td', {}, el('span', { className: priorityClassName(task.priority) }, task.priority)),
                  el(
                    'td',
                    {},
                    el(
                      'select',
                      {
                        className: `inline-status-select select-${task.status.toLowerCase().replace(/\s+/g, '-')}`,
                        'aria-label': `Change status for task "${task.title}"`,
                        onChange: (e) => handleQuickTaskStatus(task, e.target.value),
                      },
                      TASK_STATUSES.map((s) =>
                        el('option', { value: s, selected: task.status === s }, s)
                      )
                    )
                  ),
                  el(
                    'td',
                    { className: 'col-actions' },
                    el(
                      'button',
                      {
                        type: 'button',
                        className: 'btn btn-ghost btn-sm',
                        'aria-label': `Edit task "${task.title}"`,
                        onClick: () => handleEditTask(task),
                      },
                      'Edit'
                    ),
                    el(
                      'button',
                      {
                        type: 'button',
                        className: 'btn btn-danger-ghost btn-sm',
                        'aria-label': `Delete task "${task.title}"`,
                        onClick: () => handleDeleteTask(task),
                      },
                      'Delete'
                    )
                  )
                )
              )
            )
          )
        )
  );

  container.appendChild(panel);
}

// ---------------------------------------------------------------------------
// 3. Vendor Management Module
// ---------------------------------------------------------------------------

function renderVendorsModule(container) {
  const allVendors = state.workspace.vendors || [];
  const vs = state.workspace.vendorSummary;

  const q = state.vendorFilters.query.trim().toLowerCase();
  const filtered = allVendors.filter((v) => {
    if (
      state.vendorFilters.paymentStatus !== 'All' &&
      v.paymentStatus !== state.vendorFilters.paymentStatus
    ) {
      return false;
    }
    if (q) {
      const hay = `${v.name} ${v.serviceCategory} ${v.contactInfo}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const paymentFilter = el(
    'div',
    { className: 'segmented-control', role: 'group', 'aria-label': 'Filter vendors by payment status' },
    ['All', ...PAYMENT_STATUSES].map((ps) =>
      el(
        'button',
        {
          type: 'button',
          className:
            state.vendorFilters.paymentStatus === ps ? 'segment-btn active' : 'segment-btn',
          'aria-pressed': String(state.vendorFilters.paymentStatus === ps),
          onClick: () => {
            state.vendorFilters.paymentStatus = ps;
            renderModuleView();
          },
        },
        ps
      )
    )
  );

  const searchInput = el('input', {
    type: 'search',
    className: 'input-control search-input',
    placeholder: 'Search vendor or category...',
    'aria-label': 'Search vendors',
    value: state.vendorFilters.query,
    onInput: (e) => {
      state.vendorFilters.query = e.target.value;
      renderModuleView();
    },
  });

  const panel = el(
    'section',
    { className: 'panel' },
    el(
      'div',
      { className: 'panel-header' },
      el(
        'div',
        { className: 'panel-title-group' },
        el('h2', { className: 'panel-title' }, 'Vendor Management'),
        el(
          'p',
          { className: 'panel-subtitle' },
          `${vs.totalVendors} vendors · Total agreed ${money(vs.totalAgreed)} · ${vs.paidCount} Paid · ${vs.partialCount} Partial · ${vs.pendingCount} Pending`
        )
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-primary btn-sm',
          onClick: () => handleAddVendor(),
        },
        'Add Vendor'
      )
    ),
    el('div', { className: 'toolbar' }, paymentFilter, searchInput),
    filtered.length === 0
      ? el(
          'div',
          { className: 'empty-state' },
          el('h3', { className: 'empty-state-title' }, allVendors.length === 0 ? 'No vendors registered' : 'No matching vendors'),
          el(
            'p',
            { className: 'empty-state-text' },
            allVendors.length === 0
              ? 'Add catering, AV, venue, photography, and decor vendors to track contracts and payment status.'
              : 'Try clearing your search or payment status filter.'
          ),
          allVendors.length === 0
            ? el('button', { type: 'button', className: 'btn btn-primary', onClick: () => handleAddVendor() }, 'Add First Vendor')
            : null
        )
      : el(
          'div',
          { className: 'table-wrap' },
          el(
            'table',
            { className: 'data-table' },
            el(
              'thead',
              {},
              el(
                'tr',
                {},
                el('th', {}, 'Vendor'),
                el('th', {}, 'Service Category'),
                el('th', {}, 'Contact Info'),
                el('th', { className: 'col-num' }, 'Agreed Cost'),
                el('th', {}, 'Payment Status'),
                el('th', { className: 'col-actions' }, 'Actions')
              )
            ),
            el(
              'tbody',
              {},
              filtered.map((vendor) =>
                el(
                  'tr',
                  {},
                  el('td', { className: 'row-title' }, vendor.name),
                  el('td', {}, vendor.serviceCategory),
                  el('td', {}, vendor.contactInfo),
                  el('td', { className: 'col-num' }, money(vendor.agreedCost)),
                  el(
                    'td',
                    {},
                    el(
                      'select',
                      {
                        className: `inline-status-select select-${vendor.paymentStatus.toLowerCase().replace(/\s+/g, '-')}`,
                        'aria-label': `Change payment status for ${vendor.name}`,
                        onChange: (e) => handleQuickVendorPayment(vendor, e.target.value),
                      },
                      PAYMENT_STATUSES.map((s) =>
                        el('option', { value: s, selected: vendor.paymentStatus === s }, s)
                      )
                    )
                  ),
                  el(
                    'td',
                    { className: 'col-actions' },
                    el(
                      'button',
                      {
                        type: 'button',
                        className: 'btn btn-ghost btn-sm',
                        'aria-label': `Edit vendor ${vendor.name}`,
                        onClick: () => handleEditVendor(vendor),
                      },
                      'Edit'
                    ),
                    el(
                      'button',
                      {
                        type: 'button',
                        className: 'btn btn-danger-ghost btn-sm',
                        'aria-label': `Delete vendor ${vendor.name}`,
                        onClick: () => handleDeleteVendor(vendor),
                      },
                      'Delete'
                    )
                  )
                )
              )
            )
          )
        )
  );

  container.appendChild(panel);
}

// ---------------------------------------------------------------------------
// 4. Event Schedule / Run-of-Show Timeline Module
// ---------------------------------------------------------------------------

function renderScheduleModule(container) {
  const items = sortScheduleChronologically(state.workspace.schedule || []);

  const panel = el(
    'section',
    { className: 'panel' },
    el(
      'div',
      { className: 'panel-header' },
      el(
        'div',
        { className: 'panel-title-group' },
        el('h2', { className: 'panel-title' }, 'Event Schedule & Run-of-Show'),
        el(
          'p',
          { className: 'panel-subtitle' },
          `${items.length} chronological time slots · ${formatDisplayDate(state.workspace.event.date)}`
        )
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-primary btn-sm',
          onClick: () => handleAddScheduleItem(),
        },
        'Add Time Slot'
      )
    ),
    items.length === 0
      ? el(
          'div',
          { className: 'empty-state' },
          el('h3', { className: 'empty-state-title' }, 'No schedule items yet'),
          el(
            'p',
            { className: 'empty-state-text' },
            'Build a chronological run-of-show with start times, stages, and assigned vendor leads.'
          ),
          el(
            'button',
            { type: 'button', className: 'btn btn-primary', onClick: () => handleAddScheduleItem() },
            'Add First Time Slot'
          )
        )
      : el(
          'div',
          { className: 'timeline-list', role: 'list' },
          items.map((item) => {
            const timeRange = item.endTime ? `${item.timeSlot} – ${item.endTime}` : item.timeSlot;
            return el(
              'div',
              { className: 'timeline-row', role: 'listitem' },
              el('div', { className: 'timeline-time' }, timeRange),
              el(
                'div',
                { className: 'timeline-main' },
                el('div', { className: 'timeline-title' }, item.title),
                el(
                  'div',
                  { className: 'timeline-meta' },
                  el('span', {}, item.location),
                  item.assignedLead ? el('span', { 'aria-hidden': 'true' }, '·') : null,
                  item.assignedLead ? el('span', {}, `Lead: ${item.assignedLead}`) : null
                ),
                item.notes ? el('p', { className: 'timeline-notes' }, item.notes) : null
              ),
              el(
                'div',
                { className: 'timeline-actions' },
                el(
                  'button',
                  {
                    type: 'button',
                    className: 'btn btn-ghost btn-sm',
                    'aria-label': `Edit schedule item "${item.title}"`,
                    onClick: () => handleEditScheduleItem(item),
                  },
                  'Edit'
                ),
                el(
                  'button',
                  {
                    type: 'button',
                    className: 'btn btn-danger-ghost btn-sm',
                    'aria-label': `Delete schedule item "${item.title}"`,
                    onClick: () => handleDeleteScheduleItem(item),
                  },
                  'Delete'
                )
              )
            );
          })
        )
  );

  container.appendChild(panel);
}

// ---------------------------------------------------------------------------
// 5. Budget & Expense Tracker Module
// ---------------------------------------------------------------------------

function renderCategoryProgressRow(cat, showActions = true) {
  const fillClass = cat.isOverBudget
    ? 'progress-fill over'
    : cat.percentUsed >= 85
      ? 'progress-fill warn'
      : 'progress-fill';

  const fill = el('div', { className: fillClass });
  fill.style.width = `${cat.barWidthPercent}%`;

  const statusText = cat.isOverBudget
    ? `Over by ${money(Math.abs(cat.remaining))}`
    : `${money(cat.remaining)} remaining`;

  return el(
    'div',
    { className: 'category-row' },
    el(
      'div',
      { className: 'category-row-top' },
      el(
        'div',
        { className: 'category-name-group' },
        el('span', { className: 'category-name' }, cat.category),
        cat.isOverBudget
          ? el('span', { className: 'status-tag status-over' }, 'Over Budget')
          : null
      ),
      el(
        'div',
        { className: 'category-numbers' },
        el(
          'span',
          { className: 'tabular' },
          `${money(cat.spentAmount)} spent of ${money(cat.allocatedAmount)}`
        ),
        showActions
          ? el(
              'button',
              {
                type: 'button',
                className: 'btn btn-ghost btn-sm',
                'aria-label': `Edit budget limit for ${cat.category}`,
                onClick: () => handleSaveBudgetCategory(cat),
              },
              'Edit Limit'
            )
          : null,
        showActions && cat.id
          ? el(
              'button',
              {
                type: 'button',
                className: 'btn btn-danger-ghost btn-sm',
                'aria-label': `Remove budget allocation for ${cat.category}`,
                onClick: () => handleDeleteBudgetCategory(cat),
              },
              'Remove'
            )
          : null
      )
    ),
    el(
      'div',
      {
        className: 'progress-track',
        role: 'progressbar',
        'aria-label': `${cat.category} budget usage`,
        'aria-valuenow': String(Math.round(cat.percentUsed)),
        'aria-valuemin': '0',
        'aria-valuemax': '100',
      },
      fill
    ),
    el(
      'div',
      { className: 'category-row-bottom' },
      el('span', {}, `${cat.expenseCount} expense${cat.expenseCount === 1 ? '' : 's'} · ${cat.percentUsed}% used`),
      el('span', { className: cat.isOverBudget ? 'tabular text-danger' : 'tabular' }, statusText)
    )
  );
}

function renderBudgetModule(container) {
  const { categoryBreakdown, expenses } = state.workspace;

  const totalAllocated = categoryBreakdown.reduce((s, c) => s + (c.allocatedAmount || 0), 0);

  // Panel 1: Category Budget Allocations
  const categoriesPanel = el(
    'section',
    { className: 'panel' },
    el(
      'div',
      { className: 'panel-header' },
      el(
        'div',
        { className: 'panel-title-group' },
        el('h2', { className: 'panel-title' }, 'Category Budget Allocations'),
        el(
          'p',
          { className: 'panel-subtitle' },
          `${money(totalAllocated)} allocated across ${categoryBreakdown.length} categories`
        )
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => handleSaveBudgetCategory(null),
        },
        'Allocate Category'
      )
    ),
    categoryBreakdown.length === 0
      ? el(
          'div',
          { className: 'empty-state' },
          el('h3', { className: 'empty-state-title' }, 'No category limits set'),
          el(
            'p',
            { className: 'empty-state-text' },
            'Allocate budget limits per category (Venue, Catering, AV, Decor) to monitor real-time utilization.'
          ),
          el(
            'button',
            { type: 'button', className: 'btn btn-secondary', onClick: () => handleSaveBudgetCategory(null) },
            'Allocate First Category'
          )
        )
      : el(
          'div',
          { className: 'category-list' },
          categoryBreakdown.map((cat) => renderCategoryProgressRow(cat, true))
        )
  );

  // Panel 2: Expense Ledger
  const categoryNames = Array.from(
    new Set(expenses.map((x) => x.category).filter(Boolean))
  ).sort();

  const q = state.expenseFilters.query.trim().toLowerCase();
  const filteredExpenses = expenses.filter((exp) => {
    if (
      state.expenseFilters.category !== 'All' &&
      exp.category !== state.expenseFilters.category
    ) {
      return false;
    }
    if (q) {
      const hay = `${exp.title} ${exp.category} ${exp.vendorName} ${exp.notes}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const catSelect = el(
    'select',
    {
      className: 'select-control',
      'aria-label': 'Filter expenses by category',
      onChange: (e) => {
        state.expenseFilters.category = e.target.value;
        renderModuleView();
      },
    },
    ['All', ...categoryNames].map((c) =>
      el(
        'option',
        { value: c, selected: state.expenseFilters.category === c },
        c === 'All' ? 'All Categories' : c
      )
    )
  );

  const searchInput = el('input', {
    type: 'search',
    className: 'input-control search-input',
    placeholder: 'Search expenses or vendors...',
    'aria-label': 'Search expenses',
    value: state.expenseFilters.query,
    onInput: (e) => {
      state.expenseFilters.query = e.target.value;
      renderModuleView();
    },
  });

  const expensesPanel = el(
    'section',
    { className: 'panel' },
    el(
      'div',
      { className: 'panel-header' },
      el(
        'div',
        { className: 'panel-title-group' },
        el('h2', { className: 'panel-title' }, 'Expense Ledger'),
        el(
          'p',
          { className: 'panel-subtitle' },
          `Showing ${filteredExpenses.length} of ${expenses.length} recorded expenses`
        )
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-primary btn-sm',
          onClick: () => handleAddExpense(),
        },
        'Log Expense'
      )
    ),
    el('div', { className: 'toolbar' }, catSelect, searchInput),
    filteredExpenses.length === 0
      ? el(
          'div',
          { className: 'empty-state' },
          el('h3', { className: 'empty-state-title' }, expenses.length === 0 ? 'No expenses logged yet' : 'No matching expenses'),
          el(
            'p',
            { className: 'empty-state-text' },
            expenses.length === 0
              ? 'Log deposits, invoices, and vendor payments to automatically recalculate remaining funds.'
              : 'Try adjusting your category filter or search query.'
          ),
          expenses.length === 0
            ? el('button', { type: 'button', className: 'btn btn-primary', onClick: () => handleAddExpense() }, 'Log First Expense')
            : null
        )
      : el(
          'div',
          { className: 'table-wrap' },
          el(
            'table',
            { className: 'data-table' },
            el(
              'thead',
              {},
              el(
                'tr',
                {},
                el('th', {}, 'Date'),
                el('th', {}, 'Expense'),
                el('th', {}, 'Category'),
                el('th', {}, 'Linked Vendor'),
                el('th', { className: 'col-num' }, 'Amount'),
                el('th', { className: 'col-actions' }, 'Actions')
              )
            ),
            el(
              'tbody',
              {},
              filteredExpenses.map((exp) =>
                el(
                  'tr',
                  {},
                  el('td', { className: 'tabular' }, formatDisplayDate(exp.date)),
                  el(
                    'td',
                    {},
                    el('div', { className: 'row-title' }, exp.title),
                    exp.notes ? el('div', { className: 'row-sub' }, exp.notes) : null
                  ),
                  el('td', {}, exp.category),
                  el('td', {}, exp.vendorName || 'Direct Purchase'),
                  el('td', { className: 'col-num' }, money(exp.amount)),
                  el(
                    'td',
                    { className: 'col-actions' },
                    el(
                      'button',
                      {
                        type: 'button',
                        className: 'btn btn-ghost btn-sm',
                        'aria-label': `Edit expense "${exp.title}"`,
                        onClick: () => handleEditExpense(exp),
                      },
                      'Edit'
                    ),
                    el(
                      'button',
                      {
                        type: 'button',
                        className: 'btn btn-danger-ghost btn-sm',
                        'aria-label': `Delete expense "${exp.title}"`,
                        onClick: () => handleDeleteExpense(exp),
                      },
                      'Delete'
                    )
                  )
                )
              )
            )
          )
        )
  );

  container.appendChild(categoriesPanel);
  container.appendChild(expensesPanel);
}

// ---------------------------------------------------------------------------
// CRUD Action Handlers (End-to-End API Persistence + Immediate Recalculation)
// ---------------------------------------------------------------------------

function handleEditEvent(evt) {
  openEventModal(
    evt,
    async (payload) => {
      await api.updateEvent(evt.id, payload);
      showToast(`Updated "${payload.name}".`);
      await refreshAll(evt.id);
    },
    activeCurrencyCode()
  );
}

async function handleDeleteEvent(evt) {
  const confirmed = await openConfirmDialog({
    title: 'Delete Event',
    message: `Delete "${evt.name}" along with all its tasks, vendors, schedule items, and expenses? This action cannot be undone.`,
    confirmLabel: 'Delete Event',
  });
  if (!confirmed) return;

  try {
    await api.deleteEvent(evt.id);
    showToast(`Deleted event "${evt.name}".`);
    if (state.activeEventId === evt.id) {
      state.activeEventId = null;
    }
    await refreshAll();
  } catch (err) {
    showToast(err?.message || 'Failed to delete event.', 'error');
  }
}

function handleAddTask() {
  openTaskModal(null, async (payload) => {
    await api.createTask({ eventId: state.activeEventId, ...payload });
    showToast(`Added task "${payload.title}".`);
    await refreshAll(state.activeEventId);
  });
}

function handleEditTask(task) {
  openTaskModal(task, async (payload) => {
    await api.updateTask(task.id, payload);
    showToast(`Updated task "${payload.title}".`);
    await refreshAll(state.activeEventId);
  });
}

async function handleQuickTaskStatus(task, newStatus) {
  try {
    await api.updateTask(task.id, {
      title: task.title,
      status: newStatus,
      priority: task.priority,
      dueDate: task.dueDate || '',
      assignee: task.assignee || '',
      notes: task.notes || '',
    });
    showToast(`Task marked as ${newStatus}.`);
    await refreshAll(state.activeEventId);
  } catch (err) {
    showToast(err?.message || 'Failed to update task status.', 'error');
  }
}

async function handleDeleteTask(task) {
  const confirmed = await openConfirmDialog({
    title: 'Delete Task',
    message: `Remove "${task.title}" from the task list?`,
    confirmLabel: 'Delete Task',
  });
  if (!confirmed) return;

  try {
    await api.deleteTask(task.id);
    showToast(`Deleted task "${task.title}".`);
    await refreshAll(state.activeEventId);
  } catch (err) {
    showToast(err?.message || 'Failed to delete task.', 'error');
  }
}

function handleAddVendor() {
  openVendorModal(
    null,
    async (payload) => {
      await api.createVendor({ eventId: state.activeEventId, ...payload });
      showToast(`Added vendor "${payload.name}".`);
      await refreshAll(state.activeEventId);
    },
    activeCurrencyCode()
  );
}

function handleEditVendor(vendor) {
  openVendorModal(
    vendor,
    async (payload) => {
      await api.updateVendor(vendor.id, payload);
      showToast(`Updated vendor "${payload.name}".`);
      await refreshAll(state.activeEventId);
    },
    activeCurrencyCode()
  );
}

async function handleQuickVendorPayment(vendor, newPaymentStatus) {
  try {
    await api.updateVendor(vendor.id, {
      name: vendor.name,
      serviceCategory: vendor.serviceCategory,
      contactInfo: vendor.contactInfo,
      agreedCost: vendor.agreedCost,
      paymentStatus: newPaymentStatus,
    });
    showToast(`${vendor.name} payment set to ${newPaymentStatus}.`);
    await refreshAll(state.activeEventId);
  } catch (err) {
    showToast(err?.message || 'Failed to update payment status.', 'error');
  }
}

async function handleDeleteVendor(vendor) {
  const confirmed = await openConfirmDialog({
    title: 'Delete Vendor',
    message: `Remove "${vendor.name}" from this event's vendor directory?`,
    confirmLabel: 'Delete Vendor',
  });
  if (!confirmed) return;

  try {
    await api.deleteVendor(vendor.id);
    showToast(`Removed vendor "${vendor.name}".`);
    await refreshAll(state.activeEventId);
  } catch (err) {
    showToast(err?.message || 'Failed to remove vendor.', 'error');
  }
}

function handleAddScheduleItem() {
  openScheduleModal(null, state.workspace?.vendors || [], async (payload) => {
    await api.createScheduleItem({ eventId: state.activeEventId, ...payload });
    showToast(`Added "${payload.title}" to schedule.`);
    await refreshAll(state.activeEventId);
  });
}

function handleEditScheduleItem(item) {
  openScheduleModal(item, state.workspace?.vendors || [], async (payload) => {
    await api.updateScheduleItem(item.id, payload);
    showToast(`Updated schedule item "${payload.title}".`);
    await refreshAll(state.activeEventId);
  });
}

async function handleDeleteScheduleItem(item) {
  const confirmed = await openConfirmDialog({
    title: 'Delete Schedule Slot',
    message: `Remove "${item.title}" (${item.timeSlot}) from the run-of-show timeline?`,
    confirmLabel: 'Delete Slot',
  });
  if (!confirmed) return;

  try {
    await api.deleteScheduleItem(item.id);
    showToast(`Removed "${item.title}" from timeline.`);
    await refreshAll(state.activeEventId);
  } catch (err) {
    showToast(err?.message || 'Failed to delete schedule item.', 'error');
  }
}

function handleSaveBudgetCategory(existingCat) {
  openBudgetCategoryModal(
    existingCat,
    async (payload) => {
      await api.saveBudgetCategory(state.activeEventId, payload);
      showToast(`Saved budget limit for ${payload.category}.`);
      await refreshAll(state.activeEventId);
    },
    activeCurrencyCode()
  );
}

async function handleDeleteBudgetCategory(cat) {
  const confirmed = await openConfirmDialog({
    title: 'Remove Category Limit',
    message: `Remove the budget limit for "${cat.category}"? Logged expenses in this category will remain intact.`,
    confirmLabel: 'Remove Limit',
  });
  if (!confirmed) return;

  try {
    await api.deleteBudgetCategory(state.activeEventId, cat.id);
    showToast(`Removed allocation for ${cat.category}.`);
    await refreshAll(state.activeEventId);
  } catch (err) {
    showToast(err?.message || 'Failed to remove category allocation.', 'error');
  }
}

function handleAddExpense() {
  openExpenseModal(
    null,
    state.workspace?.budgetCategories || [],
    state.workspace?.vendors || [],
    async (payload) => {
      await api.createExpense({ eventId: state.activeEventId, ...payload });
      showToast(`Logged expense "${payload.title}".`);
      await refreshAll(state.activeEventId);
    },
    activeCurrencyCode()
  );
}

function handleEditExpense(expense) {
  openExpenseModal(
    expense,
    state.workspace?.budgetCategories || [],
    state.workspace?.vendors || [],
    async (payload) => {
      await api.updateExpense(expense.id, payload);
      showToast(`Updated expense "${payload.title}".`);
      await refreshAll(state.activeEventId);
    },
    activeCurrencyCode()
  );
}

async function handleDeleteExpense(expense) {
  const confirmed = await openConfirmDialog({
    title: 'Delete Expense',
    message: `Delete expense "${expense.title}" (${money(expense.amount)})? Total spent and remaining funds will be recalculated immediately.`,
    confirmLabel: 'Delete Expense',
  });
  if (!confirmed) return;

  try {
    await api.deleteExpense(expense.id);
    showToast(`Deleted expense "${expense.title}".`);
    await refreshAll(state.activeEventId);
  } catch (err) {
    showToast(err?.message || 'Failed to delete expense.', 'error');
  }
}

bootstrap();
