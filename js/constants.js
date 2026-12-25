export const PERIODS = {
  PRE: { code: 'PRE', label: 'Avant-match', shortLabel: 'AVANT-MATCH', badge: 'AVANT-MATCH', next: 'H1', nextLabel: 'Coup d’envoi' },
  H1:  { code: 'H1',  label: '1re mi-temps', shortLabel: '1RE MI-TEMPS', badge: '1RE MI-TEMPS', next: 'HT', nextLabel: 'Mi-temps' },
  HT:  { code: 'HT',  label: 'Mi-temps', shortLabel: 'MI-TEMPS', badge: 'MI-TEMPS', next: 'H2', nextLabel: '2e mi-temps' },
  H2:  { code: 'H2',  label: '2e mi-temps', shortLabel: '2E MI-TEMPS', badge: '2E MI-TEMPS', next: 'FT', nextLabel: 'Fin du match' },
  FT:  { code: 'FT',  label: 'Fin du match', shortLabel: 'FIN DU MATCH', badge: 'FIN DU MATCH', next: null, nextLabel: 'Terminé' }
};

export const EVENT_TYPES = {
  goal: {
    key: 'goal',
    label: 'But',
    cardHeadline: 'BUT !',
    modalTitle: 'Encoder un but',
    icon: '⚽',
    accent: '#10b981',
    accentSoft: 'rgba(16, 185, 129, 0.22)',
    needsTeam: true,
    allowNeutral: false,
    needsPlayer: true,
    isMilestone: false,
    affectsScore: true
  },
  own_goal: {
    key: 'own_goal',
    label: 'But C.S.C.',
    cardHeadline: 'BUT C.S.C.',
    modalTitle: 'But contre son camp',
    icon: '🥅',
    accent: '#f59e0b',
    accentSoft: 'rgba(245, 158, 11, 0.22)',
    needsTeam: true,
    allowNeutral: false,
    needsPlayer: true,
    isMilestone: false,
    affectsScore: true
  },
  yellow_card: {
    key: 'yellow_card',
    label: 'Carton jaune',
    cardHeadline: 'CARTON JAUNE',
    modalTitle: 'Carton jaune',
    icon: '🟨',
    accent: '#facc15',
    accentSoft: 'rgba(250, 204, 21, 0.22)',
    needsTeam: true,
    allowNeutral: false,
    needsPlayer: true,
    isMilestone: false,
    affectsScore: false
  },
  red_card: {
    key: 'red_card',
    label: 'Carton rouge',
    cardHeadline: 'CARTON ROUGE',
    modalTitle: 'Carton rouge',
    icon: '🟥',
    accent: '#ef4444',
    accentSoft: 'rgba(239, 68, 68, 0.22)',
    needsTeam: true,
    allowNeutral: false,
    needsPlayer: true,
    isMilestone: false,
    affectsScore: false
  },
  substitution: {
    key: 'substitution',
    label: 'Remplacement',
    cardHeadline: 'REMPLACEMENT',
    modalTitle: 'Remplacement',
    icon: '🔄',
    accent: '#38bdf8',
    accentSoft: 'rgba(56, 189, 248, 0.22)',
    needsTeam: true,
    allowNeutral: false,
    needsPlayer: false,
    isSubstitution: true,
    isMilestone: false,
    affectsScore: false
  },
  missed_penalty: {
    key: 'missed_penalty',
    label: 'Penalty manqué',
    cardHeadline: 'PENALTY MANQUÉ',
    modalTitle: 'Penalty manqué',
    icon: '❌',
    accent: '#fb923c',
    accentSoft: 'rgba(251, 146, 60, 0.22)',
    needsTeam: true,
    allowNeutral: false,
    needsPlayer: true,
    isMilestone: false,
    affectsScore: false
  },
  announcement: {
    key: 'announcement',
    label: 'Annonce libre',
    cardHeadline: 'FLASH MATCH',
    modalTitle: 'Annonce libre',
    icon: '📣',
    accent: '#818cf8',
    accentSoft: 'rgba(129, 140, 248, 0.22)',
    needsTeam: true,
    allowNeutral: true,
    needsPlayer: true,
    isMilestone: false,
    affectsScore: false
  },
  kickoff: {
    key: 'kickoff',
    label: "Coup d'envoi",
    cardHeadline: "COUP D'ENVOI",
    modalTitle: "Coup d'envoi",
    icon: '🏁',
    accent: '#10b981',
    accentSoft: 'rgba(16, 185, 129, 0.22)',
    needsTeam: false,
    allowNeutral: true,
    needsPlayer: false,
    isMilestone: true,
    affectsScore: false
  },
  halftime: {
    key: 'halftime',
    label: 'Mi-temps',
    cardHeadline: 'MI-TEMPS',
    modalTitle: 'Visuel Mi-temps',
    icon: '⏸️',
    accent: '#f59e0b',
    accentSoft: 'rgba(245, 158, 11, 0.22)',
    needsTeam: false,
    allowNeutral: true,
    needsPlayer: false,
    isMilestone: true,
    affectsScore: false
  },
  fulltime: {
    key: 'fulltime',
    label: 'Fin du match',
    cardHeadline: 'FIN DU MATCH',
    modalTitle: 'Visuel Fin du match',
    icon: '🏆',
    accent: '#eab308',
    accentSoft: 'rgba(234, 179, 8, 0.22)',
    needsTeam: false,
    allowNeutral: true,
    needsPlayer: false,
    isMilestone: true,
    affectsScore: false
  },
  recap: {
    key: 'recap',
    label: 'Score en direct',
    cardHeadline: 'SCORE EN DIRECT',
    modalTitle: 'Résumé du match',
    icon: '📊',
    accent: '#3b82f6',
    accentSoft: 'rgba(59, 130, 246, 0.22)',
    needsTeam: false,
    allowNeutral: true,
    needsPlayer: false,
    isMilestone: true,
    affectsScore: false
  },
  stats: {
    key: 'stats',
    label: 'Statistiques',
    cardHeadline: 'STATISTIQUES',
    modalTitle: 'Statistiques du match',
    icon: '📈',
    accent: '#06b6d4',
    accentSoft: 'rgba(6, 182, 212, 0.22)',
    needsTeam: false,
    allowNeutral: true,
    needsPlayer: false,
    isMilestone: true,
    affectsScore: false
  }
};

