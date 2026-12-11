import { sfx } from './audio.ts';
import {
  type ArrowDir,
  type AuditionHudState,
  type AuditionResult,
  BeatAuditionController,
} from './auditionGame.ts';
import {
  AI_DUEL_BOTS,
  ARTISTS,
  AUDITION_TRACK_SLOTS,
  DEFAULT_ORGANIZER_CHAT,
  EVENT_INFO,
  HAIR_COLORS,
  HYPE_POLLS,
  LIVE_MAP_ZONES,
  MILESTONE_QUESTS,
  ORGANIZER_DIRECT_TOPICS,
  OUTFIT_CATALOG,
  PROMPTPAY_ID,
  SKIN_TONES,
  TEA_PRESET_AMOUNTS,
  getArtistById,
  getRankForPoints,
} from './data.ts';
import { renderOutfitProductSvg } from './itemArt.ts';
import {
  CampSceneController,
  type LiveMapMotionEntry,
  drawDuelArena,
  drawLiveMap,
  drawLookbookPreview,
  renderSurvivorPass,
} from './pixelArt.ts';
import {
  formatPromptPayPhone,
  renderPromptPayQrToCanvas,
} from './promptpay.ts';
import {
  QUICK_ORGANIZER_CHIPS,
  SquadNetworkManager,
  buildSquadJoinUrl,
  getSquadCodeFromUrl,
  sanitizeSquadCode,
} from './squadNetwork.ts';
import {
  createDefaultState,
  expRequiredForLevel,
  formatCountdown,
  formatPasscodeInput,
  generateFighterCode,
  generateValidAttendeeCode,
  getDefaultOwnedItems,
  getMilestoneProgress,
  getTodayKey,
  grantRewards,
  loadState,
  parseFighterCode,
  saveState,
  validateWristbandCode,
} from './state.ts';
import type {
  AnnouncementCategory,
  AppState,
  ArtistId,
  DuelOpponent,
  OutfitCategory,
  PassRole,
  SimPhase,
  SquadChatMessage,
  SquadMember,
  SquadSnapshot,
  TabId,
} from './types.ts';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatSeconds(msRemaining: number): string {
  const sec = Math.max(0, Math.ceil(msRemaining / 1000));
  if (sec >= 3600) {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    return `${h}h ${String(m).padStart(2, '0')}m`;
  }
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${String(s).padStart(2, '0')}s` : `${s}s`;
}

function getYesterdayKey(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy textarea copy (for restricted iframes)
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

type UiThemeId = 'poster' | 'noir' | 'crimson' | 'cobalt';

const UI_THEME_STORAGE_KEY = 'kack_ui_theme_v1';

const UI_THEMES: { id: UiThemeId; shortLabel: string; label: string }[] = [
  { id: 'poster', shortLabel: 'POSTER', label: 'CLASSIC POSTER' },
  { id: 'noir', shortLabel: 'NOIR', label: 'RUNWAY NOIR' },
  { id: 'crimson', shortLabel: 'RED', label: 'DROP RED' },
  { id: 'cobalt', shortLabel: 'DENIM', label: 'TOKYO DENIM' },
];

function loadUiTheme(): UiThemeId {
  try {
    const saved = localStorage.getItem(UI_THEME_STORAGE_KEY);
    if (saved === 'poster' || saved === 'noir' || saved === 'crimson' || saved === 'cobalt') {
      return saved;
    }
  } catch {
    // Ignore storage access errors in restricted frames
  }
  return 'poster';
}

function saveUiTheme(theme: UiThemeId): void {
  try {
    localStorage.setItem(UI_THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage access errors
  }
}

class FestivalCompanionApp {
  private root: HTMLElement;
  private state: AppState;
  private uiTheme: UiThemeId = loadUiTheme();
  private toastTimer: number | null = null;
  private tickerInterval: number | null = null;

  // Ephemeral UI state
  private gateCodeInput = '';
  private gateNicknameInput = '';
  private gateError = '';
  private lookbookCategory: OutfitCategory = 'top';
  private campStatus = 'กำลังชิลล์ในห้องแต่งตัว';
  private showPosterModal = false;
  private showProfileModal = false;
  private showOrganizerDebugModal = false;
  private showTeaModal = false;
  private teaAmountInput = '50';
  private teaQrRenderSeq = 0;
  private generatedTicketSample = '';

  // Active canvas controllers & animation loops
  private campController: CampSceneController | null = null;
  private auditionController: BeatAuditionController | null = null;
  private secondaryRafId = 0;

  // Games & Beat Audition ephemeral state
  private gamesSubMode: 'duel' | 'audition' = 'duel';
  private selectedAuditionTrackId = AUDITION_TRACK_SLOTS[0].id;
  private auditionLastResult: AuditionResult | null = null;
  private auditionRewardSummary = '';
  private auditionHudRunning = false;

  // News & Direct-to-Organizer Chat ephemeral state
  private newsSubTab: 'announcements' | 'direct' = 'announcements';
  private newsCategoryFilter: 'ALL' | AnnouncementCategory = 'ALL';
  private newsDraftTitle = '';
  private newsDraftBody = '';
  private newsDraftCategory: AnnouncementCategory = 'UPDATE';
  private newsDraftPinned = false;
  private activeDirectTopic = '';

  // Duel ephemeral runtime state
  private selectedOpponent: DuelOpponent = AI_DUEL_BOTS[0];
  private rivalCodeInput = '';
  private duelPhase: 'ready' | 'fighting' | 'result' = 'ready';
  private duelTimeLeft = 10.0;
  private duelPlayerPower = 0;
  private duelEnemyPower = 0;
  private duelCombo = 0;
  private duelLastTapAt = 0;
  private duelShakeIntensity = 0;
  private duelFlashAlpha = 0;
  private duelWinner: 'none' | 'player' | 'enemy' = 'none';
  private duelRewardSummary = '';
  private motionEnabled = false;
  private lastShakeAt = 0;
  private boundMotionHandler: ((e: DeviceMotionEvent) => void) | null = null;
  private boundKeyHandler: ((e: KeyboardEvent) => void) | null = null;

  // Live Mode real-time 4-player Squad Network (PeerJS CDN + Solo Sim 3 Bots)
  private squadNet: SquadNetworkManager;
  private squadSnapshot: SquadSnapshot;
  private liveMapMotion = new Map<string, LiveMapMotionEntry>();
  private squadJoinInput = '';
  private squadChatCollapsed = false;
  private squadUnreadCount = 0;
  private pendingUrlSquadCode = '';
  private liveSimEndMs = Date.now() + (4 * 3600 + 22 * 60) * 1000;

  constructor(root: HTMLElement) {
    this.root = root;
    this.state = loadState();
    this.gateNicknameInput = this.state.nickname;
    sfx.setMuted(this.state.muted);
    this.applyThemeAttributes();

    this.pendingUrlSquadCode = getSquadCodeFromUrl();
    if (this.pendingUrlSquadCode) {
      this.squadJoinInput = this.pendingUrlSquadCode;
    }

    this.squadNet = new SquadNetworkManager(
      {
        name: this.state.nickname,
        role: this.state.role,
        level: this.state.level,
        zoneId: this.state.liveZoneId,
        loadout: this.state.loadout,
      },
      {
        onChange: (snap) => {
          this.squadSnapshot = snap;
          if (this.state.unlocked && this.state.simPhase === 'live') {
            this.patchLiveSquadDom();
          }
        },
        onIncomingChat: (msg, isFromSelf) => {
          if (!isFromSelf && !msg.system) {
            if (!msg.isPing) {
              sfx.playChatPop();
            }
            if (this.squadChatCollapsed || this.state.simPhase !== 'live') {
              this.squadUnreadCount += 1;
            }
          }
        },
        onIncomingPing: (sender, zoneId) => {
          const z = LIVE_MAP_ZONES.find((zm) => zm.id === zoneId);
          if (!sender.isSelf) {
            sfx.playPing();
            this.showToast(
              `PING! ${sender.name} @ ${z?.shortName ?? 'HATYAI VILLAGE'}`
            );
          }
        },
        onMemberJoined: (member) => {
          sfx.playSquadJoin();
          this.showToast(`${member.name} joined your Squad!`);
        },
        onToast: (text) => this.showToast(text),
      }
    );
    this.squadSnapshot = this.squadNet.getSnapshot();

    if (this.state.unlocked && this.pendingUrlSquadCode) {
      const code = this.pendingUrlSquadCode;
      this.pendingUrlSquadCode = '';
      this.state.simPhase = 'live';
      saveState(this.state);
      this.render();
      void this.squadNet.joinRoom(code);
    } else {
      this.render();
    }
    this.startGlobalTimers();
  }

  private persist() {
    saveState(this.state);
    this.squadNet.updateLocalProfile({
      name: this.state.nickname,
      role: this.state.role,
      level: this.state.level,
      zoneId: this.state.liveZoneId,
      loadout: this.state.loadout,
    });
  }

  private showToast(message: string) {
    let el = document.getElementById('hy27-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'hy27-toast';
      el.className = 'toast-banner';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.classList.add('show');
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      el?.classList.remove('show');
    }, 2600);
  }

  private cleanupLoops() {
    if (this.campController) {
      this.campController.stop();
      this.campController = null;
    }
    if (this.auditionController) {
      this.auditionController.stop();
      this.auditionController = null;
      this.auditionHudRunning = false;
    }
    if (this.secondaryRafId) {
      cancelAnimationFrame(this.secondaryRafId);
      this.secondaryRafId = 0;
    }
    if (this.boundMotionHandler) {
      window.removeEventListener('devicemotion', this.boundMotionHandler);
      this.boundMotionHandler = null;
    }
    if (this.boundKeyHandler) {
      window.removeEventListener('keydown', this.boundKeyHandler);
      this.boundKeyHandler = null;
    }
  }

  private startGlobalTimers() {
    if (this.tickerInterval !== null) window.clearInterval(this.tickerInterval);
    this.tickerInterval = window.setInterval(() => {
      this.updateLiveClockDom();
      this.updateQuestCooldownDom();
    }, 1000);
  }

  private getLiveClockText(): string {
    const now = Date.now();
    if (now >= EVENT_INFO.doorsTimestamp && now < EVENT_INFO.midnightTimestamp) {
      const liveCd = formatCountdown(EVENT_INFO.midnightTimestamp);
      return `${liveCd.hours}:${liveCd.mins}:${liveCd.secs}`;
    }
    if (this.liveSimEndMs <= now) {
      this.liveSimEndMs = now + (4 * 3600 + 22 * 60) * 1000;
    }
    const simCd = formatCountdown(this.liveSimEndMs);
    return `${simCd.hours}:${simCd.mins}:${simCd.secs}`;
  }

  private updateLiveClockDom() {
    const cd = formatCountdown(EVENT_INFO.doorsTimestamp);
    const headerClock = document.getElementById('header-countdown-digits');
    if (headerClock) {
      if (this.state.simPhase === 'finale') {
        headerClock.textContent = '23:59 LOCKED';
      } else if (this.state.simPhase === 'live') {
        headerClock.textContent = this.getLiveClockText();
      } else {
        headerClock.textContent = `${cd.days}D ${cd.hours}:${cd.mins}:${cd.secs}`;
      }
    }
    const gateClock = document.getElementById('gate-countdown');
    if (gateClock) {
      gateClock.textContent = `${cd.days}D : ${cd.hours}H : ${cd.mins}M : ${cd.secs}S`;
    }
  }

  private updateQuestCooldownDom() {
    if (!this.state.unlocked || this.state.simPhase !== 'pre' || this.state.activeTab !== 'quests') {
      return;
    }
    const now = Date.now();
    document.querySelectorAll<HTMLElement>('[data-cooldown-until]').forEach((el) => {
      const until = Number(el.dataset.cooldownUntil || '0');
      const baseLabel = el.dataset.readyLabel || 'READY';
      const pollId = el.dataset.cooldownPoll;
      if (until > now) {
        el.textContent = `COOLDOWN ${formatSeconds(until - now)}`;
        if (el instanceof HTMLButtonElement) el.disabled = true;
      } else {
        el.textContent = baseLabel;
        if (el instanceof HTMLButtonElement) el.disabled = false;
        if (pollId) {
          el.style.color = '#1F8F5F';
          el.dataset.cooldownUntil = '0';
          document
            .querySelectorAll<HTMLButtonElement>(`button[data-vote-poll="${pollId}"]`)
            .forEach((btn) => {
              btn.disabled = false;
            });
        }
      }
    });
  }

  private applyRewards(exp: number, coins: number, hype = 0, prefix = '') {
    const res = grantRewards(this.state, exp, coins, hype);
    this.persist();
    if (res.leveledUp) {
      sfx.playLevelUp();
      const dropMsg =
        res.unlockedNames.length > 0
          ? ` Unlocked: ${res.unlockedNames.slice(0, 2).join(', ')}!`
          : '';
      this.showToast(`LEVEL UP! Welcome to LV.${res.newLevel}!${dropMsg}`);
    } else if (prefix) {
      this.showToast(prefix);
    }
  }

  private getThemeMeta() {
    return UI_THEMES.find((t) => t.id === this.uiTheme) ?? UI_THEMES[0];
  }

  private applyThemeAttributes() {
    document.documentElement.dataset.theme = this.uiTheme;
    document.documentElement.dataset.phase = this.state.unlocked ? this.state.simPhase : 'pre';
  }

  private cycleUiTheme() {
    const idx = UI_THEMES.findIndex((t) => t.id === this.uiTheme);
    const next = UI_THEMES[(idx + 1) % UI_THEMES.length];
    this.uiTheme = next.id;
    saveUiTheme(this.uiTheme);
    this.applyThemeAttributes();
    sfx.playTap();
    this.render();
    this.showToast(`THEME · ${next.label}`);
  }

  private render() {
    this.cleanupLoops();
    this.applyThemeAttributes();

    if (!this.state.unlocked) {
      this.renderWristbandGate();
      return;
    }

    const phase = this.state.simPhase;
    const themeMeta = this.getThemeMeta();
    const rank = getRankForPoints(this.state.hypePoints);
    const cd = formatCountdown(EVENT_INFO.doorsTimestamp);
    const clockText =
      phase === 'finale'
        ? '23:59 LOCKED'
        : phase === 'live'
          ? this.getLiveClockText()
          : `${cd.days}D ${cd.hours}:${cd.mins}:${cd.secs}`;
    const clockLabel =
      phase === 'finale'
        ? 'MIDNIGHT FINALE'
        : phase === 'live'
          ? 'LIVE · TO FINALE'
          : 'DOORS FEB 13 16:00';

    const tickerCopy =
      phase === 'live'
        ? `KACK · LIVE NOW AT HATYAI VILLAGE · DOORS OPEN 16:00–23:59 GMT+7 · LINEUP: AYLA'S • YENTED · CAMEL ISLAND • SUMMER SMILE • TST92 • RICHYTA • SAVITHRI · `
        : phase === 'finale'
          ? `KACK · MIDNIGHT FINALE · OFFICIAL HATYAI VILLAGE 13.02.27 SURVIVOR PASS READY · LINEUP: AYLA'S • YENTED · `
          : `KACK · HATYAI VILLAGE · 13 FEBRUARY 2027 · DOORS 16:00 GMT+7 · LINEUP: AYLA'S • YENTED · CAMEL ISLAND • SUMMER SMILE • TST92 • RICHYTA • SAVITHRI · `;

    let mainHtml = '';
    if (phase === 'pre') {
      if (this.state.activeTab === 'camp') mainHtml = this.buildCampHtml(rank);
      else if (this.state.activeTab === 'lookbook') mainHtml = this.buildLookbookHtml();
      else if (this.state.activeTab === 'quests') mainHtml = this.buildQuestsHtml();
      else if (this.state.activeTab === 'news') mainHtml = this.buildNewsHtml();
      else mainHtml = this.buildDuelHtml();
    } else if (phase === 'live') {
      mainHtml = this.buildLivePhaseHtml();
    } else {
      mainHtml = this.buildFinalePhaseHtml(rank);
    }

    this.root.innerHTML = `
      <header class="app-header">
        <div class="ticker-strip" aria-hidden="true">
          <div class="ticker-track">
            <span>${escapeHtml(tickerCopy)}</span>
            <span>${escapeHtml(tickerCopy)}</span>
          </div>
        </div>
        <div class="header-bar">
          <div class="header-brand">
            <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">
              <span
                class="kack-logo-mark kack-header-logo"
                role="img"
                aria-label="KACK"
              ></span>
              <button
                id="btn-open-profile"
                class="nb-pill ${this.state.role === 'organizer' ? 'nb-pill-crimson' : this.state.role === 'crew' ? 'nb-pill-cobalt' : 'nb-pill-yellow'}"
                style="padding:2px 7px;font-size:9px;border-width:1.5px;border-radius:6px;"
                title="View Wristband Pass"
              >${
                this.state.role === 'organizer'
                  ? 'ORGANIZER'
                  : this.state.role === 'crew'
                    ? 'STAFF CREW'
                    : escapeHtml(this.state.wristbandCode)
              }</button>
            </div>
            <span class="header-sub">${
              this.state.role !== 'attendee' ? `${escapeHtml(this.state.wristbandCode)} · ` : 'HATYAI VILLAGE · '
            }LV.${this.state.level} · ${this.state.coins} COINS</span>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <div class="countdown-chip">
              <span class="countdown-label">${clockLabel}</span>
              <span id="header-countdown-digits" class="countdown-digits">${clockText}</span>
            </div>
            <button
              id="btn-mute-toggle"
              class="icon-square-btn ${this.state.muted ? 'muted' : ''}"
              aria-label="${this.state.muted ? 'Unmute 8-bit audio' : 'Mute 8-bit audio'}"
              title="${this.state.muted ? 'Unmute SFX' : 'Mute SFX'}"
            >
              ${
                this.state.muted
                  ? `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`
                  : `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`
              }
            </button>
          </div>
        </div>
        <div class="header-tea-bar">
          <button
            id="btn-theme-cycle"
            type="button"
            class="theme-cycle-btn theme-cycle-btn-subbar"
            aria-label="Switch fashion color theme (Current: ${themeMeta.label})"
            title="แตะเพื่อเปลี่ยนธีมและสีโลโก้ (${themeMeta.label})"
          >
            <span class="theme-swatch-dot" aria-hidden="true"></span>
            <span>THEME: ${themeMeta.shortLabel}</span>
          </button>
          <button
            id="btn-open-tea"
            type="button"
            class="tea-header-btn"
            aria-label="เลี้ยงน้ำชาทีมงานผ่านพร้อมเพย์"
          >🍵 น้ำชาทีมงาน</button>
        </div>
      </header>

      <main class="app-main">
        ${mainHtml}
      </main>

      <div class="bottom-dock">
        ${
          phase === 'pre'
            ? `
          <nav class="bottom-nav" aria-label="Festival Companion Navigation">
            ${this.buildNavTab('camp', 'ROOM', `<path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/><path d="M9.5 20v-6h5v6"/>`)}
            ${this.buildNavTab('lookbook', 'LOOKBOOK', `<path d="M20.38 3.46L16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"/>`)}
            ${this.buildNavTab('quests', 'QUESTS', `<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>`)}
            ${this.buildNavTab('duel', 'GAMES', `<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>`)}
            ${this.buildNavTab('news', 'NEWS', `<path d="M3 11l18-5v12L3 13v-2z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>`)}
          </nav>
        `
            : ''
        }
        <div class="phase-sim-bar" role="region" aria-label="Organizer Time-Phase Preview">
          <span class="phase-sim-label">${this.state.role === 'organizer' ? 'BOSS:' : 'PREVIEW:'}</span>
          <div class="phase-sim-pills">
            ${
              this.state.role === 'organizer'
                ? `<button id="btn-open-org-debug" class="phase-pill-btn" style="background:#D93829;color:#FAF6EB;border-color:#F4B41A;">DEBUG</button>`
                : ''
            }
            <button data-sim-phase="pre" class="phase-pill-btn ${phase === 'pre' ? 'active' : ''}">PRE-EVENT</button>
            <button data-sim-phase="live" class="phase-pill-btn ${phase === 'live' ? 'active-live' : ''}">LIVE @ HATYAI</button>
            <button data-sim-phase="finale" class="phase-pill-btn ${phase === 'finale' ? 'active-finale' : ''}">FINALE</button>
          </div>
        </div>
      </div>

      ${this.showPosterModal ? this.buildPosterModalHtml() : ''}
      ${this.showProfileModal ? this.buildProfileModalHtml(rank) : ''}
      ${this.showOrganizerDebugModal && this.state.role === 'organizer' ? this.buildOrganizerDebugModalHtml() : ''}
      ${this.showTeaModal ? this.buildTeaModalHtml() : ''}
    `;

    this.bindShellEvents();
    this.mountActivePhaseView();
  }

  private buildNavTab(id: TabId, label: string, svgInner: string): string {
    const active = this.state.activeTab === id;
    return `
      <button class="nav-tab ${active ? 'active' : ''}" data-nav-tab="${id}" aria-current="${active ? 'page' : 'false'}">
        <svg viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round">${svgInner}</svg>
        <span>${label}</span>
      </button>
    `;
  }

  /* ============================================================
     1. VIP WRISTBAND TICKET GATE
     ============================================================ */

  private renderWristbandGate() {
    const cd = formatCountdown(EVENT_INFO.doorsTimestamp);
    const themeMeta = this.getThemeMeta();
    this.root.innerHTML = `
      <div class="gate-shell">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <div style="display:flex;align-items:center;gap:9px;">
            <span
              class="kack-logo-mark kack-gate-logo"
              role="img"
              aria-label="KACK"
            ></span>
            <span class="font-mono" style="font-size:10px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:var(--ink);opacity:0.8;">
              FESTIVAL<br/>COMPANION
            </span>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            <button
              id="btn-gate-theme"
              type="button"
              class="theme-cycle-btn theme-cycle-btn-light"
              aria-label="Switch fashion theme"
            >
              <span class="theme-swatch-dot" aria-hidden="true"></span>
              <span>${themeMeta.shortLabel}</span>
            </button>
            <button
              id="btn-gate-mute"
              class="theme-cycle-btn theme-cycle-btn-light"
              style="padding:0 9px;"
            >${this.state.muted ? 'SFX OFF' : 'SFX ON'}</button>
          </div>
        </div>

        <div class="poster-hero-card">
          <img
            src="${EVENT_INFO.posterSrc}"
            alt="KACK Official Festival Poster — AYLA'S • YENTED at Hatyai Village"
            class="poster-hero-img"
            referrerpolicy="no-referrer"
          />
          <div class="poster-hero-scrim">
            <div class="font-mono" style="display:flex;align-items:center;gap:7px;font-size:10.5px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:var(--logo-header);margin-bottom:4px;">
              <span style="width:7px;height:7px;border-radius:50%;background:var(--crimson);display:inline-block;"></span>
              <span>13 FEB 2027 · HATYAI VILLAGE · HEADLINERS</span>
            </div>
            <h1 class="font-display" style="margin:0;font-size:40px;color:#FAF6EB;letter-spacing:0.03em;line-height:0.98;">
              ${EVENT_INFO.headliners}
            </h1>
            <p class="font-mono" style="margin:5px 0 0;font-size:10.5px;font-weight:700;letter-spacing:0.06em;color:#F4B41A;">
              ${EVENT_INFO.subLineup}
            </p>
            <p class="font-mono" style="margin:5px 0 0;font-size:10.5px;color:#EFE7D4;opacity:0.92;">
              DOORS 16:00–23:59 GMT+7 ·
              <strong id="gate-countdown" style="color:#FAF6EB;">${cd.days}D ${cd.hours}:${cd.mins}:${cd.secs}</strong>
            </p>
          </div>
        </div>

        <section class="ticket-stub" aria-label="VIP Wristband Unlock">
          <div class="ticket-stub-top">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
              <span class="font-display" style="font-size:24px;">VIP WRISTBAND UNLOCK</span>
              <span class="nb-pill nb-pill-cobalt">ZIPEVENT PASS</span>
            </div>
            <p style="margin:0 0 12px;font-size:12.5px;color:var(--ink-muted);">
              Enter your 8-character ticket wristband (<strong>HY27-XXXX</strong>), staff pass (<strong>CREW-XXXX</strong>), or organizer master code to unlock Backstage Camp.
            </p>

            <form id="wristband-form" style="display:flex;flex-direction:column;gap:10px;">
              <div>
                <label for="input-passcode" style="display:block;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:4px;">
                  Wristband / Staff Passcode
                </label>
                <input
                  id="input-passcode"
                  class="nb-input"
                  type="text"
                  maxlength="9"
                  autocomplete="off"
                  spellcheck="false"
                  placeholder="HY27-5550 · CREW-0001"
                  value="${escapeHtml(this.gateCodeInput)}"
                />
              </div>

              <div>
                <label for="input-nickname" style="display:block;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:4px;">
                  Festival Tag / Nickname
                </label>
                <input
                  id="input-nickname"
                  class="nb-input"
                  style="font-family:var(--font-body);font-size:14px;letter-spacing:0.02em;"
                  type="text"
                  maxlength="14"
                  placeholder="HY27 FAN"
                  value="${escapeHtml(this.gateNicknameInput)}"
                />
              </div>

              ${
                this.gateError
                  ? `<div role="alert" style="background:#FEE2E2;border:2px solid var(--crimson);border-radius:9px;padding:8px 10px;font-size:12px;font-weight:700;color:#991B1B;">${escapeHtml(this.gateError)}</div>`
                  : ''
              }

              <button type="submit" class="nb-btn nb-btn-primary" style="width:100%;font-size:14px;">
                UNLOCK WRISTBAND & ENTER CAMP
              </button>
            </form>
          </div>

          <div class="ticket-stub-bottom" style="display:flex;flex-direction:column;gap:8px;">
            <button id="btn-demo-wristband" type="button" class="nb-btn nb-btn-ink" style="width:100%;">
              DEMO WRISTBAND (HY27-5550)
            </button>
            <a
              href="${EVENT_INFO.ticketUrl}"
              target="_blank"
              rel="noopener noreferrer"
              class="nb-btn nb-btn-cream"
              style="width:100%;"
            >
              GET TICKETS @ ZIPEVENT (${EVENT_INFO.ticketDisplay})
            </a>
            <a
              href="${EVENT_INFO.mapsUrl}"
              target="_blank"
              rel="noopener noreferrer"
              class="nb-btn nb-btn-yellow"
              style="width:100%;"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 1 1 13 0c0 5.4-6.5 11-6.5 11z"/>
                <circle cx="12" cy="10" r="2.5"/>
              </svg>
              NAVIGATE TO HATYAI VILLAGE
            </a>
            <div style="text-align:center;font-size:10px;font-weight:700;color:var(--ink-muted);line-height:1.3;">
              ${escapeHtml(EVENT_INFO.venueAddress)}
            </div>
            <div style="display:flex;justify-content:space-between;font-size:10.5px;font-weight:700;color:var(--ink-muted);padding-top:2px;">
              <span>EARLY BIRD 550 · SOLD OUT</span>
              <span>REGULAR 650 · DOOR 850</span>
            </div>
            <div style="border-top:1.5px dashed rgba(20,20,20,0.22);margin-top:4px;padding-top:8px;display:flex;justify-content:center;">
              <button
                id="btn-organizer-quick"
                type="button"
                style="font-size:11px;font-weight:700;color:var(--ink-muted);text-decoration:underline;text-underline-offset:3px;padding:6px 10px;min-height:36px;"
              >
                Organizer Quick Login (BOSS-2027)
              </button>
            </div>
          </div>
        </section>
      </div>
    `;

    const passInput = document.getElementById('input-passcode') as HTMLInputElement | null;
    const nickInput = document.getElementById('input-nickname') as HTMLInputElement | null;
    const form = document.getElementById('wristband-form');

    passInput?.addEventListener('input', () => {
      const formatted = formatPasscodeInput(passInput.value);
      passInput.value = formatted;
      this.gateCodeInput = formatted;
    });

    nickInput?.addEventListener('input', () => {
      this.gateNicknameInput = nickInput.value;
    });

    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      this.attemptUnlock(passInput?.value ?? this.gateCodeInput, nickInput?.value ?? this.gateNicknameInput);
    });

    document.getElementById('btn-demo-wristband')?.addEventListener('click', () => {
      const nick = (nickInput?.value || this.gateNicknameInput || 'HY27 FAN').trim();
      this.attemptUnlock('HY27-5550', nick);
    });

    document.getElementById('btn-organizer-quick')?.addEventListener('click', () => {
      const typedNick = (nickInput?.value || '').trim();
      const nick = typedNick && typedNick !== 'HY27 FAN' ? typedNick : 'EVENT BOSS';
      this.attemptUnlock('BOSS-2027', nick);
    });

    document.getElementById('btn-gate-theme')?.addEventListener('click', () => {
      this.cycleUiTheme();
    });

    document.getElementById('btn-gate-mute')?.addEventListener('click', () => {
      this.state.muted = !this.state.muted;
      sfx.setMuted(this.state.muted);
      if (!this.state.muted) sfx.playTap();
      this.persist();
      this.render();
    });
  }

  private attemptUnlock(rawCode: string, rawNickname: string) {
    const check = validateWristbandCode(rawCode);
    this.gateCodeInput = check.formatted;
    const trimmedNick = rawNickname.trim();

    if (!check.valid) {
      this.gateNicknameInput = trimmedNick || 'HY27 FAN';
      sfx.playError();
      this.gateError = check.reason;
      this.render();
      return;
    }

    const defaultNickForRole =
      check.role === 'organizer'
        ? 'EVENT BOSS'
        : check.role === 'crew'
          ? 'STAGE CREW'
          : 'HY27 FAN';
    const finalNick =
      trimmedNick && trimmedNick !== 'HY27 FAN' ? trimmedNick : defaultNickForRole;

    this.gateError = '';
    this.gateNicknameInput = finalNick;
    this.state.unlocked = true;
    this.state.wristbandCode = check.formatted;
    this.state.role = check.role;
    this.state.nickname = finalNick.slice(0, 14);

    if (check.role === 'organizer') {
      // Master Organizer gets virtual full-wardrobe access via role check + backstage black crew tee + debug controls
      if (!this.state.ownedItems.includes('top_backstage_crew')) {
        this.state.ownedItems.push('top_backstage_crew');
      }
      this.state.loadout.top = 'top_backstage_crew';
    } else if (check.role === 'crew') {
      // Staff Crew unlocks & equips exclusive backstage black crew tee
      if (!this.state.ownedItems.includes('top_backstage_crew')) {
        this.state.ownedItems.push('top_backstage_crew');
      }
      this.state.loadout.top = 'top_backstage_crew';
    } else {
      // Standard attendee: keep earned items only, strip crew-exclusive tee and unowned organizer-equipped pieces
      this.state.ownedItems = Array.from(
        new Set([
          ...getDefaultOwnedItems(),
          ...this.state.ownedItems.filter((id) => id !== 'top_backstage_crew'),
        ])
      );
      if (!this.state.ownedItems.includes(this.state.loadout.top)) {
        this.state.loadout.top = 'top_mustard_flannel';
      }
      if (!this.state.ownedItems.includes(this.state.loadout.hat)) {
        this.state.loadout.hat = 'hat_none';
      }
      if (!this.state.ownedItems.includes(this.state.loadout.eyewear)) {
        this.state.loadout.eyewear = 'eye_none';
      }
      if (!this.state.ownedItems.includes(this.state.loadout.bottom)) {
        this.state.loadout.bottom = 'bot_cargo_sand';
      }
      this.showOrganizerDebugModal = false;
    }

    if (this.pendingUrlSquadCode) {
      this.state.simPhase = 'live';
    }

    this.persist();
    sfx.playUnlock();
    this.render();

    if (this.pendingUrlSquadCode) {
      const code = this.pendingUrlSquadCode;
      this.pendingUrlSquadCode = '';
      void this.squadNet.joinRoom(code);
      this.showToast(`Joining Squad Room ${code}...`);
      return;
    }

    if (check.role === 'organizer') {
      this.showToast('[ORGANIZER] ACCESS GRANTED · All Wardrobe, Crew Tee & Debug Tools Unlocked!');
    } else if (check.role === 'crew') {
      this.showToast(`[STAFF CREW] ${check.formatted} VERIFIED · Backstage Crew Tee Unlocked!`);
    } else {
      this.showToast(`VIP WRISTBAND ${check.formatted} ACTIVATED!`);
    }
  }

  /* ============================================================
     2. TAB VIEWS (PRE-EVENT PHASE 1)
     ============================================================ */

  private buildCampHtml(rank: { name: string; color: string }): string {
    const expNeeded = expRequiredForLevel(this.state.level);
    const expPct = Math.min(100, Math.round((this.state.exp / expNeeded) * 100));
    const artist = getArtistById(this.state.loadout.badge);

    return `
      <section class="stage-frame" aria-label="Fashion Kid Private Studio Room">
        <canvas id="camp-canvas" class="pixel-canvas room-stage-canvas"></canvas>
        <div class="stage-hud-top">
          <span class="stage-hud-chip">MY FASHION ROOM · HD 2.5D</span>
          <span id="camp-status-chip" class="stage-hud-chip" style="border-color:#FAF6EB;">${escapeHtml(this.campStatus)}</span>
        </div>
      </section>

      <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;">
        <button data-camp-action="vibe" class="nb-btn nb-btn-cream nb-btn-sm">VIBE</button>
        <button data-camp-action="jam" class="nb-btn nb-btn-cobalt nb-btn-sm">TRY FIT</button>
        <button data-camp-action="hype" class="nb-btn nb-btn-primary nb-btn-sm">DANCE</button>
      </div>

      <p style="margin:-4px 2px 0;font-size:11px;font-weight:600;color:var(--ink);text-align:center;">
        ห้องส่วนตัวเด็กแฟชั่น · แตะพื้นที่ในห้องเพื่อเดินเล่น · เก็บเหรียญได้จากเช็กอิน ภารกิจ และมินิเกมเท่านั้น
      </p>

      <div class="bento-2">
        <div class="stat-tile">
          <div style="display:flex;justify-content:space-between;align-items:baseline;">
            <span class="stat-kicker">AVATAR LEVEL</span>
            <span id="camp-exp-label" class="font-mono" style="font-size:11px;font-weight:700;">${this.state.exp}/${expNeeded} EXP</span>
          </div>
          <span id="camp-level-val" class="stat-value">LV.${this.state.level}</span>
          <div class="progress-track" style="margin-top:4px;">
            <div id="camp-exp-fill" class="progress-fill" style="width:${expPct}%;"></div>
          </div>
        </div>

        <div class="stat-tile">
          <span class="stat-kicker">FESTIVAL COINS</span>
          <span id="camp-coins-val" class="stat-value" style="color:var(--crimson);">${this.state.coins}</span>
          <span style="font-size:11px;font-weight:600;color:var(--ink-muted);">Daily · Quests · Games</span>
        </div>

        <div class="stat-tile">
          <span class="stat-kicker">HYPE RANK</span>
          <span id="camp-rank-name" class="font-display" style="font-size:18px;color:${rank.color};">${rank.name}</span>
          <span id="camp-hype-val" class="font-mono" style="font-size:11px;font-weight:700;color:var(--ink-muted);">${this.state.hypePoints} PTS · ${this.state.duelWins}W-${this.state.duelLosses}L</span>
        </div>

        <div class="stat-tile">
          <span class="stat-kicker">REPPING ARTIST</span>
          <span class="font-display" style="font-size:20px;color:${artist.color};">${artist.name}</span>
          <span style="font-size:11px;font-weight:600;color:var(--ink-muted);">Set time ${artist.slot} · Main Stage</span>
        </div>
      </div>

      <section class="nb-card" style="display:flex;gap:12px;align-items:center;">
        <img
          src="${EVENT_INFO.posterSrc}"
          alt="KACK Festival Poster — AYLA'S • YENTED"
          referrerpolicy="no-referrer"
          style="width:74px;height:102px;object-fit:cover;border-radius:9px;border:2.5px solid var(--ink);flex-shrink:0;"
        />
        <div style="min-width:0;flex:1;display:flex;flex-direction:column;gap:4px;">
          <span class="nb-pill nb-pill-crimson" style="align-self:flex-start;">LINEUP · 13 FEB 2027</span>
          <div class="font-display" style="font-size:22px;">${EVENT_INFO.headliners}</div>
          <div style="font-size:11px;font-weight:600;color:var(--ink-muted);line-height:1.35;">
            ${EVENT_INFO.subLineup}
          </div>
          <div style="display:flex;gap:6px;margin-top:4px;">
            <button id="btn-view-poster" class="nb-btn nb-btn-ink nb-btn-sm" style="flex:1;">VIEW POSTER</button>
            <a
              href="${EVENT_INFO.ticketUrl}"
              target="_blank"
              rel="noopener noreferrer"
              class="nb-btn nb-btn-yellow nb-btn-sm"
              style="flex:1;"
            >ZIPEVENT</a>
          </div>
        </div>
      </section>
    `;
  }

  private buildLookbookHtml(): string {
    const categories: { id: OutfitCategory; label: string }[] = [
      { id: 'top', label: 'TOPS' },
      { id: 'hat', label: 'HEADWEAR' },
      { id: 'eyewear', label: 'EYEWEAR' },
      { id: 'bottom', label: 'BOTTOMS' },
      { id: 'badge', label: 'ARTIST BADGE' },
    ];

    const items = OUTFIT_CATALOG.filter((item) => item.category === this.lookbookCategory);
    const artist = getArtistById(this.state.loadout.badge);

    return `
      <!-- Full-Width Hero Character Fitting Stage -->
      <section class="lookbook-hero-stage" aria-label="Full-Size Streetwear Character Preview">
        <canvas id="lookbook-canvas" class="pixel-canvas lookbook-hero-canvas"></canvas>
        <div class="stage-hud-top">
          <span class="stage-hud-chip" style="border-color:#F4B41A;">
            ${escapeHtml(this.state.nickname)} · LV.${this.state.level}
          </span>
          <span class="stage-hud-chip" style="background:${artist.color};border-color:#FAF6EB;">
            TEAM ${artist.name}
          </span>
        </div>
        ${
          this.state.role === 'organizer'
            ? `<span class="nb-pill nb-pill-crimson" style="position:absolute;bottom:10px;left:10px;">[ORGANIZER] ALL DROPS</span>`
            : this.state.role === 'crew'
              ? `<span class="nb-pill nb-pill-cobalt" style="position:absolute;bottom:10px;left:10px;">[STAFF CREW]</span>`
              : ''
        }
        <span class="nb-pill nb-pill-yellow font-mono" style="position:absolute;bottom:10px;right:10px;">
          ${this.state.coins} COINS
        </span>
      </section>

      <!-- Compact Appearance & Shuffle Strip -->
      <section class="nb-card" style="padding:10px 12px;display:flex;flex-direction:column;gap:8px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <div style="display:flex;align-items:center;gap:6px;">
            <span style="font-size:10px;font-weight:700;letter-spacing:0.05em;">SKIN</span>
            ${SKIN_TONES.map(
              (col, idx) => `
              <button
                data-skin-idx="${idx}"
                aria-label="Select skin tone ${idx + 1}"
                style="width:24px;height:24px;border-radius:7px;background:${col};border:2.5px solid ${this.state.loadout.skinTone === idx ? '#D93829' : '#141414'};"
              ></button>
            `
            ).join('')}
          </div>
          <div style="display:flex;align-items:center;gap:5px;">
            <span style="font-size:10px;font-weight:700;letter-spacing:0.05em;">HAIR</span>
            ${HAIR_COLORS.map(
              (col, idx) => `
              <button
                data-hair-idx="${idx}"
                aria-label="Select hair color ${idx + 1}"
                style="width:22px;height:22px;border-radius:7px;background:${col};border:2.5px solid ${this.state.loadout.hairStyle === idx ? '#D93829' : '#141414'};"
              ></button>
            `
            ).join('')}
          </div>
        </div>
        <button id="btn-randomize-fit" class="nb-btn nb-btn-yellow nb-btn-sm" style="width:100%;">
          SHUFFLE OWNED FIT · สุ่มชุดที่มีอยู่
        </button>
      </section>

      <div class="cat-strip" role="tablist" aria-label="Streetwear Categories">
        ${categories
          .map(
            (c) => `
          <button
            role="tab"
            aria-selected="${this.lookbookCategory === c.id}"
            data-look-cat="${c.id}"
            class="cat-chip ${this.lookbookCategory === c.id ? 'active' : ''}"
          >${c.label}</button>
        `
          )
          .join('')}
      </div>

      <div class="item-grid">
        ${items
          .map((item) => {
            const isExclusive = Boolean(item.exclusiveRole);
            const hasExclusiveAccess =
              this.state.role === 'organizer' ||
              (item.exclusiveRole === 'crew' && this.state.role === 'crew');
            const owned = isExclusive
              ? hasExclusiveAccess
              : this.state.role === 'organizer' ||
                this.state.ownedItems.includes(item.id) ||
                item.unlockLevel <= this.state.level ||
                item.category === 'badge';
            const equipped =
              (item.category === 'top' && this.state.loadout.top === item.id) ||
              (item.category === 'hat' && this.state.loadout.hat === item.id) ||
              (item.category === 'eyewear' && this.state.loadout.eyewear === item.id) ||
              (item.category === 'bottom' && this.state.loadout.bottom === item.id) ||
              (item.category === 'badge' && this.state.loadout.badge === item.id);

            const canBuy = !owned && !isExclusive && this.state.coins >= item.coinPrice;

            return `
              <button
                class="item-card ${equipped ? 'equipped' : ''} ${!owned ? 'locked' : ''}"
                data-outfit-id="${item.id}"
              >
                <div class="item-thumb-stage">
                  ${renderOutfitProductSvg(item)}
                  <span class="item-badge-float" style="background:${
                    equipped
                      ? '#D93829;color:#FAF6EB'
                      : owned
                        ? isExclusive
                          ? '#141414;color:#F4B41A'
                          : '#FAF6EB;color:#141414'
                        : canBuy
                          ? '#F4B41A;color:#141414'
                          : '#DCD4C3;color:#4B463D'
                  };">
                    ${
                      equipped
                        ? 'WORN'
                        : owned
                          ? item.rarity
                          : isExclusive
                            ? 'CREW ONLY'
                            : `LV.${item.unlockLevel} / ${item.coinPrice}C`
                    }
                  </span>
                </div>
                <div style="font-weight:700;font-size:12.5px;line-height:1.25;">
                  ${escapeHtml(item.name)}
                </div>
                <div style="font-size:10px;font-weight:700;color:var(--ink-muted);margin-top:auto;">
                  ${
                    owned
                      ? escapeHtml(item.tag)
                      : isExclusive
                        ? 'BOSS-2027 OR CREW-XXXX ONLY'
                        : canBuy
                          ? `TAP TO BUY (${item.coinPrice} COINS)`
                          : `LV.${item.unlockLevel} OR ${item.coinPrice} COINS`
                  }
                </div>
              </button>
            `;
          })
          .join('')}
      </div>
    `;
  }

  private buildQuestsHtml(): string {
    const now = Date.now();
    const today = getTodayKey();
    const checkedInToday =
      this.state.lastCheckInDate === today && this.state.checkInCooldownUntil > now;
    const shareOnCooldown = this.state.posterShareCooldownUntil > now;

    return `
      <!-- Daily Check-In -->
      <section class="nb-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <div>
            <span class="nb-pill nb-pill-crimson">DAILY RITUAL</span>
            <h2 class="font-display" style="margin:4px 0 0;font-size:24px;">CAMP CHECK-IN</h2>
          </div>
          <div style="text-align:right;">
            <div class="font-display" style="font-size:24px;color:var(--cobalt);">${this.state.checkInStreak} DAY${this.state.checkInStreak === 1 ? '' : 'S'}</div>
            <div style="font-size:10px;font-weight:700;color:var(--ink-muted);">STREAK</div>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:5px;margin:10px 0 12px;">
          ${Array.from({ length: 7 }, (_, i) => {
            const done = i < Math.min(7, this.state.checkInStreak);
            return `
              <div style="text-align:center;padding:6px 0;border-radius:8px;border:2px solid var(--ink);background:${
                done ? '#F4B41A' : '#EFE8D8'
              };font-size:10px;font-weight:700;">
                D${i + 1}
              </div>
            `;
          }).join('')}
        </div>

        <button
          id="btn-daily-checkin"
          class="nb-btn nb-btn-primary"
          style="width:100%;"
          data-cooldown-until="${checkedInToday ? this.state.checkInCooldownUntil : 0}"
          data-ready-label="CHECK IN NOW (+40 EXP · +30 COINS)"
          ${checkedInToday ? 'disabled' : ''}
        >
          ${
            checkedInToday
              ? `COOLDOWN ${formatSeconds(this.state.checkInCooldownUntil - now)}`
              : 'CHECK IN NOW (+40 EXP · +30 COINS)'
          }
        </button>
      </section>

      <!-- Artist Hype Votes -->
      <section class="nb-card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
          <h2 class="font-display" style="margin:0;font-size:24px;">ARTIST HYPE VOTES</h2>
          <span class="nb-pill nb-pill-yellow">LIVE TALLY</span>
        </div>
        <p style="margin:0 0 10px;font-size:12px;color:var(--ink-muted);">
          Back your favorites on the Hatyai Village lineup to stack EXP, Coins, and Hype Points.
        </p>

        <div style="display:flex;flex-direction:column;gap:12px;">
          ${HYPE_POLLS.map((poll) => {
            const localCounts = this.state.pollVotes[poll.id] ?? {};
            const totalVotes = poll.options.reduce(
              (acc, opt) => acc + opt.baseVotes + (localCounts[opt.id] ?? 0),
              0
            );
            const cdUntil = this.state.pollCooldowns[poll.id] ?? 0;
            const locked = cdUntil > now;

            return `
              <div style="padding:10px;background:#F4EDE0;border:2px solid var(--ink);border-radius:11px;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <strong style="font-size:12.5px;text-transform:uppercase;">${poll.title}</strong>
                  <span
                    class="font-mono"
                    style="font-size:10px;font-weight:700;color:${locked ? '#D93829' : '#1F8F5F'};"
                    data-cooldown-until="${locked ? cdUntil : 0}"
                    data-cooldown-poll="${poll.id}"
                    data-ready-label="+${poll.rewardExp} EXP · +${poll.rewardCoins}C"
                  >
                    ${locked ? `COOLDOWN ${formatSeconds(cdUntil - now)}` : `+${poll.rewardExp} EXP · +${poll.rewardCoins}C`}
                  </span>
                </div>
                <div style="font-size:11px;color:var(--ink-muted);margin-top:2px;">${poll.subtitle}</div>
                <div class="poll-bar-wrap">
                  ${poll.options
                    .map((opt) => {
                      const count = opt.baseVotes + (localCounts[opt.id] ?? 0);
                      const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 50;
                      const userVoted = (localCounts[opt.id] ?? 0) > 0;
                      return `
                        <button
                          class="poll-option-btn ${userVoted ? 'voted' : ''}"
                          data-vote-poll="${poll.id}"
                          data-vote-opt="${opt.id}"
                          ${locked ? 'disabled' : ''}
                        >
                          <div class="poll-option-fill" style="width:${pct}%;background:${opt.accent}33;"></div>
                          <span style="display:flex;align-items:center;gap:6px;">
                            <span style="width:10px;height:10px;border-radius:3px;background:${opt.accent};border:1.5px solid #141414;"></span>
                            ${opt.label}
                          </span>
                          <span class="font-mono" style="font-size:12px;">${pct}% (${count})</span>
                        </button>
                      `;
                    })
                    .join('')}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </section>

      <!-- Official Poster Share Task -->
      <section class="nb-card">
        <div style="display:flex;gap:12px;align-items:center;">
          <img
            src="${EVENT_INFO.posterSrc}"
            alt="Official AYLA'S • YENTED Poster"
            referrerpolicy="no-referrer"
            style="width:68px;height:92px;object-fit:cover;border-radius:9px;border:2px solid var(--ink);flex-shrink:0;"
          />
          <div style="flex:1;min-width:0;">
            <span class="nb-pill nb-pill-cobalt">POSTER DROP QUEST</span>
            <h3 class="font-display" style="margin:4px 0 2px;font-size:21px;">SHARE OFFICIAL POSTER</h3>
            <p style="margin:0;font-size:11.5px;color:var(--ink-muted);">
              Copy the Hatyai Village lineup invite for your IG Story or group chat.
            </p>
          </div>
        </div>
        <div style="display:flex;gap:8px;margin-top:10px;">
          <button
            id="btn-share-poster"
            class="nb-btn nb-btn-cobalt"
            style="flex:1;"
            data-cooldown-until="${shareOnCooldown ? this.state.posterShareCooldownUntil : 0}"
            data-ready-label="COPY HYPE INVITE (+35 EXP · +25C)"
            ${shareOnCooldown ? 'disabled' : ''}
          >
            ${
              shareOnCooldown
                ? `COOLDOWN ${formatSeconds(this.state.posterShareCooldownUntil - now)}`
                : 'COPY HYPE INVITE (+35 EXP · +25C)'
            }
          </button>
        </div>
      </section>

      <!-- Milestone Quests -->
      <section class="nb-card">
        <h2 class="font-display" style="margin:0 0 8px;font-size:22px;">FESTIVAL MILESTONES</h2>
        <div style="display:flex;flex-direction:column;gap:8px;">
          ${MILESTONE_QUESTS.map((mq) => {
            const current = getMilestoneProgress(this.state, mq.metric);
            const done = current >= mq.target;
            const claimed = this.state.claimedMilestones.includes(mq.id);
            const pct = Math.min(100, Math.round((current / mq.target) * 100));
            return `
              <div style="padding:10px;border:2px solid var(--ink);border-radius:10px;background:${claimed ? '#EAE3D2' : '#FFFFFF'};">
                <div class="quest-row">
                  <div style="min-width:0;">
                    <div style="font-weight:700;font-size:13px;">${mq.title}</div>
                    <div style="font-size:11px;color:var(--ink-muted);">${mq.description}</div>
                  </div>
                  ${
                    claimed
                      ? `<span class="nb-pill nb-pill-ink">CLAIMED</span>`
                      : done
                        ? `<button data-claim-ms="${mq.id}" class="nb-btn nb-btn-yellow nb-btn-sm">CLAIM</button>`
                        : `<span class="font-mono" style="font-size:11px;font-weight:700;">${current}/${mq.target}</span>`
                  }
                </div>
                <div class="progress-track" style="height:7px;margin-top:6px;">
                  <div class="progress-fill ${done ? 'progress-fill-yellow' : ''}" style="width:${pct}%;"></div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </section>
    `;
  }

  private buildDuelHtml(): string {
    const switcherHtml = `
      <div class="seg-switch" role="tablist" aria-label="Mini-game Mode">
        <button
          type="button"
          role="tab"
          aria-selected="${this.gamesSubMode === 'duel'}"
          data-games-mode="duel"
          class="seg-btn ${this.gamesSubMode === 'duel' ? 'active' : ''}"
        >
          ⚡ SHAKE DUEL
        </button>
        <button
          type="button"
          role="tab"
          aria-selected="${this.gamesSubMode === 'audition'}"
          data-games-mode="audition"
          class="seg-btn ${this.gamesSubMode === 'audition' ? 'active-crimson' : ''}"
        >
          🎵 BEAT AUDITION
        </button>
      </div>
    `;

    if (this.gamesSubMode === 'audition') {
      return `${switcherHtml}${this.buildAuditionHtml()}`;
    }

    const myCode = generateFighterCode(this.state);
    const levelMult = (1 + (this.state.level - 1) * 0.14).toFixed(2);
    const totalP = this.duelPlayerPower + this.duelEnemyPower;
    const playerPct = totalP > 0 ? Math.round((this.duelPlayerPower / totalP) * 100) : 50;

    return `
      ${switcherHtml}

      <!-- Arena Canvas -->
      <section class="stage-frame" aria-label="10-Second Shake and Tap Duel Arena">
        <canvas id="duel-canvas" class="pixel-canvas" style="width:100%;aspect-ratio:192/104;"></canvas>
        <div class="stage-hud-top">
          <span class="stage-hud-chip" style="border-color:#D93829;">YOU · LV.${this.state.level} (×${levelMult})</span>
          <span id="duel-timer-chip" class="stage-hud-chip font-mono" style="background:#D93829;border-color:#FAF6EB;">
            ${this.duelPhase === 'fighting' ? `${this.duelTimeLeft.toFixed(1)}S` : '10.0S CLASH'}
          </span>
          <span class="stage-hud-chip" style="border-color:#2B59C3;">${escapeHtml(this.selectedOpponent.name)} · LV.${this.selectedOpponent.level}</span>
        </div>
      </section>

      <!-- Live Power Tug-of-War Bar -->
      <section class="nb-card" style="padding:11px 12px;">
        <div style="display:flex;justify-content:space-between;font-size:11px;font-weight:700;margin-bottom:5px;">
          <span style="color:var(--crimson);">YOUR HYPE: <strong id="duel-p-score" class="font-mono">${Math.round(this.duelPlayerPower)}</strong></span>
          <span id="duel-combo-readout" class="font-mono" style="color:var(--ink);">COMBO ×${Math.max(1, this.duelCombo)}</span>
          <span style="color:var(--cobalt);">RIVAL: <strong id="duel-e-score" class="font-mono">${Math.round(this.duelEnemyPower)}</strong></span>
        </div>
        <div class="progress-track" style="height:14px;background:var(--cobalt);">
          <div id="duel-meter-fill" class="progress-fill progress-fill-crimson" style="width:${playerPct}%;border-right:2.5px solid #141414;"></div>
        </div>

        <div style="margin-top:10px;">
          ${
            this.duelPhase === 'fighting'
              ? `
            <button id="btn-duel-mash" class="duel-tap-pad" type="button">
              <span class="font-display" style="font-size:32px;letter-spacing:0.04em;">TAP OR SHAKE FAST!</span>
              <span style="font-size:11px;font-weight:700;opacity:0.92;">
                ${this.motionEnabled ? 'SHAKE SENSOR ACTIVE · ' : ''}SPACEBAR OR RAPID TAP
              </span>
            </button>
          `
              : this.duelPhase === 'result'
                ? `
            <div style="padding:12px;border-radius:12px;border:2.5px solid var(--ink);background:${
              this.duelWinner === 'player' ? '#FFF3CC' : '#FEE2E2'
            };text-align:center;">
              <div class="font-display" style="font-size:30px;color:${
                this.duelWinner === 'player' ? '#141414' : '#D93829'
              };">
                ${this.duelWinner === 'player' ? 'CROWD VICTORY!' : 'OUT-HYPED! RUN IT BACK'}
              </div>
              <div style="font-size:12px;font-weight:700;margin:4px 0 10px;">${escapeHtml(this.duelRewardSummary)}</div>
              <button id="btn-duel-start" class="nb-btn nb-btn-primary" style="width:100%;">
                REMATCH ${escapeHtml(this.selectedOpponent.name)}
              </button>
            </div>
          `
                : `
            <div style="display:flex;flex-direction:column;gap:8px;">
              <button id="btn-duel-start" class="nb-btn nb-btn-primary" style="width:100%;font-size:15px;">
                START 10-SECOND SHAKE & TAP DUEL
              </button>
              <button id="btn-enable-motion" class="nb-btn nb-btn-cream nb-btn-sm" style="width:100%;">
                ${this.motionEnabled ? 'PHONE SHAKE SENSOR: ACTIVE' : 'ENABLE PHONE SHAKE SENSOR (DEVICEMOTION)'}
              </button>
            </div>
          `
          }
        </div>
      </section>

      <!-- Opponent Picker (AI Festival Fan Bots) -->
      <section class="nb-card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <h2 class="font-display" style="margin:0;font-size:21px;">SELECT FESTIVAL RIVAL</h2>
          <span class="font-mono" style="font-size:11px;font-weight:700;">RECORD ${this.state.duelWins}W-${this.state.duelLosses}L</span>
        </div>
        <div style="display:flex;flex-direction:column;gap:7px;">
          ${AI_DUEL_BOTS.map((bot) => {
            const active = this.selectedOpponent.id === bot.id;
            const artist = getArtistById(bot.badge);
            return `
              <button
                data-pick-bot="${bot.id}"
                style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 11px;border-radius:10px;border:2px solid var(--ink);background:${
                  active ? '#F4B41A' : '#FFFFFF'
                };text-align:left;"
                ${this.duelPhase === 'fighting' ? 'disabled' : ''}
              >
                <div>
                  <div style="font-weight:700;font-size:13px;">
                    ${bot.name} <span class="font-mono" style="font-size:11px;">LV.${bot.level}</span>
                  </div>
                  <div style="font-size:11px;color:var(--ink-muted);">${bot.tagline}</div>
                </div>
                <span class="nb-pill" style="background:${artist.color};color:#FAF6EB;font-size:9.5px;">${artist.short}</span>
              </button>
            `;
          }).join('')}
        </div>
      </section>

      <!-- Fighter Share Code Exchange -->
      <section class="nb-card">
        <h2 class="font-display" style="margin:0 0 4px;font-size:21px;">FIGHTER SHARE CODE</h2>
        <p style="margin:0 0 8px;font-size:11.5px;color:var(--ink-muted);">
          Share your Fighter Code with friends or paste theirs below to clash against their level & streetwear avatar offline.
        </p>

        <div style="display:flex;gap:6px;align-items:center;margin-bottom:10px;">
          <div class="nb-input" style="display:flex;align-items:center;font-size:12.5px;min-height:42px;background:#F4EDE0;">
            ${escapeHtml(myCode)}
          </div>
          <button id="btn-copy-fighter" class="nb-btn nb-btn-ink nb-btn-sm" style="min-height:42px;">COPY</button>
        </div>

        <div style="display:flex;gap:6px;">
          <input
            id="input-rival-code"
            class="nb-input"
            style="font-size:12.5px;min-height:42px;"
            type="text"
            placeholder="Paste HYF-L04-YNT-2110-5550"
            value="${escapeHtml(this.rivalCodeInput)}"
          />
          <button id="btn-load-rival" class="nb-btn nb-btn-cobalt nb-btn-sm" style="min-height:42px;">LOAD</button>
        </div>
      </section>
    `;
  }

  private getSelectedAuditionTrack() {
    return (
      AUDITION_TRACK_SLOTS.find((t) => t.id === this.selectedAuditionTrackId) ??
      AUDITION_TRACK_SLOTS[0]
    );
  }

  private buildAuditionHtml(): string {
    const track = this.getSelectedAuditionTrack();
    const res = this.auditionLastResult;

    return `
      <!-- Licensed Track Slot Notice -->
      <section class="nb-card" style="padding:10px 12px;background:#FFF7DC;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
          <span class="nb-pill nb-pill-crimson">BEAT AUDITION · DEMO BEAT</span>
          <span class="font-mono" style="font-size:10.5px;font-weight:700;">BEST: ${this.state.auditionBestScore} · ${this.state.auditionPlays} PLAYS</span>
        </div>
        <div style="font-size:11.5px;font-weight:700;margin-top:6px;">
          ${escapeHtml(track.licenseSlotLabel)}
        </div>
        <div style="font-size:11px;color:var(--ink-muted);margin-top:2px;">
          กดลูกศรตามลำดับให้ครบ แล้วกดปุ่ม <strong>BEAT! (หรือ Spacebar)</strong> เมื่อลูกบอลวิ่งถึงโซน <strong>BEAT</strong> ให้ตรงจังหวะ!
        </div>
      </section>

      <!-- Audition Dancefloor Canvas -->
      <section class="stage-frame" aria-label="Beat Audition Rhythm Stage">
        <canvas id="audition-canvas" class="pixel-canvas" style="width:100%;aspect-ratio:768/448;"></canvas>
        <div class="stage-hud-top">
          <span id="audition-arrows-status" class="stage-hud-chip" style="border-color:#F4B41A;">
            ${escapeHtml(track.artistLabel)} · ${track.bpm} BPM
          </span>
          <span id="audition-timer-chip" class="stage-hud-chip font-mono" style="background:#D93829;border-color:#FAF6EB;">
            ${track.durationSec.toFixed(1)}S
          </span>
        </div>
      </section>

      <!-- Touch Rhythm Pad (Classic Audition Controls) -->
      <section class="nb-card" style="padding:11px 12px;display:flex;flex-direction:column;gap:9px;">
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;font-weight:700;">
          <span>SCORE: <strong id="audition-score-val" class="font-mono" style="color:var(--crimson);">0</strong></span>
          <span id="audition-combo-val" class="font-mono" style="color:var(--cobalt);">COMBO ×0</span>
          <span id="audition-grade-val" class="font-mono">READY</span>
        </div>

        <div class="audition-arrow-grid" role="group" aria-label="Directional Arrow Keys">
          <button type="button" class="audition-arrow-btn" data-aud-arrow="left" aria-label="Left arrow">←</button>
          <button type="button" class="audition-arrow-btn" data-aud-arrow="up" aria-label="Up arrow">↑</button>
          <button type="button" class="audition-arrow-btn" data-aud-arrow="down" aria-label="Down arrow">↓</button>
          <button type="button" class="audition-arrow-btn" data-aud-arrow="right" aria-label="Right arrow">→</button>
        </div>

        <button id="btn-audition-beat" type="button" class="audition-beat-pad">
          <span id="audition-beat-label" class="font-display" style="font-size:26px;letter-spacing:0.05em;">BEAT! · กดให้ตรงจังหวะ</span>
          <span id="audition-beat-sub" style="font-size:10.5px;font-weight:700;opacity:0.92;">
            กดลูกศรครบรับโบนัส ×2 · คีย์บอร์ดใช้ ลูกศร + SPACEBAR
          </span>
        </button>

        <div style="display:flex;gap:8px;">
          <button id="btn-audition-start" type="button" class="nb-btn nb-btn-ink" style="flex:1;font-size:14px;">
            ${res ? 'เล่นรอบใหม่อีกครั้ง (PLAY AGAIN)' : 'เริ่มเต้นตามจังหวะ (START BEAT)'}
          </button>
        </div>

        ${
          res
            ? `
          <div id="audition-result-box" style="padding:11px;border-radius:11px;border:2.5px solid var(--ink);background:#FFF3CC;text-align:center;">
            <div style="display:flex;justify-content:center;align-items:center;gap:10px;">
              <span class="nb-pill nb-pill-crimson" style="font-size:14px;padding:4px 12px;">RANK ${res.rank}</span>
              <span class="font-display" style="font-size:28px;">${res.score} PTS</span>
            </div>
            <div class="font-mono" style="font-size:10.5px;font-weight:700;margin-top:5px;color:var(--ink-muted);">
              PERFECT ${res.perfects} · GREAT ${res.greats} · GOOD ${res.goods} · MISS ${res.misses} · MAX COMBO ${res.maxCombo}
            </div>
            <div style="font-size:12px;font-weight:700;color:var(--emerald);margin-top:5px;">
              ${escapeHtml(this.auditionRewardSummary)}
            </div>
          </div>
        `
            : ''
        }
      </section>

      <!-- Track Slot Selector (Ready for Licensed Tracks) -->
      <section class="nb-card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <h2 class="font-display" style="margin:0;font-size:21px;">SONG SLOTS (รอลงเพลงลิขสิทธิ์)</h2>
          <span class="nb-pill nb-pill-cobalt">3 SLOTS</span>
        </div>
        <div style="display:flex;flex-direction:column;gap:7px;">
          ${AUDITION_TRACK_SLOTS.map((slot) => {
            const active = slot.id === track.id;
            return `
              <button
                type="button"
                data-pick-track="${slot.id}"
                style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 11px;border-radius:10px;border:2px solid var(--ink);background:${
                  active ? '#F4B41A' : '#FFFFFF'
                };text-align:left;"
              >
                <div style="min-width:0;">
                  <div style="font-weight:700;font-size:12.5px;">${escapeHtml(slot.title)}</div>
                  <div style="font-size:10.5px;color:var(--ink-muted);margin-top:1px;">
                    ${escapeHtml(slot.artistLabel)} · ${slot.bpm} BPM · ${slot.durationSec}s
                  </div>
                </div>
                <span class="nb-pill" style="background:${slot.accent};color:#FAF6EB;font-size:9.5px;flex-shrink:0;">
                  ${slot.difficulty}
                </span>
              </button>
            `;
          }).join('')}
        </div>
      </section>
    `;
  }

  /* ============================================================
     2.5 NEWS & DIRECT-TO-ORGANIZER CHAT TAB
     ============================================================ */

  private formatRelativeDate(ts: number): string {
    const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000));
    if (diffMin < 1) return 'เมื่อสักครู่';
    if (diffMin < 60) return `${diffMin} นาทีที่แล้ว`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr} ชม. ที่แล้ว`;
    const d = new Date(ts);
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${this.formatChatTime(ts)}`;
  }

  private getCategoryPillClass(cat: AnnouncementCategory): string {
    if (cat === 'PINNED') return 'nb-pill-crimson';
    if (cat === 'TICKETS') return 'nb-pill-yellow';
    if (cat === 'LINEUP') return 'nb-pill-cobalt';
    return 'nb-pill-ink';
  }

  private buildNewsHtml(): string {
    const isStaff = this.state.role === 'organizer' || this.state.role === 'crew';
    const subSwitch = `
      <div class="seg-switch" role="tablist" aria-label="News and Organizer Desk">
        <button
          type="button"
          role="tab"
          aria-selected="${this.newsSubTab === 'announcements'}"
          data-news-sub="announcements"
          class="seg-btn ${this.newsSubTab === 'announcements' ? 'active' : ''}"
        >
          📢 ประกาศผู้จัด (${this.state.announcements.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected="${this.newsSubTab === 'direct'}"
          data-news-sub="direct"
          class="seg-btn ${this.newsSubTab === 'direct' ? 'active-crimson' : ''}"
        >
          💬 คุยกับผู้จัดงาน
        </button>
      </div>
    `;

    if (this.newsSubTab === 'direct') {
      return `${subSwitch}${this.buildOrganizerDirectChatHtml(isStaff)}`;
    }

    const filterCats: { id: 'ALL' | AnnouncementCategory; label: string }[] = [
      { id: 'ALL', label: 'ทั้งหมด' },
      { id: 'PINNED', label: 'ปักหมุด' },
      { id: 'TICKETS', label: 'บัตรเข้างาน' },
      { id: 'LINEUP', label: 'ศิลปิน' },
      { id: 'UPDATE', label: 'อัปเดต' },
    ];

    const sorted = [...this.state.announcements]
      .filter((a) => this.newsCategoryFilter === 'ALL' || a.category === this.newsCategoryFilter)
      .sort((a, b) => {
        if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
        return b.createdAt - a.createdAt;
      });

    return `
      ${subSwitch}

      <!-- Category Filter Chips -->
      <div class="cat-strip" role="tablist" aria-label="News Categories">
        ${filterCats
          .map(
            (c) => `
          <button
            type="button"
            data-news-cat="${c.id}"
            class="cat-chip ${this.newsCategoryFilter === c.id ? 'active' : ''}"
          >${c.label}</button>
        `
          )
          .join('')}
      </div>

      <!-- Organizer / Crew Announcement Composer -->
      ${
        isStaff
          ? `
        <section class="nb-card" style="background:#FFF7DC;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:8px;">
            <span class="font-display" style="font-size:20px;">POST OFFICIAL NEWS</span>
            ${this.formatRoleBadge(this.state.role)}
          </div>
          <form id="news-compose-form" style="display:flex;flex-direction:column;gap:8px;">
            <input
              id="input-news-title"
              class="nb-input"
              style="font-family:var(--font-body);font-size:13.5px;letter-spacing:0.01em;min-height:42px;"
              type="text"
              maxlength="90"
              placeholder="หัวข้อประกาศ เช่น เปิดขายบัตรรอบใหม่ / แจ้งเวลาประตูเปิด..."
              value="${escapeHtml(this.newsDraftTitle)}"
            />
            <textarea
              id="input-news-body"
              class="nb-textarea"
              maxlength="400"
              placeholder="รายละเอียดข่าวสารจากทีมผู้จัดงาน KACK..."
            >${escapeHtml(this.newsDraftBody)}</textarea>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
              <select id="select-news-cat" class="nb-select" aria-label="Announcement Category">
                <option value="UPDATE" ${this.newsDraftCategory === 'UPDATE' ? 'selected' : ''}>UPDATE · อัปเดตทั่วไป</option>
                <option value="PINNED" ${this.newsDraftCategory === 'PINNED' ? 'selected' : ''}>PINNED · ประกาศสำคัญ</option>
                <option value="TICKETS" ${this.newsDraftCategory === 'TICKETS' ? 'selected' : ''}>TICKETS · บัตรเข้างาน</option>
                <option value="LINEUP" ${this.newsDraftCategory === 'LINEUP' ? 'selected' : ''}>LINEUP · ตารางศิลปิน</option>
              </select>
              <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;cursor:pointer;">
                <input id="chk-news-pin" type="checkbox" ${this.newsDraftPinned ? 'checked' : ''} style="width:16px;height:16px;" />
                ปักหมุดด้านบน
              </label>
            </div>
            <button type="submit" class="nb-btn nb-btn-primary" style="width:100%;">
              เผยแพร่ประกาศลงหน้าข่าวสาร
            </button>
          </form>
        </section>
      `
          : `
        <section class="nb-card" style="padding:10px 12px;display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <div style="font-size:11.5px;font-weight:600;color:var(--ink-muted);">
            ติดตามประกาศอย่างเป็นทางการจากทีมผู้จัดงาน <strong>KACK @ HATYAI VILLAGE</strong>
          </div>
          <button type="button" data-news-sub="direct" class="nb-btn nb-btn-cobalt nb-btn-sm" style="flex-shrink:0;">
            ทักผู้จัดงาน
          </button>
        </section>
      `
      }

      <!-- Announcements Feed -->
      <div style="display:flex;flex-direction:column;gap:10px;">
        ${
          sorted.length === 0
            ? `<div class="nb-card" style="text-align:center;font-size:12px;color:var(--ink-muted);">ยังไม่มีประกาศในหมวดหมู่นี้</div>`
            : sorted
                .map((post) => {
                  const liked = this.state.likedAnnouncementIds.includes(post.id);
                  return `
                    <article class="news-card ${post.pinned ? 'is-pinned' : ''}">
                      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                        <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                          <span class="nb-pill ${this.getCategoryPillClass(post.category)}" style="font-size:9.5px;padding:2px 8px;">
                            ${post.pinned ? '📌 ' : ''}${post.category}
                          </span>
                          ${this.formatRoleBadge(post.authorRole)}
                        </div>
                        <span class="font-mono" style="font-size:10px;color:var(--ink-muted);">
                          ${this.formatRelativeDate(post.createdAt)}
                        </span>
                      </div>

                      <h3 style="margin:0;font-size:15px;font-weight:700;line-height:1.35;">
                        ${escapeHtml(post.title)}
                      </h3>

                      <p style="margin:0;font-size:12.5px;color:var(--ink-muted);line-height:1.5;white-space:pre-line;">
                        ${escapeHtml(post.body)}
                      </p>

                      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding-top:6px;border-top:1.5px dashed rgba(20,20,20,0.2);">
                        <span style="font-size:11px;font-weight:700;color:var(--ink-muted);">
                          โดย ${escapeHtml(post.authorName)}
                        </span>
                        <div style="display:flex;gap:6px;align-items:center;">
                          ${
                            isStaff && post.isCustom
                              ? `<button type="button" data-del-news="${post.id}" class="nb-btn nb-btn-cream nb-btn-sm" style="min-height:30px;padding:3px 9px;font-size:10px;">ลบ</button>`
                              : ''
                          }
                          <button
                            type="button"
                            data-like-news="${post.id}"
                            class="nb-btn ${liked ? 'nb-btn-primary' : 'nb-btn-cream'} nb-btn-sm"
                            style="min-height:30px;padding:3px 10px;font-size:11px;"
                          >
                            ${liked ? '♥' : '♡'} ${post.likes}
                          </button>
                        </div>
                      </div>
                    </article>
                  `;
                })
                .join('')
        }
      </div>
    `;
  }

  private buildOrganizerDirectChatHtml(isStaff: boolean): string {
    return `
      <section class="nb-card" style="padding:11px 12px;background:${isStaff ? '#FFF4CF' : '#FAF6EB'};">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <div>
            <div class="font-display" style="font-size:21px;">DIRECT TO ORGANIZER ROOM</div>
            <div style="font-size:11.5px;color:var(--ink-muted);">
              ${
                isStaff
                  ? 'คุณอยู่ในโหมดผู้จัดงาน/ทีมงาน — ข้อความที่ส่งจะแสดงป้าย Official Reply โดยตรง'
                  : 'ห้องพูดคุยกับทีมผู้จัดงานโดยตรง สอบถามบัตร โซนงาน หรือเสนอเพลง Audition ได้เลย'
              }
            </div>
          </div>
          ${this.formatRoleBadge(this.state.role)}
        </div>
      </section>

      <!-- Quick Topic Chips -->
      <div class="quick-chip-strip" aria-label="Quick Organizer Topics">
        ${ORGANIZER_DIRECT_TOPICS.map(
          (t) => `
          <button
            type="button"
            data-org-topic="${t.id}"
            class="quick-org-chip ${this.activeDirectTopic === t.label ? 'quick-org-chip-ping' : ''}"
          >${escapeHtml(t.label)}</button>
        `
        ).join('')}
      </div>

      <!-- Direct Room Messages -->
      <section class="nb-card" style="padding:10px;display:flex;flex-direction:column;gap:9px;">
        <div id="org-chat-feed" class="org-chat-feed" aria-live="polite">
          ${this.state.organizerChat
            .map((msg) => {
              const official = msg.isOfficial || msg.senderRole === 'organizer' || msg.senderRole === 'crew';
              return `
                <div class="chat-msg-row ${official ? 'org-msg-official' : ''}">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
                    <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                      <span style="font-weight:700;font-size:11.5px;">${escapeHtml(msg.senderName)}</span>
                      ${this.formatRoleBadge(msg.senderRole)}
                      ${
                        msg.topic
                          ? `<span class="nb-pill nb-pill-cream" style="font-size:9px;padding:1px 6px;border-width:1.5px;">${escapeHtml(msg.topic)}</span>`
                          : ''
                      }
                    </div>
                    <span class="font-mono" style="font-size:9.5px;color:var(--ink-muted);flex-shrink:0;">
                      ${this.formatChatTime(msg.timestamp)}
                    </span>
                  </div>
                  <div style="font-size:12.5px;line-height:1.45;word-break:break-word;">
                    ${escapeHtml(msg.text)}
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>

        <form id="org-chat-form" style="display:flex;gap:6px;align-items:center;">
          <input
            id="input-org-chat"
            class="nb-input"
            style="font-family:var(--font-body);font-size:13px;letter-spacing:0.01em;min-height:42px;padding:8px 11px;flex:1;min-width:0;"
            type="text"
            maxlength="220"
            autocomplete="off"
            placeholder="${isStaff ? 'พิมพ์คำตอบในฐานะผู้จัดงาน...' : 'พิมพ์ข้อความถึงผู้จัดงานโดยตรง...'}"
          />
          <button type="submit" class="nb-btn nb-btn-primary nb-btn-sm" style="min-height:42px;padding:6px 14px;">
            ส่งข้อความ
          </button>
        </form>

        ${
          this.state.role === 'organizer'
            ? `
          <div style="display:flex;justify-content:flex-end;">
            <button id="btn-clear-org-chat" type="button" class="nb-btn nb-btn-cream nb-btn-sm" style="min-height:30px;font-size:10.5px;">
              รีเซ็ตห้องแชทผู้จัด (ORGANIZER)
            </button>
          </div>
        `
            : ''
        }
      </section>
    `;
  }

  /* ============================================================
     3. LIVE @ HATYAI VILLAGE — 4-PLAYER REAL-TIME SQUAD MAP & CHAT
     ============================================================ */

  private formatRoleBadge(role: PassRole, isBot?: boolean): string {
    if (role === 'organizer') {
      return `<span class="chat-role-tag chat-role-org">[ORGANIZER]${isBot ? ' SIM' : ''}</span>`;
    }
    if (role === 'crew') {
      return `<span class="chat-role-tag chat-role-crew">[STAFF CREW]${isBot ? ' SIM' : ''}</span>`;
    }
    return `<span class="chat-role-tag chat-role-fan">[VIP]${isBot ? ' SIM' : ''}</span>`;
  }

  private formatChatTime(ts: number): string {
    const d = new Date(ts);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  private buildSquadRoomBarInnerHtml(): string {
    const snap = this.squadSnapshot;
    const count = snap.members.length;
    const isConnected = snap.status === 'host' || snap.status === 'connected';
    const isBusy = snap.status === 'creating' || snap.status === 'joining';

    const dotClass =
      isConnected || snap.soloSim
        ? 'squad-dot squad-dot-live'
        : isBusy
          ? 'squad-dot squad-dot-busy'
          : 'squad-dot squad-dot-off';

    let statusLabel = `${count}/${snap.maxPlayers} LOCAL`;
    if (snap.status === 'creating') statusLabel = 'CREATING ROOM...';
    else if (snap.status === 'joining') statusLabel = `JOINING ${snap.roomCode}...`;
    else if (isConnected) {
      statusLabel = `${count}/${snap.maxPlayers} ONLINE${snap.soloSim ? ' +SIM' : ''}`;
    } else if (snap.soloSim) {
      statusLabel = `${count}/${snap.maxPlayers} ONLINE (SIM)`;
    }

    const controlsHtml = isConnected
      ? `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;">
          <div style="display:flex;align-items:center;gap:6px;">
            <span class="nb-pill nb-pill-yellow font-mono" style="font-size:12px;">
              ROOM: ${escapeHtml(snap.roomCode)}
            </span>
            <span class="nb-pill nb-pill-ink" style="font-size:9.5px;">
              ${snap.status === 'host' ? 'HOST' : 'GUEST'}
            </span>
          </div>
          <div style="display:flex;gap:5px;flex-wrap:wrap;">
            <button id="btn-copy-squad-link" class="nb-btn nb-btn-cobalt nb-btn-sm" style="min-height:32px;padding:4px 9px;font-size:10.5px;">
              COPY LINK
            </button>
            <button id="btn-copy-squad-code" class="nb-btn nb-btn-cream nb-btn-sm" style="min-height:32px;padding:4px 9px;font-size:10.5px;">
              CODE
            </button>
            <button id="btn-leave-squad" class="nb-btn nb-btn-primary nb-btn-sm" style="min-height:32px;padding:4px 9px;font-size:10.5px;">
              LEAVE
            </button>
          </div>
        </div>
      `
      : `
        <div style="display:flex;gap:6px;align-items:center;">
          <button
            id="btn-create-squad"
            class="nb-btn nb-btn-primary nb-btn-sm"
            style="min-height:38px;padding:6px 11px;font-size:11px;flex-shrink:0;"
            ${isBusy ? 'disabled' : ''}
          >
            ${snap.status === 'creating' ? 'OPENING...' : 'CREATE SQUAD'}
          </button>
          <input
            id="input-squad-code"
            class="nb-input"
            style="min-height:38px;padding:6px 10px;font-size:13px;text-transform:uppercase;flex:1;min-width:0;"
            type="text"
            maxlength="4"
            autocomplete="off"
            spellcheck="false"
            placeholder="CODE (HT42)"
            value="${escapeHtml(this.squadJoinInput)}"
            ${isBusy ? 'disabled' : ''}
          />
          <button
            id="btn-join-squad"
            class="nb-btn nb-btn-cobalt nb-btn-sm"
            style="min-height:38px;padding:6px 12px;font-size:11px;flex-shrink:0;"
            ${isBusy ? 'disabled' : ''}
          >
            ${snap.status === 'joining' ? '...' : 'JOIN'}
          </button>
        </div>
      `;

    return `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
        <div style="display:flex;align-items:center;gap:7px;">
          <span class="${dotClass}"></span>
          <span class="font-display" style="font-size:18px;letter-spacing:0.03em;">SQUAD ROOM</span>
          <span class="nb-pill ${isConnected || snap.soloSim ? 'nb-pill-ink' : 'nb-pill-cream'} font-mono" style="font-size:10px;">
            ${escapeHtml(statusLabel)}
          </span>
        </div>
        <button
          id="btn-toggle-solo-sim"
          type="button"
          class="sim-toggle-btn ${snap.soloSim ? 'active' : ''}"
          aria-pressed="${snap.soloSim ? 'true' : 'false'}"
        >
          <span>${snap.soloSim ? '●' : '○'}</span>
          <span>SOLO SIM (3 BOTS)</span>
        </button>
      </div>
      ${controlsHtml}
      ${
        snap.error
          ? `<div style="background:#FEE2E2;border:2px solid var(--crimson);border-radius:8px;padding:6px 9px;font-size:11px;font-weight:700;color:#991B1B;">${escapeHtml(snap.error)}</div>`
          : ''
      }
    `;
  }

  private buildSquadChatFeedHtml(): string {
    const msgs = this.squadSnapshot.messages;
    if (msgs.length === 0) {
      return `<div style="font-size:11.5px;color:var(--ink-muted);text-align:center;padding:18px 8px;">ยังไม่มีข้อความ — กดปุ่ม Quick Chip หรือพิมพ์แชทหาทีมงานได้เลย</div>`;
    }

    const localId = this.squadSnapshot.members.find((m) => m.isSelf)?.id;
    return msgs
      .map((msg: SquadChatMessage) => {
        if (msg.system) {
          return `
            <div class="chat-msg-row is-system">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                <span style="font-size:10.5px;font-weight:700;color:var(--ink-muted);">
                  📡 ${escapeHtml(msg.text)}
                </span>
                <span class="font-mono" style="font-size:9.5px;color:var(--ink-muted);flex-shrink:0;">
                  ${this.formatChatTime(msg.timestamp)}
                </span>
              </div>
            </div>
          `;
        }
        const isSelf = msg.senderId === localId;
        const zone = msg.zoneId
          ? LIVE_MAP_ZONES.find((z) => z.id === msg.zoneId)
          : undefined;
        const rowClass = `chat-msg-row${isSelf ? ' is-self' : ''}${msg.isPing ? ' is-ping' : ''}`;
        return `
          <div class="${rowClass}">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
              <div style="display:flex;align-items:center;gap:5px;min-width:0;flex-wrap:wrap;">
                <span style="font-weight:700;font-size:11.5px;">${escapeHtml(msg.senderName)}${isSelf ? ' (YOU)' : ''}</span>
                ${this.formatRoleBadge(msg.senderRole)}
                ${
                  zone
                    ? `<span class="font-mono" style="font-size:9.5px;font-weight:700;color:${zone.color};">@${zone.shortName}</span>`
                    : ''
                }
              </div>
              <span class="font-mono" style="font-size:9.5px;color:var(--ink-muted);flex-shrink:0;">
                ${this.formatChatTime(msg.timestamp)}
              </span>
            </div>
            <div style="font-size:12.5px;font-weight:${msg.isPing ? '700' : '500'};word-break:break-word;">
              ${msg.isPing ? '📍 ' : ''}${escapeHtml(msg.text)}
            </div>
          </div>
        `;
      })
      .join('');
  }

  private buildSquadRosterInnerHtml(): string {
    const snap = this.squadSnapshot;
    return `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
        <div>
          <h2 class="font-display" style="margin:0;font-size:21px;">
            SQUAD RADAR (${snap.members.length}/${snap.maxPlayers} ONLINE)
          </h2>
          <div style="font-size:11px;color:var(--ink-muted);">
            Synced 2.5D avatars across Hatyai Village zones
          </div>
        </div>
        <button id="btn-ping-squad" class="nb-btn nb-btn-primary nb-btn-sm">PING ALL</button>
      </div>

      <div style="display:flex;flex-direction:column;gap:7px;">
        ${snap.members
          .map((m: SquadMember) => {
            const z =
              LIVE_MAP_ZONES.find((zm) => zm.id === m.zoneId) ?? LIVE_MAP_ZONES[0];
            const artist = getArtistById(m.loadout.badge);
            return `
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border-radius:10px;border:2px solid var(--ink);background:${
                m.isSelf ? '#FFF3CC' : '#FFFFFF'
              };">
                <div style="min-width:0;flex:1;">
                  <div style="font-weight:700;font-size:12px;display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                    <span style="width:9px;height:9px;border-radius:3px;background:${artist.color};border:1.5px solid #141414;flex-shrink:0;"></span>
                    <span>${escapeHtml(m.name)}${m.isSelf ? ' (YOU)' : ''}</span>
                    ${this.formatRoleBadge(m.role, m.isBot)}
                  </div>
                  <div style="font-size:11px;color:var(--ink-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px;">
                    ${
                      m.bubbleText
                        ? `“${escapeHtml(m.bubbleText)}”`
                        : `LV.${m.level} · Pinned at ${z.shortName}`
                    }
                  </div>
                </div>
                <div style="text-align:right;flex-shrink:0;display:flex;flex-direction:column;align-items:flex-end;gap:4px;">
                  <span style="font-size:10.5px;font-weight:700;color:${z.color};">${z.shortName}</span>
                  ${
                    m.isSelf
                      ? `<span class="nb-pill nb-pill-ink" style="font-size:9px;padding:2px 7px;">${
                          m.isHost ? 'HOST' : 'YOU'
                        }</span>`
                      : `<button data-jump-zone="${z.id}" class="nb-btn nb-btn-cream nb-btn-sm" style="min-height:26px;padding:2px 8px;font-size:9.5px;">GO TO ZONE</button>`
                  }
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  private buildLivePhaseHtml(): string {
    const activeZone =
      LIVE_MAP_ZONES.find((z) => z.id === this.state.liveZoneId) ?? LIVE_MAP_ZONES[0];
    const snap = this.squadSnapshot;

    return `
      <header class="nb-card" style="padding:10px 12px;display:flex;flex-direction:column;gap:8px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
          <span class="nb-pill nb-pill-crimson">LIVE @ HATYAI VILLAGE</span>
          <span class="nb-pill nb-pill-ink">13 FEB 2027 · 16:00–23:59</span>
        </div>
        <div style="font-size:10.5px;font-weight:700;color:var(--ink-muted);line-height:1.3;">
          ${escapeHtml(EVENT_INFO.venueAddress)}
        </div>
        <a
          href="${EVENT_INFO.mapsUrl}"
          target="_blank"
          rel="noopener noreferrer"
          class="nb-btn nb-btn-yellow nb-btn-sm"
          style="width:100%;"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 1 1 13 0c0 5.4-6.5 11-6.5 11z"/>
            <circle cx="12" cy="10" r="2.5"/>
          </svg>
          NAVIGATE TO HATYAI VILLAGE
        </a>
      </header>

      <!-- Compact 4-Player Squad Room Connection Bar -->
      <section id="squad-room-bar" class="squad-room-bar" aria-label="Squad Room Connection">
        ${this.buildSquadRoomBarInnerHtml()}
      </section>

      <!-- Real-Time Synced HD 2.5D Hatyai Village Map -->
      <section class="stage-frame" aria-label="Hatyai Village Outdoor 2.5D Squad Map">
        <canvas id="live-map-canvas" class="pixel-canvas stage-canvas"></canvas>
        <div class="stage-hud-top">
          <span class="stage-hud-chip" style="border-color:#1F8F5F;">2.5D SQUAD RADAR · TAP ZONE TO MOVE</span>
          <span id="live-map-zone-hud" class="stage-hud-chip">${activeZone.shortName}</span>
        </div>
      </section>

      <!-- Active Zone Banner & Quick Zone Switcher -->
      <section class="nb-card" style="padding:11px 12px;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
          <div>
            <div id="live-zone-title" class="font-display" style="font-size:20px;color:${activeZone.color};">${activeZone.name}</div>
            <p id="live-zone-desc" style="margin:2px 0 0;font-size:11.5px;color:var(--ink-muted);">${activeZone.description}</p>
          </div>
          <span id="live-zone-crowd" class="nb-pill nb-pill-yellow">${activeZone.crowd}</span>
        </div>

        <div class="cat-strip" style="margin-top:9px;">
          ${LIVE_MAP_ZONES.map(
            (z) => `
            <button
              data-live-zone="${z.id}"
              class="cat-chip ${z.id === this.state.liveZoneId ? 'active' : ''}"
            >${z.shortName}</button>
          `
          ).join('')}
        </div>
      </section>

      <!-- Compact Collapsible/Scrollable Neo-Brutalist Squad Chat Panel -->
      <section id="squad-chat-card" class="squad-chat-card" aria-label="Squad Chat">
        <button id="btn-toggle-chat" type="button" class="squad-chat-header" aria-expanded="${!this.squadChatCollapsed}">
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="font-display" style="font-size:19px;color:var(--mustard);letter-spacing:0.03em;">SQUAD CHAT</span>
            <span id="squad-chat-count-pill" class="nb-pill nb-pill-crimson font-mono" style="font-size:9.5px;padding:2px 7px;">
              ${this.squadUnreadCount > 0 && this.squadChatCollapsed ? `${this.squadUnreadCount} NEW` : `${snap.messages.length} MSGS`}
            </span>
          </div>
          <span id="squad-chat-chevron" class="font-mono" style="font-size:11px;font-weight:700;color:var(--cream);">
            ${this.squadChatCollapsed ? 'EXPAND ▼' : 'COLLAPSE ▲'}
          </span>
        </button>

        <div id="squad-chat-body" class="squad-chat-body ${this.squadChatCollapsed ? 'collapsed' : ''}">
          <!-- Quick Organizer Tap-Chips -->
          <div class="quick-chip-strip" aria-label="Quick organizer radio messages">
            ${QUICK_ORGANIZER_CHIPS.map(
              (chip) => `
                <button
                  type="button"
                  data-quick-chip="${chip.id}"
                  class="quick-org-chip ${chip.id === 'chip_ping' ? 'quick-org-chip-ping' : ''}"
                >${escapeHtml(chip.label)}</button>
              `
            ).join('')}
          </div>

          <!-- Scrollable Chat Messages -->
          <div id="squad-chat-feed" class="squad-chat-feed" aria-live="polite">
            ${this.buildSquadChatFeedHtml()}
          </div>

          <!-- Text Message Input -->
          <form id="squad-chat-form" style="display:flex;gap:6px;align-items:center;">
            <input
              id="input-squad-chat"
              class="nb-input"
              style="font-family:var(--font-body);font-size:13px;letter-spacing:0.01em;min-height:40px;padding:8px 11px;flex:1;min-width:0;"
              type="text"
              maxlength="140"
              autocomplete="off"
              placeholder="พิมพ์แชทหาทีมงาน (Squad)..."
            />
            <button type="submit" class="nb-btn nb-btn-cobalt nb-btn-sm" style="min-height:40px;padding:6px 14px;">
              SEND
            </button>
          </form>
        </div>
      </section>

      <!-- Live 4-Player Squad Roster -->
      <section id="squad-roster-card" class="nb-card">
        ${this.buildSquadRosterInnerHtml()}
      </section>

      <!-- Live Stage Schedule -->
      <section class="nb-card">
        <h2 class="font-display" style="margin:0 0 8px;font-size:21px;">SET TIMES · 13 FEB 2027</h2>
        <div style="display:flex;flex-direction:column;gap:6px;">
          ${[...ARTISTS]
            .reverse()
            .map(
              (a) => `
            <div style="display:flex;align-items:center;justify-content:space-between;padding:7px 10px;border-radius:9px;border:2px solid var(--ink);background:${
              a.tier === 'HEADLINER' ? '#141414;color:#FAF6EB' : '#FFFFFF;color:#141414'
            };">
              <span class="font-mono" style="font-size:12px;font-weight:700;color:${a.tier === 'HEADLINER' ? '#F4B41A' : '#4B463D'};">${a.slot}</span>
              <span class="font-display" style="font-size:18px;letter-spacing:0.04em;">${a.name}</span>
              <span class="nb-pill" style="background:${a.color};color:#FAF6EB;font-size:9.5px;">${a.tier}</span>
            </div>
          `
            )
            .join('')}
        </div>
      </section>
    `;
  }

  /* ============================================================
     4. MIDNIGHT FINALE — SURVIVOR PASS GENERATOR (23:59+)
     ============================================================ */

  private buildFinalePhaseHtml(rank: { name: string; color: string }): string {
    return `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <span class="nb-pill nb-pill-cobalt">MIDNIGHT FINALE · 23:59+</span>
        <span class="nb-pill nb-pill-ink">STATS LOCKED</span>
      </div>

      <section class="nb-card" style="text-align:center;">
        <h2 class="font-display" style="margin:0;font-size:28px;">OFFICIAL SURVIVOR PASS</h2>
        <p style="margin:4px 0 12px;font-size:12px;color:var(--ink-muted);">
          Your 13.02.27 Hatyai Village journey is locked at <strong>LV.${this.state.level} · ${rank.name}</strong>. Save your high-res keepsake PNG card below.
        </p>

        <div style="border:3px solid var(--ink);border-radius:12px;overflow:hidden;box-shadow:var(--shadow);background:var(--mustard);">
          <canvas id="survivor-pass-canvas" style="width:100%;height:auto;display:block;"></canvas>
        </div>

        <div style="display:flex;flex-direction:column;gap:8px;margin-top:12px;">
          <button id="btn-download-pass" class="nb-btn nb-btn-primary" style="width:100%;font-size:14px;">
            DOWNLOAD SURVIVOR PASS (PNG)
          </button>
          <button id="btn-back-pre" class="nb-btn nb-btn-cream nb-btn-sm" style="width:100%;">
            RETURN TO PHASE 1 PRE-EVENT MODE
          </button>
        </div>
      </section>
    `;
  }

  /* ============================================================
     MODALS (POSTER VIEWER & WRISTBAND PROFILE)
     ============================================================ */

  private buildPosterModalHtml(): string {
    return `
      <div class="modal-backdrop" id="modal-backdrop">
        <div class="modal-sheet">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
            <span class="font-display" style="font-size:22px;">OFFICIAL POSTER</span>
            <button id="btn-close-modal" class="nb-btn nb-btn-ink nb-btn-sm">CLOSE</button>
          </div>
          <img
            src="${EVENT_INFO.posterSrc}"
            alt="AYLA'S • YENTED Full Official Poster"
            referrerpolicy="no-referrer"
            style="width:100%;height:auto;border-radius:10px;border:2.5px solid var(--ink);display:block;"
          />
          <a
            href="${EVENT_INFO.ticketUrl}"
            target="_blank"
            rel="noopener noreferrer"
            class="nb-btn nb-btn-primary"
            style="width:100%;margin-top:10px;"
          >
            GET TICKETS @ ZIPEVENT
          </a>
        </div>
      </div>
    `;
  }

  private buildProfileModalHtml(rank: { name: string; color: string }): string {
    const roleBanner =
      this.state.role === 'organizer'
        ? `<span class="nb-pill nb-pill-crimson">[ORGANIZER] MASTER PASS</span>`
        : this.state.role === 'crew'
          ? `<span class="nb-pill nb-pill-cobalt">[STAFF CREW] BACKSTAGE PASS</span>`
          : `<span class="nb-pill nb-pill-ink">ATTENDEE WRISTBAND</span>`;

    return `
      <div class="modal-backdrop" id="modal-backdrop">
        <div class="modal-sheet" style="display:flex;flex-direction:column;gap:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span class="font-display" style="font-size:24px;">ACCESS PASS</span>
            <button id="btn-close-modal" class="nb-btn nb-btn-ink nb-btn-sm">CLOSE</button>
          </div>

          <div style="padding:12px;border-radius:11px;border:2.5px solid var(--ink);background:var(--mustard);">
            <div style="margin-bottom:6px;">${roleBanner}</div>
            <div class="font-mono" style="font-size:22px;font-weight:700;">${escapeHtml(this.state.wristbandCode)}</div>
            <div style="font-size:12px;font-weight:700;margin-top:4px;">${escapeHtml(this.state.nickname)} · LV.${this.state.level} · ${rank.name}</div>
          </div>

          ${
            this.state.role === 'organizer'
              ? `<button id="btn-profile-open-debug" class="nb-btn nb-btn-ink" style="width:100%;">OPEN ORGANIZER DEBUG CONTROLS</button>`
              : ''
          }

          <div>
            <label for="input-edit-nick" style="display:block;font-size:11px;font-weight:700;margin-bottom:4px;">UPDATE FESTIVAL TAG</label>
            <div style="display:flex;gap:6px;">
              <input id="input-edit-nick" class="nb-input" style="font-family:var(--font-body);font-size:14px;min-height:42px;" maxlength="14" value="${escapeHtml(this.state.nickname)}" />
              <button id="btn-save-nick" class="nb-btn nb-btn-cobalt nb-btn-sm" style="min-height:42px;">SAVE</button>
            </div>
          </div>

          <div style="display:flex;gap:8px;padding-top:4px;border-top:2px dashed var(--ink);">
            <button id="btn-lock-gate" class="nb-btn nb-btn-cream nb-btn-sm" style="flex:1;">SWITCH CODE</button>
            <button id="btn-reset-save" class="nb-btn nb-btn-primary nb-btn-sm" style="flex:1;">RESET PROGRESS</button>
          </div>
        </div>
      </div>
    `;
  }

  private buildOrganizerDebugModalHtml(): string {
    return `
      <div class="modal-backdrop" id="modal-backdrop">
        <div class="modal-sheet" style="display:flex;flex-direction:column;gap:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <div style="display:flex;align-items:center;gap:6px;">
              <span class="nb-pill nb-pill-crimson">[ORGANIZER]</span>
              <span class="font-display" style="font-size:22px;">DEBUG CONTROLS</span>
            </div>
            <button id="btn-close-modal" class="nb-btn nb-btn-ink nb-btn-sm">CLOSE</button>
          </div>

          <div style="padding:10px;border-radius:10px;border:2px solid var(--ink);background:#F4EDE0;font-size:11.5px;font-weight:600;">
            Master Pass <strong>BOSS-2027</strong> active · All ${OUTFIT_CATALOG.length} Lookbook drops unlocked & Backstage Crew Tee granted.
          </div>

          <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;">
            <button id="dbg-add-level" class="nb-btn nb-btn-yellow nb-btn-sm">+1 AVATAR LEVEL</button>
            <button id="dbg-add-coins" class="nb-btn nb-btn-cobalt nb-btn-sm">+200 COINS</button>
            <button id="dbg-add-hype" class="nb-btn nb-btn-primary nb-btn-sm">+150 HYPE PTS</button>
            <button id="dbg-clear-cd" class="nb-btn nb-btn-cream nb-btn-sm">CLEAR COOLDOWNS</button>
          </div>

          <button id="dbg-equip-crew" class="nb-btn nb-btn-ink nb-btn-sm" style="width:100%;">
            EQUIP BACKSTAGE BLACK CREW TEE
          </button>

          <div style="padding:10px;border-radius:10px;border:2px solid var(--ink);background:#FFFFFF;display:flex;flex-direction:column;gap:6px;">
            <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;">
              ATTENDEE TICKET CODE GENERATOR (SUM % 5 === 0)
            </div>
            <div style="display:flex;gap:6px;align-items:center;">
              <div class="nb-input" style="min-height:40px;display:flex;align-items:center;font-size:14px;background:#F4EDE0;">
                ${escapeHtml(this.generatedTicketSample || 'HY27-5550')}
              </div>
              <button id="dbg-gen-ticket" class="nb-btn nb-btn-yellow nb-btn-sm" style="min-height:40px;">NEW</button>
            </div>
          </div>

          <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:var(--ink-muted);">
            INSTANT EVENT PHASE JUMP
          </div>
          <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;">
            <button data-sim-phase="pre" class="nb-btn nb-btn-cream nb-btn-sm">PRE-EVENT</button>
            <button data-sim-phase="live" class="nb-btn nb-btn-primary nb-btn-sm">LIVE MAP</button>
            <button data-sim-phase="finale" class="nb-btn nb-btn-cobalt nb-btn-sm">FINALE</button>
          </div>
        </div>
      </div>
    `;
  }

  private parseTeaAmount(): number | undefined {
    const raw = this.teaAmountInput.trim();
    if (!raw) return undefined;
    const val = Number.parseFloat(raw);
    if (!Number.isFinite(val) || val <= 0) return undefined;
    return Math.min(50000, Math.round(val * 100) / 100);
  }

  private buildTeaModalHtml(): string {
    const parsed = this.parseTeaAmount();
    const isAnyAmount = parsed === undefined;
    const formattedPhone = formatPromptPayPhone(PROMPTPAY_ID);

    return `
      <div class="modal-backdrop" id="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="tea-modal-title">
        <div class="modal-sheet" style="display:flex;flex-direction:column;gap:11px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <div style="display:flex;align-items:center;gap:6px;">
              <span class="nb-pill nb-pill-yellow">PROMPTPAY QR</span>
              <span id="tea-modal-title" class="font-display" style="font-size:21px;">🍵 น้ำชาทีมงาน</span>
            </div>
            <button id="btn-close-modal" type="button" class="nb-btn nb-btn-ink nb-btn-sm">CLOSE</button>
          </div>

          <div style="padding:10px 11px;border-radius:11px;border:2.5px solid var(--ink);background:#FFF4CF;font-size:12px;line-height:1.45;">
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:3px;">
              <span class="kack-logo-mark kack-modal-logo" role="img" aria-label="KACK"></span>
              <strong>ขอบคุณที่แวะมาเล่นแอป KACK ฟรีด้วยกันครับ!</strong>
            </div>
            <div style="color:var(--ink-muted);margin-top:3px;font-size:11.5px;">
              หากชื่นชอบ สามารถเลี้ยงน้ำชาให้ทีมพัฒนาและผู้จัดงานตามกำลังได้เลย การสนับสนุนนี้เป็นกำลังใจล้วนๆ ไม่มีผลต่อ EXP เหรียญ แรงก์ หรือไอเทมในแอปครับ
            </div>
          </div>

          <!-- Preset Amount Buttons + Custom Open Amount -->
          <div style="display:flex;flex-direction:column;gap:7px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;">เลือกยอดน้ำชา (THB)</span>
              <span class="font-mono" style="font-size:10px;color:var(--ink-muted);">100% CLIENT-SIDE QR</span>
            </div>
            <div class="tea-preset-grid">
              ${TEA_PRESET_AMOUNTS.map(
                (amt) => `
                  <button
                    type="button"
                    class="tea-preset-btn ${parsed === amt ? 'active' : ''}"
                    data-tea-preset="${amt}"
                  >${amt}฿</button>
                `
              ).join('')}
              <button
                type="button"
                class="tea-preset-btn tea-preset-any ${isAnyAmount ? 'active' : ''}"
                data-tea-preset="any"
              >ตามศรัทธา</button>
            </div>

            <div style="display:flex;align-items:center;gap:6px;">
              <input
                id="input-tea-amount"
                class="nb-input"
                type="number"
                inputmode="decimal"
                min="0"
                max="50000"
                step="1"
                value="${escapeHtml(this.teaAmountInput)}"
                placeholder="ใส่ยอดเองตามศรัทธา (บาท) หรือเว้นว่าง"
                style="min-height:42px;font-size:14px;padding:7px 11px;flex:1;"
              />
              <span class="nb-pill nb-pill-ink" style="min-height:42px;padding:0 12px;border-radius:10px;font-size:12px;">฿ THB</span>
            </div>
          </div>

          <!-- Dynamic PromptPay QR Canvas Stage -->
          <div class="tea-qr-stage">
            <div class="tea-qr-banner">
              <span>THAI QR PAYMENT</span>
              <span>PROMPTPAY</span>
            </div>
            <div class="tea-qr-canvas-wrap">
              <canvas id="tea-promptpay-canvas" class="tea-qr-canvas" width="228" height="228" aria-label="Thai PromptPay QR Code"></canvas>
            </div>
            <div
              id="tea-amount-readout"
              class="nb-pill ${isAnyAmount ? 'nb-pill-cobalt' : 'nb-pill-crimson'}"
              style="font-size:11.5px;padding:4px 12px;"
            >
              ${
                parsed !== undefined
                  ? `ยอดโอน: ${parsed.toFixed(2)} บาท`
                  : 'ยอดโอน: ตามศรัทธา (ระบุยอดในแอปธนาคาร)'
              }
            </div>
            <div id="tea-qr-status" class="font-mono" style="font-size:10.5px;color:var(--ink-muted);text-align:center;">
              สแกนได้ด้วยแอปธนาคารไทยทุกธนาคาร · พร้อมเพย์ ${escapeHtml(formattedPhone)}
            </div>
          </div>

          <!-- Copy PromptPay Number Button -->
          <button
            id="btn-copy-promptpay"
            type="button"
            class="nb-btn nb-btn-yellow"
            style="width:100%;font-size:13px;"
          >
            คัดลอกเบอร์พร้อมเพย์ (${escapeHtml(PROMPTPAY_ID)})
          </button>
        </div>
      </div>
    `;
  }

  private async refreshTeaQrCanvas() {
    const canvas = document.getElementById('tea-promptpay-canvas') as HTMLCanvasElement | null;
    if (!canvas) return;

    const seq = ++this.teaQrRenderSeq;
    const parsed = this.parseTeaAmount();
    const readout = document.getElementById('tea-amount-readout');
    const statusEl = document.getElementById('tea-qr-status');
    const formattedPhone = formatPromptPayPhone(PROMPTPAY_ID);

    // Sync preset button highlights without re-rendering modal DOM
    document.querySelectorAll<HTMLButtonElement>('[data-tea-preset]').forEach((btn) => {
      const val = btn.dataset.teaPreset;
      const isMatch = val === 'any' ? parsed === undefined : Number(val) === parsed;
      btn.classList.toggle('active', isMatch);
    });

    if (readout) {
      readout.className = `nb-pill ${parsed === undefined ? 'nb-pill-cobalt' : 'nb-pill-crimson'}`;
      readout.style.fontSize = '11.5px';
      readout.style.padding = '4px 12px';
      readout.textContent =
        parsed !== undefined
          ? `ยอดโอน: ${parsed.toFixed(2)} บาท`
          : 'ยอดโอน: ตามศรัทธา (ระบุยอดในแอปธนาคาร)';
    }

    if (statusEl) {
      statusEl.textContent = 'กำลังสร้าง PromptPay QR...';
    }

    try {
      const res = await renderPromptPayQrToCanvas(canvas, PROMPTPAY_ID, parsed);
      if (seq !== this.teaQrRenderSeq) return;
      if (statusEl) {
        statusEl.textContent = res.ok
          ? `สแกนได้ด้วยแอปธนาคารไทยทุกธนาคาร · พร้อมเพย์ ${formattedPhone}`
          : `โหลดตัววาด QR ไม่สำเร็จ กรุณากดคัดลอกเบอร์ ${PROMPTPAY_ID} ด้านล่าง`;
      }
    } catch {
      if (seq !== this.teaQrRenderSeq) return;
      if (statusEl) {
        statusEl.textContent = `สร้าง QR ไม่สำเร็จ กรุณากดคัดลอกเบอร์ ${PROMPTPAY_ID} ด้านล่าง`;
      }
    }
  }

  /* ============================================================
     EVENT BINDINGS & CANVAS MOUNTING
     ============================================================ */

  private bindShellEvents() {
    document.getElementById('btn-theme-cycle')?.addEventListener('click', () => {
      this.cycleUiTheme();
    });

    document.getElementById('btn-mute-toggle')?.addEventListener('click', () => {
      this.state.muted = !this.state.muted;
      sfx.setMuted(this.state.muted);
      if (!this.state.muted) sfx.playTap();
      this.persist();
      this.render();
    });

    document.getElementById('btn-open-profile')?.addEventListener('click', () => {
      sfx.playTap();
      this.showProfileModal = true;
      this.render();
    });

    document.getElementById('btn-open-tea')?.addEventListener('click', () => {
      sfx.playTap();
      this.showPosterModal = false;
      this.showProfileModal = false;
      this.showOrganizerDebugModal = false;
      this.showTeaModal = true;
      this.render();
    });

    document.querySelectorAll<HTMLButtonElement>('[data-nav-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.navTab as TabId;
        if (tab && tab !== this.state.activeTab) {
          sfx.playNav();
          this.state.activeTab = tab;
          this.duelPhase = 'ready';
          this.persist();
          this.render();
        }
      });
    });

    document.querySelectorAll<HTMLButtonElement>('[data-sim-phase]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextPhase = btn.dataset.simPhase as SimPhase;
        if (!nextPhase) return;
        if (nextPhase === this.state.simPhase) {
          if (this.showOrganizerDebugModal) {
            this.showOrganizerDebugModal = false;
            this.render();
          }
          return;
        }
        sfx.playNav();
        this.state.simPhase = nextPhase;
        this.duelPhase = 'ready';
        this.showOrganizerDebugModal = false;
        this.persist();
        this.render();
        const msg =
          nextPhase === 'live'
            ? 'Previewing LIVE @ Hatyai Village (GPS Map + Party Hub)'
            : nextPhase === 'finale'
              ? 'Previewing MIDNIGHT FINALE (Survivor Pass PNG)'
              : 'Switched back to Phase 1: PRE-EVENT Mode';
        this.showToast(msg);
      });
    });

    document.getElementById('btn-open-org-debug')?.addEventListener('click', () => {
      if (this.state.role !== 'organizer') return;
      sfx.playTap();
      this.showOrganizerDebugModal = true;
      this.render();
    });

    document.getElementById('btn-profile-open-debug')?.addEventListener('click', () => {
      if (this.state.role !== 'organizer') return;
      sfx.playTap();
      this.showProfileModal = false;
      this.showOrganizerDebugModal = true;
      this.render();
    });

    // Modals
    document.getElementById('btn-close-modal')?.addEventListener('click', () => {
      sfx.playTap();
      this.showPosterModal = false;
      this.showProfileModal = false;
      this.showOrganizerDebugModal = false;
      this.showTeaModal = false;
      this.render();
    });
    document.getElementById('modal-backdrop')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) {
        this.showPosterModal = false;
        this.showProfileModal = false;
        this.showOrganizerDebugModal = false;
        this.showTeaModal = false;
        this.render();
      }
    });

    if (this.showTeaModal) {
      const amountInp = document.getElementById('input-tea-amount') as HTMLInputElement | null;
      document.querySelectorAll<HTMLButtonElement>('[data-tea-preset]').forEach((btn) => {
        btn.addEventListener('click', () => {
          sfx.playTap();
          const val = btn.dataset.teaPreset;
          this.teaAmountInput = val === 'any' || !val ? '' : val;
          if (amountInp) amountInp.value = this.teaAmountInput;
          void this.refreshTeaQrCanvas();
        });
      });

      amountInp?.addEventListener('input', () => {
        this.teaAmountInput = amountInp.value;
        void this.refreshTeaQrCanvas();
      });

      const copyBtn = document.getElementById('btn-copy-promptpay') as HTMLButtonElement | null;
      copyBtn?.addEventListener('click', async () => {
        sfx.playTap();
        const ok = await copyToClipboard(PROMPTPAY_ID);
        if (copyBtn) {
          copyBtn.textContent = ok
            ? `คัดลอกเบอร์พร้อมเพย์แล้ว ✓ (${PROMPTPAY_ID})`
            : `เบอร์พร้อมเพย์: ${PROMPTPAY_ID}`;
          window.setTimeout(() => {
            const latest = document.getElementById('btn-copy-promptpay');
            if (latest) {
              latest.textContent = `คัดลอกเบอร์พร้อมเพย์ (${PROMPTPAY_ID})`;
            }
          }, 2200);
        }
        this.showToast(
          ok
            ? `คัดลอกเบอร์พร้อมเพย์ ${PROMPTPAY_ID} เรียบร้อยแล้ว!`
            : `พร้อมเพย์: ${PROMPTPAY_ID}`
        );
      });

      void this.refreshTeaQrCanvas();
    }

    document.getElementById('btn-save-nick')?.addEventListener('click', () => {
      const inp = document.getElementById('input-edit-nick') as HTMLInputElement | null;
      const val = (inp?.value || '').trim().slice(0, 14);
      if (val) {
        this.state.nickname = val;
        this.persist();
        sfx.playEquip();
        this.showProfileModal = false;
        this.render();
        this.showToast(`Tag updated to ${val}`);
      }
    });
    document.getElementById('btn-lock-gate')?.addEventListener('click', () => {
      sfx.playTap();
      this.state.unlocked = false;
      this.showProfileModal = false;
      this.showOrganizerDebugModal = false;
      this.showTeaModal = false;
      this.gateCodeInput = this.state.wristbandCode;
      this.persist();
      this.render();
    });
    document.getElementById('btn-reset-save')?.addEventListener('click', () => {
      sfx.playError();
      this.squadNet.leaveRoom();
      this.squadNet.setSoloSim(false);
      this.state = createDefaultState();
      this.showProfileModal = false;
      this.showOrganizerDebugModal = false;
      this.showTeaModal = false;
      this.gateCodeInput = '';
      this.gateNicknameInput = 'HY27 FAN';
      this.auditionLastResult = null;
      this.auditionRewardSummary = '';
      this.duelPhase = 'ready';
      this.duelWinner = 'none';
      this.squadUnreadCount = 0;
      this.squadJoinInput = '';
      this.newsDraftTitle = '';
      this.newsDraftBody = '';
      this.persist();
      this.render();
      this.showToast('Local companion progress reset.');
    });

    // Organizer Debug Modal Handlers
    document.getElementById('dbg-add-level')?.addEventListener('click', () => {
      const needed = expRequiredForLevel(this.state.level) - this.state.exp;
      this.applyRewards(Math.max(10, needed), 0, 0);
      this.render();
    });
    document.getElementById('dbg-add-coins')?.addEventListener('click', () => {
      sfx.playCoin();
      this.state.coins += 200;
      this.persist();
      this.render();
      this.showToast('[DEBUG] +200 Festival Coins added.');
    });
    document.getElementById('dbg-add-hype')?.addEventListener('click', () => {
      sfx.playCoin();
      this.state.hypePoints += 150;
      this.persist();
      this.render();
      this.showToast('[DEBUG] +150 Hype Points added.');
    });
    document.getElementById('dbg-clear-cd')?.addEventListener('click', () => {
      sfx.playUnlock();
      this.state.lastCheckInDate = '';
      this.state.checkInCooldownUntil = 0;
      this.state.pollCooldowns = {};
      this.state.posterShareCooldownUntil = 0;
      this.persist();
      this.render();
      this.showToast('[DEBUG] All quest & poll cooldowns cleared.');
    });
    document.getElementById('dbg-equip-crew')?.addEventListener('click', () => {
      sfx.playEquip();
      if (!this.state.ownedItems.includes('top_backstage_crew')) {
        this.state.ownedItems.push('top_backstage_crew');
      }
      this.state.loadout.top = 'top_backstage_crew';
      this.persist();
      this.render();
      this.showToast('Equipped Backstage Black Crew Tee!');
    });
    document.getElementById('dbg-gen-ticket')?.addEventListener('click', () => {
      sfx.playTap();
      this.generatedTicketSample = generateValidAttendeeCode();
      this.render();
      this.showToast(`Generated valid attendee code: ${this.generatedTicketSample}`);
    });
  }

  private mountActivePhaseView() {
    if (this.state.simPhase === 'pre') {
      if (this.state.activeTab === 'camp') this.mountCampView();
      else if (this.state.activeTab === 'lookbook') this.mountLookbookView();
      else if (this.state.activeTab === 'quests') this.mountQuestsView();
      else if (this.state.activeTab === 'news') this.mountNewsView();
      else this.mountDuelView();
    } else if (this.state.simPhase === 'live') {
      this.mountLivePhaseView();
    } else {
      this.mountFinalePhaseView();
    }
  }

  private mountCampView() {
    const canvas = document.getElementById('camp-canvas') as HTMLCanvasElement | null;
    if (canvas) {
      this.campController = new CampSceneController(
        canvas,
        () => this.state.loadout,
        (status) => {
          this.campStatus = status;
          const chip = document.getElementById('camp-status-chip');
          if (chip) chip.textContent = status;
        }
      );
      this.campController.start();

      canvas.addEventListener('pointerdown', (e) => {
        sfx.playTap();
        this.campController?.handleCanvasTap(e.clientX, e.clientY);
      });
    }

    document.querySelectorAll<HTMLButtonElement>('[data-camp-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.campAction as 'vibe' | 'jam' | 'hype';
        sfx.playEquip();
        this.campController?.triggerAction(act);
      });
    });

    document.getElementById('btn-view-poster')?.addEventListener('click', () => {
      sfx.playTap();
      this.showPosterModal = true;
      this.render();
    });
  }

  private mountLookbookView() {
    const canvas = document.getElementById('lookbook-canvas') as HTMLCanvasElement | null;
    if (canvas) {
      const startTs = performance.now();
      const loop = (now: number) => {
        drawLookbookPreview(canvas, this.state.loadout, (now - startTs) / 1000);
        this.secondaryRafId = requestAnimationFrame(loop);
      };
      this.secondaryRafId = requestAnimationFrame(loop);
    }

    document.querySelectorAll<HTMLButtonElement>('[data-look-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.playTap();
        this.lookbookCategory = btn.dataset.lookCat as OutfitCategory;
        this.render();
      });
    });

    document.querySelectorAll<HTMLButtonElement>('[data-skin-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.playTap();
        this.state.loadout.skinTone = Number(btn.dataset.skinIdx || '0');
        this.persist();
        this.render();
      });
    });

    document.querySelectorAll<HTMLButtonElement>('[data-hair-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.playTap();
        this.state.loadout.hairStyle = Number(btn.dataset.hairIdx || '0');
        this.persist();
        this.render();
      });
    });

    document.getElementById('btn-randomize-fit')?.addEventListener('click', () => {
      sfx.playEquip();
      const pick = (cat: OutfitCategory) => {
        const pool = OUTFIT_CATALOG.filter((i) => {
          if (i.category !== cat) return false;
          if (i.exclusiveRole) {
            return (
              this.state.role === 'organizer' ||
              (i.exclusiveRole === 'crew' && this.state.role === 'crew')
            );
          }
          return (
            this.state.role === 'organizer' ||
            this.state.ownedItems.includes(i.id) ||
            i.unlockLevel <= this.state.level ||
            cat === 'badge'
          );
        });
        return pool[Math.floor(Math.random() * pool.length)]?.id;
      };
      this.state.loadout.top = pick('top') ?? this.state.loadout.top;
      this.state.loadout.hat = pick('hat') ?? this.state.loadout.hat;
      this.state.loadout.eyewear = pick('eyewear') ?? this.state.loadout.eyewear;
      this.state.loadout.bottom = pick('bottom') ?? this.state.loadout.bottom;
      this.state.loadout.badge = (pick('badge') as ArtistId) ?? this.state.loadout.badge;
      this.persist();
      this.render();
      this.showToast('Shuffled your streetwear fit!');
    });

    document.querySelectorAll<HTMLButtonElement>('[data-outfit-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.outfitId;
        const item = OUTFIT_CATALOG.find((i) => i.id === id);
        if (!item) return;

        const isExclusive = Boolean(item.exclusiveRole);
        const hasExclusiveAccess =
          this.state.role === 'organizer' ||
          (item.exclusiveRole === 'crew' && this.state.role === 'crew');
        const owned = isExclusive
          ? hasExclusiveAccess
          : this.state.role === 'organizer' ||
            this.state.ownedItems.includes(item.id) ||
            item.unlockLevel <= this.state.level ||
            item.category === 'badge';

        if (!owned) {
          if (isExclusive) {
            sfx.playError();
            this.showToast('Exclusive to [ORGANIZER] (BOSS-2027) & [STAFF CREW] passes.');
            return;
          }
          if (this.state.coins >= item.coinPrice) {
            this.state.coins -= item.coinPrice;
            this.state.ownedItems.push(item.id);
            sfx.playUnlock();
            this.equipItem(item.category, item.id);
            this.persist();
            this.render();
            this.showToast(`Unlocked & equipped ${item.name}!`);
          } else {
            sfx.playError();
            this.showToast(
              `Need LV.${item.unlockLevel} or ${item.coinPrice} Coins (you have ${this.state.coins}).`
            );
          }
          return;
        }

        sfx.playEquip();
        this.equipItem(item.category, item.id);
        this.persist();
        this.render();
      });
    });
  }

  private equipItem(category: OutfitCategory, id: string) {
    if (category === 'top') this.state.loadout.top = id;
    else if (category === 'hat') this.state.loadout.hat = id;
    else if (category === 'eyewear') this.state.loadout.eyewear = id;
    else if (category === 'bottom') this.state.loadout.bottom = id;
    else if (category === 'badge') this.state.loadout.badge = id as ArtistId;
  }

  private mountQuestsView() {
    // Daily check-in
    document.getElementById('btn-daily-checkin')?.addEventListener('click', () => {
      const now = Date.now();
      const today = getTodayKey();
      if (this.state.lastCheckInDate === today && this.state.checkInCooldownUntil > now) {
        sfx.playError();
        return;
      }
      const isConsecutiveDay = this.state.lastCheckInDate === getYesterdayKey();
      this.state.lastCheckInDate = today;
      this.state.checkInStreak = isConsecutiveDay ? this.state.checkInStreak + 1 : 1;
      // Lock until midnight local time (anti-spam daily guard)
      const tomorrow = new Date();
      tomorrow.setHours(24, 0, 0, 0);
      this.state.checkInCooldownUntil = tomorrow.getTime();
      sfx.playCoin();
      this.applyRewards(40, 30, 20, `Day ${this.state.checkInStreak} Check-In Complete! +40 EXP · +30 Coins`);
      this.render();
    });

    // Hype poll votes
    document.querySelectorAll<HTMLButtonElement>('[data-vote-poll]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pollId = btn.dataset.votePoll ?? '';
        const optId = btn.dataset.voteOpt ?? '';
        const poll = HYPE_POLLS.find((p) => p.id === pollId);
        if (!poll) return;

        const now = Date.now();
        if ((this.state.pollCooldowns[pollId] ?? 0) > now) {
          sfx.playError();
          return;
        }

        if (!this.state.pollVotes[pollId]) this.state.pollVotes[pollId] = {};
        this.state.pollVotes[pollId][optId] = (this.state.pollVotes[pollId][optId] ?? 0) + 1;
        this.state.pollCooldowns[pollId] = now + poll.cooldownSec * 1000;
        this.state.votesCast += 1;

        const pickedOpt = poll.options.find((o) => o.id === optId);
        sfx.playCoin();
        this.applyRewards(
          poll.rewardExp,
          poll.rewardCoins,
          15,
          `Voted ${pickedOpt?.label ?? ''}! +${poll.rewardExp} EXP · +${poll.rewardCoins} Coins`
        );
        this.render();
      });
    });

    // Poster share task
    document.getElementById('btn-share-poster')?.addEventListener('click', async () => {
      const now = Date.now();
      if (this.state.posterShareCooldownUntil > now) {
        sfx.playError();
        return;
      }
      const artist = getArtistById(this.state.loadout.badge);
      const inviteText = `See you on KACK @ HATYAI VILLAGE on 13 FEB 2027 (16:00–23:59 GMT+7)! Lineup: ${EVENT_INFO.headliners} • ${EVENT_INFO.subLineup}. I'm repping ${artist.name} (${this.state.wristbandCode}). Tickets: ${EVENT_INFO.ticketDisplay}`;
      await copyToClipboard(inviteText);
      this.state.posterShares += 1;
      this.state.posterShareCooldownUntil = now + 60 * 1000;
      sfx.playUnlock();
      this.applyRewards(35, 25, 20, 'Poster hype invite copied! +35 EXP · +25 Coins');
      this.render();
    });

    // Milestone claims
    document.querySelectorAll<HTMLButtonElement>('[data-claim-ms]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.claimMs ?? '';
        const mq = MILESTONE_QUESTS.find((m) => m.id === id);
        if (!mq || this.state.claimedMilestones.includes(id)) return;
        if (getMilestoneProgress(this.state, mq.metric) < mq.target) return;

        this.state.claimedMilestones.push(id);
        sfx.playLevelUp();
        this.applyRewards(
          mq.rewardExp,
          mq.rewardCoins,
          30,
          `Milestone "${mq.title}" claimed! +${mq.rewardExp} EXP · +${mq.rewardCoins} Coins`
        );
        this.render();
      });
    });
  }

  private mountDuelView() {
    // Bind Games sub-mode switcher (SHAKE DUEL vs BEAT AUDITION)
    document.querySelectorAll<HTMLButtonElement>('[data-games-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.gamesMode as 'duel' | 'audition';
        if (mode && mode !== this.gamesSubMode) {
          sfx.playNav();
          this.gamesSubMode = mode;
          this.duelPhase = 'ready';
          this.render();
        }
      });
    });

    if (this.gamesSubMode === 'audition') {
      this.mountAuditionView();
      return;
    }

    const canvas = document.getElementById('duel-canvas') as HTMLCanvasElement | null;
    let lastTs = performance.now();
    const startTs = lastTs;

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      if (this.duelPhase === 'fighting') {
        this.duelTimeLeft = Math.max(0, this.duelTimeLeft - dt);

        // Opponent deterministic-plus-burst hype rate
        const burst = Math.sin((now - startTs) * 0.008) > 0.55 ? 1.35 : 0.92;
        const enemyGain = (this.selectedOpponent.powerRating / 10) * burst * dt;
        this.duelEnemyPower += enemyGain;

        // Combo decay
        if (now - this.duelLastTapAt > 750) {
          this.duelCombo = 0;
        }
        this.duelShakeIntensity = Math.max(0, this.duelShakeIntensity - dt * 4.5);
        this.duelFlashAlpha = Math.max(0, this.duelFlashAlpha - dt * 3.8);

        // Update live DOM counters without full re-render
        const timerEl = document.getElementById('duel-timer-chip');
        if (timerEl) timerEl.textContent = `${this.duelTimeLeft.toFixed(1)}S`;
        const pEl = document.getElementById('duel-p-score');
        if (pEl) pEl.textContent = String(Math.round(this.duelPlayerPower));
        const eEl = document.getElementById('duel-e-score');
        if (eEl) eEl.textContent = String(Math.round(this.duelEnemyPower));
        const cEl = document.getElementById('duel-combo-readout');
        if (cEl) cEl.textContent = `COMBO ×${Math.max(1, this.duelCombo)}`;
        const meterEl = document.getElementById('duel-meter-fill');
        const tot = this.duelPlayerPower + this.duelEnemyPower;
        if (meterEl && tot > 0) {
          meterEl.style.width = `${Math.round((this.duelPlayerPower / tot) * 100)}%`;
        }

        if (this.duelTimeLeft <= 0) {
          this.finishDuel();
          return;
        }
      }

      if (canvas) {
        drawDuelArena(canvas, this.state.loadout, this.selectedOpponent, {
          running: this.duelPhase === 'fighting',
          playerPower: this.duelPlayerPower,
          enemyPower: this.duelEnemyPower,
          shakeIntensity: this.duelShakeIntensity,
          flashAlpha: this.duelFlashAlpha,
          timeSec: (now - startTs) / 1000,
          winner: this.duelWinner,
        });
      }

      this.secondaryRafId = requestAnimationFrame(loop);
    };
    this.secondaryRafId = requestAnimationFrame(loop);

    document.getElementById('btn-duel-start')?.addEventListener('click', () => {
      this.startDuel();
    });

    const mashBtn = document.getElementById('btn-duel-mash');
    mashBtn?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.registerDuelStrike(1.0);
      mashBtn.classList.add('hit');
      window.setTimeout(() => mashBtn.classList.remove('hit'), 70);
    });

    // Keyboard spacebar support during duel
    this.boundKeyHandler = (e: KeyboardEvent) => {
      if (
        this.showPosterModal ||
        this.showProfileModal ||
        this.showOrganizerDebugModal ||
        this.showTeaModal
      ) {
        return;
      }
      if (this.duelPhase === 'fighting' && (e.code === 'Space' || e.code === 'Enter')) {
        e.preventDefault();
        this.registerDuelStrike(1.0);
      }
    };
    window.addEventListener('keydown', this.boundKeyHandler);

    // Motion shake listener
    if (this.motionEnabled) {
      this.attachMotionListener();
    }

    document.getElementById('btn-enable-motion')?.addEventListener('click', async () => {
      sfx.playTap();
      const dm = DeviceMotionEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (typeof dm !== 'undefined' && typeof dm.requestPermission === 'function') {
        try {
          const perm = await dm.requestPermission();
          if (perm === 'granted') {
            this.motionEnabled = true;
            this.attachMotionListener();
            this.render();
            this.showToast('Phone shake sensor activated!');
          } else {
            this.showToast('Motion permission denied — tap pad still works at full speed!');
          }
        } catch {
          this.showToast('Motion sensor unavailable — use rapid tap or Spacebar!');
        }
      } else {
        this.motionEnabled = true;
        this.attachMotionListener();
        this.render();
        this.showToast('Shake sensor listening! Shake phone or tap fast during duel.');
      }
    });

    // Bot picker
    document.querySelectorAll<HTMLButtonElement>('[data-pick-bot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const bot = AI_DUEL_BOTS.find((b) => b.id === btn.dataset.pickBot);
        if (bot) {
          sfx.playTap();
          this.selectedOpponent = bot;
          this.duelPhase = 'ready';
          this.duelWinner = 'none';
          this.render();
        }
      });
    });

    // Copy own fighter share code
    document.getElementById('btn-copy-fighter')?.addEventListener('click', async () => {
      const code = generateFighterCode(this.state);
      await copyToClipboard(code);
      sfx.playCoin();
      this.showToast(`Fighter Code ${code} copied!`);
    });

    // Load rival share code
    const rivalInp = document.getElementById('input-rival-code') as HTMLInputElement | null;
    rivalInp?.addEventListener('input', () => {
      this.rivalCodeInput = rivalInp.value;
    });
    document.getElementById('btn-load-rival')?.addEventListener('click', () => {
      const raw = rivalInp?.value ?? this.rivalCodeInput;
      const parsed = parseFighterCode(raw);
      if (!parsed) {
        sfx.playError();
        this.showToast('Invalid code format. Try e.g. HYF-L04-YNT-2110-5550');
        return;
      }
      sfx.playUnlock();
      this.selectedOpponent = parsed;
      this.duelPhase = 'ready';
      this.duelWinner = 'none';
      this.render();
      this.showToast(`Loaded ${parsed.name} (LV.${parsed.level}) into the arena!`);
    });
  }

  private attachMotionListener() {
    if (this.boundMotionHandler) {
      window.removeEventListener('devicemotion', this.boundMotionHandler);
    }
    this.boundMotionHandler = (e: DeviceMotionEvent) => {
      if (this.duelPhase !== 'fighting') return;
      const acc = e.accelerationIncludingGravity || e.acceleration;
      if (!acc) return;
      const mag = Math.hypot(acc.x ?? 0, acc.y ?? 0, acc.z ?? 0);
      const now = performance.now();
      if (mag > 18 && now - this.lastShakeAt > 110) {
        this.lastShakeAt = now;
        this.registerDuelStrike(1.45);
      }
    };
    window.addEventListener('devicemotion', this.boundMotionHandler);
  }

  private startDuel() {
    this.duelPhase = 'fighting';
    this.duelTimeLeft = 10.0;
    this.duelPlayerPower = 5;
    this.duelEnemyPower = 5;
    this.duelCombo = 0;
    this.duelWinner = 'none';
    this.duelShakeIntensity = 0.6;
    this.duelFlashAlpha = 0.3;
    sfx.playCountdown(true);
    this.render();
  }

  private registerDuelStrike(inputWeight: number) {
    if (this.duelPhase !== 'fighting') return;
    const now = performance.now();
    this.duelCombo = now - this.duelLastTapAt < 650 ? Math.min(25, this.duelCombo + 1) : 1;
    this.duelLastTapAt = now;

    const levelBoost = 1 + (this.state.level - 1) * 0.14;
    const comboBoost = 1 + Math.min(0.45, this.duelCombo * 0.025);
    const gain = 2.1 * inputWeight * levelBoost * comboBoost;

    this.duelPlayerPower += gain;
    this.duelShakeIntensity = Math.min(1.5, this.duelShakeIntensity + 0.45);
    this.duelFlashAlpha = 0.18;
    sfx.playDuelHit(this.duelCombo);
  }

  private finishDuel() {
    const won = this.duelPlayerPower >= this.duelEnemyPower;
    this.duelPhase = 'result';
    this.duelWinner = won ? 'player' : 'enemy';

    if (won) {
      const hypeReward = 35 + this.selectedOpponent.level * 10;
      const expReward = 35 + this.selectedOpponent.level * 6;
      const coinReward = 25 + this.selectedOpponent.level * 5;
      this.state.duelWins += 1;
      this.duelRewardSummary = `Final ${Math.round(this.duelPlayerPower)} vs ${Math.round(this.duelEnemyPower)} · +${hypeReward} Hype Pts · +${expReward} EXP · +${coinReward} Coins`;
      sfx.playVictory();
      this.applyRewards(expReward, coinReward, hypeReward);
    } else {
      const expReward = 15;
      const coinReward = 10;
      const hypeReward = 10;
      this.state.duelLosses += 1;
      this.duelRewardSummary = `Final ${Math.round(this.duelPlayerPower)} vs ${Math.round(this.duelEnemyPower)} · +${hypeReward} Hype Pts · +${expReward} EXP · +${coinReward} Coins`;
      sfx.playDefeat();
      this.applyRewards(expReward, coinReward, hypeReward);
    }

    this.render();
  }

  private mountAuditionView() {
    const canvas = document.getElementById('audition-canvas') as HTMLCanvasElement | null;
    const track = this.getSelectedAuditionTrack();

    const patchAuditionHud = (hud: AuditionHudState) => {
      this.auditionHudRunning = hud.running;
      const timerEl = document.getElementById('audition-timer-chip');
      if (timerEl) timerEl.textContent = `${hud.timeLeft.toFixed(1)}S`;
      const scoreEl = document.getElementById('audition-score-val');
      if (scoreEl) scoreEl.textContent = String(hud.score);
      const comboEl = document.getElementById('audition-combo-val');
      if (comboEl) comboEl.textContent = `COMBO ×${hud.combo}`;
      const gradeEl = document.getElementById('audition-grade-val');
      if (gradeEl) gradeEl.textContent = hud.lastGrade || (hud.running ? 'ON BEAT' : 'READY');

      const beatBtn = document.getElementById('btn-audition-beat');
      const beatLabel = document.getElementById('audition-beat-label');
      if (beatBtn) {
        beatBtn.classList.toggle('ready-bonus', hud.running && hud.arrowsCompleted);
      }
      if (beatLabel) {
        beatLabel.textContent =
          hud.running && hud.arrowsCompleted
            ? 'READY ×2! กด BEAT เลย!'
            : 'BEAT! · กดให้ตรงจังหวะ';
      }

      const startBtn = document.getElementById('btn-audition-start') as HTMLButtonElement | null;
      if (startBtn) {
        startBtn.textContent = hud.running
          ? 'กำลังเต้นตามจังหวะ... (กดเพื่อเริ่มใหม่)'
          : this.auditionLastResult
            ? 'เล่นรอบใหม่อีกครั้ง (PLAY AGAIN)'
            : 'เริ่มเต้นตามจังหวะ (START BEAT)';
      }
    };

    if (canvas) {
      this.auditionController = new BeatAuditionController(
        canvas,
        () => this.state.loadout,
        track,
        patchAuditionHud,
        (result) => this.finishAuditionRound(result)
      );
      this.auditionController.startPreviewLoop();
    }

    const clearStaleAuditionResult = () => {
      this.auditionLastResult = null;
      this.auditionRewardSummary = '';
      document.getElementById('audition-result-box')?.remove();
    };

    document.getElementById('btn-audition-start')?.addEventListener('click', () => {
      clearStaleAuditionResult();
      this.auditionController?.startRound();
    });

    document.querySelectorAll<HTMLButtonElement>('[data-aud-arrow]').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const dir = btn.dataset.audArrow as ArrowDir;
        if (!this.auditionController?.isRunning()) {
          clearStaleAuditionResult();
          this.auditionController?.startRound();
        }
        this.auditionController?.handleArrowInput(dir);
        btn.classList.add('hit');
        window.setTimeout(() => btn.classList.remove('hit'), 80);
      });
    });

    const beatPad = document.getElementById('btn-audition-beat');
    beatPad?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (!this.auditionController?.isRunning()) {
        clearStaleAuditionResult();
        this.auditionController?.startRound();
        return;
      }
      this.auditionController.handleBeatHit();
      beatPad.classList.add('hit');
      window.setTimeout(() => beatPad.classList.remove('hit'), 80);
    });

    // Keyboard controls: Arrow keys / WASD + Spacebar
    this.boundKeyHandler = (e: KeyboardEvent) => {
      if (
        this.showPosterModal ||
        this.showProfileModal ||
        this.showOrganizerDebugModal ||
        this.showTeaModal
      ) {
        return;
      }
      if (this.gamesSubMode !== 'audition' || this.state.activeTab !== 'duel') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      const keyMap: Record<string, ArrowDir> = {
        ArrowLeft: 'left',
        KeyA: 'left',
        ArrowUp: 'up',
        KeyW: 'up',
        ArrowDown: 'down',
        KeyS: 'down',
        ArrowRight: 'right',
        KeyD: 'right',
      };
      if (keyMap[e.code]) {
        e.preventDefault();
        if (!this.auditionController?.isRunning()) return;
        this.auditionController.handleArrowInput(keyMap[e.code]);
      } else if (e.code === 'Space') {
        e.preventDefault();
        if (!this.auditionController?.isRunning()) {
          clearStaleAuditionResult();
          this.auditionController?.startRound();
        } else {
          this.auditionController.handleBeatHit();
        }
      }
    };
    window.addEventListener('keydown', this.boundKeyHandler);

    // Song slot picker
    document.querySelectorAll<HTMLButtonElement>('[data-pick-track]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.auditionHudRunning) {
          this.showToast('รอจบรอบปัจจุบันก่อนเปลี่ยนเพลงนะครับ');
          return;
        }
        const id = btn.dataset.pickTrack;
        if (id && id !== this.selectedAuditionTrackId) {
          sfx.playTap();
          this.selectedAuditionTrackId = id;
          this.auditionLastResult = null;
          this.render();
        }
      });
    });
  }

  private finishAuditionRound(result: AuditionResult) {
    this.auditionLastResult = result;
    this.state.auditionPlays += 1;
    const isNewBest = result.score > this.state.auditionBestScore;
    if (isNewBest) {
      this.state.auditionBestScore = result.score;
    }

    const coinReward =
      result.rank === 'S' ? 45 : result.rank === 'A' ? 32 : result.rank === 'B' ? 22 : 12;
    const expReward =
      result.rank === 'S' ? 50 : result.rank === 'A' ? 36 : result.rank === 'B' ? 24 : 15;
    const hypeReward =
      result.rank === 'S' ? 40 : result.rank === 'A' ? 28 : result.rank === 'B' ? 18 : 10;

    this.auditionRewardSummary = `${isNewBest ? 'NEW BEST! · ' : ''}+${coinReward} Coins · +${expReward} EXP · +${hypeReward} Hype Pts`;
    this.applyRewards(expReward, coinReward, hypeReward);
    this.render();
  }

  private mountNewsView() {
    document.querySelectorAll<HTMLButtonElement>('[data-news-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sub = btn.dataset.newsSub as 'announcements' | 'direct';
        if (sub && sub !== this.newsSubTab) {
          sfx.playNav();
          this.newsSubTab = sub;
          this.render();
        }
      });
    });

    if (this.newsSubTab === 'announcements') {
      document.querySelectorAll<HTMLButtonElement>('[data-news-cat]').forEach((btn) => {
        btn.addEventListener('click', () => {
          sfx.playTap();
          this.newsCategoryFilter = (btn.dataset.newsCat as 'ALL' | AnnouncementCategory) || 'ALL';
          this.render();
        });
      });

      const titleInp = document.getElementById('input-news-title') as HTMLInputElement | null;
      const bodyInp = document.getElementById('input-news-body') as HTMLTextAreaElement | null;
      const catSel = document.getElementById('select-news-cat') as HTMLSelectElement | null;
      const pinChk = document.getElementById('chk-news-pin') as HTMLInputElement | null;

      titleInp?.addEventListener('input', () => {
        this.newsDraftTitle = titleInp.value;
      });
      bodyInp?.addEventListener('input', () => {
        this.newsDraftBody = bodyInp.value;
      });
      catSel?.addEventListener('change', () => {
        this.newsDraftCategory = (catSel.value as AnnouncementCategory) || 'UPDATE';
      });
      pinChk?.addEventListener('change', () => {
        this.newsDraftPinned = pinChk.checked;
      });

      document.getElementById('news-compose-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const title = (titleInp?.value ?? this.newsDraftTitle).trim();
        const body = (bodyInp?.value ?? this.newsDraftBody).trim();
        if (!title || !body) {
          sfx.playError();
          this.showToast('กรุณากรอกหัวข้อและรายละเอียดประกาศให้ครบครับ');
          return;
        }
        this.state.announcements.unshift({
          id: `ann_custom_${Date.now()}`,
          title,
          body,
          category: (catSel?.value as AnnouncementCategory) || this.newsDraftCategory,
          authorName: this.state.nickname,
          authorRole: this.state.role,
          createdAt: Date.now(),
          likes: 1,
          pinned: Boolean(pinChk?.checked),
          isCustom: true,
        });
        this.newsDraftTitle = '';
        this.newsDraftBody = '';
        this.newsDraftPinned = false;
        sfx.playUnlock();
        this.persist();
        this.render();
        this.showToast('เผยแพร่ประกาศจากผู้จัดงานเรียบร้อยแล้ว!');
      });

      document.querySelectorAll<HTMLButtonElement>('[data-like-news]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.likeNews;
          const post = this.state.announcements.find((a) => a.id === id);
          if (!post || !id) return;
          const idx = this.state.likedAnnouncementIds.indexOf(id);
          if (idx >= 0) {
            this.state.likedAnnouncementIds.splice(idx, 1);
            post.likes = Math.max(0, post.likes - 1);
            sfx.playTap();
          } else {
            this.state.likedAnnouncementIds.push(id);
            post.likes += 1;
            sfx.playCoin();
          }
          this.persist();
          this.render();
        });
      });

      document.querySelectorAll<HTMLButtonElement>('[data-del-news]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.delNews;
          if (!id) return;
          this.state.announcements = this.state.announcements.filter((a) => a.id !== id);
          sfx.playNav();
          this.persist();
          this.render();
          this.showToast('ลบประกาศเรียบร้อยแล้ว');
        });
      });
      return;
    }

    // Direct-to-Organizer Chat Room bindings
    const feed = document.getElementById('org-chat-feed');
    if (feed) feed.scrollTop = feed.scrollHeight;

    const chatInput = document.getElementById('input-org-chat') as HTMLInputElement | null;
    document.querySelectorAll<HTMLButtonElement>('[data-org-topic]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const topic = ORGANIZER_DIRECT_TOPICS.find((t) => t.id === btn.dataset.orgTopic);
        if (!topic) return;
        sfx.playTap();
        this.activeDirectTopic = topic.label;
        if (chatInput) {
          chatInput.value = topic.text;
          chatInput.focus();
        }
        document.querySelectorAll<HTMLButtonElement>('[data-org-topic]').forEach((b) => {
          b.classList.toggle('quick-org-chip-ping', b.dataset.orgTopic === topic.id);
        });
      });
    });

    document.getElementById('org-chat-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = (chatInput?.value || '').trim();
      if (!text) return;
      const isOfficial = this.state.role === 'organizer' || this.state.role === 'crew';
      this.state.organizerChat.push({
        id: `org_msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        senderName: this.state.nickname,
        senderRole: this.state.role,
        text,
        topic: this.activeDirectTopic || (isOfficial ? 'OFFICIAL REPLY' : 'DIRECT INQUIRY'),
        timestamp: Date.now(),
        isOfficial,
      });
      if (this.state.organizerChat.length > 80) {
        this.state.organizerChat = this.state.organizerChat.slice(-80);
      }
      this.activeDirectTopic = '';
      sfx.playChatPop();
      this.persist();
      this.render();
      this.showToast(
        isOfficial ? 'ส่งข้อความตอบกลับในฐานะผู้จัดงานแล้ว!' : 'ส่งข้อความถึงทีมผู้จัดงานเรียบร้อยแล้ว!'
      );
    });

    document.getElementById('btn-clear-org-chat')?.addEventListener('click', () => {
      if (this.state.role !== 'organizer') return;
      sfx.playNav();
      this.state.organizerChat = DEFAULT_ORGANIZER_CHAT.map((m) => ({ ...m }));
      this.persist();
      this.render();
      this.showToast('รีเซ็ตข้อความห้องพูดคุยกับผู้จัดงานแล้ว');
    });
  }

  private movePlayerToLiveZone(zoneId: string, silent = false) {
    const zone = LIVE_MAP_ZONES.find((z) => z.id === zoneId);
    if (!zone) return;
    const changed = this.state.liveZoneId !== zone.id;
    this.state.liveZoneId = zone.id;
    if (changed && !silent) {
      sfx.playNav();
    }
    this.persist();
    this.patchLiveZoneDom();
  }

  private patchLiveZoneDom() {
    const activeZone =
      LIVE_MAP_ZONES.find((z) => z.id === this.state.liveZoneId) ?? LIVE_MAP_ZONES[0];
    const hud = document.getElementById('live-map-zone-hud');
    if (hud) hud.textContent = activeZone.shortName;

    const titleEl = document.getElementById('live-zone-title');
    if (titleEl) {
      titleEl.textContent = activeZone.name;
      titleEl.style.color = activeZone.color;
    }
    const descEl = document.getElementById('live-zone-desc');
    if (descEl) descEl.textContent = activeZone.description;

    const crowdEl = document.getElementById('live-zone-crowd');
    if (crowdEl) crowdEl.textContent = activeZone.crowd;

    document.querySelectorAll<HTMLButtonElement>('[data-live-zone]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.liveZone === activeZone.id);
    });
  }

  private patchLiveSquadDom() {
    // 1. Patch Squad Room Bar (preserve input focus only while idle offline with no error)
    const roomBar = document.getElementById('squad-room-bar');
    const activeEl = document.activeElement;
    const isTypingJoinCode = activeEl instanceof HTMLInputElement && activeEl.id === 'input-squad-code';
    const shouldPreserveJoinInput =
      isTypingJoinCode &&
      this.squadSnapshot.status === 'offline' &&
      !this.squadSnapshot.error;
    if (roomBar && !shouldPreserveJoinInput) {
      roomBar.innerHTML = this.buildSquadRoomBarInnerHtml();
      this.bindSquadRoomEvents();
    }

    // 2. Patch Squad Chat feed & badge (never touches chat input focus!)
    const feed = document.getElementById('squad-chat-feed');
    if (feed) {
      const wasNearBottom =
        feed.scrollHeight - feed.scrollTop - feed.clientHeight < 64;
      feed.innerHTML = this.buildSquadChatFeedHtml();
      if (wasNearBottom) {
        feed.scrollTop = feed.scrollHeight;
      }
    }

    const countPill = document.getElementById('squad-chat-count-pill');
    if (countPill) {
      countPill.textContent =
        this.squadUnreadCount > 0 && this.squadChatCollapsed
          ? `${this.squadUnreadCount} NEW`
          : `${this.squadSnapshot.messages.length} MSGS`;
    }

    // 3. Patch Squad Roster
    const roster = document.getElementById('squad-roster-card');
    if (roster) {
      roster.innerHTML = this.buildSquadRosterInnerHtml();
      this.bindSquadRosterEvents();
    }
  }

  private bindSquadRoomEvents() {
    const codeInput = document.getElementById('input-squad-code') as HTMLInputElement | null;
    codeInput?.addEventListener('input', () => {
      const clean = sanitizeSquadCode(codeInput.value);
      codeInput.value = clean;
      this.squadJoinInput = clean;
    });
    codeInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        codeInput.blur();
        void this.squadNet.joinRoom(this.squadJoinInput);
      }
    });

    document.getElementById('btn-create-squad')?.addEventListener('click', () => {
      sfx.playTap();
      codeInput?.blur();
      void this.squadNet.createRoom();
    });

    document.getElementById('btn-join-squad')?.addEventListener('click', () => {
      sfx.playTap();
      const val = codeInput?.value ?? this.squadJoinInput;
      this.squadJoinInput = sanitizeSquadCode(val);
      codeInput?.blur();
      void this.squadNet.joinRoom(this.squadJoinInput);
    });

    document.getElementById('btn-leave-squad')?.addEventListener('click', () => {
      sfx.playNav();
      this.squadNet.leaveRoom();
    });

    document.getElementById('btn-copy-squad-link')?.addEventListener('click', async () => {
      sfx.playCoin();
      const joinUrl = buildSquadJoinUrl(this.squadSnapshot.roomCode);
      const ok = await copyToClipboard(joinUrl);
      if (ok) {
        this.showToast(`Copied join link for Room ${this.squadSnapshot.roomCode}!`);
      } else {
        this.showToast(`Join Link: ?squad=${this.squadSnapshot.roomCode}`);
      }
    });

    document.getElementById('btn-copy-squad-code')?.addEventListener('click', async () => {
      sfx.playTap();
      const code = this.squadSnapshot.roomCode;
      const ok = await copyToClipboard(code);
      if (ok) {
        this.showToast(`Copied Squad Code: ${code}`);
      } else {
        this.showToast(`Squad Code: ${code}`);
      }
    });

    document.getElementById('btn-toggle-solo-sim')?.addEventListener('click', () => {
      const next = !this.squadSnapshot.soloSim;
      if (next) sfx.playSquadJoin();
      else sfx.playNav();
      this.squadNet.setSoloSim(next);
    });
  }

  private bindSquadRosterEvents() {
    document.getElementById('btn-ping-squad')?.addEventListener('click', () => {
      const zone =
        LIVE_MAP_ZONES.find((z) => z.id === this.state.liveZoneId) ?? LIVE_MAP_ZONES[0];
      sfx.playPing();
      this.state.lastSquadPingAt = Date.now();
      this.persist();
      this.squadNet.sendChatMessage(`PING! รวมพลที่ ${zone.shortName}!`, {
        isPing: true,
        zoneId: zone.id,
      });
      this.showToast(`Pinged squad to ${zone.shortName}!`);
    });

    document.querySelectorAll<HTMLButtonElement>('[data-jump-zone]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const zId = btn.dataset.jumpZone;
        if (zId) {
          this.movePlayerToLiveZone(zId);
          const z = LIVE_MAP_ZONES.find((zm) => zm.id === zId);
          if (z) this.showToast(`Moved to ${z.shortName}!`);
        }
      });
    });
  }

  private mountLivePhaseView() {
    this.squadUnreadCount = 0;

    const canvas = document.getElementById('live-map-canvas') as HTMLCanvasElement | null;
    if (canvas) {
      const startTs = performance.now();
      let prevTs = startTs;
      const loop = (now: number) => {
        const dt = Math.min(0.05, (now - prevTs) / 1000);
        prevTs = now;
        const timeSec = (now - startTs) / 1000;
        drawLiveMap(
          canvas,
          this.state.liveZoneId,
          this.squadSnapshot.members,
          this.liveMapMotion,
          dt,
          timeSec,
          Date.now()
        );
        this.secondaryRafId = requestAnimationFrame(loop);
      };
      this.secondaryRafId = requestAnimationFrame(loop);

      // Tap map to move player avatar directly into tapped zone (hitbox-first, then nearest fallback)
      canvas.addEventListener('pointerdown', (e) => {
        const rect = canvas.getBoundingClientRect();
        const cx = ((e.clientX - rect.left) / rect.width) * 768;
        const cy = ((e.clientY - rect.top) / rect.height) * 512;

        const hitBoxes: { id: string; x1: number; y1: number; x2: number; y2: number }[] = [
          { id: 'behind_gaga', x1: 26, y1: 48, x2: 250, y2: 210 },
          { id: 'bonus_suki_side', x1: 26, y1: 228, x2: 250, y2: 442 },
          { id: 'stage', x1: 288, y1: 54, x2: 606, y2: 136 },
          { id: 'standing', x1: 288, y1: 152, x2: 606, y2: 416 },
          { id: 'sponser', x1: 620, y1: 128, x2: 722, y2: 416 },
        ];

        const hit = hitBoxes.find(
          (b) => cx >= b.x1 && cx <= b.x2 && cy >= b.y1 && cy <= b.y2
        );
        if (hit) {
          this.movePlayerToLiveZone(hit.id);
          return;
        }

        const gx = cx / 4;
        const gy = cy / 4;
        let closest = LIVE_MAP_ZONES[0];
        let bestDist = Infinity;
        for (const z of LIVE_MAP_ZONES) {
          const d = Math.hypot(z.x - gx, z.y - gy);
          if (d < bestDist) {
            bestDist = d;
            closest = z;
          }
        }
        this.movePlayerToLiveZone(closest.id);
      });
    }

    document.querySelectorAll<HTMLButtonElement>('[data-live-zone]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const zId = btn.dataset.liveZone;
        if (zId) this.movePlayerToLiveZone(zId);
      });
    });

    this.bindSquadRoomEvents();
    this.bindSquadRosterEvents();

    // Collapsible Squad Chat header
    document.getElementById('btn-toggle-chat')?.addEventListener('click', () => {
      sfx.playTap();
      this.squadChatCollapsed = !this.squadChatCollapsed;
      if (!this.squadChatCollapsed) {
        this.squadUnreadCount = 0;
      }
      const body = document.getElementById('squad-chat-body');
      const chev = document.getElementById('squad-chat-chevron');
      const header = document.getElementById('btn-toggle-chat');
      const pill = document.getElementById('squad-chat-count-pill');
      body?.classList.toggle('collapsed', this.squadChatCollapsed);
      if (chev) chev.textContent = this.squadChatCollapsed ? 'EXPAND ▼' : 'COLLAPSE ▲';
      header?.setAttribute('aria-expanded', String(!this.squadChatCollapsed));
      if (pill) {
        pill.textContent = `${this.squadSnapshot.messages.length} MSGS`;
      }
      if (!this.squadChatCollapsed) {
        const feed = document.getElementById('squad-chat-feed');
        if (feed) feed.scrollTop = feed.scrollHeight;
      }
    });

    // Quick Organizer Tap-Chips (sends message + speech bubble + map ping + Web Audio sound)
    document.querySelectorAll<HTMLButtonElement>('[data-quick-chip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const chipId = btn.dataset.quickChip;
        const chip = QUICK_ORGANIZER_CHIPS.find((c) => c.id === chipId);
        if (!chip) return;
        if (chip.suggestZoneId && chip.suggestZoneId !== this.state.liveZoneId) {
          this.movePlayerToLiveZone(chip.suggestZoneId, true);
        }
        sfx.playPing();
        this.squadNet.sendChatMessage(chip.text, {
          isPing: chip.isPing,
          zoneId: chip.suggestZoneId ?? this.state.liveZoneId,
        });
      });
    });

    // Squad Chat text submit
    const chatForm = document.getElementById('squad-chat-form') as HTMLFormElement | null;
    const chatInput = document.getElementById('input-squad-chat') as HTMLInputElement | null;
    chatForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = (chatInput?.value || '').trim();
      if (!text) return;
      const isPing = text.toUpperCase().includes('PING');
      if (isPing) sfx.playPing();
      else sfx.playChatPop();
      this.squadNet.sendChatMessage(text, {
        isPing,
        zoneId: this.state.liveZoneId,
      });
      if (chatInput) {
        chatInput.value = '';
        chatInput.focus();
      }
    });

    // Scroll chat feed to bottom on mount
    const feed = document.getElementById('squad-chat-feed');
    if (feed) feed.scrollTop = feed.scrollHeight;
  }

  private mountFinalePhaseView() {
    const canvas = document.getElementById('survivor-pass-canvas') as HTMLCanvasElement | null;
    if (canvas) {
      const logoImg = new Image();
      const drawPass = () => renderSurvivorPass(canvas, this.state, logoImg);
      logoImg.onload = drawPass;
      logoImg.src = EVENT_INFO.logoSrc;
      drawPass();
      if (document.fonts && document.fonts.ready) {
        void document.fonts.ready.then(drawPass);
      }
    }

    document.getElementById('btn-download-pass')?.addEventListener('click', () => {
      if (!canvas) return;
      sfx.playUnlock();
      const url = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.download = `kack-survivor-pass-${this.state.wristbandCode || 'HY27'}.png`;
      link.href = url;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      this.showToast('KACK Survivor Pass PNG downloaded!');
    });

    document.getElementById('btn-back-pre')?.addEventListener('click', () => {
      sfx.playNav();
      this.state.simPhase = 'pre';
      this.persist();
      this.render();
    });
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const root = document.getElementById('root');
  if (root) {
    new FestivalCompanionApp(root);
  }
});
