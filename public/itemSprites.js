(() => {
  const { CLASSES, ITEM_DEFS } = window.GameData;

  const spriteUrlCache = new Map();
  const customImageCache = new Map();

  function tryLoadCustomAsset(key) {
    if (customImageCache.has(key)) return customImageCache.get(key);
    const entry = { loaded: false, failed: false, img: new Image() };
    entry.img.onload = () => { entry.loaded = true; };
    entry.img.onerror = () => { entry.failed = true; };
    entry.img.src = `/assets/${key}.png`;
    customImageCache.set(key, entry);
    return entry;
  }

  function getVisualKind(def) {
    const k = def.key;
    if (k.includes('axe')) return 'axe';
    if (k.includes('hammer') || k.includes('mace')) return 'hammer';
    if (k.includes('greatsword') || k.includes('blade')) return 'greatsword';
    if (k.includes('dagger')) return 'dagger';
    if (k.includes('lance')) return 'lance';
    if (k.includes('bow')) return 'bow';
    if (k.includes('trap')) return 'trap';
    if (k.includes('staff') || k.includes('lightning')) return 'staff';
    if (k.includes('wand')) return 'wand';
    if (k.includes('meteor') || k.includes('book') || k.includes('prayer')) return 'book';
    if (k.includes('bomb') || k.includes('acid') || k.includes('plague')) return 'bomb';
    if (def.type === 'shield') return k.includes('tower') || k.includes('aegis') ? 'towershield' : 'shield';
    if (def.type === 'potion') return k.includes('horn') ? 'horn' : k.includes('stone') ? 'gem' : 'potion';
    if (k.includes('whetstone')) return 'whetstone';
    if (k.includes('feather')) return 'feather';
    if (k.includes('quiver')) return 'quiver';
    if (k.includes('banner')) return 'banner';
    if (k.includes('totem')) return 'totem';
    if (k.includes('cauldron')) return 'cauldron';
    if (k.includes('focus')) return 'mirror';
    return 'gem';
  }

  function drawAccessoryOnly(ctx, def, kind) {
    ctx.save();
    ctx.shadowColor = def.color;
    ctx.shadowBlur = 8;

    if (kind === 'whetstone') {
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.roundRect(-14, -7, 28, 14, 4);
      ctx.fill();
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.strokeStyle = '#475569';
      ctx.beginPath();
      ctx.moveTo(-8, -3);
      ctx.lineTo(8, 3);
      ctx.stroke();
    } else if (kind === 'feather') {
      ctx.fillStyle = '#a7f3d0';
      ctx.beginPath();
      ctx.ellipse(0, -2, 6, 15, 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-6, 12);
      ctx.lineTo(6, -13);
      ctx.stroke();
    } else if (kind === 'quiver') {
      ctx.fillStyle = '#92400e';
      ctx.fillRect(-6, -6, 12, 20);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-3, -6); ctx.lineTo(-5, -15);
      ctx.moveTo(2, -6); ctx.lineTo(4, -15);
      ctx.stroke();
    } else if (kind === 'banner') {
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-8, -16); ctx.lineTo(-8, 16);
      ctx.stroke();
      ctx.fillStyle = def.color;
      ctx.beginPath();
      ctx.moveTo(-7, -15); ctx.lineTo(12, -8); ctx.lineTo(-7, 2);
      ctx.closePath();
      ctx.fill();
    } else if (kind === 'totem') {
      ctx.fillStyle = '#b45309';
      ctx.beginPath();
      ctx.roundRect(-8, -14, 16, 28, 4);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(-5, -8, 3, 3);
      ctx.fillRect(2, -8, 3, 3);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(-4, 1, 8, 4);
    } else if (kind === 'cauldron') {
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.arc(0, 3, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4ade80';
      ctx.beginPath();
      ctx.ellipse(0, -6, 11, 4, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = def.color;
      ctx.beginPath();
      ctx.moveTo(0, -15);
      ctx.lineTo(12, -3);
      ctx.lineTo(8, 13);
      ctx.lineTo(-8, 13);
      ctx.lineTo(-12, -3);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.moveTo(0, -12); ctx.lineTo(5, -3); ctx.lineTo(0, 3); ctx.lineTo(-5, -3);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
  }

  function drawHeldGear(ctx, def, kind) {
    ctx.save();
    if (kind === 'axe') {
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, 4); ctx.lineTo(0, -18); ctx.stroke();
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.moveTo(0, -17); ctx.lineTo(12, -21); ctx.lineTo(12, -9); ctx.lineTo(0, -12);
      ctx.closePath(); ctx.fill();
    } else if (kind === 'hammer') {
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(0, 5); ctx.lineTo(0, -19); ctx.stroke();
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-9, -23, 18, 9);
      ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 1;
      ctx.strokeRect(-9, -23, 18, 9);
    } else if (kind === 'greatsword' || kind === 'sword' || kind === 'dagger') {
      const len = kind === 'greatsword' ? 23 : kind === 'dagger' ? 14 : 19;
      const w = kind === 'greatsword' ? 5 : 3.5;
      ctx.fillStyle = '#f1f5f9';
      ctx.beginPath();
      ctx.moveTo(-w / 2, -3);
      ctx.lineTo(0, -len - 4);
      ctx.lineTo(w / 2, -3);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#facc15';
      ctx.fillRect(-6, -4, 12, 3);
    } else if (kind === 'lance') {
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(0, -24); ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath(); ctx.moveTo(-4, -20); ctx.lineTo(0, -28); ctx.lineTo(4, -20); ctx.closePath(); ctx.fill();
    } else if (kind === 'bow') {
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(-2, -6, 13, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.stroke();
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, -19); ctx.lineTo(0, 7); ctx.stroke();
    } else if (kind === 'staff' || kind === 'wand') {
      const topY = kind === 'staff' ? -21 : -15;
      ctx.strokeStyle = '#a16207';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(0, 6); ctx.lineTo(0, topY); ctx.stroke();
      ctx.fillStyle = def.color;
      ctx.shadowColor = def.color;
      ctx.shadowBlur = 6;
      ctx.beginPath(); ctx.arc(0, topY - 2, 4.5, 0, Math.PI * 2); ctx.fill();
    } else if (kind === 'book') {
      ctx.fillStyle = def.color;
      ctx.fillRect(-7, -13, 14, 16);
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-7, -13, 14, 16);
    } else if (kind === 'shield' || kind === 'towershield') {
      const rw = kind === 'towershield' ? 9 : 7;
      const rh = kind === 'towershield' ? 13 : 10;
      ctx.fillStyle = def.color;
      ctx.beginPath();
      ctx.moveTo(-rw, -rh);
      ctx.lineTo(rw, -rh);
      ctx.lineTo(rw, 2);
      ctx.lineTo(0, rh);
      ctx.lineTo(-rw, 2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    } else if (kind === 'potion' || kind === 'bomb') {
      ctx.fillStyle = def.color;
      ctx.beginPath(); ctx.arc(0, -6, 7, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(-2.5, -15, 5, 3);
    } else {
      ctx.fillStyle = def.color;
      ctx.beginPath(); ctx.arc(0, -7, 6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawItemGraphic(ctx, def, cx, cy, scale = 1.0, swingProgress = 0) {
    if (!def) return;

    const custom = tryLoadCustomAsset(def.key);
    if (custom && custom.loaded) {
      const s = 44 * scale;
      ctx.drawImage(custom.img, cx - s / 2, cy - s / 2, s, s);
      return;
    }

    const kind = getVisualKind(def);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    if (def.type === 'passive') {
      drawAccessoryOnly(ctx, def, kind);
      ctx.restore();
      return;
    }

    const cls = CLASSES[def.cls] || { color: '#94a3b8' };
    const lungeX = swingProgress > 0 ? Math.sin(swingProgress * Math.PI) * 5 : 0;

    ctx.save();
    ctx.translate(-7 + lungeX * 0.5, 2);
    ctx.fillStyle = cls.color;
    ctx.beginPath();
    ctx.roundRect(-7, -2, 14, 14, 4);
    ctx.fill();
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(0, -8, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = cls.color;
    ctx.beginPath();
    ctx.arc(0, -10, 7.5, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(2, -9, 2, 2.5);
    ctx.restore();

    const baseAngle = kind === 'shield' || kind === 'towershield' ? 0.05 : -0.35;
    const swingAngle = swingProgress > 0
      ? baseAngle + Math.sin(swingProgress * Math.PI) * 1.45
      : baseAngle;

    ctx.save();
    ctx.translate(6 + lungeX, 3);
    ctx.rotate(swingAngle);
    drawHeldGear(ctx, def, kind);
    ctx.restore();

    if (swingProgress > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.85)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(6 + lungeX, 3, 18, -0.8, 0.8);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  function getItemSpriteDataUrl(itemKey) {
    if (spriteUrlCache.has(itemKey)) return spriteUrlCache.get(itemKey);
    const def = ITEM_DEFS[itemKey];
    const off = document.createElement('canvas');
    off.width = 56;
    off.height = 46;
    const octx = off.getContext('2d');
    drawItemGraphic(octx, def, 28, 25, 1.05, 0);
    const url = off.toDataURL();
    spriteUrlCache.set(itemKey, url);
    return url;
  }

  // === 4 隻超兇猛（霸氣機甲/神獸風格，非恐怖）Boss 動態立繪 ===
  function drawBossPortrait(ctx, stageNum, w, h, anim = {}) {
    const custom = tryLoadCustomAsset(`boss_${stageNum}`);
    ctx.save();
    ctx.clearRect(0, 0, w, h);

    if (custom && custom.loaded) {
      ctx.drawImage(custom.img, 0, 0, w, h);
      ctx.restore();
      return;
    }

    const t = (anim.time || 0) * 0.004;
    const breath = Math.sin(t) * 2.2;
    const charging = Boolean(anim.charging);
    const stunned = Boolean(anim.stunned);
    const hitFlash = anim.hitFlash || 0;

    // 背景霸氣光環
    const bgColors = {
      1: ['#431407', '#ea580c'],
      2: ['#082f49', '#0284c7'],
      3: ['#450a0a', '#dc2626'],
      4: ['#2e1065', '#9333ea']
    };
    const [cDark, cGlow] = bgColors[stageNum] || bgColors[1];
    const grad = ctx.createRadialGradient(w / 2, h / 2, 6, w / 2, h / 2, w * 0.65);
    grad.addColorStop(0, charging ? '#f43f5e' : cGlow);
    grad.addColorStop(1, cDark);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.translate(w / 2, h / 2 + breath);
    const s = Math.min(w, h) / 84;
    ctx.scale(s, s);

    if (stageNum === 1) {
      // 【第1關：熔岩鍛造巨像】超重裝鋼鐵機甲泰坦
      // 巨型肩甲
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-36, -6); ctx.lineTo(-22, -24); ctx.lineTo(-10, -12); ctx.lineTo(-28, 12);
      ctx.closePath(); ctx.fill(); ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(36, -6); ctx.lineTo(22, -24); ctx.lineTo(10, -12); ctx.lineTo(28, 12);
      ctx.closePath(); ctx.fill(); ctx.stroke();

      // 胸甲與熔岩核心
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.moveTo(-22, -10); ctx.lineTo(22, -10); ctx.lineTo(16, 28); ctx.lineTo(-16, 28);
      ctx.closePath(); ctx.fill(); ctx.stroke();

      ctx.fillStyle = '#f97316';
      ctx.shadowColor = '#fb923c';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(0, 2); ctx.lineTo(9, 11); ctx.lineTo(0, 20); ctx.lineTo(-9, 11);
      ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0;

      // 鋼鐵頭盔與怒目護目鏡
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.moveTo(-14, -28); ctx.lineTo(14, -28); ctx.lineTo(17, -10); ctx.lineTo(-17, -10);
      ctx.closePath(); ctx.fill(); ctx.stroke();

      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.moveTo(-12, -21); ctx.lineTo(0, -17); ctx.lineTo(12, -21); ctx.lineTo(10, -15); ctx.lineTo(0, -13); ctx.lineTo(-10, -15);
      ctx.closePath(); ctx.fill();
    } else if (stageNum === 2) {
      // 【第2關：蒼雷暴風獅王】雙雷角＋狂野鬃毛戰獅
      // 雷電鬃毛
      ctx.fillStyle = '#0ea5e9';
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 + t * 0.3;
        ctx.save();
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.moveTo(-6, -18); ctx.lineTo(0, -35); ctx.lineTo(6, -18);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      }

      // 雙巨型雷角
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(-14, -16); ctx.lineTo(-28, -36); ctx.lineTo(-6, -22);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(14, -16); ctx.lineTo(28, -36); ctx.lineTo(6, -22);
      ctx.closePath(); ctx.fill();

      // 獅王頭鎧
      ctx.fillStyle = '#1e3a8a';
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-18, -18); ctx.lineTo(18, -18); ctx.lineTo(22, 6); ctx.lineTo(0, 24); ctx.lineTo(-22, 6);
      ctx.closePath(); ctx.fill(); ctx.stroke();

      // 銳利兇猛雙眼
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.moveTo(-14, -6); ctx.lineTo(-4, -1); ctx.lineTo(-12, 2);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(14, -6); ctx.lineTo(4, -1); ctx.lineTo(12, 2);
      ctx.closePath(); ctx.fill();

      // 獠牙下顎
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(-10, 10); ctx.lineTo(-6, 20); ctx.lineTo(-3, 11);
      ctx.moveTo(10, 10); ctx.lineTo(6, 20); ctx.lineTo(3, 11);
      ctx.fill();
    } else if (stageNum === 3) {
      // 【第3關：熾焰太陽鳳凰】烈焰雙翼＋日冕王冠神鳥
      const wingFlap = Math.sin(t * 1.6) * 4;
      // 烈焰雙翼
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.moveTo(-10, 0); ctx.lineTo(-38, -22 + wingFlap); ctx.lineTo(-32, 6 + wingFlap); ctx.lineTo(-12, 14);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(10, 0); ctx.lineTo(38, -22 + wingFlap); ctx.lineTo(32, 6 + wingFlap); ctx.lineTo(12, 14);
      ctx.closePath(); ctx.fill();

      // 日冕三叉羽冠
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(0, -38); ctx.lineTo(6, -18); ctx.lineTo(-6, -18);
      ctx.moveTo(-14, -32); ctx.lineTo(-4, -16); ctx.lineTo(-12, -14);
      ctx.moveTo(14, -32); ctx.lineTo(4, -16); ctx.lineTo(12, -14);
      ctx.fill();

      // 鳳凰頭甲
      ctx.fillStyle = '#991b1b';
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -22); ctx.lineTo(18, -4); ctx.lineTo(12, 20); ctx.lineTo(0, 28); ctx.lineTo(-12, 20); ctx.lineTo(-18, -4);
      ctx.closePath(); ctx.fill(); ctx.stroke();

      // 金色鷹喙與烈焰眼
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.moveTo(-12, -4); ctx.lineTo(-4, 0); ctx.lineTo(-10, 3);
      ctx.moveTo(12, -4); ctx.lineTo(4, 0); ctx.lineTo(10, 3);
      ctx.fill();

      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(-5, 4); ctx.lineTo(5, 4); ctx.lineTo(0, 18);
      ctx.closePath(); ctx.fill();
    } else {
      // 【第4關：星穹終焉龍皇】黑金機械古龍＋星辰能量核心
      // 背後星辰光輪
      ctx.strokeStyle = '#e879f9';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, -2, 31, 0, Math.PI * 2);
      ctx.stroke();

      // 雙黑金龍角
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(-12, -14); ctx.lineTo(-32, -36); ctx.lineTo(-18, -10);
      ctx.moveTo(12, -14); ctx.lineTo(32, -36); ctx.lineTo(18, -10);
      ctx.fill();

      // 龍皇黑金重甲頭顱
      ctx.fillStyle = '#1e1b4b';
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, -24); ctx.lineTo(22, -8); ctx.lineTo(18, 16); ctx.lineTo(0, 28); ctx.lineTo(-18, 16); ctx.lineTo(-22, -8);
      ctx.closePath(); ctx.fill(); ctx.stroke();

      // 紫金龍瞳
      ctx.fillStyle = '#f43f5e';
      ctx.shadowColor = '#f43f5e';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(-15, -6); ctx.lineTo(-4, -1); ctx.lineTo(-13, 3);
      ctx.moveTo(15, -6); ctx.lineTo(4, -1); ctx.lineTo(13, 3);
      ctx.fill();
      ctx.shadowBlur = 0;

      // 星穹能量核心
      ctx.fillStyle = '#c084fc';
      ctx.beginPath();
      ctx.arc(0, 13, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    // 受擊白光
    if (hitFlash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${hitFlash * 0.6})`;
      ctx.fillRect(-45, -45, 90, 90);
    }

    // 暈眩星星環繞
    if (stunned) {
      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('★ 💫 ★', 0, -28);
    }

    ctx.restore();
  }

  window.ItemSprites = {
    drawItemGraphic,
    getItemSpriteDataUrl,
    drawBossPortrait
  };
})();
