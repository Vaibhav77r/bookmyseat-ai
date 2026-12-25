import fs from 'node:fs';
import path from 'node:path';

const OUT = 'd:\\BookMySeat\\client\\public\\posters';
fs.mkdirSync(OUT, { recursive: true });

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

const wrap = (defs, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 900" width="600" height="900">
  <defs>
    <filter id="grain">
      <feTurbulence type="fractalNoise" baseFrequency="0.72" numOctaves="2" stitchTiles="stitch" />
      <feColorMatrix type="saturate" values="0" />
      <feComponentTransfer><feFuncA type="linear" slope="0.065"/></feComponentTransfer>
    </filter>
    ${defs}
  </defs>
  ${body}
  <rect width="600" height="900" filter="url(#grain)" opacity="0.65" pointer-events="none"/>
</svg>`;

// 1. Solaris Drift — ringed golden exoplanet, orbital halo, astronaut on obsidian ridge
{
  const r = rng(101);
  let stars = '';
  for (let i = 0; i < 160; i++) {
    const x = (r() * 600).toFixed(1);
    const y = (r() * 580).toFixed(1);
    const rad = (0.6 + r() * 1.6).toFixed(2);
    const op = (0.25 + r() * 0.7).toFixed(2);
    stars += `<circle cx="${x}" cy="${y}" r="${rad}" fill="#fff7e6" opacity="${op}"/>`;
  }
  const svg = wrap(
    `<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
       <stop offset="0%" stop-color="#050712"/>
       <stop offset="45%" stop-color="#111831"/>
       <stop offset="78%" stop-color="#3c2319"/>
       <stop offset="100%" stop-color="#0b090c"/>
     </linearGradient>
     <radialGradient id="sunGlow" cx="62%" cy="38%" r="48%">
       <stop offset="0%" stop-color="#fcd34d" stop-opacity="0.65"/>
       <stop offset="40%" stop-color="#d97706" stop-opacity="0.22"/>
       <stop offset="100%" stop-color="#050712" stop-opacity="0"/>
     </radialGradient>
     <radialGradient id="planet" cx="38%" cy="32%" r="65%">
       <stop offset="0%" stop-color="#fef3c7"/>
       <stop offset="28%" stop-color="#f59e0b"/>
       <stop offset="62%" stop-color="#92400e"/>
       <stop offset="100%" stop-color="#120c14"/>
     </radialGradient>
     <linearGradient id="ring" x1="0" y1="0" x2="1" y2="0.4">
       <stop offset="0%" stop-color="#fde68a" stop-opacity="0.08"/>
       <stop offset="32%" stop-color="#fbbf24" stop-opacity="0.72"/>
       <stop offset="68%" stop-color="#f59e0b" stop-opacity="0.42"/>
       <stop offset="100%" stop-color="#fef3c7" stop-opacity="0.06"/>
     </linearGradient>
     <filter id="blur20"><feGaussianBlur stdDeviation="20"/></filter>`,
    `<rect width="600" height="900" fill="url(#sky)"/>
     ${stars}
     <rect width="600" height="900" fill="url(#sunGlow)"/>
     <ellipse cx="325" cy="360" rx="340" ry="72" fill="none" stroke="url(#ring)" stroke-width="24" transform="rotate(-18 325 360)" opacity="0.65"/>
     <circle cx="325" cy="360" r="185" fill="url(#planet)"/>
     <path d="M 140 385 Q 315 315 510 345" fill="none" stroke="#180d14" stroke-width="18" opacity="0.28"/>
     <path d="M 148 425 Q 325 355 505 385" fill="none" stroke="#fef3c7" stroke-width="4" opacity="0.18"/>
     <path d="M 12 455 Q 325 365 615 268" fill="none" stroke="url(#ring)" stroke-width="28" stroke-linecap="round"/>
     <path d="M 28 450 Q 325 362 602 272" fill="none" stroke="#fff7ed" stroke-width="2" opacity="0.55"/>
     <!-- Orbital station ring -->
     <g transform="translate(150 220) rotate(-14)" opacity="0.85">
       <ellipse cx="0" cy="0" rx="58" ry="14" fill="none" stroke="#e2e8f0" stroke-width="2.5"/>
       <line x1="-58" y1="0" x2="58" y2="0" stroke="#94a3b8" stroke-width="1.5"/>
       <circle cx="0" cy="0" r="5" fill="#fbbf24"/>
     </g>
     <!-- Atmospheric haze -->
     <ellipse cx="300" cy="685" rx="380" ry="90" fill="#f59e0b" opacity="0.2" filter="url(#blur20)"/>
     <!-- Obsidian cliff silhouette -->
     <path d="M0,715 L95,692 L185,672 L272,665 L345,698 L442,728 L525,755 L600,740 L600,900 L0,900 Z" fill="#07080d"/>
     <path d="M0,765 L140,748 L295,775 L468,782 L600,762 L600,900 L0,900 Z" fill="#030407"/>
     <!-- Rim-lit lone astronaut silhouette -->
     <g transform="translate(268 575)">
       <ellipse cx="22" cy="96" rx="28" ry="5" fill="#000" opacity="0.55"/>
       <rect x="8" y="34" width="28" height="36" rx="8" fill="#0d111a" stroke="#fbbf24" stroke-width="1.5" stroke-opacity="0.7"/>
       <rect x="3" y="38" width="8" height="24" rx="3" fill="#0f172a"/>
       <path d="M12,70 L10,96 L18,96 L21,72 L25,96 L33,96 L31,70 Z" fill="#0b0f18"/>
       <circle cx="22" cy="20" r="14" fill="#0d111a" stroke="#fcd34d" stroke-width="1.5" stroke-opacity="0.8"/>
       <ellipse cx="25" cy="19" rx="9" ry="7" fill="#fbbf24" opacity="0.45"/>
       <ellipse cx="25" cy="19" rx="7" ry="5" fill="#1e293b"/>
     </g>`
  );
  fs.writeFileSync(path.join(OUT, 'solaris-drift.svg'), svg);
}

// 2. Monsoon Noir — rain-slicked neon city alley, glowing amber & teal reflections, umbrella silhouette
{
  const r = rng(202);
  let rain = '';
  for (let i = 0; i < 150; i++) {
    const x = r() * 600;
    const y = r() * 880;
    const len = 18 + r() * 34;
    rain += `<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${(x - 6).toFixed(1)}" y2="${(y + len).toFixed(1)}" stroke="#bae6fd" stroke-width="${(0.5 + r() * 0.7).toFixed(2)}" opacity="${(0.1 + r() * 0.25).toFixed(2)}"/>`;
  }
  let reflections = '';
  for (let i = 0; i < 24; i++) {
    const y = 600 + i * 13;
    const w = 36 + r() * 95;
    const x = 140 + r() * 280;
    const col = r() > 0.45 ? '#0ea5e9' : '#f59e0b';
    reflections += `<rect x="${x.toFixed(0)}" y="${y}" width="${w.toFixed(0)}" height="3" rx="1.5" fill="${col}" opacity="${(0.14 + r() * 0.34).toFixed(2)}"/>`;
  }
  const svg = wrap(
    `<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
       <stop offset="0%" stop-color="#04131c"/>
       <stop offset="52%" stop-color="#0a2433"/>
       <stop offset="72%" stop-color="#0b1720"/>
       <stop offset="100%" stop-color="#03070b"/>
     </linearGradient>
     <radialGradient id="mist" cx="50%" cy="56%" r="42%">
       <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.5"/>
       <stop offset="48%" stop-color="#f59e0b" stop-opacity="0.22"/>
       <stop offset="100%" stop-color="#04131c" stop-opacity="0"/>
     </radialGradient>
     <filter id="glow"><feGaussianBlur stdDeviation="14"/></filter>`,
    `<rect width="600" height="900" fill="url(#bg)"/>
     <rect width="600" height="900" fill="url(#mist)"/>
     <!-- Alley walls -->
     <polygon points="0,0 210,160 225,610 0,760" fill="#060f16"/>
     <polygon points="600,0 390,160 375,610 600,760" fill="#050d13"/>
     <!-- Glowing street lamps & neon signs -->
     <rect x="42" y="190" width="18" height="175" rx="4" fill="#0ea5e9" opacity="0.65" filter="url(#glow)"/>
     <rect x="48" y="200" width="8" height="150" rx="2" fill="#e0f2fe"/>
     <rect x="520" y="260" width="22" height="145" rx="4" fill="#f59e0b" opacity="0.7" filter="url(#glow)"/>
     <rect x="526" y="270" width="10" height="125" rx="2" fill="#fef3c7"/>
     <circle cx="300" cy="495" r="95" fill="#f59e0b" opacity="0.25" filter="url(#glow)"/>
     <circle cx="298" cy="410" r="14" fill="#fde68a" opacity="0.9"/>
     <circle cx="298" cy="410" r="46" fill="#f59e0b" opacity="0.32" filter="url(#glow)"/>
     <!-- Wet cobblestone floor -->
     <rect x="0" y="590" width="600" height="310" fill="#050b10" opacity="0.88"/>
     ${reflections}
     <!-- Lone silhouette with umbrella -->
     <g transform="translate(260 475)">
       <path d="M -28 28 Q 40 -26 108 28 Q 74 22 40 28 Q 6 22 -28 28 Z" fill="#04080d" stroke="#38bdf8" stroke-width="1.5" stroke-opacity="0.65"/>
       <line x1="40" y1="22" x2="40" y2="85" stroke="#1e293b" stroke-width="3"/>
       <path d="M22,55 C22,42 58,42 58,55 L68,155 L46,155 L44,195 L32,195 L34,155 L12,155 Z" fill="#03070b" stroke="#f59e0b" stroke-width="1" stroke-opacity="0.5"/>
       <ellipse cx="40" cy="200" rx="45" ry="6" fill="#000" opacity="0.6"/>
     </g>
     <!-- Rain streaks -->
     ${rain}`
  );
  fs.writeFileSync(path.join(OUT, 'monsoon-noir.svg'), svg);
}

