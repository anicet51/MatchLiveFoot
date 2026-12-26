import {
  PERIODS,
  EVENT_TYPES,
  STAT_FIELDS,
  CLUB_COLOR_PRESETS,
  createDefaultMatchState,
  createDefaultStats
} from './constants.js';
import {
  loadMatchState,
  saveMatchState,
  loadSavedClubs,
  saveSavedClubs,
  upsertSavedClub,
  deleteSavedClub,
  makeShortCode,
  compressLogoFile
} from './storage.js';
import {
  getElapsedSeconds,
  startTimer,
  pauseTimer,
  adjustTimerSeconds,
  setTimerExactSeconds,
  transitionPeriod,
  formatClock,
  formatMatchMinute,
  nudgeMinuteString
} from './timer.js';
import { renderEventCardToCanvas } from './canvasRenderer.js';
import {
  buildWhatsAppCaption,
  shareImageNative,
  shareMarkdownNative,
  downloadBlob,
  copyTextToClipboard
} from './share.js';
import {
  generateMatchReportMarkdown,
  buildReportFilename,
  renderMarkdownPreviewHtml
} from './reportGenerator.js';

// Global App State
let state = loadMatchState();
let savedClubs = loadSavedClubs();
let activeTab = 'live';
let selectedEventSide = state.lastSelectedSide || 'home';
let selectedGoalTag = '';
let currentSharePayload = null; // { event, blob, filename }
let reportVariantSeed = 0;
let reportViewMode = 'preview';
let toastTimeout = null;

// DOM Helpers
const $ = (id) => document.getElementById(id);

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg, duration = 2600) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => el.classList.add('hidden'), duration);
}

function persist() {
  saveMatchState(state);
}

function renderClubLogoHtml(team) {
  if (team.logo) {
    return `<img src="${team.logo}" alt="${escapeHtml(team.name)}" />`;
  }
  const code = escapeHtml((team.shortName || makeShortCode(team.name)).slice(0, 3));
  return `<div class="club-monogram" style="background:${escapeHtml(team.color || '#2563eb')}">${code}</div>`;
}

// =========================================================================
// RENDER: LIVE SCOREBOARD, CHRONO & TIMELINE
// =========================================================================

function updateClockDisplay() {
  const elapsed = getElapsedSeconds(state.timer);
  const period = state.timer.period;
  const halfDur = Number(state.halfDuration) || 45;
  const clockStr = formatClock(elapsed);
  const minStr = formatMatchMinute(elapsed, period, halfDur);

  const chronoEl = $('chrono-display');
  chronoEl.textContent = clockStr;
  chronoEl.classList.toggle('running', state.timer.running);

  $('sb-minute-badge').textContent = minStr;

  const isLive = state.timer.running;
  $('live-dot').classList.toggle('live', isLive);
  const periodInfo = PERIODS[period] || PERIODS.PRE;
  const badgeEl = $('sb-period-badge');
  badgeEl.textContent = isLive ? `● ${periodInfo.badge}` : periodInfo.badge;
  badgeEl.classList.toggle('live', isLive);
}

function renderLiveView() {
  // Header competition
  $('header-competition').textContent = state.competition?.trim() || 'MATCH LIVE';

  // Team glow, logos, names, scores
  $('sb-glow-home').style.background = state.home.color || '#dc2626';
  $('sb-glow-away').style.background = state.away.color || '#2563eb';
  $('sb-logo-home').innerHTML = renderClubLogoHtml(state.home);
  $('sb-logo-away').innerHTML = renderClubLogoHtml(state.away);
  $('sb-name-home').textContent = state.home.name || 'Domicile';
  $('sb-name-away').textContent = state.away.name || 'Extérieur';
  $('sb-score-home').textContent = state.home.score;
  $('sb-score-away').textContent = state.away.score;

  // Chrono Toggle Button
  const toggleBtn = $('btn-toggle-timer');
  const iconEl = $('timer-btn-icon');
  const labelEl = $('timer-btn-label');
  toggleBtn.classList.toggle('running', state.timer.running);

  if (state.timer.running) {
    iconEl.textContent = '⏸';
    labelEl.textContent = 'PAUSE CHRONO';
  } else if (state.timer.period === 'PRE') {
    iconEl.textContent = '▶';
    labelEl.textContent = 'DÉMARRER 1RE MT';
  } else if (state.timer.period === 'HT') {
    iconEl.textContent = '▶';
    labelEl.textContent = 'DÉMARRER 2E MT';
  } else if (state.timer.period === 'FT') {
    iconEl.textContent = '▶';
    labelEl.textContent = 'REPRENDRE';
  } else {
    iconEl.textContent = '▶';
    labelEl.textContent = 'REPRENDRE';
  }

  // Next Period Button
  const periodInfo = PERIODS[state.timer.period] || PERIODS.PRE;
  const nextBtn = $('btn-next-period');
  if (periodInfo.next) {
    nextBtn.disabled = false;
    $('next-period-label').textContent = periodInfo.nextLabel;
  } else {
    nextBtn.disabled = true;
    $('next-period-label').textContent = 'Match terminé';
  }

  // Period Stepper active state
  document.querySelectorAll('.period-step').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.period === state.timer.period);
  });

  // Last Event Banner
  const lastBanner = $('last-event-banner');
  if (state.events.length > 0) {
    const last = state.events[state.events.length - 1];
    const tDef = EVENT_TYPES[last.type] || EVENT_TYPES.announcement;
    lastBanner.classList.remove('hidden');
    $('last-event-min').textContent = last.minute || tDef.icon;
    $('last-event-title').textContent = `${tDef.icon} ${last.type === 'announcement' && last.headline ? last.headline : tDef.label}`;
    const subParts = [];
    if (last.type === 'substitution') {
      subParts.push(`↑ ${last.playerIn || '?'} / ↓ ${last.playerOut || '?'}`);
    } else if (last.player) {
      subParts.push(last.player);
    }
    if (last.side === 'home') subParts.push(state.home.name);
    else if (last.side === 'away') subParts.push(state.away.name);
    $('last-event-sub').textContent = subParts.join(' • ') || `${state.home.score} - ${state.away.score}`;
  } else {
    lastBanner.classList.add('hidden');
  }

  // Timeline Badge
  const badge = $('nav-timeline-badge');
  if (state.events.length > 0) {
    badge.textContent = state.events.length;
    badge.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
  }

  updateClockDisplay();
}

