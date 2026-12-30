'use strict';

window.NoctigardePersonal = (() => {
  const language = (fr, en) => document.documentElement.lang === 'en' ? en : fr;
  const key = state => currentUser?.id && state?.guild?.id
    ? 'noctigarde:home:v1:' + currentUser.id + ':' + state.guild.id : null;

  function read(state) {
    try {
      const saved = JSON.parse(localStorage.getItem(key(state))) || {};
      // Preserve a former setup favorite, but never let it hide the merged settings.
      if (!saved.configuration && saved.setup && saved.setup !== 'hidden') saved.configuration = 'base';
      if (['channels', 'profile'].includes(saved.configuration)) saved.configuration = 'base';
      delete saved.setup;
      if (saved.service === 'actions') saved.service = 'attendance';
      if (saved.embeds === 'edit') saved.embeds = 'manage';
      return saved;
    }
    catch { return {}; }
  }

  function navigation(state, order) {
    const settings = read(state);
    return [...order].filter(id => id === 'overview' || id === activeDashboardTab || settings[id] !== 'hidden');
  }

  function choices(state, tasks) {
    const result = [];
    for (const tab of availableDashboardTabs(state)) {
      if (tab.id === 'overview' || tab.id === 'founder') continue;
      const task = tasks.find(([id]) => id === tab.id);
      if (tab.id === 'embeds' && !task) continue;
      const options = dashboardSubtabDefinitions(tab.id).map(sub => [sub.id, sub.label]);
      if (!options.length) options.push(['main', tab.label]);
      result.push({ tab, task, options, initial: task && window.NoctigardeModels?.visible(state, tab.id) !== false ? task[1] : 'nav' });
    }
    return result;
  }

  function home(state, tasks) {
    const settings = read(state);
    const candidates = choices(state, tasks);
    const items = [];
    for (const { tab, task, options, initial } of candidates) {
      const value = settings[tab.id] || initial;
      if (task && value === task[1]) items.push(task);
      else {
        const sub = options.find(([id]) => id === value);
        if (sub) items.push([tab.id, value, tab.label, '', sub[1]]);
      }
    }
    const order = tasks.map(([id]) => id);
    // Keep an explicit home layout stable. Otherwise put current work before idle tools.
    const priority = Object.keys(settings).length ? {} : {
      dossiers: Number(state.dossiers?.openCount) > 0 ? 2 : 0,
      community: state.community?.planning?.shifts?.some(s => s.status === 'scheduled' && Date.parse(s.endsAt) > Date.now()) ? 1 : 0,
      service: Number(state.summary?.activeCount) > 0 || Number(state.payroll?.totals?.unpaidCount) > 0 ? 1 : 0
    };
    items.sort(([a], [b]) => (priority[b] || 0) - (priority[a] || 0) || (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
    return items;
  }

  function customize(state, tasks) {
    const settings = read(state);
    const dialog = document.createElement('dialog');
    dialog.className = 'home-customize';
    const candidates = choices(state, tasks);
    dialog.setAttribute('aria-labelledby', 'personal-title');
    dialog.dataset.i18nIgnore = 'true';
    const translate = text => window.NoctigardeI18n?.translate(text) || text;
    dialog.innerHTML = `<form>
      <h2 id="personal-title">${language('Mon accueil', 'My dashboard')}</h2>
      <div class="personal-options"></div>
      <div class="personal-footer">
        <button type="button" class="button button-small button-ghost" data-defaults>${language('Par défaut', 'Defaults')}</button>
        <button type="button" class="button button-small button-ghost" data-cancel>${language('Annuler', 'Cancel')}</button>
        <button type="submit" class="button button-small">${language('Enregistrer', 'Save')}</button>
      </div></form>`;
    const form = dialog.querySelector('form');
    const selects = [];
    for (const { tab, options, initial } of candidates) {
      const label = document.createElement('label');
      label.textContent = translate(tab.label);
      const select = document.createElement('select');
      select.name = tab.id;
      select.add(new Option(language('Menu uniquement', 'Menu only'), 'nav'));
      select.add(new Option(language('Masquer', 'Hide'), 'hidden'));
      const group = document.createElement('optgroup');
      group.label = language('Favori sur l’accueil', 'Home favorite');
      for (const [id, name] of options) group.append(new Option(translate(name), id));
      select.append(group);
      select.value = settings[tab.id] || initial;
      if (!select.value) select.value = 'nav';
      label.append(select);
      selects.push({ select, initial });
      form.querySelector('.personal-options').append(label);
    }
    form.querySelector('[data-defaults]').onclick = () => {
      for (const { select, initial } of selects) select.value = initial;
    };
    form.querySelector('[data-cancel]').onclick = () => dialog.close();
    const scope = key(state);
    form.onsubmit = event => {
      event.preventDefault();
      if (!scope || scope !== key(currentState)) return dialog.close();
      const values = {};
      for (const { select, initial } of selects) {
        if (select.value !== initial) values[select.name] = select.value;
      }
      try {
        if (Object.keys(values).length) localStorage.setItem(scope, JSON.stringify(values));
        else localStorage.removeItem(scope);
      } catch {
        dialog.close();
        toast(language('Stockage local indisponible.', 'Local storage unavailable.'), 'error');
        return;
      }
      dialog.close();
      renderDashboard();
      document.querySelector('[data-home-customize]')?.focus();
    };
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    dialog.showModal();
  }

  function bind(root, state, tasks) {
    const edit = root.querySelector('[data-home-customize]');
    if (edit) edit.onclick = () => customize(state, tasks);
  }

  return { home, navigation, bind };
})();
