'use strict';

function ticketLimitExample(limit) {
  const t = window.NoctigardeI18n.translate;
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) return t('Choisis un nombre entier entre 2 et 50.');
  if (limit === 1) return t('Un membre doit fermer son ticket avant d’en ouvrir un autre, même dans une autre catégorie.');
  return t('Avec {n} tickets ouverts, toutes catégories confondues, il faut en fermer un pour en ouvrir un autre.').replace('{n}', limit);
}

function ticketLimitForm(limit) {
  const several = limit > 1;
  return `<form class="ticket-member-limit" data-action-form="set-dossier-member-limit">
    <strong id="ticket-limit-title">Combien de tickets un membre peut-il ouvrir en même temps ?</strong>
    <div class="ticket-limit-options">
      <div role="group" aria-labelledby="ticket-limit-title">
        <button type="button" data-limit-mode="single" aria-pressed="${!several}">Un seul ticket</button>
        <button type="button" data-limit-mode="multiple" aria-pressed="${several}">Plusieurs tickets</button>
      </div>
      <label ${several ? '' : 'hidden'}><span>Maximum (2 à 50)</span>
        <input type="number" name="memberOpenLimit" min="${several ? 2 : 1}" max="50" step="1" required
          value="${escapeHtml(limit)}" aria-describedby="ticket-limit-example">
      </label>
    </div>
    <small id="ticket-limit-example" aria-live="polite" data-i18n-ignore>${escapeHtml(ticketLimitExample(limit))}</small>
    <button class="button button-small button-ghost" type="submit">Enregistrer la limite</button>
  </form>`;
}

function refreshTicketLimit(form) {
  const field = form.elements.memberOpenLimit;
  form.querySelector('small').textContent = ticketLimitExample(field.validity.valid ? field.valueAsNumber : NaN);
}

document.addEventListener('click', event => {
  const choice = event.target.closest('.ticket-member-limit [data-limit-mode]');
  if (!choice || choice.getAttribute('aria-pressed') === 'true') return;
  const form = choice.form;
  const field = form.elements.memberOpenLimit;
  const several = choice.dataset.limitMode === 'multiple';
  if (!several && field.validity.valid) field.dataset.previous = field.value;
  field.closest('label').hidden = !several;
  field.min = several ? '2' : '1';
  field.value = several ? (field.dataset.previous || '2') : '1';
  for (const button of form.querySelectorAll('[data-limit-mode]')) {
    button.setAttribute('aria-pressed', String(button === choice));
  }
  refreshTicketLimit(form);
  if (several) field.focus();
});

document.addEventListener('input', event => {
  if (event.target.name === 'memberOpenLimit') refreshTicketLimit(event.target.form);
});
window.addEventListener('sentinel:site-language-change', () => {
  document.querySelectorAll('.ticket-member-limit').forEach(refreshTicketLimit);
});

function ticketCloseForm(item, defaultHours = 24) {
  const closed = item.status === 'closed';
  if (closed && !(Date.parse(item.deletionScheduledAt) > Date.now())) return '';
  return `<details class="ticket-close"><summary>${closed ? 'Modifier le délai' : 'Fermer'}</summary>
    <form data-action-form="dossier-close">
      <input type="hidden" name="channelId" value="${escapeHtml(item.channelId)}">
      ${closed ? `<input type="hidden" name="previousDeadline" value="${escapeHtml(item.deletionScheduledAt)}">` : ''}
      <label>Supprimer le salon<select name="removalDelay">
        <option value="0">Maintenant</option>
        <option value="5">5 min</option>
        <option value="30">30 min</option>
        ${defaultHours === 1 ? '' : '<option value="60">1 h</option>'}
        <option value="default" ${closed ? '' : 'selected'}>${escapeHtml(defaultHours)} h</option>
        <option value="custom" ${closed ? 'selected' : ''}>Délai personnalisé</option>
      </select></label>
      <label class="ticket-delay" ${closed ? '' : 'hidden'}>Durée (7 jours max.)
        <input name="customDelay" required maxlength="16" placeholder="15 min, 2 h, 1 j" ${closed ? '' : 'disabled'}>
      </label>
      ${closed ? '' : '<label>Note au membre (facultative)<textarea name="resolutionSummary" rows="2" maxlength="1500"></textarea></label>'}
      <small>${closed ? 'Le nouveau délai commence maintenant.' : 'Archivage immédiat. Réouverture possible avant le retrait du salon.'}</small>
      <button class="button button-small" type="submit">${closed ? 'Appliquer le délai' : 'Fermer le ticket'}</button>
    </form>
  </details>`;
}