// 3. Velvet Heist — emerald art-deco casino, golden chandelier light shafts, floating chips & vault
{
  let shafts = '';
  for (let i = -3; i <= 3; i++) {
    const x1 = 300 + i * 16;
    const x2 = 300 + i * 110;
    shafts += `<polygon points="${x1 - 12},120 ${x1 + 12},120 ${x2 + 52},900 ${x2 - 52},900" fill="#fde68a" opacity="${(0.055 - Math.abs(i) * 0.008).toFixed(3)}"/>`;
  }
  const svg = wrap(
    `<linearGradient id="velvet" x1="0" y1="0" x2="0" y2="1">
       <stop offset="0%" stop-color="#022c22"/>
       <stop offset="48%" stop-color="#064e3b"/>
       <stop offset="82%" stop-color="#022c22"/>
       <stop offset="100%" stop-color="#020f0b"/>
     </linearGradient>
     <radialGradient id="chGlow" cx="50%" cy="22%" r="48%">
       <stop offset="0%" stop-color="#fef3c7" stop-opacity="0.72"/>
       <stop offset="45%" stop-color="#d97706" stop-opacity="0.24"/>
       <stop offset="100%" stop-color="#022c22" stop-opacity="0"/>
     </radialGradient>`,
    `<rect width="600" height="900" fill="url(#velvet)"/>
     <rect width="600" height="900" fill="url(#chGlow)"/>
     <!-- Art-deco gold arches -->
     <path d="M55,900 L55,210 A245,205 0 0,1 545,210 L545,900" fill="none" stroke="#eab308" stroke-width="2" opacity="0.35"/>
     <path d="M90,900 L90,235 A210,175 0 0,1 510,235 L510,900" fill="none" stroke="#fbbf24" stroke-width="1.2" opacity="0.25"/>
     ${shafts}
     <!-- Chandelier silhouette -->
     <g transform="translate(300 100)">
       <line x1="0" y1="-100" x2="0" y2="0" stroke="#fde68a" stroke-width="3"/>
       <ellipse cx="0" cy="10" rx="115" ry="22" fill="none" stroke="#fbbf24" stroke-width="4" opacity="0.85"/>
       <ellipse cx="0" cy="48" rx="82" ry="18" fill="none" stroke="#fde68a" stroke-width="3" opacity="0.75"/>
       <ellipse cx="0" cy="82" rx="45" ry="12" fill="#fef3c7" opacity="0.8"/>
       <polygon points="-22,92 22,92 0,148" fill="#fef3c7" opacity="0.55"/>
     </g>
     <!-- Distant bank vault ring -->
     <g transform="translate(300 545)">
       <circle cx="0" cy="0" r="145" fill="#031a14" stroke="#d97706" stroke-width="8" opacity="0.9"/>
       <circle cx="0" cy="0" r="118" fill="none" stroke="#fbbf24" stroke-width="2" stroke-dasharray="10 10" opacity="0.55"/>
       <circle cx="0" cy="0" r="68" fill="#064e3b" stroke="#fde68a" stroke-width="3" opacity="0.7"/>
       <line x1="-62" y1="0" x2="62" y2="0" stroke="#fde68a" stroke-width="5"/>
       <line x1="0" y1="-62" x2="0" y2="62" stroke="#fde68a" stroke-width="5"/>
       <circle cx="0" cy="0" r="16" fill="#fbbf24"/>
     </g>
     <!-- Floating luxury diamond / ivory poker chips -->
     <g opacity="0.92">
       <ellipse cx="165" cy="705" rx="34" ry="12" fill="#fef3c7" stroke="#d97706" stroke-width="4" transform="rotate(-12 165 705)"/>
       <ellipse cx="440" cy="680" rx="38" ry="13" fill="#10b981" stroke="#fde68a" stroke-width="4" transform="rotate(14 440 680)"/>
       <ellipse cx="290" cy="785" rx="44" ry="15" fill="#0f172a" stroke="#fbbf24" stroke-width="5"/>
       <polygon points="300,320 330,362 300,404 270,362" fill="#ecfdf5" opacity="0.9"/>
       <polygon points="300,328 320,362 300,396 280,362" fill="#34d399" opacity="0.7"/>
     </g>`
  );
  fs.writeFileSync(path.join(OUT, 'velvet-heist.svg'), svg);
}

