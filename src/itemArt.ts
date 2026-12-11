import { ARTISTS } from './data.ts';
import type { OutfitItem } from './types.ts';

const INK = '#141414';

function renderTopProductSvg(item: OutfitItem): string {
  const p = item.primary;
  const s = item.secondary;
  const a = item.accent ?? '#F4B41A';
  const clipId = `clip_${item.id}`;

  // Hoodie silhouette
  if (item.id === 'top_cobalt_hoodie') {
    return `
      <svg viewBox="0 0 100 100" class="item-thumb-svg" aria-hidden="true">
        <defs>
          <clipPath id="${clipId}">
            <path d="M29 27 L12 40 L19 56 L28 49 L27 86 L73 86 L72 49 L81 56 L88 40 L71 27 Z" />
          </clipPath>
        </defs>
        <!-- Drop shadow -->
        <ellipse cx="50" cy="90" rx="28" ry="5" fill="rgba(20,20,20,0.16)" />
        <!-- Hood back -->
        <path d="M35 28 C35 12, 65 12, 65 28 Z" fill="${s}" stroke="${INK}" stroke-width="3" stroke-linejoin="round" />
        <!-- Body & sleeves -->
        <path d="M29 27 L12 40 L19 56 L28 49 L27 86 L73 86 L72 49 L81 56 L88 40 L71 27 Z" fill="${p}" stroke="${INK}" stroke-width="3" stroke-linejoin="round" />
        <!-- Contrast chest stripe -->
        <g clip-path="url(#${clipId})">
          <rect x="24" y="45" width="52" height="9" fill="${a}" stroke="${INK}" stroke-width="2" />
          <rect x="24" y="54" width="52" height="4" fill="#FAF6EB" />
          <rect x="24" y="79" width="52" height="8" fill="${s}" stroke="${INK}" stroke-width="2" />
        </g>
        <!-- Hood collar & strings -->
        <path d="M37 26 Q50 38 63 26" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round" />
        <line x1="45" y1="33" x2="44" y2="48" stroke="#FAF6EB" stroke-width="2.5" stroke-linecap="round" />
        <line x1="55" y1="33" x2="56" y2="48" stroke="#FAF6EB" stroke-width="2.5" stroke-linecap="round" />
        <!-- Kangaroo pocket -->
        <path d="M35 65 L65 65 L68 78 L32 78 Z" fill="${s}" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round" />
        <!-- Specular fold -->
        <path d="M31 33 L31 74" stroke="rgba(255,255,255,0.22)" stroke-width="3" stroke-linecap="round" />
      </svg>
    `;
  }

  // Denim trucker jacket
  if (item.pattern === 'denim') {
    return `
      <svg viewBox="0 0 100 100" class="item-thumb-svg" aria-hidden="true">
        <ellipse cx="50" cy="90" rx="28" ry="5" fill="rgba(20,20,20,0.16)" />
        <!-- Jacket body & long sleeves -->
        <path d="M32 22 L12 36 L16 66 L26 65 L28 45 L28 84 L72 84 L72 45 L74 65 L84 66 L88 36 L68 22 Z" fill="${p}" stroke="${INK}" stroke-width="3" stroke-linejoin="round" />
        <!-- Inner tee peek -->
        <path d="M40 22 L50 34 L60 22 Z" fill="#FAF6EB" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round" />
        <!-- Structured collar lapels -->
        <path d="M33 21 L44 33 L35 37 L29 26 Z" fill="${s}" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round" />
        <path d="M67 21 L56 33 L65 37 L71 26 Z" fill="${s}" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round" />
        <!-- Center placket & seams -->
        <line x1="50" y1="33" x2="50" y2="84" stroke="${INK}" stroke-width="2.6" />
        <line x1="40" y1="36" x2="40" y2="83" stroke="${a}" stroke-width="1.6" stroke-dasharray="3 2" />
        <line x1="60" y1="36" x2="60" y2="83" stroke="${a}" stroke-width="1.6" stroke-dasharray="3 2" />
        <!-- Chest flap pockets -->
        <rect x="31" y="42" width="13" height="12" rx="2" fill="${s}" stroke="${INK}" stroke-width="2.2" />
        <rect x="56" y="42" width="13" height="12" rx="2" fill="${s}" stroke="${INK}" stroke-width="2.2" />
        <!-- Brass buttons -->
        <circle cx="50" cy="44" r="2.2" fill="${a}" stroke="${INK}" stroke-width="1.3" />
        <circle cx="50" cy="56" r="2.2" fill="${a}" stroke="${INK}" stroke-width="1.3" />
        <circle cx="50" cy="68" r="2.2" fill="${a}" stroke="${INK}" stroke-width="1.3" />
      </svg>
    `;
  }

  // Plaid flannel button-up shirt
  if (item.pattern === 'plaid') {
    return `
      <svg viewBox="0 0 100 100" class="item-thumb-svg" aria-hidden="true">
        <defs>
          <clipPath id="${clipId}">
            <path d="M32 22 L12 36 L16 66 L26 65 L28 45 L28 84 L72 84 L72 45 L74 65 L84 66 L88 36 L68 22 Z" />
          </clipPath>
        </defs>
        <ellipse cx="50" cy="90" rx="28" ry="5" fill="rgba(20,20,20,0.16)" />
        <path d="M32 22 L12 36 L16 66 L26 65 L28 45 L28 84 L72 84 L72 45 L74 65 L84 66 L88 36 L68 22 Z" fill="${p}" stroke="${INK}" stroke-width="3" stroke-linejoin="round" />
        <g clip-path="url(#${clipId})">
          <!-- Vertical plaid bands -->
          <rect x="20" y="18" width="6" height="70" fill="${s}" opacity="0.65" />
          <rect x="34" y="18" width="7" height="70" fill="${s}" opacity="0.72" />
          <rect x="59" y="18" width="7" height="70" fill="${s}" opacity="0.72" />
          <rect x="74" y="18" width="6" height="70" fill="${s}" opacity="0.65" />
          <!-- Horizontal plaid bands -->
          <rect x="10" y="34" width="80" height="6" fill="${s}" opacity="0.68" />
          <rect x="10" y="51" width="80" height="7" fill="${s}" opacity="0.68" />
          <rect x="10" y="68" width="80" height="6" fill="${s}" opacity="0.68" />
          <!-- Fine accent crosshatch -->
          <line x1="37" y1="20" x2="37" y2="86" stroke="${a}" stroke-width="1.5" opacity="0.6" />
          <line x1="63" y1="20" x2="63" y2="86" stroke="${a}" stroke-width="1.5" opacity="0.6" />
          <line x1="12" y1="54" x2="88" y2="54" stroke="${a}" stroke-width="1.5" opacity="0.6" />
        </g>
        <!-- Crisp outline re-stroke -->
        <path d="M32 22 L12 36 L16 66 L26 65 L28 45 L28 84 L72 84 L72 45 L74 65 L84 66 L88 36 L68 22 Z" fill="none" stroke="${INK}" stroke-width="3" stroke-linejoin="round" />
        <!-- Collar & Placket -->
        <path d="M34 22 L48 33 L39 36 L30 26 Z" fill="${p}" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round" />
        <path d="M66 22 L52 33 L61 36 L70 26 Z" fill="${p}" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round" />
        <line x1="50" y1="31" x2="50" y2="84" stroke="${INK}" stroke-width="2.4" />
        <circle cx="50" cy="43" r="1.9" fill="#FAF6EB" stroke="${INK}" stroke-width="1.2" />
        <circle cx="50" cy="56" r="1.9" fill="#FAF6EB" stroke="${INK}" stroke-width="1.2" />
        <circle cx="50" cy="69" r="1.9" fill="#FAF6EB" stroke="${INK}" stroke-width="1.2" />
      </svg>
    `;
  }

  // Ribbed long-sleeve henley knit
  if (item.pattern === 'knit') {
    return `
      <svg viewBox="0 0 100 100" class="item-thumb-svg" aria-hidden="true">
        <defs>
          <clipPath id="${clipId}">
            <path d="M32 22 L12 37 L16 67 L26 66 L28 46 L28 84 L72 84 L72 46 L74 66 L84 67 L88 37 L68 22 Q50 32 32 22 Z" />
          </clipPath>
        </defs>
        <ellipse cx="50" cy="90" rx="28" ry="5" fill="rgba(20,20,20,0.16)" />
        <path d="M32 22 L12 37 L16 67 L26 66 L28 46 L28 84 L72 84 L72 46 L74 66 L84 67 L88 37 L68 22 Q50 32 32 22 Z" fill="${p}" stroke="${INK}" stroke-width="3" stroke-linejoin="round" />
        <g clip-path="url(#${clipId})">
          <line x1="34" y1="24" x2="34" y2="85" stroke="${s}" stroke-width="2.2" />
          <line x1="42" y1="24" x2="42" y2="85" stroke="${s}" stroke-width="2.2" />
          <line x1="58" y1="24" x2="58" y2="85" stroke="${s}" stroke-width="2.2" />
          <line x1="66" y1="24" x2="66" y2="85" stroke="${s}" stroke-width="2.2" />
        </g>
        <path d="M32 22 L12 37 L16 67 L26 66 L28 46 L28 84 L72 84 L72 46 L74 66 L84 67 L88 37 L68 22 Q50 32 32 22 Z" fill="none" stroke="${INK}" stroke-width="3" stroke-linejoin="round" />
        <!-- Henley button placket -->
        <rect x="46.5" y="28" width="7" height="22" rx="3" fill="${s}" stroke="${INK}" stroke-width="2" />
        <circle cx="50" cy="34" r="1.6" fill="${a}" />
        <circle cx="50" cy="40" r="1.6" fill="${a}" />
        <circle cx="50" cy="46" r="1.6" fill="${a}" />
      </svg>
    `;
  }

  // Oversized Street Tee / Mesh Jersey / Crew Tee / Camo Tee
  const isJersey = item.pattern === 'jersey';
  const isCrew = item.pattern === 'crew';
  const isCamo = item.pattern === 'camo';

  return `
    <svg viewBox="0 0 100 100" class="item-thumb-svg" aria-hidden="true">
      <defs>
        <clipPath id="${clipId}">
          <path d="M31 21 L11 35 L20 53 L29 48 L28 85 L72 85 L71 48 L80 53 L89 35 L69 21 Q50 32 31 21 Z" />
        </clipPath>
      </defs>
      <ellipse cx="50" cy="90" rx="28" ry="5" fill="rgba(20,20,20,0.16)" />
      <!-- Boxy oversized tee base -->
      <path d="M31 21 L11 35 L20 53 L29 48 L28 85 L72 85 L71 48 L80 53 L89 35 L69 21 Q50 32 31 21 Z" fill="${p}" stroke="${INK}" stroke-width="3" stroke-linejoin="round" />
      <g clip-path="url(#${clipId})">
        ${
          isCamo
            ? `
          <path d="M22 32 Q36 28 38 40 Q30 48 18 44 Z" fill="${s}" />
          <path d="M52 24 Q68 22 72 36 Q60 44 48 36 Z" fill="${a}" />
          <path d="M28 56 Q44 50 48 64 Q36 74 26 68 Z" fill="${a}" />
          <path d="M54 54 Q70 50 74 66 Q60 76 50 66 Z" fill="${s}" />
          <path d="M34 74 Q52 70 58 84 L30 86 Z" fill="${s}" />
        `
            : ''
        }
        ${
          isJersey
            ? `
          <rect x="12" y="42" width="18" height="6" transform="rotate(-26 20 44)" fill="${a}" stroke="${INK}" stroke-width="1.8" />
          <rect x="70" y="42" width="18" height="6" transform="rotate(26 80 44)" fill="${a}" stroke="${INK}" stroke-width="1.8" />
          <path d="M36 22 L50 36 L64 22" fill="none" stroke="${a}" stroke-width="4" />
          <text x="50" y="65" text-anchor="middle" font-family="Anton, Impact, sans-serif" font-size="27" fill="${s}" stroke="${INK}" stroke-width="2">27</text>
        `
            : ''
        }
        ${
          isCrew
            ? `
          <rect x="33" y="42" width="34" height="16" rx="3" fill="${s}" stroke="${INK}" stroke-width="2" />
          <text x="50" y="54" text-anchor="middle" font-family="Anton, Impact, sans-serif" font-size="13" fill="${INK}">CREW</text>
          <rect x="37" y="62" width="26" height="5" rx="2" fill="${a}" />
        `
            : ''
        }
      </g>
      <!-- Collar trim & crisp outline -->
      <path d="M31 21 L11 35 L20 53 L29 48 L28 85 L72 85 L71 48 L80 53 L89 35 L69 21 Q50 32 31 21 Z" fill="none" stroke="${INK}" stroke-width="3" stroke-linejoin="round" />
      <path d="M34 22 Q50 34 66 22" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round" />
      <path d="M32 34 L32 76" stroke="rgba(255,255,255,0.2)" stroke-width="3" stroke-linecap="round" />
    </svg>
  `;
}

