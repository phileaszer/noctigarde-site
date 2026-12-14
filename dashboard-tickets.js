'use strict';

function ticketChoices(state, buttons = []) {
  const choices = dossierTypes(state);
  const order = new Map(buttons.map((button, index) => [button.type, index]));
  choices.sort(([a], [b]) => (order.get(a) ?? 99) - (order.get(b) ?? 99));
  return `<div class="ticket-choices">${choices.map(([type, label]) => {
    const saved = buttons.find(button => button.type === type);
    const emoji = saved?.emoji ?? dossierSettingForType(state, type)?.buttonEmoji ?? '';
    return `<div class="ticket-choice">
      <label><input type="checkbox" name="panelTypes" value="${escapeHtml(type)}"${saved ? ' checked' : ''}>
        <span${type.startsWith('custom-') ? ' data-i18n-ignore' : ''}>${escapeHtml(label)}</span></label>
      <input class="ticket-emoji" data-button-emoji="${escapeHtml(type)}" value="${escapeHtml(emoji)}"
        maxlength="32" aria-label="Emoji facultatif" placeholder="Emoji" title="Emoji facultatif">
    </div>`;
  }).join('')}</div>`;
}

function ticketEmojiValues(form) {
  return Object.fromEntries([...form.querySelectorAll('[data-button-emoji]')].map(input => [input.dataset.buttonEmoji, input.value]));
}

function ticketManager(state) {
  const panels = state.dossiers?.panels || [];
  const custom = dossierTypes(state).filter(([key]) => key.startsWith('custom-'));
  if (!panels.length && !custom.length) return '';
  const row = (kind, id, label, subtitle, version = '') => {
    const isPanel = kind === 'panel';
    const warning = isPanel ? 'Supprimer ce panneau de Discord ? Les tickets ouverts resteront accessibles.'
      : 'Supprimer ce type de ticket ? Les tickets existants seront conservés.';
    return `<div class="ticket-entry">
      <div class="ticket-entry-title"><strong data-i18n-ignore>${escapeHtml(label)}</strong>${subtitle}</div>
      <div class="ticket-entry-actions">
        <button type="button" class="button button-small button-ghost" data-ticket-edit="${kind}" data-ticket-id="${escapeHtml(id)}" aria-expanded="false">Modifier</button>
        <form data-action-form="delete-dossier-${kind}" data-confirm-message="${warning}">
          <input type="hidden" name="${isPanel ? 'panelId' : 'dossierType'}" value="${escapeHtml(id)}">
          ${isPanel ? `<input type="hidden" name="panelVersion" value="${escapeHtml(version)}">` : ''}
          <button type="submit" class="button button-small button-ghost">Supprimer</button>
        </form>
      </div>
    </div>`;
  };
  return `<article class="inline-form dossier-explain-card ticket-manager">
    ${panels.length ? `<details data-ticket-list="panel"><summary>Panneaux publiés <span>${panels.length}</span></summary>
      ${panels.map(panel => row('panel', panel.messageId, panel.title,
        `<a data-i18n-ignore href="https://discord.com/channels/${escapeHtml(state.guild.id)}/${escapeHtml(panel.channelId)}/${escapeHtml(panel.messageId)}" target="_blank" rel="noopener noreferrer">#${escapeHtml(panel.channelName)} ↗</a>`, panel.version)).join('')}
    </details>` : ''}
    ${custom.length ? `<details data-ticket-list="type"><summary>Types personnalisés <span>${custom.length}</span></summary>
      ${custom.map(([type, name]) => row('type', type, [dossierSettingForType(state, type)?.buttonEmoji, name].filter(Boolean).join(' '), '')).join('')}
    </details>` : ''}
  </article>`;
}

function ticketEditor(state, kind, id) {
  if (kind === 'type') {
    const setting = dossierSettingForType(state, id);
    return `<form data-action-form="edit-dossier-type" class="ticket-editor" data-confirm-message="Mettre à jour ce type et ses boutons sur les panneaux publiés ?">
      <input type="hidden" name="dossierType" value="${escapeHtml(id)}">
      <label>Nom du type<input name="typeName" maxlength="40" value="${escapeHtml(setting.customLabel)}" required></label>
      <label>Emoji facultatif<input name="typeEmoji" maxlength="32" value="${escapeHtml(setting.buttonEmoji || '')}"></label>
      <button type="submit" class="button button-small">Enregistrer</button>
    </form>`;
  }
  const panel = state.dossiers.panels.find(item => item.messageId === id);
  return `<form data-action-form="edit-dossier-panel" class="ticket-editor">
    <input type="hidden" name="panelId" value="${escapeHtml(id)}">
    <input type="hidden" name="panelVersion" value="${escapeHtml(panel.version)}">
    <label>Titre du panneau<input name="panelTitle" maxlength="100" value="${escapeHtml(panel.title)}" required></label>
    <label>Description facultative<textarea data-i18n-ignore name="panelDescription" rows="3" maxlength="1500">${escapeHtml(panel.description)}</textarea></label>
    <fieldset><legend>Boutons du panneau</legend>${ticketChoices(state, panel.buttons)}</fieldset>
    <button type="submit" class="button button-small">Mettre à jour sur Discord</button>
  </form>`;
}

document.addEventListener('click', event => {
  const button = event.target.closest('[data-ticket-edit]');
  if (!button) return;
  const entry = button.closest('.ticket-entry');
  const editor = entry.querySelector('.ticket-editor');
  button.setAttribute('aria-expanded', String(!editor));
  if (editor) return editor.remove();
  entry.insertAdjacentHTML('beforeend', ticketEditor(currentState, button.dataset.ticketEdit, button.dataset.ticketId));
  const form = entry.querySelector('.ticket-editor');
  bindGuildActionForm(form);
  window.NoctigardeI18n?.apply?.();
  form.querySelector('input:not([type="hidden"])').focus();
});