// 4. Whispering Pines — misty silver moonlit forest & lone glowing cabin window
{
  const r = rng(404);
  let trees = '';
  for (let i = 0; i < 24; i++) {
    const x = i * 28 - 10 + r() * 14;
    const h = 290 + r() * 210;
    const w = 22 + r() * 18;
    const topY = 740 - h;
    trees += `<polygon points="${x},${topY} ${x - w},760 ${x + w},760" fill="${i % 2 === 0 ? '#0b1020' : '#080c17'}"/>`;
  }
  const svg = wrap(
    `<linearGradient id="night" x1="0" y1="0" x2="0" y2="1">
       <stop offset="0%" stop-color="#0a0e1f"/>
       <stop offset="48%" stop-color="#1e2942"/>
       <stop offset="76%" stop-color="#0d1324"/>
       <stop offset="100%" stop-color="#03050a"/>
     </linearGradient>
     <radialGradient id="moonGlow" cx="50%" cy="28%" r="42%">
       <stop offset="0%" stop-color="#e0e7ff" stop-opacity="0.82"/>
       <stop offset="35%" stop-color="#818cf8" stop-opacity="0.28"/>
       <stop offset="100%" stop-color="#0a0e1f" stop-opacity="0"/>
     </radialGradient>
     <filter id="fog"><feGaussianBlur stdDeviation="24"/></filter>
     <filter id="winGlow"><feGaussianBlur stdDeviation="12"/></filter>`,
    `<rect width="600" height="900" fill="url(#night)"/>
     <rect width="600" height="900" fill="url(#moonGlow)"/>
     <circle cx="300" cy="250" r="88" fill="#e2e8f0" opacity="0.92"/>
     <circle cx="322" cy="238" r="78" fill="#c7d2fe" opacity="0.22"/>
     ${trees}
     <!-- Ground mist layers -->
     <ellipse cx="180" cy="690" rx="280" ry="52" fill="#818cf8" opacity="0.24" filter="url(#fog)"/>
     <ellipse cx="420" cy="720" rx="260" ry="48" fill="#cbd5e1" opacity="0.16" filter="url(#fog)"/>
     <!-- Foreground hill -->
     <path d="M0,745 Q290,695 600,750 L600,900 L0,900 Z" fill="#05070e"/>
     <!-- Lone cabin silhouette -->
     <g transform="translate(225 605)">
       <polygon points="75,0 -10,58 160,58" fill="#04060b"/>
       <rect x="8" y="56" width="134" height="86" fill="#05070e"/>
       <rect x="112" y="14" width="16" height="32" fill="#04060b"/>
       <!-- Eerie amber glowing window -->
       <rect x="44" y="80" width="38" height="34" rx="2" fill="#f59e0b" opacity="0.6" filter="url(#winGlow)"/>
       <rect x="52" y="86" width="22" height="22" fill="#fef3c7"/>
       <line x1="63" y1="86" x2="63" y2="108" stroke="#05070e" stroke-width="2"/>
       <line x1="52" y1="97" x2="74" y2="97" stroke="#05070e" stroke-width="2"/>
     </g>`
  );
  fs.writeFileSync(path.join(OUT, 'whispering-pines.svg'), svg);
}

