import { LIVE_MAP_ZONES } from './data.ts';
import type {
  AvatarLoadout,
  PassRole,
  SquadChatMessage,
  SquadConnectionStatus,
  SquadMember,
  SquadSnapshot,
} from './types.ts';

const PEER_PREFIX = 'hy27-aylas-sq-';
const MAX_SQUAD_PLAYERS = 4;
const MAX_CHAT_HISTORY = 50;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface QuickChipOption {
  id: string;
  label: string;
  text: string;
  isPing: boolean;
  suggestZoneId?: string;
}

export const QUICK_ORGANIZER_CHIPS: QuickChipOption[] = [
  {
    id: 'chip_stage',
    label: 'ที่ STAGE',
    text: 'ที่ STAGE — พร้อมเช็กหน้าเวที!',
    isPing: true,
    suggestZoneId: 'stage',
  },
  {
    id: 'chip_standing',
    label: 'โซน STANDING',
    text: 'อยู่กลางลาน STANDING คนเริ่มแน่น!',
    isPing: true,
    suggestZoneId: 'standing',
  },
  {
    id: 'chip_sponser',
    label: 'เช็กแถบ SPONSER',
    text: 'เช็กบูธแถบ SPONSER & เครื่องดื่มอยู่ครับ!',
    isPing: true,
    suggestZoneId: 'sponser',
  },
  {
    id: 'chip_bonus_suki',
    label: 'ฝั่ง BONUS SUKI',
    text: 'อยู่ฝั่ง BONUS SUKI SIDE ทางเข้าลานจอดรถ!',
    isPing: true,
    suggestZoneId: 'bonus_suki_side',
  },
  {
    id: 'chip_behind_gaga',
    label: 'หลัง GAGA / INNER',
    text: 'รวมพลโซน BEHIND GAGA / INNER ZONE!',
    isPing: true,
    suggestZoneId: 'behind_gaga',
  },
  {
    id: 'chip_ping',
    label: 'PING!',
    text: 'PING! อยู่ตรงนี้นะ!',
    isPing: true,
  },
];

// Minimal typings for PeerJS loaded via CDN (window.Peer)
interface PeerDataConnection {
  peer: string;
  open: boolean;
  send: (data: unknown) => void;
  close: () => void;
  on: (event: string, cb: (...args: unknown[]) => void) => void;
}

interface PeerInstance {
  id: string;
  destroyed: boolean;
  disconnected: boolean;
  connect: (peerId: string, opts?: { reliable?: boolean }) => PeerDataConnection;
  destroy: () => void;
  reconnect: () => void;
  on: (event: string, cb: (...args: unknown[]) => void) => void;
}

interface PeerConstructor {
  new (id?: string, options?: Record<string, unknown>): PeerInstance;
}

type SquadPacket =
  | { type: 'member:hello'; member: SquadMember }
  | { type: 'member:update'; member: SquadMember }
  | { type: 'room:sync'; members: SquadMember[]; messages: SquadChatMessage[] }
  | { type: 'room:full'; maxPlayers: number }
  | { type: 'room:closed' }
  | { type: 'chat:msg'; message: SquadChatMessage }
  | {
      type: 'member:ping';
      senderId: string;
      zoneId: string;
      text: string;
      timestamp: number;
    };

export interface LocalProfile {
  name: string;
  role: PassRole;
  level: number;
  zoneId: string;
  loadout: AvatarLoadout;
}

export interface SquadEventHooks {
  onChange: (snapshot: SquadSnapshot) => void;
  onIncomingChat: (msg: SquadChatMessage, isFromSelf: boolean) => void;
  onIncomingPing: (sender: SquadMember, zoneId: string) => void;
  onMemberJoined: (member: SquadMember) => void;
  onToast: (text: string) => void;
}

