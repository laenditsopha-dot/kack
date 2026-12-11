export type TabId = 'camp' | 'lookbook' | 'quests' | 'duel' | 'news';

export type SimPhase = 'pre' | 'live' | 'finale';

export type PassRole = 'attendee' | 'crew' | 'organizer';

export type OutfitCategory = 'top' | 'hat' | 'eyewear' | 'bottom' | 'badge';

export type ArtistId =
  | 'aylas'
  | 'yented'
  | 'camel'
  | 'summer'
  | 'tst92'
  | 'richyta'
  | 'savithri';

export interface OutfitItem {
  id: string;
  category: OutfitCategory;
  name: string;
  tag: string;
  primary: string;
  secondary: string;
  accent?: string;
  unlockLevel: number;
  coinPrice: number;
  rarity: 'COMMON' | 'RARE' | 'VIP DROP' | 'CREW ONLY';
  pattern?: 'solid' | 'plaid' | 'camo' | 'stripe' | 'denim' | 'knit' | 'jersey' | 'crew';
  exclusiveRole?: 'crew' | 'organizer';
}

export interface AvatarLoadout {
  top: string;
  hat: string;
  eyewear: string;
  bottom: string;
  badge: ArtistId;
  skinTone: number;
  hairStyle: number;
}

export interface HypePoll {
  id: string;
  title: string;
  subtitle: string;
  options: {
    id: string;
    label: string;
    artistId: ArtistId;
    baseVotes: number;
    accent: string;
  }[];
  rewardExp: number;
  rewardCoins: number;
  cooldownSec: number;
}

export interface MilestoneQuest {
  id: string;
  title: string;
  description: string;
  rewardExp: number;
  rewardCoins: number;
  target: number;
  metric: 'checkIns' | 'votesCast' | 'duelsWon' | 'itemsOwned' | 'level' | 'coinsCollected' | 'posterShares';
}

export interface DuelOpponent {
  id: string;
  name: string;
  level: number;
  badge: ArtistId;
  loadout: AvatarLoadout;
  powerRating: number;
  isCodeRival?: boolean;
  tagline: string;
}

export interface MapZone {
  id: string;
  name: string;
  shortName: string;
  x: number; // 0..192 pixel coordinate
  y: number; // 0..128 pixel coordinate
  color: string;
  description: string;
  crowd: 'CHILL' | 'WARMING UP' | 'PACKED';
}

export interface PartyFriend {
  id: string;
  name: string;
  zoneId: string;
  badge: ArtistId;
  status: string;
  battery: number;
  loadout: AvatarLoadout;
  pinged?: boolean;
}

export interface AppState {
  unlocked: boolean;
  wristbandCode: string;
  role: PassRole;
  nickname: string;
  level: number;
  exp: number;
  coins: number;
  hypePoints: number;
  duelWins: number;
  duelLosses: number;
  coinsCollected: number;
  muted: boolean;
  activeTab: TabId;
  simPhase: SimPhase;
  loadout: AvatarLoadout;
  ownedItems: string[];
  checkInStreak: number;
  lastCheckInDate: string; // YYYY-MM-DD
  checkInCooldownUntil: number;
  votesCast: number;
  pollVotes: Record<string, Record<string, number>>;
  pollCooldowns: Record<string, number>;
  posterShareCooldownUntil: number;
  posterShares: number;
  claimedMilestones: string[];
  liveZoneId: string;
  lastSquadPingAt: number;
  announcements: AnnouncementItem[];
  likedAnnouncementIds: string[];
  organizerChat: OrganizerChatMessage[];
  auditionBestScore: number;
  auditionPlays: number;
}

export type AnnouncementCategory = 'PINNED' | 'TICKETS' | 'LINEUP' | 'UPDATE';

export interface AnnouncementItem {
  id: string;
  title: string;
  body: string;
  category: AnnouncementCategory;
  authorName: string;
  authorRole: PassRole;
  createdAt: number;
  likes: number;
  pinned?: boolean;
  isCustom?: boolean;
}

export interface OrganizerChatMessage {
  id: string;
  senderName: string;
  senderRole: PassRole;
  text: string;
  topic?: string;
  timestamp: number;
  isOfficial?: boolean;
}

export interface AuditionTrackSlot {
  id: string;
  artistId: ArtistId;
  title: string;
  artistLabel: string;
  bpm: number;
  difficulty: 'CHILL' | 'GROOVE' | 'FEVER';
  accent: string;
  durationSec: number;
  licenseSlotLabel: string;
  chordRoots: number[];
}

export type SquadConnectionStatus =
  | 'offline'
  | 'creating'
  | 'joining'
  | 'host'
  | 'connected'
  | 'error';

export interface SquadMember {
  id: string;
  name: string;
  role: PassRole;
  level: number;
  zoneId: string;
  loadout: AvatarLoadout;
  isSelf?: boolean;
  isHost?: boolean;
  isBot?: boolean;
  bubbleText?: string;
  bubbleAt?: number;
  lastPingAt?: number;
  online: boolean;
}

export interface SquadChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: PassRole;
  text: string;
  timestamp: number;
  isPing?: boolean;
  zoneId?: string;
  system?: boolean;
}

export interface SquadSnapshot {
  status: SquadConnectionStatus;
  roomCode: string;
  error: string;
  soloSim: boolean;
  members: SquadMember[];
  messages: SquadChatMessage[];
  maxPlayers: number;
}