// 5. Strings & Echoes — warm candlelit indie acoustic bokeh stage
{
  const r = rng(505);
  let bokeh = '';
  for (let i = 0; i < 42; i++) {
    const x = r() * 600;
    const y = 100 + r() * 620;
    const rad = 10 + r() * 34;
    const col = r() > 0.3 ? '#fbbf24' : '#fb923c';
    bokeh += `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${rad.toFixed(0)}" fill="${col}" opacity="${(0.06 + r() * 0.16).toFixed(2)}"/>`;
  }
  const svg = wrap(
    `<linearGradient id="warm" x1="0" y1="0" x2="0" y2="1">
       <stop offset="0%" stop-color="#1c0f08"/>
       <stop offset="45%" stop-color="#451a03"/>
       <stop offset="82%" stop-color="#1f0d05"/>
       <stop offset="100%" stop-color="#0b0502"/>
     </linearGradient>
     <radialGradient id="spot" cx="50%" cy="46%" r="50%">
       <stop offset="0%" stop-color="#fde68a" stop-opacity="0.58"/>
       <stop offset="50%" stop-color="#d97706" stop-opacity="0.18"/>
       <stop offset="100%" stop-color="#1c0f08" stop-opacity="0"/>
     </radialGradient>`,
    `<rect width="600" height="900" fill="url(#warm)"/>
     <rect width="600" height="900" fill="url(#spot)"/>
     ${bokeh}
     <!-- Acoustic soundwave arcs -->
     <circle cx="300" cy="480" r="145" fill="none" stroke="#fde68a" stroke-width="1.5" opacity="0.24"/>
     <circle cx="300" cy="480" r="198" fill="none" stroke="#fbbf24" stroke-width="1.2" opacity="0.16"/>
     <circle cx="300" cy="480" r="250" fill="none" stroke="#f59e0b" stroke-width="1" opacity="0.11"/>
     <!-- Acoustic guitar body silhouette -->
     <g transform="translate(300 495) rotate(-14)">
       <rect x="-12" y="-290" width="24" height="210" rx="5" fill="#130804" stroke="#f59e0b" stroke-width="1.5" stroke-opacity="0.45"/>
       <rect x="-20" y="-330" width="40" height="46" rx="6" fill="#130804"/>
       <path d="M0,-90 C78,-90 88,-20 52,18 C98,55 96,170 0,170 C-96,170 -98,55 -52,18 C-88,-20 -78,-90 0,-90 Z" fill="#100603" stroke="#fbbf24" stroke-width="2" stroke-opacity="0.6"/>
       <circle cx="0" cy="-6" r="34" fill="#451a03" stroke="#fde68a" stroke-width="2.5" opacity="0.88"/>
       <rect x="-28" y="72" width="56" height="10" rx="3" fill="#fde68a" opacity="0.65"/>
       <line x1="-6" y1="-280" x2="-6" y2="72" stroke="#fef3c7" stroke-width="0.9" opacity="0.5"/>
       <line x1="0" y1="-280" x2="0" y2="72" stroke="#fef3c7" stroke-width="0.9" opacity="0.5"/>
       <line x1="6" y1="-280" x2="6" y2="72" stroke="#fef3c7" stroke-width="0.9" opacity="0.5"/>
     </g>
     <!-- Warm stage candles -->
     <rect x="0" y="765" width="600" height="135" fill="#090402"/>
     <circle cx="110" cy="762" r="5" fill="#fef3c7"/><circle cx="170" cy="766" r="4" fill="#fde68a"/>
     <circle cx="430" cy="764" r="5" fill="#fef3c7"/><circle cx="490" cy="760" r="4" fill="#fde68a"/>`
  );
  fs.writeFileSync(path.join(OUT, 'strings-echoes.svg'), svg);
}