function renderHatProductSvg(item: OutfitItem): string {
  const p = item.primary;
  const s = item.secondary;

  if (item.id === 'hat_none') {
    return `
      <svg viewBox="0 0 100 100" class="item-thumb-svg" aria-hidden="true">
        <ellipse cx="50" cy="84" rx="24" ry="5" fill="rgba(20,20,20,0.14)" />
        <path d="M26 62 C24 34, 42 22, 54 24 C70 25, 78 40, 74 62 C68 52, 58 49, 49 52 C40 49, 32 53, 26 62 Z" fill="${p}" stroke="${INK}" stroke-width="3" stroke-linejoin="round" />
        <path d="M36 36 Q48 28 62 34" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="3" stroke-linecap="round" />
        <text x="50" y="76" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="9.5" font-weight="700" fill="${INK}">NO HAT</text>
      </svg>
    `;
  }

  if (item.id.startsWith('hat_bucket')) {
    return `
      <svg viewBox="0 0 100 100" class="item-thumb-svg" aria-hidden="true">
        <ellipse cx="50" cy="83" rx="33" ry="6" fill="rgba(20,20,20,0.16)" />
        <!-- Bucket Crown -->
        <path d="M26 57 L32 29 Q50 22 68 29 L74 57 Z" fill="${p}" stroke="${INK}" stroke-width="3" stroke-linejoin="round" />
        <!-- Hatband stripe -->
        <path d="M27.5 51 L72.5 51 L74 58 L26 58 Z" fill="${s}" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round" />
        <!-- Sloped Bucket Brim -->
        <path d="M12 67 Q18 55 50 56 Q82 55 88 67 Q72 76 50 75 Q28 76 12 67 Z" fill="${p}" stroke="${INK}" stroke-width="3" stroke-linejoin="round" />
        <!-- Brim stitching -->
        <path d="M20 67 Q50 72 80 67" fill="none" stroke="rgba(255,255,255,0.3)" stroke-width="2" stroke-dasharray="4 3" />
        <path d="M35 34 L33 48" stroke="rgba(255,255,255,0.28)" stroke-width="3" stroke-linecap="round" />
      </svg>
    `;
  }

  if (item.id.startsWith('hat_beanie')) {
    return `
      <svg viewBox="0 0 100 100" class="item-thumb-svg" aria-hidden="true">
        <ellipse cx="50" cy="84" rx="28" ry="5.5" fill="rgba(20,20,20,0.16)" />
        <!-- Dome -->
        <path d="M23 58 C23 26, 77 26, 77 58 Z" fill="${p}" stroke="${INK}" stroke-width="3" stroke-linejoin="round" />
        <!-- Vertical knit ribs -->
        <path d="M37 31 Q34 45 34 56" fill="none" stroke="${s}" stroke-width="2.4" />
        <path d="M50 28 L50 56" fill="none" stroke="${s}" stroke-width="2.4" />
        <path d="M63 31 Q66 45 66 56" fill="none" stroke="${s}" stroke-width="2.4" />
        <!-- Folded Cuff -->
        <rect x="20" y="54" width="60" height="20" rx="8" fill="${s}" stroke="${INK}" stroke-width="3" />
        <line x1="30" y1="56" x2="30" y2="72" stroke="rgba(20,20,20,0.35)" stroke-width="2" />
        <line x1="40" y1="56" x2="40" y2="72" stroke="rgba(20,20,20,0.35)" stroke-width="2" />
        <line x1="60" y1="56" x2="60" y2="72" stroke="rgba(20,20,20,0.35)" stroke-width="2" />
        <line x1="70" y1="56" x2="70" y2="72" stroke="rgba(20,20,20,0.35)" stroke-width="2" />
        <!-- Woven streetwear patch -->
        <rect x="43" y="59" width="14" height="10" rx="2" fill="#FAF6EB" stroke="${INK}" stroke-width="2" />
      </svg>
    `;
  }

  // Snapback cap
  return `
    <svg viewBox="0 0 100 100" class="item-thumb-svg" aria-hidden="true">
      <ellipse cx="52" cy="82" rx="32" ry="5.5" fill="rgba(20,20,20,0.16)" />
      <!-- Top button -->
      <circle cx="44" cy="28" r="4" fill="${s}" stroke="${INK}" stroke-width="2.4" />
      <!-- Cap dome -->
      <path d="M18 62 C18 30, 70 30, 70 62 Z" fill="${p}" stroke="${INK}" stroke-width="3" stroke-linejoin="round" />
      <!-- Front panel crest -->
      <rect x="42" y="40" width="16" height="12" rx="3" fill="${s}" stroke="${INK}" stroke-width="2.2" />
      <!-- Curved snapback visor -->
      <path d="M22 60 Q58 53 90 64 Q68 74 22 66 Z" fill="${s}" stroke="${INK}" stroke-width="3" stroke-linejoin="round" />
      <path d="M30 39 Q26 48 26 56" fill="none" stroke="rgba(255,255,255,0.3)" stroke-width="3" stroke-linecap="round" />
    </svg>
  `;
}

