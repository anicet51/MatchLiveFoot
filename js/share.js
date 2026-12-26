import { EVENT_TYPES, PERIODS } from './constants.js';

export function buildWhatsAppCaption(event, match) {
  const home = match.home;
  const away = match.away;
  const scoreLine = `${home.name} ${home.score} - ${away.score} ${away.name}`;
  const compLine = match.competition ? `${match.competition}` : '';
  const team = event.side === 'home' ? home : event.side === 'away' ? away : null;
  const min = event.minute ? `${event.minute}` : '';
  const typeDef = EVENT_TYPES[event.type] || EVENT_TYPES.announcement;

  const lines = [];

  if (event.type === 'goal') {
    const tag = event.detail ? ` (${event.detail})` : '';
    lines.push(`⚽ BUT ! ${min} — ${event.player || team?.name || ''}${tag}`);
    if (team) lines.push(`🔥 ${team.name}`);
    if (event.assist) lines.push(`🎯 Passe décisive : ${event.assist}`);
  } else if (event.type === 'own_goal') {
    const benefited = event.side === 'home' ? away : home;
    lines.push(`🥅 BUT C.S.C. ! ${min} — ${event.player || team?.name || ''}`);
    lines.push(`📈 But accordé à ${benefited.name}`);
  } else if (event.type === 'yellow_card') {
    lines.push(`🟨 CARTON JAUNE • ${min} — ${event.player || 'Joueur'} (${team?.name || ''})`);
  } else if (event.type === 'red_card') {
    lines.push(`🟥 CARTON ROUGE • ${min} — ${event.player || 'Joueur'} (${team?.name || ''})`);
  } else if (event.type === 'substitution') {
    lines.push(`🔄 REMPLACEMENT • ${min} (${team?.name || ''})`);
    if (event.playerIn) lines.push(`⬆️ Entrée : ${event.playerIn}`);
    if (event.playerOut) lines.push(`⬇️ Sortie : ${event.playerOut}`);
  } else if (event.type === 'missed_penalty') {
    lines.push(`❌ PENALTY MANQUÉ • ${min} — ${event.player || 'Joueur'} (${team?.name || ''})`);
  } else if (event.type === 'kickoff') {
    lines.push(`🏁 COUP D'ENVOI !`);
    if (compLine) lines.push(`🏆 ${compLine}`);
    if (match.venue) lines.push(`📍 ${match.venue}`);
  } else if (event.type === 'halftime') {
    lines.push(`⏸️ MI-TEMPS !`);
  } else if (event.type === 'fulltime') {
    lines.push(`🏆 FIN DU MATCH !`);
  } else if (event.type === 'recap') {
    const pLabel = PERIODS[match.timer.period]?.label || 'En direct';
    lines.push(`📊 POINT SCORE (${pLabel})`);
  } else if (event.type === 'stats') {
    const pLabel = PERIODS[match.timer.period]?.label || 'En direct';
    lines.push(`📈 STATISTIQUES DU MATCH (${pLabel})`);
  } else {
    const headline = (event.headline || typeDef.cardHeadline).toUpperCase();
    lines.push(`📣 ${headline}${min ? ` • ${min}` : ''}`);
    if (event.player || team) {
      const who = [event.player, team?.name].filter(Boolean).join(' — ');
      lines.push(who);
    }
  }

  lines.push(`🏟️ ${scoreLine}`);

  if (event.type === 'stats') {
    const hs = home.stats || {};
    const as = away.stats || {};
    const hTot = (hs.shotsOnTarget || 0) + (hs.shotsOffTarget || 0);
    const aTot = (as.shotsOnTarget || 0) + (as.shotsOffTarget || 0);
    lines.push('');
    lines.push(`• Tirs totaux : ${hTot} - ${aTot}`);
    lines.push(`• Tirs cadrés : ${hs.shotsOnTarget || 0} - ${as.shotsOnTarget || 0}`);
    lines.push(`• Tirs non cadrés : ${hs.shotsOffTarget || 0} - ${as.shotsOffTarget || 0}`);
    lines.push(`• Corners : ${hs.corners || 0} - ${as.corners || 0}`);
    lines.push(`• Hors-jeu : ${hs.offsides || 0} - ${as.offsides || 0}`);
  } else if (event.type === 'halftime' || event.type === 'fulltime' || event.type === 'recap') {
    const goalLines = formatGoalScorerLines(match);
    if (goalLines.length) {
      lines.push('');
      lines.push(...goalLines);
    }
  }

  if (event.comment && event.comment.trim()) {
    lines.push('');
    lines.push(`💬 « ${event.comment.trim()} »`);
  }

  return lines.join('\n');
}

