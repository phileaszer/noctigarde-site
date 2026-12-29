'use strict';

window.NoctigardePlanning = (() => {
  const t = (fr, en) => document.documentElement.lang === 'en' ? en : fr;
  const labels = {
    create: ['Créer', 'Create'], edit: ['Modifier', 'Edit'],
    cancel: ['Annuler', 'Cancel'], delete: ['Supprimer', 'Delete']
  };

  function element(tag, classes = '') {
    const node = document.createElement(tag);
    node.className = classes;
    return node;
  }

  function label(node, ...text) {
    node.dataset.i18nIgnore = 'true';
    NoctigardeI18n.bind(node, () => { node.textContent = t(...text); });
    return node;
  }

  function button(text, style = 'button-ghost') {
    const node = label(element('button', 'button button-small ' + style), ...text);
    node.type = 'button';
    return node;
  }

  function field(form, name, text, attrs = {}, tag = 'input') {
    const wrap = element('label', 'planner-field');
    const control = Object.assign(element(tag), { name, required: true }, attrs);
    wrap.append(label(element('span'), ...text), control);
    form.append(wrap);
    return control;
  }

  function grantPanel(guildId, editors) {
    const panel = element('details', 'planner-access');
    panel.dataset.planningAccess = '';
    panel.append(label(element('summary'), 'Gérer les accès (' + editors.length + ')', 'Manage access (' + editors.length + ')'));
    const form = element('form', 'planner-grant');
    const query = field(form, 'member', ['Membre Discord', 'Discord member'], { type: 'search', autocomplete: 'off', maxLength: 100, required: false });
    query.dataset.i18nIgnore = 'true';
    NoctigardeI18n.bind(query, () => { query.placeholder = t('Pseudo ou identifiant Discord', 'Username or Discord ID'); });
    const results = element('div', 'planner-results');
    results.setAttribute('aria-live', 'polite');
    const chosen = element('div', 'planner-chosen');
    const name = element('strong');
    name.dataset.i18nIgnore = 'true';
    const clear = button(['Changer', 'Change']);
    chosen.append(name, clear);
    const choices = element('fieldset', 'planner-rights');
    choices.append(label(element('legend'), 'Droits sur tout le planning', 'Permissions for the entire schedule'));
    for (const [key, text] of Object.entries(labels)) {
      const row = element('label');
      const box = Object.assign(element('input'), { type: 'checkbox', name: 'permissions', value: key });
      row.append(box, label(element('span'), ...text));
      choices.append(row);
    }
    const save = button(['Enregistrer', 'Save'], '');
    save.type = 'submit';
    form.append(results, chosen, choices, save);
    panel.append(form);
    const info = element('div', 'planner-info');
    const copy = button(['Copier le lien membre', 'Copy member link']);
    copy.onclick = async () => {
      const url = new URL('/membre.html', location.origin);
      url.searchParams.set('guild', guildId);
      url.searchParams.set('planning', '1');
      try {
        await navigator.clipboard.writeText(url.href);
        toast(t('Lien membre copié.', 'Member link copied.'));
      } catch {
        window.prompt(t('Lien membre', 'Member link'), url.href);
      }
    };
    info.append(label(element('small', 'muted'), 'Le lien ouvre le planning dans Mon espace. Seuls les droits accordés permettent de le modifier.',
      'This link opens the schedule in My space. It does not grant editing rights.'), copy);
    panel.append(info);
    let selected, timer, revision = 0;
    function select(person) {
      revision++;
      clearTimeout(timer);
      selected = person;
      results.replaceChildren();
      query.value = '';
      query.parentElement.hidden = Boolean(person);
      chosen.hidden = choices.hidden = save.hidden = !person;
      name.textContent = person ? person.name + ' · ' + person.id : '';
      for (const box of choices.querySelectorAll('input')) box.checked = Boolean(person?.permissions?.includes(box.value));
      save.disabled = !choices.querySelector('input:checked');
      if (person) choices.querySelector('input').focus();
    }
    select(null);
    clear.onclick = () => { select(null); query.focus(); };
    choices.onchange = () => { save.disabled = !choices.querySelector('input:checked'); };
    query.oninput = () => {
      const value = query.value.trim().replace(/^<@!?(\d+)>$/, '$1');
      clearTimeout(timer);
      const current = ++revision;
      results.replaceChildren();
      if (value.length < 2) return;
      timer = setTimeout(async () => {
        if (!panel.isConnected) return;
        try {
          const data = await api('/api/guilds/' + guildId + '/search?q=' + encodeURIComponent(value));
          if (current !== revision || !panel.isConnected) return;
          const matches = data.results.filter(item => item.type === 'member');
          for (const match of matches) {
            const option = element('button', 'button button-small button-ghost');
            option.dataset.i18nIgnore = 'true';
            option.type = 'button';
            option.textContent = match.title + ' · ' + match.id;
            option.onclick = () => select(editors.find(e => e.id === match.id) || { name: match.title, id: match.id });
            results.append(option);
          }
          if (!matches.length) results.append(label(element('small'), 'Aucun résultat. Essaie son identifiant Discord.', 'No match. Try their Discord ID.'));
        } catch {
          if (current === revision) results.append(label(element('small'), 'Recherche indisponible.', 'Search unavailable.'));
        }
      }, 250);
    };
    async function submit(action, data, trigger) {
      if (!panel.isConnected || guildId !== selectedGuildId) return;
      await runAction(action, data, trigger);
      if (selectedGuildId === guildId) document.querySelector('[data-planning-access]')?.setAttribute('open', '');
    }
    form.onsubmit = event => {
      event.preventDefault();
      if (!selected || save.disabled) return;
      submit('planning-grant', { userId: selected.id, updatedAt: selected.updatedAt, permissions: new FormData(form).getAll('permissions') }, save);
    };
    for (const person of editors) {
      const row = element('div', 'planner-person');
      const identity = element('div');
      identity.dataset.i18nIgnore = 'true';
      const title = element('strong');
      title.textContent = person.name === person.id ? person.id : person.name + ' · ' + person.id;
      const rights = element('small');
      NoctigardeI18n.bind(rights, () => {
        rights.textContent = person.expired ? t('Accès expiré après le départ du serveur', 'Access expired after leaving the server')
          : person.unverified ? t('Présence sur le serveur non vérifiée', 'Server membership unverified')
          : person.permissions.map(key => t(...labels[key])).join(' · ');
      });
      identity.append(title, rights);
      const edit = button(labels.edit);
      edit.onclick = () => select(person);
      const remove = button(['Retirer', 'Revoke'], 'button-danger');
      remove.onclick = () => {
        if (confirm(t('Retirer les accès au planning de ', 'Revoke schedule access for ') + person.name + ' ?')) {
          submit('planning-revoke', { userId: person.id, updatedAt: person.updatedAt }, remove);
        }
      };
      row.append(identity, edit, remove);
      panel.append(row);
    }
    return panel;
  }

  function local(value) {
    if (!value) return '';
    const date = new Date(value);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }

  function editor(host, trigger, shift, channels, send) {
    const previous = host.querySelector(':scope > .planner-editor');
    if (previous) { previous.remove(); trigger.focus(); return; }
    const form = element('form', 'planner-editor');
    form.append(label(element('strong'), ...(shift ? ['Modifier le créneau', 'Edit event'] : ['Nouvel événement', 'New event'])));
    const title = field(form, 'title', ['Titre', 'Title'], { value: shift?.title || '', minLength: 3, maxLength: 100 });
    const start = field(form, 'startsAt', ['Début', 'Start'], { type: 'datetime-local', value: local(shift?.startsAt) });
    const end = field(form, 'endsAt', ['Fin', 'End'], { type: 'datetime-local', value: local(shift?.endsAt) });
    if (shift && Date.parse(shift.startsAt) <= Date.now()) start.readOnly = true;
    field(form, 'capacity', ['Places (0 = illimité)', 'Capacity (0 = unlimited)'], { type: 'number', min: 0, max: 500, value: shift?.capacity ?? 0 });
    const reminder = field(form, 'reminderMinutes', ['Rappel (minutes avant)', 'Reminder (minutes before)'],
      { type: 'number', min: 5, max: 10080, value: shift?.reminderMinutes || 60 });
    if (shift?.reminderSentAt) {
      reminder.readOnly = true;
      reminder.parentElement.append(label(element('small'), 'Rappel déjà envoyé', 'Reminder already sent'));
    }
    if (!shift) {
      const channel = field(form, 'channelId', ['Salon de publication', 'Announcement channel'], {}, 'select');
      channel.dataset.i18nIgnore = 'true';
      channel.add(label(new Option('', ''), 'Choisir un salon', 'Choose a channel'));
      for (const item of channels) channel.add(new Option('#' + item.name, item.id));
    }
    field(form, 'description', ['Consignes', 'Instructions'], { required: false, value: shift?.description || '', maxLength: 1000, rows: 3 }, 'textarea');
    const actions = element('div', 'planner-actions');
    const submit = button(shift ? ['Enregistrer', 'Save'] : ['Créer et publier', 'Create and publish'], '');
    submit.type = 'submit';
    const close = button(['Fermer', 'Close']);
    close.onclick = () => { form.remove(); trigger.focus(); };
    actions.append(submit, close);
    form.append(actions);
    form.onsubmit = async event => {
      event.preventDefault();
      if (submit.disabled || !form.isConnected) return;
      const data = Object.fromEntries(new FormData(form));
      for (const key of ['startsAt', 'endsAt']) {
        data[key] = shift && data[key] === local(shift[key]) ? shift[key] : new Date(data[key]).toISOString();
      }
      if (shift) Object.assign(data, { shiftId: shift.id, updatedAt: shift.updatedAt });
      await send(shift ? 'community-edit-shift' : 'community-create-shift', data, submit);
    };
    end.oninput = start.oninput = () => end.setCustomValidity(start.value && end.value && end.value <= start.value
      ? t('La fin doit suivre le début.', 'End must be after start.')
      : Date.parse(end.value) <= Date.now()
        ? t('La fin de l’événement doit être à venir.', 'The event must end in the future.') : '');
    NoctigardeI18n.bind(end, end.oninput);
    if (shift) host.append(form);
    else trigger.after(form);
    title.focus();
  }

  function editable(shift) {
    return shift.status === 'scheduled' && Date.parse(shift.endsAt) > Date.now();
  }

  document.addEventListener('noctigarde:dashboard-rendered', event => {
    const { state, guildId } = event.detail;
    const panel = document.querySelector('.community-planning');
    const planning = state.community?.planning;
    if (!panel || !planning || !state.viewerAccess?.canManageGuild) return;
    if (Array.isArray(planning.editors)) panel.querySelector('.community-section-heading').after(grantPanel(guildId, planning.editors));
    panel.querySelectorAll('[data-shift-row]').forEach((row, i) => {
      const shift = planning.shifts[i];
      if (!shift || !editable(shift)) return;
      const edit = button(labels.edit);
      edit.dataset.editShift = '';
      edit.onclick = () => editor(row, edit, shift, [], runAction);
      row.querySelector('.inline-action-row').prepend(edit);
    });
  });

  function bindMember(host, planning, send) {
    const access = planning?.access;
    if (!host || !access) return;
    const allowed = key => access.permissions.includes(key);
    if (allowed('create')) {
      const add = button(['Créer un événement', 'Create event'], '');
      add.onclick = () => editor(host, add, null, access.channels, send);
      host.querySelector('header').after(add);
      if (!access.channels.length) {
        add.disabled = true;
        add.after(label(element('small'), 'Aucun salon où toi et Noctigarde pouvez publier.', 'No channel where you and Noctigarde can post.'));
      }
    }
    const visible = new Set(access.shifts);
    const events = new Map(planning.shifts.map(shift => [String(shift.id), shift]));
    for (const row of host.querySelectorAll('[data-member-shift]')) {
      const shift = events.get(row.dataset.memberShift);
      if (!shift || !visible.has(shift.id)) continue;
      const actions = element('div', 'planner-actions');
      for (const key of ['edit', 'cancel', 'delete']) {
        if (!allowed(key) || (key !== 'delete' && !editable(shift))) continue;
        const action = button(labels[key], key === 'delete' ? 'button-danger' : 'button-ghost');
        action.onclick = () => {
          if (key === 'edit') return editor(row, action, shift, [], send);
          const prompt = key === 'delete' ? t('Supprimer ce créneau et ses messages Discord ?', 'Delete this event and its Discord posts?')
            : t('Annuler cet événement ?', 'Cancel this event?');
          if (confirm(prompt)) send('community-' + key + '-shift', { shiftId: shift.id }, action);
        };
        actions.append(action);
      }
      if (actions.children.length) row.append(actions);
    }
  }

  return { bindMember, local };
})();
