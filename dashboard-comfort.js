'use strict';

window.NoctigardeComfort = (() => {
  const t = (fr, en) => document.documentElement.lang === 'en' ? en : fr;
  function button(label) {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = 'button button-small button-ghost';
    node.textContent = label;
    node.dataset.i18nIgnore = 'true';
    return node;
  }

  function linkedView(id) {
    const url = new URL(location.href);
    const tab = url.searchParams.get('tab');
    const subtab = url.searchParams.get('section');
    if (!tab || url.searchParams.get('guild') !== id) return null;
    url.searchParams.delete('tab');
    url.searchParams.delete('section');
    history.replaceState(history.state, '', url);
    return { guildId: id, tab, subtab };
  }

  function share(root) {
    const link = button('');
    link.dataset.copyView = '';
    NoctigardeI18n.bind(link, () => {
      link.textContent = t('Copier le lien', 'Copy link');
      link.title = t('Lien vers cette rubrique', 'Link to this section');
    });
    link.onclick = async () => {
      const url = new URL('/dashboard', location.origin);
      url.searchParams.set('guild', selectedGuildId);
      url.searchParams.set('tab', activeDashboardTab);
      const section = activeDashboardSubtabs[activeDashboardTab];
      if (section) url.searchParams.set('section', section);
      try {
        await copyTextForSpreadsheet(url.href);
        toast(t('Lien de la rubrique copié.', 'Section link copied.'));
      } catch { window.prompt(link.title, url.href); }
    };
    link.className = 'view-link';
    const name = root.querySelector('.control-summary p:last-child');
    if (!name) return;
    const row = document.createElement('div');
    row.className = 'view-location';
    name.replaceWith(row);
    row.append(name, link);
  }

  function undo(id, guildId) {
    const item = document.querySelector('[data-toasts] .toast:last-child');
    if (!item || !currentState?.viewerAccess?.canManageGuild) return;
    const action = button(t('Annuler le réglage', 'Undo setting'));
    item.append(action);
    action.onclick = async () => {
      if (selectedGuildId !== guildId || !confirm(t('Rétablir les réglages précédents ?', 'Restore previous settings?'))) return;
      action.disabled = true;
      try {
        await api('/api/guilds/' + guildId + '/configuration-history', {
          method: 'POST', body: JSON.stringify({ historyId: id, undo: true })
        });
        if (selectedGuildId === guildId) {
          await refreshGuildState();
          toast(t('Réglages restaurés.', 'Settings restored.'));
        }
      } catch (error) { toast(dashboardErrorMessage(error), 'error'); }
    };
  }

  const prefix = 'noctigarde:filters:';
  const filterKey = type => prefix + currentUser.id + ':' + selectedGuildId + ':' + type;
  function remember(type, filters) {
    try {
      if (Object.values(filters).some(Boolean)) sessionStorage.setItem(filterKey(type), JSON.stringify(filters));
      else sessionStorage.removeItem(filterKey(type));
    } catch {}
  }
  function stored(type) {
    try { return JSON.parse(sessionStorage.getItem(filterKey(type))) || {}; }
    catch { return {}; }
  }
  let pending;
  function restoreFilters() {
    payrollHistoryFilters = { ...payrollHistoryFilters, ...stored('payroll-history') };
    dossierFilters = stored('dossier');
    pending = new Set(['audit', 'moderation', 'dossier']);
  }

  function filters(root) {
    for (const kind of ['audit', 'moderation', 'payroll-history', 'dossier']) {
      const form = root.querySelector('[data-' + kind + '-filter]');
      if (!form) continue;
      form.addEventListener('submit', () => remember(kind, formData(form)), true);
      form.querySelector('[data-' + kind + '-reset]')?.addEventListener('click', () => remember(kind, {}), true);
      if (!pending?.delete(kind)) continue;
      const values = stored(kind);
      if (!Object.keys(values).length) continue;
      if (kind === 'audit') loadAuditLogs(values, 'server');
      if (kind === 'moderation' && !expandedModerationCaseId) loadModerationCases(values);
      if (kind === 'dossier' && values.query?.length >= 3 && currentState.advanced) loadDossierArchiveSearch(values);
    }
  }

  const dirty = new Set();
  function track(root) {
    dirty.clear();
    for (const form of root.querySelectorAll('form[data-action-form^="set-"],form[data-action-form^="edit-"],form[data-action-form="community-save-panel-theme"],form[data-scheduled-editor],form[data-action-form="custom-embed-edit"],form[data-action-form="create-dossier-type"],form[data-action-form="community-recruitment-review-channel"]')) {
      const serialized = () => JSON.stringify([...new FormData(form).entries()]);
      const initial = serialized();
      const change = () => serialized() === initial ? dirty.delete(form) : dirty.add(form);
      form.addEventListener('input', change);
      form.addEventListener('change', change);
    }
  }
  function unsaved(except) {
    return [...dirty].some(form => form.isConnected && form !== except);
  }
  window.addEventListener('beforeunload', event => {
    if (!unsaved()) return;
    event.preventDefault();
    event.returnValue = true;
  });
  function guard(event) {
    if (event.type === 'click' && !event.target.closest('[data-dashboard-tab],[data-select-guild],[data-workspace-search-type],[data-ticket-inbox],[data-restore-config],[data-audit-reset],[data-moderation-reset],[data-dossier-reset],[data-home-customize],.draft-status button')) return;
    if (event.type === 'submit' && !event.target.closest('[data-dashboard-main]')) return;
    if (!unsaved(event.target)) return;
    if (!confirm(t('Des réglages ne sont pas enregistrés. Continuer sans les enregistrer ?', 'There are unsaved settings. Discard changes?'))) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }
  document.addEventListener('click', guard, true);
  document.addEventListener('submit', guard, true);

  function conditions(root, state) {
    for (const form of root.querySelectorAll('[data-action-form="set-automod-settings"]')) {
      const rules = { invite: 'inviteFilter', spam: 'spamFilter', forbiddenWords: 'forbiddenWords',
        premiumCaps: 'premiumCaps', premiumMention: 'premiumMentions', premiumProgressive: 'premiumProgressive', premiumRaid: 'premiumRaid' };
      const checked = name => form.querySelector('input[type=checkbox][name="' + name + '"]')?.checked ?? true;
      const apply = () => {
        for (const field of form.querySelectorAll('.automod-control-grid [name]')) {
          const key = Object.keys(rules).find(name => field.name.startsWith(name));
          const group = field.closest('.automod-control-grid > div');
          if (group && key) group.hidden = !checked('enabled') || !checked(rules[key] + 'Enabled');
        }
      };
      form.addEventListener('change', apply);
      apply();
    }
    const config = state.config || {};
    const mapping = { 'set-service-role': 'serviceRoleId', 'set-log-channel': 'logChannelId',
      'set-updates-channel': 'updatesChannelId', 'set-updates-role': 'updatesPingRoleId',
      'set-status-channel': 'statusChannelId', 'set-auto-role': 'autoRoleId' };
    for (const [action, field] of Object.entries(mapping)) {
      const select = root.querySelector('[data-action-form="' + action + '"] select');
      if (!select || !config[field] || [...select.options].some(o => o.value === config[field])) continue;
      const warning = document.createElement('small');
      warning.className = 'obsolete-setting';
      warning.dataset.i18nIgnore = 'true';
      NoctigardeI18n.bind(warning, () => {
        warning.textContent = field.endsWith('RoleId') ? t('Rôle indisponible. Choisis un autre rôle.', 'Role unavailable. Choose a replacement.')
          : t('Salon indisponible. Choisis un autre salon.', 'Channel unavailable. Choose a replacement.');
      });
      select.after(warning);
      select.addEventListener('change', () => { warning.hidden = Boolean(select.value); });
    }
  }

  function group(host, rows, kind) {
    if (rows.length < 2) return;
    const bar = document.createElement('div');
    bar.className = 'selection-actions';
    const start = button(t('Sélectionner', 'Select'));
    const controls = document.createElement('div');
    controls.hidden = true;
    const boxes = rows.map(([target, id]) => {
      const input = document.createElement('input');
      input.className = 'batch-check';
      input.type = 'checkbox';
      input.value = id;
      input.hidden = true;
      input.dataset.i18nIgnore = 'true';
      NoctigardeI18n.bind(input, () => input.setAttribute('aria-label', t('Sélectionner', 'Select') + ' : ' + target.innerText.slice(0, 100)));
      target.prepend(input);
      return input;
    });
    const checked = () => boxes.filter(box => box.checked);
    const sync = () => {
      const n = checked().length;
      start.textContent = controls.hidden ? t('Sélectionner', 'Select') : t('Annuler', 'Cancel') + ' (' + n + ')';
      for (const btn of controls.children) btn.disabled = !n;
      for (const box of boxes) box.disabled = n >= 20 && !box.checked;
    };
    start.onclick = () => {
      controls.hidden = !controls.hidden;
      for (const box of boxes) { box.hidden = controls.hidden; box.checked = false; }
      sync();
    };
    for (const box of boxes) box.onchange = sync;
    const options = kind === 'priority' ? [['normal','Normal'],['important','Important'],['urgent','Urgent']]
      : [['read','Marquer comme lu','Mark as read'],['dismiss','Retirer','Dismiss']];
    for (const [value, label, english = label] of options) {
      const action = button('');
      NoctigardeI18n.bind(action, () => { action.textContent = t(label, english); });
      action.onclick = async () => {
        const ids = checked().map(box => box.value);
        if (!ids.length || !confirm(action.textContent + ' · ' + ids.length + ' ?')) return;
        for (const btn of bar.querySelectorAll('button,input')) btn.disabled = true;
        for (const box of boxes) box.disabled = true;
        await runAction('dashboard-selection', { kind, value, ids }, action);
        start.disabled = false;
        sync();
      };
      controls.append(action);
    }
    bar.append(start, controls);
    NoctigardeI18n.bind(start, sync);
    host.before(bar);
  }

  function bind(root, state) {
    share(root);
    track(root);
    conditions(root, state);
    filters(root);
    for (const list of root.querySelectorAll('.notification-center:not(.is-compact) .notification-list')) {
      group(list, [...list.querySelectorAll('.notification-item')].map(row =>
        [row.querySelector('.notification-actions'), row.querySelector('[data-notification-key]').dataset.notificationKey]), 'notification');
    }
    const table = root.querySelector('.ticket-inbox-table');
    if (table) group(table.closest('.table-shell'), [...table.querySelectorAll('[data-dossier-detail]')].flatMap(btn => {
      const ticket = state.dossiers.items?.find(row => String(row.id) === btn.dataset.dossierDetail);
      return ticket?.channelId && ticket.status !== 'closed' ? [[btn.closest('td'), ticket.channelId]] : [];
    }), 'priority');
  }
  return { bind, linkedView, restoreFilters, undo };
})();
