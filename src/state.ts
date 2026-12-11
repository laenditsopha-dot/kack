import {
  ARTISTS,
  DEFAULT_ANNOUNCEMENTS,
  DEFAULT_ORGANIZER_CHAT,
  OUTFIT_CATALOG,
} from './data.ts';
import type { AppState, ArtistId, AvatarLoadout, DuelOpponent, PassRole } from './types.ts';

const STORAGE_KEY = 'hy27_aylas_yented_companion_v1';

export function expRequiredForLevel(level: number): number {
  return 100 + (level - 1) * 55;
}

export function getTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDefaultOwnedItems(): string[] {
  return OUTFIT_CATALOG.filter(
    (item) => !item.exclusiveRole && item.unlockLevel <= 1 && item.coinPrice === 0
  ).map((item) => item.id);
}

export function createDefaultState(): AppState {
  return {
    unlocked: false,
    wristbandCode: '',
    role: 'attendee',
    nickname: 'HY27 FAN',
    level: 1,
    exp: 20,
    coins: 60,
    hypePoints: 40,
    duelWins: 0,
    duelLosses: 0,
    coinsCollected: 0,
    muted: false,
    activeTab: 'camp',
    simPhase: 'pre',
    loadout: {
      top: 'top_mustard_flannel',
      hat: 'hat_bucket_ink',
      eyewear: 'eye_dark_shades',
      bottom: 'bot_baggy_denim',
      badge: 'aylas',
      skinTone: 0,
      hairStyle: 1,
    },
    ownedItems: getDefaultOwnedItems(),
    checkInStreak: 0,
    lastCheckInDate: '',
    checkInCooldownUntil: 0,
    votesCast: 0,
    pollVotes: {},
    pollCooldowns: {},
    posterShareCooldownUntil: 0,
    posterShares: 0,
    claimedMilestones: [],
    liveZoneId: 'stage',
    lastSquadPingAt: 0,
    announcements: DEFAULT_ANNOUNCEMENTS.map((a) => ({ ...a })),
    likedAnnouncementIds: [],
    organizerChat: DEFAULT_ORGANIZER_CHAT.map((m) => ({ ...m })),
    auditionBestScore: 0,
    auditionPlays: 0,
  };
}

const VALID_LIVE_ZONE_IDS = new Set([
  'stage',
  'standing',
  'sponser',
  'bonus_suki_side',
  'behind_gaga',
]);

export function loadState(): AppState {
  const fallback = createDefaultState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<AppState>;
    const mergedOwned = Array.from(
      new Set([...fallback.ownedItems, ...(parsed.ownedItems ?? [])])
    );
    const safeLiveZone =
      parsed.liveZoneId && VALID_LIVE_ZONE_IDS.has(parsed.liveZoneId)
        ? parsed.liveZoneId
        : fallback.liveZoneId;
    return {
      ...fallback,
      ...parsed,
      liveZoneId: safeLiveZone,
      role: parsed.role ?? 'attendee',
      loadout: { ...fallback.loadout, ...(parsed.loadout ?? {}) },
      ownedItems: mergedOwned,
      pollVotes: parsed.pollVotes ?? {},
      pollCooldowns: parsed.pollCooldowns ?? {},
      claimedMilestones: parsed.claimedMilestones ?? [],
      announcements:
        Array.isArray(parsed.announcements) && parsed.announcements.length > 0
          ? parsed.announcements
          : fallback.announcements,
      likedAnnouncementIds: parsed.likedAnnouncementIds ?? [],
      organizerChat:
        Array.isArray(parsed.organizerChat) && parsed.organizerChat.length > 0
          ? parsed.organizerChat
          : fallback.organizerChat,
      auditionBestScore: parsed.auditionBestScore ?? 0,
      auditionPlays: parsed.auditionPlays ?? 0,
    };
  } catch {
    return fallback;
  }
}

export function saveState(state: AppState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors in restricted sandboxes
  }
}

