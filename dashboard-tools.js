'use strict';

(() => {
  let context = null;
  let security = { passkeys: [], sessions: [], passkeyVerified: false };
  let searchTimer = null;

  const escapeHtml = (value) => String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  const bridge = () => window.NoctigardeDashboardBridge;
  const request = (path, options) => {
    const client = bridge()?.request;
    if (typeof client !== 'function') {
      return Promise.reject(new Error('Les outils du serveur sont encore en cours de chargement.'));
    }
    return client(path, options);
  };
  const encodeBase64Url = (buffer) => {
    const bytes = new Uint8Array(buffer);
    let value = '';
    bytes.forEach(byte => { value += String.fromCharCode(byte); });
    return btoa(value).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  };
  const decodeBase64Url = (value) => {
    const base64 = String(value).replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
    const binary = atob(base64);
    return Uint8Array.from(binary, character => character.charCodeAt(0));
  };
  const credentialJson = (credential) => ({
    id: credential.id,
    rawId: encodeBase64Url(credential.rawId),
    type: credential.type,
    authenticatorAttachment: credential.authenticatorAttachment,
    clientExtensionResults: credential.getClientExtensionResults(),
    response: typeof credential.response.getTransports === 'function' ? {
      clientDataJSON: encodeBase64Url(credential.response.clientDataJSON),
      attestationObject: encodeBase64Url(credential.response.attestationObject),
      transports: credential.response.getTransports?.() || []
    } : {
      clientDataJSON: encodeBase64Url(credential.response.clientDataJSON),
      authenticatorData: encodeBase64Url(credential.response.authenticatorData),
      signature: encodeBase64Url(credential.response.signature),
      userHandle: credential.response.userHandle ? encodeBase64Url(credential.response.userHandle) : null
    }
  });

  function toast(message, type = 'success') {
    if (!message) return;
    const stack = document.querySelector('[data-toasts]');
    if (!stack) return;
    const item = document.createElement('div');
    item.className = `toast ${type === 'error' ? 'is-error' : ''}`;
    item.textContent = message;
    stack.append(item);
    window.setTimeout(() => item.remove(), 4500);
  }

  function formatDate(value) {
    if (!value) return 'Jamais';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? 'Inconnue' : new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' }).format(date);
  }

  function formatDevice(value) {
    const raw = String(value || '').trim();
    if (!raw) return 'Appareil inconnu';

    const browserMatchers = [
      ['Edge', /Edg\/(\d+)/i],
      ['Opera', /OPR\/(\d+)/i],
      ['Firefox', /Firefox\/(\d+)/i],
      ['Chrome', /Chrome\/(\d+)/i],
      ['Safari', /Version\/(\d+).+Safari/i]
    ];
    const osMatchers = [
      ['Windows', /Windows NT/i],
      ['Android', /Android/i],
      ['iPhone', /iPhone/i],
      ['iPad', /iPad/i],
      ['macOS', /Macintosh|Mac OS X/i],
      ['Linux', /Linux/i]
    ];
    const browser = browserMatchers.find(([, pattern]) => pattern.test(raw));
    const browserMatch = browser?.[1].exec(raw);
    const os = osMatchers.find(([, pattern]) => pattern.test(raw));

    if (!browser && !os) return raw.length > 72 ? `${raw.slice(0, 69)}...` : raw;
    return [browser ? `${browser[0]}${browserMatch?.[1] ? ` ${browserMatch[1]}` : ''}` : 'Navigateur', os?.[0] || 'Appareil'].join(' · ');
  }

  function renderSearchResults(root, results) {
    const host = root.querySelector('[data-workspace-search-results]');
    if (!host) return;
    host.hidden = false;
    host.innerHTML = results.length ? results.map(item => `
      <button type="button" data-workspace-search-type="${escapeHtml(item.type)}" data-workspace-search-id="${escapeHtml(item.id)}">
        <span>${escapeHtml(item.type)}</span><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.detail)}</small>
      </button>
    `).join('') : '<p>Aucun résultat dans ce serveur.</p>';
  }

  function renderTemplates() {
    const templates = context?.state?.workspaceTools?.templates || [];
    return templates.map(template => `
      <article class="workspace-template">
        <div><strong>${escapeHtml(template.name)}</strong><small>${template.changes.length} changement(s) détecté(s)</small></div>
        ${template.unresolved.length ? `<p>${template.unresolved.map(escapeHtml).join(' · ')}</p>` : '<p>Les rôles et salons utiles ont été reconnus.</p>'}
        <button type="button" class="button button-small button-ghost" data-apply-template="${escapeHtml(template.id)}">Prévisualiser</button>
      </article>
    `).join('') || '<p class="muted">Aucun modèle disponible.</p>';
  }

  function renderHistory() {
    const history = context?.state?.workspaceTools?.configurationHistory || [];
    return history.slice(0, 8).map(item => `
      <article class="workspace-history-row">
        <div><strong>${escapeHtml(item.action)}</strong><small>${escapeHtml(formatDate(item.createdAt))}</small></div>
        <button type="button" class="button button-small button-ghost" data-restore-config="${item.id}">Restaurer l’état précédent</button>
      </article>
    `).join('') || '<p class="muted">L’historique commencera au prochain changement.</p>';
  }

  function renderSecurity() {
    const passkeys = security.passkeys || [];
    const sessions = security.sessions || [];
    return `
      <div class="workspace-security-grid">
        <section>
          <div class="workspace-section-heading"><div><strong>Passkeys</strong><small>Empreinte, visage, code appareil ou clé physique</small></div><button type="button" class="button button-small" data-add-passkey>Ajouter</button></div>
          ${passkeys.map(item => `<div class="workspace-history-row"><div><strong>${escapeHtml(item.name)}</strong><small>Dernière utilisation : ${escapeHtml(formatDate(item.lastUsedAt))}</small></div><button type="button" class="button button-small button-ghost" data-delete-passkey="${escapeHtml(item.id)}">Retirer</button></div>`).join('') || '<p class="muted">Aucune passkey enregistrée.</p>'}
        </section>
        <section>
          <div class="workspace-section-heading"><div><strong>Sessions actives</strong><small>${sessions.length} appareil(s) connecté(s)</small></div><button type="button" class="button button-small button-ghost" data-revoke-other-sessions>Fermer les autres</button></div>
          ${sessions.map(item => `<div class="workspace-history-row"><div><strong>${item.current ? 'Session actuelle' : 'Autre appareil'}</strong><small title="${escapeHtml(item.device)}">${escapeHtml(formatDevice(item.device))} · ${escapeHtml(formatDate(item.createdAt))}</small></div>${item.current ? '<span class="status-badge is-ready">Ici</span>' : `<button type="button" class="button button-small button-ghost" data-revoke-session="${escapeHtml(item.id)}">Fermer</button>`}</div>`).join('')}
        </section>
      </div>
    `;
  }

  function renderGeneratedLink(kind, url) {
    const host = document.querySelector(`[data-workspace-generated-link="${kind}"]`);
    if (!host) return;
    const label = kind === 'calendar' ? 'Lien du planning partagé' : 'Lien du diagnostic support';
    const isCalendar = kind === 'calendar';
    const openLabel = isCalendar ? 'Ouvrir le planning' : 'Ouvrir';
    host.hidden = false;
    host.innerHTML = `
      <label><span>${label}</span><input type="text" value="${escapeHtml(url)}" readonly data-generated-link></label>
      <div class="workspace-link-actions">
        <button class="button button-small" type="button" data-copy-generated>Copier le lien</button>
        <a class="button button-small button-ghost" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${openLabel}</a>
      </div>
      ${isCalendar ? '<small class="workspace-link-help">Une page simple, toujours à jour et accessible sur téléphone ou ordinateur.</small>' : ''}
    `;
    host.querySelector('[data-generated-link]')?.select();
  }

  async function copyText(value) {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(value);
        return true;
      } catch {}
    }
    const field = document.createElement('textarea');
    field.value = value;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.opacity = '0';
    document.body.append(field);
    field.select();
    const copied = document.execCommand('copy');
    field.remove();
    return copied;
  }

  function selectWorkspaceView(root, view) {
    root.querySelectorAll('[data-workspace-view]').forEach(button => {
      const active = button.dataset.workspaceView === view;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
    });
    root.querySelectorAll('[data-workspace-view-panel]').forEach(panel => {
      panel.hidden = panel.dataset.workspaceViewPanel !== view;
    });
    const body = root.querySelector('.workspace-dialog-body');
    if (body) body.scrollTop = 0;
  }

  function addToolShortcut(host, view, label) {
    if (!host) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button button-small button-ghost workspace-shortcut';
    button.dataset.openWorkspaceTools = view;
    button.setAttribute('aria-haspopup', 'dialog');
    button.textContent = label;
    if (!view) {
      button.setAttribute('aria-label', 'Outils du serveur');
      host.prepend(button);
    } else {
      host.append(button);
    }
  }

  function renderTools() {
    const stage = document.querySelector('.dashboard-tab-stage');
    document.querySelector('[data-workspace-tools]')?.remove();
    document.querySelectorAll('.workspace-shortcut').forEach(button => button.remove());
    if (!stage || !context?.guildId || (!context?.state?.viewerAccess?.canManageGuild && !context?.state?.siteAccess?.canViewSitePanel)) return;
    const panel = document.createElement('section');
    panel.className = 'workspace-tools';
    panel.dataset.workspaceTools = '';
    const planningShifts = context.state?.community?.planning?.shifts || [];
    const googleSheet = context.state?.community?.planning?.googleSheet || {};
    const googleSheetActions = googleSheet.linked
      ? `<a class="button button-small" href="${escapeHtml(googleSheet.url)}" target="_blank" rel="noopener noreferrer">Ouvrir la feuille liée</a><button class="button button-small button-ghost" type="button" data-planning-sheets-sync>Synchroniser</button><button class="button button-small button-ghost" type="button" data-planning-sheets-unlink>Délier</button><button class="button button-small button-danger" type="button" data-planning-sheets-disconnect>Supprimer et déconnecter</button>`
      : (googleSheet.configured
        ? '<button class="button button-small" type="button" data-planning-sheets-connect>Lier Google Sheets</button>'
        : '<button class="button button-small button-ghost" type="button" disabled>Configuration Google requise</button>');
    const planningAction = `<div class="workspace-inline-actions">${googleSheetActions}</div>`;
    panel.innerHTML = `
      <div class="workspace-commandbar">
        <label class="workspace-search"><span class="visually-hidden">Rechercher un membre, rôle, ticket ou réglage</span><input type="search" data-workspace-search placeholder="Rechercher dans ce serveur"></label>
      </div>
      <div class="workspace-search-results" data-workspace-search-results hidden></div>
      <dialog class="workspace-dialog" data-workspace-dialog aria-labelledby="workspace-title">
        <div class="workspace-dialog-shell">
          <header class="workspace-dialog-header">
            <h2 id="workspace-title">Outils du serveur</h2>
            <button class="workspace-dialog-close" type="button" data-close-workspace-tools aria-label="Fermer">×</button>
          </header>
          <nav class="workspace-view-tabs" role="tablist" aria-label="Outils du serveur">
            <button type="button" role="tab" aria-selected="true" class="is-active" data-workspace-view="configuration">Modèles et historique</button>
            <button type="button" role="tab" aria-selected="false" data-workspace-view="access">Accès et diagnostic</button>
            <button type="button" role="tab" aria-selected="false" data-workspace-view="planning">Partage du planning</button>
            <button type="button" role="tab" aria-selected="false" data-workspace-view="security">Sécurité du compte</button>
          </nav>
          <div class="workspace-dialog-body">
            <div class="workspace-view-panel" data-workspace-view-panel="configuration">
              <div class="workspace-tool-grid">
                <section><h3>Modèles de serveur</h3><p>Prévisualise les changements avant de les appliquer.</p><div class="workspace-stack">${renderTemplates()}</div></section>
                <section><h3>Historique</h3><p>Retrouve et restaure les dernières configurations.</p><div class="workspace-stack">${renderHistory()}</div></section>
              </div>
            </div>
            <div class="workspace-view-panel" data-workspace-view-panel="access" hidden>
              <div class="workspace-tool-grid">
                <section>
                  <h3>Simuler un accès</h3><p>Vérifie pourquoi un membre ou un rôle peut utiliser une action.</p>
                  <form data-permission-simulator class="workspace-simulator">
                    <select name="targetType"><option value="member">Membre</option><option value="role">Rôle</option></select>
                    <input name="targetId" required pattern="\\d{17,20}" placeholder="ID Discord">
                    <select name="capability"><option value="service">Services</option><option value="tickets">Tickets</option><option value="moderation">Modération</option><option value="timeout">Timeout</option><option value="kick">Exclusion</option><option value="ban">Bannissement</option><option value="configuration">Configuration</option></select>
                    <button class="button button-small" type="submit">Vérifier</button>
                  </form><div data-permission-result></div>
                </section>
                <section><h3>Diagnostic support</h3><p>Un état technique sans message privé ni donnée sensible.</p><button class="button button-small button-ghost" type="button" data-support-report>Créer le diagnostic</button></section>
              </div>
              <div class="workspace-generated-link" data-workspace-generated-link="support" hidden></div>
            </div>
            <div class="workspace-view-panel" data-workspace-view-panel="planning" hidden>
              <div class="workspace-action-list">
                <article><div><strong>Planning Google Sheets</strong><small>${googleSheet.linked ? (googleSheet.lastError ? 'La dernière synchronisation a échoué. Tu peux la relancer.' : 'Une seule feuille liée à ce serveur, mise à jour après chaque changement.') : (planningShifts.length ? `${planningShifts.length} créneau(x) prêt(s) à synchroniser dans une feuille unique.` : 'Lie une feuille maintenant : elle restera prête pour les prochains créneaux.')}</small></div>${planningAction}</article>
              <article><div><strong>Planning partagé</strong><small>Un lien simple à ouvrir, toujours à jour et sans fichier à télécharger.</small></div><button class="button button-small button-ghost" type="button" data-calendar-link>Créer le planning</button></article>
              </div>
              <div class="workspace-generated-link" data-workspace-generated-link="calendar" hidden></div>
            </div>
            <div class="workspace-view-panel" data-workspace-view-panel="security" hidden>
              <div data-security-content>${renderSecurity()}</div>
            </div>
          </div>
        </div>
      </dialog>
    `;
    const controlPanel = document.querySelector('.dashboard-control-panel');
    if (controlPanel) controlPanel.append(panel);
    else stage.before(panel);
    addToolShortcut(controlPanel?.querySelector('.control-status') || panel, '', 'Outils');
    addToolShortcut(stage.querySelector('.config-hub > .panel-heading'), 'configuration', 'Modèles et historique');
    addToolShortcut(stage.querySelector('.community-planning .community-section-heading'), 'planning', 'Partager le planning');
    addToolShortcut(stage.querySelector('.diagnostics-panel .panel-mini-heading > div'), 'access', 'Accès et diagnostic');
    bindTools(panel);
  }

  async function updateSecurity(action, payload = {}) {
    const response = await request('/api/me/security', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action, ...payload })
    });
    security = response.security || security;
    const host = document.querySelector('[data-security-content]');
    if (host) { host.innerHTML = renderSecurity(); bindTools(document.querySelector('[data-workspace-tools]')); }
    return response.result;
  }

  async function registerPasskey() {
    if (!window.PublicKeyCredential) throw new Error('Ce navigateur ne prend pas en charge les passkeys.');
    const name = window.prompt('Nom de cette passkey', 'Mon appareil') || 'Mon appareil';
    const options = await updateSecurity('passkey-register-options');
    options.challenge = decodeBase64Url(options.challenge);
    options.user.id = decodeBase64Url(options.user.id);
    options.excludeCredentials = (options.excludeCredentials || []).map(item => ({ ...item, id: decodeBase64Url(item.id) }));
    const credential = await navigator.credentials.create({ publicKey: options });
    await updateSecurity('passkey-register-finish', { name, response: credentialJson(credential) });
    toast('Passkey ajoutée et vérifiée.');
  }

  function bindTools(root) {
    if (!root || root.dataset.bound === 'true') return;
    root.dataset.bound = 'true';
    const tabs = [...root.querySelectorAll('[data-workspace-view]')];
    tabs.forEach(tab => {
      const view = tab.dataset.workspaceView;
      const panel = root.querySelector(`[data-workspace-view-panel="${view}"]`);
      tab.id = 'workspace-tab-' + view;
      panel.id = 'workspace-panel-' + view;
      tab.setAttribute('aria-controls', panel.id);
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', tab.id);
    });
    root.querySelector('.workspace-view-tabs').addEventListener('keydown', event => {
      const index = tabs.indexOf(event.target);
      if (index < 0) return;
      const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      const tab = tabs[(next + tabs.length) % tabs.length];
      selectWorkspaceView(root, tab.dataset.workspaceView);
      tab.focus();
    });
    let searchRevision = 0;
    root.querySelector('[data-workspace-search]')?.addEventListener('input', event => {
      const revision = ++searchRevision;
      const current = () => revision === searchRevision && root.isConnected;
      window.clearTimeout(searchTimer);
      const query = event.target.value.trim();
      const host = root.querySelector('[data-workspace-search-results]');
      host.hidden = true;
      host.replaceChildren();
      if (query.length < 2) return;
      searchTimer = window.setTimeout(async () => {
        if (!current()) return;
        try {
          const payload = await request(`/api/guilds/${context.guildId}/search?q=${encodeURIComponent(query)}`);
          if (current()) renderSearchResults(root, payload.results || []);
        } catch (error) { if (current()) toast(error.message, 'error'); }
      }, 250);
    });
    root.addEventListener('click', async event => {
      if (event.target.closest('[data-close-workspace-tools]')) {
        const dialog = root.querySelector('[data-workspace-dialog]');
        if (typeof dialog?.close === 'function') dialog.close();
        else dialog?.removeAttribute('open');
        return;
      }
      const viewButton = event.target.closest('[data-workspace-view]');
      if (viewButton) {
        selectWorkspaceView(root, viewButton.dataset.workspaceView);
        return;
      }
      if (event.target.closest('[data-go-planning]')) {
        const dialog = root.querySelector('[data-workspace-dialog]');
        if (typeof dialog?.close === 'function') dialog.close();
        else dialog?.removeAttribute('open');
        document.querySelector('[data-dashboard-tab="community"]')?.click();
        window.requestAnimationFrame(() => document.querySelector('[data-dashboard-subtab="planning"]')?.click());
        return;
      }
      if (event.target.closest('[data-planning-sheets-connect]')) {
        const payload = await bridge().request(`/api/guilds/${context.guildId}/google-sheets/connect`, { method: 'POST', body: '{}' });
        window.location.assign(payload.authorizationUrl);
        return;
      }
      if (event.target.closest('[data-planning-sheets-sync]')) {
        const button = event.target.closest('[data-planning-sheets-sync]');
        const label = button.textContent;
        button.disabled = true;
        try {
          await bridge().request(`/api/guilds/${context.guildId}/google-sheets/sync`, { method: 'POST', body: '{}' });
          button.textContent = 'Synchronisé';
          await bridge().refresh?.();
        } catch (error) {
          button.disabled = false;
          button.textContent = label;
          throw error;
        }
        return;
      }
      if (event.target.closest('[data-planning-sheets-unlink]')) {
        if (!window.confirm('Délier cette feuille ? Elle restera dans Google Drive, mais Noctigarde ne pourra plus la mettre à jour.')) return;
        const payload = await bridge().request(`/api/guilds/${context.guildId}/google-sheets/unlink`, { method: 'POST', body: '{}' });
        await bridge().refresh?.();
        toast(payload.result?.remainingLinkedGuilds
          ? 'Feuille déliée. Ton accès Google reste actif pour tes autres serveurs.'
          : (payload.result?.revokeError ? 'Feuille déliée. Les données locales sont supprimées, mais Google n’a pas confirmé la révocation.' : 'Feuille déliée et accès Google retiré de Noctigarde.'),
        payload.result?.revokeError ? 'error' : 'success');
        return;
      }
      if (event.target.closest('[data-planning-sheets-disconnect]')) {
        const warning = 'Supprimer définitivement cette feuille de Google Drive et effacer les données Google conservées par Noctigarde ?\n\nSi ton compte gère encore d’autres serveurs liés, leur accès sera conservé. Cette action est irréversible.';
        if (!window.confirm(warning)) return;
        const button = event.target.closest('[data-planning-sheets-disconnect]');
        button.disabled = true;
        try {
          const payload = await bridge().request(`/api/guilds/${context.guildId}/google-sheets/disconnect`, { method: 'POST', body: '{}' });
          await bridge().refresh?.();
          toast(payload.result?.remainingLinkedGuilds
            ? 'Feuille supprimée. Ton accès Google reste actif pour tes autres serveurs.'
            : (payload.result?.revokeError ? 'Feuille supprimée. Les données locales sont effacées, mais Google n’a pas confirmé la révocation.' : 'Feuille supprimée et compte Google déconnecté de Noctigarde.'),
          payload.result?.revokeError ? 'error' : 'success');
        } catch (error) {
          button.disabled = false;
          throw error;
        }
        return;
      }
      const result = event.target.closest('[data-workspace-search-type]');
      if (result) {
        const { workspaceSearchType: type, workspaceSearchId: id } = result.dataset;
        if (type === 'channel') window.open('https://discord.com/channels/' + encodeURIComponent(context.guildId) + '/' + encodeURIComponent(id), '_blank', 'noopener,noreferrer');
        else if (type === 'role') {
          const detail = result.querySelector('small');
          detail.textContent = 'ID Discord : ' + id;
        } else {
          try { await bridge().openSearchResult(type, id); }
          catch (error) { toast(error.message, 'error'); }
        }
        return;
      }
      const templateButton = event.target.closest('[data-apply-template]');
      if (templateButton) {
        const template = context.state.workspaceTools.templates.find(item => item.id === templateButton.dataset.applyTemplate);
        const summary = template.changes.map(item => `${item.key}: ${item.before || 'vide'} → ${item.after || 'vide'}`).join('\n');
        if (!window.confirm(`Appliquer le modèle ${template.name} ?\n\n${summary}`)) return;
        try { const payload = await request(`/api/guilds/${context.guildId}/templates`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ templateId: template.id, confirmation: 'APPLIQUER' }) }); context.state = payload.state; await bridge().refresh(); toast('Modèle appliqué.'); } catch (error) { toast(error.message, 'error'); }
        return;
      }
      const restoreButton = event.target.closest('[data-restore-config]');
      if (restoreButton && window.confirm('Restaurer la configuration qui précédait ce changement ?')) {
        try { await request(`/api/guilds/${context.guildId}/configuration-history`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ historyId: Number(restoreButton.dataset.restoreConfig) }) }); await bridge().refresh(); toast('Configuration restaurée.'); } catch (error) { toast(error.message, 'error'); }
        return;
      }
      if (event.target.closest('[data-calendar-link]')) {
        const button = event.target.closest('[data-calendar-link]');
        button.disabled = true;
        try {
          const payload = await request(`/api/guilds/${context.guildId}/calendar-token`, { method: 'POST' });
          renderGeneratedLink('calendar', payload.url);
          const copied = await copyText(payload.url);
          toast(copied ? 'Planning partagé créé et lien copié.' : 'Planning partagé créé. Tu peux copier son lien ci-dessous.');
        } catch (error) { toast(error.message, 'error'); }
        finally { button.disabled = false; }
        return;
      }
      if (event.target.closest('[data-support-report]')) {
        const button = event.target.closest('[data-support-report]');
        button.disabled = true;
        try {
          const payload = await request(`/api/guilds/${context.guildId}/support-report`, { method: 'POST' });
          renderGeneratedLink('support', payload.url);
          const copied = await copyText(payload.url);
          toast(copied ? 'Diagnostic créé et lien copié.' : 'Diagnostic créé. Son lien est affiché ci-dessous.');
        } catch (error) { toast(error.message, 'error'); }
        finally { button.disabled = false; }
        return;
      }
      const copyGenerated = event.target.closest('[data-copy-generated]');
      if (copyGenerated) {
        const field = copyGenerated.closest('[data-workspace-generated-link]').querySelector('[data-generated-link]');
        const copied = field ? await copyText(field.value) : false;
        toast(copied ? 'Lien copié.' : 'Sélectionne le lien pour le copier.', copied ? 'success' : 'error');
        field?.select();
        return;
      }
      if (event.target.closest('[data-add-passkey]')) { try { await registerPasskey(); } catch (error) { toast(error.message, 'error'); } return; }
      const deletePasskey = event.target.closest('[data-delete-passkey]');
      if (deletePasskey && window.confirm('Retirer cette passkey ?')) { try { await updateSecurity('passkey-delete', { credentialId: deletePasskey.dataset.deletePasskey }); toast('Passkey retirée.'); } catch (error) { toast(error.message, 'error'); } return; }
      const revokeSession = event.target.closest('[data-revoke-session]');
      if (revokeSession) { try { await updateSecurity('session-revoke', { sessionId: revokeSession.dataset.revokeSession }); toast('Session fermée.'); } catch (error) { toast(error.message, 'error'); } return; }
      if (event.target.closest('[data-revoke-other-sessions]')) { try { await updateSecurity('sessions-revoke-others'); toast('Toutes les autres sessions sont fermées.'); } catch (error) { toast(error.message, 'error'); } }
    });
    root.querySelector('[data-permission-simulator]')?.addEventListener('submit', async event => {
      event.preventDefault();
      const body = Object.fromEntries(new FormData(event.currentTarget));
      const host = root.querySelector('[data-permission-result]');
      try {
        const payload = await request(`/api/guilds/${context.guildId}/permission-simulator`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
        host.innerHTML = `<div class="workspace-result ${payload.result.allowed ? 'is-ok' : 'is-warning'}"><strong>${payload.result.allowed ? 'Accès autorisé' : 'Accès refusé'}</strong><p>${payload.result.reasons.map(escapeHtml).join(' ')}</p></div>`;
      } catch (error) { host.innerHTML = `<div class="workspace-result is-warning"><strong>Vérification impossible</strong><p>${escapeHtml(error.message)}</p></div>`; }
    });
    root.querySelector('[data-workspace-dialog]')?.addEventListener('click', event => {
      if (event.target === event.currentTarget) event.currentTarget.close();
    });
  }

  function receiveDashboardContext(nextContext) {
    context = nextContext;
    security = nextContext?.security || security;
    renderTools();
  }

  document.addEventListener('click', event => {
    const opener = event.target.closest('[data-open-workspace-tools]');
    if (!opener) return;
    const root = document.querySelector('[data-workspace-tools]');
    const dialog = root?.querySelector('[data-workspace-dialog]');
    if (!dialog) return;
    const view = opener.dataset.openWorkspaceTools || 'configuration';
    root.querySelector('[data-workspace-search-results]').hidden = true;
    selectWorkspaceView(root, view);
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    dialog.querySelector('[aria-selected="true"]')?.focus();
  });
  document.addEventListener('noctigarde:dashboard-rendered', event => receiveDashboardContext(event.detail));
  if (window.NoctigardeDashboardContext) receiveDashboardContext(window.NoctigardeDashboardContext);
})();
