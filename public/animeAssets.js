(() => {
  // 已生成之高品質二次元遊戲美術路徑（由 Express 靜態供應，零外部破圖風險）
  const GENERATED_ASSETS = {
    loginBanner: '/src/assets/images/anime_login_banner_1796867196751.jpg',
    bosses: {
      1: '/src/assets/images/boss_lava_empress_1796867193615.jpg',
      2: '/src/assets/images/boss_storm_queen_1796867193240.jpg',
      3: '/src/assets/images/boss_phoenix_maiden_1796867193981.jpg',
      4: '/src/assets/images/boss_starlight_dragon_1796867195082.jpg'
    },
    // 從五人二次元戰隊主視覺精準對應五位職業少女頭像區域（object-position / 裁切座標）
    classAvatars: {
      berserker: { src: '/src/assets/images/anime_login_banner_1796867196751.jpg', cropX: 0.255, cropY: 0.22, cropW: 0.165, cropH: 0.34, bgPos: '32% 33%', accent: '#f43f5e', label: '緋瞳狂刃姬' },
      paladin:   { src: '/src/assets/images/anime_login_banner_1796867196751.jpg', cropX: 0.425, cropY: 0.22, cropW: 0.165, cropH: 0.34, bgPos: '50% 33%', accent: '#38bdf8', label: '銀翼聖盾姬' },
      ranger:    { src: '/src/assets/images/anime_login_banner_1796867196751.jpg', cropX: 0.085, cropY: 0.23, cropW: 0.165, cropH: 0.34, bgPos: '15% 34%', accent: '#2dd4bf', label: '蒼音蔥歌姬' },
      arcanist:  { src: '/src/assets/images/anime_login_banner_1796867196751.jpg', cropX: 0.625, cropY: 0.22, cropW: 0.165, cropH: 0.34, bgPos: '71% 33%', accent: '#c084fc', label: '幻想巫女姬' },
      alchemist: { src: '/src/assets/images/anime_login_banner_1796867196751.jpg', cropX: 0.790, cropY: 0.22, cropW: 0.165, cropH: 0.34, bgPos: '88% 34%', accent: '#a855f7', label: '紫羅煉金姬' }
    },
    // 三大看板指引精靈（初音 / 夢子 / 東方蕾米）高解析獨立立繪
    guides: {
      miku:    '/src/assets/images/anime_guide_miku_1796868268318.jpg',
      yumeko:  '/src/assets/images/anime_guide_yumeko_1796868268585.jpg',
      remilia: '/src/assets/images/anime_guide_remilia_1796868269023.jpg'
    }
  };

  const RARITY_GLOW = {
    common:    { ring: '#94a3b8', bg1: '#1e293b', bg2: '#0f172a', glow: '#cbd5e1' },
    rare:      { ring: '#38bdf8', bg1: '#0c2742', bg2: '#0b1628', glow: '#38bdf8' },
    epic:      { ring: '#c084fc', bg1: '#2a1242', bg2: '#130c24', glow: '#d946ef' },
    legendary: { ring: '#facc15', bg1: '#422808', bg2: '#1c1206', glow: '#fbbf24' }
  };

  // Game-icons.net / Lucide 風格向量路徑庫（64x64 viewBox），每種裝備搭配發光濾鏡與高光漸層
  const VECTOR_ICON_PATHS = {
    leek: `
      <path d="M18 52 L34 32 L39 36 L23 55 Z" fill="#f8fafc" stroke="#14532d" stroke-width="1.8" stroke-linejoin="round"/>
      <path d="M33 33 L48 12 C51 14 52 17 49 21 L38 36 Z" fill="url(#gMain)" stroke="#ecfdf5" stroke-width="1.5"/>
      <path d="M35 31 L39 10 C42 9 45 11 45 15 L40 33 Z" fill="#4ade80" stroke="#dcfce7" stroke-width="1.3"/>
      <circle cx="19" cy="21" r="3" fill="#2dd4bf"/><path d="M22 21 V11 L30 9 V14 L24 16 V21" stroke="#5eead4" stroke-width="2" fill="none" stroke-linecap="round"/>
      <circle cx="48" cy="42" r="2.2" fill="#fde047"/>
    `,
    gamble_card: `
      <rect x="16" y="14" width="24" height="34" rx="4" transform="rotate(-12 28 31)" fill="#f8fafc" stroke="#be123c" stroke-width="2"/>
      <rect x="24" y="15" width="24" height="34" rx="4" transform="rotate(10 36 32)" fill="#1e1b2e" stroke="#f43f5e" stroke-width="2"/>
      <path d="M36 23 L42 32 L36 41 L30 32 Z" fill="url(#gMain)" stroke="#fecdd3" stroke-width="1.2"/>
      <path d="M14 48 L52 14" stroke="#fda4af" stroke-width="2.5" stroke-linecap="round" opacity="0.85"/>
    `,
    gamble_chip: `
      <circle cx="32" cy="32" r="21" fill="#9f1239" stroke="#facc15" stroke-width="3.2"/>
      <circle cx="32" cy="32" r="14" fill="#1e1b2e" stroke="#fda4af" stroke-width="1.8" stroke-dasharray="5 3"/>
      <path d="M32 21 L39 32 L32 43 L25 32 Z" fill="#f43f5e" stroke="#fef08a" stroke-width="1.4"/>
      <circle cx="32" cy="12" r="2.2" fill="#fef08a"/><circle cx="32" cy="52" r="2.2" fill="#fef08a"/>
      <circle cx="12" cy="32" r="2.2" fill="#fef08a"/><circle cx="52" cy="32" r="2.2" fill="#fef08a"/>
    `,
    gungnir: `
      <path d="M12 52 L42 22" stroke="#9f1239" stroke-width="4.2" stroke-linecap="round"/>
      <path d="M14 50 L40 24" stroke="#fda4af" stroke-width="1.4" stroke-linecap="round"/>
      <path d="M34 22 L54 10 L42 30 L38 26 Z" fill="#e11d48" stroke="#fef08a" stroke-width="1.8" stroke-linejoin="round"/>
      <path d="M27 25 C22 19 16 20 14 25 C20 26 24 28 28 31 Z" fill="#be123c" stroke="#fecdd3" stroke-width="1.2"/>
      <path d="M39 37 C45 42 44 48 39 50 C38 44 36 40 33 36 Z" fill="#be123c" stroke="#fecdd3" stroke-width="1.2"/>
      <circle cx="48" cy="16" r="2.4" fill="#ffffff"/>
    `,
    crimson_tea: `
      <path d="M14 28 H44 C44 43 38 49 29 49 C20 49 14 43 14 28 Z" fill="#f8fafc" stroke="#f43f5e" stroke-width="2"/>
      <path d="M44 31 C51 31 51 42 43 42" fill="none" stroke="#f8fafc" stroke-width="2.6" stroke-linecap="round"/>
      <ellipse cx="29" cy="29" rx="13" ry="3.5" fill="#e11d48"/>
      <path d="M10 51 H48" stroke="#facc15" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M23 20 Q25 14 23 10 M31 19 Q33 13 31 9 M38 21 Q40 15 38 11" stroke="#fda4af" stroke-width="1.8" fill="none" stroke-linecap="round"/>
    `,
    gohei: `
      <path d="M20 53 L42 15" stroke="#fde68a" stroke-width="4" stroke-linecap="round"/>
      <path d="M36 14 L50 18 L43 26 L53 31 L42 37 L46 43 L34 38 L39 30 L31 25 Z" fill="#ffffff" stroke="#ef4444" stroke-width="2" stroke-linejoin="round"/>
      <circle cx="22" cy="24" r="7" fill="#ef4444" stroke="#fef08a" stroke-width="1.6"/>
      <path d="M22 17 A7 7 0 0 1 22 31 A3.5 3.5 0 0 1 22 24 A3.5 3.5 0 0 0 22 17 Z" fill="#ffffff"/>
    `,
    axe: `
      <path d="M18 52 L44 16" stroke="#b45309" stroke-width="4.5" stroke-linecap="round"/>
      <path d="M33 15 C45 10 55 18 52 33 C44 31 37 26 33 15 Z" fill="url(#gMain)" stroke="#f8fafc" stroke-width="1.8"/>
      <path d="M29 22 C21 20 15 26 17 34 C22 33 27 29 29 22 Z" fill="#cbd5e1" stroke="#f8fafc" stroke-width="1.4"/>
    `,
    hammer: `
      <path d="M19 52 L41 24" stroke="#92400e" stroke-width="4.5" stroke-linecap="round"/>
      <rect x="28" y="10" width="24" height="16" rx="3" transform="rotate(36 40 18)" fill="url(#gMain)" stroke="#f8fafc" stroke-width="1.8"/>
      <path d="M35 16 L46 24" stroke="#fef08a" stroke-width="2" stroke-linecap="round"/>
    `,
    greatsword: `
      <path d="M17 50 L27 40 L21 34 L48 11 L53 16 L30 43 L24 37 Z" fill="url(#gMain)" stroke="#ffffff" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M18 35 L30 47" stroke="#facc15" stroke-width="4" stroke-linecap="round"/>
      <path d="M13 52 L22 43" stroke="#92400e" stroke-width="4" stroke-linecap="round"/>
      <circle cx="13" cy="52" r="3" fill="#facc15"/>
    `,
    sword: `
      <path d="M22 44 L48 12 L52 16 L26 48 Z" fill="url(#gMain)" stroke="#f8fafc" stroke-width="1.6"/>
      <path d="M18 39 L29 50" stroke="#fbbf24" stroke-width="3.5" stroke-linecap="round"/>
      <path d="M14 52 L22 44" stroke="#78350f" stroke-width="3.5" stroke-linecap="round"/>
    `,
    lance: `
      <path d="M14 53 L44 23" stroke="#cbd5e1" stroke-width="3.5" stroke-linecap="round"/>
      <path d="M38 19 L54 10 L45 26 Z" fill="url(#gMain)" stroke="#ffffff" stroke-width="1.6"/>
      <path d="M33 24 L40 31" stroke="#facc15" stroke-width="3" stroke-linecap="round"/>
    `,
    bow: `
      <path d="M20 14 C44 18 48 44 20 50" fill="none" stroke="url(#gMain)" stroke-width="4.5" stroke-linecap="round"/>
      <line x1="21" y1="15" x2="21" y2="49" stroke="#e2e8f0" stroke-width="1.6"/>
      <line x1="16" y1="32" x2="50" y2="32" stroke="#fef08a" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M45 27 L53 32 L45 37 Z" fill="#facc15"/>
    `,
    staff: `
      <path d="M17 52 L42 22" stroke="#d97706" stroke-width="4" stroke-linecap="round"/>
      <circle cx="45" cy="18" r="9" fill="url(#gMain)" stroke="#fef08a" stroke-width="2"/>
      <circle cx="43" cy="15" r="3" fill="#ffffff" opacity="0.75"/>
      <path d="M34 14 L38 18 M53 26 L56 29" stroke="#fde047" stroke-width="2" stroke-linecap="round"/>
    `,
    book: `
      <rect x="15" y="13" width="34" height="38" rx="4" fill="url(#gMain)" stroke="#fef08a" stroke-width="2"/>
      <line x1="22" y1="14" x2="22" y2="50" stroke="#fef08a" stroke-width="2"/>
      <polygon points="36,21 38.5,28 45,28 40,32.5 42,39 36,35 30,39 32,32.5 27,28 33.5,28" fill="#fef08a"/>
    `,
    towershield: `
      <path d="M16 14 L32 10 L48 14 L46 36 C45 45 38 51 32 54 C26 51 19 45 18 36 Z" fill="url(#gMain)" stroke="#f8fafc" stroke-width="2.2"/>
      <path d="M32 15 V49 M20 28 H44" stroke="#fef08a" stroke-width="2.5" opacity="0.85"/>
    `,
    potion: `
      <rect x="26" y="10" width="12" height="6" rx="2" fill="#e2e8f0" stroke="#64748b" stroke-width="1.5"/>
      <path d="M28 16 V23 L16 37 C14 45 20 53 32 53 C44 53 50 45 48 37 L36 23 V16 Z" fill="url(#gMain)" stroke="#f8fafc" stroke-width="2"/>
      <path d="M21 38 Q32 34 43 38 C44 45 39 49 32 49 C25 49 20 45 21 38 Z" fill="#ffffff" opacity="0.28"/>
      <circle cx="26" cy="36" r="2.8" fill="#ffffff" opacity="0.7"/>
    `,
    food: `
      <ellipse cx="32" cy="40" rx="20" ry="11" fill="#b45309" stroke="#fef3c7" stroke-width="2"/>
      <ellipse cx="32" cy="35" rx="16" ry="8" fill="url(#gMain)" stroke="#fde68a" stroke-width="1.6"/>
      <path d="M23 21 Q25 14 23 10 M32 19 Q34 12 32 8 M41 21 Q43 14 41 10" stroke="#fde68a" stroke-width="2" fill="none" stroke-linecap="round"/>
    `,
    whetstone: `
      <polygon points="12,38 26,20 52,26 38,44" fill="url(#gMain)" stroke="#f8fafc" stroke-width="2" stroke-linejoin="round"/>
      <path d="M22 33 L42 29" stroke="#fef08a" stroke-width="2.2" stroke-linecap="round"/>
      <circle cx="47" cy="18" r="2.5" fill="#fde047"/>
    `,
    feather: `
      <path d="M16 50 C18 32 30 16 49 12 C47 31 35 44 16 50 Z" fill="url(#gMain)" stroke="#ecfdf5" stroke-width="1.8"/>
      <path d="M14 52 L46 16" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/>
    `,
    quiver: `
      <path d="M22 22 L42 22 L38 52 L26 52 Z" fill="#92400e" stroke="#fde68a" stroke-width="2"/>
      <path d="M26 22 L21 11 M32 22 L32 9 M38 22 L43 11" stroke="#fef08a" stroke-width="2.6" stroke-linecap="round"/>
      <rect x="23" y="31" width="18" height="6" fill="url(#gMain)"/>
    `,
    banner: `
      <line x1="18" y1="10" x2="18" y2="54" stroke="#e2e8f0" stroke-width="3.5" stroke-linecap="round"/>
      <path d="M20 13 L50 18 L43 29 L50 40 L20 38 Z" fill="url(#gMain)" stroke="#fef08a" stroke-width="1.8"/>
      <circle cx="18" cy="10" r="3" fill="#facc15"/>
    `,
    totem: `
      <rect x="20" y="13" width="24" height="39" rx="5" fill="url(#gMain)" stroke="#fde68a" stroke-width="2"/>
      <circle cx="27" cy="25" r="3" fill="#fef08a"/><circle cx="37" cy="25" r="3" fill="#fef08a"/>
      <path d="M25 36 H39 M27 42 H37" stroke="#fef08a" stroke-width="2.4" stroke-linecap="round"/>
    `,
    cauldron: `
      <ellipse cx="32" cy="23" rx="16" ry="5" fill="url(#gMain)" stroke="#f0abfc" stroke-width="1.8"/>
      <path d="M16 23 C14 39 20 50 32 50 C44 50 50 39 48 23 Z" fill="#334155" stroke="#cbd5e1" stroke-width="2"/>
      <circle cx="27" cy="15" r="3" fill="#e879f9"/><circle cx="37" cy="12" r="2.2" fill="#4ade80"/>
    `,
    gem: `
      <polygon points="32,10 50,24 43,49 21,49 14,24" fill="url(#gMain)" stroke="#ffffff" stroke-width="2" stroke-linejoin="round"/>
      <polygon points="32,16 42,26 32,42 22,26" fill="#ffffff" opacity="0.28"/>
    `
  };

  const svgUrlCache = new Map();
  const bossFallbackCache = new Map();
  const classFallbackCache = new Map();
  const loadedImageCache = new Map();

  function classifyVectorKind(def) {
    if (!def) return 'gem';
    const n = def.name || '';
    if (n.includes('岡格尼爾') || (n.includes('紅魔') && n.includes('槍'))) return 'gungnir';
    if (n.includes('紅月紅茶') || n.includes('紅茶')) return 'crimson_tea';
    if (n.includes('籌碼')) return 'gamble_chip';
    if (n.includes('大蔥') || n.includes('蔥')) return 'leek';
    if (n.includes('賭牌') || n.includes('撲克') || n.includes('同花順') || n.includes('王牌')) return 'gamble_card';
    if (n.includes('御幣') || (n.includes('符') && def.cls === 'arcanist')) return 'gohei';
    if (def.type === 'food') return 'food';
    if (n.includes('斧') || n.includes('鐮')) return 'axe';
    if (n.includes('鎚') || n.includes('錘') || n.includes('鐘')) return 'hammer';
    if (n.includes('巨劍') || n.includes('大劍') || n.includes('長刀') || n.includes('聖劍') || n.includes('闊劍')) return 'greatsword';
    if (n.includes('劍') || n.includes('刃') || n.includes('匕') || n.includes('刀')) return 'sword';
    if (n.includes('槍') || n.includes('戟') || n.includes('矛') || n.includes('針')) return 'lance';
    if (n.includes('弓') || n.includes('弩') || n.includes('箭塔')) return 'bow';
    if (n.includes('杖') || n.includes('燈') || n.includes('砲')) return 'staff';
    if (n.includes('書') || n.includes('卷') || n.includes('聖典') || n.includes('法典') || n.includes('祈禱')) return 'book';
    if (def.type === 'armor' || n.includes('盾') || n.includes('鎧') || n.includes('甲') || n.includes('壁壘') || n.includes('罩') || n.includes('袍') || n.includes('盔')) return 'towershield';
    if (def.type === 'potion' || n.includes('瓶') || n.includes('藥') || n.includes('飲') || n.includes('液') || n.includes('杯') || n.includes('盃') || n.includes('水') || n.includes('壺') || n.includes('泉') || n.includes('露')) return 'potion';
    if (n.includes('磨刀石') || n.includes('磨石') || n.includes('研缽')) return 'whetstone';
    if (n.includes('羽') || n.includes('翼')) return 'feather';
    if (n.includes('箭袋') || n.includes('箭匣')) return 'quiver';
    if (n.includes('旗') || n.includes('披風') || n.includes('斗篷')) return 'banner';
    if (n.includes('圖騰') || n.includes('鬼面') || n.includes('碑') || n.includes('鼓') || n.includes('號角') || n.includes('笛')) return 'totem';
    if (n.includes('坩堝') || n.includes('鍋') || n.includes('爐') || n.includes('蒸餾') || n.includes('釜')) return 'cauldron';
    return 'gem';
  }

  function svgToDataUri(svgStr) {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgStr.replace(/\s+/g, ' ').trim());
  }

  /**
   * 生成精緻向量 SVG 裝備圖示（具備稀有度光暈濾鏡、漸層背景與團隊連攜星芒）
   */
  function buildItemSvgDataUrl(def) {
    if (!def) return '';
    if (svgUrlCache.has(def.key)) return svgUrlCache.get(def.key);

    const kind = classifyVectorKind(def);
    const rg = RARITY_GLOW[def.rarity] || RARITY_GLOW.common;
    const baseColor = def.color || rg.ring;
    const body = VECTOR_ICON_PATHS[kind] || VECTOR_ICON_PATHS.gem;
    const coopOverlay = def.coopSynergy
      ? `<circle cx="52" cy="12" r="6" fill="#d946ef" opacity="0.92"/><text x="52" y="15.5" font-size="9" font-weight="bold" text-anchor="middle" fill="#ffffff">✦</text>`
      : '';

    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
        <defs>
          <radialGradient id="gBg" cx="50%" cy="42%" r="60%">
            <stop offset="0%" stop-color="${rg.bg1}"/>
            <stop offset="100%" stop-color="${rg.bg2}"/>
          </radialGradient>
          <linearGradient id="gMain" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#ffffff" stop-opacity="0.92"/>
            <stop offset="35%" stop-color="${baseColor}"/>
            <stop offset="100%" stop-color="${rg.ring}"/>
          </linearGradient>
          <filter id="glow" x="-25%" y="-25%" width="150%" height="150%">
            <feDropShadow dx="0" dy="0" stdDeviation="2.4" flood-color="${rg.glow}" flood-opacity="0.72"/>
          </filter>
        </defs>
        <rect x="2" y="2" width="60" height="60" rx="12" fill="url(#gBg)" stroke="${rg.ring}" stroke-width="2.4"/>
        <rect x="5" y="5" width="54" height="54" rx="9" fill="none" stroke="#ffffff" stroke-opacity="0.12" stroke-width="1"/>
        <g filter="url(#glow)">${body}</g>
        ${coopOverlay}
      </svg>
    `;
    const url = svgToDataUri(svg);
    svgUrlCache.set(def.key, url);
    return url;
  }

  /**
   * 二次元職業頭像 SVG 備援（若外部/主圖載入失敗時無縫退回）
   */
  function getClassFallbackSvg(classId) {
    if (classFallbackCache.has(classId)) return classFallbackCache.get(classId);
    const meta = GENERATED_ASSETS.classAvatars[classId] || { accent: '#facc15', label: '勇者' };
    const palettes = {
      berserker: { hair: '#1e1b2e', eyes: '#f43f5e', ribbon: '#e11d48', bg: '#3b0a18' },
      paladin:   { hair: '#e2e8f0', eyes: '#38bdf8', ribbon: '#facc15', bg: '#0c2340' },
      ranger:    { hair: '#2dd4bf', eyes: '#06b6d4', ribbon: '#f43f5e', bg: '#06332f' },
      arcanist:  { hair: '#271929', eyes: '#ef4444', ribbon: '#dc2626', bg: '#2e1042' },
      alchemist: { hair: '#c084fc', eyes: '#e879f9', ribbon: '#6b21a8', bg: '#220f38' }
    };
    const p = palettes[classId] || palettes.ranger;
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
        <defs>
          <radialGradient id="cbg" cx="50%" cy="40%" r="65%">
            <stop offset="0%" stop-color="${meta.accent}" stop-opacity="0.45"/>
            <stop offset="100%" stop-color="${p.bg}"/>
          </radialGradient>
        </defs>
        <rect width="64" height="64" rx="14" fill="url(#cbg)"/>
        <path d="M12 58 C12 34 18 14 32 14 C46 14 52 34 52 58 Z" fill="${p.hair}"/>
        <circle cx="32" cy="34" r="15" fill="#fde8d8"/>
        <path d="M16 30 C18 14 46 14 48 30 C42 24 36 22 32 27 C28 22 22 24 16 30 Z" fill="${p.hair}"/>
        <ellipse cx="26" cy="36" rx="3.2" ry="3.8" fill="${p.eyes}"/><circle cx="25" cy="34.5" r="1.2" fill="#fff"/>
        <ellipse cx="38" cy="36" rx="3.2" ry="3.8" fill="${p.eyes}"/><circle cx="37" cy="34.5" r="1.2" fill="#fff"/>
        <path d="M29 43 Q32 45.5 35 43" stroke="#d97757" stroke-width="1.6" fill="none" stroke-linecap="round"/>
        <path d="M24 15 L32 19 L40 15 L36 10 L32 14 L28 10 Z" fill="${p.ribbon}"/>
      </svg>
    `;
    const url = svgToDataUri(svg);
    classFallbackCache.set(classId, url);
    return url;
  }

  /**
   * 四大 Boss 備援 SVG（onError 時絕不破圖）
   */
  function getBossFallbackSvg(stageNum) {
    if (bossFallbackCache.has(stageNum)) return bossFallbackCache.get(stageNum);
    const themes = {
      1: { c1: '#ea580c', c2: '#431407', eye: '#fef08a', symbol: '🔥' },
      2: { c1: '#0284c7', c2: '#082f49', eye: '#7dd3fc', symbol: '⚡' },
      3: { c1: '#dc2626', c2: '#450a0a', eye: '#fde047', symbol: '☀️' },
      4: { c1: '#9333ea', c2: '#2e1065', eye: '#f43f5e', symbol: '🐉' }
    };
    const t = themes[stageNum] || themes[1];
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 84 84">
        <defs>
          <radialGradient id="bbg" cx="50%" cy="45%" r="60%">
            <stop offset="0%" stop-color="${t.c1}"/>
            <stop offset="100%" stop-color="${t.c2}"/>
          </radialGradient>
        </defs>
        <rect width="84" height="84" rx="12" fill="url(#bbg)"/>
        <polygon points="42,10 66,30 58,68 26,68 18,30" fill="#1e293b" stroke="${t.eye}" stroke-width="2.5"/>
        <polygon points="27,36 37,41 29,45" fill="${t.eye}"/>
        <polygon points="57,36 47,41 55,45" fill="${t.eye}"/>
        <circle cx="42" cy="56" r="6" fill="${t.c1}"/>
      </svg>
    `;
    const url = svgToDataUri(svg);
    bossFallbackCache.set(stageNum, url);
    return url;
  }

  /**
   * 預載已生成的圖片資源，內建 onError 狀態追蹤與安全備援（不再猜測不存在的 /assets/*.png）
   */
  function getManagedImage(src, fallbackUrl) {
    if (loadedImageCache.has(src)) return loadedImageCache.get(src);
    const entry = { loaded: false, failed: false, img: new Image(), fallbackImg: null };
    entry.img.referrerPolicy = 'no-referrer';
    entry.img.onload = () => { entry.loaded = true; };
    entry.img.onerror = () => {
      entry.failed = true;
      if (fallbackUrl && !entry.fallbackImg) {
        const fb = new Image();
        fb.src = fallbackUrl;
        entry.fallbackImg = fb;
      }
    };
    entry.img.src = src;
    loadedImageCache.set(src, entry);
    return entry;
  }

  /**
   * 為 DOM <img> 掛載防破圖 onError 備援機制
   */
  function attachSafeImgFallback(imgEl, fallbackDataUrl) {
    if (!imgEl) return;
    imgEl.referrerPolicy = 'no-referrer';
    imgEl.onerror = () => {
      if (imgEl.dataset.fallbackApplied === '1') return;
      imgEl.dataset.fallbackApplied = '1';
      imgEl.src = fallbackDataUrl;
    };
  }

  // 立即預載 4 張 Boss 立繪、1 張戰隊主視覺與 3 張指引角色立繪
  for (let st = 1; st <= 4; st++) {
    getManagedImage(GENERATED_ASSETS.bosses[st], getBossFallbackSvg(st));
  }
  getManagedImage(GENERATED_ASSETS.loginBanner, getClassFallbackSvg('ranger'));
  getManagedImage(GENERATED_ASSETS.guides.miku, getClassFallbackSvg('ranger'));
  getManagedImage(GENERATED_ASSETS.guides.yumeko, getClassFallbackSvg('berserker'));
  getManagedImage(GENERATED_ASSETS.guides.remilia, getClassFallbackSvg('alchemist'));

  function getGuideFallbackSvg(guideId) {
    if (guideId === 'miku') return getClassFallbackSvg('ranger');
    if (guideId === 'yumeko') return getClassFallbackSvg('berserker');
    return getClassFallbackSvg('alchemist');
  }

  window.AnimeAssets = {
    GENERATED_ASSETS,
    RARITY_GLOW,
    classifyVectorKind,
    buildItemSvgDataUrl,
    getClassFallbackSvg,
    getBossFallbackSvg,
    getGuideFallbackSvg,
    getManagedImage,
    attachSafeImgFallback
  };
})();
