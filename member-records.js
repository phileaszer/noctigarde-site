'use strict';

window.createMemberRecords = ({ api, escapeHtml: esc, formatDate, toast }) => {
  function rangeControls() {
    return `<div class="record-range">
      <label>Période<select data-period>
        <option value="all">Tout l’historique</option><option value="week">Cette semaine</option>
        <option value="month">Ce mois-ci</option><option value="custom">Dates personnalisées</option>
      </select></label>
      <label hidden>Du<input name="from" type="date" disabled></label>
      <label hidden>Au<input name="to" type="date" disabled></label>
    </div>`;
  }

  function rangeParams(host) {
    const params = new URLSearchParams();
    const period = host.querySelector('[data-period]').value;
    if (period === 'custom') {
      const from = host.querySelector('[name=from]').value;
      const to = host.querySelector('[name=to]').value;
      if ((!from && !to) || (from && to && from > to)) return null;
      if (from) params.set('from', from);
      if (to) params.set('to', to);
    } else if (period !== 'all') {
      const start = new Date();
      if (period === 'week') start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7);
      else start.setUTCDate(1);
      const end = new Date(start);
      if (period === 'week') end.setUTCDate(start.getUTCDate() + 6);
      else end.setUTCMonth(start.getUTCMonth() + 1, 0);
      params.set('from', start.toISOString().slice(0, 10));
      params.set('to', end.toISOString().slice(0, 10));
    }
    return params;
  }

  function bindRange(host, changed) {
    host.querySelector('.record-range').addEventListener('change', () => {
      const custom = host.querySelector('[data-period]').value === 'custom';
      for (const input of host.querySelectorAll('.record-range input')) {
        input.disabled = !custom;
        input.parentElement.hidden = !custom;
      }
      changed();
    });
  }

  const types = { services: 'Services', salaries: 'Salaires', tickets: 'Tickets', planning: 'Planning',
    community: 'Communauté', moderation: 'Modération', alerts: 'Préférences' };

  function exportControls() {
    return `${rangeControls()}<details class="record-types">
      <summary>Choisir les catégories</summary>
      <div>${Object.entries(types).map(([key, title]) => `<label><input type="checkbox" name="type" value="${key}" checked>${title}</label>`).join('')}</div>
    </details><small data-invalid-export hidden>Vérifie les dates et sélectionne au moins une catégorie.</small>`;
  }

  function bindExport(host) {
    const scope = host.querySelector('[data-member-export-scope]');
    const update = () => {
      const filters = rangeParams(host);
      const selected = [...host.querySelectorAll('[name=type]:checked')];
      const invalid = !filters || !selected.length;
      host.querySelector('[data-invalid-export]').hidden = !invalid;
      for (const link of host.querySelectorAll('[data-member-export]')) {
        if (invalid) {
          link.removeAttribute('href');
          link.setAttribute('aria-disabled', 'true');
          continue;
        }
        link.removeAttribute('aria-disabled');
        const params = new URLSearchParams({ format: link.dataset.memberExport });
        if (scope.value) params.set('guildId', scope.value);
        filters.forEach((value, key) => params.set(key, value));
        if (selected.length !== Object.keys(types).length) selected.forEach(input => params.append('type', input.value));
        link.href = '/api/me/privacy/export?' + params;
      }
    };
    bindRange(host, update);
    scope.addEventListener('change', update);
    host.querySelector('.record-types').addEventListener('change', update);
    update();
  }

  function historyPanel(kind) {
    return `<section class="record-history" data-history="${kind}">
      <div class="record-tools">
        <h3>${kind === 'tickets' ? 'Mes tickets' : kind === 'services' ? 'Mes services' : 'Mes salaires'}</h3>
        ${kind === 'tickets' ? '<label>État<select data-closed><option value="0">En cours</option><option value="1">Fermés</option></select></label>' : ''}
        ${rangeControls()}
      </div>
      <div data-rows></div>
      <p class="muted" role="status" data-record-message></p>
      <button class="button button-small button-ghost" type="button" data-more hidden>Voir la suite</button>
    </section>`;
  }

  function recordRow(kind, row, guildId) {
    if (kind === 'tickets') {
      const link = row.channelId && /^\d{17,20}$/.test(row.channelId)
        ? `<a class="button button-small button-ghost" href="https://discord.com/channels/${esc(guildId)}/${row.channelId}" target="_blank" rel="noopener noreferrer">Ouvrir sur Discord</a>` : '';
      return `<article class="record-row"><div><small>#${esc(row.id)} · ${esc(row.type)} · ${esc(formatDate(row.closedAt || row.createdAt))}</small>
        <strong>${esc(row.subject || 'Sans sujet')}</strong>
        ${row.summary ? `<details><summary>Compte rendu</summary><p data-i18n-ignore>${esc(row.summary)}</p></details>` : ''}
        </div>${link}</article>`;
    }
    if (kind === 'services') {
      return `<article class="record-row"><div><strong>${esc(formatDate(row.date))}</strong><small>${esc(row.durationLabel)}</small></div>
        <details class="correction"><summary>Demander une correction</summary>
          <form data-correction="${esc(row.id)}"><label>Motif<textarea name="reason" required maxlength="500"></textarea></label>
          <button class="button button-small">Envoyer la demande</button></form>
        </details></article>`;
    }
    const query = new URLSearchParams({ week: row.weekStart, lang: document.documentElement.lang });
    return `<article class="record-row"><div><small><span>Semaine du</span> ${esc(row.weekStart)} · ${esc(row.totalTimeLabel)}</small>
      <strong>${esc(row.amountLabel)} · <span>${row.paid ? 'Salaire versé' : 'Salaire à verser'}</span></strong>
      <small>${row.archived ? 'Semaine archivée' : 'Estimation au barème actuel'}</small></div>
      <a class="button button-small button-ghost" href="/api/me/records/${esc(guildId)}/slip?${esc(query)}">Relevé PDF</a></article>`;
  }

  function startHistory(host, guildId) {
    if (host.dataset.started) return;
    host.dataset.started = 'true';
    const kind = host.dataset.history;
    const rows = host.querySelector('[data-rows]');
    const message = host.querySelector('[data-record-message]');
    const more = host.querySelector('[data-more]');
    let next = 0;
    let version = 0;
    async function load(reset) {
      const request = ++version;
      if (reset) { rows.replaceChildren(); next = 0; }
      more.hidden = true;
      const params = rangeParams(host);
      if (!params) { message.textContent = 'Vérifie les dates.'; return; }
      params.set('offset', next);
      if (kind === 'tickets') params.set('closed', host.querySelector('[data-closed]').value);
      message.textContent = 'Chargement…';
      try {
        const page = await api('/api/me/records/' + guildId + '/' + kind + '?' + params);
        if (!host.isConnected || version !== request) return;
        rows.insertAdjacentHTML('beforeend', page.items.map(row => recordRow(kind, row, guildId)).join(''));
        next = page.next;
        more.hidden = next === null;
        more.textContent = 'Voir la suite';
        message.textContent = rows.childElementCount ? '' : 'Aucun résultat pour cette période.';
      } catch (error) {
        if (version !== request) return;
        message.textContent = error.message;
        more.textContent = 'Réessayer';
        more.hidden = false;
      }
    }
    more.addEventListener('click', () => load(false));
    bindRange(host, () => load(true));
    host.querySelector('[data-closed]')?.addEventListener('change', () => load(true));
    host.addEventListener('submit', async event => {
      const form = event.target;
      event.preventDefault();
      const button = form.querySelector('button');
      if (button.disabled) return;
      button.disabled = true;
      try {
        await api('/api/me/service-correction', { method: 'POST', body: JSON.stringify({
          guildId, sessionId: form.dataset.correction, reason: form.elements.reason.value
        }) });
        form.parentElement.replaceWith(Object.assign(document.createElement('span'), { textContent: 'Demande transmise au staff.' }));
      } catch (error) { button.disabled = false; toast(error.message, 'error'); }
    });
    load(true);
  }

  return { historyPanel, startHistory, exportControls, bindExport };
};
