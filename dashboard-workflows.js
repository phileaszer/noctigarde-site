'use strict';

function memberChip(state, id) {
  const member = state.memberLabels?.[id];
  const avatar = member && safeDiscordImageUrl(member.avatar);
  return `<strong title="${escapeHtml(id)}">${avatar ? `<img src="${escapeHtml(avatar)}" width="20" height="20" alt=""> ` : ''}${escapeHtml(member?.name || id)}</strong>`;
}

const workflowText = (fr, en) => document.documentElement.lang === 'en' ? en : fr;

function bindMemberSearch(input) {
  const list = document.createElement('div');
  list.className = 'member-matches';
  list.dataset.i18nIgnore = 'true';
  list.setAttribute('aria-live', 'polite');
  input.after(list);
  input.autocomplete = 'off';
  input.inputMode = 'text';
  NoctigardeI18n.bind(input, () => {
    input.placeholder = workflowText('Pseudo ou ID Discord', 'Discord name or ID');
  });
  let generation = 0;
  let timer;
  const select = item => {
    input.value = item.id;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    list.textContent = item.title + ' · @' + item.detail;
    input.focus();
  };
  input.addEventListener('input', () => {
    const request = ++generation;
    clearTimeout(timer);
    list.replaceChildren();
    const text = input.value.trim().replace(/^<@!?(\d{17,20})>$/, '$1');
    const resolved = /^\d{17,20}$/.test(text);
    input.setCustomValidity(!text || resolved ? '' : workflowText('Choisis un membre dans la liste.', 'Select a member from the list.'));
    if (resolved) input.value = text;
    if (resolved || text.length < 2) return;
    const guild = selectedGuildId;
    const current = () => input.isConnected && request === generation && selectedGuildId === guild;
    timer = setTimeout(async () => {
      if (!current()) return;
      try {
        const { results } = await api('/api/guilds/' + guild + '/search?type=member&q=' + encodeURIComponent(text));
        if (!current()) return;
        const members = results.filter(row => row.type === 'member' && /^\d{17,20}$/.test(row.id));
        if (!members.length) list.textContent = workflowText('Aucun résultat. Essaie le pseudo Discord ou l’ID.', 'No match. Try a Discord username or ID.');
        for (const item of members) {
          const option = document.createElement('button');
          option.type = 'button';
          option.textContent = item.title + ' · @' + item.detail + ' · ' + item.id;
          option.onclick = () => select(item);
          list.append(option);
        }
      } catch {
        if (current()) list.textContent = workflowText('Recherche indisponible. Utilise l’ID Discord.', 'Search unavailable. Use the Discord ID.');
      }
    }, 320);
  });
  for (const node of [input, list]) node.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      generation++;
      list.replaceChildren();
      input.focus();
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const buttons = [...list.children];
      if (!buttons.length) return;
      event.preventDefault();
      const index = buttons.indexOf(event.target) + (event.key === 'ArrowDown' ? 1 : -1);
      (buttons[index] || input).focus();
    }
  });
}

function suggestActionFix(error, guildId) {
  const toast = document.querySelector('[data-toasts] .toast-error:last-child');
  if (!toast || !currentState || guildId !== selectedGuildId) return;
  const reason = [error.message, error.payload?.code, error.payload?.fix].join(' ');
  let target;
  if (/service role|rôle de service|log channel|salon de logs/i.test(reason)) target = ['configuration', 'base', 'Configuration', 'Setup'];
  else if (/permission|missing access|discord refused|accès|droits|50013|50001/i.test(reason)) target = ['moderation', 'automod', 'Diagnostic', 'Permissions'];
  else if (/unknown channel|unknown role|salon supprimé|rôle supprimé/i.test(reason)) target = ['configuration', 'access', 'Réparation', 'Repair'];
  if (!target) return;
  const link = document.createElement('button');
  link.type = 'button';
  link.className = 'button button-small button-ghost';
  link.textContent = workflowText(target[2], target[3]);
  link.dataset.dashboardTab = target[0];
  link.dataset.openSubtab = target[1];
  if (target[0] === 'moderation') link.dataset.openPermissions = '';
  link.addEventListener('click', event => {
    if (guildId !== selectedGuildId) event.stopPropagation();
    setTimeout(() => toast.remove(), 0);
  });
  toast.append(link);
}

function bindDashboardWorkflows(root) {
  for (const field of root.querySelectorAll('input:is([name=userId],[name=referentId],[name=actorUserId]):not([type=hidden]):not([readonly]):not(:disabled)')) {
    if (!field.closest('[data-founder-section]')) bindMemberSearch(field);
  }
  for (const form of root.querySelectorAll('[data-action-form="set-warning-escalation"],[data-action-form="save-scheduled-announcement"]')) {
    const enabled = form.querySelector('input[type=checkbox][name=enabled]');
    const update = () => {
      if (enabled) form.querySelector('.automod-control-grid').hidden = !enabled.checked;
      else {
        const draft = form.elements.status.value === 'draft';
        form.elements.nextRunAt.hidden = form.elements.recurrence.hidden = draft;
      }
    };
    form.addEventListener('change', update);
    update();
  }
  // Keep the existing action forms and their permission checks as subtab targets.
  const actions = new Set(['warn', 'timeout', 'untimeout', 'kick', 'ban', 'tempban', 'unban', 'edit-case', 'delete-case', 'unwarn']);
  for (const form of root.querySelectorAll('form[data-action-form]')) {
    const action = form.dataset.actionForm;
    if (actions.has(action)) form.classList.add('member-actions');
    if (action === 'custom-embed-create') form.classList.add('studio-editor');
    if (action === 'custom-embed-edit' || action === 'custom-embed-delete') form.classList.add('studio-history');
  }
  root.querySelector('#embeds article.inline-form')?.classList.add('studio-history');
}
