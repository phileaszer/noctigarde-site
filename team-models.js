'use strict';

(() => {
  const t = (fr, en) => document.documentElement.lang === 'en' ? en : fr;
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const bridge = () => window.NoctigardeDashboardBridge;
  const labels = {
    service: ['Services et salaires', 'Shifts and salaries'], community: ['Équipe et communauté', 'Team and community'],
    dossiers: ['Tickets', 'Tickets'], moderation: ['Modération', 'Moderation'], embeds: ['Annonces', 'Announcements'],
    operations: ['Pilotage', 'Operations'], audit: ['Logs', 'Logs']
  };
  function visible(state, tab) {
    const models = state.workspaceTools?.models;
    return !models?.enabled || !Object.hasOwn(labels, tab) || models.tabs.includes(tab);
  }
  async function send(id, input) {
    if (bridge().guildId !== id) throw new Error(t('Serveur modifié.', 'Server changed.'));
    const response = await bridge().request('/api/guilds/' + id + '/templates', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input)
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
    const { teams, channels, modules } = models.catalog;
    const find = selector => host.querySelector(selector);
    const all = selector => [...host.querySelectorAll(selector)];
    const checked = group => all(`input[name="${group}"]:checked`).map(node => node.value);
    const suggestions = ids => new Set(teams.filter(team => ids.includes(team.id)).flatMap(team => team.channels));
    let plan;
    let busy = false;
    let lastTeams;
    function render(prefs) {
      lastTeams = prefs.teams;
      plan = null;
      host.innerHTML = `<div class="model-grid model-teams">${teams.map(team =>
        check('teams', team.id, team.name, prefs.teams.includes(team.id), team.kinds.join(' · '))).join('')}</div>
        <div data-custom class="model-grid">
          <label>${t('Nom du modèle', 'Model name')}<input maxlength="40" name="customName" value="${escape(prefs.customName)}"></label>
          <label>${t('Rubriques du registre, une par ligne', 'Register categories, one per line')}
            <textarea name="customFields" rows="3" maxlength="400">${escape(prefs.customFields.split('|').join('\n'))}</textarea></label>
        </div>
        <details data-options><summary>${t('Salons partagés', 'Shared channels')} <small data-count></small></summary>
          <div class="model-grid">${channels.map(c => check('channels', c.key, '#' + c.name, prefs.channels.includes(c.key))).join('')}</div>
        </details>
        <details data-options><summary>${t('Rubriques visibles et salaires horaires', 'Visible tabs and hourly salaries')}</summary>
          <div class="model-grid">${modules.map(id => check('tabs', id, t(...labels[id]), prefs.tabs.includes(id))).join('')}</div>
          <p>${t('Les services métier et leurs salaires sont séparés du registre général.', 'Team shifts and salaries are separate from the main register.')}</p>
          <div class="model-grid">${teams.map(team => `<label>${escape(team.name)}
            <input data-rate="${team.id}" type="number" min="0" max="1000000" required value="${escape(prefs.rates[team.id] ?? 0)}"></label>`).join('')}</div>
        </details>
        <div class="model-actions">
          ${button('preview', t('Prévisualiser', 'Preview'), true)}
          ${button('export', t('Exporter', 'Export'))}${button('import', t('Importer', 'Import'))}
          <input type="file" accept=".json" hidden>
        </div>
        <div data-plan></div><p role="alert"></p>`;
      sync();
    }
    function sync() {
      const selected = checked('teams');
      const before = suggestions(lastTeams);
      const after = suggestions(selected);
      for (const box of all('input[name="channels"]')) {
        if (after.has(box.value) !== before.has(box.value)) box.checked = after.has(box.value);
      }
      lastTeams = selected;
      find('[data-custom]').hidden = !selected.includes('custom');
      for (const item of all('[data-options]')) item.hidden = !selected.length;
      for (const input of all('[data-rate]')) input.parentElement.hidden = !selected.includes(input.dataset.rate);
      find('[data-count]').textContent = '(' + checked('channels').length + ')';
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
    function showPlan(result, previousExtras) {
      const kinds = { role: t('Rôle', 'Role'), category: t('Catégorie', 'Category'), channel: t('Salon', 'Channel') };
      const options = row => [
        ['', t('Choisir ou ignorer', 'Choose or skip')],
        ...(row.canCreate ? [['create', t('Créer', 'Create') + ' · ' + row.name]] : []),
        ...row.options.map(o => [o.id, (o.suggested ? t('Reconnu', 'Matched') : t('Utiliser', 'Use')) + ' · ' + o.label]),
        ['skip', t('Ignorer', 'Skip')]
      ].map(([id, label]) => `<option value="${escape(id)}" ${id === row.selected ? 'selected' : ''}>${escape(label)}</option>`).join('');
      find('[data-plan]').innerHTML = `<h3>${t('Avant validation', 'Review changes')}</h3>
        <p>${result.prefs.teams.length
          ? t('Les rôles choisis donnent accès aux registres de leur équipe. Les nouveaux salons sont privés. Aucun droit existant ne change.',
            'Selected roles grant access to their team register. New channels are private. Existing permissions stay unchanged.')
          : t('Aucun modèle. Toutes les rubriques seront visibles. Les données et salons sont conservés.',
            'No model. All tabs will be visible. Data and channels will be retained.')}</p>
        ${result.rows.map(row => `<label class="model-row"><span>${kinds[row.kind]} · ${escape(row.name)}
          ${row.conflict ? `<small>${row.duplicate ? t('Déjà utilisé', 'Already used') : t('À vérifier', 'Check this choice')}</small>` : ''}</span>
          <select data-choice="${escape(row.key)}" aria-invalid="${row.conflict}">${options(row)}</select></label>`).join('')}
        ${result.extras.map(e => check('extras', e.key, e.name, previousExtras.includes(e.key))).join('')}
        <div class="model-actions">${button('apply', t('Appliquer', 'Apply'), true)}</div>`;
      find('[data-model-action=apply]').disabled = result.rows.some(row => row.conflict);
    }
    async function run(task) {
      if (busy) return;
      busy = true;
      host.inert = true;
      find('[role=alert]').textContent = '';
      try { await task(); }
      catch (error) {
        find('[role=alert]').textContent = error.message;
        find('[role=alert]').scrollIntoView({ block: 'nearest' });
      } finally { host.inert = false; busy = false; }
    }
    async function preview() {
      const values = choices();
      const extras = checked('extras');
      const first = !plan;
      plan = null;
      if (find('[data-model-action=apply]')) find('[data-model-action=apply]').disabled = true;
      plan = await send(guildId, { operation: 'preview', ...prefs(), choices: values });
      showPlan(plan, extras);
      if (first) find('[data-plan]').scrollIntoView({ block: 'start' });
    }
    host.oninput = event => {
      if (event.target.matches('[data-choice], [name=extras], [type=file]')) return;
      plan = null;
      find('[data-plan]').replaceChildren();
      sync();
    };
    host.onchange = event => {
      if (event.target.matches('[data-choice]')) return run(preview);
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
      const key = event.target.closest('[data-model-action]')?.dataset.modelAction;
      if (!key || busy) return;
      if (key === 'import') return find('[type=file]').click();
      run(async () => {
        if (key === 'export') return download(new Blob([JSON.stringify(prefs())], { type: 'application/json' }), 'noctigarde-model.json');
        if (key === 'preview') return preview();
        if (!plan || !confirm(t('Appliquer ces choix au serveur Discord ?','Apply these choices to the Discord server?'))) return;
        const result = await send(guildId, { ...plan.prefs, operation: 'apply', confirmation: 'APPLIQUER',
          choices: choices(), extras: checked('extras'), fingerprint: plan.fingerprint });
        if (bridge().guildId !== guildId) return;
        plan = null;
        await bridge().refresh();
        toast(result.warnings.join(' · ') || t('Modèles enregistrés.', 'Models saved.'), result.warnings.length ? 'error' : 'success');
      });
    };
    render(models.preferences);
  }

  function home(state) {
    const models = state.workspaceTools?.models;
    if (!models?.teams.length) return '';
    return `<section class="model-home" data-i18n-ignore><h2>${t('Mes équipes', 'My teams')}</h2>
      <div class="model-actions">${models.teams.map(team =>
        `<button class="button button-small button-ghost" type="button" data-team-open="${team.id}">${escape(team.name)}</button>`).join('')}</div>
      <div class="model-actions">${models.channels.map(channel =>
        `<a href="https://discord.com/channels/${escape(state.guild.id)}/${escape(channel.id)}" target="_blank" rel="noopener noreferrer">#${escape(channel.name)}</a>`).join('')}</div>
    </section>`;
  }
  document.addEventListener('click', event => {
    const opener = event.target.closest('[data-team-open]');
    if (!opener) return;
    const { guildId, state } = window.NoctigardeDashboardContext;
    const team = state.workspaceTools.models.teams.find(item => item.id === opener.dataset.teamOpen);
    if (!team) return;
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
        if (result.pdf) return download(new Blob([Uint8Array.from(atob(result.pdf), c => c.charCodeAt(0))],
          { type: 'application/pdf' }), 'noctigarde-' + team.id + '.pdf');
        const working = result.rows.some(row => row.self && row.active);
        body.innerHTML = `<div class="model-actions">
          ${working ? button('end', t('Terminer mon service', 'End shift'), true) : button('start', team.start, true)}
          ${button('pdf', t('Exporter en PDF', 'Download PDF'))}
          <span>${t('Salaire horaire', 'Hourly salary')} : ${escape(result.rate)}</span></div>
          <details><summary>${t('Services et salaires', 'Shifts and salaries')} · ${result.rows.length}</summary>
            ${result.rows.map(row => `<div class="model-row"><strong>${escape(row.name)} ${row.active ? t('· En service', '· On duty') : ''}</strong>
              <span>${escape(row.hours)} h · ${t('Salaire', 'Salary')} : ${escape(row.salary)}</span></div>`).join('')}
          </details>
          <h3>${t('Registre', 'Register')}</h3>
          <form><div class="model-grid"><label>Type<select name="kind">${team.kinds.map(kind =>
            `<option>${escape(kind)}</option>`).join('')}</select></label>
            <label>${t('Sujet', 'Subject')}<input name="subject" required maxlength="100"></label></div>
            <label>Notes<textarea name="details" maxlength="1200" rows="3"></textarea></label>
            <button type="submit" class="button button-small">${t('Ajouter au registre', 'Add entry')}</button></form>
          ${result.entries.map(entry => `<article><strong>${escape(entry.kind)} · ${escape(entry.subject)}</strong>
            <small>${escape(entry.author)} · ${new Date(entry.date).toLocaleString(document.documentElement.lang)}</small>
            <p>${escape(entry.details)}</p></article>`).join('')}`;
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
      else if (key) update(key);
    };
    update('desk');
  });
  window.NoctigardeModels = { mount, home, visible };
})();