// 6. Late Night Roast & Improv — moody brick club, single vintage mic & dramatic warm spotlight cone
{
  let bricks = '';
  for (let row = 0; row < 28; row++) {
    const y = row * 34;
    const offset = row % 2 === 0 ? 0 : 32;
    for (let col = -1; col < 10; col++) {
      bricks += `<rect x="${col * 72 + offset}" y="${y}" width="66" height="28" rx="3" fill="#2c120d" opacity="0.35"/>`;
    }
  }
  const svg = wrap(
    `<linearGradient id="club" x1="0" y1="0" x2="0" y2="1">
       <stop offset="0%" stop-color="#140907"/>
       <stop offset="55%" stop-color="#29120b"/>
       <stop offset="100%" stop-color="#090403"/>
     </linearGradient>
     <radialGradient id="cone" cx="50%" cy="46%" r="54%">
       <stop offset="0%" stop-color="#ffedd5" stop-opacity="0.48"/>
       <stop offset="48%" stop-color="#f97316" stop-opacity="0.22"/>
       <stop offset="100%" stop-color="#140907" stop-opacity="0"/>
     </radialGradient>`,
    `<rect width="600" height="900" fill="url(#club)"/>
     ${bricks}
     <rect width="600" height="900" fill="url(#cone)"/>
     <!-- Spotlight cone -->
     <polygon points="245,0 355,0 515,790 85,790" fill="#fb923c" opacity="0.16"/>
     <polygon points="270,0 330,0 430,790 170,790" fill="#ffedd5" opacity="0.09"/>
     <!-- Stage ellipse -->
     <ellipse cx="300" cy="790" rx="220" ry="38" fill="#fb923c" opacity="0.26"/>
     <ellipse cx="300" cy="790" rx="150" ry="22" fill="#fed7aa" opacity="0.18"/>
     <!-- Vintage studio microphone -->
     <g transform="translate(300 415)">
       <rect x="-32" y="-76" width="64" height="106" rx="30" fill="#18181b" stroke="#fb923c" stroke-width="4"/>
       <line x1="-26" y1="-48" x2="26" y2="-48" stroke="#fdba74" stroke-width="3" opacity="0.8"/>
       <line x1="-29" y1="-28" x2="29" y2="-28" stroke="#fdba74" stroke-width="3" opacity="0.8"/>
       <line x1="-29" y1="-8" x2="29" y2="-8" stroke="#fdba74" stroke-width="3" opacity="0.8"/>
       <line x1="-25" y1="12" x2="25" y2="12" stroke="#fdba74" stroke-width="3" opacity="0.8"/>
       <path d="M-42,-16 A42,60 0 0,0 42,-16" fill="none" stroke="#94a3b8" stroke-width="6"/>
       <rect x="-8" y="42" width="16" height="335" fill="#0f0f12" stroke="#fdba74" stroke-width="1" stroke-opacity="0.4"/>
       <ellipse cx="0" cy="375" rx="68" ry="12" fill="#09090b" stroke="#fb923c" stroke-width="2" stroke-opacity="0.5"/>
     </g>`
  );
  fs.writeFileSync(path.join(OUT, 'laugh-circuit.svg'), svg);
}