function renderTimelineView() {
  const count = state.events.length;
  $('timeline-subtitle').textContent = `${count} événement${count > 1 ? 's' : ''} encodé${count > 1 ? 's' : ''}`;
  const container = $('timeline-list');

  if (!count) {
    container.innerHTML = `
      <div class="empty-state">
        <strong>Aucun événement pour l'instant</strong>
        Encodez un but, un carton ou un temps fort depuis l'onglet Match pour générer vos images 4:5 WhatsApp.
      </div>
    `;
    return;
  }

  const ordered = [...state.events].reverse();
  container.innerHTML = ordered
    .map((ev) => {
      const tDef = EVENT_TYPES[ev.type] || EVENT_TYPES.announcement;
      const team = ev.side === 'home' ? state.home : ev.side === 'away' ? state.away : null;
      const borderColor = tDef.accent;
      const titleText = ev.type === 'announcement' && ev.headline ? ev.headline : tDef.label;

      let detailLine = '';
      if (ev.type === 'substitution') {
        detailLine = `<div class="tl-player">▲ ${escapeHtml(ev.playerIn || 'Entrant')} &nbsp;·&nbsp; ▼ ${escapeHtml(ev.playerOut || 'Sortant')}</div>`;
      } else if (ev.player) {
        detailLine = `<div class="tl-player">${escapeHtml(ev.player)}</div>`;
      }

      const metaParts = [];
      if (team) metaParts.push(team.name);
      if (ev.detail) metaParts.push(ev.detail);
      if (ev.assist) metaParts.push(`Passe : ${ev.assist}`);
      if (ev.scoreSnapshot) metaParts.push(`Score : ${ev.scoreSnapshot}`);

      return `
        <article class="timeline-item" style="border-left-color:${borderColor}">
          <div class="timeline-item-top">
            <div class="tl-min">${escapeHtml(ev.minute || tDef.icon)}</div>
            <div class="tl-content">
              <div class="tl-title">
                <span>${tDef.icon}</span>
                <span>${escapeHtml(titleText)}</span>
              </div>
              ${detailLine}
              ${metaParts.length ? `<div class="tl-meta">${escapeHtml(metaParts.join(' • '))}</div>` : ''}
              ${ev.comment ? `<div class="tl-comment">« ${escapeHtml(ev.comment)} »</div>` : ''}
            </div>
          </div>
          <div class="tl-actions">
            <button type="button" class="tl-btn tl-btn-share" data-tl-share="${ev.id}">Image 4:5 &amp; WhatsApp</button>
            <button type="button" class="tl-btn" data-tl-edit="${ev.id}">Modifier</button>
            <button type="button" class="tl-btn tl-btn-del" data-tl-del="${ev.id}" aria-label="Supprimer">✕</button>
          </div>
        </article>
      `;
    })
    .join('');
}

// =========================================================================
// RENDER: TEAMS & CONFIGURATION VIEW
// =========================================================================

function renderSetupView() {
  $('cfg-competition').value = state.competition || '';
  $('cfg-venue').value = state.venue || '';
  $('cfg-half-duration').value = String(state.halfDuration || 45);
  $('cfg-sponsors-text').value = state.sponsorsText || '';
  renderSponsorLogosList();

  const editors = ['home', 'away']
    .map((side) => {
      const team = state[side];
      const title = side === 'home' ? 'Équipe Domicile' : 'Équipe Extérieur';
      const swatches = CLUB_COLOR_PRESETS.map(
        (hex) => `
          <button type="button"
            class="color-swatch ${team.color?.toLowerCase() === hex.toLowerCase() ? 'active' : ''}"
            style="background:${hex}"
            data-team-color="${side}"
            data-color="${hex}"
            aria-label="Couleur ${hex}">
          </button>
        `
      ).join('');

      const rosterTags = (team.players || [])
        .map(
          (p, i) => `
          <span class="roster-tag">
            ${escapeHtml(p)}
            <button type="button" data-remove-player="${side}" data-player-idx="${i}" aria-label="Retirer">×</button>
          </span>
        `
        )
        .join('');

      return `
        <div class="config-card" data-team-card="${side}">
          <div class="config-card-head">
            <div class="config-card-title">${title}</div>
            <span class="badge-muted">${(team.players || []).length} joueur${(team.players || []).length > 1 ? 's' : ''}</span>
          </div>

          <div class="team-logo-editor">
            <div class="logo-preview-lg">${renderClubLogoHtml(team)}</div>
            <div class="logo-actions">
              <label class="btn-secondary-sm file-btn-label">
                📷 Choisir logo
                <input type="file" accept="image/*" data-logo-input="${side}" hidden />
              </label>
              ${team.logo ? `<button type="button" class="btn-secondary-sm" data-clear-logo="${side}">Retirer</button>` : ''}
            </div>
          </div>

          <div class="field-row">
            <div class="field-group">
              <label>Nom du club</label>
              <input type="text" data-team-field="${side}:name" value="${escapeHtml(team.name)}" placeholder="Ex: RJH Comines" maxlength="34" />
            </div>
            <div class="field-group field-compact">
              <label>Sigle (3-4)</label>
              <input type="text" data-team-field="${side}:shortName" value="${escapeHtml(team.shortName)}" placeholder="RJH" maxlength="4" style="text-transform:uppercase" />
            </div>
          </div>

          <div class="field-group">
            <label>Couleur du club (éclairage sur les visuels 4:5)</label>
            <div class="color-swatches">
              ${swatches}
              <input type="color" class="color-picker-native" data-team-color-picker="${side}" value="${escapeHtml(team.color || '#2563eb')}" title="Couleur personnalisée" />
            </div>
          </div>

          <div class="field-group">
            <label>Effectif / Joueurs (pour sélection en 1 clic au bord du terrain)</label>
            <div class="roster-add-row">
              <input type="text" id="add-player-${side}" placeholder="Ex: #9 Lucas Martin" maxlength="34" />
              <button type="button" class="btn-add-player" data-add-player-btn="${side}">+ Ajouter</button>
            </div>
            <div class="roster-tags">${rosterTags || '<span class="helper-text" style="margin:4px 0 0">Aucun joueur enregistré (saisie libre toujours possible)</span>'}</div>
          </div>

          <div class="team-footer-actions">
            <button type="button" class="btn-save-club" data-save-club="${side}">💾 Enregistrer ce club</button>
            <button type="button" class="btn-bulk-roster" data-bulk-roster="${side}">📋 Coller liste</button>
          </div>
        </div>
      `;
    })
    .join('');

  $('team-editors-container').innerHTML = editors;
  renderSavedClubsList();
}

