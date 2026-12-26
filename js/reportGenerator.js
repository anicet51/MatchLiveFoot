import { APP_SIGNATURE } from './constants.js';

/**
 * Parse a match minute string like "42'", "45+2'", "90+4'" into a sortable numeric value.
 */
function parseMinuteValue(minStr) {
  const raw = String(minStr || '').trim().replace(/'/g, '');
  const added = raw.match(/^(\d+)\+(\d+)$/);
  if (added) {
    return parseInt(added[1], 10) + parseInt(added[2], 10) * 0.01;
  }
  const num = parseInt(raw, 10);
  return Number.isNaN(num) ? null : num;
}

/**
 * Parse the base integer minute (ignoring stoppage decimals) for phase checks.
 */
function parseBaseMinute(minStr) {
  const raw = String(minStr || '').trim().replace(/'/g, '');
  const m = raw.match(/^(\d+)/);
  return m ? parseInt(m[1], 10) : null;
}

/**
 * Pick an element deterministically or randomly from an array using a seed.
 */
function pickVariant(list, seed) {
  if (!list.length) return '';
  const idx = Math.abs(seed) % list.length;
  return list[idx];
}

/**
 * Format today's date in French (e.g. "26 décembre 2026").
 */
function formatFrenchDate(date = new Date()) {
  try {
    return new Intl.DateTimeFormat('fr-BE', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    }).format(date);
  } catch (_) {
    return date.toLocaleDateString('fr-FR');
  }
}

/**
 * Format an ISO-ish short date for filenames (e.g. "2026-12-26").
 */
export function buildReportFilename(match) {
  const slug = `${match.home?.shortName || 'dom'}-${match.away?.shortName || 'ext'}`
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `rapport_${slug}_${y}-${m}-${day}.md`;
}

/**
 * Normalize and sort match events chronologically while preserving insertion order on ties.
 */
function getSortedEvents(match) {
  const list = Array.isArray(match.events) ? match.events : [];
  return list
    .map((ev, index) => ({ ...ev, _idx: index, _minVal: parseMinuteValue(ev.minute) }))
    .sort((a, b) => {
      if (a.type === 'kickoff' && b.type !== 'kickoff') return -1;
      if (b.type === 'kickoff' && a.type !== 'kickoff') return 1;
      if (a.type === 'fulltime' && b.type !== 'fulltime') return 1;
      if (b.type === 'fulltime' && a.type !== 'fulltime') return -1;

      const periodOrder = { PRE: 0, H1: 1, HT: 2, H2: 3, FT: 4 };
      const pa = periodOrder[a.period] ?? 2;
      const pb = periodOrder[b.period] ?? 2;
      if (pa !== pb) return pa - pb;

      if (a._minVal !== null && b._minVal !== null && a._minVal !== b._minVal) {
        return a._minVal - b._minVal;
      }
      return (a.createdAt || a._idx) - (b.createdAt || b._idx);
    });
}

function getCreditedSide(ev) {
  if (ev.type === 'own_goal') {
    return ev.side === 'home' ? 'away' : 'home';
  }
  return ev.side;
}

function isFirstHalfEvent(ev, halfDuration) {
  if (ev.period === 'PRE' || ev.period === 'H1') return true;
  if (ev.period === 'H2' || ev.period === 'FT') return false;
  if (ev.period === 'HT') return ev.type !== 'substitution';
  const base = parseBaseMinute(ev.minute);
  if (base !== null) return base <= halfDuration;
  return true;
}

function cleanPlayerName(name, fallback = 'un joueur') {
  const trimmed = String(name || '').trim();
  return trimmed || fallback;
}

function formatGoalDetailPhrase(detail) {
  const d = String(detail || '').trim().toLowerCase();
  if (!d) return '';
  if (d.includes('penalty')) return 'sur penalty';
  if (d.includes('coup franc')) return 'sur coup franc';
  if (d.includes('tête') || d.includes('tete')) return 'de la tête';
  if (d.includes('corner')) return 'à la suite d’un corner';
  return detail.toLowerCase();
}

function formatGoalTagShort(ev) {
  if (ev.type === 'own_goal') return ' (CSC)';
  const d = String(ev.detail || '').trim().toLowerCase();
  if (d.includes('penalty')) return ' (pen.)';
  if (d.includes('coup franc')) return ' (cf.)';
  if (d.includes('tête') || d.includes('tete')) return ' (tête)';
  return '';
}

function computeTopScorers(goals, match) {
  const counts = new Map();
  for (const g of goals) {
    if (g.type !== 'goal') continue;
    const player = String(g.player || '').trim();
    if (!player) continue;
    const side = g.side === 'away' ? 'away' : 'home';
    const key = `${side}::${player.toLowerCase()}`;
    const prev = counts.get(key) || { player, side, team: match[side]?.name || '', count: 0 };
    prev.count += 1;
    counts.set(key, prev);
  }
  return Array.from(counts.values())
    .filter((entry) => entry.count >= 2)
    .sort((a, b) => b.count - a.count);
}

function analyzeMatchScenario(match, sortedEvents) {
  const hs = Number(match.home?.score) || 0;
  const as = Number(match.away?.score) || 0;
  const diff = Math.abs(hs - as);
  const totalGoals = hs + as;
  const halfDuration = Number(match.halfDuration) || 45;

  const winnerSide = hs > as ? 'home' : as > hs ? 'away' : null;
  const loserSide = winnerSide === 'home' ? 'away' : winnerSide === 'away' ? 'home' : null;
  const winner = winnerSide ? match[winnerSide] : null;
  const loser = loserSide ? match[loserSide] : null;

  // Compute running scores and detect comeback / late winner
  let rHome = 0;
  let rAway = 0;
  let htHome = 0;
  let htAway = 0;
  let winnerTrailed = false;
  let lateWinner = false;
  let firstGoalEvent = null;

  const scoringEvents = sortedEvents.filter((e) => e.type === 'goal' || e.type === 'own_goal');
  for (const ev of scoringEvents) {
    if (!firstGoalEvent) firstGoalEvent = ev;
    const credited = getCreditedSide(ev);
    if (credited === 'home') rHome += 1;
    else rAway += 1;

    if (isFirstHalfEvent(ev, halfDuration)) {
      htHome = rHome;
      htAway = rAway;
    }

    if (winnerSide) {
      if (winnerSide === 'home' && rHome < rAway) winnerTrailed = true;
      if (winnerSide === 'away' && rAway < rHome) winnerTrailed = true;
    }
  }

  // Detect late decisive goal (last 10 min of regulation or stoppage time)
  if (winnerSide && scoringEvents.length > 0) {
    const lastGoal = scoringEvents[scoringEvents.length - 1];
    const lastCredited = getCreditedSide(lastGoal);
    const baseMin = parseBaseMinute(lastGoal.minute);
    if (lastCredited === winnerSide && baseMin !== null && baseMin >= halfDuration * 2 - 10) {
      lateWinner = true;
    }
  }

  const hasReliableHtScore = scoringEvents.length === totalGoals && (
    sortedEvents.some((e) => e.type === 'halftime' || e.period === 'HT' || e.period === 'H2' || e.period === 'FT')
  );

  const topScorers = computeTopScorers(scoringEvents, match);

  return {
    hs,
    as,
    diff,
    totalGoals,
    halfDuration,
    winnerSide,
    loserSide,
    winner,
    loser,
    htHome,
    htAway,
    hasReliableHtScore,
    winnerTrailed,
    lateWinner,
    firstGoalEvent,
    scoringEvents,
    topScorers
  };
}

function buildHeadline(match, scenario, variantSeed) {
  const hName = match.home?.name || 'Domicile';
  const aName = match.away?.name || 'Extérieur';
  const scoreStr = `${scenario.hs}-${scenario.as}`;

  if (scenario.winner) {
    const wName = scenario.winner.name;
    const lName = scenario.loser.name;

    if (scenario.winnerTrailed) {
      return pickVariant([
        `${wName} renverse ${lName} au bout du suspense (${scoreStr})`,
        `Quelle remontée ! ${wName} vient à bout de ${lName} (${scoreStr})`,
        `${wName} fait plier ${lName} après avoir été mené (${scoreStr})`
      ], variantSeed);
    }

    if (scenario.lateWinner && scenario.diff === 1) {
      return pickVariant([
        `${wName} arrache la victoire sur le fil face à ${lName} (${scoreStr})`,
        `Dénouement tardif : ${wName} s’offre ${lName} (${scoreStr})`,
        `${wName} s’impose au courage devant ${lName} (${scoreStr})`
      ], variantSeed);
    }

    if (scenario.diff >= 3) {
      return pickVariant([
        `Festival de ${wName}, net vainqueur de ${lName} (${scoreStr})`,
        `${wName} déroule et s’impose largement face à ${lName} (${scoreStr})`,
        `Démonstration de force : ${wName} domine ${lName} (${scoreStr})`
      ], variantSeed);
    }

    if (scenario.diff === 2) {
      return pickVariant([
        `Succès maîtrisé de ${wName} face à ${lName} (${scoreStr})`,
        `${wName} assure l’essentiel devant ${lName} (${scoreStr})`,
        `${wName} fait la différence contre ${lName} (${scoreStr})`
      ], variantSeed);
    }

    return pickVariant([
      `${wName} l’emporte d’une courte tête face à ${lName} (${scoreStr})`,
      `Précieuse victoire de ${wName} devant ${lName} (${scoreStr})`,
      `${wName} s’impose sur la plus petite des marges contre ${lName} (${scoreStr})`
    ], variantSeed);
  }

  // Draw scenarios
  if (scenario.totalGoals === 0) {
    return pickVariant([
      `Score vierge entre ${hName} et ${aName} (${scoreStr})`,
      `Duel fermé : ${hName} et ${aName} se neutralisent (${scoreStr})`,
      `Aucun vainqueur ni but entre ${hName} et ${aName} (${scoreStr})`
    ], variantSeed);
  }

  if (scenario.totalGoals >= 4) {
    return pickVariant([
      `Match fou et partage spectaculaire entre ${hName} et ${aName} (${scoreStr})`,
      `Pluie de buts : ${hName} et ${aName} dos à dos (${scoreStr})`,
      `Un nul à rebondissements entre ${hName} et ${aName} (${scoreStr})`
    ], variantSeed);
  }

  return pickVariant([
    `${hName} et ${aName} se partagent les points (${scoreStr})`,
    `Parité entre ${hName} et ${aName} (${scoreStr})`,
    `Dos à dos : ${hName} et ${aName} ne parviennent pas à se départager (${scoreStr})`
  ], variantSeed);
}

function buildLeadParagraph(match, scenario, dateStr, variantSeed) {
  const hName = match.home?.name || 'Domicile';
  const aName = match.away?.name || 'Extérieur';
  const comp = (match.competition || '').trim();
  const venue = (match.venue || '').trim();
  const contextParts = [];
  if (comp) contextParts.push(`dans le cadre de **${comp}**`);
  if (venue) {
    const venuePrep = /^stade\b/i.test(venue) ? 'au' : 'à';
    contextParts.push(`${venuePrep} **${venue}**`);
  }
  const contextStr = contextParts.length ? ` ${contextParts.join(', ')}` : '';

  let outcomePhrase = '';
  if (scenario.winner) {
    const winSideLabel = scenario.winnerSide === 'home' ? 'à domicile' : 'en déplacement';
    if (scenario.winnerTrailed) {
      outcomePhrase = `**${scenario.winner.name}** a signé une belle réaction de caractère pour s’imposer ${winSideLabel} face à **${scenario.loser.name}** (${scenario.hs}-${scenario.as}).`;
    } else if (scenario.diff >= 3) {
      outcomePhrase = `**${scenario.winner.name}** n’a laissé aucune chance à **${scenario.loser.name}** en s’imposant largement ${winSideLabel} (${scenario.hs}-${scenario.as}).`;
    } else if (scenario.diff === 1) {
      outcomePhrase = `au terme d’un duel disputé, **${scenario.winner.name}** a pris le dessus ${winSideLabel} sur **${scenario.loser.name}** (${scenario.hs}-${scenario.as}).`;
    } else {
      outcomePhrase = `**${scenario.winner.name}** a fait parler son efficacité pour l’emporter ${winSideLabel} devant **${scenario.loser.name}** (${scenario.hs}-${scenario.as}).`;
    }
  } else if (scenario.totalGoals === 0) {
    outcomePhrase = `**${hName}** et **${aName}** se sont quittés sur un score nul et vierge (0-0), les deux défenses ayant pris le pas sur les attaques.`;
  } else {
    outcomePhrase = `**${hName}** et **${aName}** se sont séparés sur un partage (${scenario.hs}-${scenario.as}) au terme d’une rencontre animée.`;
  }

  const opener = pickVariant([
    `Ce ${dateStr}${contextStr}, `,
    `À l’occasion de cette rencontre disputée ce ${dateStr}${contextStr}, `,
    `C’est ce ${dateStr}${contextStr} que `
  ], variantSeed);

  let lead = `${opener}${outcomePhrase}`;
  if (scenario.hasReliableHtScore && scenario.totalGoals > 0) {
    lead += ` À la pause, le tableau d’affichage indiquait déjà **${scenario.htHome}-${scenario.htAway}**.`;
  }
  return lead;
}

function narrateSingleEvent(ev, match, runningScore, seedOffset) {
  const team = ev.side === 'home' ? match.home : ev.side === 'away' ? match.away : null;
  const teamName = team?.name || '';
  const minPrefix = ev.minute ? `**${ev.minute}**` : '';
  const comment = String(ev.comment || '').trim();
  const commentSuffix = comment ? ` *« ${comment} »*` : '';

  if (ev.type === 'goal') {
    const creditedSide = ev.side === 'away' ? 'away' : 'home';
    const wasTied = runningScore.home === runningScore.away;
    if (creditedSide === 'home') runningScore.home += 1;
    else runningScore.away += 1;

    const scorer = cleanPlayerName(ev.player, `un joueur de ${teamName}`);
    const detailPhrase = formatGoalDetailPhrase(ev.detail);
    const assistPhrase = ev.assist ? `, servi par ${ev.assist.trim()}` : '';
    const isOpening = runningScore.home + runningScore.away === 1;
    const isEqualizer = runningScore.home === runningScore.away;
    const scoreTag = `(**${runningScore.home}-${runningScore.away}**)`;

    let sentence = '';
    if (isOpening) {
      sentence = pickVariant([
        `À la ${minPrefix}, **${scorer}** (${teamName}) débloque la rencontre${detailPhrase ? ` ${detailPhrase}` : ''}${assistPhrase} ${scoreTag}.`,
        `L’ouverture du score intervient à la ${minPrefix} : **${scorer}** trouve la faille pour ${teamName}${detailPhrase ? ` ${detailPhrase}` : ''}${assistPhrase} ${scoreTag}.`
      ], seedOffset);
    } else if (isEqualizer) {
      sentence = pickVariant([
        `Mais à la ${minPrefix}, **${scorer}** (${teamName}) remet les deux équipes à égalité${detailPhrase ? ` ${detailPhrase}` : ''}${assistPhrase} ${scoreTag}.`,
        `Réaction immédiate ou presque : à la ${minPrefix}, **${scorer}** égalise pour ${teamName}${detailPhrase ? ` ${detailPhrase}` : ''}${assistPhrase} ${scoreTag}.`
      ], seedOffset);
    } else if (wasTied) {
      sentence = pickVariant([
        `À la ${minPrefix}, **${scorer}** permet à ${teamName} de prendre l’avantage${detailPhrase ? ` ${detailPhrase}` : ''}${assistPhrase} ${scoreTag}.`,
        `${minPrefix} : **${scorer}** fait basculer la rencontre en faveur de ${teamName}${detailPhrase ? ` ${detailPhrase}` : ''}${assistPhrase} ${scoreTag}.`
      ], seedOffset);
    } else {
      sentence = pickVariant([
        `À la ${minPrefix}, **${scorer}** (${teamName}) inscrit un nouveau but${detailPhrase ? ` ${detailPhrase}` : ''}${assistPhrase} ${scoreTag}.`,
        `${minPrefix} : **${scorer}** alourdit la marque pour ${teamName}${detailPhrase ? ` ${detailPhrase}` : ''}${assistPhrase} ${scoreTag}.`,
        `Nouvelle réalisation à la ${minPrefix} signée **${scorer}** (${teamName})${detailPhrase ? ` ${detailPhrase}` : ''}${assistPhrase} ${scoreTag}.`
      ], seedOffset);
    }
    return `${sentence}${commentSuffix}`;
  }

  if (ev.type === 'own_goal') {
    const benefited = ev.side === 'home' ? match.away : match.home;
    const creditedSide = ev.side === 'home' ? 'away' : 'home';
    if (creditedSide === 'home') runningScore.home += 1;
    else runningScore.away += 1;
    const player = cleanPlayerName(ev.player, `un défenseur de ${teamName}`);
    return `Coup du sort à la ${minPrefix} : **${player}** (${teamName}) trompe malheureusement son propre gardien contre son camp, offrant un but à ${benefited?.name || 'l’adversaire'} (**${runningScore.home}-${runningScore.away}**).${commentSuffix}`;
  }

  if (ev.type === 'missed_penalty') {
    const player = cleanPlayerName(ev.player, `le tireur de ${teamName}`);
    return `Grosse occasion manquée à la ${minPrefix} : **${player}** (${teamName}) ne parvient pas à convertir son penalty.${commentSuffix}`;
  }

  if (ev.type === 'yellow_card') {
    const player = cleanPlayerName(ev.player, `un joueur de ${teamName}`);
    return pickVariant([
      `Avertissement à la ${minPrefix} : **${player}** (${teamName}) écope d’un carton jaune.${commentSuffix}`,
      `À la ${minPrefix}, l’arbitre sort le carton jaune à l’encontre de **${player}** (${teamName}).${commentSuffix}`
    ], seedOffset);
  }

  if (ev.type === 'red_card') {
    const player = cleanPlayerName(ev.player, `un joueur de ${teamName}`);
    return `Fait marquant à la ${minPrefix} : **${player}** (${teamName}) est exclu après avoir reçu un carton rouge.${commentSuffix}`;
  }

  if (ev.type === 'substitution') {
    const pIn = String(ev.playerIn || '').trim() || 'entrant';
    const pOut = String(ev.playerOut || '').trim() || 'sortant';
    return `Changement à la ${minPrefix} côté ${teamName} : **${pIn}** monte au jeu à la place de ${pOut}.${commentSuffix}`;
  }

  if (ev.type === 'announcement') {
    const hl = String(ev.headline || 'Fait de match').trim();
    const who = [ev.player, teamName].filter(Boolean).join(' — ');
    return `${minPrefix ? `${minPrefix} — ` : ''}**${hl}**${who ? ` (${who})` : ''}.${comment ? ` ${comment}` : ''}`;
  }

  return '';
}

function buildHalfSection(title, events, match, runningScore, seed, emptyText) {
  const narratable = events.filter((e) => !['kickoff', 'halftime', 'fulltime', 'recap', 'stats'].includes(e.type));
  const lines = [`### ${title}`, ''];
  if (!narratable.length) {
    lines.push(emptyText);
    return lines.join('\n');
  }

  // Group into short readable journalistic paragraphs (max ~3 sentences per paragraph)
  const sentences = narratable
    .map((ev, i) => narrateSingleEvent(ev, match, runningScore, seed + i))
    .filter(Boolean);

  for (let i = 0; i < sentences.length; i += 3) {
    lines.push(sentences.slice(i, i + 3).join(' '));
    if (i + 3 < sentences.length) lines.push('');
  }
  return lines.join('\n');
}

function buildGoalListBySide(goals, side) {
  return goals
    .filter((g) => getCreditedSide(g) === side)
    .map((g) => `${cleanPlayerName(g.player, 'But')} ${g.minute || ''}${formatGoalTagShort(g)}`.trim());
}

function buildCardListBySide(events, type, side) {
  return events
    .filter((e) => e.type === type && e.side === side)
    .map((e) => `${cleanPlayerName(e.player, 'Joueur')}${e.minute ? ` (${e.minute})` : ''}`);
}

function buildSubListBySide(events, side) {
  return events
    .filter((e) => e.type === 'substitution' && e.side === side)
    .map((e) => `${e.playerIn || '?'} ↔ ${e.playerOut || '?'}${e.minute ? ` (${e.minute})` : ''}`);
}

function hasAnyStats(match) {
  const hs = match.home?.stats || {};
  const as = match.away?.stats || {};
  return (
    (hs.shotsOnTarget || 0) + (hs.shotsOffTarget || 0) + (hs.corners || 0) + (hs.offsides || 0) +
    (as.shotsOnTarget || 0) + (as.shotsOffTarget || 0) + (as.corners || 0) + (as.offsides || 0)
  ) > 0;
}

function formatTimelineIcon(type) {
  const map = {
    goal: '⚽',
    own_goal: '🥅',
    yellow_card: '🟨',
    red_card: '🟥',
    substitution: '🔄',
    missed_penalty: '❌',
    announcement: '📣',
    kickoff: '🏁',
    halftime: '⏸️',
    fulltime: '🏆'
  };
  return map[type] || '•';
}

function formatTimelineLine(ev, match) {
  const team = ev.side === 'home' ? match.home?.name : ev.side === 'away' ? match.away?.name : '';
  const min = ev.minute ? `**${ev.minute}**` : '';
  const icon = formatTimelineIcon(ev.type);
  const snap = ev.scoreSnapshot ? ` — *Score : ${ev.scoreSnapshot}*` : '';
  const comment = ev.comment ? ` *(« ${ev.comment.trim()} »)*` : '';

  if (ev.type === 'goal') {
    const assist = ev.assist ? `, passe de ${ev.assist}` : '';
    const detail = ev.detail ? ` (${ev.detail})` : '';
    return `- ${min} ${icon} **But** — ${cleanPlayerName(ev.player, 'Buteur')} (${team})${detail}${assist}${snap}${comment}`;
  }
  if (ev.type === 'own_goal') {
    return `- ${min} ${icon} **But C.S.C.** — ${cleanPlayerName(ev.player, 'Joueur')} (${team})${snap}${comment}`;
  }
  if (ev.type === 'yellow_card') {
    return `- ${min} ${icon} Carton jaune — ${cleanPlayerName(ev.player, 'Joueur')} (${team})${comment}`;
  }
  if (ev.type === 'red_card') {
    return `- ${min} ${icon} **Carton rouge** — ${cleanPlayerName(ev.player, 'Joueur')} (${team})${comment}`;
  }
  if (ev.type === 'substitution') {
    return `- ${min} ${icon} Remplacement (${team}) — ↑ ${ev.playerIn || '?'} / ↓ ${ev.playerOut || '?'}${comment}`;
  }
  if (ev.type === 'missed_penalty') {
    return `- ${min} ${icon} Penalty manqué — ${cleanPlayerName(ev.player, 'Joueur')} (${team})${comment}`;
  }
  if (ev.type === 'kickoff') return `- ${icon} **Coup d'envoi**${comment}`;
  if (ev.type === 'halftime') return `- ${icon} **Mi-temps**${snap}${comment}`;
  if (ev.type === 'fulltime') return `- ${icon} **Fin du match**${snap}${comment}`;
  const hl = ev.headline || 'Flash match';
  return `- ${min ? `${min} ` : ''}${icon} **${hl}**${team ? ` (${team})` : ''}${ev.player ? ` — ${ev.player}` : ''}${comment}`;
}

/**
 * Generate a complete sports-article-style Markdown match report.
 * @param {object} match - MatchLive state object
 * @param {number} [variantSeed=0] - Integer seed to cycle wording variations
 * @returns {string} Ready-to-export Markdown document
 */
export function generateMatchReportMarkdown(match, variantSeed = 0) {
  const home = match.home || { name: 'Domicile', shortName: 'DOM', score: 0, stats: {} };
  const away = match.away || { name: 'Extérieur', shortName: 'EXT', score: 0, stats: {} };
  const sortedEvents = getSortedEvents(match);
  const scenario = analyzeMatchScenario(match, sortedEvents);
  const dateStr = formatFrenchDate();

  const h1Events = sortedEvents.filter((e) => isFirstHalfEvent(e, scenario.halfDuration));
  const h2Events = sortedEvents.filter((e) => !isFirstHalfEvent(e, scenario.halfDuration));

  const sections = [];

  // Title & Metadata header
  const compBadge = (match.competition || '').trim();
  const venueStr = (match.venue || '').trim();
  const headline = buildHeadline(match, scenario, variantSeed);
  sections.push(`# ${headline}`);

  const metaBits = [dateStr];
  if (compBadge) metaBits.unshift(compBadge);
  if (venueStr) metaBits.push(venueStr);
  sections.push(`*${metaBits.join(' • ')}*`);

  // Lead paragraph (chapeau)
  sections.push(buildLeadParagraph(match, scenario, dateStr, variantSeed));

  // Match score banner
  sections.push(`> **${home.name} ${scenario.hs} – ${scenario.as} ${away.name}**${scenario.hasReliableHtScore ? `  *(mi-temps : ${scenario.htHome}-${scenario.htAway})*` : ''}`);

  // Narrative body
  sections.push('## Le récit de la rencontre');

  const runningScore = { home: 0, away: 0 };
  const h1Empty = scenario.totalGoals === 0 && h2Events.length === 0
    ? 'La première période s’est déroulée sur un rythme disputé, sans événement décisif signalé.'
    : 'Une première période disputée et équilibrée, sans fait de match majeur encodé avant la pause.';
  sections.push(buildHalfSection('Première mi-temps', h1Events, match, runningScore, variantSeed, h1Empty));

  const h2Narratable = h2Events.filter((e) => !['kickoff', 'halftime', 'fulltime', 'recap', 'stats'].includes(e.type));
  if (h2Narratable.length > 0 || sortedEvents.some((e) => e.period === 'H2' || e.period === 'FT' || e.type === 'fulltime')) {
    const h2Empty = 'Au retour des vestiaires, les deux équipes ont continué à se livrer sans que le tableau d’affichage ne bouge davantage.';
    sections.push(buildHalfSection('Seconde mi-temps', h2Events, match, runningScore, variantSeed + 3, h2Empty));
  }

  // Closing / Conclusion
  const closingLines = [];
  if (scenario.topScorers.length > 0) {
    const standout = scenario.topScorers.map((s) => {
      const label = s.count === 2 ? 'd’un doublé' : s.count === 3 ? 'd’un triplé' : `de ${s.count} buts`;
      return `**${s.player}** (${s.team}, auteur ${label})`;
    });
    closingLines.push(`À noter la belle prestation offensive de ${standout.join(' et ')}.`);
  }

  if (scenario.winner) {
    closingLines.push(pickVariant([
      `Au coup de sifflet final, **${scenario.winner.name}** repart donc avec une victoire importante (${scenario.hs}-${scenario.as}) face à **${scenario.loser.name}**.`,
      `Le score n’évoluera plus : **${scenario.winner.name}** valide son succès (${scenario.hs}-${scenario.as}) devant **${scenario.loser.name}**.`
    ], variantSeed + 1));
  } else {
    closingLines.push(pickVariant([
      `Les deux formations se quittent donc dos à dos (${scenario.hs}-${scenario.as}), un résultat qui reflète l’équilibre observé sur le terrain.`,
      `Fin de match sur ce score de parité (${scenario.hs}-${scenario.as}) entre **${home.name}** et **${away.name}**.`
    ], variantSeed + 1));
  }

  const ftEvent = sortedEvents.find((e) => e.type === 'fulltime' && e.comment && e.comment.trim());
  if (ftEvent) {
    closingLines.push(`*${ftEvent.comment.trim()}*`);
  }
  sections.push(closingLines.join(' '));

  // Technical Sheet (Fiche technique)
  sections.push('---');
  sections.push('## Fiche technique');

  const ficheRows = [
    `| | **${home.name}** | **${away.name}** |`,
    `| :--- | :--- | :--- |`,
    `| **Score final** | **${scenario.hs}** | **${scenario.as}** |`
  ];
  if (scenario.hasReliableHtScore) {
    ficheRows.push(`| **Score à la mi-temps** | ${scenario.htHome} | ${scenario.htAway} |`);
  }

  const hGoals = buildGoalListBySide(scenario.scoringEvents, 'home');
  const aGoals = buildGoalListBySide(scenario.scoringEvents, 'away');
  if (hGoals.length || aGoals.length) {
    ficheRows.push(`| **Buteurs** | ${hGoals.join(', ') || '—'} | ${aGoals.join(', ') || '—'} |`);
  }

  const hYellow = buildCardListBySide(sortedEvents, 'yellow_card', 'home');
  const aYellow = buildCardListBySide(sortedEvents, 'yellow_card', 'away');
  if (hYellow.length || aYellow.length) {
    ficheRows.push(`| **Cartons jaunes** | ${hYellow.join(', ') || '—'} | ${aYellow.join(', ') || '—'} |`);
  }

  const hRed = buildCardListBySide(sortedEvents, 'red_card', 'home');
  const aRed = buildCardListBySide(sortedEvents, 'red_card', 'away');
  if (hRed.length || aRed.length) {
    ficheRows.push(`| **Cartons rouges** | ${hRed.join(', ') || '—'} | ${aRed.join(', ') || '—'} |`);
  }

  const hSubs = buildSubListBySide(sortedEvents, 'home');
  const aSubs = buildSubListBySide(sortedEvents, 'away');
  if (hSubs.length || aSubs.length) {
    ficheRows.push(`| **Remplacements** | ${hSubs.join(', ') || '—'} | ${aSubs.join(', ') || '—'} |`);
  }
  sections.push(ficheRows.join('\n'));

  // Statistics Table (only if stats were tracked)
  if (hasAnyStats(match)) {
    const hs = home.stats || {};
    const as = away.stats || {};
    const hTot = (hs.shotsOnTarget || 0) + (hs.shotsOffTarget || 0);
    const aTot = (as.shotsOnTarget || 0) + (as.shotsOffTarget || 0);

    sections.push('## Statistiques du match');
    sections.push([
      `| Statistique | ${home.shortName || home.name} | ${away.shortName || away.name} |`,
      `| :--- | :---: | :---: |`,
      `| Tirs totaux | ${hTot} | ${aTot} |`,
      `| Tirs cadrés | ${hs.shotsOnTarget || 0} | ${as.shotsOnTarget || 0} |`,
      `| Tirs non cadrés | ${hs.shotsOffTarget || 0} | ${as.shotsOffTarget || 0} |`,
      `| Corners | ${hs.corners || 0} | ${as.corners || 0} |`,
      `| Hors-jeu | ${hs.offsides || 0} | ${as.offsides || 0} |`
    ].join('\n'));
  }

  // Chronology bullet list
  if (sortedEvents.length > 0) {
    sections.push('## Fil chronologique');
    sections.push(sortedEvents.map((ev) => formatTimelineLine(ev, match)).join('\n'));
  }

  // Sponsors footer
  if (match.sponsorsText && match.sponsorsText.trim()) {
    sections.push(`*Avec le soutien de : ${match.sponsorsText.trim()}*`);
  }

  // Signature
  sections.push(`---\n*Rapport généré avec MatchLive Foot — ${APP_SIGNATURE}*`);

  return sections.join('\n\n');
}

/**
 * Lightweight, safe Markdown-to-HTML renderer for the in-app report preview.
 */
export function renderMarkdownPreviewHtml(markdown) {
  const esc = (s) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const inline = (line) =>
    esc(line)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>');

  const blocks = String(markdown || '').split(/\n{2,}/);
  return blocks
    .map((block) => {
      const trimmed = block.trim();
      if (!trimmed) return '';
      if (trimmed === '---') return '<hr class="md-hr" />';
      if (trimmed.startsWith('### ')) return `<h3>${inline(trimmed.slice(4))}</h3>`;
      if (trimmed.startsWith('## ')) return `<h2>${inline(trimmed.slice(3))}</h2>`;
      if (trimmed.startsWith('# ')) return `<h1>${inline(trimmed.slice(2))}</h1>`;
      if (trimmed.startsWith('> ')) return `<blockquote>${inline(trimmed.slice(2))}</blockquote>`;

      const lines = trimmed.split('\n');

      // Markdown table
      if (lines.length >= 2 && lines[0].startsWith('|') && lines[1].startsWith('|')) {
        const parseRow = (row) =>
          row
            .replace(/^\|/, '')
            .replace(/\|$/, '')
            .split('|')
            .map((cell) => cell.trim());
        const head = parseRow(lines[0]);
        const bodyRows = lines.slice(2).map(parseRow);
        return `
          <div class="md-table-wrap">
            <table>
              <thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead>
              <tbody>${bodyRows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody>
            </table>
          </div>
        `;
      }

      // Unordered list
      if (lines.every((l) => l.startsWith('- '))) {
        return `<ul>${lines.map((l) => `<li>${inline(l.slice(2))}</li>`).join('')}</ul>`;
      }

      return `<p>${lines.map((l) => inline(l)).join('<br />')}</p>`;
    })
    .join('\n');
}
