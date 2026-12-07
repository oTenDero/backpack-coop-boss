(() => {
  const { CLASSES, ITEM_DEFS } = window.GameData;

  const spriteUrlCache = new Map();
  const customImageCache = new Map(); // 支援 /assets/<key>.png 自動覆蓋

  // 預先嘗試載入 public/assets/<key>.png（若你有放外部圖包會自動使用）
  function tryLoadCustomAsset(key) {
    if (customImageCache.has(key)) return customImageCache.get(key);
    const entry = { loaded: false, failed: false, img: new Image() };
    entry.img.onload = () => { entry.loaded = true; };
    entry.img.onerror = () => { entry.failed = true; };
    entry.img.src = `/assets/${key}.png`;
    customImageCache.set(key, entry);
    return entry;
  }

  // 判斷裝備外觀類型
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
    // 純被動小飾品類
    if (k.includes('whetstone')) return 'whetstone';
    if (k.includes('feather')) return 'feather';
    if (k.includes('quiver')) return 'quiver';
    if (k.includes('banner')) return 'banner';
    if (k.includes('totem')) return 'totem';
    if (k.includes('cauldron')) return 'cauldron';
    if (k.includes('focus')) return 'mirror';
    return 'gem';
  }

  // 繪製純飾品/被動道具（無角色）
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
      // 寶石 / 水晶 / 聚焦鏡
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

  // 繪製手持的武器/盾牌/藥水（以手部原點 (0,0) 旋轉揮舞）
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
      // 劍身
      ctx.fillStyle = '#f1f5f9';
      ctx.beginPath();
      ctx.moveTo(-w / 2, -3);
      ctx.lineTo(0, -len - 4);
      ctx.lineTo(w / 2, -3);
      ctx.closePath();
      ctx.fill();
      // 護手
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

  /**
   * 在指定中心點繪製「角色揮舞裝備」或「純飾品」
   * @param {CanvasRenderingContext2D} ctx
   * @param {Object} def ITEM_DEFS 項目
   * @param {number} cx 中心 X
   * @param {number} cy 中心 Y
   * @param {number} scale 縮放倍率
   * @param {number} swingProgress 0~1（觸發揮舞動畫進度）
   */
  function drawItemGraphic(ctx, def, cx, cy, scale = 1.0, swingProgress = 0) {
    if (!def) return;

    // 若使用者有放外部圖片 public/assets/<key>.png 則優先使用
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

    // 純被動小飾品：只畫飾品本身，不畫角色
    if (def.type === 'passive') {
      drawAccessoryOnly(ctx, def, kind);
      ctx.restore();
      return;
    }

    // 武器 / 盾牌 / 藥水：畫 Q 版小角色在左側揮舞右側裝備
    const cls = CLASSES[def.cls] || { color: '#94a3b8' };
    const lungeX = swingProgress > 0 ? Math.sin(swingProgress * Math.PI) * 5 : 0;

    // 1. Q 版角色身體（左側 x = -7）
    ctx.save();
    ctx.translate(-7 + lungeX * 0.5, 2);

    // 披風/身體
    ctx.fillStyle = cls.color;
    ctx.beginPath();
    ctx.roundRect(-7, -2, 14, 14, 4);
    ctx.fill();

    // 頭部
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(0, -8, 7.5, 0, Math.PI * 2);
    ctx.fill();

    // 頭盔/髮帶（職業色）
    ctx.fillStyle = cls.color;
    ctx.beginPath();
    ctx.arc(0, -10, 7.5, Math.PI, Math.PI * 2);
    ctx.fill();

    // 眼睛（朝右看）
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(2, -9, 2, 2.5);
    ctx.restore();

    // 2. 手持裝備（右側 x = +6，觸發時大幅度揮砍並帶出光弧）
    const baseAngle = kind === 'shield' || kind === 'towershield' ? 0.05 : -0.35;
    const swingAngle = swingProgress > 0
      ? baseAngle + Math.sin(swingProgress * Math.PI) * 1.45
      : baseAngle;

    ctx.save();
    ctx.translate(6 + lungeX, 3);
    ctx.rotate(swingAngle);
    drawHeldGear(ctx, def, kind);
    ctx.restore();

    // 揮舞斬擊光弧特效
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

  // 產生給商店/暫存區 HTML 卡片用的 PNG DataURL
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

  window.ItemSprites = {
    drawItemGraphic,
    getItemSpriteDataUrl
  };
})();