document.addEventListener('change', event => {
  if (!event.target.matches('.ticket-close select[name="removalDelay"]')) return;
  const form = event.target.form;
  const custom = event.target.value === 'custom';
  form.querySelector('.ticket-delay').hidden = !custom;
  form.elements.customDelay.disabled = !custom;
  if (custom) form.elements.customDelay.focus();
});

const ticketEmojiGroups = [
  ['Aide et tickets', 'Help and tickets', [
    ['🎫', 'Ticket', 'Ticket'], ['🆘', 'Assistance', 'Support'], ['💬', 'Discussion', 'Chat'], ['📩', 'Message', 'Message'],
    ['❓', 'Question', 'Question'], ['🛠️', 'Aide technique', 'Technical help'], ['🐛', 'Bug', 'Bug'], ['💡', 'Suggestion', 'Idea']
  ]],
  ['Équipe et recrutement', 'Team and recruitment', [
    ['💼', 'Recrutement', 'Recruitment'], ['📝', 'Candidature', 'Application'], ['📋', 'Formulaire', 'Form'], ['🎓', 'Formation', 'Training'],
    ['🤝', 'Partenariat', 'Partnership'], ['👥', 'Équipe', 'Team'], ['📅', 'Planning', 'Schedule'], ['🎙️', 'Entretien', 'Interview']
  ]],
  ['Modération', 'Moderation', [
    ['🛡️', 'Sécurité', 'Security'], ['🚨', 'Signalement', 'Report'], ['⚠️', 'Avertissement', 'Warning'], ['⚖️', 'Contestation', 'Appeal'],
    ['🔒', 'Confidentiel', 'Private'], ['🔨', 'Sanction', 'Penalty'], ['🔍', 'Enquête', 'Investigation'], ['📢', 'Annonce', 'Announcement']
  ]],
  ['Vie du serveur', 'Community', [
    ['🚓', 'Police', 'Police'], ['🚑', 'Secours', 'Ambulance'], ['🚒', 'Pompiers', 'Firefighters'], ['🏥', 'Hôpital', 'Hospital'],
    ['🎭', 'Jeu de rôle', 'Roleplay'], ['🏠', 'Logement', 'Housing'], ['🛒', 'Boutique', 'Shop'], ['🎉', 'Événement', 'Event']
  ]]
];

function ticketEmojiIcon(value) {
  const custom = /^<(a?):(\w{2,32}):(\d{17,20})>$/.exec(value);
  if (!custom) return escapeHtml(value);
  return `<img loading="lazy" width="24" height="24" alt=":${custom[2]}:" src="https://cdn.discordapp.com/emojis/${custom[3]}.${custom[1] ? 'gif' : 'webp'}?size=64">`;
}

function ticketEmojiFace(emoji, compact) {
  const en = document.documentElement.lang === 'en';
  return emoji ? ticketEmojiIcon(emoji) : (compact ? 'Emoji' : (en ? 'Choose' : 'Choisir'));
}

function setTicketEmoji(input, emoji) {
  input.value = emoji;
  input.nextElementSibling.innerHTML = ticketEmojiFace(emoji, input.hasAttribute('data-button-emoji'));
}

function ticketEmojiControl(emoji = '', type = '') {
  const title = window.NoctigardeI18n.translate('Choisir un emoji');
  const key = type ? `data-button-emoji="${escapeHtml(type)}"` : 'name="typeEmoji"';
  const control = `<input type="hidden" ${key} value="${escapeHtml(emoji)}">
    <button class="ticket-emoji" type="button" aria-haspopup="dialog" aria-label="${title}" title="${title}" data-i18n-ignore>${ticketEmojiFace(emoji, type)}</button>`;
  return type ? control : `<div class="ticket-emoji-field"><span>Emoji facultatif</span>${control}</div>`;
}