function renderSponsorLogosList() {
  const logos = Array.isArray(state.sponsorLogos) ? state.sponsorLogos : [];
  $('sponsor-logos-list').innerHTML = logos
    .map(
      (src, i) => `
      <div class="sponsor-logo-chip">
        <img src="${src}" alt="Sponsor ${i + 1}" />
        <button type="button" data-remove-sponsor-idx="${i}" aria-label="Retirer ce sponsor">×</button>
      </div>
    `
    )
    .join('');
  updateClearSponsorsBtn();
}

function updateClearSponsorsBtn() {
  const hasAny = Boolean((state.sponsorsText && state.sponsorsText.trim()) || (state.sponsorLogos && state.sponsorLogos.length > 0));
  $('btn-clear-sponsors').classList.toggle('hidden', !hasAny);
}

function renderSavedClubsList() {
  $('saved-clubs-count').textContent = `${savedClubs.length} club${savedClubs.length > 1 ? 's' : ''}`;
  const listEl = $('saved-clubs-list');

  if (!savedClubs.length) {
    listEl.innerHTML = `<div class="helper-text" style="margin:0">Aucun club enregistré pour le moment. Configurez une équipe ci-dessus puis touchez « Enregistrer ce club ».</div>`;
    return;
  }

  listEl.innerHTML = savedClubs
    .map(
      (club) => `
      <div class="saved-club-row">
        <div class="saved-club-logo">${renderClubLogoHtml(club)}</div>
        <div class="saved-club-info">
          <strong>${escapeHtml(club.name)}</strong>
          <small>${club.shortName || ''} • ${(club.players || []).length} joueur${(club.players || []).length > 1 ? 's' : ''}</small>
        </div>
        <div class="saved-club-btns">
          <button type="button" class="btn-mini-load" data-load-club="${club.id}" data-target-side="home">Dom.</button>
          <button type="button" class="btn-mini-load" data-load-club="${club.id}" data-target-side="away">Ext.</button>
          <button type="button" class="btn-mini-del" data-del-club="${club.id}" aria-label="Supprimer club">✕</button>
        </div>
      </div>
    `
    )
    .join('');
}

// =========================================================================
// EVENT MODAL (CREATE / EDIT)
// =========================================================================

function openEventModal(eventType, existingEvent = null) {
  const typeDef = EVENT_TYPES[eventType] || EVENT_TYPES.announcement;

  // Smart period transitions when triggering Kickoff / Halftime / Fulltime directly
  if (!existingEvent) {
    if (eventType === 'kickoff' && state.timer.period === 'PRE') {
      state.timer = transitionPeriod(state.timer, 'H1', state.halfDuration);
      persist();
      renderLiveView();
    } else if (eventType === 'halftime' && state.timer.period === 'H1') {
      state.timer = transitionPeriod(state.timer, 'HT', state.halfDuration);
      persist();
      renderLiveView();
    } else if (eventType === 'fulltime' && state.timer.period !== 'FT') {
      state.timer = transitionPeriod(state.timer, 'FT', state.halfDuration);
      persist();
      renderLiveView();
    }
  }

  $('ev-id').value = existingEvent ? existingEvent.id : '';
  $('ev-type').value = eventType;
  $('event-modal-icon').textContent = typeDef.icon;
  $('event-modal-title').textContent = existingEvent ? `Modifier — ${typeDef.label}` : typeDef.modalTitle;
  const pInfo = PERIODS[existingEvent?.period || state.timer.period] || PERIODS.H1;
  $('event-modal-period').textContent = pInfo.label;

  // Team Picker
  const teamGroup = $('ev-team-group');
  const neutralBtn = $('btn-pick-neutral');
  if (typeDef.needsTeam) {
    teamGroup.classList.remove('hidden');
    neutralBtn.classList.toggle('hidden', !typeDef.allowNeutral);
    $('pick-logo-home').innerHTML = renderClubLogoHtml(state.home);
    $('pick-name-home').textContent = state.home.name;
    $('pick-logo-away').innerHTML = renderClubLogoHtml(state.away);
    $('pick-name-away').textContent = state.away.name;

    selectedEventSide = existingEvent
      ? existingEvent.side || (typeDef.allowNeutral ? 'neutral' : 'home')
      : typeDef.allowNeutral
      ? 'neutral'
      : state.lastSelectedSide || 'home';
    syncTeamPickerUI();
  } else {
    teamGroup.classList.add('hidden');
    selectedEventSide = 'neutral';
  }

  // Minute Field
  const minGroup = $('ev-minute-group');
  if (typeDef.isMilestone) {
    minGroup.classList.add('hidden');
    $('ev-minute').value = '';
  } else {
    minGroup.classList.remove('hidden');
    const liveMin = formatMatchMinute(getElapsedSeconds(state.timer), state.timer.period, state.halfDuration);
    $('ev-minute').value = existingEvent?.minute || liveMin;
  }

  // Headline (announcement only)
  const hlGroup = $('ev-headline-group');
  if (eventType === 'announcement') {
    hlGroup.classList.remove('hidden');
    $('ev-headline').value = existingEvent?.headline || '';
  } else {
    hlGroup.classList.add('hidden');
    $('ev-headline').value = '';
  }

  // Player Field
  const playerGroup = $('ev-player-group');
  if (typeDef.needsPlayer) {
    playerGroup.classList.remove('hidden');
    $('ev-player-label').textContent =
      eventType === 'goal'
        ? 'Nom du buteur'
        : eventType === 'own_goal'
        ? 'Joueur (but contre son camp)'
        : eventType === 'announcement'
        ? 'Joueur concerné (optionnel)'
        : 'Nom du joueur';
    $('ev-player').value = existingEvent?.player || '';
  } else {
    playerGroup.classList.add('hidden');
    $('ev-player').value = '';
  }

  // Goal Extras (Tag + Assist)
  const goalExtras = $('ev-goal-extras');
  if (eventType === 'goal') {
    goalExtras.classList.remove('hidden');
    selectedGoalTag = existingEvent?.detail || '';
    syncGoalTagsUI();
    $('ev-assist').value = existingEvent?.assist || '';
  } else {
    goalExtras.classList.add('hidden');
    selectedGoalTag = '';
    $('ev-assist').value = '';
  }

  // Substitution Group
  const subGroup = $('ev-sub-group');
  if (typeDef.isSubstitution) {
    subGroup.classList.remove('hidden');
    $('ev-player-out').value = existingEvent?.playerOut || '';
    $('ev-player-in').value = existingEvent?.playerIn || '';
  } else {
    subGroup.classList.add('hidden');
    $('ev-player-out').value = '';
    $('ev-player-in').value = '';
  }

  // Comment
  $('ev-comment').value = existingEvent?.comment || '';

  // Auto Score Checkbox (only on NEW Goal or Own Goal)
  const autoRow = $('ev-autoscore-row');
  if (!existingEvent && typeDef.affectsScore) {
    autoRow.classList.remove('hidden');
    $('ev-autoscore').checked = true;
    updateAutoScoreLabel(eventType);
  } else {
    autoRow.classList.add('hidden');
    $('ev-autoscore').checked = false;
  }

  renderEventRosterChips();
  $('event-modal').classList.remove('hidden');
}

