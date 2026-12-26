import fs from 'fs';
import path from 'path';

export interface SeedAssetDefinition {
  filename: string;
  svg: string;
}

function buildCampusFacadeSvg(): string {
  const winCols = [
    { x: 1020, y: 245, w: 34, h: 46 },
    { x: 1072, y: 245, w: 34, h: 46 },
    { x: 1152, y: 215, w: 38, h: 52 },
    { x: 1208, y: 215, w: 38, h: 52 },
    { x: 1264, y: 215, w: 38, h: 52 },
    { x: 1348, y: 192, w: 40, h: 54 },
    { x: 1408, y: 192, w: 40, h: 54 },
    { x: 1468, y: 192, w: 40, h: 54 },
    { x: 1528, y: 192, w: 40, h: 54 },
    // Second floor
    { x: 1020, y: 315, w: 34, h: 48 },
    { x: 1072, y: 315, w: 34, h: 48 },
    { x: 1152, y: 292, w: 38, h: 52 },
    { x: 1208, y: 292, w: 38, h: 52 },
    { x: 1264, y: 292, w: 38, h: 52 },
    { x: 1348, y: 274, w: 40, h: 56 },
    { x: 1408, y: 274, w: 40, h: 56 },
    { x: 1468, y: 274, w: 40, h: 56 },
    { x: 1528, y: 274, w: 40, h: 56 },
    // Third floor
    { x: 1020, y: 390, w: 34, h: 50 },
    { x: 1072, y: 390, w: 34, h: 50 },
    { x: 1152, y: 372, w: 38, h: 54 },
    { x: 1208, y: 372, w: 38, h: 54 },
    { x: 1264, y: 372, w: 38, h: 54 },
    { x: 1348, y: 360, w: 40, h: 58 },
    { x: 1408, y: 360, w: 40, h: 58 },
    { x: 1468, y: 360, w: 40, h: 58 },
    { x: 1528, y: 360, w: 40, h: 58 },
    // Ground floor warm lit arches
    { x: 1020, y: 468, w: 34, h: 54 },
    { x: 1072, y: 468, w: 34, h: 54 },
    { x: 1152, y: 454, w: 38, h: 58 },
    { x: 1208, y: 454, w: 38, h: 58 },
    { x: 1264, y: 454, w: 38, h: 58 },
    { x: 1348, y: 446, w: 40, h: 64 },
    { x: 1408, y: 446, w: 40, h: 64 },
    { x: 1468, y: 446, w: 40, h: 64 },
    { x: 1528, y: 446, w: 40, h: 64 },
  ];

  const leftWingWindows = [
    { x: 110, y: 445, w: 28, h: 42 },
    { x: 152, y: 445, w: 28, h: 42 },
    { x: 194, y: 445, w: 28, h: 42 },
    { x: 254, y: 455, w: 28, h: 40 },
    { x: 296, y: 455, w: 28, h: 40 },
    { x: 356, y: 468, w: 26, h: 38 },
    { x: 396, y: 468, w: 26, h: 38 },
    { x: 110, y: 505, w: 28, h: 42 },
    { x: 152, y: 505, w: 28, h: 42 },
    { x: 194, y: 505, w: 28, h: 42 },
    { x: 254, y: 512, w: 28, h: 40 },
    { x: 296, y: 512, w: 28, h: 40 },
    { x: 356, y: 520, w: 26, h: 38 },
    { x: 396, y: 520, w: 26, h: 38 },
  ];

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" width="1600" height="900" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="sky-dusk" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#1E2534" />
      <stop offset="38%" stop-color="#3B3A42" />
      <stop offset="72%" stop-color="#765C49" />
      <stop offset="100%" stop-color="#221D19" />
    </linearGradient>
    <radialGradient id="sunset-bloom" cx="62%" cy="46%" r="54%">
      <stop offset="0%" stop-color="#E8BD82" stop-opacity="0.62" />
      <stop offset="45%" stop-color="#B08153" stop-opacity="0.28" />
      <stop offset="100%" stop-color="#151412" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="facade-main" x1="0%" y1="0%" x2="100%" y2="10%">
      <stop offset="0%" stop-color="#4A3B31" />
      <stop offset="48%" stop-color="#6F5745" />
      <stop offset="100%" stop-color="#8B6F56" />
    </linearGradient>
    <linearGradient id="facade-stone" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#9A836B" />
      <stop offset="100%" stop-color="#534538" />
    </linearGradient>
    <linearGradient id="courtyard-path" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#2D2721" />
      <stop offset="100%" stop-color="#131312" />
    </linearGradient>
    <linearGradient id="warm-window" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#FCE2AE" />
      <stop offset="65%" stop-color="#D9A35B" />
      <stop offset="100%" stop-color="#825E33" />
    </linearGradient>
    <filter id="dusk-grain">
      <feTurbulence type="fractalNoise" baseFrequency="0.65" numOctaves="2" stitchTiles="stitch" />
      <feColorMatrix type="saturate" values="0" />
      <feComponentTransfer>
        <feFuncA type="linear" slope="0.045" />
      </feComponentTransfer>
    </filter>
  </defs>

  <!-- Twilight sky & warm golden-hour clouds -->
  <rect width="1600" height="900" fill="url(#sky-dusk)" />
  <rect width="1600" height="900" fill="url(#sunset-bloom)" />
  <ellipse cx="620" cy="210" rx="340" ry="44" fill="#D5A678" opacity="0.16" />
  <ellipse cx="890" cy="145" rx="280" ry="34" fill="#E8C391" opacity="0.14" />
  <ellipse cx="420" cy="310" rx="260" ry="28" fill="#B28460" opacity="0.14" />

  <!-- Distant left university wing -->
  <polygon points="60,415 470,455 470,635 60,645" fill="#3B312A" />
  <polygon points="60,415 470,455 470,468 60,432" fill="#6E5A49" />
  ${leftWingWindows
    .map(
      (w, idx) =>
        `<rect x="${w.x}" y="${w.y}" width="${w.w}" height="${w.h}" rx="2" fill="${
          idx % 3 === 0 ? 'url(#warm-window)' : '#231F1D'
        }" opacity="${idx % 3 === 0 ? '0.78' : '0.85'}" stroke="#7F6A57" stroke-width="1" />`
    )
    .join('')}

  <!-- Main right-to-center grand academic building -->
  <polygon points="940,210 1600,115 1600,635 940,615" fill="url(#facade-main)" />
  <!-- Architectural stone cornice & pilasters -->
  <polygon points="932,204 1600,104 1600,136 932,226" fill="url(#facade-stone)" />
  <rect x="975" y="218" width="24" height="398" fill="#8C745D" opacity="0.82" />
  <rect x="1116" y="196" width="26" height="422" fill="#9A8066" opacity="0.86" />
  <rect x="1312" y="168" width="28" height="456" fill="#A68C70" opacity="0.88" />
  <!-- Horizontal stone stringcourses -->
  <polygon points="940,300 1600,256 1600,268 940,310" fill="#8D7762" opacity="0.72" />
  <polygon points="940,378 1600,344 1600,354 940,388" fill="#8D7762" opacity="0.72" />
  <polygon points="940,452 1600,430 1600,440 940,462" fill="#8D7762" opacity="0.72" />

  <!-- Illuminated & dusk-reflected campus windows -->
  ${winCols
    .map((w, idx) => {
      const lit = idx % 2 === 0 || idx % 5 === 1;
      return `<g>
        <rect x="${w.x}" y="${w.y}" width="${w.w}" height="${w.h}" rx="2" fill="${
          lit ? 'url(#warm-window)' : '#25211E'
        }" opacity="${lit ? '0.88' : '0.92'}" stroke="#A89077" stroke-width="1.3" />
        <line x1="${w.x + w.w / 2}" y1="${w.y}" x2="${w.x + w.w / 2}" y2="${w.y + w.h}" stroke="#4E3F33" stroke-width="1" />
        <line x1="${w.x}" y1="${w.y + w.h / 2}" x2="${w.x + w.w}" y2="${w.y + w.h / 2}" stroke="#4E3F33" stroke-width="1" />
      </g>`;
    })
    .join('')}

  <!-- Center distant clock-gable pavilion -->
  <polygon points="560,440 945,355 945,620 560,625" fill="#463A31" />
  <polygon points="730,315 845,382 615,382" fill="#6F5B4A" />
  <circle cx="730" cy="360" r="14" fill="#E8C78E" opacity="0.6" />

  <!-- Campus courtyard lawn, stone walkway & dusk lamps -->
  <polygon points="0,620 1600,605 1600,900 0,900" fill="url(#courtyard-path)" />
  <polygon points="540,622 970,618 1340,900 180,900" fill="#2A241E" opacity="0.88" />
  <line x1="540" y1="622" x2="180" y2="900" stroke="#C9AA72" stroke-opacity="0.25" stroke-width="2" />
  <line x1="970" y1="618" x2="1340" y2="900" stroke="#C9AA72" stroke-opacity="0.25" stroke-width="2" />

  <!-- Warm glowing pathway lamp posts -->
  ${[450, 690, 960, 1210]
    .map(
      (x, i) => `
      <g>
        <line x1="${x}" y1="${585 - i * 8}" x2="${x}" y2="${675 + i * 10}" stroke="#1E1D1B" stroke-width="3.5" />
        <circle cx="${x}" cy="${580 - i * 8}" r="7" fill="#FBE1A8" />
        <circle cx="${x}" cy="${580 - i * 8}" r="36" fill="#E0B672" opacity="0.28" />
      </g>`
    )
    .join('')}

  <!-- Lush dark foreground campus oak trees framing left and right -->
  <g fill="#101210">
    <path d="M0 0 L280 0 Q330 140 240 280 Q320 380 210 510 Q140 590 0 650 Z" opacity="0.96" />
    <circle cx="140" cy="180" r="165" opacity="0.94" />
    <circle cx="240" cy="290" r="125" opacity="0.88" />
    <circle cx="80" cy="410" r="135" opacity="0.92" />
    <path d="M1600 420 Q1460 440 1390 540 Q1310 610 1360 720 L1600 720 Z" opacity="0.9" />
    <ellipse cx="1140" cy="618" rx="95" ry="42" fill="#171915" />
    <ellipse cx="320" cy="632" rx="140" ry="52" fill="#161814" />
  </g>

  <rect width="1600" height="900" filter="url(#dusk-grain)" opacity="0.6" />
</svg>`;
}

function buildEditorialSvg(params: {
  id: string;
  bgTop: string;
  bgBottom: string;
  glowX: string;
  glowY: string;
  glowColor: string;
  accentColor: string;
  scene: 'classroom' | 'festival' | 'trip' | 'hackathon' | 'farewell' | 'friends' | 'moments' | 'library' | 'quad';
}): string {
  const { id, bgTop, bgBottom, glowX, glowY, glowColor, accentColor, scene } = params;

  let artwork = '';
  if (scene === 'classroom') {
    artwork = `
      <g fill="#1D1E1C" opacity="0.85">
        <rect x="80" y="130" width="260" height="440" rx="4" stroke="${accentColor}" stroke-opacity="0.35" />
        <rect x="380" y="130" width="260" height="440" rx="4" stroke="${accentColor}" stroke-opacity="0.35" />
        <rect x="680" y="130" width="260" height="440" rx="4" stroke="${accentColor}" stroke-opacity="0.25" />
      </g>
      <polygon points="80,570 340,570 690,900 210,900" fill="${accentColor}" opacity="0.14" />
      <polygon points="380,570 640,570 1050,900 570,900" fill="${accentColor}" opacity="0.16" />
      <g fill="#121312" stroke="${accentColor}" stroke-opacity="0.26">
        <rect x="140" y="610" width="420" height="24" rx="3" />
        <rect x="620" y="610" width="420" height="24" rx="3" />
        <rect x="1100" y="610" width="380" height="24" rx="3" />
        <rect x="210" y="695" width="480" height="28" rx="3" />
        <rect x="760" y="695" width="520" height="28" rx="3" />
      </g>
      <g fill="#262521" stroke="${accentColor}" stroke-opacity="0.45">
        <rect x="250" y="555" width="120" height="55" rx="4" />
        <rect x="750" y="550" width="135" height="60" rx="4" />
        <rect x="1160" y="560" width="110" height="50" rx="4" />
      </g>
    `;
  } else if (scene === 'festival') {
    artwork = `
      <path d="M0 140 Q400 280 800 180 T1600 160" fill="none" stroke="${accentColor}" stroke-opacity="0.5" stroke-width="1.5" />
      <path d="M0 240 Q450 360 900 250 T1600 260" fill="none" stroke="${accentColor}" stroke-opacity="0.35" stroke-width="1.2" />
      ${[140, 290, 440, 590, 740, 890, 1040, 1190, 1340, 1480]
        .map(
          (x, i) =>
            `<circle cx="${x}" cy="${195 + Math.sin(i * 0.9) * 42}" r="${i % 2 === 0 ? 7 : 5}" fill="#F3D094" opacity="0.92" />
             <circle cx="${x}" cy="${195 + Math.sin(i * 0.9) * 42}" r="${i % 2 === 0 ? 24 : 18}" fill="#C9AA72" opacity="0.2" />`
        )
        .join('')}
      <rect x="360" y="420" width="880" height="250" fill="#181917" stroke="${accentColor}" stroke-opacity="0.35" />
      <polygon points="480,420 740,670 380,670" fill="${accentColor}" opacity="0.18" />
      <polygon points="1120,420 1220,670 860,670" fill="${accentColor}" opacity="0.18" />
      <path d="M0 670 L1600 670 L1600 900 L0 900 Z" fill="#121312" />
      ${Array.from({ length: 18 }, (_, i) => {
        const cx = 70 + i * 88;
        const h = 710 + (i % 3) * 18;
        return `<circle cx="${cx}" cy="${h}" r="18" fill="#1B1C1A" /><ellipse cx="${cx}" cy="${h + 52}" rx="34" ry="44" fill="#1B1C1A" />`;
      }).join('')}
    `;
  } else if (scene === 'trip') {
    artwork = `
      <circle cx="1160" cy="280" r="120" fill="${accentColor}" opacity="0.26" />
      <circle cx="1160" cy="280" r="56" fill="#F0CE93" opacity="0.62" />
      <path d="M0 590 Q240 430 520 520 T1060 470 T1600 540 L1600 900 L0 900 Z" fill="#272823" />
      <path d="M0 650 Q340 530 710 610 T1320 560 T1600 630 L1600 900 L0 900 Z" fill="#1B1C1A" />
      <path d="M0 740 Q520 670 980 735 T1600 710 L1600 900 L0 900 Z" fill="#121312" />
      <g fill="#0E0F0E" opacity="0.95">
        <circle cx="620" cy="650" r="16" /><path d="M598 740 Q620 672 642 740 Z" />
        <circle cx="685" cy="645" r="16" /><path d="M663 740 Q685 668 707 740 Z" />
        <circle cx="752" cy="652" r="15" /><path d="M731 740 Q752 674 773 740 Z" />
        <circle cx="818" cy="648" r="16" /><path d="M796 740 Q818 670 840 740 Z" />
      </g>
    `;
  } else if (scene === 'hackathon') {
    artwork = `
      <g stroke="${accentColor}" stroke-opacity="0.18" stroke-width="1">
        ${Array.from({ length: 12 }, (_, i) => `<line x1="${120 + i * 125}" y1="0" x2="${120 + i * 125}" y2="900" />`).join('')}
        ${Array.from({ length: 7 }, (_, i) => `<line x1="0" y1="${110 + i * 115}" x2="1600" y2="${110 + i * 115}" />`).join('')}
      </g>
      <rect x="190" y="450" width="1220" height="40" rx="6" fill="#20211F" stroke="${accentColor}" stroke-opacity="0.38" />
      <g fill="#2A2B26" stroke="${accentColor}" stroke-opacity="0.58">
        <rect x="280" y="310" width="240" height="140" rx="8" />
        <rect x="680" y="295" width="260" height="155" rx="8" />
        <rect x="1080" y="315" width="230" height="135" rx="8" />
      </g>
      <g opacity="0.72" fill="${accentColor}">
        <rect x="305" y="340" width="110" height="8" rx="4" />
        <rect x="305" y="362" width="175" height="6" rx="3" opacity="0.55" />
        <rect x="305" y="382" width="140" height="6" rx="3" opacity="0.42" />
        <rect x="708" y="328" width="130" height="8" rx="4" />
        <rect x="708" y="352" width="196" height="6" rx="3" opacity="0.55" />
        <rect x="708" y="374" width="155" height="6" rx="3" opacity="0.42" />
        <rect x="1105" y="345" width="95" height="8" rx="4" />
        <rect x="1105" y="368" width="160" height="6" rx="3" opacity="0.55" />
      </g>
      <ellipse cx="400" cy="490" rx="180" ry="30" fill="${accentColor}" opacity="0.16" />
      <ellipse cx="810" cy="490" rx="200" ry="32" fill="${accentColor}" opacity="0.18" />
      <ellipse cx="1195" cy="490" rx="170" ry="28" fill="${accentColor}" opacity="0.16" />
    `;
  } else if (scene === 'farewell') {
    artwork = `
      ${Array.from({ length: 38 }, (_, i) => {
        const cx = ((i * 197) % 1500) + 50;
        const cy = ((i * 113) % 520) + 60;
        const r = 4 + (i % 5) * 4;
        return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#F0CD92" opacity="${0.18 + (i % 4) * 0.14}" />`;
      }).join('')}
      <path d="M220 710 L220 420 L800 250 L1380 420 L1380 710 Z" fill="#1C1D1B" stroke="${accentColor}" stroke-opacity="0.36" stroke-width="1.5" />
      <line x1="390" y1="365" x2="390" y2="710" stroke="${accentColor}" stroke-opacity="0.28" stroke-width="2" />
      <line x1="600" y1="305" x2="600" y2="710" stroke="${accentColor}" stroke-opacity="0.28" stroke-width="2" />
      <line x1="1000" y1="305" x2="1000" y2="710" stroke="${accentColor}" stroke-opacity="0.28" stroke-width="2" />
      <line x1="1210" y1="365" x2="1210" y2="710" stroke="${accentColor}" stroke-opacity="0.28" stroke-width="2" />
      <rect x="0" y="710" width="1600" height="190" fill="#111211" />
      <ellipse cx="800" cy="710" rx="520" ry="38" fill="${accentColor}" opacity="0.2" />
    `;
  } else if (scene === 'friends') {
    artwork = `
      <rect x="0" y="540" width="1600" height="360" fill="#181917" />
      <line x1="0" y1="540" x2="1600" y2="540" stroke="${accentColor}" stroke-opacity="0.38" stroke-width="1.5" />
      <circle cx="800" cy="480" r="240" fill="${accentColor}" opacity="0.16" />
      <g fill="#121312" stroke="${accentColor}" stroke-opacity="0.32">
        <circle cx="490" cy="465" r="34" /><path d="M430 690 Q490 520 550 690 Z" />
        <circle cx="645" cy="440" r="38" /><path d="M578 690 Q645 495 712 690 Z" />
        <circle cx="805" cy="450" r="36" /><path d="M740 690 Q805 505 870 690 Z" />
        <circle cx="965" cy="442" r="37" /><path d="M898 690 Q965 498 1032 690 Z" />
        <circle cx="1115" cy="468" r="34" /><path d="M1055 690 Q1115 524 1175 690 Z" />
      </g>
    `;
  } else if (scene === 'library') {
    artwork = `
      <g fill="#1D1E1C" stroke="${accentColor}" stroke-opacity="0.28">
        <rect x="120" y="120" width="320" height="580" />
        <rect x="480" y="120" width="640" height="580" />
        <rect x="1160" y="120" width="320" height="580" />
      </g>
      ${Array.from({ length: 6 }, (_, i) => `<line x1="120" y1="${200 + i * 85}" x2="1480" y2="${200 + i * 85}" stroke="${accentColor}" stroke-opacity="0.22" stroke-width="2" />`).join('')}
      <path d="M680 610 L920 610 L960 660 L640 660 Z" fill="${accentColor}" opacity="0.48" />
      <polygon points="650,660 950,660 1120,860 480,860" fill="${accentColor}" opacity="0.16" />
      <rect x="0" y="700" width="1600" height="200" fill="#131413" />
    `;
  } else if (scene === 'quad') {
    artwork = `
      <path d="M520 900 L720 430 L880 430 L1080 900 Z" fill="#232420" stroke="${accentColor}" stroke-opacity="0.32" />
      <g stroke="${accentColor}" stroke-opacity="0.32" stroke-width="2" fill="none">
        <line x1="420" y1="900" x2="420" y2="260" /><circle cx="420" cy="240" r="110" fill="#1E201C" />
        <line x1="1180" y1="900" x2="1180" y2="260" /><circle cx="1180" cy="240" r="110" fill="#1E201C" />
        <line x1="610" y1="680" x2="610" y2="320" /><circle cx="610" cy="300" r="76" fill="#22231F" />
        <line x1="990" y1="680" x2="990" y2="320" /><circle cx="990" cy="300" r="76" fill="#22231F" />
      </g>
      <circle cx="800" cy="370" r="64" fill="#F0CE94" opacity="0.52" />
    `;
  } else {
    artwork = `
      <circle cx="800" cy="450" r="290" fill="none" stroke="${accentColor}" stroke-opacity="0.3" stroke-width="1.2" />
      <circle cx="800" cy="450" r="210" fill="none" stroke="${accentColor}" stroke-opacity="0.45" stroke-width="1.2" />
      <circle cx="800" cy="450" r="125" fill="${accentColor}" opacity="0.2" />
      <path d="M200 720 Q800 540 1400 720" fill="none" stroke="${accentColor}" stroke-opacity="0.38" stroke-width="1.5" />
      <path d="M200 180 Q800 360 1400 180" fill="none" stroke="${accentColor}" stroke-opacity="0.22" stroke-width="1" />
    `;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" width="1600" height="900" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="bg-${id}" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${bgTop}" />
      <stop offset="100%" stop-color="${bgBottom}" />
    </linearGradient>
    <radialGradient id="glow-${id}" cx="${glowX}" cy="${glowY}" r="60%">
      <stop offset="0%" stop-color="${glowColor}" stop-opacity="0.5" />
      <stop offset="60%" stop-color="${glowColor}" stop-opacity="0.12" />
      <stop offset="100%" stop-color="${bgBottom}" stop-opacity="0" />
    </radialGradient>
    <filter id="grain-${id}">
      <feTurbulence type="fractalNoise" baseFrequency="0.72" numOctaves="2" stitchTiles="stitch" />
      <feColorMatrix type="saturate" values="0" />
      <feComponentTransfer>
        <feFuncA type="linear" slope="0.055" />
      </feComponentTransfer>
    </filter>
  </defs>
  <rect width="1600" height="900" fill="url(#bg-${id})" />
  <rect width="1600" height="900" fill="url(#glow-${id})" />
  ${artwork}
  <rect width="1600" height="900" filter="url(#grain-${id})" opacity="0.6" />
</svg>`;
}