const SIM_BOT_TEMPLATES: Omit<SquadMember, 'online'>[] = [
  {
    id: 'sim_bot_1',
    name: 'MINT.STAGE',
    role: 'organizer',
    level: 6,
    zoneId: 'standing',
    isBot: true,
    bubbleText: 'ลาน STANDING หน้าเวทีพร้อมแล้ว!',
    loadout: {
      top: 'top_backstage_crew',
      hat: 'hat_bucket_ink',
      eyewear: 'eye_clear_specs',
      bottom: 'bot_charcoal_cargo',
      badge: 'aylas',
      skinTone: 0,
      hairStyle: 1,
    },
  },
  {
    id: 'sim_bot_2',
    name: 'BEAM.SPNS',
    role: 'crew',
    level: 4,
    zoneId: 'sponser',
    isBot: true,
    bubbleText: 'แถบ SPONSER บูธเปิดครบทุกจุด!',
    loadout: {
      top: 'top_backstage_crew',
      hat: 'hat_cap_cobalt',
      eyewear: 'eye_dark_shades',
      bottom: 'bot_olive_cargo',
      badge: 'yented',
      skinTone: 1,
      hairStyle: 0,
    },
  },
  {
    id: 'sim_bot_3',
    name: 'PLENG.LOT',
    role: 'crew',
    level: 5,
    zoneId: 'bonus_suki_side',
    isBot: true,
    bubbleText: 'ฝั่ง BONUS SUKI ทางเข้าลื่นไหลครับ',
    loadout: {
      top: 'top_mustard_flannel',
      hat: 'hat_beanie_crimson',
      eyewear: 'eye_amber_shades',
      bottom: 'bot_baggy_denim',
      badge: 'camel',
      skinTone: 0,
      hairStyle: 2,
    },
  },
];

const SIM_BOT_CHAT_LINES: Record<string, string[]> = {
  stage: [
    'ที่ STAGE ไฟเวทีกับซาวด์เช็กพร้อมลุย!',
    'หน้า STAGE วงกำลังขึ้นเซ็ตเครื่องแล้ว',
    'เช็กมอนิเตอร์บน STAGE เรียบร้อยครับ',
  ],
  standing: [
    'ลาน STANDING สีเหลืองหน้าเวทีคนเริ่มเต็ม!',
    'ยืนโซน STANDING เห็นเวทีชัดมาก',
    'กลางลาน STANDING บรรยากาศเดือดสุดๆ!',
  ],
  sponser: [
    'แถบ SPONSER ด้านข้างบูธเครื่องดื่มคิวไว!',
    'เช็กบูธแถบ SPONSER เรียบร้อยทุกจุด',
    'แวะรับของแจกแถบ SPONSER ได้เลย',
  ],
  bonus_suki_side: [
    'ฝั่ง BONUS SUKI SIDE สแกนบัตรเข้าลานไวมาก',
    'เดินเข้าจากฝั่ง BONUS SUKI มุ่งหน้าเข้าด้านในได้เลย',
  ],
  behind_gaga: [
    'โซน BEHIND GAGA / INNER ZONE ลมเย็นชิลล์ดี!',
    'รวมตัวหลัง GAGA ก่อนเดินเข้าลาน STANDING กัน',
  ],
};

export function generateSquadCode(): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const c1 = letters[Math.floor(Math.random() * letters.length)];
  const c2 = letters[Math.floor(Math.random() * letters.length)];
  const d1 = digits[Math.floor(Math.random() * digits.length)];
  const d2 = digits[Math.floor(Math.random() * digits.length)];
  return `${c1}${c2}${d1}${d2}`;
}

export function sanitizeSquadCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4);
}

export function buildSquadJoinUrl(code: string): string {
  if (typeof window === 'undefined') return `?squad=${code}`;
  const url = new URL(window.location.href);
  url.searchParams.set('squad', code);
  return url.toString();
}

export function getSquadCodeFromUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const params = new URLSearchParams(window.location.search);
    const code = sanitizeSquadCode(params.get('squad') || '');
    return code.length === 4 ? code : '';
  } catch {
    return '';
  }
}

function makeMsgId(prefix = 'm'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

async function ensurePeerConstructor(): Promise<PeerConstructor | null> {
  const win = window as unknown as { Peer?: PeerConstructor };
  if (win.Peer) return win.Peer;

  // Attempt dynamic fallback load if defer script hasn't settled yet
  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src*="peerjs"]'
    );
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve(win.Peer ?? null);
    };

    const timer = window.setTimeout(finish, 3500);
    if (existing) {
      existing.addEventListener(
        'load',
        () => {
          window.clearTimeout(timer);
          finish();
        },
        { once: true }
      );
      existing.addEventListener(
        'error',
        () => {
          window.clearTimeout(timer);
          finish();
        },
        { once: true }
      );
      // Poll briefly in case script already finished loading
      const poll = window.setInterval(() => {
        if (win.Peer) {
          window.clearInterval(poll);
          window.clearTimeout(timer);
          finish();
        }
      }, 100);
      window.setTimeout(() => window.clearInterval(poll), 3500);
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
    script.async = true;
    script.onload = () => {
      window.clearTimeout(timer);
      finish();
    };
    script.onerror = () => {
      window.clearTimeout(timer);
      finish();
    };
    document.head.appendChild(script);
  });
}