function formatGoalScorerLines(match) {
  const goals = (match.events || []).filter((e) => e.type === 'goal' || e.type === 'own_goal');
  if (!goals.length) return [];

  const homeGoals = [];
  const awayGoals = [];
  for (const g of goals) {
    const creditedSide = g.type === 'own_goal' ? (g.side === 'home' ? 'away' : 'home') : g.side;
    const suffix = g.type === 'own_goal' ? ' (CSC)' : g.detail === 'Sur penalty' ? ' (pen.)' : '';
    const text = `${g.player || 'But'} ${g.minute}${suffix}`;
    if (creditedSide === 'home') homeGoals.push(text);
    else awayGoals.push(text);
  }

  const out = [];
  if (homeGoals.length) out.push(`⚽ ${match.home.shortName || match.home.name} : ${homeGoals.join(', ')}`);
  if (awayGoals.length) out.push(`⚽ ${match.away.shortName || match.away.name} : ${awayGoals.join(', ')}`);
  return out;
}

export async function shareImageNative({ blob, filename, title, text }) {
  const file = new File([blob], filename, { type: 'image/png' });

  if (navigator.share) {
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: title || 'MatchLive Foot',
          text: text || ''
        });
        return { shared: true, method: 'native-file' };
      }
    } catch (err) {
      if (err && err.name === 'AbortError') {
        return { shared: false, cancelled: true, method: 'native-file' };
      }
      // Some iOS WebViews reject sharing both files + text simultaneously; retry files-only after copying text
      try {
        await copyTextToClipboard(text || '');
        await navigator.share({ files: [file], title: title || 'MatchLive Foot' });
        return { shared: true, method: 'native-file-copied' };
      } catch (err2) {
        if (err2 && err2.name === 'AbortError') {
          return { shared: false, cancelled: true, method: 'native-file-copied' };
        }
        console.warn('Web Share fallback:', err2);
      }
    }
  }

  // Fallback for desktop / non-HTTPS contexts: download PNG + copy caption
  downloadBlob(blob, filename);
  if (text) await copyTextToClipboard(text);
  return { shared: false, fallback: true, method: 'download' };
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function shareMarkdownNative({ markdown, filename, title }) {
  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
  const file = new File([blob], filename, { type: 'text/markdown' });

  if (navigator.share) {
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: title || 'Rapport de match'
        });
        return { shared: true, method: 'native-file' };
      }
    } catch (err) {
      if (err && err.name === 'AbortError') {
        return { shared: false, cancelled: true, method: 'native-file' };
      }
    }
    try {
      await navigator.share({
        title: title || 'Rapport de match',
        text: markdown
      });
      return { shared: true, method: 'native-text' };
    } catch (err2) {
      if (err2 && err2.name === 'AbortError') {
        return { shared: false, cancelled: true, method: 'native-text' };
      }
    }
  }

  downloadBlob(blob, filename);
  await copyTextToClipboard(markdown);
  return { shared: false, fallback: true, method: 'download' };
}

export async function copyTextToClipboard(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (_) {
    // Fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (_) {
    return false;
  }
}
