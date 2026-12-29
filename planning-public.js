'use strict';

(() => {
  const token = new URLSearchParams(location.search).get('token') || '';
  const title = document.querySelector('[data-planning-title]');
  const summary = document.querySelector('[data-planning-summary]');
  const status = document.querySelector('[data-planning-status]');
  const eventsHost = document.querySelector('[data-planning-events]');
  const refreshButton = document.querySelector('[data-planning-refresh]');
  let calendar = null;
  let activeFilter = 'upcoming';

  function element(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value !== undefined) node.textContent = value;
    return node;
  }

  function visibleShifts() {
    const now = Date.now();
    const shifts = [...(calendar?.shifts || [])];
    if (activeFilter === 'upcoming') {
      return shifts.filter(item => new Date(item.endsAt).getTime() >= now)
        .sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt));
    }
    if (activeFilter === 'past') {
      return shifts.filter(item => new Date(item.endsAt).getTime() < now)
        .sort((a, b) => new Date(b.startsAt) - new Date(a.startsAt));
    }
    return shifts.sort((a, b) => new Date(b.startsAt) - new Date(a.startsAt));
  }

  function renderEvent(item, formats) {
    const { fullDate, time, shortMonth, english } = formats;
    const startsAt = new Date(item.startsAt);
    const endsAt = new Date(item.endsAt);
    const article = element('article', 'public-planning-event');
    if (item.status === 'cancelled') article.classList.add('is-cancelled');

    const date = element('time', 'public-planning-date');
    date.dateTime = item.startsAt;
    date.append(element('strong', '', String(startsAt.getDate()).padStart(2, '0')));
    date.append(element('span', '', shortMonth.format(startsAt).replace('.', '')));

    const content = element('div', 'public-planning-event-content');
    const heading = element('div', 'public-planning-event-heading');
    const name = element('h2', '', item.title);
    name.dataset.i18nIgnore = '';
    heading.append(name);
    if (item.status === 'cancelled') heading.append(element('span', 'public-planning-state', 'Annulé'));
    content.append(heading);

    const schedule = element('p', 'public-planning-schedule');
    const sameDay = startsAt.toDateString() === endsAt.toDateString();
    schedule.append(fullDate.format(startsAt) + ' · ');
    if (sameDay) schedule.append(english ? 'from ' : 'de ');
    schedule.append(element('time', '', time.format(startsAt)));
    if (sameDay) schedule.append(english ? ' to ' : ' à ');
    else schedule.append(' → ' + fullDate.format(endsAt) + ' · ');
    schedule.append(element('time', '', time.format(endsAt)));
    content.append(schedule);
    if (item.description) {
      const description = element('p', 'public-planning-description', item.description);
      description.dataset.i18nIgnore = '';
      content.append(description);
    }

    const meta = element('div', 'public-planning-meta');
    if (item.capacity > 0) {
      const capacity = `${item.counts.available}/${item.capacity} ${english ? (item.capacity === 1 ? 'spot' : 'spots') : (item.capacity === 1 ? 'place' : 'places')}`;
      meta.append(element('span', item.counts.available >= item.capacity ? 'is-full' : '', item.counts.available >= item.capacity ? `${capacity} · ${english ? 'Full' : 'Complet'}` : capacity));
    }
    meta.append(element('span', '', `${item.counts.available} ${english ? 'attending' : (item.counts.available > 1 ? 'présents' : 'présent')}`));
    meta.append(element('span', '', `${item.counts.unavailable} ${english ? 'not attending' : (item.counts.unavailable > 1 ? 'absents' : 'absent')}`));
    if (item.counts.maybe > 0) meta.append(element('span', '', `${item.counts.maybe} ${english ? 'maybe' : 'peut-être'}`));
    content.append(meta);
    article.append(date, content);
    return article;
  }

  function render() {
    if (!calendar) return;
    const english = document.documentElement.lang === 'en';
    const locale = english ? 'en-GB' : 'fr-FR';
    const formats = {
      english,
      fullDate: new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
      time: new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }),
      shortMonth: new Intl.DateTimeFormat(locale, { month: 'short' })
    };
    const count = calendar.shifts.length;
    title.textContent = calendar.server;
    title.dataset.i18nIgnore = '';
    document.title = `${calendar.server} | Noctigarde`;
    summary.textContent = english
      ? `${count} ${count === 1 ? 'event' : 'events'}`
      : `${count} ${count > 1 ? 'événements' : 'événement'}`;
    const updated = formats.time.format(new Date(calendar.generatedAt));
    status.textContent = english ? 'Updated at ' + updated : 'Mis à jour à ' + updated;
    const shifts = visibleShifts();
    eventsHost.replaceChildren();
    if (!shifts.length) {
      eventsHost.append(element('div', 'public-planning-empty', 'Aucun événement dans cette vue.'));
      return;
    }
    shifts.forEach(item => eventsHost.append(renderEvent(item, formats)));
  }

  let loading = false;
  async function load() {
    if (loading) return;
    loading = true;
    refreshButton.disabled = true;
    status.textContent = 'Connexion au planning…';
    try {
      if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) throw new Error('Invalid link');
      const response = await fetch(`/api/calendar/${encodeURIComponent(token)}`, { cache: 'no-store' });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.calendar) throw new Error('Unavailable');
      calendar = payload.calendar;
      render();
    } catch {
      calendar = null;
      delete title.dataset.i18nIgnore;
      title.textContent = 'Ce planning est indisponible ou son lien n’est plus valide.';
      summary.textContent = 'Réessaie dans quelques instants.';
      status.textContent = '';
      eventsHost.replaceChildren();
    } finally {
      loading = false;
      refreshButton.disabled = false;
    }
  }

  document.querySelectorAll('[data-planning-filter]').forEach(button => {
    button.addEventListener('click', () => {
      activeFilter = button.dataset.planningFilter;
      document.querySelectorAll('[data-planning-filter]').forEach(item => item.classList.toggle('is-active', item === button));
      render();
    });
  });
  window.addEventListener('sentinel:site-language-change', render);
  refreshButton.addEventListener('click', load);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) load();
  });
  setInterval(() => { if (!document.hidden) load(); }, 5 * 60 * 1000);
  if (!document.hidden) load();
})();