export class SquadNetworkManager {
  private hooks: SquadEventHooks;
  private localId = `local_${Math.random().toString(36).slice(2, 8)}`;
  private localMember: SquadMember;

  private status: SquadConnectionStatus = 'offline';
  private roomCode = '';
  private error = '';
  private soloSim = false;

  private peer: PeerInstance | null = null;
  private hostConnections = new Map<string, PeerDataConnection>();
  private guestConn: PeerDataConnection | null = null;

  private remoteMembers = new Map<string, SquadMember>();
  private botMembers = new Map<string, SquadMember>();
  private messages: SquadChatMessage[] = [];
  private seenMsgIds = new Set<string>();

  private botIntervalId: number | null = null;
  private botReplyTimers: number[] = [];
  private joinTimeoutId: number | null = null;

  constructor(initialProfile: LocalProfile, hooks: SquadEventHooks) {
    this.hooks = hooks;
    this.localMember = {
      id: this.localId,
      name: initialProfile.name,
      role: initialProfile.role,
      level: initialProfile.level,
      zoneId: initialProfile.zoneId,
      loadout: { ...initialProfile.loadout },
      isSelf: true,
      online: true,
    };

    this.addLocalSystemMessage(
      'สร้างห้อง Squad หรือเปิด Solo Sim (3 Bots) เพื่อทดสอบแผนที่และแชทสดได้เลย!'
    );
  }

  getSnapshot(): SquadSnapshot {
    const members: SquadMember[] = [{ ...this.localMember, isSelf: true }];

    if (this.status === 'host' || this.status === 'connected') {
      for (const m of this.remoteMembers.values()) {
        if (m.id !== this.localMember.id && members.length < MAX_SQUAD_PLAYERS) {
          members.push({ ...m, isSelf: false });
        }
      }
    }

    if (this.soloSim) {
      for (const bot of this.botMembers.values()) {
        if (members.length < MAX_SQUAD_PLAYERS) {
          members.push({ ...bot, isSelf: false });
        }
      }
    }

    return {
      status: this.status,
      roomCode: this.roomCode,
      error: this.error,
      soloSim: this.soloSim,
      members,
      messages: [...this.messages],
      maxPlayers: MAX_SQUAD_PLAYERS,
    };
  }

  private emitChange() {
    this.hooks.onChange(this.getSnapshot());
  }

  updateLocalProfile(profile: LocalProfile, broadcast = true) {
    const prevZone = this.localMember.zoneId;
    const prevLoadoutStr = JSON.stringify(this.localMember.loadout);
    const nextLoadoutStr = JSON.stringify(profile.loadout);
    const changed =
      prevZone !== profile.zoneId ||
      prevLoadoutStr !== nextLoadoutStr ||
      this.localMember.name !== profile.name ||
      this.localMember.role !== profile.role ||
      this.localMember.level !== profile.level;

    this.localMember = {
      ...this.localMember,
      name: profile.name,
      role: profile.role,
      level: profile.level,
      zoneId: profile.zoneId,
      loadout: { ...profile.loadout },
      isSelf: true,
      online: true,
    };

    if (changed && broadcast) {
      this.broadcastLocalMemberUpdate();
    }
    this.emitChange();
  }

  private broadcastLocalMemberUpdate() {
    const payload: SquadPacket = {
      type: 'member:update',
      member: { ...this.localMember, isSelf: false },
    };
    if (this.status === 'host') {
      this.broadcastFromHost(payload);
    } else if (this.status === 'connected' && this.guestConn?.open) {
      this.guestConn.send(payload);
    }
  }

  async createRoom(customCode?: string, retryAttempt = 0): Promise<void> {
    this.disconnectPeerOnly(false);
    const code = customCode ? sanitizeSquadCode(customCode) : generateSquadCode();
    if (code.length !== 4) {
      this.error = 'Room code must be 4 characters.';
      this.emitChange();
      return;
    }

    this.status = 'creating';
    this.roomCode = code;
    this.error = '';
    this.emitChange();

    const PeerCtor = await ensurePeerConstructor();
    if (!PeerCtor) {
      this.status = 'error';
      this.error = 'PeerJS CDN unavailable. Toggle Solo Sim (3 Bots) to test offline.';
      this.emitChange();
      return;
    }

    try {
      const peerId = `${PEER_PREFIX}${code}`;
      const peer = new PeerCtor(peerId, {
        debug: 0,
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
          ],
        },
      });
      this.peer = peer;