export const SEED_ASSETS: SeedAssetDefinition[] = [
  {
    filename: 'campus-hero-archway.svg',
    svg: buildCampusFacadeSvg(),
  },
  {
    filename: 'class-memories-seminar.svg',
    svg: buildEditorialSvg({
      id: 'class',
      bgTop: '#292620',
      bgBottom: '#161715',
      glowX: '30%',
      glowY: '28%',
      glowColor: '#E5C38A',
      accentColor: '#C9AA72',
      scene: 'classroom',
    }),
  },
  {
    filename: 'college-events-amphitheater.svg',
    svg: buildEditorialSvg({
      id: 'events',
      bgTop: '#26211B',
      bgBottom: '#141514',
      glowX: '50%',
      glowY: '25%',
      glowColor: '#E2B874',
      accentColor: '#E0BC87',
      scene: 'festival',
    }),
  },
  {
    filename: 'trips-hillside-overlook.svg',
    svg: buildEditorialSvg({
      id: 'trips',
      bgTop: '#31291F',
      bgBottom: '#161716',
      glowX: '72%',
      glowY: '30%',
      glowColor: '#E8C48B',
      accentColor: '#C9AA72',
      scene: 'trip',
    }),
  },
  {
    filename: 'hackathon-midnight-hall.svg',
    svg: buildEditorialSvg({
      id: 'hack',
      bgTop: '#1E201E',
      bgBottom: '#121312',
      glowX: '50%',
      glowY: '48%',
      glowColor: '#C9AA72',
      accentColor: '#DFBF84',
      scene: 'hackathon',
    }),
  },
  {
    filename: 'cultural-acoustic-dusk.svg',
    svg: buildEditorialSvg({
      id: 'cultural',
      bgTop: '#2D251C',
      bgBottom: '#151514',
      glowX: '44%',
      glowY: '24%',
      glowColor: '#ECC685',
      accentColor: '#C9AA72',
      scene: 'festival',
    }),
  },
  {
    filename: 'farewell-lantern-lawn.svg',
    svg: buildEditorialSvg({
      id: 'farewell',
      bgTop: '#28231C',
      bgBottom: '#131413',
      glowX: '50%',
      glowY: '35%',
      glowColor: '#E6C287',
      accentColor: '#C9AA72',
      scene: 'farewell',
    }),
  },
  {
    filename: 'friends-rooftop-dusk.svg',
    svg: buildEditorialSvg({
      id: 'friends',
      bgTop: '#2C2820',
      bgBottom: '#151615',
      glowX: '50%',
      glowY: '52%',
      glowColor: '#DCB97D',
      accentColor: '#E0BC87',
      scene: 'friends',
    }),
  },
  {
    filename: 'special-moments-golden.svg',
    svg: buildEditorialSvg({
      id: 'special',
      bgTop: '#29251D',
      bgBottom: '#141514',
      glowX: '50%',
      glowY: '45%',
      glowColor: '#C9AA72',
      accentColor: '#E0BC87',
      scene: 'moments',
    }),
  },
  {
    filename: 'library-evening-study.svg',
    svg: buildEditorialSvg({
      id: 'library',
      bgTop: '#23221C',
      bgBottom: '#141514',
      glowX: '50%',
      glowY: '62%',
      glowColor: '#E5BF80',
      accentColor: '#C9AA72',
      scene: 'library',
    }),
  },
  {
    filename: 'quad-autumn-walk.svg',
    svg: buildEditorialSvg({
      id: 'quad',
      bgTop: '#2E281F',
      bgBottom: '#161715',
      glowX: '50%',
      glowY: '40%',
      glowColor: '#E5C38A',
      accentColor: '#C9AA72',
      scene: 'quad',
    }),
  },
];

export function ensureSeedAssets(seedDir: string): void {
  if (!fs.existsSync(seedDir)) {
    fs.mkdirSync(seedDir, { recursive: true });
  }
  for (const asset of SEED_ASSETS) {
    const filePath = path.join(seedDir, asset.filename);
    fs.writeFileSync(filePath, asset.svg, 'utf8');
  }
}
