(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.GameData = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  // 5 個職業定義（被動效果會自動掛載進 StatPipeline）
  const CLASSES = {
    berserker: {
      id: 'berserker',
      name: '狂戰士',
      icon: '🪓',
      color: '#ef4444',
      passiveDesc: '所有武器基礎傷害 +12%',
      passiveMods: (ctx) =>
        ctx.def && ctx.def.type === 'weapon'
          ? [{ stat: 'damage', op: 'pctAdd', value: 0.12 }]
          : []
    },
    paladin: {
      id: 'paladin',
      name: '聖騎士',
      icon: '🛡️',
      color: '#3b82f6',
      passiveDesc: '所有道具護盾獲得量 +18%',
      passiveMods: () => [{ stat: 'shield', op: 'pctAdd', value: 0.18 }]
    },
    ranger: {
      id: 'ranger',
      name: '遊俠',
      icon: '🏹',
      color: '#22c55e',
      passiveDesc: '所有道具冷卻速度 +10%',
      passiveMods: () => [{ stat: 'cooldownSpeed', op: 'pctAdd', value: 0.10 }]
    },
    arcanist: {
      id: 'arcanist',
      name: '秘術師',
      icon: '🔮',
      color: '#a855f7',
      passiveDesc: '所有道具體力消耗 -20%',
      passiveMods: () => [{ stat: 'staminaCost', op: 'pctAdd', value: -0.20 }]
    },
    alchemist: {
      id: 'alchemist',
      name: '鍊金術士',
      icon: '⚗️',
      color: '#eab308',
      passiveDesc: '治療與體力恢復效果 +20%',
      passiveMods: () => [
        { stat: 'heal', op: 'pctAdd', value: 0.20 },
        { stat: 'staminaGain', op: 'pctAdd', value: 0.20 }
      ]
    }
  };

  // 工具函式：簡化 50 個道具定義
  // star 格式：{ pattern: 'orthogonal'|'sides', target: 'weapon'|'shield'|'all', mode: 'self'|'others', stat: 'damage'|'haste'|'shield'|'allPower', value: number }
  const RAW_ITEMS = [
    // ================= 1. 狂戰士 (10) =================
    { key: 'bz_axe', cls: 'berserker', name: '伐木斧', type: 'weapon', cost: 6, shape: [1, 2], cd: 2.0, stam: 6, dmg: 13, color: '#c97a4b', desc: '基礎近戰斧，穩定輸出。' },
    { key: 'bz_blade', cls: 'berserker', name: '寬刃大劍', type: 'weapon', cost: 9, shape: [1, 2, 3], cd: 2.4, stam: 9, dmg: 25, color: '#d97706', desc: '沉重的大劍，單發傷害高。' },
    { key: 'bz_dagger', cls: 'berserker', name: '雙血匕首', type: 'weapon', cost: 8, shape: [1, 5], cd: 1.4, stam: 4, dmg: 9, color: '#dc2626', star: { pattern: 'orthogonal', target: 'weapon', mode: 'self', stat: 'haste', value: 0.12 }, desc: '緊貼其他武器時，自身冷卻速度 +12%。' },
    { key: 'bz_hammer', cls: 'berserker', name: '碎骨戰鎚', type: 'weapon', cost: 14, shape: [2, 5, 6, 7, 10], cd: 3.4, stam: 14, dmg: 52, color: '#b91c1c', desc: '巨型雙手鎚，高耗體爆發傷害。' },
    { key: 'bz_greatsword', cls: 'berserker', name: '狂怒巨劍', type: 'weapon', cost: 15, shape: [3, 5, 6, 7, 8, 11], cd: 2.8, stam: 12, dmg: 40, color: '#f59e0b', star: { pattern: 'orthogonal', target: 'weapon', mode: 'self', stat: 'haste', value: 0.15 }, desc: '上下左右每緊貼 1 把武器，自身冷卻速度 +15%。' },
    { key: 'bz_whetstone', cls: 'berserker', name: '磨刀石', type: 'passive', cost: 7, shape: [1, 5], cd: 0, stam: 0, color: '#94a3b8', star: { pattern: 'sides', target: 'weapon', mode: 'others', stat: 'damage', value: 6 }, desc: '純被動：左右緊貼的武器基礎傷害 +6。' },
    { key: 'bz_horn', cls: 'berserker', name: '戰吼號角', type: 'potion', cost: 9, shape: [1, 2, 5], cd: 4.2, stam: 0, stamGain: 18, heal: 5, color: '#ea580c', desc: '鼓舞士氣，恢復 18 體力與 5 生命。' },
    { key: 'bz_buckler', cls: 'berserker', name: '尖刺圓盾', type: 'shield', cost: 8, shape: [1, 2, 5, 6], cd: 3.0, stam: 2, shield: 16, dmg: 8, color: '#9f1239', desc: '攻守兼備，獲得 16 護盾並造成 8 傷害。' },
    { key: 'bz_totem', cls: 'berserker', name: '狂暴圖騰', type: 'passive', cost: 11, shape: [2, 5, 6, 7], cd: 0, stam: 0, color: '#f97316', star: { pattern: 'orthogonal', target: 'all', mode: 'others', stat: 'haste', value: 0.12 }, desc: '純被動：周圍緊貼的所有道具冷卻速度 +12%。' },
    { key: 'bz_meat', cls: 'berserker', name: '戰場烤肉', type: 'potion', cost: 6, shape: [1, 2], cd: 3.6, stam: 0, stamGain: 13, heal: 8, color: '#b45309', desc: '補充體力 13 與生命 8。' },

    // ================= 2. 聖騎士 (10) =================
    { key: 'pa_mace', cls: 'paladin', name: '晨星錘', type: 'weapon', cost: 6, shape: [1, 2], cd: 2.2, stam: 6, dmg: 11, shield: 6, color: '#60a5fa', desc: '揮擊造成 11 傷害並獲得 6 護盾。' },
    { key: 'pa_holysword', cls: 'paladin', name: '聖光長劍', type: 'weapon', cost: 11, shape: [1, 2, 3, 6], cd: 2.6, stam: 9, dmg: 24, heal: 7, color: '#38bdf8', desc: '造成 24 傷害並治療全隊 7 生命。' },
    { key: 'pa_towershield', cls: 'paladin', name: '堡壘塔盾', type: 'shield', cost: 11, shape: [2, 5, 6, 7, 8, 10], cd: 3.0, stam: 0, shield: 28, color: '#2563eb', desc: '重型塔盾，提供 28 點全隊護盾。' },
    { key: 'pa_buckler', cls: 'paladin', name: '聖紋小盾', type: 'shield', cost: 6, shape: [1, 5], cd: 2.2, stam: 0, shield: 13, color: '#3b82f6', desc: '輕便盾牌，快速提供 13 護盾。' },
    { key: 'pa_aegis', cls: 'paladin', name: '守護神盾', type: 'shield', cost: 15, shape: [1, 2, 5, 6, 9, 10], cd: 3.6, stam: 0, shield: 36, color: '#1d4ed8', star: { pattern: 'orthogonal', target: 'shield', mode: 'others', stat: 'shield', value: 7 }, desc: '提供 36 護盾，並使相鄰盾牌額外 +7 護盾。' },
    { key: 'pa_chalice', cls: 'paladin', name: '聖光聖杯', type: 'potion', cost: 10, shape: [2, 5, 6, 7], cd: 4.0, stam: 0, heal: 18, stamGain: 10, color: '#0ea5e9', desc: '治療 18 生命並恢復 10 體力。' },
    { key: 'pa_banner', cls: 'paladin', name: '信仰戰旗', type: 'passive', cost: 9, shape: [1, 5, 9], cd: 0, stam: 0, color: '#facc15', star: { pattern: 'sides', target: 'shield', mode: 'others', stat: 'shield', value: 8 }, desc: '純被動：左右緊貼的盾牌額外 +8 護盾。' },
    { key: 'pa_sungem', cls: 'paladin', name: '太陽寶石', type: 'passive', cost: 8, shape: [1], cd: 0, stam: 0, color: '#fde047', star: { pattern: 'orthogonal', target: 'all', mode: 'others', stat: 'haste', value: 0.10 }, desc: '純被動：僅佔 1 格，周圍道具冷卻速度 +10%。' },
    { key: 'pa_prayer', cls: 'paladin', name: '祈禱聖典', type: 'potion', cost: 9, shape: [1, 2, 5, 6], cd: 3.5, stam: 0, heal: 13, shield: 12, color: '#7dd3fc', desc: '同時治療 13 生命與賦予 12 護盾。' },
    { key: 'pa_lance', cls: 'paladin', name: '審判長槍', type: 'weapon', cost: 13, shape: [1, 2, 3, 4], cd: 3.0, stam: 10, dmg: 35, color: '#0284c7', star: { pattern: 'orthogonal', target: 'shield', mode: 'self', stat: 'haste', value: 0.18 }, desc: '每緊貼 1 面盾牌，自身冷卻速度 +18%。' },

    // ================= 3. 遊俠 (10) =================
    { key: 'ra_shortbow', cls: 'ranger', name: '獵人短弓', type: 'weapon', cost: 6, shape: [1, 5, 9], cd: 1.8, stam: 4, dmg: 12, color: '#22c55e', desc: '低耗體快速射擊。' },
    { key: 'ra_longbow', cls: 'ranger', name: '精靈長弓', type: 'weapon', cost: 12, shape: [2, 5, 6, 9, 10], cd: 2.3, stam: 7, dmg: 26, color: '#16a34a', star: { pattern: 'sides', target: 'weapon', mode: 'others', stat: 'haste', value: 0.14 }, desc: '輸出同時使左右武器冷卻速度 +14%。' },
    { key: 'ra_crossbow', cls: 'ranger', name: '連發十字弓', type: 'weapon', cost: 10, shape: [2, 5, 6, 7], cd: 1.5, stam: 5, dmg: 15, color: '#15803d', desc: '極快攻速的連發武器。' },
    { key: 'ra_quiver', cls: 'ranger', name: '疾風箭袋', type: 'passive', cost: 8, shape: [1, 5], cd: 0, stam: 0, color: '#86efac', star: { pattern: 'sides', target: 'weapon', mode: 'others', stat: 'haste', value: 0.16 }, desc: '純被動：左右緊貼的武器冷卻速度 +16%。' },
    { key: 'ra_dagger', cls: 'ranger', name: '風行短刃', type: 'weapon', cost: 6, shape: [1, 2], cd: 1.1, stam: 3, dmg: 8, color: '#4ade80', desc: '1.1 秒極速揮擊。' },
    { key: 'ra_trap', cls: 'ranger', name: '捕獸陷阱', type: 'weapon', cost: 9, shape: [1, 2, 5, 6], cd: 3.0, stam: 0, dmg: 21, color: '#65a30d', desc: '不消耗體力，定時對 Boss 造成 21 傷害。' },
    { key: 'ra_berry', cls: 'ranger', name: '森林漿果袋', type: 'potion', cost: 6, shape: [1, 2], cd: 3.0, stam: 0, stamGain: 16, heal: 6, color: '#10b981', desc: '恢復 16 體力與 6 生命。' },
    { key: 'ra_cloak', cls: 'ranger', name: '遊俠披風', type: 'shield', cost: 9, shape: [1, 2, 5, 9], cd: 3.2, stam: 0, shield: 18, stamGain: 7, color: '#059669', desc: '提供 18 護盾並恢復 7 體力。' },
    { key: 'ra_feather', cls: 'ranger', name: '風靈羽毛', type: 'passive', cost: 8, shape: [1], cd: 0, stam: 0, color: '#a7f3d0', star: { pattern: 'orthogonal', target: 'all', mode: 'others', stat: 'haste', value: 0.12 }, desc: '純被動：佔 1 格，周圍道具冷卻速度 +12%。' },
    { key: 'ra_sniper', cls: 'ranger', name: '穿雲重弓', type: 'weapon', cost: 14, shape: [1, 2, 3, 4, 6], cd: 3.3, stam: 10, dmg: 45, color: '#14532d', desc: '遠程狙擊重弓，單發 45 傷害。' },

    // ================= 4. 秘術師 (10) =================
    { key: 'ar_wand', cls: 'arcanist', name: '秘法魔杖', type: 'weapon', cost: 6, shape: [1, 2], cd: 1.9, stam: 2, dmg: 11, color: '#c084fc', desc: '幾乎不耗體力的法術攻擊。' },
    { key: 'ar_firestaff', cls: 'arcanist', name: '烈焰法杖', type: 'weapon', cost: 12, shape: [1, 2, 3, 4], cd: 2.8, stam: 5, dmg: 33, color: '#a855f7', desc: '低耗體高傷火焰法杖。' },
    { key: 'ar_frostorb', cls: 'arcanist', name: '寒冰寶珠', type: 'shield', cost: 10, shape: [1, 2, 5, 6], cd: 2.8, stam: 0, shield: 19, dmg: 9, color: '#818cf8', desc: '提供 19 護盾並造成 9 冰霜傷害。' },
    { key: 'ar_lightning', cls: 'arcanist', name: '雷霆權杖', type: 'weapon', cost: 11, shape: [1, 5, 9], cd: 2.1, stam: 4, dmg: 20, color: '#9333ea', star: { pattern: 'orthogonal', target: 'all', mode: 'others', stat: 'haste', value: 0.10 }, desc: '造成 20 傷害，並使周圍道具冷卻 +10%。' },
    { key: 'ar_crystal', cls: 'arcanist', name: '魔力水晶', type: 'passive', cost: 8, shape: [1], cd: 0, stam: 0, color: '#e879f9', star: { pattern: 'orthogonal', target: 'weapon', mode: 'others', stat: 'damage', value: 6 }, desc: '純被動：佔 1 格，周圍武器傷害 +6。' },
    { key: 'ar_spellbook', cls: 'arcanist', name: '秘術魔導書', type: 'passive', cost: 11, shape: [1, 2, 5, 6], cd: 0, stam: 0, color: '#7e22ce', star: { pattern: 'orthogonal', target: 'all', mode: 'others', stat: 'haste', value: 0.16 }, desc: '純被動：周圍所有道具冷卻速度 +16%。' },
    { key: 'ar_barrier', cls: 'arcanist', name: '魔力屏障', type: 'shield', cost: 9, shape: [2, 5, 6, 7], cd: 3.1, stam: 0, shield: 24, color: '#6366f1', desc: '純淨護盾法術，提供 24 護盾。' },
    { key: 'ar_focus', cls: 'arcanist', name: '星界聚焦鏡', type: 'passive', cost: 10, shape: [2, 5, 7, 10], cd: 0, stam: 0, color: '#d946ef', star: { pattern: 'orthogonal', target: 'weapon', mode: 'others', stat: 'damage', value: 8 }, desc: '純被動：周圍武器傷害 +8。' },
    { key: 'ar_manapot', cls: 'arcanist', name: '魔力湧泉', type: 'potion', cost: 7, shape: [1, 5], cd: 3.4, stam: 0, stamGain: 20, heal: 5, color: '#a78bfa', desc: '恢復 20 全隊體力與 5 生命。' },
    { key: 'ar_meteor', cls: 'arcanist', name: '隕石禁書', type: 'weapon', cost: 16, shape: [1, 2, 3, 5, 6, 7], cd: 4.2, stam: 8, dmg: 64, color: '#581c87', desc: '大型禁術書，每 4.2 秒降下 64 點毀滅傷害。' },

    // ================= 5. 鍊金術士 (10) =================
    { key: 'al_acid', cls: 'alchemist', name: '腐蝕酸瓶', type: 'weapon', cost: 6, shape: [1, 5], cd: 2.0, stam: 2, dmg: 13, color: '#84cc16', desc: '低耗體化學攻擊。' },
    { key: 'al_bomb', cls: 'alchemist', name: '鍊金炸彈', type: 'weapon', cost: 10, shape: [1, 2, 5, 6], cd: 3.0, stam: 4, dmg: 30, color: '#ca8a04', desc: '定時引爆造成 30 傷害。' },
    { key: 'al_vital', cls: 'alchemist', name: '活力魔藥', type: 'potion', cost: 9, shape: [2, 5, 6, 7], cd: 3.6, stam: 0, stamGain: 18, heal: 12, color: '#22c55e', desc: '恢復 18 體力並治療 12 生命。' },
    { key: 'al_heal', cls: 'alchemist', name: '再生靈藥', type: 'potion', cost: 7, shape: [1, 5], cd: 3.0, stam: 0, heal: 16, color: '#4ade80', desc: '專注治療，每 3 秒回復 16 生命。' },
    { key: 'al_iron', cls: 'alchemist', name: '鋼鐵藥劑', type: 'shield', cost: 7, shape: [1, 2], cd: 2.6, stam: 0, shield: 16, color: '#94a3b8', desc: '提供 16 點全隊護盾。' },
    { key: 'al_catalyst', cls: 'alchemist', name: '萬能催化劑', type: 'passive', cost: 9, shape: [1], cd: 0, stam: 0, color: '#facc15', star: { pattern: 'orthogonal', target: 'all', mode: 'others', stat: 'haste', value: 0.14 }, desc: '純被動：佔 1 格，周圍道具冷卻速度 +14%。' },
    { key: 'al_cauldron', cls: 'alchemist', name: '鍊金坩堝', type: 'passive', cost: 13, shape: [1, 2, 3, 5, 6, 7], cd: 0, stam: 0, color: '#d97706', star: { pattern: 'orthogonal', target: 'all', mode: 'others', stat: 'allPower', value: 6 }, desc: '純被動：周圍所有道具的傷害、護盾、治療均 +6。' },
    { key: 'al_brew', cls: 'alchemist', name: '精力特調', type: 'potion', cost: 7, shape: [1, 2], cd: 2.8, stam: 0, stamGain: 22, color: '#eab308', desc: '大幅恢復 22 點全隊體力。' },
    { key: 'al_plague', cls: 'alchemist', name: '劇毒燒瓶', type: 'weapon', cost: 10, shape: [2, 5, 6, 7], cd: 2.4, stam: 3, dmg: 22, color: '#65a30d', star: { pattern: 'orthogonal', target: 'weapon', mode: 'self', stat: 'haste', value: 0.12 }, desc: '每緊貼 1 把武器，自身冷卻速度 +12%。' },
    { key: 'al_stone', cls: 'alchemist', name: '賢者之石', type: 'potion', cost: 16, shape: [1, 2, 5, 6], cd: 4.0, stam: 0, dmg: 18, heal: 15, shield: 15, stamGain: 15, color: '#f43f5e', desc: '全能奇蹟：同時造成 18 傷害、15 治療、15 護盾與 15 體力。' }
  ];

  const ITEM_DEFS = {};
  const CLASS_ITEMS = {};
  for (const cid of Object.keys(CLASSES)) CLASS_ITEMS[cid] = [];

  for (const it of RAW_ITEMS) {
    ITEM_DEFS[it.key] = {
      key: it.key,
      cls: it.cls,
      name: it.name,
      type: it.type,
      cost: it.cost,
      shape: it.shape,
      cooldown: it.cd || 0,
      staminaCost: it.stam || 0,
      damage: it.dmg || 0,
      shield: it.shield || 0,
      heal: it.heal || 0,
      staminaGain: it.stamGain || 0,
      star: it.star || null,
      color: it.color,
      desc: it.desc
    };
    CLASS_ITEMS[it.cls].push(it.key);
  }

  // === 共用幾何與旋轉工具 ===
  function shapeIdsToCoords(ids) {
    return ids.map((id) => ({
      x: (id - 1) % 4,
      y: Math.floor((id - 1) / 4)
    }));
  }

  function getBaseStarCoords(def) {
    if (!def || !def.star) return [];
    const cells = shapeIdsToCoords(def.shape);
    const cellSet = new Set(cells.map((c) => `${c.x},${c.y}`));
    const starMap = new Map();

    const dirs =
      def.star.pattern === 'sides'
        ? [[-1, 0], [1, 0]]
        : [[1, 0], [-1, 0], [0, 1], [0, -1]];

    for (const c of cells) {
      for (const [dx, dy] of dirs) {
        const nx = c.x + dx;
        const ny = c.y + dy;
        const k = `${nx},${ny}`;
        if (!cellSet.has(k)) starMap.set(k, { x: nx, y: ny });
      }
    }
    return Array.from(starMap.values());
  }

  function getRotatedGeometry(itemKey, rotation) {
    const def = ITEM_DEFS[itemKey];
    if (!def) return { cells: [], stars: [] };
    const rot = ((rotation % 4) + 4) % 4;
    let cells = shapeIdsToCoords(def.shape);
    let stars = getBaseStarCoords(def);

    for (let i = 0; i < rot; i++) {
      cells = cells.map((c) => ({ x: -c.y, y: c.x }));
      stars = stars.map((s) => ({ x: -s.y, y: s.x }));
    }

    const minX = Math.min(...cells.map((c) => c.x));
    const minY = Math.min(...cells.map((c) => c.y));

    return {
      cells: cells.map((c) => ({ x: c.x - minX, y: c.y - minY })),
      stars: stars.map((s) => ({ x: s.x - minX, y: s.y - minY }))
    };
  }

  return {
    CLASSES,
    ITEM_DEFS,
    CLASS_ITEMS,
    shapeIdsToCoords,
    getBaseStarCoords,
    getRotatedGeometry
  };
});
