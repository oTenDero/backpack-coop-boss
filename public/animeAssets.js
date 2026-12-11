(() => {
  // 已生成之高品質二次元遊戲美術路徑（由 Express 靜態供應，零外部破圖風險）
  const GENERATED_ASSETS = {
    loginBanner: '/src/assets/images/anime_login_banner_1796867196751.jpg',
    bosses: {
      1: '/src/assets/images/boss_lava_empress_1796867193615.jpg',
      2: '/src/assets/images/boss_storm_queen_1796867193240.jpg',
      3: '/src/assets/images/boss_phoenix_maiden_1796867193981.jpg',
      4: '/src/assets/images/boss_starlight_dragon_1796867195082.jpg',
      5: '/src/assets/images/boss_frost_empress_1796891855085.jpg',
      6: '/src/assets/images/boss_abyss_overlord_1796891856482.jpg',
      7: '/src/assets/images/boss_crimson_valkyrie_1796891860561.jpg',
      8: '/src/assets/images/boss_void_seraph_1796891858383.jpg'
    },
    // 從五人二次元戰隊主視覺精準對應五位職業少女頭像區域（object-position / 裁切座標）
    classAvatars: {
      berserker: { src: '/src/assets/images/anime_login_banner_1796867196751.jpg', cropX: 0.255, cropY: 0.22, cropW: 0.165, cropH: 0.34, bgPos: '32% 33%', accent: '#f43f5e', label: '緋瞳狂刃姬' },
      paladin:   { src: '/src/assets/images/anime_login_banner_1796867196751.jpg', cropX: 0.425, cropY: 0.22, cropW: 0.165, cropH: 0.34, bgPos: '50% 33%', accent: '#38bdf8', label: '銀翼聖盾姬' },
      ranger:    { src: '/src/assets/images/anime_login_banner_1796867196751.jpg', cropX: 0.085, cropY: 0.23, cropW: 0.165, cropH: 0.34, bgPos: '15% 34%', accent: '#2dd4bf', label: '蒼音蔥歌姬' },
      arcanist:  { src: '/src/assets/images/anime_login_banner_1796867196751.jpg', cropX: 0.625, cropY: 0.22, cropW: 0.165, cropH: 0.34, bgPos: '71% 33%', accent: '#c084fc', label: '幻想巫女姬' },
      alchemist: { src: '/src/assets/images/anime_login_banner_1796867196751.jpg', cropX: 0.790, cropY: 0.22, cropW: 0.165, cropH: 0.34, bgPos: '88% 34%', accent: '#eab308', label: '紫羅草藥姬' },
      summoner:  { src: '/src/assets/images/class_summoner_portrait_1796951994927.jpg', isFullPortrait: true, bgPos: '50% 24%', accent: '#06b6d4', label: '星靈召靈姬' },
      bloodmage: { src: '/src/assets/images/class_bloodmage_portrait_1796951995705.jpg', isFullPortrait: true, bgPos: '50% 24%', accent: '#e11d48', label: '猩紅血契姬' }
    },
    // 三大看板指引精靈（初音 / 夢子 / 東方蕾米）高解析獨立立繪
    guides: {
      miku:    '/src/assets/images/anime_guide_miku_1796868268318.jpg',
      yumeko:  '/src/assets/images/anime_guide_yumeko_1796868268585.jpg',
      remilia: '/src/assets/images/anime_guide_remilia_1796868269023.jpg'
    },
    // 棋盤左側 5 位「主戰角色」全身戰鬥立繪（初音 / 夢子 / 蕾米 / 芙蘭 / 靈夢）
    fighters: {
      miku:    '/src/assets/images/fighter_miku_1796908484599.jpg',
      yumeko:  '/src/assets/images/fighter_yumeko_1796908491011.jpg',
      remilia: '/src/assets/images/fighter_remilia_1796908484728.jpg',
      flandre: '/src/assets/images/fighter_flandre_1796908485761.jpg',
      reimu:   '/src/assets/images/fighter_reimu_1796908489195.jpg'
    }
  };

  const RARITY_GLOW = {
    common:    { ring: '#e2e8f0', ring2: '#94a3b8', bg1: '#283548', bg2: '#0f172a', glow: '#cbd5e1', iconHi: '#ffffff', iconMid: '#e2e8f0', iconLo: '#94a3b8', stars: 1 },
    rare:      { ring: '#38bdf8', ring2: '#0284c7', bg1: '#0f3459', bg2: '#08182e', glow: '#38bdf8', iconHi: '#f0f9ff', iconMid: '#7dd3fc', iconLo: '#0284c7', stars: 2 },
    epic:      { ring: '#d946ef', ring2: '#7e22ce', bg1: '#3b145c', bg2: '#140826', glow: '#e879f9', iconHi: '#fdf4ff', iconMid: '#e879f9', iconLo: '#a855f7', stars: 3 },
    legendary: { ring: '#fde047', ring2: '#d97706', bg1: '#543308', bg2: '#1f1103', glow: '#fbbf24', iconHi: '#fffbeb', iconMid: '#fde047', iconLo: '#f59e0b', stars: 4 }
  };

  // 官方 react-icons/gi GiCube 硬編碼終極備援（即使網路延遲或圖標缺漏也絕不出現空白或報錯）
  const EMERGENCY_GI_CUBE = {
    vb: '0 0 512 512',
    paths: [
      { d: 'M256 24.585L51.47 118.989 256 213.394l204.53-94.405zM38.998 133.054v258.353L247 487.415V229.063zm434.004 0L265 229.063v258.352l208.002-96.008z' }
    ]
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

  function resolveGiIconPayload(def) {
    const bundle = window.GiIcons || {};
    const mapper = window.GiIconMapper;
    const iconName = mapper && typeof mapper.resolveGiIconName === 'function'
      ? mapper.resolveGiIconName(def, bundle)
      : 'GiCube';
    const payload = bundle[iconName] || bundle.GiCube || EMERGENCY_GI_CUBE;
    return { iconName: bundle[iconName] ? iconName : 'GiCube', payload };
  }

  /**
   * 使用 react-icons/gi 官方向量路徑繪製 315 件道具圖示：
   * - 內建 GiCube 雙層備援，絕不空白或報錯
   * - 史詩(紫)與傳說(金)擁有專屬華麗魔法陣、聖光放射紋與四角星芒紋章
   */
  function buildItemSvgDataUrl(def) {
    if (!def) return '';
    if (svgUrlCache.has(def.key)) return svgUrlCache.get(def.key);

    const rg = RARITY_GLOW[def.rarity] || RARITY_GLOW.common;
    const baseColor = def.color || rg.iconMid;
    const { payload } = resolveGiIconPayload(def);
    const isEpic = def.rarity === 'epic';
    const isLegendary = def.rarity === 'legendary';
    const isRare = def.rarity === 'rare';

    // 稀有度專屬背景法陣／光環裝飾（史詩與傳說特別華麗）
    let ornateBackdrop = '';
    if (isLegendary) {
      ornateBackdrop = `
        <g opacity="0.34">
          <path d="M32 4 L35 28 L59 32 L35 36 L32 60 L29 36 L5 32 L29 28 Z" fill="#fef08a"/>
          <path d="M12 12 L30 29 L52 12 L35 30 L52 52 L34 35 L12 52 L29 34 Z" fill="#f59e0b" opacity="0.55"/>
        </g>
        <circle cx="32" cy="32" r="24.5" fill="none" stroke="#fde047" stroke-width="1.2" stroke-dasharray="4 2.5" opacity="0.72"/>
        <circle cx="32" cy="32" r="20.5" fill="none" stroke="#fffbeb" stroke-width="0.9" opacity="0.45"/>
        <polygon points="32,6 34.4,10 32,14 29.6,10" fill="#fef08a" opacity="0.9"/>
        <polygon points="32,50 34.4,54 32,58 29.6,54" fill="#fef08a" opacity="0.9"/>
        <polygon points="6,32 10,29.6 14,32 10,34.4" fill="#fef08a" opacity="0.9"/>
        <polygon points="50,32 54,29.6 58,32 54,34.4" fill="#fef08a" opacity="0.9"/>
      `;
    } else if (isEpic) {
      ornateBackdrop = `
        <circle cx="32" cy="32" r="23.5" fill="none" stroke="#e879f9" stroke-width="1.2" stroke-dasharray="6 3" opacity="0.68"/>
        <polygon points="32,8 56,32 32,56 8,32" fill="none" stroke="#c084fc" stroke-width="1.1" opacity="0.48"/>
        <circle cx="11" cy="11" r="2" fill="#f0abfc" opacity="0.85"/>
        <circle cx="53" cy="11" r="2" fill="#f0abfc" opacity="0.85"/>
        <circle cx="11" cy="53" r="2" fill="#f0abfc" opacity="0.85"/>
        <circle cx="53" cy="53" r="2" fill="#f0abfc" opacity="0.85"/>
      `;
    } else if (isRare) {
      ornateBackdrop = `
        <circle cx="32" cy="32" r="22" fill="none" stroke="#38bdf8" stroke-width="1" stroke-dasharray="3 4" opacity="0.45"/>
        <path d="M6 18 L18 6 M46 58 L58 46" stroke="#7dd3fc" stroke-width="1.3" opacity="0.45"/>
      `;
    }

    const iconScale = isLegendary ? 0.088 : isEpic ? 0.086 : 0.082;
    const offset = (64 - 512 * iconScale) / 2;
    const pathsMarkup = payload.paths
      .map((p) => {
        const opAttr = p.fillOpacity ? ` fill-opacity="${p.fillOpacity}"` : '';
        return `<path d="${p.d}"${opAttr} />`;
      })
      .join('');

    const coopOverlay = def.coopSynergy
      ? `<circle cx="53" cy="11" r="6.2" fill="#d946ef" stroke="#fdf4ff" stroke-width="1.1"/><text x="53" y="14.5" font-size="9" font-weight="bold" text-anchor="middle" fill="#ffffff">✦</text>`
      : '';

    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
        <defs>
          <radialGradient id="gBg" cx="50%" cy="38%" r="68%">
            <stop offset="0%" stop-color="${rg.bg1}"/>
            <stop offset="100%" stop-color="${rg.bg2}"/>
          </radialGradient>
          <linearGradient id="gIcon" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="${rg.iconHi}"/>
            <stop offset="48%" stop-color="${isLegendary || isEpic ? rg.iconMid : baseColor}"/>
            <stop offset="100%" stop-color="${rg.iconLo}"/>
          </linearGradient>
          <linearGradient id="gRim" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="${rg.iconHi}" stop-opacity="0.9"/>
            <stop offset="50%" stop-color="${rg.ring}"/>
            <stop offset="100%" stop-color="${rg.ring2}"/>
          </linearGradient>
          <filter id="glow" x="-25%" y="-25%" width="150%" height="150%">
            <feDropShadow dx="0" dy="0" stdDeviation="${isLegendary ? 3.1 : isEpic ? 2.6 : 1.9}" flood-color="${rg.glow}" flood-opacity="${isLegendary ? 0.9 : 0.72}"/>
          </filter>
        </defs>
        <rect x="1.5" y="1.5" width="61" height="61" rx="11" fill="url(#gBg)" stroke="url(#gRim)" stroke-width="${isLegendary ? 2.8 : 2.2}"/>
        <path d="M5 10 Q32 4 59 10 L59 24 Q32 18 5 24 Z" fill="#ffffff" opacity="${isLegendary ? 0.14 : 0.08}"/>
        ${ornateBackdrop}
        <g transform="translate(${offset.toFixed(2)}, ${offset.toFixed(2)}) scale(${iconScale})" fill="url(#gIcon)" stroke="#0f172a" stroke-width="10" paint-order="stroke fill" filter="url(#glow)">
          ${pathsMarkup}
        </g>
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
      alchemist: { hair: '#c084fc', eyes: '#e879f9', ribbon: '#eab308', bg: '#220f38' },
      summoner:  { hair: '#38bdf8', eyes: '#06b6d4', ribbon: '#a855f7', bg: '#082f49' },
      bloodmage: { hair: '#f1f5f9', eyes: '#e11d48', ribbon: '#be123c', bg: '#4c0519' }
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
   * 8 大 Boss 備援 SVG（支援無盡循環取模對應，onError 時絕不破圖）
   */
  function getBossFallbackSvg(stageNum) {
    const baseStage = ((Math.max(1, Math.floor(Number(stageNum) || 1)) - 1) % 8) + 1;
    if (bossFallbackCache.has(baseStage)) return bossFallbackCache.get(baseStage);
    const themes = {
      1: { c1: '#ea580c', c2: '#431407', eye: '#fef08a', symbol: '🔥' },
      2: { c1: '#0284c7', c2: '#082f49', eye: '#7dd3fc', symbol: '⚡' },
      3: { c1: '#dc2626', c2: '#450a0a', eye: '#fde047', symbol: '☀️' },
      4: { c1: '#9333ea', c2: '#2e1065', eye: '#f43f5e', symbol: '🐉' },
      5: { c1: '#06b6d4', c2: '#083344', eye: '#a5f3fc', symbol: '❄️' },
      6: { c1: '#db2777', c2: '#3b0764', eye: '#f472b6', symbol: '💀' },
      7: { c1: '#e11d48', c2: '#4c0519', eye: '#fda4af', symbol: '🌙' },
      8: { c1: '#eab308', c2: '#2e1065', eye: '#fef08a', symbol: '✦' }
    };
    const t = themes[baseStage] || themes[1];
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
    bossFallbackCache.set(baseStage, url);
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

  // 立即預載 8 張 Boss 立繪、1 張戰隊主視覺與 3 張指引角色立繪
  for (let st = 1; st <= 8; st++) {
    getManagedImage(GENERATED_ASSETS.bosses[st], getBossFallbackSvg(st));
  }
  getManagedImage(GENERATED_ASSETS.loginBanner, getClassFallbackSvg('ranger'));
  getManagedImage(GENERATED_ASSETS.guides.miku, getClassFallbackSvg('ranger'));
  getManagedImage(GENERATED_ASSETS.guides.yumeko, getClassFallbackSvg('berserker'));
  getManagedImage(GENERATED_ASSETS.guides.remilia, getClassFallbackSvg('alchemist'));
  getManagedImage(GENERATED_ASSETS.fighters.miku, getClassFallbackSvg('ranger'));
  getManagedImage(GENERATED_ASSETS.fighters.yumeko, getClassFallbackSvg('berserker'));
  getManagedImage(GENERATED_ASSETS.fighters.remilia, getClassFallbackSvg('alchemist'));
  getManagedImage(GENERATED_ASSETS.fighters.flandre, getClassFallbackSvg('berserker'));
  getManagedImage(GENERATED_ASSETS.fighters.reimu, getClassFallbackSvg('arcanist'));
  getManagedImage(GENERATED_ASSETS.classAvatars.summoner.src, getClassFallbackSvg('summoner'));
  getManagedImage(GENERATED_ASSETS.classAvatars.bloodmage.src, getClassFallbackSvg('bloodmage'));

  function getGuideFallbackSvg(guideId) {
    if (guideId === 'miku') return getClassFallbackSvg('ranger');
    if (guideId === 'yumeko') return getClassFallbackSvg('berserker');
    return getClassFallbackSvg('alchemist');
  }

  function getFighterFallbackSvg(fighterId) {
    if (fighterId === 'miku') return getClassFallbackSvg('ranger');
    if (fighterId === 'yumeko') return getClassFallbackSvg('berserker');
    if (fighterId === 'remilia') return getClassFallbackSvg('alchemist');
    if (fighterId === 'flandre') return getClassFallbackSvg('berserker');
    return getClassFallbackSvg('arcanist');
  }

  window.AnimeAssets = {
    GENERATED_ASSETS,
    RARITY_GLOW,
    classifyVectorKind,
    buildItemSvgDataUrl,
    getClassFallbackSvg,
    getBossFallbackSvg,
    getGuideFallbackSvg,
    getFighterFallbackSvg,
    getManagedImage,
    attachSafeImgFallback
  };
})();
