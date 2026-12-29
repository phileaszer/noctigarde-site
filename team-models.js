'use strict';

(() => {
  const t = (fr, en) => document.documentElement.lang === 'en' ? en : fr;
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const bridge = () => window.NoctigardeDashboardBridge;
  const unavailable = error => [502, 503, 504].includes(error?.status);
  function displayTeam(models, team, preset = false) {
    const labels = models.alternate?.[team.id];
    if (!labels || models.language === t('fr', 'en')) return team;
    if (!preset && team.id === 'custom') return { ...team, start: labels.start };
    return { ...team, ...labels };
  }
  const labels = {
    service: ['Services et salaires', 'Shifts and salaries'], community: ['Équipe et communauté', 'Team and community'],
    dossiers: ['Tickets', 'Tickets'], moderation: ['Modération', 'Moderation'], embeds: ['Annonces', 'Announcements'],
    operations: ['Pilotage', 'Operations'], audit: ['Logs', 'Logs']
  };
  function order(state, original) {
    const models = state.workspaceTools?.models;
    if (!models?.enabled) return [...original];
    const preferred = models.teams.flatMap(team => team.priorities || []).filter(key => models.tabs.includes(key));
    return [...new Set(['overview', ...preferred, ...[...original].filter(key => visible(state, key)), ...original])];
  }
  function visible(state, tab) {
    const models = state.workspaceTools?.models;
    return !models?.enabled || !Object.hasOwn(labels, tab) || models.tabs.includes(tab);
  }
  async function send(id, input) {
    if (bridge().guildId !== id) throw new Error(t('Serveur modifié.', 'Server changed.'));
    const response = await bridge().request('/api/guilds/' + id + '/templates', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...input, uiLanguage: t('fr', 'en') })
    });
    return response.result;
  }
  function download(blob, name) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }
  const check = (group, id, label, active, hint = '') =>
    `<label class="model-choice"><input type="checkbox" name="${group}" value="${escape(id)}" ${active ? 'checked' : ''}>
      <span>${escape(label)}${hint ? `<small>${escape(hint)}</small>` : ''}</span></label>`;
  const button = (key, text, primary = false) =>
    `<button type="button" class="button button-small ${primary ? '' : 'button-ghost'}" data-model-action="${key}">${escape(text)}</button>`;

  function mount(host, { guildId, state }, toast) {
    const models = state.workspaceTools?.models;
    if (!models?.canEdit) {
      host.textContent = t('Gestion du serveur requise.', 'Manage Server permission required.');
      return;
    }
    const { channels, modules } = models.catalog;
    const teams = models.catalog.teams.map(team => displayTeam(models, team, true));
    const forms = state.community?.recruitment?.forms || [];
    const formFor = id => forms.find(form => String(form.id) === String(models.forms?.[id]));
    function recruitmentLink(id) {
      const form = formFor(id);
      if (!form) return '';
      return `<div class="model-actions"><strong>${escape(form.title)}</strong>
        ${button('recruitment:' + id, form.open ? t('Gérer le recrutement', 'Manage recruitment') :
          t('Choisir le salon de publication', 'Choose where to post'))}</div>`;
    }
    const find = selector => host.querySelector(selector);
    const all = selector => [...host.querySelectorAll(selector)];
    const checked = group => {
      const keys = all(`input[name="${group}"]:checked`).map(node => node.value);
      // The room checkboxes move into their matching rows. Keep the preview order stable.
      return group === 'channels' ? channels.map(c => c.key).filter(key => keys.includes(key)) : keys;
    };
    const suggestions = ids => new Set(teams.filter(team => ids.includes(team.id)).flatMap(team => team.channels));
    let plan;
    let cleanup;
    let busy = false;
    let lastTeams;
    let stage = 1;
    let library = [];
    let undo;
    function step(number) {
      stage = number;
      for (const el of all('[data-stage]')) el.hidden = Number(el.dataset.stage) !== number;
      for (const item of all('[data-step]')) item.setAttribute('aria-current', Number(item.dataset.step) === number ? 'step' : 'false');
      const scroller = host.closest('.workspace-dialog-body');
      if (scroller) scroller.scrollTop = 0;
    }
    function render(prefs) {
      lastTeams = prefs.teams;
      plan = null;
      host.innerHTML = `<ol class="model-progress">${[t('Modèles','Models'), t('Réglages','Settings'), t('Aperçu','Preview')].map((text, i) =>
        `<li data-step="${i+1}">${i+1}. ${text}</li>`).join('')}</ol>
        <div data-stage="1"><div class="model-grid model-teams">${teams.map(team =>
        check('teams', team.id, team.name, prefs.teams.includes(team.id), team.kinds.join(' · '))).join('')}</div>
        <div data-custom class="model-grid">
          <label>${t('Nom du modèle', 'Model name')}<input maxlength="40" name="customName" value="${escape(prefs.customName)}"></label>
          <label>${t('Rubriques du registre, une par ligne', 'Register categories, one per line')}
            <textarea name="customFields" rows="3" maxlength="400">${escape(prefs.customFields.split('|').join('\n'))}</textarea></label>
        </div>
        <div class="model-actions">
          ${button('preview', t('Personnaliser', 'Customize'), true)}
          ${button('library', t('Ma bibliothèque', 'My library'))}
          ${button('history', t('Installations', 'Installations'))}
          ${button('check', t('Vérifier', 'Run checks'))}
          ${button('cleanup-preview', t('Retirer les salons créés', 'Remove created channels'))}
        </div><div data-utility></div>${models.preferences.teams.map(recruitmentLink).join('')}</div>
        <div data-stage="2" hidden>
        <div class="model-actions" data-channel-setup>
          <strong data-channel-state></strong>
          ${button('suggest', t('Ajouter les salons recommandés', 'Add recommended channels'))}
        </div>
        <details data-more-rooms><summary>${t('Autres salons', 'Other channels')}</summary>
          <div class="model-grid">${channels.map(c => check('channels', c.key, '#' + c.name, prefs.channels.includes(c.key))).join('')}</div>
        </details>
        <details data-options><summary>${t('Rubriques prioritaires et salaires horaires', 'Priority tabs and hourly salaries')}</summary>
          <div class="model-grid">${modules.map(id => check('tabs', id, t(...labels[id]), prefs.tabs.includes(id))).join('')}</div>
          <p>${t('Les services métier et leurs salaires sont séparés du registre général.', 'Team shifts and salaries are separate from the main register.')}</p>
          <div class="model-grid">${teams.map(team => `<label>${escape(team.name)}
            <input data-rate="${team.id}" type="number" min="0" max="1000000" required value="${escape(prefs.rates[team.id] ?? 0)}"></label>`).join('')}</div>
        </details>
        <div data-plan></div></div><div data-stage="3" hidden></div><p role="alert"></p>`;
      sync();
      step(1);
    }
    function sync() {
      const selected = checked('teams');
      const before = suggestions(lastTeams);
      const after = suggestions(selected);
      if (!lastTeams.length && selected.length && !models.enabled) {
        const priorities = teams.filter(team => selected.includes(team.id)).flatMap(team => team.priorities);
        for (const box of all('input[name=tabs]')) box.checked = !priorities.length || priorities.includes(box.value);
      }
      if (lastTeams.length) for (const team of teams.filter(item => selected.includes(item.id) && !lastTeams.includes(item.id))) {
        for (const box of all('input[name=tabs]')) if (team.priorities.includes(box.value)) box.checked = true;
      }
      for (const box of all('input[name="channels"]')) {
        if (after.has(box.value) !== before.has(box.value)) box.checked = after.has(box.value);
      }
      lastTeams = selected;
      find('[data-custom]').hidden = !selected.includes('custom');
      for (const item of all('[data-options]')) item.hidden = !selected.length;
      for (const input of all('[data-rate]')) input.parentElement.hidden = !selected.includes(input.dataset.rate);
      const selectedChannels = checked('channels');
      const missing = [...after].some(key => !selectedChannels.includes(key));
      find('[data-channel-setup]').hidden = !selected.length || (!missing && selectedChannels.length > 0);
      find('[data-model-action=suggest]').hidden = !missing;
      find('[data-channel-state]').textContent = selectedChannels.length
        ? t('Certains salons du modèle ne sont pas sélectionnés.', 'Some model channels are not selected.')
        : t('Aucun salon sélectionné. Aucun panneau ne sera publié.', 'No channels selected. No panels will be posted.');
    }
    function prefs() {
      const selected = checked('teams');
      const rates = {};
      for (const id of selected) {
        const field = find(`[data-rate="${id}"]`);
        if (!field.checkValidity()) throw new Error(t('Vérifie les salaires horaires.', 'Check hourly salaries.'));
        rates[id] = field.valueAsNumber;
      }
      return { teams: selected, channels: selected.length ? checked('channels') : [], tabs: selected.length ? checked('tabs') : modules, rates,
        customName: find('[name=customName]').value, customFields: find('[name=customFields]').value.split('\n').join('|') };
    }
    function choices() {
      return Object.fromEntries(all('select[data-choice]').filter(x => x.value).map(x => [x.dataset.choice, x.value]));
    }
    function destination(row) {
      return row.options.find(o => o.id === row.selected)?.name || row.name;
    }
    function publicationName(result, extra) {
      const row = result.rows.find(item => extra.key === 'publish:' + item.key);
      return row ? extra.name + ' → #' + destination(row) : extra.name;
    }
    function showPlan(result, previousExtras) {
      const kinds = { role: t('Rôle', 'Role'), category: t('Catégorie', 'Category'), channel: t('Salon', 'Channel') };
      const extraRooms = find('[data-more-rooms] .model-grid');
      const boxes = new Map(all('[name=channels]').map(box => [box.value, box.closest('label')]));
      const drafts = result.extras.filter(e => e.key.startsWith('form:'));
      const panels = result.extras.filter(e => e.key.startsWith('publish:'));
      const options = row => [
        ['', t('Choisir ou ignorer', 'Choose or skip')],
        ...(row.canCreate ? [['create', t('Créer', 'Create') + ' · ' + row.name]] : []),
        ...row.options.map(o => [o.id, (o.suggested ? t('Reconnu', 'Matched') : t('Utiliser', 'Use')) + ' · ' + o.label]),
        ['skip', t('Ignorer', 'Skip')]
      ].map(([id, label]) => `<option value="${escape(id)}" ${id === row.selected ? 'selected' : ''}>${escape(label)}</option>`).join('');
      find('[data-plan]').innerHTML = `<h3>${t('Salons et accès', 'Channels and access')}</h3>
        <p>${result.prefs.teams.length
          ? t('Les rôles donnent accès aux registres de leur équipe. Vérifie les accès dans l’aperçu avant de confirmer.',
            'Roles grant access to their team register. Review channel access in the preview before confirming.')
          : t('Aucun modèle. Toutes les rubriques seront visibles. Les données et salons sont conservés.',
            'No model. All tabs will be visible. Data and channels will be retained.')}</p>
        ${result.rows.map(row => `<div class="model-row"><div><span data-room-label>${kinds[row.kind]} · ${escape(row.name)}</span>
          ${row.conflict ? `<small>${row.duplicate ? t('Déjà utilisé', 'Already used') : t('À vérifier', 'Check this choice')}</small>` : ''}</div>
          <select data-choice="${escape(row.key)}" aria-label="${kinds[row.kind]} · ${escape(row.name)}" aria-invalid="${row.conflict}">${options(row)}</select></div>`).join('')}
        ${result.extras.filter(e => e.key === 'restyle:rooms').map(e => check('extras', e.key, e.name, previousExtras.includes(e.key))).join('')}
        ${panels.length ? `<h3>${t('Panneaux à publier sur Discord', 'Panels to post on Discord')}</h3>` : ''}
        ${panels.map(e =>
          check('extras', e.key, publicationName(result, e), previousExtras.includes(e.key))).join('')}
        ${drafts.length ? `<h3>${t('Candidatures', 'Applications')}</h3>` : ''}
        ${drafts.some(e => !e.formId && !e.ambiguous && !formFor(e.key.slice(5))) ? `<p>${t('Les brouillons restent sur le dashboard. Publie-les depuis Recrutements.', 'Drafts stay on the dashboard. Post them from Recruitment.')}</p>` : ''}
        ${drafts.map(e => {
          const id = e.key.slice(5);
          if (formFor(id)) return recruitmentLink(id);
          if (e.ambiguous) return `<p>${escape(e.name)}</p>`;
          const team = teams.find(team => team.id === id);
          const name = id === 'custom' && result.prefs.customName || team.name;
          return check('extras', e.key, e.formId ? e.name : t('Créer un brouillon · ', 'Create draft · ') + name, previousExtras.includes(e.key));
        }).join('')}
        <div class="model-actions">${button('back', t('Retour', 'Back'))}${button('review', t('Prévisualiser', 'Preview'), true)}</div>`;
      for (const select of all('select[data-choice]')) {
        const label = boxes.get(select.dataset.choice);
        if (label) select.closest('.model-row').querySelector('[data-room-label]').replaceWith(label);
      }
      for (const { key } of channels) if (!result.prefs.channels.includes(key)) extraRooms.append(boxes.get(key));
      find('[data-more-rooms]').hidden = !result.prefs.teams.length || !extraRooms.childElementCount;
      find('[data-model-action=review]').disabled = result.rows.some(row => row.conflict);
    }
    function review() {
      const get = row => row.options.find(o => o.id === row.selected);
      const rename = row => checked('extras').includes('restyle:rooms') && plan.renames?.find(change => change.id === row.selected);
      const text = row => rename(row)?.after || get(row)?.name || row.name;
      const category = plan.rows.find(row => row.kind === 'category' && row.selected !== 'skip');
      const groups = new Map();
      const ignored = t('Ignorés', 'Skipped');
      for (const row of plan.rows) {
        const group = row.selected === 'skip' ? ignored : row.kind === 'role' ? t('Rôles', 'Roles') :
          row.kind === 'category' ? text(row) : get(row)?.parent || (row.selected === 'create' && category ? text(category) : t('Sans catégorie', 'No category'));
        if (!groups.has(group)) groups.set(group, []);
        groups.get(group).push(row);
      }
      const tree = [...groups].map(([group, list]) => {
        const folder = list.find(r => r.kind === 'category' && r.selected !== 'skip');
        const status = row => row.selected === 'skip' ? '' : rename(row) ? `<strong>${t('Renommé', 'Renamed')}</strong>` : row.selected === 'create' ?
          `<strong>${t('Nouveau', 'New')}</strong>` : `<small>${t('Réutilisé', 'Reused')}</small>`;
        return `<section><h4>${escape(group)} ${folder ? status(folder) : ''}</h4>
          ${list.filter(r => r !== folder).map(row => {
            const audience = row.audience && (row.audience.join(', ') || t('Privé', 'Private'));
            return `<div><span>${row.kind === 'role' ? '@' : '#'}${escape(text(row))}
              ${audience ? `<br><small>${escape(audience)}</small>` : ''}</span>${status(row)}</div>`;
          }).join('')}</section>`;
      }).join('');
      find('[data-stage="3"]').innerHTML = `<h3>${escape(state.guild.name)}</h3>
        <div class="model-tree">${tree || t('Aucune création sur Discord.', 'Nothing to create in Discord.')}</div>
        ${plan.revocations?.length ? `<h4>${t('Accès de rôle à retirer', 'Role access to remove')}</h4>
          <ul>${plan.revocations.map(row => `<li>${escape(row.audience)} · ${escape(row.name)}</li>`).join('')}</ul>` : ''}
        ${plan.prefs.teams.map(id => `<p>${escape(id === 'custom' && plan.prefs.customName || teams.find(x => x.id === id).name)} · ${plan.prefs.rates[id]} / h</p>`).join('')}
        ${plan.extras.filter(e => checked('extras').includes(e.key)).map(e => `<p>${escape(publicationName(plan, e))}</p>`).join('')}
        ${checked('extras').some(key => key.startsWith('publish:')) ? '' :
          `<strong>${t('Aucun message ne sera publié sur Discord.', 'No messages will be posted on Discord.')}</strong>`}
        <div class="model-actions">${button('settings', t('Retour', 'Back'))}${button('apply', t('Appliquer', 'Apply'), true)}</div>`;
      step(3);
    }
    async function run(task) {
      if (busy) return;
      busy = true;
      host.inert = true;
      find('[role=alert]').textContent = '';
      try { await task(); }
      catch (error) {
        if (error.stale || !host.isConnected) return;
        find('[role=alert]').textContent = unavailable(error)
          ? t('Connexion interrompue. Vérifie le résultat avant de relancer une action.', 'Connection interrupted. Check the result before repeating an action.')
          : error.message;
        find('[role=alert]').scrollIntoView({ block: 'nearest' });
      } finally { host.inert = false; busy = false; }
    }
    async function preview(reset = false) {
      const values = reset ? {} : choices();
      const extras = checked('extras');
      plan = null;
      const submit = find('[data-model-action=review]');
      try {
        const request = { operation: 'preview', ...prefs(), choices: values };
        // A preview is read-only. Never replay a publication, installation or deletion.
        try { plan = await send(guildId, request); }
        catch (error) {
          if (!unavailable(error)) throw error;
          await new Promise(resolve => setTimeout(resolve, 1200));
          if (!host.isConnected || bridge().guildId !== guildId) throw error;
          plan = await send(guildId, request);
        }
      } catch (error) {
        if (submit) submit.disabled = false;
        if (unavailable(error)) throw new Error(t('Aperçu indisponible. Tes choix sont conservés. Réessaie dans un instant.',
          'Preview unavailable. Your choices are still here. Try again in a moment.'));
        throw error;
      }
      showPlan(plan, extras);
      if (stage !== 2) step(2);
    }
    async function showCleanup() {
      plan = null;
      const target = find('[data-utility]');
      target.replaceChildren();
      cleanup = await send(guildId, { operation: 'cleanup-preview' });
      const { rooms } = cleanup;
      target.innerHTML = `<h3>${t('Salons créés par les modèles', 'Channels created by models')}</h3>
        <p>${t('Les salons réutilisés et les rôles sont conservés. Une catégorie ne sera supprimée que si elle est vide.',
          'Reused channels and roles are kept. Categories are removed only if empty.')}</p>
        ${!rooms.length ? `<p>${t('Aucun salon créé par un modèle n’est enregistré.', 'No model-created channels are on record.')}</p>` : `
          ${check('allRooms', 'all', t('Tout sélectionner', 'Select all'), false)}
          ${rooms.map(room => {
            const name = (room.category ? t('Catégorie : ', 'Category: ') : '#') + room.name;
            const hint = [new Date(room.createdAt).toLocaleString(document.documentElement.lang), room.teams.join(' + '),
              room.usedBy.length ? t('Utilisé par : ', 'Used by: ') + room.usedBy.join(', ') : '',
              room.blocked ? t('Protégé ou permissions insuffisantes', 'Protected or missing permissions') : ''].filter(Boolean).join(' · ');
            return check('room', room.id, name, false, hint);
          }).join('')}
          <p>${t('Les messages des salons sélectionnés seront définitivement supprimés.', 'Messages in selected channels will be permanently deleted.')}</p>`}
        <div class="model-actions">
          ${rooms.length ? button('cleanup', t('Supprimer la sélection', 'Delete selected')) : ''}
          ${button('cancel-cleanup', t('Annuler', 'Cancel'))}
        </div>`;
      if (rooms.length) syncCleanup(false);
      target.scrollIntoView({ block: 'start' });
    }
    function syncCleanup(selectAll) {
      const toggle = find('[name=allRooms]');
      const boxes = all('[name=room]');
      const selected = new Set(checked('room'));
      cleanup.rooms.forEach((room, i) => {
        const partial = room.category && cleanup.rooms.some(child => child.parent === room.id && !selected.has(child.id));
        boxes[i].disabled = room.blocked || (!selectAll && partial);
        if (boxes[i].disabled) boxes[i].checked = false;
        else if (selectAll) boxes[i].checked = toggle.checked;
      });
      const count = checked('room').length;
      const total = cleanup.rooms.filter(room => !room.blocked).length;
      toggle.disabled = !total;
      toggle.checked = total > 0 && count === total;
      toggle.indeterminate = count > 0 && count < total;
      const submit = find('[data-model-action=cleanup]');
      submit.disabled = !count;
      submit.textContent = t('Supprimer la sélection', 'Delete selected') + ' (' + count + ')';
    }
    async function removeSelected() {
      const ids = checked('room');
      const names = cleanup.rooms.filter(room => ids.includes(room.id)).map(room => room.name);
      if (!ids.length || !confirm(t('Supprimer définitivement ces salons et leurs messages ?', 'Permanently delete these channels and their messages?') +
        '\n\n' + names.join('\n'))) return;
      const result = await send(guildId, { operation: 'cleanup', fingerprint: cleanup.fingerprint, ids, confirmation: 'SUPPRIMER' });
      if (bridge().guildId !== guildId) return;
      find('[data-utility]').replaceChildren();
      await bridge().refresh();
      toast(t('Éléments supprimés : ', 'Removed: ') + result.removed +
        (result.failed.length ? t(' · Conservés : ', ' · Kept: ') + result.failed.join(', ') : ''), result.failed.length ? 'error' : 'success');
    }
    function utility(markup) {
      const target = find('[data-utility]');
      target.innerHTML = markup;
      target.scrollIntoView({ block: 'nearest' });
    }
    async function showLibrary(operation, index) {
      const name = operation === 'library-save' ? find('[data-library-name]').value.trim() : library[index]?.name;
      if (operation === 'library-save' && !name) throw new Error(t('Donne un nom au modèle.', 'Enter a model name.'));
      if (operation === 'library-save' && library.some(item => item.name === name) &&
          !confirm(t('Remplacer ce modèle ?', 'Replace this model?'))) return;
      if (operation === 'library-delete' && !confirm(t('Retirer de la bibliothèque : ', 'Remove from library: ') + name + ' ?')) return;
      library = (await send(guildId, { operation, name, ...(operation === 'library-save' ? prefs() : {}) })).items;
      utility(`<h3>${t('Ma bibliothèque', 'My library')}</h3>
        <div class="model-actions"><input data-library-name maxlength="50" aria-label="${t('Nom du modèle', 'Model name')}" placeholder="${t('Nom du modèle', 'Model name')}">
          ${button('library-save', t('Enregistrer la sélection', 'Save selection'), true)}</div>
        ${library.map((item, i) => `<div class="model-actions" data-index="${i}"><strong>${escape(item.name)}</strong>
          ${button('load', t('Charger', 'Load'))}${button('library-delete', t('Supprimer', 'Delete'))}</div>`).join('')}
        <details><summary>JSON</summary><div class="model-actions">
          ${button('export', t('Exporter', 'Export'))}${button('import', t('Importer', 'Import'))}
          <input type="file" accept=".json" hidden></div></details>`);
    }
    async function showHistory() {
      const { items } = await send(guildId, { operation: 'history' });
      utility(`<h3>${t('Installations récentes', 'Recent installations')}</h3>
        ${items.map((item, i) => `<div class="model-row"><span>${escape(item.teams.join(' + ') || t('Sans modèle', 'No model'))}
          ${item.partial ? t(' · Interrompue', ' · Interrupted') : ''}<br><small>${new Date(item.at).toLocaleString(document.documentElement.lang)}</small></span>
          ${i ? '' : `<span data-install="${escape(item.id)}">${button('undo-preview', t('Annuler cette installation', 'Undo installation'))}</span>`}</div>`).join('') || t('Aucune installation enregistrée.', 'No recorded installations.')}`);
    }
    async function showUndo(id) {
      undo = { id, ...await send(guildId, { operation: 'undo-preview', id }) };
      const types = { channel: '#', category: t('Catégorie', 'Category'), role: '@', draft: t('Brouillon', 'Draft'),
        panel: t('Panneau', 'Panel'), restore: t('Panneau', 'Panel'), rename: t('Nom du salon', 'Channel name'),
        access: t('Accès', 'Access') };
      utility(`<h3>${t('Retour à : ', 'Restore: ')}${escape(undo.restore.join(' + ') || t('Sans modèle', 'No model'))}</h3>
        ${undo.items.map(item => `<div class="model-row"><span>${types[item.type]} ${escape(item.name)}</span><strong>
          ${item.blocked ? t('Conservé', 'Kept') : ['restore', 'rename', 'access'].includes(item.type) ? t('Restauré', 'Restored') : t('Supprimé', 'Removed')}</strong></div>`).join('')}
        <p>${t('Les messages des salons supprimés seront perdus. Les registres et les heures restent enregistrés.',
          'Messages in deleted channels will be lost. Records and shifts are retained.')}</p>
        <div class="model-actions">${button('history', t('Retour', 'Back'))}${button('undo', t('Confirmer l’annulation', 'Confirm rollback'))}</div>`);
    }
    function showChecks(checks, message = '', publications) {
      const statuses = { ok: 'OK', managers: t('Responsables uniquement', 'Managers only'), missing: t('Introuvable', 'Missing'),
        moved: t('Autre salon', 'Different channel'), permissions: t('Permissions à vérifier', 'Check permissions'),
        changed: t('À actualiser', 'Out of date'), restricted: t('Accès incomplet', 'Missing access'),
        obsolete: t('Ancien accès', 'Previous access') };
      const types = { channel: t('Salon', 'Channel'), role: t('Rôle', 'Role'), panel: t('Panneau', 'Panel'), access: t('Accès', 'Access') };
      const issues = checks.filter(c => !['ok','managers'].includes(c.status));
      const row = c => `<div class="model-row"><span>${types[c.type]} · ${escape(c.name)}${c.audience ? ' · ' + escape(c.audience) : ''}</span>
        <span data-check="${checks.indexOf(c)}">${statuses[c.status]} ${c.type === 'access' ?
          (c.revoke ? button('revoke-access', t('Retirer l’accès', 'Remove access')) :
            c.target ? button('repair-access', t('Corriger l’accès', 'Fix access')) : t('· Vérifie les permissions dans Discord', '· Check permissions in Discord')) :
          c.repair ? button('repair', t('Republier', 'Republish')) :
          c.key && c.status === 'missing' ? button('resolve', t('Corriger', 'Fix')) : ''}</span></div>`;
      utility(`<h3>${t('Vérification', 'Checks')} · ${checks.length - issues.length}/${checks.length}</h3>
        ${message ? `<p>${escape(message)}</p>` : ''}
        ${publications?.length ? publications.map(item =>
          `<p><a target="_blank" rel="noopener noreferrer" href="https://discord.com/channels/${escape(guildId)}/${escape(item.channelId)}/${escape(item.messageId)}">${t('Voir le panneau dans', 'View panel in')} #${escape(item.name)}</a></p>`).join('')
          : publications ? `<p>${t('Aucun panneau publié sur Discord.', 'No panels posted on Discord.')}</p>` : ''}
        ${issues.map(row).join('')}
        ${issues.length ? button('fix', t('Revoir les associations', 'Review assignments')) : ''}
        ${checks.length ? `<details><summary>${t('Tous les contrôles', 'All checks')}</summary>${checks.filter(c => !issues.includes(c)).map(row).join('')}</details>` :
          t('Aucun modèle actif.', 'No active models.')}`);
      host.checks = checks;
    }
    async function refreshWithChecks(result, message) {
      await bridge().refresh();
      if (bridge().guildId !== guildId) return;
      if (!result.checks) return toast(message);
      document.querySelector('.control-status [data-open-workspace-tools]')?.click();
      document.querySelector('[data-model-editor]')?.showChecks?.(result.checks, message, result.publications);
    }
    host.showChecks = showChecks;
    host.oninput = event => {
      if (event.target.matches('[name=room], [name=allRooms]')) return syncCleanup(event.target.name === 'allRooms');
      if (event.target.matches('[data-choice], [name=extras], [type=file], [data-utility] *')) return;
      if (stage === 1) {
        plan = null;
        const extraRooms = find('[data-more-rooms] .model-grid');
        for (const box of all('[data-plan] [name=channels]')) extraRooms.append(box.closest('label'));
        find('[data-plan]').replaceChildren();
      }
      sync();
    };
    host.onchange = event => {
      if (event.target.matches('[data-choice], [name=channels]')) return run(() => preview());
      const file = event.target.files?.[0];
      if (!file) return;
      run(async () => {
        const invalid = new Error(t('Modèle invalide.', 'Invalid model.'));
        if (file.size > 16384) throw invalid;
        const data = JSON.parse(await file.text());
        if (!data || !['teams', 'tabs', 'channels'].every(key => Array.isArray(data[key])) ||
          data.teams.some(id => !teams.some(item => item.id === id)) ||
          data.channels.some(key => !channels.some(item => item.key === key)) ||
          data.tabs.some(id => !modules.includes(id)) || !data.rates ||
          typeof data.customName !== 'string' || typeof data.customFields !== 'string') throw invalid;
        render(data);
      });
    };
    host.onclick = event => {
      const control = event.target.closest('[data-model-action]');
      const key = control?.dataset.modelAction;
      if (!key || busy) return;
      if (key === 'import') return find('[type=file]').click();
      run(async () => {
        if (key.startsWith('recruitment:')) {
          const form = formFor(key.slice('recruitment:'.length));
          if (!form || bridge().guildId !== guildId) return;
          host.closest('dialog')?.close();
          await bridge().openSearchResult('setting', 'recruitment');
          const target = [...document.querySelectorAll('form[data-action-form="community-publish-recruitment-form"]')]
            .find(node => node.elements.formId.value === String(form.id));
          target?.scrollIntoView({ block: 'center' });
          target?.elements.channelId.focus();
          return;
        }
        const index = control.closest('[data-index]')?.dataset.index;
        if (key.startsWith('library')) return showLibrary(key, index);
        if (key === 'load') return render(library[index].prefs);
        if (key === 'history') return showHistory();
        if (key === 'undo-preview') return showUndo(control.closest('[data-install]').dataset.install);
        if (key === 'undo') {
          if (!confirm(t('Restaurer les réglages et supprimer définitivement les éléments indiqués ?',
            'Restore settings and permanently delete the listed items?'))) return;
          const result = await send(guildId, { operation: key, id: undo.id, fingerprint: undo.fingerprint, confirmation: 'ANNULER' });
          return refreshWithChecks(result, t('Réglages restaurés.', 'Settings restored.') +
            (result.kept.length ? t(' Conservés : ', ' Kept: ') + result.kept.join(', ') : ''));
        }
        if (key === 'check') return showChecks((await send(guildId, { operation: key })).checks);
        if (key === 'fix') { render(models.preferences); return preview(true); }
        if (key === 'resolve') {
          const item = host.checks[control.closest('[data-check]').dataset.check];
          render(models.preferences);
          await preview(true);
          const field = all('[data-choice]').find(node => node.dataset.choice === item.key);
          if (field) {
            field.closest('.model-row')?.classList.add('model-target');
            field.scrollIntoView({ block: 'center' });
            requestAnimationFrame(() => field.focus({ preventScroll: true }));
          }
          return;
        }
        if (key === 'revoke-access') {
          const item = host.checks[control.closest('[data-check]').dataset.check];
          if (!confirm(t('Retirer l’autorisation de ce rôle dans ce salon ?', 'Remove this role’s permission in this channel?') +
              '\n' + item.name + ' · ' + item.audience)) return;
          const result = await send(guildId, { operation: key, key: item.key, name: item.name, audience: item.audience,
            target: item.revoke, channel: item.channel, confirmation: 'REVOKE' });
          return showChecks(result.checks);
        }
        if (key === 'repair-access') {
          const item = host.checks[control.closest('[data-check]').dataset.check];
          const write = !['tickets', 'welcome', 'service'].includes(item.key);
          const rights = write ? t('lecture de l’historique et envoi de messages', 'read history and send messages')
            : t('lecture de l’historique', 'read history');
          if (!confirm(t('Autoriser cet accès ?', 'Grant this access?') + '\n' +
              item.name + ' · ' + item.audience + '\n' + rights)) return;
          const result = await send(guildId, { operation: key, key: item.key, name: item.name, audience: item.audience,
            target: item.target, channel: item.channel, confirmation: 'ACCESS' });
          return showChecks(result.checks);
        }
        if (key === 'repair') {
          const item = host.checks[control.closest('[data-check]').dataset.check];
          if (!confirm(t('Republier le panneau dans ', 'Republish the panel in ') + item.name + ' ?')) return;
          const result = await send(guildId, { operation: key, panel: item.repair, message: item.message, channel: item.channel });
          return showChecks(result.checks);
        }
        if (key === 'export') return download(new Blob([JSON.stringify(prefs())], { type: 'application/json' }), 'noctigarde-model.json');
        if (key === 'preview') return preview(true);
        if (key === 'suggest') {
          const recommended = suggestions(checked('teams'));
          for (const box of all('input[name=channels]')) if (recommended.has(box.value)) box.checked = true;
          sync();
          return preview();
        }
        if (key === 'review') {
          // Reuse the server preview for unchanged choices; apply still verifies its fingerprint.
          const selected = choices();
          if (!plan || JSON.stringify(prefs()) !== JSON.stringify(plan.prefs) ||
              plan.rows.some(row => selected[row.key] !== row.selected)) await preview();
          if (!plan.rows.some(r => r.conflict)) review();
          return;
        }
        if (key === 'settings') return step(2);
        if (key === 'back') { plan = null; step(1); return; }
        if (key === 'cleanup-preview') return showCleanup();
        if (key === 'cancel-cleanup') return find('[data-utility]').replaceChildren();
        if (key === 'cleanup') return removeSelected();
        if (key !== 'apply' || stage !== 3 || !plan || !confirm(t('Appliquer ces choix au serveur Discord ?','Apply these choices to the Discord server?'))) return;
        const result = await send(guildId, { ...plan.prefs, operation: 'apply', confirmation: 'APPLIQUER',
          choices: choices(), extras: checked('extras'), fingerprint: plan.fingerprint });
        if (bridge().guildId !== guildId) return;
        plan = null;
        await refreshWithChecks(result, result.warnings.join(' · ') || t('Modèles enregistrés.', 'Models saved.'));
      });
    };
    render(models.preferences);
  }

  function home(state) {
    const models = state.workspaceTools?.models;
    if (!models?.teams.length) return '';
    const shortcuts = [
      ['community', 'suggestions', t('Suggestions', 'Suggestions'), 'community'],
      ['moderation', 'sanctions', t('Sanctions', 'Sanctions'), 'moderation'],
      ['operations', 'reports', t('Rapports', 'Reports'), 'business'],
      ['community', 'recruitment', t('Recrutements', 'Recruitment'), 'association']
    ].filter(([, , , id]) => models.teams.some(team => team.id === id));
    return `<section class="model-home" data-i18n-ignore><h2>${t('Mes équipes', 'My teams')}</h2>
      <div class="model-actions">${models.teams.map(team =>
        `<button class="button button-small button-ghost" type="button" data-team-open="${team.id}">${escape(displayTeam(models, team).name)}</button>`).join('')}
        ${shortcuts.map(([tab, sub, title]) =>
          `<button type="button" class="button button-small button-ghost" data-home-task data-dashboard-tab="${tab}" data-open-subtab="${sub}">${title}</button>`).join('')}</div>
      <div class="model-actions">${models.channels.map(channel =>
        `<a href="https://discord.com/channels/${escape(state.guild.id)}/${escape(channel.id)}" target="_blank" rel="noopener noreferrer">#${escape(channel.name)}</a>`).join('')}</div>
    </section>`;
  }
  document.addEventListener('click', event => {
    const opener = event.target.closest('[data-team-open]');
    if (!opener) return;
    const { guildId, state } = window.NoctigardeDashboardContext;
    const models = state.workspaceTools.models;
    const original = models.teams.find(item => item.id === opener.dataset.teamOpen);
    if (!original) return;
    const team = displayTeam(models, original);
    const dialog = document.createElement('dialog');
    dialog.className = 'workspace-dialog model-desk';
    dialog.setAttribute('aria-label', team.name);
    dialog.setAttribute('data-i18n-ignore', '');
    dialog.innerHTML = `<div class="model-row"><h2>${escape(team.name)}</h2>${button('close', t('Fermer', 'Close'))}</div>
      <p role="alert"></p><div data-team-body></div>`;
    document.body.append(dialog);
    const close = () => dialog.close();
    document.addEventListener('noctigarde:dashboard-rendered', close);
    dialog.onclose = () => {
      document.removeEventListener('noctigarde:dashboard-rendered', close);
      dialog.remove();
    };
    dialog.showModal();
    const body = dialog.querySelector('[data-team-body]');
    async function update(operation, fields = {}) {
      if (body.inert) return;
      body.inert = true;
      const notice = dialog.querySelector('[role=alert]');
      notice.textContent = '';
      try {
        const result = await send(guildId, { operation, team: team.id, ...fields });
        if (!dialog.open || guildId !== bridge().guildId) return;
        if (result.finished && !result.rows) {
          body.innerHTML = `<p>${escape(result.finished)}</p>`;
          return;
        }
        if (result.pdf) return download(new Blob([Uint8Array.from(atob(result.pdf), c => c.charCodeAt(0))],
          { type: 'application/pdf' }), 'noctigarde-' + team.id + '.pdf');
        const working = result.rows.some(row => row.self && row.active);
        body.dataset.shiftId = result.otherShift?.id || '';
        body.innerHTML = `${result.finished ? `<p>${escape(result.finished)}</p>` : ''}<div class="model-actions">
          ${result.otherShift ? button('finish-own', t('Terminer mon service · ', 'End shift · ') + result.otherShift.name, true)
            : working ? button('end', t('Terminer mon service', 'End shift'), true) : button('start', team.start, true)}
          ${button('pdf', t('Exporter en PDF', 'Download PDF'))}
          <span>${t('Salaire horaire', 'Hourly salary')} : ${escape(result.rate)}</span></div>
          <details><summary>${t('Services et salaires', 'Shifts and salaries')} · ${result.rows.length}</summary>
            ${result.rows.map(row => `<div class="model-row"><strong>${escape(row.name)} ${row.active ? t('· En service', '· On duty') : ''}</strong>
              <span>${escape(row.hours)} h · ${t('Salaire', 'Salary')} : ${escape(row.salary)}</span></div>`).join('')}
          </details>
          <h3>${t('Registre', 'Register')}</h3>
          <form><div class="model-grid"><label>Type<select name="kind">${team.kinds.map((kind, index) =>
            `<option value="${escape(original.kinds[index])}">${escape(kind)}</option>`).join('')}</select></label>
            <label>${t('Sujet', 'Subject')}<input name="subject" required maxlength="100"></label></div>
            <div class="model-grid" data-record-fields></div>
            <label>Notes<textarea name="details" maxlength="1200" rows="3"></textarea></label>
            <button type="submit" class="button button-small">${t('Ajouter au registre', 'Add entry')}</button></form>
          ${result.entries.map(entry => `<article data-record-id="${escape(entry.id)}"><strong>${escape(entry.kind)} · ${escape(entry.subject)}</strong>
            <small>${escape(entry.author)} · ${new Date(entry.date).toLocaleString(document.documentElement.lang)}</small>
            <p>${escape(entry.details)}</p>
            <div class="model-actions">${entry.done ? t('Terminé', 'Done') : t('À traiter', 'Pending')}
              ${entry.editable ? (entry.done ? button('reopen', t('Rouvrir','Reopen')) : button('done', t('Terminer','Complete'))) : ''}</div>
          </article>`).join('')}`;
        const type = body.querySelector('[name=kind]');
        type.onchange = () => {
          body.querySelector('[data-record-fields]').innerHTML = (team.workflows?.[type.selectedIndex] || []).map((field, i) =>
            `<label>${escape(field.label)}<input name="field${i}" maxlength="150" type="${escape(field.type)}" ${field.type === 'number' ? 'min="0" step="0.01"' : ''}></label>`).join('');
        };
        type.onchange();
        body.querySelector('form').onsubmit = e => {
          e.preventDefault();
          update('record', Object.fromEntries(new FormData(e.target)));
        };
      } catch (error) { notice.textContent = error.message; }
      finally { body.inert = false; }
    }
    dialog.onclick = e => {
      const key = e.target.closest('[data-model-action]')?.dataset.modelAction;
      if (key === 'close') close();
      else if (key === 'finish-own') update(key, { shiftId: body.dataset.shiftId });
      else if (key === 'done' || key === 'reopen') update('record-status', {
        recordId: e.target.closest('[data-record-id]').dataset.recordId, done: key === 'done'
      });
      else if (key) update(key);
    };
    update('desk');
  });
  window.addEventListener('sentinel:site-language-change', () => {
    const state = window.NoctigardeDashboardContext?.state;
    const section = document.querySelector('.model-home');
    if (section && state) section.outerHTML = home(state);
  });
  window.NoctigardeModels = { mount, home, visible, order };
})();