/**
 * Validates festival passcodes:
 * - BOSS-2027: Master Organizer Pass ([ORGANIZER] badge, exclusive crew tee, full wardrobe & debug controls)
 * - CREW-XXXX: Staff Crew Pass (any 4 digits, unlocks [STAFF CREW] badge + backstage crew tee)
 * - HY27-XXXX: Standard Attendee Ticket Pass (4 digits whose sum is divisible by 5)
 */
export function validateWristbandCode(rawInput: string): {
  valid: boolean;
  formatted: string;
  role: PassRole;
  reason: string;
} {
  const cleaned = rawInput.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleaned.length !== 8) {
    return {
      valid: false,
      formatted: formatPasscodeInput(rawInput),
      role: 'attendee',
      reason: 'Enter an 8-character pass: HY27-XXXX, CREW-XXXX, or BOSS-2027.',
    };
  }

  const prefix = cleaned.slice(0, 4);
  const digitsStr = cleaned.slice(4);
  const formatted = `${prefix}-${digitsStr}`;

  if (cleaned === 'BOSS2027') {
    return {
      valid: true,
      formatted: 'BOSS-2027',
      role: 'organizer',
      reason: 'Master Organizer Pass verified.',
    };
  }

  if (prefix === 'CREW') {
    if (!/^\d{4}$/.test(digitsStr)) {
      return {
        valid: false,
        formatted,
        role: 'crew',
        reason: 'Staff pass must end with 4 digits (e.g. CREW-1024).',
      };
    }
    return {
      valid: true,
      formatted,
      role: 'crew',
      reason: 'Staff Crew Backstage Pass verified.',
    };
  }

  if (prefix !== 'HY27') {
    return {
      valid: false,
      formatted,
      role: 'attendee',
      reason: 'Passcode must start with HY27, CREW, or BOSS-2027.',
    };
  }

  if (!/^\d{4}$/.test(digitsStr)) {
    return {
      valid: false,
      formatted,
      role: 'attendee',
      reason: 'Last 4 characters must be digits (0-9).',
    };
  }

  const sum = digitsStr
    .split('')
    .reduce((acc, ch) => acc + Number.parseInt(ch, 10), 0);
  if (sum % 5 !== 0) {
    return {
      valid: false,
      formatted,
      role: 'attendee',
      reason: 'Invalid ticket checksum. Verify your Zipevent HY27-XXXX code.',
    };
  }

  return {
    valid: true,
    formatted,
    role: 'attendee',
    reason: 'VIP Wristband verified for Hatyai Village.',
  };
}

export function formatPasscodeInput(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  if (cleaned.length <= 4) return cleaned;
  return `${cleaned.slice(0, 4)}-${cleaned.slice(4)}`;
}

export function generateValidAttendeeCode(): string {
  const d1 = Math.floor(Math.random() * 10);
  const d2 = Math.floor(Math.random() * 10);
  const d3 = Math.floor(Math.random() * 10);
  const rem = (d1 + d2 + d3) % 5;
  const d4 = (5 - rem) % 5;
  return `HY27-${d1}${d2}${d3}${d4}`;
}

export function grantRewards(
  state: AppState,
  expGain: number,
  coinGain: number,
  hypeGain = 0
): { leveledUp: boolean; newLevel: number; unlockedNames: string[] } {
  state.exp += expGain;
  state.coins += coinGain;
  state.hypePoints += hypeGain;

  let leveledUp = false;
  const unlockedNames: string[] = [];

  while (state.exp >= expRequiredForLevel(state.level)) {
    state.exp -= expRequiredForLevel(state.level);
    state.level += 1;
    leveledUp = true;
    for (const item of OUTFIT_CATALOG) {
      if (
        !item.exclusiveRole &&
        item.unlockLevel <= state.level &&
        !state.ownedItems.includes(item.id)
      ) {
        state.ownedItems.push(item.id);
        unlockedNames.push(item.name);
      }
    }
  }

  return { leveledUp, newLevel: state.level, unlockedNames };
}

/**
 * Generates a compact Fighter Share Code encoding level, favorite artist, outfit seed, and tag.
 * Example: HYF-L03-AYLA-4210-VIP5550
 */
