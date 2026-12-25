/**
 * Drift-free match stopwatch based on epoch timestamps.
 * Continues running accurately on iPhone even when screen locks or switching to WhatsApp.
 */

export function getElapsedSeconds(timer) {
  const base = Math.max(0, Number(timer.elapsedSeconds) || 0);
  if (!timer.running || !timer.startedAt) return base;
  const delta = Math.max(0, Math.floor((Date.now() - timer.startedAt) / 1000));
  return base + delta;
}

export function startTimer(timer) {
  if (timer.running) return timer;
  const nextPeriod = timer.period === 'PRE' ? 'H1' : timer.period === 'HT' ? 'H2' : timer.period;
  return {
    ...timer,
    period: nextPeriod === 'FT' ? 'H2' : nextPeriod,
    running: true,
    startedAt: Date.now()
  };
}

export function pauseTimer(timer) {
  if (!timer.running) return timer;
  return {
    ...timer,
    elapsedSeconds: getElapsedSeconds(timer),
    running: false,
    startedAt: null
  };
}

export function adjustTimerSeconds(timer, deltaSeconds) {
  const current = getElapsedSeconds(timer);
  const next = Math.max(0, current + deltaSeconds);
  return {
    ...timer,
    elapsedSeconds: next,
    startedAt: timer.running ? Date.now() : null
  };
}

export function setTimerExactSeconds(timer, totalSeconds) {
  const next = Math.max(0, Math.floor(totalSeconds));
  return {
    ...timer,
    elapsedSeconds: next,
    startedAt: timer.running ? Date.now() : null
  };
}

export function transitionPeriod(timer, targetPeriod, halfDuration = 45) {
  const halfSec = halfDuration * 60;
  const fullSec = halfDuration * 2 * 60;
  const current = getElapsedSeconds(timer);

  if (targetPeriod === 'PRE') {
    return { period: 'PRE', running: false, startedAt: null, elapsedSeconds: 0 };
  }
  if (targetPeriod === 'H1') {
    const startSec = timer.period === 'PRE' ? 0 : Math.min(current, halfSec);
    return { period: 'H1', running: true, startedAt: Date.now(), elapsedSeconds: startSec };
  }
  if (targetPeriod === 'HT') {
    return {
      period: 'HT',
      running: false,
      startedAt: null,
      elapsedSeconds: Math.max(current, halfSec)
    };
  }
  if (targetPeriod === 'H2') {
    const startSec = Math.max(halfSec, timer.period === 'HT' ? halfSec : current);
    return { period: 'H2', running: true, startedAt: Date.now(), elapsedSeconds: startSec };
  }
  if (targetPeriod === 'FT') {
    return {
      period: 'FT',
      running: false,
      startedAt: null,
      elapsedSeconds: Math.max(current, fullSec)
    };
  }
  return timer;
}

export function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatMatchMinute(totalSeconds, period, halfDuration = 45) {
  if (period === 'PRE') return "0'";
  if (period === 'HT') return `${halfDuration}'`;
  if (period === 'FT') return `${halfDuration * 2}'`;

  const currentMin = Math.floor(Math.max(0, totalSeconds) / 60) + 1;

  if (period === 'H1') {
    if (currentMin > halfDuration) {
      return `${halfDuration}+${currentMin - halfDuration}'`;
    }
    return `${currentMin}'`;
  }

  if (period === 'H2') {
    const full = halfDuration * 2;
    const minH2 = Math.max(halfDuration + 1, currentMin);
    if (minH2 > full) {
      return `${full}+${minH2 - full}'`;
    }
    return `${minH2}'`;
  }

  return `${currentMin}'`;
}

export function nudgeMinuteString(minStr, delta) {
  const raw = String(minStr || '').trim().replace(/'/g, '');
  const addedMatch = raw.match(/^(\d+)\+(\d+)$/);
  if (addedMatch) {
    const base = parseInt(addedMatch[1], 10);
    const extra = parseInt(addedMatch[2], 10) + delta;
    if (extra <= 0) return `${Math.max(1, base + extra)}'`;
    return `${base}+${extra}'`;
  }
  const num = parseInt(raw, 10);
  if (Number.isNaN(num)) return `${Math.max(1, 1 + delta)}'`;
  return `${Math.max(0, num + delta)}'`;
}
