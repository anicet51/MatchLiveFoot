import { createDefaultMatchState, createDefaultStats } from './constants.js';

const MATCH_KEY = 'matchlive_foot_state_v1';
const CLUBS_KEY = 'matchlive_foot_clubs_v1';

export function loadMatchState() {
  try {
    const raw = localStorage.getItem(MATCH_KEY);
    if (!raw) return createDefaultMatchState();
    const parsed = JSON.parse(raw);
    const def = createDefaultMatchState();
    return {
      ...def,
      ...parsed,
      home: {
        ...def.home,
        ...(parsed.home || {}),
        players: Array.isArray(parsed.home?.players) ? parsed.home.players : [],
        stats: { ...createDefaultStats(), ...(parsed.home?.stats || {}) }
      },
      away: {
        ...def.away,
        ...(parsed.away || {}),
        players: Array.isArray(parsed.away?.players) ? parsed.away.players : [],
        stats: { ...createDefaultStats(), ...(parsed.away?.stats || {}) }
      },
      timer: { ...def.timer, ...(parsed.timer || {}) },
      events: Array.isArray(parsed.events) ? parsed.events : [],
      sponsorsText: typeof parsed.sponsorsText === 'string' ? parsed.sponsorsText : '',
      sponsorLogos: Array.isArray(parsed.sponsorLogos) ? parsed.sponsorLogos : []
    };
  } catch (err) {
    console.warn('Erreur lecture état match:', err);
    return createDefaultMatchState();
  }
}

export function saveMatchState(state) {
  try {
    localStorage.setItem(MATCH_KEY, JSON.stringify(state));
    return true;
  } catch (err) {
    console.warn('Erreur sauvegarde état match (quota localStorage ?):', err);
    return false;
  }
}

export function loadSavedClubs() {
  try {
    const raw = localStorage.getItem(CLUBS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.warn('Erreur lecture clubs:', err);
    return [];
  }
}

export function saveSavedClubs(clubs) {
  try {
    localStorage.setItem(CLUBS_KEY, JSON.stringify(clubs));
    return true;
  } catch (err) {
    console.warn('Erreur sauvegarde clubs:', err);
    return false;
  }
}

export function upsertSavedClub(team) {
  const clubs = loadSavedClubs();
  const normalized = (team.name || '').trim().toLowerCase();
  if (!normalized) return clubs;

  const entry = {
    id: team.clubId || `club_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: team.name.trim(),
    shortName: (team.shortName || makeShortCode(team.name)).trim().toUpperCase().slice(0, 4),
    color: team.color || '#2563eb',
    logo: team.logo || '',
    players: Array.isArray(team.players) ? [...team.players] : [],
    updatedAt: Date.now()
  };

  const idx = clubs.findIndex((c) => c.name.trim().toLowerCase() === normalized);
  if (idx >= 0) {
    entry.id = clubs[idx].id;
    clubs[idx] = entry;
  } else {
    clubs.unshift(entry);
  }
  saveSavedClubs(clubs);
  return clubs;
}

export function deleteSavedClub(clubId) {
  const clubs = loadSavedClubs().filter((c) => c.id !== clubId);
  saveSavedClubs(clubs);
  return clubs;
}

export function makeShortCode(name) {
  const clean = (name || '').trim().replace(/[^A-Za-zÀ-ÿ0-9\s]/g, '');
  if (!clean) return 'EQP';
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    const initials = words.map((w) => w[0]).join('').toUpperCase();
    if (initials.length >= 2 && initials.length <= 4) return initials.slice(0, 3);
  }
  return clean.replace(/\s+/g, '').slice(0, 3).toUpperCase();
}

/**
 * Resize and compress a user-selected club logo while preserving PNG transparency.
 * Keeps stored base64 logos lightweight (~20-70 KB) for localStorage on iPhone.
 */
export function compressLogoFile(file, maxSize = 440) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Impossible de lire le fichier image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format d’image non reconnu.'));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, w, h);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