      peer.on('open', (assignedId: unknown) => {
        if (this.peer !== peer) return;
        const idStr = typeof assignedId === 'string' ? assignedId : peerId;
        this.localMember.id = idStr;
        this.localMember.isHost = true;
        this.status = 'host';
        this.error = '';
        this.addLocalSystemMessage(
          `เปิดห้อง Squad ${code} แล้ว! ส่งโค้ดหรือลิงก์ให้เพื่อนอีกสูงสุด 3 คน`
        );
        this.hooks.onToast(`Squad Room ${code} is LIVE! Share code with up to 3 teammates.`);
        this.emitChange();
      });

      peer.on('connection', (rawConn: unknown) => {
        if (this.peer !== peer) return;
        const conn = rawConn as PeerDataConnection;
        this.attachHostConnection(conn);
      });

      peer.on('error', (err: unknown) => {
        if (this.peer !== peer) return;
        const e = err as { type?: string; message?: string };
        if (e.type === 'unavailable-id' && retryAttempt < 2) {
          // Rare collision: retry up to 2 times with a fresh code
          const retryCode = generateSquadCode();
          this.hooks.onToast(`Code ${code} busy, switching to ${retryCode}...`);
          void this.createRoom(retryCode, retryAttempt + 1);
          return;
        }
        this.status = 'error';
        this.error =
          e.type === 'network' || e.type === 'server-error'
            ? 'P2P server unreachable. Use Solo Sim (3 Bots) for local testing.'
            : e.message || 'Could not start Squad Room.';
        this.emitChange();
      });