export function generateFighterCode(state: AppState): string {
  const artist = ARTISTS.find((a) => a.id === state.loadout.badge) ?? ARTISTS[0];
  const tops = OUTFIT_CATALOG.filter((i) => i.category === 'top');
  const hats = OUTFIT_CATALOG.filter((i) => i.category === 'hat');
  const eyes = OUTFIT_CATALOG.filter((i) => i.category === 'eyewear');
  const bots = OUTFIT_CATALOG.filter((i) => i.category === 'bottom');

  const tIdx = Math.max(0, tops.findIndex((i) => i.id === state.loadout.top));
  const hIdx = Math.max(0, hats.findIndex((i) => i.id === state.loadout.hat));
  const eIdx = Math.max(0, eyes.findIndex((i) => i.id === state.loadout.eyewear));
  const bIdx = Math.max(0, bots.findIndex((i) => i.id === state.loadout.bottom));

  const lvl = String(Math.min(99, state.level)).padStart(2, '0');
  const suffix = (state.wristbandCode.slice(-4) || '5550').toUpperCase();
  return `HYF-L${lvl}-${artist.short}-${tIdx}${hIdx}${eIdx}${bIdx}-${suffix}`;
}

export function parseFighterCode(raw: string): DuelOpponent | null {
  const clean = raw.trim().toUpperCase();
  const match = clean.match(/^HYF-L(\d{2})-([A-Z0-9]{3,4})-(\d)(\d)(\d)(\d)-([A-Z0-9]{2,6})$/);
  if (!match) return null;

  const level = Math.max(1, Math.min(25, Number.parseInt(match[1], 10)));
  const short = match[2];
  const tIdx = Number.parseInt(match[3], 10);
  const hIdx = Number.parseInt(match[4], 10);
  const eIdx = Number.parseInt(match[5], 10);
  const bIdx = Number.parseInt(match[6], 10);
  const tag = match[7];

  const artist = ARTISTS.find((a) => a.short === short) ?? ARTISTS[0];
  const tops = OUTFIT_CATALOG.filter((i) => i.category === 'top');
  const hats = OUTFIT_CATALOG.filter((i) => i.category === 'hat');
  const eyes = OUTFIT_CATALOG.filter((i) => i.category === 'eyewear');
  const bots = OUTFIT_CATALOG.filter((i) => i.category === 'bottom');

  const loadout: AvatarLoadout = {
    top: tops[tIdx % tops.length].id,
    hat: hats[hIdx % hats.length].id,
    eyewear: eyes[eIdx % eyes.length].id,
    bottom: bots[bIdx % bots.length].id,
    badge: artist.id as ArtistId,
    skinTone: (tIdx + hIdx) % 4,
    hairStyle: (eIdx + bIdx) % 5,
  };

  return {
    id: `code_${clean}`,
    name: `RIVAL #${tag}`,
    level,
    badge: artist.id,
    loadout,
    powerRating: Math.round(52 + level * 12),
    isCodeRival: true,
    tagline: `Share Code Rival · Repping ${artist.name}`,
  };
}

export function getMilestoneProgress(state: AppState, metric: string): number {
  switch (metric) {
    case 'checkIns':
      return state.checkInStreak;
    case 'votesCast':
      return state.votesCast;
    case 'duelsWon':
      return state.duelWins;
    case 'itemsOwned':
      return state.role === 'organizer' ? OUTFIT_CATALOG.length : state.ownedItems.length;
    case 'level':
      return state.level;
    case 'coinsCollected':
      return state.coinsCollected;
    case 'posterShares':
      return state.posterShares;
    default:
      return 0;
  }
}

export function formatCountdown(targetMs: number): {
  days: string;
  hours: string;
  mins: string;
  secs: string;
  reached: boolean;
} {
  const diff = Math.max(0, targetMs - Date.now());
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return {
    days: String(days).padStart(2, '0'),
    hours: String(hours).padStart(2, '0'),
    mins: String(mins).padStart(2, '0'),
    secs: String(secs).padStart(2, '0'),
    reached: diff <= 0,
  };
}
