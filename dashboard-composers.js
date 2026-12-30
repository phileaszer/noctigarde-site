'use strict';

window.NoctigardeComposers = (() => {
  // Drafts stay in this tab. Never serialize a whole form, uploads, credentials or member records.
  const allowed = {
    'custom-embed-create': ['title', 'description', 'color', 'footer', 'channelId', 'roleId'],
    'community-create-shift': ['title', 'description', 'startsAt', 'endsAt', 'capacity', 'roleId', 'channelId', 'reminderMinutes', 'weekCount'],
    'community-create-recruitment-form': ['title', 'description', 'questions', 'targetRoleId', 'channelId', 'reviewChannelId'],
    'publish-custom-dossier-panel': ['panelTitle', 'panelDescription', 'channelId', 'panelTypes']
  };
  const handlers = new WeakMap();
  const t = (fr, en) => document.documentElement.lang === 'en' ? en : fr;
  const prefix = 'noctigarde:composer:';
  const lifetime = 12 * 60 * 60 * 1000;

  function read(key) {
    try {
      const row = JSON.parse(sessionStorage.getItem(key));
      if (row && Date.now() - row.updated < lifetime) return row;
      sessionStorage.removeItem(key);
    } catch {}
    return null;
  }

  function node(tag, value) {
    const element = document.createElement(tag);
    element.textContent = value;
    return element;
  }

  function renderPreview(host, form, state) {
    const data = new FormData(form);
    const get = name => String(data.get(name) || '').trim();
    const channel = form.elements.channelId;
    const target = channel.value ? '#' + channel.selectedOptions[0].textContent : t('Salon à choisir', 'Choose a channel');
    const card = node('div', '');
    card.className = 'preview-message';
    const color = get('color');
    if (/^#[0-9a-f]{6}$/i.test(color)) card.style.borderInlineStartColor = color;
    const title = get('title') || get('panelTitle') || t('Sans titre', 'Untitled');
    card.append(node('strong', title));
    const description = get('description') || get('panelDescription');
    if (description) card.append(node('p', description));
    const buttons = [];
    if (form.elements.questions) {
      const count = get('questions').split(/\r?\n/).filter(q => q.trim()).length;
      card.append(node('small', 'Questions : ' + count));
      if (get('targetRoleId')) card.append(node('small', '@' + form.elements.targetRoleId.selectedOptions[0].textContent));
      buttons.push(t('Envoyer ma candidature', 'Submit an application'));
    }
    if (form.elements.startsAt) {
      const dates = ['startsAt', 'endsAt'].map(name => get(name) ? new Date(get(name)).toLocaleString(document.documentElement.lang, { dateStyle: 'short', timeStyle: 'short' }) : '…');
      card.append(node('small', dates.join(' → ')));
      card.append(node('small', Number(get('capacity')) ? t('Places : ', 'Capacity: ') + get('capacity') : t('Sans limite', 'Unlimited')));
      buttons.push(t('Présent', 'Attending'), t('Absent', 'Not attending'));
    }
    if (form.elements.panelTitle) {
      for (const box of form.querySelectorAll('[name=panelTypes]:checked')) {
        const emoji = box.closest('.ticket-choice').querySelector('[data-button-emoji]')?.value || '';
        buttons.push((emoji + ' ' + box.nextElementSibling.textContent).trim());
      }
    }
    for (const image of form.querySelectorAll('.file-upload-control [data-file-upload-preview][src]')) {
      if (!image.src.startsWith('blob:')) continue;
      const preview = new Image();
      preview.alt = image.closest('.file-upload-control').querySelector('input').getAttribute('aria-label') || '';
      preview.src = image.src;
      card.append(preview);
    }
    if (get('footer')) card.append(node('small', get('footer')));
    const row = node('div', '');
    for (const label of buttons) row.append(node('span', label));
    if (buttons.length) card.append(row);
    host.replaceChildren(node('small', target + (get('roleId') ? ' · @' + form.elements.roleId.selectedOptions[0].textContent : '')), card);
  }

  function attach(form, state, names) {
    const key = currentUser?.id && state.guild.id && prefix + currentUser.id + ':' + state.guild.id + ':' + form.dataset.actionForm;
    const details = document.createElement('details');
    details.className = 'composer-preview';
    details.dataset.i18nIgnore = 'true';
    const summary = node('summary', '');
    const output = node('div', '');
    details.append(summary, output);
    const bar = node('div', '');
    bar.className = 'draft-status';
    bar.dataset.i18nIgnore = 'true';
    const indicator = node('small', '');
    const discard = node('button', '');
    discard.type = 'button';
    bar.append(indicator, discard);
    bar.hidden = true;
    form.querySelector('button[type=submit]').before(details, bar);
    const check = NoctigardePublishing.prepare(form, state);
    const saved = key && read(key);
    const update = () => {
      if (details.open) renderPreview(output, form, state);
    };
    details.ontoggle = update;
    let message;
    const renderStatus = () => {
      const text = message ? t(...message) : '';
      if (indicator.textContent !== text) indicator.textContent = text;
    };
    if (saved?.fields) {
      for (const input of form.querySelectorAll('[data-button-emoji]')) {
        const emoji = saved.emojis?.[input.dataset.buttonEmoji];
        if (typeof emoji === 'string') setTicketEmoji(input, emoji);
      }
      for (const input of form.elements) {
        const value = saved.fields[input.name];
        if (!names.includes(input.name) || !Array.isArray(value)) continue;
        if (input.type === 'checkbox') input.checked = value.includes(input.value);
        else if (input.tagName !== 'SELECT' || [...input.options].some(o => o.value === value[0])) input.value = value[0] || '';
      }
      bar.hidden = false;
      message = saved.files ? ['Brouillon restauré. Réimporte tes images.', 'Draft restored. Attach your images again.'] : ['Brouillon restauré', 'Draft restored'];
    }
    NoctigardeI18n.bind(bar, () => {
      summary.textContent = t('Aperçu Discord', 'Discord preview');
      discard.textContent = t('Effacer le brouillon', 'Discard draft');
      renderStatus();
      check();
      update();
    });
    const save = event => {
      if (event?.target?.matches('[data-reuse]')) return;
      update();
      if (!key) return;
      const data = new FormData(form);
      const fields = Object.fromEntries(names.map(name => [name, data.getAll(name)]));
      const files = [...form.querySelectorAll('input[type=file]')].some(input => input.files?.length);
      bar.hidden = false;
      try {
        const emojis = form.elements.panelTitle ? ticketEmojiValues(form) : undefined;
        sessionStorage.setItem(key, JSON.stringify({ fields, files, emojis, updated: Date.now() }));
        message = ['Brouillon dans cet onglet', 'Draft in this tab'];
      } catch {
        message = ['Brouillon non enregistré', 'Draft not saved'];
      }
      renderStatus();
    };
    const clear = () => {
      try { if (key) sessionStorage.removeItem(key); } catch {}
    };
    discard.onclick = () => {
      if (!confirm(t('Effacer ce brouillon ?', 'Discard this draft?'))) return;
      clear();
      renderDashboard();
    };
    form.addEventListener('input', save);
    form.addEventListener('change', save);
    handlers.set(form, { clear, save });
  }

  function panelPreview(form, state) {
    const details = node('details', '');
    details.className = 'composer-preview';
    details.dataset.i18nIgnore = 'true';
    const summary = node('summary', '');
    const output = node('div', '');
    output.setAttribute('aria-live', 'polite');
    details.append(summary, output);
    form.querySelector('button[type=submit]').before(details);
    let version = 0;
    async function update() {
      const request = ++version;
      if (!details.open) return;
      const channel = form.elements.channelId;
      const params = new URLSearchParams(new FormData(form));
      params.set('kind', form.elements.panelMode ? 'tickets' : 'service');
      params.set('mode', form.elements.panelMode?.value || '');
      output.textContent = t('Chargement…', 'Loading…');
      try {
        const { embed, buttons } = await api('/api/guilds/' + state.guild.id + '/panel-preview?' + params);
        if (!form.isConnected || version !== request) return;
        const card = node('div', '');
        card.className = 'preview-message';
        if (Number.isInteger(embed.color)) card.style.borderInlineStartColor = '#' + embed.color.toString(16).padStart(6, '0');
        card.append(node('strong', embed.title), node('p', embed.description));
        for (const field of embed.fields || []) card.append(node('small', field.name), node('p', field.value));
        if (embed.image?.url?.startsWith('https://')) {
          const image = new Image();
          image.alt = '';
          image.referrerPolicy = 'no-referrer';
          image.src = embed.image.url;
          card.append(image);
        }
        const row = node('div', '');
        for (const button of buttons) row.append(node('span', button));
        card.append(row);
        output.replaceChildren(node('small', channel.value ? '#' + channel.selectedOptions[0].textContent : t('Salon à choisir', 'Choose a channel')), card);
      } catch (error) {
        if (version === request) output.textContent = dashboardErrorMessage(error);
      }
    }
    details.ontoggle = update;
    form.addEventListener('change', update);
    NoctigardeI18n.bind(summary, () => { summary.textContent = t('Aperçu Discord', 'Discord preview'); });
  }

  function bind(root, state) {
    for (const form of root.querySelectorAll('[data-action-form="publish-service-panel"],[data-action-form="publish-dossier-panel"]')) {
      panelPreview(form, state);
    }
    for (const [action, fields] of Object.entries(allowed)) {
      const form = root.querySelector('[data-action-form="' + action + '"]');
      if (form && !handlers.has(form)) attach(form, state, fields);
    }
    const planning = root.querySelector('[data-action-form="community-create-shift"]');
    if (planning) {
      const { startsAt, endsAt } = planning.elements;
      const checkDates = () => endsAt.setCustomValidity(startsAt.value && endsAt.value && endsAt.value <= startsAt.value
        ? t('Choisis une fin après le début du créneau.', 'Choose an end after the start of the event.')
        : Date.parse(endsAt.value) <= Date.now()
          ? t('La fin de l’événement doit être à venir.', 'The event must end in the future.') : '');
      planning.addEventListener('input', checkDates);
      planning.addEventListener('change', checkDates);
      NoctigardeI18n.bind(endsAt, checkDates);
      planning.elements.capacity.closest('label').querySelector('span').insertAdjacentHTML('beforeend', helpTip(
        'Une réponse « Présent » réserve une place. Une réponse « Absent » la libère.'));
    }
    bindReviews(root);
    bindShiftStatus(root, state);
  }

  function bindReviews(root) {
    for (const form of root.querySelectorAll('[data-action-form="community-review-application"]')) {
      const field = form.elements.interviewAt;
      const update = () => {
        const scheduled = form.elements.status.value === 'interview';
        field.disabled = !scheduled;
        field.required = scheduled;
        field.setCustomValidity(scheduled && Date.parse(field.value) <= Date.now()
          ? t('Choisis une date et une heure d’entretien à venir.', 'Choose a future interview date and time.') : '');
      };
      form.elements.status.addEventListener('change', update);
      field.addEventListener('input', update);
      NoctigardeI18n.bind(field, update);
    }
  }

  function bindShiftStatus(root, state) {
    const shifts = state.community?.planning?.shifts || [];
    root.querySelectorAll('[data-shift-row]').forEach((row, i) => {
      const shift = shifts[i];
      if (!shift?.channelId) return;
      if (shift.status === 'cancelled') return;
      const posted = shift.announcementMessageId || shift.launchMessageId || shift.reminderMessageId;
      const pending = Date.parse(shift.endsAt) > Date.now();
      const status = node('small', '');
      NoctigardeI18n.bind(status, () => {
        status.textContent = posted ? t('Publié sur Discord', 'Posted on Discord')
          : pending ? t('Publication en attente', 'Publication pending') : t('Aucune publication liée', 'No linked post');
      });
      status.className = 'planning-delivery';
      status.dataset.i18nIgnore = 'true';
      row.querySelector('.inline-action-row')?.before(status);
    });
  }

  document.addEventListener('click', event => {
    if (!event.target.closest('a[href*="/auth/logout"], [data-logout]')) return;
    try {
      for (const name of Object.keys(sessionStorage)) if (name.startsWith(prefix)) sessionStorage.removeItem(name);
    } catch {}
  });
  return { bind, bindReviews, clear: form => handlers.get(form)?.clear(), save: form => handlers.get(form)?.save() };
})();