// 7. Dynasty of Light — opulent crimson velvet theatre curtains & golden proscenium arch
{
  const svg = wrap(
    `<linearGradient id="stage" x1="0" y1="0" x2="0" y2="1">
       <stop offset="0%" stop-color="#1d070c"/>
       <stop offset="48%" stop-color="#581020"/>
       <stop offset="82%" stop-color="#1e060b"/>
       <stop offset="100%" stop-color="#090204"/>
     </linearGradient>
     <radialGradient id="goldCore" cx="50%" cy="52%" r="48%">
       <stop offset="0%" stop-color="#fef08a" stop-opacity="0.85"/>
       <stop offset="40%" stop-color="#eab308" stop-opacity="0.34"/>
       <stop offset="100%" stop-color="#1d070c" stop-opacity="0"/>
     </radialGradient>
     <filter id="mist"><feGaussianBlur stdDeviation="20"/></filter>`,
    `<rect width="600" height="900" fill="url(#stage)"/>
     <rect width="600" height="900" fill="url(#goldCore)"/>
     <!-- Palace of glass silhouette inside stage -->
     <g transform="translate(300 585)" opacity="0.8">
       <path d="M-110,120 L-110,-20 L-70,-50 L-70,-120 L0,-215 L70,-120 L70,-50 L110,-20 L110,120 Z" fill="#1b070c" stroke="#fde047" stroke-width="2" stroke-opacity="0.65"/>
       <ellipse cx="0" cy="-70" rx="22" ry="42" fill="#fef08a" opacity="0.65"/>
       <ellipse cx="-52" cy="18" rx="14" ry="30" fill="#fbbf24" opacity="0.5"/>
       <ellipse cx="52" cy="18" rx="14" ry="30" fill="#fbbf24" opacity="0.5"/>
     </g>
     <!-- Stage mist -->
     <ellipse cx="300" cy="710" rx="310" ry="60" fill="#fef08a" opacity="0.28" filter="url(#mist)"/>
     <!-- Golden proscenium arch -->
     <path d="M0,0 L600,0 L600,900 L505,900 L505,280 A205,210 0 0,0 95,280 L95,900 L0,900 Z" fill="#3b0714"/>
     <path d="M95,900 L95,280 A205,210 0 0,1 505,280 L505,900" fill="none" stroke="#eab308" stroke-width="10"/>
     <path d="M112,900 L112,285 A188,192 0 0,1 488,285 L488,900" fill="none" stroke="#fef08a" stroke-width="2" opacity="0.7"/>
     <!-- Crimson curtain drapes -->
     <path d="M0,0 L165,0 Q132,320 95,520 Q72,720 0,880 Z" fill="#7f1d1d" opacity="0.88"/>
     <path d="M600,0 L435,0 Q468,320 505,520 Q528,720 600,880 Z" fill="#7f1d1d" opacity="0.88"/>
     <rect x="0" y="750" width="600" height="150" fill="#090204"/>`
  );
  fs.writeFileSync(path.join(OUT, 'dynasty-of-light.svg'), svg);
}

