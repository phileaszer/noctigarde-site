(() => {
  const content = document.querySelector('[data-member-content]');
  const userCard = document.querySelector('[data-member-user]');
  const picker = document.querySelector('[data-member-picker]');
  const choices = picker.querySelector('[data-member-choices]');
  const search = picker.querySelector('[data-member-search]');
  const noResults = picker.querySelector('[data-member-no-results]');
  const toasts = document.querySelector('[data-toasts]');
  const pageParams = new URLSearchParams(window.location.search);
  const requestedGuildId = /^\d{17,20}$/.test(pageParams.get('guild') || '') ? pageParams.get('guild') : null;
  const requestedRecruitmentId = /^\d+$/.test(pageParams.get('recruitment') || '') ? pageParams.get('recruitment') : null;
  let csrfToken = null;
  let portal = null;
  let deepLinkFocused = false;
  let userId;
  let selectedGuildId;
  let activeTab = 'home';
  let requestId = 0;
  let defaults = {};
  const records = createMemberRecords({ api, escapeHtml, formatDate, toast });
  const tabs = { home: 'Accueil', services: 'Services', salaries: 'Salaires', planning: 'Planning',
    tickets: 'Mes tickets', community: 'Communauté', data: 'Mes données' };

  function localValue(key, fallback) {
    try { return JSON.parse(localStorage.getItem('noctigarde:member:' + userId + ':' + key)) ?? fallback; }
    catch { return fallback; }
  }

  function storeLocal(key, value) {
    try { localStorage.setItem('noctigarde:member:' + userId + ':' + key, JSON.stringify(value)); }
    catch { toast('Stockage local indisponible.', 'error'); }
  }

  function quietNow(hours) {
    if (!hours) return false;
    const time = new Date().toLocaleTimeString('fr-FR', { timeZone: hours.zone, hour: '2-digit', minute: '2-digit' });
    return hours.start < hours.end ? time >= hours.start && time < hours.end : time >= hours.start || time < hours.end;
  }


  function escapeHtml(value) {
    return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }

  function safeImage(value) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && url.hostname === 'cdn.discordapp.com' ? url.toString() : null;
    } catch (error) { return null; }
  }

  function toast(message, tone = '') {
    const item = document.createElement('div');
    item.className = `toast ${tone ? `is-${tone}` : ''}`;
    item.textContent = message;
    toasts.appendChild(item);
    window.setTimeout(() => item.remove(), 3500);
  }

  async function api(path, options = {}) {
    const method = options.method || 'GET';
    const request = path === '/api/session' && window.NoctigardeAuth?.fetchSession || fetch;
    const response = await request(path, {
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(csrfToken && method !== 'GET' ? { 'X-Noctigarde-CSRF': csrfToken } : {})
      },
      ...options
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(payload.error || `Erreur ${response.status}`);
      error.status = response.status;
      throw error;
    }
    return payload;
  }

  function formatDate(value) {
    if (!value) return '';
    const locale = document.documentElement.lang === 'en' ? 'en-GB' : 'fr-FR';
    return new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
  }

  function appealStatusLabel(status) {
    return ({ pending: 'En cours d’examen', accepted: 'Révision acceptée', rejected: 'Révision refusée' })[status] || status;
  }

  function emptyMemberState(message) {
    return `<div class="member-empty"><span aria-hidden="true">—</span><p>${escapeHtml(message)}</p></div>`;
  }

  function warningList(warnings, appeals, guildId) {
    if (!warnings.items.length) return emptyMemberState('Aucun avertissement visible.');
    return `<div class="member-list">${warnings.items.map(item => {
      const appeal = (appeals || []).find(candidate => Number(candidate.caseId) === Number(item.id));
      return `<article><span>Cas #${escapeHtml(item.id)}</span><strong>${escapeHtml(item.reason || 'Aucune raison indiquée')}</strong><small>${escapeHtml(formatDate(item.createdAt))}</small>
        ${appeal ? `<small><strong>${escapeHtml(appealStatusLabel(appeal.status))}</strong>${appeal.decision ? ` · ${escapeHtml(appeal.decision)}` : ''}</small>` : `
          <form data-appeal data-guild-id="${escapeHtml(guildId)}" data-case-id="${escapeHtml(item.id)}" class="member-appeal-form">
            <label><span>Demander une révision</span><textarea name="statement" minlength="20" maxlength="2000" placeholder="Explique calmement pourquoi cette sanction devrait être réexaminée." required></textarea></label>
            <button class="button button-small button-ghost" type="submit">Envoyer la demande</button>
          </form>`}
      </article>`;
    }).join('')}</div>`;
  }

  function notificationKey(item) {
    return item.key + ':' + (item.createdAt || '') + ':' + item.title;
  }

  function notificationList(items) {
    if (!items.length) return emptyMemberState('Aucune notification pour ce serveur.');
    const seen = localValue('seen:' + selectedGuildId, []);
    return `<div class="member-list">${items.map((item, index) => {
      const read = seen.includes(notificationKey(item));
      return `<article class="member-notice" data-read="${read}"><div><strong>${escapeHtml(item.title)}</strong>
        <span>${escapeHtml(item.detail)}</span><small>${escapeHtml(formatDate(item.createdAt))}</small></div>
        <button type="button" class="button button-small button-ghost" data-read-index="${index}" ${read ? 'disabled' : ''}>${read ? 'Lu' : 'Marquer comme lu'}</button>
      </article>`;
    }).join('')}</div>`;
  }

  function schedule(item) {
    const { shifts = [], absences = [] } = item.community?.planning || {};
    const current = shifts.filter(shift => shift.status === 'scheduled' && Date.parse(shift.endsAt) > Date.now());
    const confirmed = current.filter(shift => shift.ownResponse?.status === 'available');
    const overlaps = (a, b) => Date.parse(a.startsAt) < Date.parse(b.endsAt) && Date.parse(b.startsAt) < Date.parse(a.endsAt);
    const conflicts = new Map(current.map(shift => {
      const clash = confirmed.find(other => other !== shift && overlaps(other, shift));
      const absence = absences.some(a => a.status === 'declared' && overlaps(a, shift));
      return [shift.id, absence ? 'Absence déclarée' : clash ? clash.title : null];
    }));
    return { current, confirmed, conflicts };
  }


  function memberCommunityPanel(item) {
    const community = item.community || {};
    const recruitment = community.recruitment || { forms: [], applications: [] };
    const planning = community.planning || { shifts: [], absences: [] };
    const suggestions = community.suggestions || [];
    const appliedFormIds = new Set(recruitment.applications.map(application => Number(application.formId)));
    const statusLabels = {
      submitted: 'Candidature reçue', reviewing: 'En cours de lecture', interview: 'Entretien prévu', accepted: 'Acceptée', rejected: 'Refusée', withdrawn: 'Retirée',
      available: 'Disponible', unavailable: 'Indisponible', maybe: 'Peut-être', reviewingSuggestion: 'En étude', published: 'Publiée'
    };
    const recruitmentForms = recruitment.forms.filter(form => !appliedFormIds.has(Number(form.id))).map(form => `
      <details class="member-community-item" data-recruitment-form-id="${escapeHtml(form.id)}">
        <summary><span><strong>${escapeHtml(form.title)}</strong><small>${escapeHtml(form.description || 'Recrutement ouvert')}</small></span><em>${escapeHtml(form.questions.length)} question(s)</em></summary>
        <form data-community-action="apply" data-guild-id="${escapeHtml(item.guild.id)}" data-form-id="${escapeHtml(form.id)}" class="member-community-form">
          ${form.questions.map((question, index) => `<label><span>${escapeHtml(question.label)}</span><textarea data-recruitment-answer="${index}" maxlength="1200" ${question.required ? 'required' : ''}></textarea></label>`).join('')}
          <button class="button button-small" type="submit">Envoyer ma candidature</button>
        </form>
      </details>`).join('');
    const applications = recruitment.applications.map(application => `<article class="member-community-item"><span>${escapeHtml(application.formTitle || 'Recrutement')}</span><strong>${escapeHtml(statusLabels[application.status] || application.status)}</strong>${application.interviewAt ? `<small>Entretien : ${escapeHtml(formatDate(application.interviewAt))}</small>` : ''}${application.staffNote ? `<p>${escapeHtml(application.staffNote)}</p>` : ''}${!['accepted', 'rejected', 'withdrawn'].includes(application.status) ? `<button class="button button-small button-ghost" type="button" data-community-click="withdraw-application" data-guild-id="${escapeHtml(item.guild.id)}" data-application-id="${escapeHtml(application.id)}">Retirer ma candidature</button>` : ''}</article>`).join('');
    const { conflicts } = schedule(item);
    const now = Date.now();
    const shifts = planning.shifts.map(shift => {
      const isPast = new Date(shift.endsAt).getTime() < now;
      const state = shift.status === 'cancelled' ? 'Annulé' : isPast ? 'Terminé' : Date.parse(shift.startsAt) <= now ? 'En cours' : 'À venir';
      const confirmed = shift.ownResponse?.status === 'available';
      const clash = conflicts.get(shift.id);
      const canRespond = shift.status === 'scheduled' && !isPast;
      const actions = canRespond ? `<div class="member-community-actions">${[['available', 'Disponible'], ['maybe', 'Peut-être'], ['unavailable', 'Indisponible']].map(([value, label]) => `<button class="button button-small ${shift.ownResponse?.status === value ? '' : 'button-ghost'}" type="button" data-community-click="shift-response" data-guild-id="${escapeHtml(item.guild.id)}" data-shift-id="${escapeHtml(shift.id)}" data-status="${value}">${label}</button>`).join('')}</div>` : '';
      return `<article class="member-community-item" data-member-shift="${escapeHtml(shift.id)}" data-upcoming="${canRespond}" data-confirmed="${confirmed}"><span>${escapeHtml(state)} · ${escapeHtml(formatDate(shift.startsAt))}</span><strong>${escapeHtml(shift.title)}</strong><small>${escapeHtml(shift.description || 'Aucune consigne particulière')} · ${escapeHtml(shift.counts.available)} présent(s)${shift.capacity ? ` sur ${escapeHtml(shift.capacity)}` : ''}</small>${clash ? `<small class="record-conflict"><span>Conflit horaire</span> : ${escapeHtml(clash)}</small>` : ''}${actions}</article>`;
    }).join('');
    const absences = planning.absences.map(absence => `<article class="member-community-item"><span>Absence déclarée</span><strong>${escapeHtml(formatDate(absence.startsAt))} → ${escapeHtml(formatDate(absence.endsAt))}</strong><small>${escapeHtml(absence.reason || 'Aucun motif indiqué')}</small>${absence.status === 'declared' ? `<button class="button button-small button-ghost" type="button" data-community-click="cancel-absence" data-guild-id="${escapeHtml(item.guild.id)}" data-absence-id="${escapeHtml(absence.id)}">Annuler</button>` : ''}</article>`).join('');
    const suggestionItems = suggestions.map(suggestion => `<article class="member-community-item"><span>${escapeHtml(suggestion.status === 'reviewing' ? 'En étude' : (statusLabels[suggestion.status] || suggestion.status))}</span><strong>${escapeHtml(suggestion.title)}</strong><p>${escapeHtml(suggestion.body)}</p>${suggestion.staffResponse ? `<small>Réponse : ${escapeHtml(suggestion.staffResponse)}</small>` : ''}<div class="member-community-actions"><button class="button button-small ${suggestion.viewerVote === 1 ? '' : 'button-ghost'}" type="button" data-community-click="vote-suggestion" data-guild-id="${escapeHtml(item.guild.id)}" data-suggestion-id="${escapeHtml(suggestion.id)}" data-value="1">Utile · ${escapeHtml(suggestion.score)}</button><button class="button button-small button-ghost" type="button" data-community-click="vote-suggestion" data-guild-id="${escapeHtml(item.guild.id)}" data-suggestion-id="${escapeHtml(suggestion.id)}" data-value="-1">Pas prioritaire</button></div></article>`).join('');

    return `<section data-member-page="planning" hidden>
      <article class="member-card" data-member-planning><header class="member-section-heading"><div><span>Planning</span><h3>Mes créneaux</h3></div><strong>${escapeHtml(planning.shifts.length)}</strong></header><div class="record-tools"><label>Événements<select data-shift-filter><option value="upcoming">À venir</option><option value="confirmed">Mes participations</option><option value="all">Tout l’historique</option></select></label></div><p data-no-shifts hidden>Aucun créneau pour ce filtre.</p><div class="member-community-list">${shifts || emptyMemberState('Aucun créneau enregistré.')}</div><form data-community-action="declare-absence" data-guild-id="${escapeHtml(item.guild.id)}" class="member-community-form member-absence-form"><h4>Déclarer une absence</h4><label><span>Début</span><input type="datetime-local" name="startsAt" required></label><label><span>Fin</span><input type="datetime-local" name="endsAt" required></label><label><span>Motif facultatif</span><input name="reason" maxlength="500"></label><button class="button button-small" type="submit">Enregistrer</button></form><div class="member-community-list">${absences}</div></article>
    </section>
    <section data-member-page="community" class="member-community-grid" hidden>
      <article class="member-card"><header class="member-section-heading"><div><span>Recrutements</span><h3>Mes candidatures</h3></div><strong>${escapeHtml(recruitment.applications.length)}</strong></header><div class="member-community-list">${applications || emptyMemberState('Aucune candidature envoyée.')}${recruitmentForms || (!recruitment.forms.length ? emptyMemberState('Aucun recrutement ouvert.') : '')}</div></article>
      <article class="member-card member-suggestions-card"><header class="member-section-heading"><div><span>Boîte à idées</span><h3>Suggestions de la communauté</h3></div><strong>${escapeHtml(suggestions.length)}</strong></header><form data-community-action="create-suggestion" data-guild-id="${escapeHtml(item.guild.id)}" class="member-community-form"><label><span>Titre</span><input name="title" minlength="5" maxlength="120" required></label><label><span>Proposition</span><textarea name="body" minlength="20" maxlength="3000" required></textarea></label><button class="button button-small" type="submit">Proposer cette idée</button></form><div class="member-community-list">${suggestionItems || emptyMemberState('Aucune suggestion publiée.')}</div></article>
    </section>`;
  }

  function digestHistory(items) {
    if (!items?.length) return emptyMemberState('Aucun résumé Discord envoyé pour le moment.');
    const labels = { delivered: 'Envoyé', empty: 'Aucune nouveauté', failed: 'Échec' };
    return `<div class="member-list">${items.map(item => `<article><span>${escapeHtml(labels[item.status] || item.status)}</span><strong>${escapeHtml(item.itemCount || 0)} information(s)</strong><small>${escapeHtml(formatDate(item.deliveredAt || item.attemptedAt))}${item.errorMessage ? ` · ${escapeHtml(item.errorMessage)}` : ''}</small></article>`).join('')}</div>`;
  }

  async function showNewBrowserNotifications() {
    if (!('Notification' in window) || Notification.permission !== 'granted' || !portal?.guilds?.length) return;
    const registration = await navigator.serviceWorker?.ready?.catch(() => null);
    for (const item of portal.guilds) {
      if (item.guild.id !== selectedGuildId || quietNow(item.preferences?.quietHours)) continue;
      const seen = localValue('seen:' + selectedGuildId, []);
      for (const notification of (item.notifications || []).slice(0, 5)) {
        if (seen.includes(notificationKey(notification))) continue;
        const key = `sentinel-browser-notification:${userId}:${item.guild.id}:${notificationKey(notification)}`;
        if (localStorage.getItem(key)) continue;
        const options = {
          body: `${item.guild.name} · ${notification.detail}`,
          icon: 'assets/noctigarde-mark.png',
          badge: 'assets/noctigarde-mark.png',
          tag: key,
          data: { url: 'membre.html?guild=' + encodeURIComponent(item.guild.id) }
        };
        if (registration) await registration.showNotification(notification.title, options);
        else new Notification(notification.title, options);
        localStorage.setItem(key, new Date().toISOString());
      }
    }
  }

  function attachNotificationControl() {
    const button = document.querySelector('[data-enable-browser-notifications]');
    if (!button || !('Notification' in window)) {
      button?.remove();
      return;
    }
    if (Notification.permission === 'granted') button.textContent = 'Notifications actives';
    if (Notification.permission === 'denied') button.textContent = 'Notifications bloquées';
    button.disabled = Notification.permission === 'denied';
    button.addEventListener('click', async () => {
      const permission = await Notification.requestPermission();
      button.textContent = permission === 'granted' ? 'Notifications actives' : 'Notifications bloquées';
      button.disabled = permission === 'denied';
      if (permission === 'granted') await showNewBrowserNotifications();
    });
  }

  function guildIcon(guild) {
    const icon = safeImage(guild.icon);
    const initial = Array.from(guild.name.trim())[0] || 'N';
    return icon ? `<img src="${escapeHtml(icon)}" alt="" loading="lazy">`
      : `<span class="guild-fallback" aria-hidden="true">${escapeHtml(initial)}</span>`;
  }

  function searchKey(name) {
    return name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
  }

  function showPicker() {
    const rank = id => id === defaults.primary ? 2 : Number(defaults.favorites.includes(id));
    const guilds = [...portal.guilds].sort((a, b) => rank(b.guild.id) - rank(a.guild.id) || a.guild.name.localeCompare(b.guild.name));
    search.hidden = guilds.length <= 5;
    search.value = '';
    noResults.hidden = true;
    choices.innerHTML = guilds.map(({ guild }) => `
      <button type="button" class="member-choice" data-member-choice="${escapeHtml(guild.id)}"
        aria-current="${guild.id === selectedGuildId}" data-i18n-ignore="true">
        ${guildIcon(guild)}<span dir="auto">${escapeHtml(guild.name)}</span>
        ${rank(guild.id) ? '<span aria-hidden="true" class="member-star">★</span>' : ''}
      </button>`).join('');
    picker.hidden = false;
    choices.scrollTop = 0;
  }

  search.addEventListener('input', () => {
    const query = searchKey(search.value);
    for (const button of choices.children) {
      button.hidden = !searchKey(button.querySelector('[dir=auto]').textContent).includes(query);
    }
    noResults.hidden = Boolean(choices.querySelector('button:not([hidden])'));
  });

  function rememberSelection() {
    const url = new URL(location.href);
    if (url.searchParams.has('guild') && url.searchParams.get('guild') !== selectedGuildId) {
      for (const key of ['guild', 'recruitment', 'planning']) url.searchParams.delete(key);
    }
    history.replaceState({ ...history.state, memberView: { userId, guildId: selectedGuildId, tab: activeTab } }, '', url);
  }

  async function loadGuild(id, { refresh = false, response = null } = {}) {
    const slot = portal.guilds.findIndex(item => item.guild.id === id);
    if (slot < 0) return render();
    const version = ++requestId;
    picker.setAttribute('aria-busy', 'true');
    try {
      const known = portal.guilds[slot];
      const incoming = response?.item || response?.portal?.guilds?.find(item => item.guild.id === id);
      const item = incoming || (!refresh && known.service ? known : (await api('/api/me/records/' + id + '/register')).item);
      if (version !== requestId || item.guild.id !== id) return;
      if (selectedGuildId && selectedGuildId !== id) {
        const previous = portal.guilds.find(entry => entry.guild.id === selectedGuildId);
        if (previous && portal.directoryOnly) portal.guilds[portal.guilds.indexOf(previous)] = { guild: previous.guild };
      }
      portal.guilds[slot] = item;
      selectedGuildId = id;
      render();
      showNewBrowserNotifications().catch(() => {});
    } catch (error) {
      if (version !== requestId) return;
      if (refresh) throw error;
      selectedGuildId = null;
      activeTab = 'home';
      render();
      showPicker();
      toast(error.message, 'error');
    } finally {
      if (version === requestId) picker.removeAttribute('aria-busy');
    }
  }

  choices.addEventListener('click', async event => {
    const id = event.target.closest('[data-member-choice]')?.dataset.memberChoice;
    if (!id || !portal.guilds.some(item => item.guild.id === id)) return;
    const panel = content.querySelector('[data-member-guild-id]');
    if (panel && id === selectedGuildId) {
      ++requestId;
      picker.removeAttribute('aria-busy');
      panel.hidden = false;
      picker.hidden = true;
      choices.replaceChildren();
      activateTab(activeTab);
    } else {
      activeTab = content.querySelector('.member-privacy')?.open ? 'data' : 'home';
      await loadGuild(id);
    }
    content.querySelector('[data-change-member-guild]')?.focus();
  });

  function activateTab(tab) {
    activeTab = Object.hasOwn(tabs, tab) ? tab : 'home';
    for (const page of content.querySelectorAll('[data-member-page]')) page.hidden = page.dataset.memberPage !== activeTab;
    for (const button of content.querySelectorAll('[data-member-tab]')) {
      button.setAttribute('aria-pressed', String(button.dataset.memberTab === activeTab));
    }
    const host = content.querySelector('[data-history="' + activeTab + '"]');
    if (host) records.startHistory(host, selectedGuildId);
    if (activeTab !== 'community' && activeTab !== 'planning' || deepLinkFocused) {
      const url = new URL(location.href);
      if (url.searchParams.has('planning') && activeTab !== 'planning') url.searchParams.delete('planning');
      if (url.searchParams.has('recruitment') && activeTab !== 'community') url.searchParams.delete('recruitment');
      history.replaceState(history.state, '', url);
    }
    rememberSelection();
  }

  function renderGuild(item) {
    const line = item.payroll.line;
    const { current, confirmed, conflicts } = schedule(item);
    const next = confirmed[0] || current[0];
    const quiet = item.preferences.quietHours;
    const notifications = item.notifications || [];
    const digests = item.digestHistory || [];
    const preferences = [
      ['serviceEnabled', 'Services', 'Début, fin et rappel de service'],
      ['payrollEnabled', 'Salaire', 'Relevé et versement de la semaine'],
      ['dossierEnabled', 'Tickets', 'Réponse et changement de statut'],
      ['moderationEnabled', 'Modération', 'Avertissement et décision du staff']
    ];
    return `
      <section class="dashboard-panel member-guild-panel" data-member-guild-id="${escapeHtml(item.guild.id)}">
        <div class="member-guild-heading">
          <div class="member-server-identity">${guildIcon(item.guild)}<div><p class="eyebrow">Serveur Discord</p><h2 data-i18n-ignore="true" dir="auto">${escapeHtml(item.guild.name)}</h2></div></div>
          <div class="member-server-actions">
            <label><input type="checkbox" data-favorite ${defaults.favorites.includes(item.guild.id) ? 'checked' : ''}>Favori</label>
            <label><input type="checkbox" data-primary ${defaults.primary === item.guild.id ? 'checked' : ''}>Par défaut</label>
            ${portal.guilds.length > 1 ? '<button class="button button-small button-ghost" type="button" data-change-member-guild>Changer de serveur</button>' : ''}
          </div>
        </div>
        <nav class="member-tabs" aria-label="Mon espace">
          ${Object.entries(tabs).map(([key, title]) => `<button type="button" data-member-tab="${key}">${title}</button>`).join('')}
        </nav>
        <section data-member-page="home">
        <div class="dashboard-metrics member-metrics">
          <article class="member-metric is-cyan"><span>Temps total</span><strong>${escapeHtml(item.service.totalTimeLabel)}</strong><small>${item.service.active ? 'Service en cours' : 'Hors service'}</small></article>
          <article class="member-metric is-mint"><span>Sessions</span><strong>${escapeHtml(item.service.sessionCount)}</strong><small>${Number(item.service.sessionCount) === 1 ? 'Session enregistrée' : 'Sessions enregistrées'}</small></article>
          <article class="member-metric is-violet"><span>Salaire de la semaine</span><strong>${line ? escapeHtml(line.amountLabel) : 'Aucun'}</strong><small>${line ? (line.paid ? 'Salaire versé' : 'Salaire à verser') : 'Aucun salaire enregistré'}</small></article>
          <article class="member-metric is-pink"><span>Avertissements actifs</span><strong>${escapeHtml(item.warnings.activeCount)}</strong><small>${Number(item.warnings.activeCount) ? `Expiration après ${escapeHtml(item.warnings.expirationDays)} jours` : 'Aucun avertissement actif'}</small></article>
        </div>
        <div class="member-detail-columns">
          <div class="member-detail-column">
            <article class="member-card"><header class="member-section-heading"><h3>Prochain événement</h3><button type="button" data-open-planning class="button button-small button-ghost">Planning</button></header>
              ${next ? `<div class="member-next"><strong data-i18n-ignore>${escapeHtml(next.title)}</strong><small>${escapeHtml(formatDate(next.startsAt))} · <span>${next === confirmed[0] ? 'Participation confirmée' : 'À venir'}</span></small>
                ${conflicts.get(next.id) ? '<small class="record-conflict">Conflit horaire</small>' : ''}</div>` : emptyMemberState('Aucun créneau à venir.')}
            </article>
            <article class="member-card"><header class="member-section-heading"><div><span>Modération</span><h3>Mon registre disciplinaire</h3></div><strong>${escapeHtml(item.warnings.items.length)}</strong></header>${warningList(item.warnings, item.appeals, item.guild.id)}</article>
            <article class="member-card"><header class="member-section-heading"><div><span>Discord</span><h3>Résumés reçus</h3></div><strong>${escapeHtml(digests.length)}</strong></header>${digestHistory(digests)}</article>
          </div>
          <div class="member-detail-column">
            <article class="member-card"><header class="member-section-heading"><div><span>Suivi</span><h3>Mes notifications</h3></div><strong>${escapeHtml(notifications.length)}</strong></header>${notificationList(notifications)}</article>
            <article class="member-card member-preferences-card"><header class="member-section-heading"><div><span>Préférences</span><h3>Mes alertes</h3></div></header><form data-preferences data-guild-id="${escapeHtml(item.guild.id)}" class="member-preferences">
              <div class="member-preference-grid">${preferences.map(([key, label, detail]) => `<label class="member-preference-toggle"><input type="checkbox" name="${key}" ${item.preferences[key] ? 'checked' : ''}><span class="member-switch" aria-hidden="true"></span><span class="member-preference-copy"><strong>${label}</strong><small>${detail}</small></span></label>`).join('')}</div>
              <label class="member-digest-setting"><span><strong>Résumé privé Discord</strong><small>Reçois un récapitulatif directement en message privé.</small></span><select name="digestFrequency"><option value="none" ${item.preferences.digestFrequency === 'none' ? 'selected' : ''}>Désactivé</option><option value="daily" ${item.preferences.digestFrequency === 'daily' ? 'selected' : ''}>Chaque jour</option><option value="weekly" ${item.preferences.digestFrequency === 'weekly' ? 'selected' : ''}>Chaque semaine</option></select></label>
              <fieldset class="quiet-fields">
                <legend>Heures calmes</legend>
                <label><input type="checkbox" name="quiet" ${quiet ? 'checked' : ''}>Suspendre les alertes et les résumés privés</label>
                <div ${quiet ? '' : 'hidden'}>
                  <label>De<input type="time" name="quietStart" value="${escapeHtml(quiet?.start || '22:00')}" required></label>
                  <label>À<input type="time" name="quietEnd" value="${escapeHtml(quiet?.end || '08:00')}" required></label>
                  <small>${escapeHtml(Intl.DateTimeFormat().resolvedOptions().timeZone)}</small>
                </div>
              </fieldset>
              <button class="button member-preferences-save" type="submit">Enregistrer mes préférences</button>
            </form></article>
          </div>
        </div>
        </section>
        ${['services', 'salaries', 'tickets'].map(kind => `<section data-member-page="${kind}" hidden>${records.historyPanel(kind)}</section>`).join('')}
        ${memberCommunityPanel(item)}
      </section>
    `;
  }

  function memberPrivacyPanel(guilds, privacyRequests) {
    const options = [...guilds].sort((a, b) => a.guild.name.localeCompare(b.guild.name))
      .map(({ guild }) => `<option value="${escapeHtml(guild.id)}" data-i18n-ignore="true"
          ${guild.id === selectedGuildId ? 'selected' : ''}>${escapeHtml(guild.name)}</option>`).join('');
    return `
      <section class="dashboard-panel member-guild-panel">
        <div class="member-detail-grid">
          <article class="inline-form member-export">
            <h3>Copie de mes données</h3>
            <label>
              <span>Données à télécharger</span>
              <select data-member-export-scope>
                <option value="">Toutes mes données (compte et serveurs)</option>
                ${options}
              </select>
            </label>
            ${records.exportControls()}
            <div class="split-actions">
              <a class="button button-small" data-member-export="pdf">Télécharger le rapport PDF</a>
              <a class="button button-small button-ghost" data-member-export="json">Format technique JSON</a>
            </div>
          </article>
          <article class="inline-form">
            <h3>Demande de suppression</h3>
            <p class="muted">Cette demande concerne l’ensemble de tes données, quel que soit le serveur choisi pour la copie.</p>
            <form data-member-delete>
              <label><span>Motif facultatif</span><textarea name="reason" maxlength="1000" placeholder="Précise les éléments concernés si nécessaire."></textarea></label>
              <button class="button button-small button-ghost" type="submit">Envoyer la demande</button>
            </form>
            ${privacyRequests.length ? `<div class="member-list">${privacyRequests.map(item => `<article><span>${escapeHtml(item.requestKey)}</span><strong>${escapeHtml(item.status === 'pending' ? 'En cours de contrôle' : item.status)}</strong><small>${escapeHtml(formatDate(item.createdAt))}</small></article>`).join('')}</div>` : ''}
          </article>
        </div>
      </section>`;
  }

  function bindRegister(selected) {
    const id = selected.guild.id;
    content.querySelectorAll('[data-member-tab]').forEach(button => {
      button.addEventListener('click', () => activateTab(button.dataset.memberTab));
    });
    content.querySelector('[data-open-planning]').addEventListener('click', () => activateTab('planning'));
    content.querySelector('[data-favorite]').addEventListener('change', event => {
      defaults.favorites = defaults.favorites.filter(item => item !== id);
      if (event.target.checked) defaults.favorites.push(id);
      storeLocal('defaults', defaults);
    });
    content.querySelector('[data-primary]').addEventListener('change', event => {
      defaults.primary = event.target.checked ? id : null;
      storeLocal('defaults', defaults);
    });
    content.querySelectorAll('[data-read-index]').forEach(button => button.addEventListener('click', () => {
      const key = 'seen:' + id;
      const seen = localValue(key, []);
      seen.push(notificationKey(selected.notifications[button.dataset.readIndex]));
      storeLocal(key, seen.slice(-100));
      button.disabled = true;
      button.textContent = 'Lu';
      button.closest('article').dataset.read = 'true';
    }));
    const filter = content.querySelector('[data-shift-filter]');
    const filterShifts = () => {
      const rows = [...content.querySelectorAll('[data-member-shift]')];
      for (const row of rows) {
        row.hidden = filter.value !== 'all' && (row.dataset.upcoming !== 'true'
          || (filter.value === 'confirmed' && row.dataset.confirmed !== 'true'));
      }
      content.querySelector('[data-no-shifts]').hidden = !rows.length || rows.some(row => !row.hidden);
    };
    filter.addEventListener('change', filterShifts);
    filterShifts();
    activateTab(activeTab);
  }

  function render() {
    const guilds = portal?.guilds || [];
    const selected = guilds.find(item => item.guild.id === selectedGuildId && item.service);
    picker.hidden = true;
    if (!selected && guilds.length) showPicker();
    else choices.replaceChildren();
    const empty = '<div class="empty-state"><img src="assets/noctigarde-icon.png" alt=""><h2>Aucun registre disponible</h2><p>Ton compte Discord n’est membre d’aucun serveur où Noctigarde est installé.</p></div>';
    const privacy = memberPrivacyPanel(guilds, portal.privacyRequests || []);
    content.innerHTML = selected
      ? renderGuild(selected) + `<section class="member-privacy" data-member-page="data" hidden>${privacy}</section>`
      : (guilds.length ? '' : empty) + `<details class="member-privacy" ${activeTab === 'data' ? 'open' : ''}><summary>Tes données Noctigarde</summary>${privacy}</details>`;
    records.bindExport(content.querySelector('.member-export'));
    if (selected) bindRegister(selected);
    content.querySelector('[data-change-member-guild]')?.addEventListener('click', () => {
      ++requestId;
      content.querySelector('[data-member-guild-id]').hidden = true;
      content.querySelector('[data-member-page=data]').hidden = true;
      showPicker();
      (search.hidden ? choices.querySelector('[aria-current="true"]') : search)?.focus();
    });
    focusRequestedSection();
    if (selected?.community?.planning?.access) {
      const { guild, community } = selected;
      const host = content.querySelector(`[data-member-guild-id="${guild.id}"] [data-member-planning]`);
      NoctigardePlanning.bindMember(host, community.planning, async (action, data, button) => {
        if (button.disabled || !button.isConnected) return;
        button.disabled = true;
        try {
          const payload = await api('/api/me/community', { method: 'POST', body: JSON.stringify({ ...data, action, guildId: guild.id }) });
          if (!button.isConnected || !picker.hidden) return;
          await loadGuild(guild.id, { refresh: true, response: payload });
          toast(payload.result.message);
        } catch (error) { toast(error.message, 'error'); }
        finally { button.disabled = false; }
      });
    }
    document.querySelectorAll('[data-preferences]').forEach(form => {
      const quiet = form.elements.quiet;
      const fields = form.querySelector('.quiet-fields div');
      function toggleQuiet() {
        fields.hidden = !quiet.checked;
        fields.querySelectorAll('input').forEach(input => { input.disabled = !quiet.checked; });
      }
      quiet.addEventListener('change', toggleQuiet);
      toggleQuiet();
      form.addEventListener('submit', async event => {
        event.preventDefault();
        const button = form.querySelector('button');
        button.disabled = true;
        const body = { guildId: form.dataset.guildId };
        form.querySelectorAll('.member-preference-toggle input').forEach(input => { body[input.name] = input.checked; });
        body.quietHours = quiet.checked ? { start: form.elements.quietStart.value, end: form.elements.quietEnd.value,
          zone: Intl.DateTimeFormat().resolvedOptions().timeZone } : null;
        body.digestFrequency = form.elements.digestFrequency?.value || 'none';
        try {
          const payload = await api('/api/me/preferences', { method: 'POST', body: JSON.stringify(body) });
          const guild = portal.guilds.find(candidate => candidate.guild.id === form.dataset.guildId);
          if (guild) guild.preferences = payload.preferences;
          toast('Préférences enregistrées.');
        } catch (error) { toast(error.message, 'error'); }
        finally { button.disabled = false; }
      });
    });
    document.querySelectorAll('[data-appeal]').forEach(form => {
      form.addEventListener('submit', async event => {
        event.preventDefault();
        const button = form.querySelector('button');
        button.disabled = true;
        try {
          await api('/api/me/appeals', { method: 'POST', body: JSON.stringify({ guildId: form.dataset.guildId, caseId: form.dataset.caseId, statement: form.elements.statement.value }) });
          if (form.isConnected && picker.hidden) await loadGuild(form.dataset.guildId, { refresh: true });
          toast('Demande de révision transmise.');
        } catch (error) { toast(error.message, 'error'); }
        finally { button.disabled = false; }
      });
    });
    document.querySelectorAll('[data-community-action]').forEach(form => {
      form.addEventListener('submit', async event => {
        event.preventDefault();
        const button = form.querySelector('button[type="submit"]');
        button.disabled = true;
        const action = form.dataset.communityAction;
        const body = { action, guildId: form.dataset.guildId };
        if (action === 'apply') {
          body.formId = form.dataset.formId;
          body.answers = Array.from(form.querySelectorAll('[data-recruitment-answer]')).map(input => ({ answer: input.value }));
        } else {
          new FormData(form).forEach((value, key) => { body[key] = value; });
          for (const key of ['startsAt', 'endsAt']) {
            if (body[key]) body[key] = new Date(body[key]).toISOString();
          }
        }
        try {
          const payload = await api('/api/me/community', { method: 'POST', body: JSON.stringify(body) });
          if (!form.isConnected || !picker.hidden) return;
          await loadGuild(body.guildId, { refresh: true, response: payload });
          toast('Ton espace a été mis à jour.');
        } catch (error) { toast(error.message, 'error'); }
        finally { button.disabled = false; }
      });
    });
    document.querySelectorAll('[data-community-click]').forEach(button => {
      button.addEventListener('click', async () => {
        button.disabled = true;
        const body = {
          action: button.dataset.communityClick,
          guildId: button.dataset.guildId,
          applicationId: button.dataset.applicationId,
          shiftId: button.dataset.shiftId,
          absenceId: button.dataset.absenceId,
          suggestionId: button.dataset.suggestionId,
          status: button.dataset.status,
          value: button.dataset.value
        };
        try {
          const payload = await api('/api/me/community', { method: 'POST', body: JSON.stringify(body) });
          if (!button.isConnected || !picker.hidden) return;
          await loadGuild(body.guildId, { refresh: true, response: payload });
          if (payload.result?.syncFailed) {
            toast(document.documentElement.lang === 'en'
              ? 'Saved. Ask staff to sync the event again.'
              : 'Choix enregistré. Demande au staff de synchroniser le créneau.', 'error');
          } else toast('Choix enregistré.');
        } catch (error) { toast(error.message, 'error'); }
        finally { button.disabled = false; }
      });
    });
    document.querySelector('[data-member-delete]')?.addEventListener('submit', async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const button = form.querySelector('button');
      button.disabled = true;
      try {
        await api('/api/me/privacy/request-delete', { method: 'POST', body: JSON.stringify({ reason: form.elements.reason.value }) });
        portal.privacyRequests = (await api('/api/me/portal')).portal.privacyRequests;
        if (!form.isConnected) return;
        activeTab = 'data';
        render();
        toast('Demande de suppression enregistrée.');
      } catch (error) { toast(error.message, 'error'); }
      finally { button.disabled = false; }
    });
  }

  function focusRequestedSection() {
    if (deepLinkFocused || !requestedGuildId) return;
    const guildPanel = document.querySelector(`[data-member-guild-id="${requestedGuildId}"]`);
    if (!guildPanel) return;

    const recruitment = requestedRecruitmentId
      ? guildPanel.querySelector(`[data-recruitment-form-id="${requestedRecruitmentId}"]`)
      : null;
    const planning = pageParams.get('planning') === '1' && guildPanel.querySelector('[data-member-planning]');
    const target = recruitment || planning || guildPanel;
    if (recruitment) recruitment.open = true;
    target.classList.add('is-deep-linked');
    deepLinkFocused = true;
    window.requestAnimationFrame(() => target.scrollIntoView({ behavior: 'smooth', block: recruitment ? 'center' : 'start' }));
  }

  async function init() {
    try {
      const session = await api('/api/session');
      csrfToken = session.csrfToken;
      userId = session.user.id;
      const saved = history.state?.memberView;
      const stored = localValue('defaults', {});
      defaults = { primary: stored.primary, favorites: Array.isArray(stored.favorites) ? stored.favorites : [] };
      userCard.innerHTML = `<strong>${escapeHtml(session.user.globalName || session.user.username)}</strong><small>Compte Discord vérifié</small><button class="button button-small button-ghost" type="button" data-enable-browser-notifications>Activer les notifications</button>`;
      portal = (await api('/api/me/portal')).portal;
      portal.directoryOnly = portal.guilds.every(item => !item.service);
      const accessible = id => portal.guilds.some(item => item.guild.id === id);
      const previous = saved?.userId === userId ? saved : null;
      const id = [requestedGuildId, previous?.guildId, defaults.primary].find(accessible)
        || (portal.guilds.length === 1 ? portal.guilds[0].guild.id : null);
      activeTab = id && id === requestedGuildId && requestedRecruitmentId ? 'community'
        : id && id === requestedGuildId && pageParams.get('planning') === '1' ? 'planning'
        : previous?.guildId === id ? previous.tab : 'home';
      if (id) await loadGuild(id);
      else render();
      attachNotificationControl();
    } catch (error) {
      if (error.status === 401) {
        const loginUrl = new URL('/auth/login', window.location.origin);
        loginUrl.searchParams.set('lang', document.documentElement.lang === 'en' ? 'en' : 'fr');
        loginUrl.searchParams.set('return_to', `${window.location.pathname}${window.location.search}${window.location.hash}`);
        window.location.replace(loginUrl.toString());
        return;
      }
      content.innerHTML = `<div class="empty-state"><img src="assets/noctigarde-icon.png" alt=""><h2>Espace momentanément indisponible</h2><p>${escapeHtml(error.message || 'Le registre personnel n’a pas pu être chargé.')}</p><button class="button" type="button" data-retry-member>Réessayer</button></div>`;
      document.querySelector('[data-retry-member]')?.addEventListener('click', () => window.location.reload());
    }
  }

  init();
})();