function syncTeamPickerUI() {
  document.querySelectorAll('[data-pick-side]').forEach((btn) => {
    btn.classList.toggle('selected', btn.dataset.pickSide === selectedEventSide);
  });
  updateAutoScoreLabel($('ev-type').value);
  renderEventRosterChips();
}

function updateAutoScoreLabel(eventType) {
  if (eventType === 'goal') {
    const target = selectedEventSide === 'away' ? state.away : state.home;
    $('ev-autoscore-label').textContent = `Ajouter +1 au score de ${target.name}`;
  } else if (eventType === 'own_goal') {
    const target = selectedEventSide === 'away' ? state.home : state.away;
    $('ev-autoscore-label').textContent = `C.S.C. → Ajouter +1 au score de ${target.name}`;
  }
}

function syncGoalTagsUI() {
  document.querySelectorAll('[data-goal-tag]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.goalTag === selectedGoalTag);
  });
}

function renderEventRosterChips() {
  const team = selectedEventSide === 'home' ? state.home : selectedEventSide === 'away' ? state.away : null;
  const players = team?.players || [];

  const renderInto = (containerId, targetInputId) => {
    const box = $(containerId);
    if (!box) return;
    if (!players.length) {
      box.innerHTML = '';
      return;
    }
    box.innerHTML = players
      .map((p) => `<button type="button" class="chip" data-fill-input="${targetInputId}" data-fill-val="${escapeHtml(p)}">${escapeHtml(p)}</button>`)
      .join('');
  };

  renderInto('ev-player-roster', 'ev-player');
  renderInto('ev-assist-roster', 'ev-assist');
  renderInto('ev-sub-out-roster', 'ev-player-out');
  renderInto('ev-sub-in-roster', 'ev-player-in');
}

