'use strict';

const pendingEmbedForms = new Set();
let dashboardSearchSelection = 0;

function bindGuildActionForm(form) {
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const action = form.dataset.actionForm;
    const button = $('button[type="submit"]', form);
    const key = /^custom-embed-(create|edit)$/.test(action) ? selectedGuildId + ':' + action : null;
    if (form.dataset.pending || (key && pendingEmbedForms.has(key))) return;
    if (form.dataset.confirmMessage) {
      const message = window.NoctigardeI18n.translate(form.dataset.confirmMessage);
      if (!window.confirm(message.replace('{title}', () => form.dataset.confirmTitle || ''))) return;
    }
    if (form.dataset.payrollArchiveWeek) expandedPayrollArchiveWeek = form.dataset.payrollArchiveWeek;
    const version = guildSelectionVersion;
    form.dataset.pending = 'true';
    if (key) pendingEmbedForms.add(key);
    setLoading(button, true);
    try {
      const data = await actionFormData(form, action);
      if (version === guildSelectionVersion && form.isConnected) await runAction(action, data, button);
    } catch (error) {
      if (version === guildSelectionVersion) toast(error.message || 'Image impossible à préparer.', 'error');
    } finally {
      delete form.dataset.pending;
      if (key) pendingEmbedForms.delete(key);
      setLoading(button, false);
    }
  });
}

async function openDashboardSearchResult(type, id) {
  const selection = ++dashboardSearchSelection;
  const views = {
    inbox: ['dossiers', 'registry'], attendance: ['service', 'attendance'],
    member: ['audit', 'member'], ticket: ['dossiers', 'registry'], sanction: ['moderation', 'sanctions'],
    language: ['configuration', 'base'], roles: ['configuration', 'base'], automod: ['moderation', 'automod'],
    planning: ['community', 'planning'], reports: ['operations', 'reports'], 'audit-log': ['audit', 'journal'],
    payroll: ['service', 'payroll'], drafts: ['operations', 'announcements'], alerts: ['operations', 'alerts'],
    recruitment: ['community', 'recruitment'], suggestions: ['community', 'suggestions'], analytics: ['community', 'analytics'],
    diagnostics: ['moderation', 'automod'], 'ticket-panel': ['dossiers', 'settings'],
    'service-panel': ['configuration', 'general'], 'salary-rate': ['service', 'payroll'],
    'new-post': ['embeds', 'create'], 'log-channel': ['configuration', 'base']
  };
  if (type === 'setting' && id === 'security') {
    $('[data-open-workspace-tools]')?.click();
    $('[data-workspace-view="security"]')?.click();
    return;
  }
  const target = views[type === 'setting' ? id : type];
  if (!target || !currentState || !availableDashboardTabs().some(t => t.id === target[0])) return;
  const [tab, subtab] = target;
  const version = guildSelectionVersion;
  const stillHere = () => selection === dashboardSearchSelection && version === guildSelectionVersion && activeDashboardTab === tab && activeDashboardSubtabs[tab] === subtab;
  activeDashboardTab = tab;
  activeDashboardSubtabs[tab] = subtab;
  if (type === 'member') selectedUserProfile = null;
  renderDashboard();
  if (type === 'setting') {
    const forms = { 'ticket-panel': 'publish-dossier-panel', 'service-panel': 'publish-service-panel',
      'salary-rate': 'set-payroll-settings', 'new-post': 'custom-embed-create', 'log-channel': 'set-log-channel',
      recruitment: 'community-create-recruitment-form', planning: 'community-create-shift' };
    const field = Object.hasOwn(forms, id) && document.querySelector('[data-action-form="' + forms[id] + '"] :is(select,input:not([type=hidden]),textarea)');
    if (field) {
      for (let parent = field.parentElement; parent; parent = parent.parentElement) {
        if (parent.matches('details')) parent.open = true;
      }
      field.focus();
      field.scrollIntoView({ block: 'center' });
      return;
    }
    const heading = id === 'diagnostics' && $('[data-permissions-heading]');
    (heading || $('.dashboard-subtab.is-active'))?.focus();
    return;
  }
  let node;
  if (type === 'member') {
    const payload = await api(`/api/guilds/${selectedGuildId}/users/${encodeURIComponent(id)}`);
    if (!stillHere()) return;
    selectedUserProfile = payload.profile;
    renderDashboard();
    node = $('.user-profile-card');
  } else if (type === 'ticket') {
    const exists = () => currentState?.dossiers?.items?.some(item => String(item.id) === id);
    if (!exists()) await refreshGuildState();
    if (!stillHere()) return;
    if (exists()) {
      resetTicketSearch();
      expandedDossierId = id;
      ticketInbox = ticketInboxGroup(currentState.dossiers.items.find(item => String(item.id) === id));
      renderDashboard();
      node = $(`[data-dossier-detail="${CSS.escape(id)}"]`);
    }
  } else if (type === 'sanction') {
    const payload = await api(`/api/guilds/${selectedGuildId}/moderation-cases?caseId=${encodeURIComponent(id)}`);
    if (!stillHere()) return;
    moderationFilters = { caseId: id };
    currentState.moderationCases = payload.moderationCases;
    expandedModerationCaseId = id;
    renderDashboard();
    node = $(`[data-case-detail="${CSS.escape(id)}"]`);
  }
  if (!node) return toast('Ce résultat n’est plus disponible.', 'error');
  if (!node.matches('button')) node.tabIndex = -1;
  node.focus();
  node.scrollIntoView({ block: 'center' });
}