// 8. Apex Arena: Grand Finals — futuristic electric cyan & amber esports stadium
{
  const svg = wrap(
    `<linearGradient id="arena" x1="0" y1="0" x2="0" y2="1">
       <stop offset="0%" stop-color="#020617"/>
       <stop offset="48%" stop-color="#082f49"/>
       <stop offset="82%" stop-color="#0f172a"/>
       <stop offset="100%" stop-color="#020617"/>
     </linearGradient>
     <radialGradient id="cyan" cx="30%" cy="42%" r="48%">
       <stop offset="0%" stop-color="#22d3ee" stop-opacity="0.55"/>
       <stop offset="100%" stop-color="#020617" stop-opacity="0"/>
     </radialGradient>
     <radialGradient id="amber" cx="72%" cy="42%" r="46%">
       <stop offset="0%" stop-color="#f59e0b" stop-opacity="0.48"/>
       <stop offset="100%" stop-color="#020617" stop-opacity="0"/>
     </radialGradient>
     <filter id="glow"><feGaussianBlur stdDeviation="12"/></filter>`,
    `<rect width="600" height="900" fill="url(#arena)"/>
     <rect width="600" height="900" fill="url(#cyan)"/>
     <rect width="600" height="900" fill="url(#amber)"/>
     <!-- Perspective grid floor -->
     <g stroke="#22d3ee" stroke-width="1" opacity="0.24">
       <line x1="300" y1="540" x2="0" y2="900"/>
       <line x1="300" y1="540" x2="150" y2="900"/>
       <line x1="300" y1="540" x2="300" y2="900"/>
       <line x1="300" y1="540" x2="450" y2="900"/>
       <line x1="300" y1="540" x2="600" y2="900"/>
       <line x1="0" y1="640" x2="600" y2="640"/>
       <line x1="0" y1="710" x2="600" y2="710"/>
       <line x1="0" y1="795" x2="600" y2="795"/>
     </g>
     <!-- Diagonal stage light beams -->
     <polygon points="80,0 135,0 320,660 220,660" fill="#22d3ee" opacity="0.16"/>
     <polygon points="520,0 465,0 280,660 380,660" fill="#f59e0b" opacity="0.16"/>
     <!-- Championship hexagonal arena screen & trophy silhouette -->
     <polygon points="300,190 485,295 485,505 300,610 115,505 115,295" fill="none" stroke="#22d3ee" stroke-width="5" opacity="0.85"/>
     <polygon points="300,220 458,310 458,490 300,580 142,490 142,310" fill="#061224" stroke="#f59e0b" stroke-width="2.5" opacity="0.85"/>
     <!-- Glowing championship trophy -->
     <g transform="translate(300 400)">
       <circle cx="0" cy="-10" r="65" fill="#fbbf24" opacity="0.22" filter="url(#glow)"/>
       <path d="M-42,-68 L42,-68 L28,12 L-28,12 Z" fill="#f8fafc" stroke="#fbbf24" stroke-width="3"/>
       <path d="M-42,-58 Q-72,-45 -58,-12 Q-48,4 -28,-6" fill="none" stroke="#fbbf24" stroke-width="5"/>
       <path d="M42,-58 Q72,-45 58,-12 Q48,4 28,-6" fill="none" stroke="#fbbf24" stroke-width="5"/>
       <rect x="-12" y="12" width="24" height="44" fill="#fbbf24"/>
       <polygon points="-46,82 46,82 32,56 -32,56" fill="#0f172a" stroke="#22d3ee" stroke-width="2.5"/>
     </g>
     <!-- Cheering arena crowd silhouette -->
     <path d="M0,900 L0,810 L25,790 L55,815 L88,785 L120,812 L156,796 L194,818 L240,788 L285,815 L330,792 L378,818 L420,788 L468,815 L515,790 L562,812 L600,794 L600,900 Z" fill="#020617"/>`
  );
  fs.writeFileSync(path.join(OUT, 'apex-arena.svg'), svg);
}

console.log('Generated 8 bespoke SVG posters in', OUT);