async function handleEventFormSubmit(e) {
  e.preventDefault();
  const existingId = $('ev-id').value;
  const type = $('ev-type').value;
  const typeDef = EVENT_TYPES[type] || EVENT_TYPES.announcement;

  const side = typeDef.needsTeam ? selectedEventSide : 'neutral';
  if (side === 'home' || side === 'away') {
    state.lastSelectedSide = side;
  }

  // Update score if creating new goal / own goal and toggle checked
  if (!existingId && typeDef.affectsScore && $('ev-autoscore').checked) {
    if (type === 'goal') {
      if (side === 'away') state.away.score += 1;
      else state.home.score += 1;
    } else if (type === 'own_goal') {
      // Own goal by Home credits Away, and vice-versa
      if (side === 'away') state.home.score += 1;
      else state.away.score += 1;
    }
  }

  const eventPayload = {
    id: existingId || `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    type,
    side,
    minute: typeDef.isMilestone ? '' : ($('ev-minute').value || '').trim(),
    period: state.timer.period,
    player: ($('ev-player').value || '').trim(),
    assist: ($('ev-assist').value || '').trim(),
    detail: selectedGoalTag || '',
    playerOut: ($('ev-player-out').value || '').trim(),
    playerIn: ($('ev-player-in').value || '').trim(),
    headline: ($('ev-headline').value || '').trim(),
    comment: ($('ev-comment').value || '').trim(),
    scoreSnapshot: `${state.home.score} - ${state.away.score}`,
    createdAt: Date.now()
  };

  if (existingId) {
    const idx = state.events.findIndex((ev) => ev.id === existingId);
    if (idx >= 0) {
      eventPayload.createdAt = state.events[idx].createdAt;
      eventPayload.period = state.events[idx].period;
      state.events[idx] = eventPayload;
    }
  } else {
    state.events.push(eventPayload);
  }

  persist();
  renderLiveView();
  renderTimelineView();
  closeModal('event-modal');

  await openShareModalForEvent(eventPayload);
}

// =========================================================================
// 4:5 RENDER & WHATSAPP SHARE MODAL
// =========================================================================

async function openShareModalForEvent(event) {
  const canvas = $('render-canvas');
  const { blob, dataUrl } = await renderEventCardToCanvas(canvas, event, state);
  const caption = buildWhatsAppCaption(event, state);

  const safeSlug = `${state.home.shortName || 'DOM'}-${state.away.shortName || 'EXT'}_${event.type}`
    .replace(/[^A-Za-z0-9_-]/g, '')
    .toLowerCase();
  const filename = `matchlive_${safeSlug}_4x5.png`;

  currentSharePayload = { event, blob, filename };

  $('preview-image').src = dataUrl;
  $('share-caption').value = caption;
  $('btn-edit-from-share').classList.toggle('hidden', !state.events.some((ev) => ev.id === event.id));
  $('btn-open-report-from-share').classList.toggle('hidden', event.type !== 'fulltime');
  $('share-modal').classList.remove('hidden');
}

async function handleQuickRecapCard() {
  const recapEvent = {
    id: `recap_${Date.now()}`,
    type: 'recap',
    side: 'neutral',
    minute: formatMatchMinute(getElapsedSeconds(state.timer), state.timer.period, state.halfDuration),
    period: state.timer.period,
    comment: ''
  };
  await openShareModalForEvent(recapEvent);
}

async function handleShareStatsCard() {
  const statsEvent = {
    id: `stats_${Date.now()}`,
    type: 'stats',
    side: 'neutral',
    minute: formatMatchMinute(getElapsedSeconds(state.timer), state.timer.period, state.halfDuration),
    period: state.timer.period,
    comment: ''
  };
  await openShareModalForEvent(statsEvent);
}

// =========================================================================
// MARKDOWN MATCH REPORT MODAL
// =========================================================================

function syncReportModeUI() {
  const isPreview = reportViewMode === 'preview';
  $('report-preview-pane').classList.toggle('hidden', !isPreview);
  $('report-markdown-text').classList.toggle('hidden', isPreview);
  document.querySelectorAll('[data-report-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.reportMode === reportViewMode);
  });
}

function refreshReportContent() {
  const md = generateMatchReportMarkdown(state, reportVariantSeed);
  $('report-markdown-text').value = md;
  $('report-preview-pane').innerHTML = renderMarkdownPreviewHtml(md);
}

function openReportModal(regenerateSeed = false) {
  if (regenerateSeed) reportVariantSeed += 1;
  reportViewMode = 'preview';
  refreshReportContent();
  syncReportModeUI();
  $('report-modal').classList.remove('hidden');
}

function renderStatsView() {
  const pInfo = PERIODS[state.timer.period] || PERIODS.PRE;
  $('stats-subtitle').textContent = `${pInfo.label} • Relevé en direct`;
  $('stats-logo-home').innerHTML = renderClubLogoHtml(state.home);
  $('stats-logo-away').innerHTML = renderClubLogoHtml(state.away);
  $('stats-name-home').textContent = state.home.name || 'Domicile';
  $('stats-name-away').textContent = state.away.name || 'Extérieur';
  $('stats-score-center').textContent = `${state.home.score} - ${state.away.score}`;

  const hs = state.home.stats || createDefaultStats();
  const as = state.away.stats || createDefaultStats();
  const hTotal = (hs.shotsOnTarget || 0) + (hs.shotsOffTarget || 0);
  const aTotal = (as.shotsOnTarget || 0) + (as.shotsOffTarget || 0);
  $('stats-total-home').textContent = `${hTotal} tir${hTotal > 1 ? 's' : ''}`;
  $('stats-total-away').textContent = `${aTotal} tir${aTotal > 1 ? 's' : ''}`;

  const homeColor = state.home.color || '#dc2626';
  const awayColor = state.away.color || '#2563eb';

  $('stats-rows-container').innerHTML = STAT_FIELDS.map((field) => {
    const hv = Number(hs[field.key]) || 0;
    const av = Number(as[field.key]) || 0;
    const tot = hv + av;
    const hp = tot > 0 ? Math.round((hv / tot) * 100) : 50;
    const ap = tot > 0 ? 100 - hp : 50;
    const hOpacity = tot > 0 ? 1 : 0.25;
    const aOpacity = tot > 0 ? 1 : 0.25;

    return `
      <div class="stat-row-card">
        <div class="stat-row-header">
          <span class="stat-row-value stat-row-value-home">${hv}</span>
          <span class="stat-row-label">${field.icon} ${field.label}</span>
          <span class="stat-row-value stat-row-value-away">${av}</span>
        </div>
        <div class="stat-bar-track">
          <div class="stat-bar-fill" style="width:${hp}%;background:${homeColor};opacity:${hOpacity};border-radius:999px 0 0 999px"></div>
          <div class="stat-bar-fill" style="width:${ap}%;background:${awayColor};opacity:${aOpacity};border-radius:0 999px 999px 0"></div>
        </div>
        <div class="stat-row-controls">
          <div class="stat-side-btns">
            <button type="button" class="stat-btn-minus" data-stat-side="home" data-stat-key="${field.key}" data-stat-delta="-1" aria-label="Retirer ${field.label} domicile">−</button>
            <button type="button" class="stat-btn-plus" data-stat-side="home" data-stat-key="${field.key}" data-stat-delta="1" style="border-color:${homeColor}">+1 ${escapeHtml(state.home.shortName || 'DOM')}</button>
          </div>
          <div class="stat-side-btns stat-side-btns-away">
            <button type="button" class="stat-btn-plus" data-stat-side="away" data-stat-key="${field.key}" data-stat-delta="1" style="border-color:${awayColor}">+1 ${escapeHtml(state.away.shortName || 'EXT')}</button>
            <button type="button" class="stat-btn-minus" data-stat-side="away" data-stat-key="${field.key}" data-stat-delta="-1" aria-label="Retirer ${field.label} extérieur">−</button>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

// =========================================================================
// NAVIGATION & MODAL HELPERS
// =========================================================================

function switchTab(tab) {
  activeTab = tab;
  document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
  $(`view-${tab}`).classList.add('active');
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });

  if (tab === 'timeline') renderTimelineView();
  if (tab === 'stats') renderStatsView();
  if (tab === 'setup') renderSetupView();
  if (tab === 'live') renderLiveView();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function closeModal(id) {
  $(id).classList.add('hidden');
}

// =========================================================================
// EVENT LISTENERS WIRING
// =========================================================================

function bindEvents() {
  // Bottom Nav
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Top Header buttons
  $('btn-open-config-quick').addEventListener('click', () => switchTab('setup'));
  $('btn-quick-scorecard').addEventListener('click', handleQuickRecapCard);
  $('btn-timeline-recap').addEventListener('click', handleQuickRecapCard);
  $('btn-open-guide').addEventListener('click', () => $('guide-modal').classList.remove('hidden'));

  // Markdown Match Report buttons
  $('btn-open-report-live').addEventListener('click', () => openReportModal(false));
  $('btn-timeline-report').addEventListener('click', () => openReportModal(false));
  $('btn-open-report-from-share').addEventListener('click', () => {
    closeModal('share-modal');
    openReportModal(false);
  });

  document.querySelectorAll('[data-report-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      reportViewMode = btn.dataset.reportMode;
      if (reportViewMode === 'preview') {
        $('report-preview-pane').innerHTML = renderMarkdownPreviewHtml($('report-markdown-text').value);
      }
      syncReportModeUI();
    });
  });

  $('report-markdown-text').addEventListener('input', (e) => {
    $('report-preview-pane').innerHTML = renderMarkdownPreviewHtml(e.target.value);
  });

  $('btn-report-regenerate').addEventListener('click', () => {
    reportVariantSeed += 1;
    refreshReportContent();
    showToast('Nouvelle formulation générée !');
  });

  $('btn-report-copy').addEventListener('click', async () => {
    const ok = await copyTextToClipboard($('report-markdown-text').value);
    showToast(ok ? 'Rapport Markdown copié !' : 'Impossible de copier le rapport');
  });

  $('btn-report-download').addEventListener('click', () => {
    const markdown = $('report-markdown-text').value;
    const filename = buildReportFilename(state);
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    downloadBlob(blob, filename);
    showToast(`Fichier ${filename} téléchargé !`);
  });

  $('btn-report-share').addEventListener('click', async () => {
    const markdown = $('report-markdown-text').value;
    const filename = buildReportFilename(state);
    const res = await shareMarkdownNative({
      markdown,
      filename,
      title: `Rapport — ${state.home.name} vs ${state.away.name}`
    });
    if (res.fallback) {
      showToast('Fichier .md téléchargé + Markdown copié !', 3200);
    }
  });

  // Stats tab buttons
  $('btn-share-stats').addEventListener('click', handleShareStatsCard);
  $('btn-share-stats-bottom').addEventListener('click', handleShareStatsCard);
  $('btn-reset-stats').addEventListener('click', () => {
    if (!confirm('Remettre toutes les statistiques (tirs, corners, hors-jeu) à zéro ?')) return;
    state.home.stats = createDefaultStats();
    state.away.stats = createDefaultStats();
    persist();
    renderStatsView();
    showToast('Statistiques remises à zéro');
  });
  $('stats-rows-container').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-stat-key]');
    if (!btn) return;
    const side = btn.dataset.statSide;
    const key = btn.dataset.statKey;
    const delta = parseInt(btn.dataset.statDelta, 10);
    if (!state[side].stats) state[side].stats = createDefaultStats();
    state[side].stats[key] = Math.max(0, (Number(state[side].stats[key]) || 0) + delta);
    persist();
    renderStatsView();
  });

  // Manual Score Steppers (+/-)
  document.querySelectorAll('[data-score-side]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const side = btn.dataset.scoreSide;
      const delta = parseInt(btn.dataset.delta, 10);
      state[side].score = Math.max(0, (Number(state[side].score) || 0) + delta);
      persist();
      renderLiveView();
    });
  });

  // Chrono Play / Pause
  $('btn-toggle-timer').addEventListener('click', () => {
    if (state.timer.running) {
      state.timer = pauseTimer(state.timer);
    } else {
      state.timer = startTimer(state.timer);
    }
    persist();
    renderLiveView();
  });

  // Chrono Nudge -1m / +1m
  $('btn-minus-1m').addEventListener('click', () => {
    state.timer = adjustTimerSeconds(state.timer, -60);
    persist();
    updateClockDisplay();
  });
  $('btn-plus-1m').addEventListener('click', () => {
    state.timer = adjustTimerSeconds(state.timer, 60);
    persist();
    updateClockDisplay();
  });

  // Next Period button
  $('btn-next-period').addEventListener('click', () => {
    const curr = PERIODS[state.timer.period];
    if (!curr || !curr.next) return;
    state.timer = transitionPeriod(state.timer, curr.next, state.halfDuration);
    persist();
    renderLiveView();
    if (curr.next === 'HT') {
      showToast('Mi-temps ! Touchez « Mi-temps » pour créer le visuel 4:5');
    } else if (curr.next === 'FT') {
      showToast('Fin du match ! Créez le visuel 4:5 ou l’Article MD', 3400);
    } else if (curr.next === 'H2') {
      showToast('2e mi-temps lancée !');
    } else if (curr.next === 'H1') {
      showToast("Coup d'envoi — chrono démarré !");
    }
  });

  // Period Stepper tabs
  document.querySelectorAll('.period-step').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.period;
      if (target === state.timer.period) return;
      state.timer = transitionPeriod(state.timer, target, state.halfDuration);
      persist();
      renderLiveView();
    });
  });

  // Edit Chrono Modal
  $('btn-edit-time').addEventListener('click', () => {
    const sec = getElapsedSeconds(state.timer);
    $('time-minutes').value = Math.floor(sec / 60);
    $('time-seconds').value = sec % 60;
    $('time-modal').classList.remove('hidden');
  });

  $('time-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const m = Math.max(0, parseInt($('time-minutes').value, 10) || 0);
    const s = Math.max(0, Math.min(59, parseInt($('time-seconds').value, 10) || 0));
    state.timer = setTimerExactSeconds(state.timer, m * 60 + s);
    persist();
    updateClockDisplay();
    closeModal('time-modal');
    showToast(`Chrono réglé sur ${formatClock(m * 60 + s)}`);
  });

  document.querySelectorAll('[data-preset-time]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = btn.dataset.presetTime;
      const half = Number(state.halfDuration) || 45;
      if (preset === '0') {
        $('time-minutes').value = 0;
        $('time-seconds').value = 0;
      } else if (preset === 'half') {
        $('time-minutes').value = half;
        $('time-seconds').value = 0;
      } else if (preset === 'full') {
        $('time-minutes').value = half * 2;
        $('time-seconds').value = 0;
      }
    });
  });

  // All Event & Milestone Trigger Buttons
  document.querySelectorAll('[data-event-type]').forEach((btn) => {
    btn.addEventListener('click', () => openEventModal(btn.dataset.eventType));
  });

  // Last Event Quick Re-Share
  $('btn-reshare-last').addEventListener('click', () => {
    const last = state.events[state.events.length - 1];
    if (last) openShareModalForEvent(last);
  });

  // Close Modals (buttons + backdrop click)
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
  });
  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.classList.add('hidden');
    });
  });

  // Event Modal internal actions
  document.querySelectorAll('[data-pick-side]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedEventSide = btn.dataset.pickSide;
      syncTeamPickerUI();
    });
  });

  $('ev-min-minus').addEventListener('click', () => {
    $('ev-minute').value = nudgeMinuteString($('ev-minute').value, -1);
  });
  $('ev-min-plus').addEventListener('click', () => {
    $('ev-minute').value = nudgeMinuteString($('ev-minute').value, 1);
  });

  document.querySelectorAll('[data-goal-tag]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedGoalTag = btn.dataset.goalTag;
      syncGoalTagsUI();
    });
  });

  document.querySelectorAll('[data-fill-headline]').forEach((btn) => {
    btn.addEventListener('click', () => {
      $('ev-headline').value = btn.dataset.fillHeadline;
    });
  });

  // Delegate Roster Chip clicks inside Event Modal
  $('event-form').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-fill-input]');
    if (!chip) return;
    const input = $(chip.dataset.fillInput);
    if (input) input.value = chip.dataset.fillVal;
  });

  $('event-form').addEventListener('submit', handleEventFormSubmit);

  // Share Modal Buttons
  $('btn-copy-caption').addEventListener('click', async () => {
    const ok = await copyTextToClipboard($('share-caption').value);
    showToast(ok ? 'Message copié !' : 'Impossible de copier le texte');
  });

  $('btn-share-native').addEventListener('click', async () => {
    if (!currentSharePayload) return;
    const text = $('share-caption').value;
    const res = await shareImageNative({
      blob: currentSharePayload.blob,
      filename: currentSharePayload.filename,
      title: `${state.home.name} vs ${state.away.name}`,
      text
    });
    if (res.method === 'native-file-copied') {
      showToast('Image partagée • Message copié dans le presse-papiers !', 3400);
    } else if (res.fallback) {
      showToast('Image 4:5 téléchargée + message copié (prêt pour WhatsApp) !', 3400);
    }
  });

  $('btn-download-png').addEventListener('click', () => {
    if (!currentSharePayload) return;
    downloadBlob(currentSharePayload.blob, currentSharePayload.filename);
    showToast('Image 4:5 enregistrée !');
  });

  $('btn-edit-from-share').addEventListener('click', () => {
    if (!currentSharePayload?.event) return;
    const target = state.events.find((ev) => ev.id === currentSharePayload.event.id);
    if (!target) return;
    closeModal('share-modal');
    openEventModal(target.type, target);
  });

  // Timeline delegated actions
  $('timeline-list').addEventListener('click', (e) => {
    const shareBtn = e.target.closest('[data-tl-share]');
    if (shareBtn) {
      const ev = state.events.find((x) => x.id === shareBtn.dataset.tlShare);
      if (ev) openShareModalForEvent(ev);
      return;
    }
    const editBtn = e.target.closest('[data-tl-edit]');
    if (editBtn) {
      const ev = state.events.find((x) => x.id === editBtn.dataset.tlEdit);
      if (ev) openEventModal(ev.type, ev);
      return;
    }
    const delBtn = e.target.closest('[data-tl-del]');
    if (delBtn) {
      const id = delBtn.dataset.tlDel;
      const ev = state.events.find((x) => x.id === id);
      if (!ev) return;
      if (!confirm('Supprimer cet événement du fil du match ?')) return;
      state.events = state.events.filter((x) => x.id !== id);
      persist();
      renderLiveView();
      renderTimelineView();
      showToast('Événement supprimé');
    }
  });

  // Setup: Match info fields
  $('cfg-competition').addEventListener('input', (e) => {
    state.competition = e.target.value;
    persist();
    renderLiveView();
  });
  $('cfg-venue').addEventListener('input', (e) => {
    state.venue = e.target.value;
    persist();
  });
  $('cfg-half-duration').addEventListener('change', (e) => {
    state.halfDuration = parseInt(e.target.value, 10) || 45;
    persist();
    updateClockDisplay();
    showToast(`Durée d'une mi-temps : ${state.halfDuration} min`);
  });

  // Setup: Sponsors
  $('cfg-sponsors-text').addEventListener('input', (e) => {
    state.sponsorsText = e.target.value;
    persist();
    updateClearSponsorsBtn();
  });

  $('input-sponsor-logo').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!Array.isArray(state.sponsorLogos)) state.sponsorLogos = [];
    if (state.sponsorLogos.length >= 6) {
      showToast('Maximum 6 logos sponsors par match');
      e.target.value = '';
      return;
    }
    try {
      const dataUrl = await compressLogoFile(file, 280);
      state.sponsorLogos.push(dataUrl);
      persist();
      renderSponsorLogosList();
      showToast('Logo sponsor ajouté !');
    } catch (err) {
      showToast(err.message || 'Erreur lors du chargement du logo sponsor');
    }
    e.target.value = '';
  });

  $('sponsor-logos-list').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-remove-sponsor-idx]');
    if (!btn) return;
    const idx = parseInt(btn.dataset.removeSponsorIdx, 10);
    state.sponsorLogos.splice(idx, 1);
    persist();
    renderSponsorLogosList();
  });

  $('btn-clear-sponsors').addEventListener('click', () => {
    state.sponsorsText = '';
    state.sponsorLogos = [];
    $('cfg-sponsors-text').value = '';
    persist();
    renderSponsorLogosList();
    showToast('Sponsors effacés');
  });

  // Swap Home & Away
  $('btn-swap-teams').addEventListener('click', () => {
    const tmp = state.home;
    state.home = state.away;
    state.away = tmp;
    persist();
    renderLiveView();
    renderSetupView();
    showToast('Équipes Domicile & Extérieur inversées');
  });

  // Delegated Team Editor Listeners
  const teamContainer = $('team-editors-container');

  teamContainer.addEventListener('input', (e) => {
    const fieldSpec = e.target.dataset.teamField;
    if (fieldSpec) {
      const [side, prop] = fieldSpec.split(':');
      let val = e.target.value;
      if (prop === 'shortName') val = val.toUpperCase().slice(0, 4);
      state[side][prop] = val;
      if (prop === 'name' && (!state[side].shortName || state[side].shortName.length <= 3)) {
        // Keep shortName synced if user hasn't customized it differently
        const auto = makeShortCode(val);
        const shortInput = teamContainer.querySelector(`[data-team-field="${side}:shortName"]`);
        if (shortInput && document.activeElement !== shortInput) {
          state[side].shortName = auto;
          shortInput.value = auto;
        }
      }
      persist();
      renderLiveView();
      return;
    }

    const pickerSide = e.target.dataset.teamColorPicker;
    if (pickerSide) {
      state[pickerSide].color = e.target.value;
      persist();
      renderLiveView();
    }
  });

  teamContainer.addEventListener('change', async (e) => {
    const logoSide = e.target.dataset.logoInput;
    if (!logoSide) return;
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressLogoFile(file);
      state[logoSide].logo = dataUrl;
      persist();
      renderLiveView();
      renderSetupView();
      showToast('Logo importé !');
    } catch (err) {
      showToast(err.message || 'Erreur lors du chargement du logo');
    }
  });

  teamContainer.addEventListener('click', (e) => {
    const swatch = e.target.closest('[data-team-color]');
    if (swatch) {
      const side = swatch.dataset.teamColor;
      state[side].color = swatch.dataset.color;
      persist();
      renderLiveView();
      renderSetupView();
      return;
    }

    const clearLogoBtn = e.target.closest('[data-clear-logo]');
    if (clearLogoBtn) {
      const side = clearLogoBtn.dataset.clearLogo;
      state[side].logo = '';
      persist();
      renderLiveView();
      renderSetupView();
      return;
    }

    const addPlayerBtn = e.target.closest('[data-add-player-btn]');
    if (addPlayerBtn) {
      const side = addPlayerBtn.dataset.addPlayerBtn;
      const input = $(`add-player-${side}`);
      const val = (input?.value || '').trim();
      if (!val) return;
      state[side].players.push(val);
      persist();
      renderSetupView();
      $(`add-player-${side}`)?.focus();
      return;
    }

    const removePlayerBtn = e.target.closest('[data-remove-player]');
    if (removePlayerBtn) {
      const side = removePlayerBtn.dataset.removePlayer;
      const idx = parseInt(removePlayerBtn.dataset.playerIdx, 10);
      state[side].players.splice(idx, 1);
      persist();
      renderSetupView();
      return;
    }

    const bulkBtn = e.target.closest('[data-bulk-roster]');
    if (bulkBtn) {
      const side = bulkBtn.dataset.bulkRoster;
      const raw = prompt(
        `Collez les noms des joueurs pour ${state[side].name} (un joueur par ligne ou séparés par des virgules) :`
      );
      if (!raw) return;
      const names = raw
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (!names.length) return;
      const existing = new Set(state[side].players.map((p) => p.toLowerCase()));
      names.forEach((n) => {
        if (!existing.has(n.toLowerCase())) {
          state[side].players.push(n);
          existing.add(n.toLowerCase());
        }
      });
      persist();
      renderSetupView();
      showToast(`${names.length} joueur(s) ajouté(s) !`);
      return;
    }

    const saveClubBtn = e.target.closest('[data-save-club]');
    if (saveClubBtn) {
      const side = saveClubBtn.dataset.saveClub;
      savedClubs = upsertSavedClub(state[side]);
      renderSavedClubsList();
      showToast(`Club « ${state[side].name} » sauvegardé !`);
    }
  });

  // Saved Clubs List actions
  $('saved-clubs-list').addEventListener('click', (e) => {
    const loadBtn = e.target.closest('[data-load-club]');
    if (loadBtn) {
      const club = savedClubs.find((c) => c.id === loadBtn.dataset.loadClub);
      const side = loadBtn.dataset.targetSide;
      if (!club || !side) return;
      state[side] = {
        ...state[side],
        name: club.name,
        shortName: club.shortName || makeShortCode(club.name),
        color: club.color || '#2563eb',
        logo: club.logo || '',
        players: Array.isArray(club.players) ? [...club.players] : []
      };
      persist();
      renderLiveView();
      renderSetupView();
      showToast(`${club.name} chargé en ${side === 'home' ? 'Domicile' : 'Extérieur'}`);
      return;
    }

    const delBtn = e.target.closest('[data-del-club]');
    if (delBtn) {
      if (!confirm('Supprimer ce club de votre bibliothèque ?')) return;
      savedClubs = deleteSavedClub(delBtn.dataset.delClub);
      renderSavedClubsList();
      showToast('Club supprimé');
    }
  });

  // Reset Match
  $('btn-reset-match').addEventListener('click', () => {
    if (!confirm('Démarrer un nouveau match ? Le score, le chrono et le fil seront remis à zéro (vos équipes et clubs sauvegardés restent conservés).')) {
      return;
    }
    const def = createDefaultMatchState();
    state.home.score = 0;
    state.away.score = 0;
    state.home.stats = createDefaultStats();
    state.away.stats = createDefaultStats();
    state.timer = def.timer;
    state.events = [];
    state.sponsorsText = '';
    state.sponsorLogos = [];
    persist();
    renderLiveView();
    renderTimelineView();
    renderStatsView();
    switchTab('live');
    showToast('Nouveau match prêt !');
  });

  // Export / Import Clubs JSON
  $('btn-export-clubs').addEventListener('click', () => {
    const payload = JSON.stringify({ exportedAt: new Date().toISOString(), clubs: savedClubs }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    downloadBlob(blob, 'matchlive_clubs_sauvegarde.json');
    showToast('Sauvegarde des clubs téléchargée !');
  });

  $('input-import-clubs').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        const list = Array.isArray(parsed) ? parsed : parsed.clubs;
        if (!Array.isArray(list)) throw new Error('Format invalide');
        list.forEach((c) => {
          savedClubs = upsertSavedClub(c);
        });
        saveSavedClubs(savedClubs);
        renderSavedClubsList();
        showToast(`${list.length} club(s) importé(s) !`);
      } catch (_) {
        showToast('Fichier de sauvegarde invalide');
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  });

  // Keep stopwatch fresh when returning from WhatsApp or waking iPhone screen
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) updateClockDisplay();
  });
}

// =========================================================================
// BOOTSTRAP
// =========================================================================

function registerServiceWorker() {
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

function init() {
  bindEvents();
  renderLiveView();
  renderTimelineView();
  registerServiceWorker();
  setInterval(updateClockDisplay, 500);
}

init();
