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

  // 依據道具名稱與類型自動配對外觀（涵蓋全 315 種道具）
  function getVisualKind(def) {
    const n = def.name || '';
    if (def.type === 'food') return 'food';
    if (n.includes('斧') || n.includes('鐮')) return 'axe';
    if (n.includes('鎚') || n.includes('錘') || n.includes('鐘')) return 'hammer';
    if (n.includes('巨劍') || n.includes('大劍') || n.includes('長刀') || n.includes('聖劍') || n.includes('闊劍')) return 'greatsword';
    if (n.includes('劍') || n.includes('刃') || n.includes('匕') || n.includes('刀')) return 'sword';
    if (n.includes('槍') || n.includes('戟') || n.includes('矛') || n.includes('針')) return 'lance';
    if (n.includes('弓') || n.includes('弩') || n.includes('箭塔')) return 'bow';
    if (n.includes('杖') || n.includes('燈') || n.includes('法書') || n.includes('砲')) return 'staff';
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
    } else if (kind === 'feather') {
      ctx.fillStyle = '#a7f3d0';
      ctx.beginPath();
      ctx.ellipse(0, -2, 6, 15, 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-6, 12); ctx.lineTo(6, -13);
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
    } else if (kind === 'cauldron') {
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.arc(0, 3, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = def.coopSynergy ? '#e879f9' : '#4ade80';
      ctx.beginPath();
      ctx.ellipse(0, -6, 11, 4, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 'food') {
      ctx.fillStyle = '#d97706';
      ctx.beginPath();
      ctx.ellipse(0, 3, 14, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.ellipse(0, 0, 10, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    } else if (kind === 'potion') {
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(-3.5, -15, 7, 5);
      ctx.fillStyle = def.color;
      ctx.beginPath();
      ctx.arc(0, 3, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.arc(-4, -1, 3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = def.color;
      ctx.beginPath();
      ctx.moveTo(0, -15); ctx.lineTo(12, -3); ctx.lineTo(8, 13); ctx.lineTo(-8, 13); ctx.lineTo(-12, -3);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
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
    } else if (kind === 'greatsword' || kind === 'sword') {
      const len = kind === 'greatsword' ? 23 : 18;
      const w = kind === 'greatsword' ? 5 : 3.5;
      ctx.fillStyle = '#f1f5f9';
      ctx.beginPath();
      ctx.moveTo(-w / 2, -3); ctx.lineTo(0, -len - 4); ctx.lineTo(w / 2, -3);
      ctx.closePath(); ctx.fill();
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
      ctx.beginPath(); ctx.arc(-2, -6, 13, -Math.PI * 0.45, Math.PI * 0.45); ctx.stroke();
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, -19); ctx.lineTo(0, 7); ctx.stroke();
    } else if (kind === 'staff') {
      ctx.strokeStyle = '#a16207';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(0, 6); ctx.lineTo(0, -21); ctx.stroke();
      ctx.fillStyle = def.color;
      ctx.beginPath(); ctx.arc(0, -23, 4.5, 0, Math.PI * 2); ctx.fill();
    } else if (kind === 'book') {
      ctx.fillStyle = def.color;
      ctx.fillRect(-7, -13, 14, 16);
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-7, -13, 14, 16);
    } else if (kind === 'towershield') {
      ctx.fillStyle = def.color;
      ctx.beginPath();
      ctx.moveTo(-8, -12); ctx.lineTo(8, -12); ctx.lineTo(8, 2); ctx.lineTo(0, 12); ctx.lineTo(-8, 2);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    } else {
      ctx.fillStyle = def.color;
      ctx.beginPath(); ctx.arc(0, -6, 7, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.2; ctx.stroke();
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

    // 飾品、純被動、食物、藥水與魔導器直接繪製高辨識度物品圖示
    if (def.type === 'accessory' || def.type === 'food' || def.type === 'potion' || (def.type === 'relic' && def.cooldown === 0)) {
      const bounce = swingProgress > 0 ? -Math.sin(swingProgress * Math.PI) * 4 : 0;
      ctx.translate(0, bounce);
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

    const baseAngle = kind === 'towershield' ? 0.05 : -0.35;
    const swingAngle = swingProgress > 0 ? baseAngle + Math.sin(swingProgress * Math.PI) * 1.45 : baseAngle;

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
      ctx.fillStyle = '#334155'; ctx.strokeStyle = '#fb923c'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-36, -6); ctx.lineTo(-22, -24); ctx.lineTo(-10, -12); ctx.lineTo(-28, 12); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(36, -6); ctx.lineTo(22, -24); ctx.lineTo(10, -12); ctx.lineTo(28, 12); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#1e293b';
      ctx.beginPath(); ctx.moveTo(-22, -10); ctx.lineTo(22, -10); ctx.lineTo(16, 28); ctx.lineTo(-16, 28); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f97316';
      ctx.beginPath(); ctx.moveTo(0, 2); ctx.lineTo(9, 11); ctx.lineTo(0, 20); ctx.lineTo(-9, 11); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#475569';
      ctx.beginPath(); ctx.moveTo(-14, -28); ctx.lineTo(14, -28); ctx.lineTo(17, -10); ctx.lineTo(-17, -10); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath(); ctx.moveTo(-12, -21); ctx.lineTo(0, -17); ctx.lineTo(12, -21); ctx.lineTo(10, -15); ctx.lineTo(0, -13); ctx.lineTo(-10, -15); ctx.closePath(); ctx.fill();
    } else if (stageNum === 2) {
      ctx.fillStyle = '#0ea5e9';
      for (let i = 0; i < 8; i++) {
        ctx.save(); ctx.rotate((i / 8) * Math.PI * 2 + t * 0.3);
        ctx.beginPath(); ctx.moveTo(-6, -18); ctx.lineTo(0, -35); ctx.lineTo(6, -18); ctx.closePath(); ctx.fill(); ctx.restore();
      }
      ctx.fillStyle = '#fde047';
      ctx.beginPath(); ctx.moveTo(-14, -16); ctx.lineTo(-28, -36); ctx.lineTo(-6, -22); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(14, -16); ctx.lineTo(28, -36); ctx.lineTo(6, -22); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#1e3a8a'; ctx.strokeStyle = '#7dd3fc'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-18, -18); ctx.lineTo(18, -18); ctx.lineTo(22, 6); ctx.lineTo(0, 24); ctx.lineTo(-22, 6); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath(); ctx.moveTo(-14, -6); ctx.lineTo(-4, -1); ctx.lineTo(-12, 2); ctx.moveTo(14, -6); ctx.lineTo(4, -1); ctx.lineTo(12, 2); ctx.fill();
    } else if (stageNum === 3) {
      const wingFlap = Math.sin(t * 1.6) * 4;
      ctx.fillStyle = '#f97316';
      ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(-38, -22 + wingFlap); ctx.lineTo(-32, 6 + wingFlap); ctx.lineTo(-12, 14); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(38, -22 + wingFlap); ctx.lineTo(32, 6 + wingFlap); ctx.lineTo(12, 14); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#facc15';
      ctx.beginPath(); ctx.moveTo(0, -38); ctx.lineTo(6, -18); ctx.lineTo(-6, -18); ctx.moveTo(-14, -32); ctx.lineTo(-4, -16); ctx.lineTo(-12, -14); ctx.moveTo(14, -32); ctx.lineTo(4, -16); ctx.lineTo(12, -14); ctx.fill();
      ctx.fillStyle = '#991b1b'; ctx.strokeStyle = '#fde047'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, -22); ctx.lineTo(18, -4); ctx.lineTo(12, 20); ctx.lineTo(0, 28); ctx.lineTo(-12, 20); ctx.lineTo(-18, -4); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath(); ctx.moveTo(-12, -4); ctx.lineTo(-4, 0); ctx.lineTo(-10, 3); ctx.moveTo(12, -4); ctx.lineTo(4, 0); ctx.lineTo(10, 3); ctx.fill();
    } else {
      ctx.strokeStyle = '#e879f9'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(0, -2, 31, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#facc15';
      ctx.beginPath(); ctx.moveTo(-12, -14); ctx.lineTo(-32, -36); ctx.lineTo(-18, -10); ctx.moveTo(12, -14); ctx.lineTo(32, -36); ctx.lineTo(18, -10); ctx.fill();
      ctx.fillStyle = '#1e1b4b'; ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(0, -24); ctx.lineTo(22, -8); ctx.lineTo(18, 16); ctx.lineTo(0, 28); ctx.lineTo(-18, 16); ctx.lineTo(-22, -8); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath(); ctx.moveTo(-15, -6); ctx.lineTo(-4, -1); ctx.lineTo(-13, 3); ctx.moveTo(15, -6); ctx.lineTo(4, -1); ctx.lineTo(13, 3); ctx.fill();
      ctx.fillStyle = '#c084fc';
      ctx.beginPath(); ctx.arc(0, 13, 6, 0, Math.PI * 2); ctx.fill();
    }

    if (hitFlash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${hitFlash * 0.6})`;
      ctx.fillRect(-45, -45, 90, 90);
    }
    if (stunned) {
      ctx.fillStyle = '#fde047'; ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'center';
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
