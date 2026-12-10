(() => {
  const { CLASSES, ITEM_DEFS } = window.GameData;
  const {
    GENERATED_ASSETS,
    classifyVectorKind,
    buildItemSvgDataUrl,
    getBossFallbackSvg,
    getManagedImage
  } = window.AnimeAssets;
  const { computeChibiAnimPose } = window.AudioLimiter;

  const spriteUrlCache = new Map();
  const svgImageCache = new Map();

  function getDecodedSvgImage(def) {
    if (!def) return null;
    if (svgImageCache.has(def.key)) return svgImageCache.get(def.key);
    const dataUrl = buildItemSvgDataUrl(def);
    const entry = { loaded: false, img: new Image() };
    entry.img.onload = () => { entry.loaded = true; };
    entry.img.src = dataUrl;
    svgImageCache.set(def.key, entry);
    return entry;
  }

  function hashString(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return Math.abs(h % 1000) / 100;
  }

  // 依據裝備名稱與職業自動配對最具代表性的二次元萌娘小人造型
  function getChibiArchetype(def, kind) {
    const n = (def && def.name) || '';
    if (kind === 'gungnir' || n.includes('紅魔') || n.includes('岡格尼爾') || n.includes('蕾米')) return 'remilia_scarlet';
    if (kind === 'leek' || n.includes('大蔥') || n.includes('蔥')) return 'diva_leek';
    if (kind === 'gamble_card' || kind === 'gamble_chip' || n.includes('賭牌') || n.includes('同花順') || n.includes('王牌') || n.includes('緋瞳')) return 'yumeko_blade';
    if (kind === 'gohei' || n.includes('御幣')) return 'shrine_miko';
    if (!def) return 'diva_leek';
    if (def.cls === 'berserker') return 'yumeko_blade';
    if (def.cls === 'paladin') return 'paladin_knight';
    if (def.cls === 'ranger') return 'ranger_elf';
    if (def.cls === 'arcanist') return 'shrine_miko';
    if (def.cls === 'alchemist') return 'alchemist_goth';
    // 通用武器依外觀配對不同人氣造型
    if (kind === 'greatsword' || kind === 'towershield') return 'paladin_knight';
    if (kind === 'lance' || kind === 'bow') return 'diva_leek';
    if (kind === 'hammer' || kind === 'axe') return 'yumeko_blade';
    return 'diva_leek';
  }

  const CHIBI_THEMES = {
    diva_leek: {
      hair: '#14b8a6', hairShade: '#0d9488', hairHi: '#99f6e4',
      eye: '#06b6d4', outfit: '#f8fafc', outfitTrim: '#14b8a6',
      ribbon: '#f43f5e', slash1: '#2dd4bf', slash2: '#bef264', style: 'twintail'
    },
    yumeko_blade: {
      hair: '#18181b', hairShade: '#09090b', hairHi: '#52525b',
      eye: '#f43f5e', outfit: '#be123c', outfitTrim: '#f8fafc',
      ribbon: '#fde047', slash1: '#f43f5e', slash2: '#facc15', style: 'himecut'
    },
    remilia_scarlet: {
      hair: '#c7d2fe', hairShade: '#818cf8', hairHi: '#eef2ff',
      eye: '#e11d48', outfit: '#1e1b2e', outfitTrim: '#e11d48',
      ribbon: '#be123c', slash1: '#f43f5e', slash2: '#fb7185', style: 'remilia'
    },
    paladin_knight: {
      hair: '#e2e8f0', hairShade: '#94a3b8', hairHi: '#ffffff',
      eye: '#38bdf8', outfit: '#f8fafc', outfitTrim: '#facc15',
      ribbon: '#2563eb', slash1: '#7dd3fc', slash2: '#fde047', style: 'knightbob'
    },
    shrine_miko: {
      hair: '#291c2b', hairShade: '#140d16', hairHi: '#6b4d6e',
      eye: '#ef4444', outfit: '#ffffff', outfitTrim: '#dc2626',
      ribbon: '#ef4444', slash1: '#f472b6', slash2: '#fde047', style: 'miko'
    },
    ranger_elf: {
      hair: '#34d399', hairShade: '#059669', hairHi: '#d1fae5',
      eye: '#f59e0b', outfit: '#065f46', outfitTrim: '#fde047',
      ribbon: '#fbbf24', slash1: '#34d399', slash2: '#fef08a', style: 'ponytail'
    },
    alchemist_goth: {
      hair: '#c084fc', hairShade: '#7e22ce', hairHi: '#f3e8ff',
      eye: '#e879f9', outfit: '#3b0764', outfitTrim: '#f0abfc',
      ribbon: '#ec4899', slash1: '#e879f9', slash2: '#fb7185', style: 'beret'
    }
  };

  function drawHeldWeapon(ctx, def, kind) {
    ctx.save();
    if (kind === 'leek') {
      // 超高辨識度翠綠大蔥（白蔥根＋雙叉翠綠蔥葉＋音律微光）
      ctx.shadowColor = '#4ade80';
      ctx.shadowBlur = 7;
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#15803d';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(-2.6, -7, 5.2, 14, 2.2);
      ctx.fill();
      ctx.stroke();
      // 主蔥葉
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.moveTo(-2.5, -5);
      ctx.quadraticCurveTo(-5, -18, -1, -26);
      ctx.quadraticCurveTo(2.5, -24, 1.5, -5);
      ctx.closePath();
      ctx.fill();
      // 側叉蔥葉
      ctx.fillStyle = '#4ade80';
      ctx.beginPath();
      ctx.moveTo(0, -7);
      ctx.quadraticCurveTo(6, -16, 7.5, -23);
      ctx.quadraticCurveTo(4.2, -24, -0.5, -11);
      ctx.closePath();
      ctx.fill();
    } else if (kind === 'gamble_card') {
      ctx.shadowColor = '#f43f5e';
      ctx.shadowBlur = 7;
      // 扇形雙張紅金王牌
      ctx.save();
      ctx.rotate(-0.18);
      ctx.fillStyle = '#1e1b2e';
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.roundRect(-6, -18, 9, 13, 1.8); ctx.fill(); ctx.stroke();
      ctx.restore();
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#e11d48';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-4, -19, 10, 14, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e11d48';
      ctx.beginPath();
      ctx.moveTo(1, -15); ctx.lineTo(4, -12); ctx.lineTo(1, -9); ctx.lineTo(-2, -12); ctx.closePath();
      ctx.fill();
    } else if (kind === 'gungnir') {
      // 蕾米紅魔神槍・岡格尼爾（緋紅電弧能量矛身＋雙翼護手）
      ctx.shadowColor = '#f43f5e';
      ctx.shadowBlur = 10;
      ctx.strokeStyle = '#9f1239';
      ctx.lineWidth = 3.0;
      ctx.beginPath(); ctx.moveTo(0, 9); ctx.lineTo(0, -21); ctx.stroke();
      ctx.strokeStyle = '#fda4af';
      ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.moveTo(0, 7); ctx.lineTo(0, -20); ctx.stroke();
      // 緋紅神槍槍鋒
      ctx.fillStyle = '#e11d48';
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-4.8, -16); ctx.lineTo(0, -29); ctx.lineTo(4.8, -16); ctx.lineTo(0, -19);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      // 蝙蝠翼護手
      ctx.fillStyle = '#be123c';
      ctx.beginPath();
      ctx.moveTo(0, -15); ctx.lineTo(-7, -18); ctx.lineTo(-4.5, -13); ctx.lineTo(0, -14);
      ctx.lineTo(4.5, -13); ctx.lineTo(7, -18); ctx.closePath();
      ctx.fill();
    } else if (kind === 'gohei') {
      // 幻想鄉巫女御幣
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(0, 6); ctx.lineTo(0, -19); ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -19); ctx.lineTo(8, -16); ctx.lineTo(4, -12); ctx.lineTo(9, -8); ctx.lineTo(0, -10);
      ctx.lineTo(-9, -8); ctx.lineTo(-4, -12); ctx.lineTo(-8, -16); ctx.closePath();
      ctx.fill(); ctx.stroke();
    } else if (kind === 'axe') {
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 2.8;
      ctx.beginPath(); ctx.moveTo(0, 6); ctx.lineTo(0, -19); ctx.stroke();
      ctx.fillStyle = '#f1f5f9';
      ctx.strokeStyle = def.color || '#f43f5e';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(0, -18); ctx.quadraticCurveTo(13, -22, 12, -8); ctx.lineTo(0, -11);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (kind === 'hammer') {
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, 6); ctx.lineTo(0, -19); ctx.stroke();
      ctx.fillStyle = '#cbd5e1';
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.roundRect(-9, -23, 18, 9, 2); ctx.fill(); ctx.stroke();
    } else if (kind === 'greatsword' || kind === 'sword') {
      const len = kind === 'greatsword' ? 23 : 18;
      const w = kind === 'greatsword' ? 5.2 : 3.6;
      ctx.shadowColor = def.color || '#fde047';
      ctx.shadowBlur = 6;
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(-w / 2, -3); ctx.lineTo(0, -len - 4); ctx.lineTo(w / 2, -3);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#facc15';
      ctx.fillRect(-6, -4, 12, 3);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(-1.5, -1, 3, 6);
    } else if (kind === 'lance') {
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(0, -23); ctx.stroke();
      ctx.fillStyle = def.color || '#38bdf8';
      ctx.beginPath(); ctx.moveTo(-4, -19); ctx.lineTo(0, -28); ctx.lineTo(4, -19); ctx.closePath(); ctx.fill();
    } else if (kind === 'bow') {
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2.8;
      ctx.beginPath(); ctx.arc(-2, -6, 13, -Math.PI * 0.45, Math.PI * 0.45); ctx.stroke();
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, -19); ctx.lineTo(0, 7); ctx.stroke();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-3, -6); ctx.lineTo(13, -6); ctx.stroke();
    } else if (kind === 'staff') {
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(0, 7); ctx.lineTo(0, -20); ctx.stroke();
      ctx.shadowColor = def.color || '#c084fc';
      ctx.shadowBlur = 8;
      ctx.fillStyle = def.color || '#c084fc';
      ctx.beginPath(); ctx.arc(0, -22, 4.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(-1.4, -23.5, 1.6, 0, Math.PI * 2); ctx.fill();
    } else if (kind === 'towershield') {
      ctx.fillStyle = def.color || '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(-8, -12); ctx.lineTo(8, -12); ctx.lineTo(8, 2); ctx.lineTo(0, 12); ctx.lineTo(-8, 2);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else {
      ctx.fillStyle = def.color || '#c084fc';
      ctx.beginPath(); ctx.arc(0, -8, 6.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.3; ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * 繪製二次元萌娘 Q 版角色揮舞武器（支援雙馬尾/姬髮式/巫女蝴蝶結/騎士短髮/哥德貝雷帽 + 眨眼/揮砍/喘氣暈眩表情）
   */
  function drawAnimeChibiWielder(ctx, def, kind, pose) {
    const archetype = getChibiArchetype(def, kind);
    const theme = CHIBI_THEMES[archetype] || CHIBI_THEMES.diva_leek;
    const isAttack = pose.expression === 'attack';
    const isPanting = pose.expression === 'panting';

    ctx.save();
    ctx.translate(-5 + pose.bodyOffsetX * 0.55, 3 + pose.bodyOffsetY);

    // 1. 後髮層（雙馬尾／黑長直／馬尾隨動作擺動）
    ctx.save();
    ctx.fillStyle = theme.hairShade;
    if (theme.style === 'twintail') {
      // 左側超長雙馬尾
      ctx.save();
      ctx.translate(-7.5, -10);
      ctx.rotate(0.28 + pose.hairSway * 1.4);
      ctx.fillStyle = theme.hair;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-8, 8, -4.5, 19);
      ctx.quadraticCurveTo(-1, 14, 1.5, 2);
      ctx.closePath();
      ctx.fill();
      // 紅黑髮飾方結
      ctx.fillStyle = theme.ribbon;
      ctx.fillRect(-2.2, -1.8, 3.6, 3.2);
      ctx.restore();
      // 右側雙馬尾
      ctx.save();
      ctx.translate(7.2, -10);
      ctx.rotate(-0.24 + pose.hairSway * 1.1);
      ctx.fillStyle = theme.hair;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(7.5, 8, 4.5, 18.5);
      ctx.quadraticCurveTo(1, 13, -1.5, 2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = theme.ribbon;
      ctx.fillRect(-1.4, -1.8, 3.6, 3.2);
      ctx.restore();
    } else if (theme.style === 'himecut' || theme.style === 'miko') {
      // 飄逸黑長直背髮
      ctx.save();
      ctx.rotate(pose.hairSway * 0.65);
      ctx.fillStyle = theme.hair;
      ctx.beginPath();
      ctx.moveTo(-9, -11);
      ctx.quadraticCurveTo(-11, 4, -8, 13);
      ctx.lineTo(8, 13);
      ctx.quadraticCurveTo(11, 4, 9, -11);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else if (theme.style === 'remilia') {
      // 蕾米莉亞：拍動中的緋紅惡魔蝙蝠羽翼＋微蓬淡紫藍短髮
      const wingFlap = isAttack ? 0.45 : pose.hairSway * 1.9;
      // 左翼
      ctx.save();
      ctx.translate(-5.5, 1);
      ctx.rotate(0.18 + wingFlap);
      ctx.fillStyle = '#9f1239';
      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-11, -9, -15, -1);
      ctx.quadraticCurveTo(-10, 1, -11, 5);
      ctx.quadraticCurveTo(-6, 3, -6, 7);
      ctx.quadraticCurveTo(-2, 4, 0, 4);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.restore();
      // 右翼
      ctx.save();
      ctx.translate(5.5, 1);
      ctx.rotate(-0.18 - wingFlap);
      ctx.fillStyle = '#9f1239';
      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(11, -9, 15, -1);
      ctx.quadraticCurveTo(10, 1, 11, 5);
      ctx.quadraticCurveTo(6, 3, 6, 7);
      ctx.quadraticCurveTo(2, 4, 0, 4);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.restore();
      // 淡紫藍短波波後髮
      ctx.fillStyle = theme.hair;
      ctx.beginPath();
      ctx.arc(0, -7, 9.6, 0.08 * Math.PI, 0.92 * Math.PI);
      ctx.fill();
    } else if (theme.style === 'ponytail') {
      ctx.save();
      ctx.translate(-7, -11);
      ctx.rotate(0.32 + pose.hairSway * 1.5);
      ctx.fillStyle = theme.hair;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-10, 6, -6, 17);
      ctx.quadraticCurveTo(-1, 12, 2, 2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // 2. 可愛二次元裙裝身體
    ctx.fillStyle = theme.outfit;
    ctx.beginPath();
    ctx.moveTo(-6, -1);
    ctx.lineTo(6, -1);
    ctx.lineTo(8.5, 11.5);
    ctx.lineTo(-8.5, 11.5);
    ctx.closePath();
    ctx.fill();
    // 領結與裙擺飾邊
    ctx.fillStyle = theme.outfitTrim;
    ctx.fillRect(-8, 8.8, 16, 2.6);
    ctx.beginPath();
    ctx.moveTo(0, -1); ctx.lineTo(-3, 3.2); ctx.lineTo(3, 3.2); ctx.closePath();
    ctx.fill();
    // 可愛小腳
    ctx.fillStyle = '#fde6d2';
    ctx.fillRect(-4.5, 11.5, 2.6, 3.5);
    ctx.fillRect(1.9, 11.5, 2.6, 3.5);

    // 3. Q 版大頭與膚色臉龐
    ctx.fillStyle = '#ffebd8';
    ctx.beginPath();
    ctx.arc(0, -8.5, 8.2, 0, Math.PI * 2);
    ctx.fill();

    // 4. 頭頂頭髮與齊瀏海
    ctx.fillStyle = theme.hair;
    ctx.beginPath();
    ctx.arc(0, -9.8, 8.5, Math.PI * 0.96, Math.PI * 2.04);
    ctx.lineTo(8.2, -6.5);
    ctx.lineTo(5.2, -9.2);
    ctx.lineTo(2.4, -6.4);
    ctx.lineTo(-0.4, -9.0);
    ctx.lineTo(-3.4, -6.4);
    ctx.lineTo(-8.2, -6.8);
    ctx.closePath();
    ctx.fill();
    // 天使光環高光
    ctx.strokeStyle = theme.hairHi;
    ctx.lineWidth = 1.3;
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    ctx.arc(0, -11.4, 5.4, Math.PI * 1.18, Math.PI * 1.82);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // 特色頭飾（巫女大蝴蝶結 / 哥德貝雷帽 / 聖騎士金冠）
    if (theme.style === 'miko') {
      ctx.fillStyle = theme.ribbon;
      ctx.beginPath();
      ctx.moveTo(0, -16.5); ctx.lineTo(-7.5, -20.5); ctx.lineTo(-5.5, -14); ctx.closePath();
      ctx.moveTo(0, -16.5); ctx.lineTo(7.5, -20.5); ctx.lineTo(5.5, -14); ctx.closePath();
      ctx.fill();
    } else if (theme.style === 'beret') {
      ctx.fillStyle = '#581c87';
      ctx.strokeStyle = '#f0abfc';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(0, -16.5, 8.5, 3.6, -0.1, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    } else if (theme.style === 'remilia') {
      // 蕾米標誌性白色荷葉邊女僕帽＋緋紅大緞帶蝴蝶結
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(0, -16.8, 9.5, 4.4, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e11d48';
      ctx.beginPath();
      ctx.moveTo(-1, -17.4); ctx.lineTo(-7.2, -20.8); ctx.lineTo(-5.8, -14.8); ctx.closePath();
      ctx.moveTo(-1, -17.4); ctx.lineTo(5.2, -20.6); ctx.lineTo(3.8, -14.8); ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath(); ctx.arc(-1, -17.4, 1.4, 0, Math.PI * 2); ctx.fill();
    } else if (theme.style === 'knightbob') {
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(-4, -16.2); ctx.lineTo(0, -20); ctx.lineTo(4, -16.2); ctx.closePath();
      ctx.fill();
    }

    // 5. 精緻二次元眼睛＆表情（正常閃亮大眼 / 眨眼 / 戰鬥銳眼 / 喘氣暈眩 > < 眼）
    ctx.fillStyle = 'rgba(251, 113, 133, 0.42)';
    ctx.beginPath(); ctx.ellipse(-4.6, -5.2, 1.9, 1.0, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(4.6, -5.2, 1.9, 1.0, 0, 0, Math.PI * 2); ctx.fill();

    if (isPanting) {
      // 體力不足喘氣暈眩：> < 眼＋汗珠＋張嘴喘氣
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-4.8, -8.8); ctx.lineTo(-2.2, -7.4); ctx.lineTo(-4.8, -6.0);
      ctx.moveTo(4.8, -8.8); ctx.lineTo(2.2, -7.4); ctx.lineTo(4.8, -6.0);
      ctx.stroke();
      ctx.fillStyle = '#fb7185';
      ctx.beginPath(); ctx.arc(0, -3.7, 1.6, 0, Math.PI * 2); ctx.fill();
      // 藍汗珠
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(7.4, -13); ctx.quadraticCurveTo(9.4, -9.8, 7.4, -9.2); ctx.quadraticCurveTo(5.4, -9.8, 7.4, -13);
      ctx.fill();
    } else if (pose.isBlinking) {
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-4.8, -7.3); ctx.quadraticCurveTo(-3.2, -8.2, -1.6, -7.3);
      ctx.moveTo(1.6, -7.3); ctx.quadraticCurveTo(3.2, -8.2, 4.8, -7.3);
      ctx.stroke();
    } else {
      // 閃亮大眼
      const eyeH = isAttack ? 2.1 : 2.6;
      ctx.fillStyle = '#0f172a';
      ctx.beginPath(); ctx.ellipse(-3.2, -7.3, 2.0, eyeH, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(3.2, -7.3, 2.0, eyeH, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = theme.eye;
      ctx.beginPath(); ctx.ellipse(-3.1, -6.9, 1.4, eyeH * 0.72, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(3.1, -6.9, 1.4, eyeH * 0.72, 0, 0, Math.PI * 2); ctx.fill();
      // 高光點
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(-3.7, -8.0, 0.85, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(2.5, -8.0, 0.85, 0, Math.PI * 2); ctx.fill();
      // 小嘴（戰鬥喊聲 / 可愛微笑）
      if (isAttack) {
        ctx.fillStyle = '#f43f5e';
        ctx.beginPath(); ctx.arc(0, -3.9, 1.5, 0, Math.PI); ctx.fill();
      } else {
        ctx.strokeStyle = '#b45309';
        ctx.lineWidth = 1.1;
        ctx.beginPath(); ctx.arc(0, -4.4, 1.5, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
      }
    }

    // 蓄力完成前閃光星芒
    if (pose.expression === 'charge') {
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.moveTo(9, -14); ctx.lineTo(10.2, -11.5); ctx.lineTo(12.6, -10.5); ctx.lineTo(10.2, -9.5);
      ctx.lineTo(9, -7); ctx.lineTo(7.8, -9.5); ctx.lineTo(5.4, -10.5); ctx.lineTo(7.8, -11.5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // 6. 揮舞中的武器與雙層發光斬擊軌跡
    const baseAngle = kind === 'towershield' ? 0.08 : -0.34;
    const totalAngle = baseAngle + pose.weaponAngleOffset;

    ctx.save();
    ctx.translate(7.5 + pose.bodyOffsetX, 3.5 + pose.bodyOffsetY * 0.5);
    ctx.rotate(totalAngle);
    drawHeldWeapon(ctx, def, kind);
    ctx.restore();

    if (pose.slashAlpha > 0.02) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(6 + pose.bodyOffsetX, 2 + pose.bodyOffsetY * 0.4);
      ctx.strokeStyle = theme.slash1;
      ctx.shadowColor = theme.slash1;
      ctx.shadowBlur = 10;
      ctx.lineWidth = 4.2 * pose.slashAlpha;
      ctx.globalAlpha = pose.slashAlpha * 0.92;
      ctx.beginPath();
      ctx.arc(0, 0, 21, -1.15, 0.95);
      ctx.stroke();

      ctx.strokeStyle = theme.slash2;
      ctx.lineWidth = 2.2 * pose.slashAlpha;
      ctx.beginPath();
      ctx.arc(0, 0, 16, -0.95, 0.85);
      ctx.stroke();

      if (kind === 'leek' || archetype === 'diva_leek') {
        ctx.fillStyle = '#99f6e4';
        ctx.font = 'bold 12px sans-serif';
        ctx.fillText('♪', 14, -12);
        ctx.fillStyle = '#bef264';
        ctx.font = 'bold 10px sans-serif';
        ctx.fillText('♫', 22, -2);
      } else if (kind === 'gamble_card' || archetype === 'yumeko_blade') {
        ctx.fillStyle = '#f43f5e';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText('♦', 15, -11);
        ctx.fillStyle = '#fde047';
        ctx.fillText('♥', 21, 1);
      } else if (kind === 'gungnir' || archetype === 'remilia_scarlet') {
        // 紅魔神槍緋紅貫穿軌跡＋小蝙蝠剪影
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2.2 * pose.slashAlpha;
        ctx.beginPath();
        ctx.moveTo(-4, 12);
        ctx.lineTo(24, -18);
        ctx.stroke();
        ctx.fillStyle = '#fda4af';
        ctx.font = 'bold 10px sans-serif';
        ctx.fillText('✦', 16, -13);
      }
      ctx.restore();
    }
  }

  /**
   * 繪製棋盤／卡片上的裝備：
   * - 武器（及主動戰鬥裝備）：繪製動態二次元萌娘小人揮舞武器（支援多把同場演出！）
   * - 防具／飾品／藥水／食物／被動魔導器：繪製精緻 Game-icons 風格發光 SVG 向量圖示
   */
  function drawItemGraphic(ctx, def, cx, cy, scale = 1.0, swingProgress = 0, animCtx = null) {
    if (!def) return;
    const kind = classifyVectorKind(def);
    const shouldShowChibi = def.type === 'weapon' || (def.type === 'relic' && def.cooldown > 0 && def.dmg > 0);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    if (!shouldShowChibi) {
      const bounce = swingProgress > 0 ? -Math.sin(swingProgress * Math.PI) * 4.5 : 0;
      const pulseScale = swingProgress > 0 ? 1 + Math.sin(swingProgress * Math.PI) * 0.14 : 1;
      ctx.translate(0, bounce);
      ctx.scale(pulseScale, pulseScale);

      const svgEntry = getDecodedSvgImage(def);
      if (svgEntry && svgEntry.loaded) {
        ctx.drawImage(svgEntry.img, -20, -20, 40, 40);
      } else {
        // SVG 首次解碼前的即時精緻漸層備援（絕無白塊）
        ctx.fillStyle = def.color || '#64748b';
        ctx.beginPath();
        ctx.roundRect(-16, -16, 32, 32, 7);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    const pose = computeChibiAnimPose({
      timeSec: animCtx ? animCtx.timeSec : 0,
      swingProgress,
      cdRatio: animCtx ? animCtx.cdRatio : 0,
      outOfStamina: animCtx ? Boolean(animCtx.outOfStamina) : false,
      phaseSeed: animCtx ? animCtx.phaseSeed : hashString(def.key)
    });

    drawAnimeChibiWielder(ctx, def, kind, pose);
    ctx.restore();
  }

  /**
   * 供商店／暫存區卡片使用的圖示 URL：
   * - 武器顯示「萌娘揮舞武器」的預覽圖（支援即時辨識初音大蔥／緋瞳賭牌／巫女御幣）
   * - 非武器直接使用高解析發光向量 SVG Data URI（零破圖、自帶稀有度光暈）
   */
  function getItemSpriteDataUrl(itemKey) {
    if (spriteUrlCache.has(itemKey)) return spriteUrlCache.get(itemKey);
    const def = ITEM_DEFS[itemKey];
    if (!def) return '';

    const shouldShowChibi = def.type === 'weapon' || (def.type === 'relic' && def.cooldown > 0 && def.dmg > 0);
    if (!shouldShowChibi) {
      const svgUrl = buildItemSvgDataUrl(def);
      spriteUrlCache.set(itemKey, svgUrl);
      return svgUrl;
    }

    const off = document.createElement('canvas');
    off.width = 64;
    off.height = 54;
    const octx = off.getContext('2d');
    // 淡淡稀有度光暈底框
    const grad = octx.createRadialGradient(32, 27, 4, 32, 27, 30);
    grad.addColorStop(0, `${def.color || '#38bdf8'}44`);
    grad.addColorStop(1, 'rgba(15, 23, 42, 0.12)');
    octx.fillStyle = grad;
    octx.fillRect(0, 0, 64, 54);
    drawItemGraphic(octx, def, 32, 31, 1.08, 0, { timeSec: 0.4, cdRatio: 0, outOfStamina: false, phaseSeed: hashString(def.key) });
    const url = off.toDataURL();
    spriteUrlCache.set(itemKey, url);
    return url;
  }

  /**
   * 繪製四大 Boss 立繪（優先顯示生成的二次元 Boss 立繪＋即時呼吸/受擊/蓄力警告魔法陣，onError 自動退回 SVG 備援）
   */
  function drawBossPortrait(ctx, stageNum, w, h, anim = {}) {
    const t = (anim.time || 0) * 0.004;
    const breath = Math.sin(t) * 0.025;
    const charging = Boolean(anim.charging);
    const stunned = Boolean(anim.stunned);
    const hitFlash = anim.hitFlash || 0;
    const src = GENERATED_ASSETS.bosses[stageNum] || GENERATED_ASSETS.bosses[1];
    const managed = getManagedImage(src, getBossFallbackSvg(stageNum));

    ctx.save();
    ctx.clearRect(0, 0, w, h);

    // 蓄力震動與呼吸微縮放
    const shakeX = charging ? Math.sin(t * 9) * 1.8 : hitFlash > 0 ? (Math.random() - 0.5) * 4 * hitFlash : 0;
    const shakeY = charging ? Math.cos(t * 8) * 1.4 : 0;

    ctx.save();
    ctx.translate(w / 2 + shakeX, h / 2 + shakeY);
    const zoom = 1.04 + breath + (charging ? 0.04 : 0);
    ctx.scale(zoom, zoom);

    if (managed && managed.loaded) {
      ctx.drawImage(managed.img, -w / 2, -h / 2, w, h);
    } else if (managed && managed.fallbackImg && managed.fallbackImg.complete) {
      ctx.drawImage(managed.fallbackImg, -w / 2, -h / 2, w, h);
    } else {
      // 首次載入瞬間的漸層底
      const fallbackColors = { 1: ['#ea580c', '#431407'], 2: ['#0284c7', '#082f49'], 3: ['#dc2626', '#450a0a'], 4: ['#9333ea', '#2e1065'] };
      const [c1, c2] = fallbackColors[stageNum] || fallbackColors[1];
      const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, w * 0.65);
      grad.addColorStop(0, c1);
      grad.addColorStop(1, c2);
      ctx.fillStyle = grad;
      ctx.fillRect(-w / 2, -h / 2, w, h);
    }
    ctx.restore();

    // Boss 蓄力大招時的紅紫脈動警示邊框與旋轉魔法陣光環
    if (charging) {
      const pulse = 0.55 + 0.45 * Math.sin(t * 5.5);
      ctx.save();
      ctx.strokeStyle = `rgba(244, 63, 94, ${pulse})`;
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, w - 4, h - 4);
      ctx.translate(w / 2, h / 2);
      ctx.rotate(t * 1.2);
      ctx.strokeStyle = `rgba(232, 121, 249, ${0.7 * pulse})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, w * 0.42, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 受擊高光閃白
    if (hitFlash > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.65, hitFlash * 0.65)})`;
      ctx.fillRect(0, 0, w, h);
    }

    // 被打斷暈眩星星
    if (stunned) {
      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3;
      ctx.strokeText('★ 💫 ★', w / 2, 18);
      ctx.fillText('★ 💫 ★', w / 2, 18);
    }

    ctx.restore();
  }

  window.ItemSprites = {
    drawItemGraphic,
    getItemSpriteDataUrl,
    drawBossPortrait,
    getChibiArchetype,
    hashString
  };
})();
