/**
 * Client-side Dynamic Thai PromptPay QR Generator (Zero Backend, Zero Paid APIs)
 * Loads `promptpay-qr` and `qrcode` dynamically via CDN ESM with resilient fallbacks.
 */

type PromptPayGenerator = (target: string, options?: { amount?: number }) => string;

interface QRCodeModule {
  toCanvas: (
    canvas: HTMLCanvasElement,
    text: string,
    options?: {
      width?: number;
      margin?: number;
      errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H';
      color?: { dark?: string; light?: string };
    }
  ) => Promise<void>;
}

const PROMPTPAY_CDN_URLS = [
  'https://esm.sh/promptpay-qr@0.5.0',
  'https://cdn.jsdelivr.net/npm/promptpay-qr@0.5.0/+esm',
];

const QRCODE_CDN_URLS = [
  'https://esm.sh/qrcode@1.5.4',
  'https://cdn.jsdelivr.net/npm/qrcode@1.5.4/+esm',
];

const QRCODE_UMD_FALLBACK =
  'https://cdn.jsdelivr.net/npm/qrcode@1.5.4/build/qrcode.min.js';

let promptPayFnPromise: Promise<PromptPayGenerator | null> | null = null;
let qrCodeModPromise: Promise<QRCodeModule | null> | null = null;

function sanitizeTarget(id: string): string {
  return id.replace(/[^0-9]/g, '');
}

/**
 * Standard EMVCo CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF)
 * Used as an offline fallback matching promptpay-qr byte-for-byte if CDN is blocked.
 */
function crc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= (payload.charCodeAt(i) & 0xff) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function tlv(tag: string, value: string): string {
  return `${tag}${String(value.length).padStart(2, '0')}${value}`;
}

function buildFallbackPromptPayPayload(target: string, amount?: number): string {
  const digits = sanitizeTarget(target);
  let targetField = '';
  if (digits.length >= 13) {
    // National ID / Tax ID (13 digits) or e-Wallet (15 digits)
    const subTag = digits.length >= 15 ? '03' : '02';
    targetField = tlv(subTag, digits);
  } else {
    // Thai mobile phone number: 0809692629 -> 0066809692629
    const normalized = digits.startsWith('0')
      ? `0066${digits.slice(1)}`
      : digits.startsWith('66')
        ? `00${digits}`
        : `0066${digits}`;
    targetField = tlv('01', normalized);
  }

  const hasAmount = typeof amount === 'number' && Number.isFinite(amount) && amount > 0;
  const merchantInfo = tlv('00', 'A000000677010111') + targetField;

  const chunks = [
    tlv('00', '01'),
    tlv('01', hasAmount ? '12' : '11'),
    tlv('29', merchantInfo),
    tlv('58', 'TH'),
    tlv('53', '764'),
  ];

  if (hasAmount) {
    chunks.push(tlv('54', amount.toFixed(2)));
  }

  const bodyWithCrcTag = `${chunks.join('')}6304`;
  return `${bodyWithCrcTag}${crc16Ccitt(bodyWithCrcTag)}`;
}

async function loadPromptPayCdn(): Promise<PromptPayGenerator | null> {
  if (!promptPayFnPromise) {
    promptPayFnPromise = (async () => {
      for (const url of PROMPTPAY_CDN_URLS) {
        try {
          const mod = (await import(/* @vite-ignore */ url)) as {
            default?: PromptPayGenerator | { default?: PromptPayGenerator };
          };
          const fn =
            typeof mod.default === 'function'
              ? mod.default
              : typeof mod.default?.default === 'function'
                ? mod.default.default
                : null;
          if (fn) return fn;
        } catch {
          // Try next CDN mirror
        }
      }
      return null;
    })();
  }
  return promptPayFnPromise;
}

function loadQrUmdScript(): Promise<QRCodeModule | null> {
  const win = window as unknown as { QRCode?: QRCodeModule };
  if (win.QRCode?.toCanvas) return Promise.resolve(win.QRCode);
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = QRCODE_UMD_FALLBACK;
    script.async = true;
    script.onload = () => {
      const loaded = (window as unknown as { QRCode?: QRCodeModule }).QRCode;
      resolve(loaded?.toCanvas ? loaded : null);
    };
    script.onerror = () => resolve(null);
    document.head.appendChild(script);
  });
}

async function loadQrCodeCdn(): Promise<QRCodeModule | null> {
  if (!qrCodeModPromise) {
    qrCodeModPromise = (async () => {
      for (const url of QRCODE_CDN_URLS) {
        try {
          const mod = (await import(/* @vite-ignore */ url)) as {
            default?: QRCodeModule;
            toCanvas?: QRCodeModule['toCanvas'];
          };
          if (typeof mod.toCanvas === 'function') {
            return { toCanvas: mod.toCanvas };
          }
          if (typeof mod.default?.toCanvas === 'function') {
            return mod.default;
          }
        } catch {
          // Try next CDN mirror
        }
      }
      return loadQrUmdScript();
    })();
  }
  return qrCodeModPromise;
}

export async function generatePromptPayPayload(
  target: string,
  amount?: number
): Promise<string> {
  const cleanAmount =
    typeof amount === 'number' && Number.isFinite(amount) && amount > 0
      ? Math.round(amount * 100) / 100
      : undefined;

  const generatePayload = await loadPromptPayCdn();
  if (generatePayload) {
    try {
      return cleanAmount !== undefined
        ? generatePayload(target, { amount: cleanAmount })
        : generatePayload(target);
    } catch {
      // Fallback to local EMVCo builder if CDN module throws
    }
  }
  return buildFallbackPromptPayPayload(target, cleanAmount);
}

export async function renderPromptPayQrToCanvas(
  canvas: HTMLCanvasElement,
  target: string,
  amount?: number
): Promise<{ ok: boolean; payload: string }> {
  const payload = await generatePromptPayPayload(target, amount);
  const qr = await loadQrCodeCdn();
  if (!qr) {
    return { ok: false, payload };
  }

  await qr.toCanvas(canvas, payload, {
    width: 228,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#141414',
      light: '#FFFFFF',
    },
  });

  return { ok: true, payload };
}

export function formatPromptPayPhone(id: string): string {
  const digits = sanitizeTarget(id);
  if (digits.length === 10) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  return id;
}
