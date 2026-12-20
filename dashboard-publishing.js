'use strict';

window.NoctigardePublishing = (() => {
  const t = (fr, en) => document.documentElement.lang === 'en' ? en : fr;
  const normalize = value => String(value || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[\W_]+/g, ' ').trim();
  const day = value => new Date(value).toLocaleDateString(document.documentElement.lang);
  const localTime = value => {
    const date = new Date(value);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  };

  function weekly(form) {
    const slots = [];
    const count = Number(form.elements.weekCount?.value || 1);
    for (let week = 1; week < count && week < 8; week++) {
      const slot = {};
      for (const key of ['startsAt', 'endsAt']) {
        const date = new Date(form.elements[key].value);
        if (!Number.isFinite(date.getTime())) return [];
        const hour = date.getHours();
        date.setDate(date.getDate() + 7 * week);
        if (date.getHours() !== hour) throw new Error(t('Cette heure n’existe pas lors du changement d’heure.', 'This time does not exist when the clocks change.'));
        slot[key] = date.toISOString();
      }
      slots.push(slot);
    }
    return slots;
  }

  function copyFrom(form, items) {
    const select = document.createElement('select');
    select.dataset.reuse = '';
    select.dataset.i18nIgnore = 'true';
    select.add(new Option('', ''));
    items.forEach((_, index) => select.add(new Option('', String(index))));
    NoctigardeI18n.bind(select, () => {
      select.setAttribute('aria-label', t('Reprendre un modèle', 'Start from a copy'));
      select.options[0].text = t('Reprendre un modèle…', 'Start from a copy…');
      items.forEach((item, index) => {
        const suffix = item.startsAt ? day(item.startsAt) : '#' + (item.id || item.messageId);
        select.options[index + 1].text = item.title + ' · ' + suffix;
      });
    });
    select.addEventListener('change', () => {
      const item = items[select.value];
      select.value = '';
      if (!item) return;
      if (!form.querySelector('.draft-status').hidden && !confirm(t('Remplacer le brouillon actuel ?', 'Replace the current draft?'))) return;
      form.reset();
      const values = { ...item, panelTitle: item.title, panelDescription: item.description,
        questions: item.questions?.join('\n'), weekCount: 1 };
      if (item.startsAt) {
        values.startsAt = localTime(item.startsAt);
        values.endsAt = localTime(item.endsAt);
      }
      if (form.elements.questions) values.channelId = item.publicationChannelId || '';
      for (const [key, value] of Object.entries(values)) {
        const input = form.elements.namedItem(key);
        if (input && ['title','description','panelTitle','panelDescription','channelId','reviewChannelId','targetRoleId',
          'roleId','questions','capacity','reminderMinutes','startsAt','endsAt','weekCount'].includes(key)) {
          input.value = value ?? '';
          if (input.tagName === 'SELECT' && input.selectedIndex < 0) input.selectedIndex = 0;
        }
      }
      if (form.elements.panelTitle) {
        for (const box of form.querySelectorAll('[name=panelTypes]')) {
          const button = item.buttons.find(b => b.type === box.value);
          box.checked = Boolean(button);
          const input = box.closest('.ticket-choice').querySelector('[data-button-emoji]');
          if (input) setTicketEmoji(input, button?.emoji || '');
        }
      }
      form.dispatchEvent(new Event('input', { bubbles: true }));
      (form.elements.startsAt || form.elements.panelTitle || form.elements.title).focus();
    });
    form.prepend(select);
  }

  function prepare(form, state) {
    const { planning, recruitment } = state.community || {};
    const events = form.elements.startsAt;
    const items = (events ? planning?.shifts : form.elements.questions ? recruitment?.forms :
      form.elements.panelTitle ? state.dossiers?.panels : state.customEmbeds?.items) || [];
    if (!form.elements.imageFile) {
      const sources = form.elements.panelTitle ? items.filter(p => p.buttons?.length) : items;
      if (sources.length) copyFrom(form, sources);
    }
    const note = document.createElement('small');
    note.className = 'publish-notice';
    note.dataset.i18nIgnore = 'true';
    note.setAttribute('role', 'status');
    form.querySelector('.composer-preview').before(note);
    if (events) {
      const label = document.createElement('label');
      label.dataset.i18nIgnore = 'true';
      const caption = document.createTextNode('');
      const select = document.createElement('select');
      select.name = 'weekCount';
      for (let n = 1; n <= 8; n++) select.add(new Option('', String(n)));
      NoctigardeI18n.bind(label, () => {
        caption.nodeValue = t('Répétition', 'Repeat');
        select.options[0].text = t('Une seule fois', 'Once');
        for (let n = 2; n <= 8; n++) select.options[n - 1].text = t('Chaque semaine · ' + n + ' dates', 'Weekly · ' + n + ' dates');
      });
      label.append(caption, select);
      form.elements.endsAt.closest('label').after(label);
    }

    function check() {
      const el = form.elements;
      const channel = state.channels?.find(c => c.id === el.channelId.value);
      const review = state.channels?.find(c => c.id === el.reviewChannelId?.value);
      const role = state.roles?.find(r => r.id === el.roleId?.value);
      let error = '';
      for (const target of new Set([channel, review])) {
        if (!target?.posting) continue;
        const rights = target.posting;
        if (!rights.publish || (el.panelTitle && !rights.history)) {
          error = '#' + target.name + t(' : vérifie les droits de Noctigarde (voir, écrire, intégrer des liens', ' : check bot permissions (view, send, embed links') +
            (el.panelTitle ? t(', lire l’historique).', ', read history).') : ').');
        } else if (el.questions && !rights.author) error = t('Tu ne peux pas écrire dans #', 'You cannot post in #') + target.name;
      }
      if (role?.mentionable === false && channel?.posting?.ping === false) {
        error = t('Ce rôle ne peut pas être mentionné dans ce salon.', 'This role cannot be mentioned in this channel.');
      }
      const title = normalize((el.panelTitle || el.title).value);
      const slots = [];
      let dates = '';
      if (events && events.value && el.endsAt.value) {
        slots.push(Date.parse(events.value));
        try {
          for (const slot of weekly(form)) slots.push(Date.parse(slot.startsAt));
        } catch (e) { error = e.message; }
        if (slots.length > 1) {
          if (slots[0] <= Date.now()) error = t('Choisis une première date à venir.', 'Choose a future start date.');
          dates = slots.map(day).join(' · ');
        }
      }
      const duplicate = title && items.some(item => {
        if (item.status === 'cancelled' || item.open === false || normalize(item.title) !== title) return false;
        if (el.questions) return true;
        if (item.channelId !== channel?.id) return false;
        return !events || slots.some(time => Math.abs(time - Date.parse(item.startsAt)) < 3600000);
      });
      const warning = duplicate ? t('Une publication similaire existe déjà.', 'A similar post already exists.') : '';
      const message = [error, warning, dates].filter(Boolean).join(' ');
      if (note.textContent !== message) note.textContent = message;
      note.classList.toggle('has-warning', Boolean(error || warning));
      return { error, warning, dates };
    }
    form.addEventListener('change', check);
    form.addEventListener('input', check);
    form.addEventListener('submit', event => {
      const { error, warning, dates } = check();
      if (error || ((warning || dates) && !confirm([warning, dates, t('Confirmer la publication ?', 'Confirm publication?')].filter(Boolean).join('\n')))) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (error) toast(error, 'error');
      }
    }, true);
    return check;
  }
  return { prepare, weekly };
})();