function renderEyewearProductSvg(item: OutfitItem): string {
  const p = item.primary;
  const s = item.secondary;

  if (item.id === 'eye_none') {
    return `
      <svg viewBox="0 0 100 100" class="item-thumb-svg" aria-hidden="true">
        <rect x="14" y="38" width="30" height="20" rx="8" fill="none" stroke="${INK}" stroke-width="2.5" stroke-dasharray="4 3" opacity="0.45" />
        <rect x="56" y="38" width="30" height="20" rx="8" fill="none" stroke="${INK}" stroke-width="2.5" stroke-dasharray="4 3" opacity="0.45" />
        <line x1="44" y1="47" x2="56" y2="47" stroke="${INK}" stroke-width="2.5" stroke-dasharray="3 2" opacity="0.45" />
        <text x="50" y="76" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="9.5" font-weight="700" fill="${INK}">CLEAN FACE</text>
      </svg>
    `;
  }

  if (item.id === 'eye_cobalt_visor') {
    return `
      <svg viewBox="0 0 100 100" class="item-thumb-svg" aria-hidden="true">
        <defs>
          <linearGradient id="visor_${item.id}" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="${s}" />
            <stop offset="50%" stop-color="${p}" />
            <stop offset="100%" stop-color="#1E3A8A" />
          </linearGradient>
        </defs>
        <ellipse cx="50" cy="78" rx="34" ry="5" fill="rgba(20,20,20,0.16)" />
        <!-- Side temples -->
        <path d="M12 43 L24 31 L30 34" fill="none" stroke="${INK}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M88 43 L76 31 L70 34" fill="none" stroke="${INK}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" />
        <!-- Wrap-around shield lens -->
        <path d="M10 43 Q50 34 90 43 L85 62 Q65 65 50 56 Q35 65 15 62 Z" fill="url(#visor_${item.id})" stroke="${INK}" stroke-width="3" stroke-linejoin="round" />
        <!-- Speed glare lines -->
        <line x1="22" y1="48" x2="40" y2="45" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" opacity="0.82" />
        <line x1="48" y1="45" x2="58" y2="45" stroke="#FFFFFF" stroke-width="2.5" stroke-linecap="round" opacity="0.72" />
      </svg>
    `;
  }

  if (item.id === 'eye_clear_specs') {
    return `
      <svg viewBox="0 0 100 100" class="item-thumb-svg" aria-hidden="true">
        <ellipse cx="50" cy="78" rx="32" ry="5" fill="rgba(20,20,20,0.14)" />
        <path d="M12 44 L24 32" stroke="${INK}" stroke-width="3" stroke-linecap="round" />
        <path d="M88 44 L76 32" stroke="${INK}" stroke-width="3" stroke-linecap="round" />
        <rect x="12" y="40" width="32" height="23" rx="6" fill="${s}" fill-opacity="0.65" stroke="${p}" stroke-width="3.5" />
        <rect x="56" y="40" width="32" height="23" rx="6" fill="${s}" fill-opacity="0.65" stroke="${p}" stroke-width="3.5" />
        <path d="M44 49 Q50 45 56 49" fill="none" stroke="${p}" stroke-width="3.5" stroke-linecap="round" />
        <line x1="19" y1="45" x2="26" y2="57" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round" />
        <line x1="63" y1="45" x2="70" y2="57" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round" />
      </svg>
    `;
  }

  // Sculpted Oval Shades (Dark / Sunset Amber)
  return `
    <svg viewBox="0 0 100 100" class="item-thumb-svg" aria-hidden="true">
      <ellipse cx="50" cy="78" rx="32" ry="5" fill="rgba(20,20,20,0.16)" />
      <path d="M13 46 L25 32" stroke="${INK}" stroke-width="3.2" stroke-linecap="round" />
      <path d="M87 46 L75 32" stroke="${INK}" stroke-width="3.2" stroke-linecap="round" />
      <ellipse cx="29" cy="52" rx="17" ry="12" fill="${p}" stroke="${INK}" stroke-width="3.2" />
      <ellipse cx="71" cy="52" rx="17" ry="12" fill="${p}" stroke="${INK}" stroke-width="3.2" />
      <path d="M45 50 Q50 46 55 50" fill="none" stroke="${INK}" stroke-width="3.4" stroke-linecap="round" />
      <!-- Lens highlights -->
      <path d="M20 47 Q27 43 34 46" fill="none" stroke="${s}" stroke-width="3" stroke-linecap="round" opacity="0.85" />
      <path d="M62 47 Q69 43 76 46" fill="none" stroke="${s}" stroke-width="3" stroke-linecap="round" opacity="0.85" />
    </svg>
  `;
}

