'use strict';

window.NoctigardeServers = (() => {
  const reasons = {
    setup: ['Installation compliquée', 'Difficult setup'],
    login: ['Connexion ou navigation', 'Sign-in or navigation'],
    technical: ['Problème technique', 'Technical issue'],
    missing: ['Fonction manquante', 'Missing feature'],
    alternative: ['Autre bot choisi', 'Switched bots'],
    trial: ['Simple essai', 'Just testing'],
    satisfied: ['Expérience positive', 'Positive experience'],
    other: ['Autre', 'Other']
  };
  const features = {
    services: ['Services et salaires', 'Shifts and salaries'], tickets: ['Tickets', 'Tickets'],
    planning: ['Planning', 'Schedule'], recruitment: ['Recrutements', 'Recruitment'],
    announcements: ['Annonces', 'Announcements'], teams: ['Équipes', 'Teams'],
    moderation: ['Modération', 'Moderation'], settings: ['Réglages', 'Settings'],
    dashboard: ['Dashboard', 'Dashboard'], incident: ['Incidents techniques', 'Technical incidents']
  };
  const t = (fr, en) => document.documentElement.lang === 'en' ? en : fr;

  function form(guild) {
    if (!guild.canRate) return '';
    return `<details class="server-review" data-i18n-ignore>
      <summary>${t('Donner un avis', 'Give feedback')}</summary>
      <form data-server-review="${escapeHtml(guild.id)}">
        <label>${t('Note sur 5', 'Rating out of 5')}
          <select required name="rating"><option value="">${t('Choisir', 'Choose')}</option>
          ${[1, 2, 3, 4, 5].map(n => `<option value="${n}">${n} / 5</option>`).join('')}</select>
        </label>
        <label>${t('Motif', 'Reason')}
          <select required name="reason"><option value="">${t('Choisir', 'Choose')}</option>
          ${Object.entries(reasons).map(([id, label]) => `<option value="${id}">${t(...label)}</option>`).join('')}</select>
        </label>
        <label>${t('Commentaire facultatif, sans données personnelles', 'Optional comment, no personal data')}
          <textarea name="comment" rows="2" maxlength="500"></textarea>
        </label>
        <small>${t('Visible par la fondatrice avec le nom du serveur pendant 90 jours maximum. Remplace l’avis précédent de ce serveur.',
          'Visible to the founder with the server name for up to 90 days. Replaces the previous review for this server.')}</small>
        <button class="button button-small" type="submit">${t('Envoyer mon avis', 'Send feedback')}</button>
      </form>
    </details>`;
  }

  document.addEventListener('submit', async event => {
    const target = event.target;
    if (!target.matches('[data-server-review]')) return;
    event.preventDefault();
    const button = target.querySelector('button');
    if (button.disabled) return;
    button.disabled = true;
    try {
      await api('/api/me/server-feedback', {
        method: 'POST', body: JSON.stringify({ ...Object.fromEntries(new FormData(target)), guildId: target.dataset.serverReview })
      });
      target.reset();
      target.closest('details').open = false;
      toast(t('Merci pour ton avis !', 'Thanks for your feedback!'));
    } catch (error) {
      toast(t('Avis non envoyé. Vérifie tes droits et réessaie.', 'Feedback not sent. Check your permissions and try again.'), 'error');
    } finally { button.disabled = false; }
  });

  function duration(row) {
    if (!row.joined) return t('Durée inconnue', 'Unknown duration');
    const minutes = Math.max(0, Math.floor((Date.parse(row.left) - Date.parse(row.joined)) / 60000));
    const days = Math.floor(minutes / 1440);
    const hours = Math.floor(minutes % 1440 / 60);
    return (row.inferred ? '≈ ' : '') + (days ? days + t(' j ', ' d ') + hours + ' h'
      : hours ? hours + ' h ' + minutes % 60 + ' min' : minutes ? minutes + ' min' : '< 1 min');
  }

  function activity(row) {
    if (!row.activity) return '';
    const labels = row.activity.features.map(key => t(...features[key])).join(', ');
    const errors = Object.entries(row.activity.errors).map(([key, count]) => t(...features[key]) + ' (' + Number(count) + ')').join(', ');
    return `<small>${t('Utilisation observée sur 30 jours', 'Usage observed over 30 days')} : ${labels || t('Aucune trace', 'No records')}</small>
      <small>${t('Échecs et incidents sur 7 jours', 'Failures and incidents over 7 days')} : ${errors || t('Aucun relevé', 'None recorded')}</small>`;
  }

  function history(overview) {
    if (!overview?.access?.isFounder || !overview.installations) return '';
    const rows = overview.installations;
    const since = Date.parse(overview.generatedAt) - 90 * 86400000;
    const events = [];
    let joins = 0, leaves = 0;
    for (const row of rows) {
      const joined = row.joined || row.observed;
      if (!row.baseline && Date.parse(joined) >= since) {
        events.push({ row, at: joined, kind: 'join' });
        joins++;
      }
      if (row.left) {
        events.push({ row, at: row.left, kind: 'leave' });
        leaves++;
      }
      if (row.feedback) events.push({ row, at: row.feedback.at, kind: 'review' });
    }
    const labels = {
      join: t('Arrivée', 'Joined'), leave: t('Départ', 'Left'), review: t('Avis', 'Feedback')
    };
    return `<section class="founder-storage-panel server-history" data-founder-section="servers" data-i18n-ignore>
      <div class="panel-heading"><h3>${t('Mouvements et avis', 'Server history and feedback')}</h3>
        <p class="muted">${t('90 derniers jours', 'Last 90 days')} · ${joins} ${t('arrivées', 'joins')} · ${leaves} ${t('départs', 'departures')} · ${events.length - joins - leaves} ${t('avis', 'reviews')}</p>
      </div>
      ${events.length ? `<div class="server-events">${events.sort((a,b) => Date.parse(b.at) - Date.parse(a.at)).map(({row, at, kind}) => {
        const review = row.feedback;
        return `<article data-event="${kind}">
          <div><strong>${kind === 'leave' && row.inferred ? t('Départ constaté', 'Departure detected') : labels[kind]}</strong>
            <small>${escapeHtml(formatAuditDate(at))}</small></div>
          <div><strong>${escapeHtml(row.name)}</strong>
            ${kind === 'leave' ? `<small>${t('Durée sur le serveur', 'Time on server')} : ${escapeHtml(duration(row))}</small>${activity(row)}` : ''}
            ${kind === 'review' ? `<small>${review.rating}/5 · ${t(...(reasons[review.reason] || reasons.other))}</small>${review.comment ? `<p>${escapeHtml(review.comment)}</p>` : ''}` : ''}
          </div>
        </article>`;
      }).join('')}</div>` : `<p class="muted">${t('Aucun mouvement ni avis depuis le début du suivi.', 'No changes or feedback since tracking began.')}</p>`}
    </section>`;
  }

  window.addEventListener('sentinel:site-language-change', () => {
    const timeline = document.querySelector('.server-history');
    if (timeline) timeline.outerHTML = history(creatorOverview);
    document.querySelectorAll('[data-server-review]').forEach(node => {
      const values = new FormData(node);
      const wrapper = node.closest('details');
      const open = wrapper.open;
      const template = document.createElement('template');
      template.innerHTML = form({ id: node.dataset.serverReview, canRate: true });
      const next = template.content.firstElementChild;
      for (const [key, value] of values) next.querySelector('form').elements[key].value = value;
      next.open = open;
      wrapper.replaceWith(next);
    });
  });
  return { form, history };
})();