function openTicketEmojiPicker(trigger) {
  const input = trigger.previousElementSibling;
  const en = document.documentElement.lang === 'en';
  const t = window.NoctigardeI18n.translate;
  const dialog = document.createElement('dialog');
  dialog.className = 'ticket-emoji-picker';
  dialog.setAttribute('data-i18n-ignore', '');
  dialog.setAttribute('aria-labelledby', 'ticket-emoji-title');
  dialog.innerHTML = `<header><h3 id="ticket-emoji-title">${t('Choisir un emoji')}</h3>
    <button type="button" data-dismiss aria-label="${en ? 'Close' : 'Fermer'}">×</button></header>
    <input type="search" maxlength="64" aria-label="${en ? 'Search' : 'Rechercher'}" placeholder="${t('Rechercher ou coller un emoji')}">
    <div class="ticket-emoji-results"></div>
    <button type="button" data-emoji-value="">${t('Sans emoji')}</button>`;
  const search = dialog.querySelector('input');
  const results = dialog.querySelector('.ticket-emoji-results');
  const server = (currentState.dossiers?.emojis || []).map(value => [value, value.split(':')[1]]);
  const groups = [['Emojis du serveur', 'Server emojis', server], ...ticketEmojiGroups];
  const normalize = text => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  function render() {
    const query = search.value.trim();
    const term = normalize(query);
    const tile = ([value, fr, english]) => {
      const label = escapeHtml(en && english ? english : fr);
      return `<button type="button" aria-pressed="${value === input.value}" title="${label}" aria-label="${label}"
        data-emoji-value="${escapeHtml(value)}">${ticketEmojiIcon(value)}</button>`;
    };
    const sections = groups.map(([fr, english, entries]) => {
      const matches = entries.filter(entry => !term || normalize([fr, english, ...entry].join(' ')).includes(term));
      return matches.length ? `<section><h4>${en ? english : fr}</h4><div>${matches.map(tile).join('')}</div></section>` : '';
    }).join('');
    let paste = '';
    if (query && !sections) {
      try {
        if (new RegExp('^\\p{RGI_Emoji}$', 'v').test(query)) paste = tile([query, query]);
      } catch { /* Older browsers can still use the preset list. */ }
    }
    results.innerHTML = sections || paste || `<p>${t('Aucun emoji trouvé')}</p>`;
    results.scrollTop = 0;
  }
  search.addEventListener('input', render);
  dialog.addEventListener('click', event => {
    const choice = event.target.closest('[data-emoji-value]');
    if (choice && input.isConnected) {
      setTicketEmoji(input, choice.dataset.emojiValue);
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
    if (choice || event.target.closest('[data-dismiss]') || event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.append(dialog);
  render();
  dialog.showModal();
}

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
      ${ticketEmojiControl(emoji, type)}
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
    const emoji = !isPanel && dossierSettingForType(state, id)?.buttonEmoji;
    const warning = isPanel ? 'Supprimer ce panneau de Discord ? Les tickets ouverts resteront accessibles.'
      : 'Supprimer ce type de ticket ? Les tickets existants seront conservés.';
    return `<div class="ticket-entry">
      <div class="ticket-entry-title"><strong data-i18n-ignore>${emoji ? ticketEmojiIcon(emoji) + ' ' : ''}${escapeHtml(label)}</strong>${subtitle}</div>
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
      ${custom.map(([type, name]) => row('type', type, name, '')).join('')}
    </details>` : ''}
  </article>`;
}

function ticketEditor(state, kind, id) {
  if (kind === 'type') {
    const setting = dossierSettingForType(state, id);
    return `<form data-action-form="edit-dossier-type" class="ticket-editor" data-confirm-message="Mettre à jour ce type et ses boutons sur les panneaux publiés ?">
      <input type="hidden" name="dossierType" value="${escapeHtml(id)}">
      <label>Nom du type<input name="typeName" maxlength="40" value="${escapeHtml(setting.customLabel)}" required></label>
      ${ticketEmojiControl(setting.buttonEmoji || '')}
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
  const trigger = event.target.closest('button.ticket-emoji');
  if (trigger) return openTicketEmojiPicker(trigger);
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