function renderBottomProductSvg(item: OutfitItem): string {
  const p = item.primary;
  const s = item.secondary;
  const isCargo = item.id.includes('cargo');
  const isCarpenter = item.id.includes('painter');

  return `
    <svg viewBox="0 0 100 100" class="item-thumb-svg" aria-hidden="true">
      <ellipse cx="50" cy="91" rx="28" ry="4.5" fill="rgba(20,20,20,0.16)" />
      <!-- Wide-leg streetwear pants silhouette -->
      <path d="M29 18 L71 18 L77 86 L55 86 L50 48 L45 86 L23 86 Z" fill="${p}" stroke="${INK}" stroke-width="3" stroke-linejoin="round" />
      <!-- Waistband -->
      <rect x="29" y="18" width="42" height="9" fill="${s}" stroke="${INK}" stroke-width="2.6" />
      <line x1="50" y1="27" x2="50" y2="43" stroke="${INK}" stroke-width="2.4" />
      <!-- Belt loops -->
      <rect x="36" y="18" width="3.5" height="9" fill="${p}" stroke="${INK}" stroke-width="1.5" />
      <rect x="60.5" y="18" width="3.5" height="9" fill="${p}" stroke="${INK}" stroke-width="1.5" />
      <!-- Front pockets -->
      <path d="M29 34 Q38 35 39 27" fill="none" stroke="${INK}" stroke-width="2.2" />
      <path d="M71 34 Q62 35 61 27" fill="none" stroke="${INK}" stroke-width="2.2" />
      ${
        isCargo
          ? `
        <!-- Side Cargo Flap Pockets -->
        <rect x="21" y="45" width="12" height="17" rx="2.5" fill="${s}" stroke="${INK}" stroke-width="2.4" />
        <line x1="21" y1="51" x2="33" y2="51" stroke="${INK}" stroke-width="2" />
        <rect x="67" y="45" width="12" height="17" rx="2.5" fill="${s}" stroke="${INK}" stroke-width="2.4" />
        <line x1="67" y1="51" x2="79" y2="51" stroke="${INK}" stroke-width="2" />
      `
          : ''
      }
      ${
        isCarpenter
          ? `
        <!-- Double-knee workwear patches & hammer loop -->
        <rect x="28" y="48" width="15" height="22" rx="2" fill="${s}" stroke="${INK}" stroke-width="2" opacity="0.85" />
        <rect x="57" y="48" width="15" height="22" rx="2" fill="${s}" stroke="${INK}" stroke-width="2" opacity="0.85" />
        <path d="M72 39 Q81 42 74 49" fill="none" stroke="${INK}" stroke-width="2.5" stroke-linecap="round" />
      `
          : ''
      }
      <!-- Subtle leg creases -->
      <line x1="34" y1="36" x2="31" y2="79" stroke="rgba(255,255,255,0.22)" stroke-width="2.5" stroke-linecap="round" />
      <line x1="66" y1="36" x2="69" y2="79" stroke="rgba(255,255,255,0.16)" stroke-width="2.5" stroke-linecap="round" />
    </svg>
  `;
}