      peer.on('disconnected', () => {
        if (this.peer !== peer || peer.destroyed) return;
        try {
          peer.reconnect();
        } catch {
          // ignore reconnect race
        }
      });
    } catch {
      this.status = 'error';
      this.error = 'WebRTC blocked in this browser. Try Solo Sim (3 Bots).';
      this.emitChange();
    }
  }

  async joinRoom(rawCode: string): Promise<void> {
    const code = sanitizeSquadCode(rawCode);
    if (code.length !== 4) {
      this.error = 'ใส่โค้ดห้อง 4 ตัวอักษร (เช่น HT42)';
      this.emitChange();
      return;
    }

    this.disconnectPeerOnly(false);
    this.status = 'joining';
    this.roomCode = code;
    this.error = '';
    this.emitChange();

    const PeerCtor = await ensurePeerConstructor();
    if (!PeerCtor) {
      this.status = 'error';
      this.error = 'PeerJS CDN unavailable. Toggle Solo Sim (3 Bots) instead.';
      this.emitChange();
      return;
    }

    try {
      const peer = new PeerCtor(undefined, {
        debug: 0,
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
          ],
        },
      });
      this.peer = peer;

      this.clearJoinTimeout();
      this.joinTimeoutId = window.setTimeout(() => {
        if (this.status === 'joining' && this.peer === peer) {
          this.status = 'error';
          this.error = `ไม่พบห้อง ${code} (หมดเวลาเชื่อมต่อ) ลองเช็กโค้ดหรือเปิด Solo Sim`;
          this.disconnectPeerOnly(false, true);
          this.emitChange();
        }
      }, 10000);

      peer.on('open', (assignedId: unknown) => {
        if (this.peer !== peer) return;
        const idStr = typeof assignedId === 'string' ? assignedId : this.localId;
        this.localMember.id = idStr;
        this.localMember.isHost = false;

        const hostPeerId = `${PEER_PREFIX}${code}`;
        const conn = peer.connect(hostPeerId, { reliable: true });
        this.guestConn = conn;

        conn.on('open', () => {
          if (this.guestConn !== conn) return;
          this.clearJoinTimeout();
          this.status = 'connected';
          this.error = '';
          const hello: SquadPacket = {
            type: 'member:hello',
            member: { ...this.localMember, isSelf: false, isHost: false },
          };
          conn.send(hello);
          this.hooks.onToast(`Connected to Squad Room ${code}!`);
          this.emitChange();
        });

        conn.on('data', (raw: unknown) => {
          if (this.guestConn !== conn) return;
          this.handleGuestPacket(raw as SquadPacket);
        });

        conn.on('close', () => {
          if (this.guestConn !== conn) return;
          this.clearJoinTimeout();
          if (this.status === 'connected') {
            this.addLocalSystemMessage(`หลุดการเชื่อมต่อจากห้อง ${code}`);
            this.hooks.onToast(`Disconnected from Squad ${code}.`);
          }
          this.remoteMembers.clear();
          this.guestConn = null;
          if (this.status !== 'error') {
            this.status = 'offline';
            this.roomCode = '';
          }
          this.emitChange();
        });

        conn.on('error', () => {
          if (this.guestConn !== conn) return;
          this.clearJoinTimeout();
          this.status = 'error';
          this.error = `เชื่อมต่อห้อง ${code} ไม่สำเร็จ ลองใหม่อีกครั้ง`;
          this.emitChange();
        });
      });

      peer.on('error', (err: unknown) => {
        if (this.peer !== peer) return;
        this.clearJoinTimeout();
        const e = err as { type?: string; message?: string };
        this.status = 'error';
        if (e.type === 'peer-unavailable') {
          this.error = `ไม่พบห้อง ${code} — ตรวจสอบว่า Host เปิดห้องอยู่`;
        } else {
          this.error = 'P2P connection blocked or offline. Try Solo Sim (3 Bots).';
        }
        this.emitChange();
      });
    } catch {
      this.status = 'error';
      this.error = 'WebRTC unavailable in this browser. Try Solo Sim (3 Bots).';
      this.emitChange();
    }
  }

  leaveRoom() {
    if (this.status === 'host') {
      this.broadcastFromHost({ type: 'room:closed' });
    }
    const oldCode = this.roomCode;
    this.disconnectPeerOnly(true);
    if (oldCode) {
      this.addLocalSystemMessage(`ออกจากห้อง Squad ${oldCode} แล้ว`);
      this.hooks.onToast(`Left Squad Room ${oldCode}.`);
    }
    this.emitChange();
  }

  private clearJoinTimeout() {
    if (this.joinTimeoutId !== null) {
      window.clearTimeout(this.joinTimeoutId);
      this.joinTimeoutId = null;
    }
  }

  private disconnectPeerOnly(resetStatus: boolean, keepError = false) {
    this.clearJoinTimeout();
    for (const conn of this.hostConnections.values()) {
      try {
        conn.close();
      } catch {
        // ignore
      }
    }
    this.hostConnections.clear();

    const oldGuestConn = this.guestConn;
    this.guestConn = null;
    if (oldGuestConn) {
      try {
        oldGuestConn.close();
      } catch {
        // ignore
      }
    }

    const oldPeer = this.peer;
    this.peer = null;
    if (oldPeer) {
      try {
        oldPeer.destroy();
      } catch {
        // ignore
      }
    }

    this.remoteMembers.clear();
    this.localMember.isHost = false;
    if (resetStatus) {
      this.status = 'offline';
      this.roomCode = '';
      if (!keepError) this.error = '';
    }
  }

  private attachHostConnection(conn: PeerDataConnection) {
    conn.on('open', () => {
      // Enforce max 4 real players in room (1 host + 3 guests)
      if (1 + this.hostConnections.size >= MAX_SQUAD_PLAYERS) {
        conn.send({ type: 'room:full', maxPlayers: MAX_SQUAD_PLAYERS } satisfies SquadPacket);
        window.setTimeout(() => conn.close(), 150);
        return;
      }
      this.hostConnections.set(conn.peer, conn);
    });

    conn.on('data', (raw: unknown) => {
      this.handleHostPacket(conn, raw as SquadPacket);
    });

    conn.on('close', () => {
      this.hostConnections.delete(conn.peer);
      const leaving = this.remoteMembers.get(conn.peer);
      if (leaving) {
        this.remoteMembers.delete(conn.peer);
        const sysMsg = this.createSystemMessage(`${leaving.name} ออกจาก Squad แล้ว`);
        this.appendMessageIdempotent(sysMsg);
        this.syncRoomToAllGuests();
        this.emitChange();
      }
    });

    conn.on('error', () => {
      this.hostConnections.delete(conn.peer);
      this.remoteMembers.delete(conn.peer);
      this.syncRoomToAllGuests();
      this.emitChange();
    });
  }

  private handleHostPacket(conn: PeerDataConnection, packet: SquadPacket) {
    if (!packet || typeof packet !== 'object') return;

    switch (packet.type) {
      case 'member:hello': {
        const incoming: SquadMember = {
          ...packet.member,
          id: conn.peer,
          isSelf: false,
          isHost: false,
          online: true,
        };
        const existed = this.remoteMembers.has(conn.peer);
        this.remoteMembers.set(conn.peer, incoming);
        if (!existed) {
          const joinMsg = this.createSystemMessage(
            `${incoming.name} เข้าร่วม Squad แล้ว!`
          );
          this.appendMessageIdempotent(joinMsg);
          this.hooks.onMemberJoined(incoming);
        }
        this.syncRoomToAllGuests();
        this.emitChange();
        break;
      }

      case 'member:update': {
        const existing = this.remoteMembers.get(conn.peer);
        const updated: SquadMember = {
          ...(existing ?? packet.member),
          ...packet.member,
          id: conn.peer,
          isSelf: false,
          isHost: false,
          online: true,
        };
        this.remoteMembers.set(conn.peer, updated);
        this.broadcastFromHost(
          { type: 'member:update', member: updated },
          conn.peer
        );
        this.emitChange();
        break;
      }

      case 'chat:msg': {
        const msg: SquadChatMessage = {
          ...packet.message,
          senderId: conn.peer,
        };
        if (this.appendMessageIdempotent(msg)) {
          this.applyBubbleToMember(conn.peer, msg.text, msg.isPing);
          this.broadcastFromHost({ type: 'chat:msg', message: msg }, conn.peer);
          this.hooks.onIncomingChat(msg, false);
          if (msg.isPing) {
            const sender = this.remoteMembers.get(conn.peer);
            if (sender) {
              this.hooks.onIncomingPing(sender, msg.zoneId || sender.zoneId);
            }
          }
          this.emitChange();
        }
        break;
      }

      case 'member:ping': {
        const sender = this.remoteMembers.get(conn.peer);
        if (sender) {
          sender.lastPingAt = Date.now();
          sender.bubbleText = packet.text;
          sender.bubbleAt = Date.now();
          this.broadcastFromHost(
            { ...packet, senderId: conn.peer },
            conn.peer
          );
          this.hooks.onIncomingPing(sender, packet.zoneId);
          this.emitChange();
        }
        break;
      }
    }
  }

  private handleGuestPacket(packet: SquadPacket) {
    if (!packet || typeof packet !== 'object') return;

    switch (packet.type) {
      case 'room:full': {
        this.status = 'error';
        this.error = `ห้องเต็มแล้ว (${packet.maxPlayers}/${packet.maxPlayers} คน)`;
        this.disconnectPeerOnly(false, true);
        this.emitChange();
        break;
      }

      case 'room:closed': {
        this.addLocalSystemMessage('Host ปิดห้อง Squad แล้ว');
        this.hooks.onToast('Host closed the Squad Room.');
        this.disconnectPeerOnly(true);
        this.emitChange();
        break;
      }

      case 'room:sync': {
        const prevIds = new Set(this.remoteMembers.keys());
        this.remoteMembers.clear();
        for (const m of packet.members) {
          if (m.id === this.localMember.id) continue;
          this.remoteMembers.set(m.id, { ...m, isSelf: false, online: true });
          if (!prevIds.has(m.id)) {
            this.hooks.onMemberJoined(m);
          }
        }
        for (const msg of packet.messages) {
          this.appendMessageIdempotent(msg);
        }
        this.emitChange();
        break;
      }

      case 'member:update': {
        if (packet.member.id === this.localMember.id) return;
        const existing = this.remoteMembers.get(packet.member.id);
        this.remoteMembers.set(packet.member.id, {
          ...(existing ?? packet.member),
          ...packet.member,
          isSelf: false,
          online: true,
        });
        this.emitChange();
        break;
      }

      case 'chat:msg': {
        const isFromSelf = packet.message.senderId === this.localMember.id;
        if (this.appendMessageIdempotent(packet.message)) {
          this.applyBubbleToMember(
            packet.message.senderId,
            packet.message.text,
            packet.message.isPing
          );
          this.hooks.onIncomingChat(packet.message, isFromSelf);
          if (packet.message.isPing && !isFromSelf) {
            const sender = this.remoteMembers.get(packet.message.senderId);
            if (sender) {
              this.hooks.onIncomingPing(
                sender,
                packet.message.zoneId || sender.zoneId
              );
            }
          }
          this.emitChange();
        }
        break;
      }

      case 'member:ping': {
        if (packet.senderId === this.localMember.id) return;
        const sender = this.remoteMembers.get(packet.senderId);
        if (sender) {
          sender.lastPingAt = Date.now();
          sender.bubbleText = packet.text;
          sender.bubbleAt = Date.now();
          this.hooks.onIncomingPing(sender, packet.zoneId);
          this.emitChange();
        }
        break;
      }
    }
  }

  private getAuthoritativeRealMembers(): SquadMember[] {
    const list: SquadMember[] = [{ ...this.localMember, isSelf: false, isHost: true }];
    for (const m of this.remoteMembers.values()) {
      list.push({ ...m, isSelf: false });
    }
    return list.slice(0, MAX_SQUAD_PLAYERS);
  }

  private syncRoomToAllGuests() {
    if (this.status !== 'host') return;
    const syncPacket: SquadPacket = {
      type: 'room:sync',
      members: this.getAuthoritativeRealMembers(),
      messages: this.messages.slice(-30),
    };
    this.broadcastFromHost(syncPacket);
  }

  private broadcastFromHost(packet: SquadPacket, excludePeerId?: string) {
    for (const [peerId, conn] of this.hostConnections.entries()) {
      if (peerId === excludePeerId) continue;
      if (conn.open) {
        try {
          conn.send(packet);
        } catch {
          // ignore transient send error
        }
      }
    }
  }

  sendChatMessage(rawText: string, options?: { isPing?: boolean; zoneId?: string }): boolean {
    const text = rawText.trim().slice(0, 140);
    if (!text) return false;

    const isPing = Boolean(options?.isPing);
    const zoneId = options?.zoneId || this.localMember.zoneId;
    const now = Date.now();

    const msg: SquadChatMessage = {
      id: makeMsgId('msg'),
      senderId: this.localMember.id,
      senderName: this.localMember.name,
      senderRole: this.localMember.role,
      text,
      timestamp: now,
      isPing,
      zoneId,
    };

    // Optimistic local update
    this.appendMessageIdempotent(msg);
    this.localMember.bubbleText = text;
    this.localMember.bubbleAt = now;
    if (isPing) {
      this.localMember.lastPingAt = now;
    }

    const packet: SquadPacket = { type: 'chat:msg', message: msg };
    if (this.status === 'host') {
      this.broadcastFromHost(packet);
    } else if (this.status === 'connected' && this.guestConn?.open) {
      this.guestConn.send(packet);
    }

    this.hooks.onIncomingChat(msg, true);
    if (isPing) {
      this.hooks.onIncomingPing(this.localMember, zoneId);
    }

    // In Solo Sim mode, let simulated teammates react to pings / quick chips
    if (this.soloSim && isPing) {
      this.triggerSimBotReaction(zoneId, text);
    }

    this.emitChange();
    return true;
  }

  /* ============================================================
     SOLO SIM (3 BOTS) — SINGLE-DEVICE TESTING MODE
     ============================================================ */

  setSoloSim(enabled: boolean) {
    if (this.soloSim === enabled) return;
    this.soloSim = enabled;

    if (enabled) {
      this.botMembers.clear();
      const now = Date.now();
      for (const tpl of SIM_BOT_TEMPLATES) {
        this.botMembers.set(tpl.id, {
          ...tpl,
          loadout: { ...tpl.loadout },
          bubbleAt: now,
          online: true,
        });
      }
      this.addLocalSystemMessage(
        'เปิดโหมด Solo Sim (3 Bots) — ทีมงานจำลอง 3 คนออนไลน์พร้อมเดินและแชทแล้ว!'
      );
      this.startBotLoop();
    } else {
      this.stopBotLoop();
      this.botMembers.clear();
      this.addLocalSystemMessage('ปิดโหมด Solo Sim (3 Bots) แล้ว');
    }

    this.emitChange();
  }

  private startBotLoop() {
    this.stopBotLoop();
    this.botIntervalId = window.setInterval(() => {
      if (!this.soloSim || this.botMembers.size === 0) return;
      const bots = Array.from(this.botMembers.values());
      const chosen = bots[Math.floor(Math.random() * bots.length)];
      if (!chosen) return;

      const availableZones = LIVE_MAP_ZONES.filter((z) => z.id !== chosen.zoneId);
      const nextZone =
        availableZones[Math.floor(Math.random() * availableZones.length)] ??
        LIVE_MAP_ZONES[0];

      chosen.zoneId = nextZone.id;
      const lines = SIM_BOT_CHAT_LINES[nextZone.id] ?? [
        `ย้ายมาเช็กจุด ${nextZone.shortName} แล้ว`,
      ];
      const line = lines[Math.floor(Math.random() * lines.length)];
      const now = Date.now();
      chosen.bubbleText = line;
      chosen.bubbleAt = now;

      // 65% chance to also post into squad chat so chat feels alive without spamming
      if (Math.random() < 0.65) {
        const msg: SquadChatMessage = {
          id: makeMsgId('bot'),
          senderId: chosen.id,
          senderName: chosen.name,
          senderRole: chosen.role,
          text: line,
          timestamp: now,
          zoneId: nextZone.id,
        };
        this.appendMessageIdempotent(msg);
        this.hooks.onIncomingChat(msg, false);
      }

      this.emitChange();
    }, 6800);
  }

  private triggerSimBotReaction(targetZoneId: string, promptText: string) {
    const bots = Array.from(this.botMembers.values());
    if (bots.length === 0) return;
    const zone =
      LIVE_MAP_ZONES.find((z) => z.id === targetZoneId) ?? LIVE_MAP_ZONES[0];

    const responders = bots.slice(0, 2);
    responders.forEach((bot, idx) => {
      const delay = 1100 + idx * 1250 + Math.random() * 550;
      const timerId = window.setTimeout(() => {
        if (!this.soloSim) return;
        const liveBot = this.botMembers.get(bot.id);
        if (!liveBot) return;

        liveBot.zoneId = zone.id;
        const now = Date.now();
        const reply =
          promptText.includes('SPONSER') || promptText.includes('เครื่องดื่ม')
            ? idx === 0
              ? 'รับทราบ! กำลังเดินไปเช็กแถบ SPONSER ด้วย'
              : 'โซน SPONSER ริมข้างเวทีคิวโอเคอยู่ครับ!'
            : promptText.includes('BONUS')
              ? idx === 0
                ? 'กำลังเดินไปฝั่ง BONUS SUKI SIDE ครับ!'
                : 'อยู่ทางเข้าฝั่ง Bonus Suki แล้ว เห็นกันแน่นอน!'
              : promptText.includes('GAGA') || promptText.includes('หลังเวที')
                ? idx === 0
                  ? 'กำลังเดินเข้าไปจุด BEHIND GAGA ด้านในครับ!'
                  : 'ถึงโซนด้านในหลัง GAGA แล้ว พร้อมลุย!'
                : idx === 0
                  ? `รับทราบ! กำลังไปหาที่ ${zone.shortName}`
                  : `เห็น Ping แล้ว! เจอกันที่ ${zone.shortName}`;

        liveBot.bubbleText = reply;
        liveBot.bubbleAt = now;
        liveBot.lastPingAt = idx === 0 ? now : liveBot.lastPingAt;

        const msg: SquadChatMessage = {
          id: makeMsgId('botr'),
          senderId: liveBot.id,
          senderName: liveBot.name,
          senderRole: liveBot.role,
          text: reply,
          timestamp: now,
          isPing: idx === 0,
          zoneId: zone.id,
        };
        this.appendMessageIdempotent(msg);
        this.hooks.onIncomingChat(msg, false);
        if (idx === 0) {
          this.hooks.onIncomingPing(liveBot, zone.id);
        }
        this.emitChange();
      }, delay);
      this.botReplyTimers.push(timerId);
    });
  }

  private stopBotLoop() {
    if (this.botIntervalId !== null) {
      window.clearInterval(this.botIntervalId);
      this.botIntervalId = null;
    }
    for (const id of this.botReplyTimers) {
      window.clearTimeout(id);
    }
    this.botReplyTimers = [];
  }

  private applyBubbleToMember(memberId: string, text: string, isPing?: boolean) {
    const now = Date.now();
    if (memberId === this.localMember.id) {
      this.localMember.bubbleText = text;
      this.localMember.bubbleAt = now;
      if (isPing) this.localMember.lastPingAt = now;
      return;
    }
    const remote = this.remoteMembers.get(memberId);
    if (remote) {
      remote.bubbleText = text;
      remote.bubbleAt = now;
      if (isPing) remote.lastPingAt = now;
    }
  }

  private createSystemMessage(text: string): SquadChatMessage {
    return {
      id: makeMsgId('sys'),
      senderId: 'system',
      senderName: 'SQUAD RADIO',
      senderRole: 'organizer',
      text,
      timestamp: Date.now(),
      system: true,
    };
  }

  private addLocalSystemMessage(text: string) {
    this.appendMessageIdempotent(this.createSystemMessage(text));
  }

  private appendMessageIdempotent(msg: SquadChatMessage): boolean {
    if (this.seenMsgIds.has(msg.id)) return false;
    this.seenMsgIds.add(msg.id);
    this.messages.push(msg);
    if (this.messages.length > MAX_CHAT_HISTORY) {
      this.messages = this.messages.slice(-MAX_CHAT_HISTORY);
    }
    return true;
  }

  destroy() {
    this.stopBotLoop();
    this.disconnectPeerOnly(true);
  }
}

export function getCodeAlphabetInfo(): string {
  return CODE_CHARS;
}
