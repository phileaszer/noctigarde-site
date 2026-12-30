(() => {
  const AUTH_ORIGIN = 'https://dashboard.noctigarde.fr';
  if (['noctigarde.fr', 'www.noctigarde.fr'].includes(location.hostname) && location.pathname === '/auth/login') {
    const target = new URL('/auth/login', AUTH_ORIGIN);
    const params = new URLSearchParams(location.search);
    for (const key of ['lang', 'return_to']) {
      if (params.has(key)) target.searchParams.set(key, params.get(key));
    }
    location.replace(target.href);
    return;
  }
  const PROFILE_STORAGE_KEY = 'sentinel-discord-profile';
  const LANGUAGE_STORAGE_KEY = 'sentinel-site-language';
  const PUBLIC_SITE_BASE_PATH = '/bot-service-discord';
  let csrfToken = null;
  let showLoginNotice = false;

  function backendOrigin() {
    if (
      window.location.origin === AUTH_ORIGIN
      || window.location.hostname === 'localhost'
      || window.location.hostname === '127.0.0.1'
    ) {
      return window.location.origin;
    }

    return AUTH_ORIGIN;
  }

  function isBackendPage() {
    return window.location.origin === backendOrigin();
  }

  function pagePath() {
    let pathname = window.location.pathname || '/';

    if (window.location.hostname.endsWith('github.io')) {
      if (pathname === PUBLIC_SITE_BASE_PATH) {
        pathname = '/';
      } else if (pathname.startsWith(`${PUBLIC_SITE_BASE_PATH}/`)) {
        pathname = pathname.slice(PUBLIC_SITE_BASE_PATH.length);
      }
    }

    if (!pathname.startsWith('/')) {
      pathname = '/dashboard';
    }

    return `${pathname}${window.location.search}${window.location.hash}`;
  }

  function returnUrl() {
    if (isBackendPage()) {
      return window.location.href;
    }

    return `${backendOrigin()}${pagePath()}`;
  }

  function logoutUrl() {
    const url = new URL('/auth/logout', backendOrigin());
    url.searchParams.set('return_to', returnUrl());
    return url.toString();
  }

  function loginUrl() {
    const url = new URL('/auth/login', backendOrigin());
    url.searchParams.set('return_to', returnUrl());
    url.searchParams.set('lang', document.documentElement.lang === 'en' ? 'en' : 'fr');
    return url.toString();
  }

  function decorateLoginLinks() {
    document
      .querySelectorAll('[data-discord-login], a[href*="/auth/login"]')
      .forEach((link) => {
        if (link.closest('.discord-account')) return;
        link.dataset.discordLogin = 'true';
        link.href = loginUrl();
      });
  }

  function displayName(user) {
    return user?.globalName || user?.username || 'Discord';
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function safeAvatarUrl(value) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && url.hostname === 'cdn.discordapp.com'
        ? url.toString()
        : null;
    } catch (error) {
      return null;
    }
  }

  function renderProfile(user) {
    document.querySelectorAll('[data-discord-login]').forEach((link) => {
      if (link.hasAttribute('data-login')) {
        return;
      }

      const avatarUrl = safeAvatarUrl(user.avatar);
      const safeName = escapeHtml(displayName(user));
      link.href = `${backendOrigin()}/dashboard`;
      link.classList.add('discord-profile-button');
      link.removeAttribute('aria-label');
      link.title = `Profil Discord : ${displayName(user)}`;
      link.innerHTML = `
        ${avatarUrl ? `<img src="${escapeHtml(avatarUrl)}" alt="">` : '<span class="discord-profile-fallback" aria-hidden="true">D</span>'}
        <span>${safeName}</span>
      `;

      const host = link.closest('.header-actions, .mobile-menu-actions');
      if (!host) return;
      const account = document.createElement('details');
      account.className = 'discord-account';
      account.dataset.i18nIgnore = 'true';
      const summary = document.createElement('summary');
      summary.className = 'discord-profile-button';
      summary.append(...link.childNodes);
      const panel = document.createElement('div');
      panel.className = 'discord-account-links';
      const links = [
        ['Changer de compte', loginUrl()],
        ['Déconnexion', logoutUrl()]
      ];
      const header = host.closest('.site-header') || host;
      if (!header.querySelector('a:is([href$="/dashboard"], [href$="dashboard.html"]):not([data-discord-login])')) {
        links.unshift(['Voir le dashboard', link.href]);
      }
      for (const [label, href] of links) {
        const action = document.createElement('a');
        action.href = href;
        action.dataset.accountLabel = label;
        action.textContent = window.NoctigardeI18n?.translate(label) || label;
        panel.append(action);
      }
      account.append(summary, panel);
      link.replaceWith(account);
      document.addEventListener('click', event => {
        if (!account.contains(event.target)) account.open = false;
      });
      account.addEventListener('focusout', event => {
        if (event.relatedTarget && !account.contains(event.relatedTarget)) account.open = false;
      });
      account.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || !account.open) return;
        event.stopPropagation();
        account.open = false;
        summary.focus();
      });
    });

    document.querySelectorAll('[data-discord-logout]').forEach((link) => {
      link.href = logoutUrl();
    });
  }

  function storeProfile(user) {
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify({
        user,
        savedAt: Date.now()
      }));
    } catch (error) {
      // Storage can be blocked by browser settings.
    }
  }

  function prepareLoginReturn() {
    const url = new URL(location.href);
    const lang = url.searchParams.get('ng_login');
    if (!isBackendPage() || !['fr', 'en'].includes(lang)) return;
    url.searchParams.delete('ng_login');
    history.replaceState(history.state, '', url.href);
    showLoginNotice = true;
    try { localStorage.setItem(LANGUAGE_STORAGE_KEY, lang); } catch {}
    window.NoctigardeI18n?.apply();
  }

  function confirmLogin(user) {
    if (!showLoginNotice) return;
    showLoginNotice = false;
    const notice = document.createElement('aside');
    notice.className = 'account-login-notice';
    notice.setAttribute('role', 'status');
    notice.innerHTML = `<span>Connecté en tant que</span> <strong data-i18n-ignore="true">${escapeHtml(displayName(user))}</strong>`;
    document.body.append(notice);
    window.setTimeout(() => notice.remove(), 5000);
  }

  async function saveSettings(patch) {
    if (!isBackendPage()) {
      return null;
    }

    try {
      const response = await fetch('/api/me/settings', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(csrfToken ? { 'X-Noctigarde-CSRF': csrfToken } : {})
        },
        body: JSON.stringify(patch)
      });

      if (!response.ok) {
        return null;
      }

      return response.json();
    } catch (error) {
      return null;
    }
  }

  let restoringLanguage = false;
  let activeUserId;
  let languageRevision = 0;
  let savingLanguage = Promise.resolve();
  let lastCheck = 0;
  function applyStoredLanguage(settings, userId, refreshed = false) {
    const language = settings?.siteLanguage;
    const ownerKey = LANGUAGE_STORAGE_KEY + '-owner';
    const lastUser = localStorage.getItem(ownerKey);
    localStorage.setItem(ownerKey, userId);
    if (!language || !window.NoctigardeI18n || language === document.documentElement.lang) return;
    // Older session responses have no revision. Preserve a local choice until a fresh read.
    if (!refreshed && !settings.updatedAt && (!lastUser || lastUser === userId)
      && localStorage.getItem(LANGUAGE_STORAGE_KEY)) return;

    restoringLanguage = true;
    try {
      window.NoctigardeI18n.setLanguage(language);
    } finally {
      restoringLanguage = false;
    }
  }

  async function refreshLanguage() {
    if (document.hidden || !activeUserId || Date.now() - lastCheck < 5000) return;
    lastCheck = Date.now();
    const revision = languageRevision;
    try {
      await savingLanguage;
      const response = await fetch('/api/me/settings', { credentials: 'include', cache: 'no-store' });
      if (!response.ok) return;
      const payload = await response.json();
      if (payload.userId === activeUserId && revision === languageRevision) {
        applyStoredLanguage(payload.settings, activeUserId, true);
      }
    } catch { /* Keep the current preference while offline. */ }
  }
  document.addEventListener('visibilitychange', refreshLanguage);
  window.addEventListener('pageshow', event => { if (event.persisted) refreshLanguage(); });

  // The dashboard and member page start their own request before DOMContentLoaded.
  // Share only that response with the header, never a later refresh or CSRF retry.
  let initialSession;
  async function fetchSession(path, options) {
    const request = fetch(path, options);
    if (document.readyState === 'loading') {
      initialSession = request.then(response => response.clone()).catch(() => null);
    }
    return request;
  }

  async function loadSession(initial = null) {
    if (!isBackendPage()) {
      return null;
    }

    try {
      const response = await (initial || fetch('/api/session', {
        credentials: 'include',
        headers: {
          Accept: 'application/json'
        }
      }));

      if (!response?.ok) {
        return null;
      }

      const payload = await response.json();
      csrfToken = payload.csrfToken || csrfToken;

      if (payload.user) {
        activeUserId = payload.user.id;
        storeProfile(payload.user);
        renderProfile(payload.user);
        applyStoredLanguage(payload.settings, payload.user.id);
        confirmLogin(payload.user);
        saveSettings({ lastReturnUrl: window.location.href });
      }

      return payload;
    } catch (error) {
      return null;
    }
  }

  function attachCopyCommands() {
    document.querySelectorAll('[data-copy-command]').forEach((button) => {
      if (button.dataset.copyReady === 'true') {
        return;
      }

      button.dataset.copyReady = 'true';
      const original = 'Copier ' + button.dataset.copyCommand;
      let reset;
      button.addEventListener('click', async () => {
        const value = window.NoctigardeI18n.translate(button.dataset.copyCommand);

        try {
          await navigator.clipboard.writeText(value);
          button.textContent = 'Copié';
        } catch (error) {
          button.textContent = value;
        }

        clearTimeout(reset);
        reset = setTimeout(() => {
          button.textContent = original;
        }, 1800);
      });
    });
  }

  function initHeaderMenu() {
    const header = document.querySelector('.site-header');
    const nav = header?.querySelector('.nav-links');
    const actions = header?.querySelector('.header-actions');
    const brand = header?.querySelector('.brand');

    if (!header || !nav || !actions || !brand || header.querySelector('[data-nav-toggle]')) {
      return;
    }

    if (!nav.id) {
      nav.id = 'site-navigation';
    }

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'button button-small button-ghost nav-toggle';
    toggle.dataset.navToggle = 'true';
    toggle.setAttribute('aria-controls', nav.id);
    toggle.setAttribute('aria-expanded', 'false');
    toggle.textContent = 'Menu';
    actions.prepend(toggle);

    const mobileActions = document.createElement('div');
    mobileActions.className = 'mobile-menu-actions';
    mobileActions.dataset.i18nIgnore = 'true';
    nav.append(mobileActions);

    function moveActionItems(toMobileMenu) {
      const source = toMobileMenu ? actions : mobileActions;
      const target = toMobileMenu ? mobileActions : actions;
      const items = Array.from(source.children).filter((child) => child !== toggle);

      for (const item of items) {
        if (toMobileMenu) mobileActions.append(item);
        else target.insertBefore(item, toggle);
      }
    }

    let measureFrame = null;

    function setOpen(isOpen) {
      if (isOpen && header.classList.contains('has-collapsed-nav')) {
        moveActionItems(true);
      }
      header.classList.toggle('is-nav-open', isOpen);
      toggle.setAttribute('aria-expanded', String(isOpen));
      toggle.textContent = isOpen ? 'Fermer' : 'Menu';
    }

    function outerWidth(element) {
      const style = window.getComputedStyle(element);
      return element.getBoundingClientRect().width
        + (Number.parseFloat(style.marginLeft) || 0)
        + (Number.parseFloat(style.marginRight) || 0);
    }

    function childrenWidth(container, excludedElement = null) {
      const style = window.getComputedStyle(container);
      const visibleChildren = Array.from(container.children).filter((child) => (
        child !== excludedElement
        && !child.hidden
        && window.getComputedStyle(child).display !== 'none'
      ));
      const gap = Number.parseFloat(style.columnGap || style.gap) || 0;
      const padding = (Number.parseFloat(style.paddingLeft) || 0)
        + (Number.parseFloat(style.paddingRight) || 0);
      const borders = (Number.parseFloat(style.borderLeftWidth) || 0)
        + (Number.parseFloat(style.borderRightWidth) || 0);

      return visibleChildren.reduce((total, child) => total + outerWidth(child), 0)
        + Math.max(0, visibleChildren.length - 1) * gap
        + padding
        + borders;
    }

    function syncMenuMode() {
      measureFrame = null;
      const wasOpen = header.classList.contains('is-nav-open');

      header.classList.remove('has-collapsed-nav', 'is-nav-open');
      moveActionItems(false);

      const headerStyle = window.getComputedStyle(header);
      const availableWidth = header.clientWidth
        - (Number.parseFloat(headerStyle.paddingLeft) || 0)
        - (Number.parseFloat(headerStyle.paddingRight) || 0);
      const columnGap = Number.parseFloat(headerStyle.columnGap || headerStyle.gap) || 0;
      const requiredWidth = outerWidth(brand)
        + childrenWidth(nav)
        + childrenWidth(actions, toggle)
        + (columnGap * 2)
        + 8;
      const shouldCollapse = requiredWidth > availableWidth;

      header.classList.toggle('has-collapsed-nav', shouldCollapse);
      moveActionItems(shouldCollapse);

      if (shouldCollapse && wasOpen) {
        setOpen(true);
      } else {
        setOpen(false);
      }
    }

    function scheduleMenuMode() {
      if (measureFrame !== null) {
        return;
      }

      measureFrame = window.requestAnimationFrame(syncMenuMode);
    }

    toggle.addEventListener('click', () => {
      setOpen(!header.classList.contains('is-nav-open'));
    });

    nav.addEventListener('click', (event) => {
      if (event.target.closest('a')) {
        setOpen(false);
      }
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    });

    window.addEventListener('resize', scheduleMenuMode, { passive: true });
    window.addEventListener('load', scheduleMenuMode, { once: true });
    document.fonts?.ready?.then(scheduleMenuMode).catch(() => {});
    window.addEventListener('sentinel:site-language-change', scheduleMenuMode);

    scheduleMenuMode();
    return scheduleMenuMode;
  }

  function init() {
    prepareLoginReturn();
    const refreshHeaderMenu = initHeaderMenu();
    decorateLoginLinks();
    attachCopyCommands();
    loadSession(initialSession).finally(() => refreshHeaderMenu?.());
    initialSession = null;
  }

  // Resolve the language at download time, including links rendered before a language change.
  function setDownloadLanguage(event) {
    const link = event.target.closest?.('a[href*="/privacy/export?"], a[href*="/slip?"]');
    if (!link) return;
    const url = new URL(link.href);
    if (url.origin !== location.origin || !url.pathname.startsWith('/api/') || url.searchParams.get('format') === 'json') return;
    url.searchParams.set('lang', document.documentElement.lang);
    link.href = url.href;
  }
  document.addEventListener('click', setDownloadLanguage, true);
  document.addEventListener('auxclick', setDownloadLanguage, true);

  function toast(message, tone = 'success') {
    const stack = document.querySelector('[data-toasts]');
    if (!message || !stack) return;
    const type = ['warning', 'error'].includes(tone) ? tone : 'success';
    const item = document.createElement('div');
    item.className = 'toast toast-' + type;
    item.setAttribute('role', type === 'error' ? 'alert' : 'status');
    item.textContent = type === 'error' ? (window.NoctigardeI18n?.error?.(message) || message) : message;
    stack.append(item);
    window.setTimeout(() => item.remove(), type === 'success' ? 5000 : 9000);
  }

  window.NoctigardeAuth = {
    toast,
    refresh: () => loadSession(),
    fetchSession,
    saveSettings,
    decorateLoginLinks,
    logoutUrl
  };

  window.addEventListener('sentinel:site-language-change', (event) => {
    document.querySelectorAll('[data-account-label]').forEach(link => {
      link.textContent = window.NoctigardeI18n.translate(link.dataset.accountLabel);
    });
    document.querySelectorAll('a[href*="/auth/login"]').forEach(link => { link.href = loginUrl(); });
    if (!restoringLanguage && activeUserId) {
      const language = event.detail?.language || 'fr';
      const revision = ++languageRevision;
      savingLanguage = savingLanguage.then(async () => {
        if (revision !== languageRevision) return;
        const result = await saveSettings({ siteLanguage: language });
        if (!result && revision === languageRevision) toast('Langue modifiée ici, mais non synchronisée.', 'warning');
      });
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