function renderBadgeProductSvg(item: OutfitItem): string {
  const artist = ARTISTS.find((a) => a.id === item.id);
  const short = artist?.short ?? item.name.slice(0, 3).toUpperCase();
  const isHeadliner = artist?.tier === 'HEADLINER';

  return `
    <svg viewBox="0 0 100 100" class="item-thumb-svg" aria-hidden="true">
      <ellipse cx="50" cy="87" rx="24" ry="5" fill="rgba(20,20,20,0.16)" />
      <!-- Lanyard clip / pin top -->
      <rect x="42" y="12" width="16" height="10" rx="3" fill="#FAF6EB" stroke="${INK}" stroke-width="2.6" />
      <!-- Enamel Festival Pass / Collector Pin Shield -->
      <path d="M22 24 H78 V60 C78 74, 62 82, 50 85 C38 82, 22 74, 22 60 Z" fill="${item.primary}" stroke="${INK}" stroke-width="3.2" stroke-linejoin="round" />
      <!-- Inner border frame -->
      <path d="M28 30 H72 V58 C72 68, 59 75, 50 78 C41 75, 28 68, 28 58 Z" fill="none" stroke="#FAF6EB" stroke-width="2" opacity="0.85" />
      ${
        isHeadliner
          ? `<polygon points="50,33 53,39 59,39 54,43 56,49 50,45 44,49 46,43 41,39 47,39" fill="#F4B41A" stroke="${INK}" stroke-width="1.5" />`
          : `<circle cx="50" cy="39" r="4" fill="#F4B41A" stroke="${INK}" stroke-width="1.6" />`
      }
      <text x="50" y="65" text-anchor="middle" font-family="Anton, Impact, sans-serif" font-size="22" fill="#FAF6EB" stroke="${INK}" stroke-width="1.8" letter-spacing="1">${short}</text>
    </svg>
  `;
}

export function renderOutfitProductSvg(item: OutfitItem): string {
  switch (item.category) {
    case 'top':
      return renderTopProductSvg(item);
    case 'hat':
      return renderHatProductSvg(item);
    case 'eyewear':
      return renderEyewearProductSvg(item);
    case 'bottom':
      return renderBottomProductSvg(item);
    case 'badge':
      return renderBadgeProductSvg(item);
  }
}
