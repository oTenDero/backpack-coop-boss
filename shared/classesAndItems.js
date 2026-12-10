(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('./gameRules'),
      [
        ...require('./items/berserkerItems'),
        ...require('./items/paladinItems'),
        ...require('./items/rangerItems'),
        ...require('./items/arcanistItems'),
        ...require('./items/alchemistItems'),
        ...require('./items/sharedItems')
      ]
    );
  } else {
    const pools = root.ItemPools || {};
    const allItems = [
      ...(pools.berserker || []),
      ...(pools.paladin || []),
      ...(pools.ranger || []),
      ...(pools.arcanist || []),
      ...(pools.alchemist || []),
      ...(pools.shared || [])
    ];
    root.GameData = factory(root.GameRules, allItems);
  }
})(typeof self !== 'undefined' ? self : this, function (GameRules, RAW_ITEMS) {
  const {
    RARITY_ORDER,
    RARITY_DEFS,
    ITEM_TYPE_DEFS,
    KEYWORD_STYLES,
    classifyItemRarity,
    computeWeaponBaseStaminaCost
  } = GameRules;

  // 正面與負面狀態圖鑑（全面淘汰單調感電/冰凍，建立鮮明職業專屬詞條與團隊連攜燃料）
  const STATUS_DEFS = {
    // 團隊正面 (Buff)
    might:     { id: 'might',     side: 'team', name: '戰意',     icon: '🔥', color: '#f97316', desc: '每層使所有直接傷害 +2' },
    thorns:    { id: 'thorns',    side: 'team', name: '尖刺',     icon: '🌵', color: '#fb923c', desc: 'Boss 攻擊時反彈 層數×7 無視護甲穿刺反傷，並強化【護盾引爆】' },
    fortify:   { id: 'fortify',   side: 'team', name: '堅壁',     icon: '🛡️', color: '#60a5fa', desc: '每層使所有護盾獲得 +2' },
    focus:     { id: 'focus',     side: 'team', name: '專注',     icon: '🎯', color: '#facc15', desc: '每層使暴擊率 +3%（暴擊 1.65 倍傷害）並觸發【暴擊連擊】' },
    haste:     { id: 'haste',     side: 'team', name: '迅捷',     icon: '💨', color: '#34d399', desc: '每層使全隊冷卻速度 +2%' },
    empower:   { id: 'empower',   side: 'team', name: '武器賦能', icon: '✨', color: '#c084fc', desc: '每層使武器與魔導器傷害 +4%，並強化奧術連攜爆發' },
    resonance: { id: 'resonance', side: 'team', name: '魔力共鳴', icon: '🔮', color: '#a78bfa', desc: '每次施放魔導器額外附加 層數×3 奧術傷害，並放大秘法連攜' },
    revive:    { id: 'revive',    side: 'team', name: '回生',     icon: '🌿', color: '#4ade80', desc: '每秒恢復 層數×3 全隊生命；與【腐化】共存時可轉化為【血蝕】爆發！' },
    // Boss 負面 (Debuff)
    bleed:      { id: 'bleed',      side: 'boss', name: '流血', icon: '🩸', color: '#fb7185', desc: '每秒造成 層數×4 無視護甲撕裂傷害' },
    vulnerable: { id: 'vulnerable', side: 'boss', name: '破甲', icon: '💔', color: '#f43f5e', desc: '每層使 Boss 受到的所有傷害 +2.5%（上限50層）' },
    mark:       { id: 'mark',       side: 'boss', name: '獵印', icon: '🏹', color: '#fde047', desc: 'Boss 每次受擊額外承受 層數×2 精準穿透傷害，暴擊時觸發齊射連攜' },
    corrupt:    { id: 'corrupt',    side: 'boss', name: '腐化', icon: '☠️', color: '#a3e635', desc: '每秒侵蝕 層數×4 暗影毒傷並使 Boss 再生減半；與【回生】觸發【血蝕】！' },
    weaken:     { id: 'weaken',     side: 'boss', name: '虛弱', icon: '⛓️', color: '#c084fc', desc: '每層使 Boss 攻擊力降低 1.5%（上限35層）' },
    scorch:     { id: 'scorch',     side: 'boss', name: '熾灼', icon: '☄️', color: '#fbbf24', desc: '每秒灼燒 層數×4 秘火傷害，可與【魔力共鳴】聯動超載' }
  };

  // 4 大關卡設定（嚴禁 Boss 破壞或打亂玩家背包棋盤）
  const STAGES = {
    1: {
      stage: 1, name: '熔岩鍛造巨像', title: '重裝鋼鐵守衛', themeColor: '#f97316',
      startGold: 36, clearBonusGold: 28,
      hp: 6500, attackDamage: 24, attackInterval: 3.2, phaseInterval: 25, phaseAtkStep: 14,
      armorFlat: 2, regenPer3s: 0, staminaDrainInterval: 0, staminaDrainAmount: 0,
      cleanseInterval: 20.0, cleanseRatio: 0.5,
      chargeInterval: 20.0, chargeDuration: 6.0, chargeBaseNeeded: 140, chargePhaseStep: 50, chargeBigDamage: 65,
      traitDesc: '【重裝熔甲】減傷 2 點；每 20 秒施放「覇體淨化」清除 50% 負面層數。'
    },
    2: {
      stage: 2, name: '蒼雷暴風獅王', title: '疾電荒野霸主', themeColor: '#38bdf8',
      startGold: 75, clearBonusGold: 45,
      hp: 17500, attackDamage: 36, attackInterval: 2.6, phaseInterval: 25, phaseAtkStep: 18,
      armorFlat: 3, regenPer3s: 0, staminaDrainInterval: 12.0, staminaDrainAmount: 18,
      cleanseInterval: 18.0, cleanseRatio: 0.6,
      chargeInterval: 18.0, chargeDuration: 5.5, chargeBaseNeeded: 280, chargePhaseStep: 75, chargeBigDamage: 95,
      traitDesc: '【雷霆威壓】減傷 3 點；每 12 秒抽 18 體力；每 18 秒淨化 60% 負面層數。'
    },
    3: {
      stage: 3, name: '熾焰太陽鳳凰', title: '永燃烈陽神鳥', themeColor: '#ef4444',
      startGold: 130, clearBonusGold: 65,
      hp: 40000, attackDamage: 52, attackInterval: 2.3, phaseInterval: 25, phaseAtkStep: 24,
      armorFlat: 4, regenPer3s: 65, staminaDrainInterval: 0, staminaDrainAmount: 0,
      cleanseInterval: 16.0, cleanseRatio: 0.65,
      chargeInterval: 17.0, chargeDuration: 5.5, chargeBaseNeeded: 520, chargePhaseStep: 120, chargeBigDamage: 145,
      traitDesc: '【不滅日冕】減傷 4 點；每 3 秒回血 65（腐化可減半）；每 16 秒淨化 65% 負面。'
    },
    4: {
      stage: 4, name: '星穹終焉龍皇', title: '滅世機械古龍', themeColor: '#a855f7',
      startGold: 190, clearBonusGold: 100,
      hp: 95000, attackDamage: 78, attackInterval: 2.0, phaseInterval: 25, phaseAtkStep: 32,
      armorFlat: 6, regenPer3s: 110, staminaDrainInterval: 10.0, staminaDrainAmount: 25,
      cleanseInterval: 15.0, cleanseRatio: 0.7,
      chargeInterval: 15.0, chargeDuration: 5.0, chargeBaseNeeded: 950, chargePhaseStep: 200, chargeBigDamage: 220,
      traitDesc: '【覇皇領域】減傷 6 點＋每 3 秒回血 110＋每 10 秒抽 25 體力＋每 15 秒淨化 70% 負面！'
    }
  };

  // 5 大職業（各自擁有高度辨識度的核心詞條與不可替代的團隊連攜定位）
  const CLASSES = {
    berserker: {
      id: 'berserker', name: '狂戰士', icon: '🪓', color: '#ef4444',
      signatureKeywords: ['流血', '嗜血連擊', '破甲', '戰意'],
      passiveDesc: '核心詞條【流血】【嗜血連擊】：武器傷害 +12%；造成傷害時吸取 14% 生命並有 40% 機率疊加 1 層【戰意】',
      passiveMods: (ctx) => ctx.def && ctx.def.type === 'weapon' ? [{ stat: 'damage', op: 'pctAdd', value: 0.12 }] : [],
      onTrigger: ({ dmg }) => {
        if (dmg > 0) {
          return {
            heal: Math.max(1, Math.round(dmg * 0.14)),
            addBuff: Math.random() < 0.40 ? { id: 'might', stacks: 1 } : null
          };
        }
        return null;
      }
    },
    paladin: {
      id: 'paladin', name: '聖騎士', icon: '🛡️', color: '#3b82f6',
      signatureKeywords: ['尖刺反傷', '護盾引爆', '堅壁', '回生'],
      passiveDesc: '核心詞條【尖刺反傷】【護盾引爆】：護盾獲得 +15%；獲得護盾時治療 4 生命並疊加 1 層【尖刺】',
      passiveMods: () => [{ stat: 'shield', op: 'pctAdd', value: 0.15 }],
      onTrigger: ({ shield }) => {
        if (shield > 0) return { heal: 4, addBuff: { id: 'thorns', stacks: 1 } };
        return null;
      }
    },
    ranger: {
      id: 'ranger', name: '遊俠', icon: '🏹', color: '#22c55e',
      signatureKeywords: ['獵印', '暴擊連擊', '專注', '迅捷'],
      passiveDesc: '核心詞條【獵印】【暴擊連擊】：冷卻速度 +10%；每觸發 3 次治療 8 血、回 6 體力並疊 1 層【迅捷】【專注】',
      passiveMods: () => [{ stat: 'cooldownSpeed', op: 'pctAdd', value: 0.10 }],
      onTrigger: ({ ownerPlayer }) => {
        if (!ownerPlayer) return null;
        ownerPlayer.triggerCounter = (ownerPlayer.triggerCounter || 0) + 1;
        if (ownerPlayer.triggerCounter % 3 === 0) {
          return { heal: 8, stamGain: 6, addBuff: { id: 'haste', stacks: 1 }, addBuff2: { id: 'focus', stacks: 1 } };
        }
        return null;
      }
    },
    arcanist: {
      id: 'arcanist', name: '秘術師', icon: '🔮', color: '#a855f7',
      signatureKeywords: ['武器賦能', '魔力共鳴', '熾灼'],
      passiveDesc: '核心詞條【武器賦能】【魔力共鳴】：體力消耗 -20%；觸發道具時若體力 ≥ 45，治療 6 生命並賦予 1 層【武器賦能】',
      passiveMods: () => [{ stat: 'staminaCost', op: 'pctAdd', value: -0.20 }],
      onTrigger: ({ teamStaminaBefore }) => {
        if (teamStaminaBefore >= 45) {
          return { heal: 6, addBuff: { id: 'empower', stacks: 1 } };
        }
        return null;
      }
    },
    alchemist: {
      id: 'alchemist', name: '鍊金術士', icon: '⚗️', color: '#eab308',
      signatureKeywords: ['腐化', '回生', '體力灌注', '血蝕反應'],
      passiveDesc: '核心詞條【腐化】【回生】【血蝕反應】：治療與回體 +20%；觸發藥水/食物時賦予 1 層【回生】並施加 2 層【腐化】',
      passiveMods: () => [
        { stat: 'heal', op: 'pctAdd', value: 0.20 },
        { stat: 'staminaGain', op: 'pctAdd', value: 0.20 }
      ],
      onTrigger: ({ def, heal }) => {
        if (def.type === 'potion' || def.type === 'food' || heal > 0) {
          return { addBuff: { id: 'revive', stacks: 1 }, addDebuff: { id: 'corrupt', stacks: 2 } };
        }
        return null;
      }
    }
  };

  const SHARED_COLOR = '#94a3b8';

  const ITEM_DEFS = {};
  const CLASS_ITEMS = {};
  const CLASS_ITEMS_BY_RARITY = {};
  const SHARED_ITEMS = [];
  const SHARED_ITEMS_BY_RARITY = { common: [], rare: [], epic: [], legendary: [] };
  const COOP_ITEMS = [];

  for (const cid of Object.keys(CLASSES)) {
    CLASS_ITEMS[cid] = [];
    CLASS_ITEMS_BY_RARITY[cid] = { common: [], rare: [], epic: [], legendary: [] };
  }

  for (const it of RAW_ITEMS) {
    const rarity = classifyItemRarity(it);
    const scaledStam = computeWeaponBaseStaminaCost(it.stam || 0, it.type, rarity);
    const clsMeta = CLASSES[it.cls];
    const typeMeta = ITEM_TYPE_DEFS[it.type] || ITEM_TYPE_DEFS.relic;
    const def = {
      key: it.key,
      cls: it.cls,
      clsName: clsMeta ? `${clsMeta.name}專屬` : '全職業共用',
      isShared: it.cls === 'shared',
      isClassCore: Boolean(it.isClassCore),
      name: it.name,
      type: it.type,
      typeName: typeMeta.name,
      typeIcon: typeMeta.icon,
      rarity,
      rarityDef: RARITY_DEFS[rarity],
      cost: it.cost,
      shape: it.shape,
      cooldown: it.cd || 0,
      rawStaminaCost: it.stam || 0,
      staminaCost: scaledStam,
      staminaRegenBonus: it.staminaRegenBonus || 0,
      damage: it.dmg || 0,
      shield: it.shield || 0,
      heal: it.heal || 0,
      staminaGain: it.stamGain || 0,
      addBuff: it.addBuff || null,
      addBuff2: it.addBuff2 || null,
      addDebuff: it.addDebuff || null,
      addDebuff2: it.addDebuff2 || null,
      combo: it.combo || null,
      coopSynergy: it.coopSynergy || null,
      star: it.star || null,
      color: it.color || (clsMeta ? clsMeta.color : SHARED_COLOR),
      desc: it.desc
    };

    ITEM_DEFS[it.key] = def;

    if (it.cls === 'shared') {
      SHARED_ITEMS.push(it.key);
      SHARED_ITEMS_BY_RARITY[rarity].push(it.key);
    } else if (CLASS_ITEMS[it.cls]) {
      CLASS_ITEMS[it.cls].push(it.key);
      CLASS_ITEMS_BY_RARITY[it.cls][rarity].push(it.key);
    }

    if (def.coopSynergy) {
      COOP_ITEMS.push(it.key);
    }
  }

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
    STATUS_DEFS,
    STAGES,
    CLASSES,
    RARITY_ORDER,
    RARITY_DEFS,
    ITEM_TYPE_DEFS,
    KEYWORD_STYLES,
    ITEM_DEFS,
    CLASS_ITEMS,
    CLASS_ITEMS_BY_RARITY,
    SHARED_ITEMS,
    SHARED_ITEMS_BY_RARITY,
    COOP_ITEMS,
    shapeIdsToCoords,
    getBaseStarCoords,
    getRotatedGeometry
  };
});