export const STAT_FIELDS = [
  { key: 'shotsOnTarget', label: 'Tirs cadrés', icon: '🎯' },
  { key: 'shotsOffTarget', label: 'Tirs non cadrés', icon: '↗️' },
  { key: 'corners', label: 'Corners', icon: '🚩' },
  { key: 'offsides', label: 'Hors-jeu', icon: '🏁' }
];

export function createDefaultStats() {
  return {
    shotsOnTarget: 0,
    shotsOffTarget: 0,
    corners: 0,
    offsides: 0
  };
}

export const CLUB_COLOR_PRESETS = [
  '#dc2626', // Rouge club
  '#2563eb', // Bleu royal
  '#10b981', // Vert émeraude
  '#facc15', // Jaune or
  '#0284c7', // Bleu ciel
  '#f97316', // Orange
  '#7c3aed', // Violet
  '#991b1b', // Bordeaux
  '#0f766e', // Vert sapin
  '#e2e8f0', // Blanc / Argent
  '#334155', // Anthracite
  '#ec4899'  // Rose / Magenta
];

export const APP_SIGNATURE = 'Anicet 51';

export function createDefaultMatchState() {
  return {
    version: 1,
    competition: 'CHAMPIONNAT • JOURNÉE 1',
    venue: '',
    halfDuration: 45,
    sponsorsText: '',
    sponsorLogos: [],
    lastSelectedSide: 'home',
    home: {
      name: 'FC Domicile',
      shortName: 'DOM',
      color: '#dc2626',
      logo: '',
      score: 0,
      players: [],
      stats: createDefaultStats()
    },
    away: {
      name: 'AS Extérieur',
      shortName: 'EXT',
      color: '#2563eb',
      logo: '',
      score: 0,
      players: [],
      stats: createDefaultStats()
    },
    timer: {
      period: 'PRE',
      running: false,
      startedAt: null,
      elapsedSeconds: 0
    },
    events: []
  };
}
