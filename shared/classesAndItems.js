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
        ...require('./items/summonerItems'),
        ...require('./items/bloodmageItems'),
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
      ...(pools.summoner || []),
      ...(pools.bloodmage || []),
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
    might:     { id: 'might',     side: 'team', name: '戰意',     icon: '🔥', color: '#f97316', desc: '每層使所有直接傷害 +2（無層數上限）' },
    thorns:    { id: 'thorns',    side: 'team', name: '尖刺',     icon: '🌵', color: '#fb923c', desc: 'Boss 攻擊時反彈 層數×7 無視護甲穿刺反傷，並強化【護盾引爆】（無層數上限）' },
    fortify:   { id: 'fortify',   side: 'team', name: '堅壁',     icon: '🛡️', color: '#60a5fa', desc: '每層使所有護盾獲得 +2（無層數上限）' },
    focus:     { id: 'focus',     side: 'team', name: '專注',     icon: '🎯', color: '#facc15', desc: '每層使暴擊率 +3%（暴擊 1.65 倍、上限 85%；層數上限 35 層）並觸發【暴擊連擊】' },
    haste:     { id: 'haste',     side: 'team', name: '迅捷',     icon: '💨', color: '#34d399', desc: '每層使全隊冷卻速度 +2%（上限 50 層，最高 +100% 避免無 CD 卡頓）' },
    empower:   { id: 'empower',   side: 'team', name: '武器賦能', icon: '✨', color: '#c084fc', desc: '每層使武器與魔導器傷害 +4%，並強化奧術連攜爆發（無層數上限）' },
    resonance: { id: 'resonance', side: 'team', name: '魔力共鳴', icon: '🔮', color: '#a78bfa', desc: '每次施放魔導器額外附加 層數×3 奧術傷害，並放大秘法連攜（無層數上限）' },
    revive:    { id: 'revive',    side: 'team', name: '回生',     icon: '🌿', color: '#4ade80', desc: '每秒恢復 層數×3 全隊生命；與【腐化】共存時轉化為穩健【血蝕】傷害！（無層數上限）' },
    spirit:    { id: 'spirit',    side: 'team', name: '靈能連結', icon: '🌟', color: '#22d3ee', desc: '召靈師核心：每層使【召喚編隊】全體召喚獸傷害／護盾／治療 +6%（無層數上限）' },
    bloodpact: { id: 'bloodpact', side: 'team', name: '猩紅血契', icon: '🩸', color: '#e11d48', desc: '猩紅契約師核心：每層使獻祭與血契系傷害 +4，並大幅放大血契終極引爆（無層數上限）' },
    // Boss 負面 (Debuff)
    bleed:      { id: 'bleed',      side: 'boss', name: '流血', icon: '🩸', color: '#fb7185', desc: '每秒造成 層數×4 無視護甲撕裂傷害（秘術師在場再 +25%，無層數上限）' },
    vulnerable: { id: 'vulnerable', side: 'boss', name: '破甲', icon: '💔', color: '#f43f5e', desc: '每層使 Boss 受到的所有傷害 +2.5%（無層數上限，秘術師可減緩淨化並觸發淨化反噬）' },
    mark:       { id: 'mark',       side: 'boss', name: '獵印', icon: '🏹', color: '#fde047', desc: 'Boss 每次受擊額外承受 層數×2 精準穿透傷害，暴擊時觸發齊射連攜（無層數上限）' },
    corrupt:    { id: 'corrupt',    side: 'boss', name: '腐化', icon: '☠️', color: '#a3e635', desc: '每秒侵蝕 層數×4 暗影毒傷並使 Boss 再生減半；與【回生】觸發穩健【血蝕】增幅！（無層數上限）' },
    weaken:     { id: 'weaken',     side: 'boss', name: '虛弱', icon: '⛓️', color: '#c084fc', desc: '每層使 Boss 攻擊力降低 1.5%（上限 40 層，最多降攻 55%）' },
    scorch:     { id: 'scorch',     side: 'boss', name: '熾灼', icon: '☄️', color: '#fbbf24', desc: '每秒灼燒 層數×4 秘火傷害（秘術師在場 +25%），可與【魔力共鳴】聯動超載（無層數上限）' }
  };

  // 8 大基礎關卡頭目（逐關變強；嚴禁 Boss 破壞或打亂玩家背包棋盤）
  const BASE_STAGE_COUNT = 8;
  const ENDLESS_STAGE_GROWTH = 0.10; // 第 9 關起進入無盡循環，每一關比前一關固定強 10%

  const STAGES = {
    1: {
      stage: 1, name: '熔岩鍛造巨像', title: '重裝鋼鐵守衛', themeColor: '#f97316',
      startGold: 36, clearBonusGold: 28,
      hp: 6500, attackDamage: 30, attackInterval: 3.0, phaseInterval: 24, phaseAtkStep: 18,
      armorFlat: 2, regenPer3s: 0, staminaDrainInterval: 0, staminaDrainAmount: 0,
      cleanseInterval: 20.0, cleanseRatio: 0.50,
      chargeInterval: 20.0, chargeDuration: 6.0, chargeBaseNeeded: 140, chargePhaseStep: 50, chargeBigDamage: 80,
      traitDesc: '【重裝熔甲】減傷 2 點；第 2 階段起附帶破盾穿透；每 20 秒施放「覇體淨化」清除 50% 負面層數。'
    },
    2: {
      stage: 2, name: '蒼雷暴風獅王', title: '疾電荒野霸主', themeColor: '#38bdf8',
      startGold: 75, clearBonusGold: 45,
      hp: 17500, attackDamage: 45, attackInterval: 2.5, phaseInterval: 24, phaseAtkStep: 23,
      armorFlat: 3, regenPer3s: 0, staminaDrainInterval: 12.0, staminaDrainAmount: 18,
      cleanseInterval: 18.0, cleanseRatio: 0.60,
      chargeInterval: 18.0, chargeDuration: 5.5, chargeBaseNeeded: 280, chargePhaseStep: 75, chargeBigDamage: 118,
      traitDesc: '【雷霆威壓】減傷 3 點；每 12 秒抽 18 體力；每 18 秒淨化 60% 負面層數。'
    },
    3: {
      stage: 3, name: '熾焰太陽鳳凰', title: '永燃烈陽神鳥', themeColor: '#ef4444',
      startGold: 130, clearBonusGold: 65,
      hp: 40000, attackDamage: 64, attackInterval: 2.2, phaseInterval: 23, phaseAtkStep: 30,
      armorFlat: 4, regenPer3s: 65, staminaDrainInterval: 0, staminaDrainAmount: 0,
      cleanseInterval: 16.0, cleanseRatio: 0.65,
      chargeInterval: 17.0, chargeDuration: 5.5, chargeBaseNeeded: 520, chargePhaseStep: 120, chargeBigDamage: 175,
      traitDesc: '【不滅日冕】減傷 4 點；每 3 秒回血 65（腐化可減半）；每 16 秒淨化 65% 負面。'
    },
    4: {
      stage: 4, name: '星穹終焉龍皇', title: '滅世機械古龍', themeColor: '#a855f7',
      startGold: 190, clearBonusGold: 100,
      hp: 95000, attackDamage: 96, attackInterval: 1.95, phaseInterval: 23, phaseAtkStep: 40,
      armorFlat: 6, regenPer3s: 110, staminaDrainInterval: 10.0, staminaDrainAmount: 25,
      cleanseInterval: 15.0, cleanseRatio: 0.70,
      chargeInterval: 15.0, chargeDuration: 5.0, chargeBaseNeeded: 950, chargePhaseStep: 200, chargeBigDamage: 265,
      traitDesc: '【覇皇領域】減傷 6 點＋每 3 秒回血 110＋每 10 秒抽 25 體力＋每 15 秒淨化 70% 負面！'
    },
    5: {
      stage: 5, name: '極霜冰晶女皇', title: '絕對零度霜后', themeColor: '#06b6d4',
      startGold: 220, clearBonusGold: 120,
      hp: 155000, attackDamage: 118, attackInterval: 1.9, phaseInterval: 22, phaseAtkStep: 48,
      armorFlat: 8, regenPer3s: 0, staminaDrainInterval: 9.5, staminaDrainAmount: 30,
      cleanseInterval: 14.0, cleanseRatio: 0.72,
      chargeInterval: 14.5, chargeDuration: 5.0, chargeBaseNeeded: 1350, chargePhaseStep: 260, chargeBigDamage: 335,
      traitDesc: '【極寒霜鎧】高減傷 8 點＋每 9.5 秒極寒抽體 30＋每 14 秒淨化 72% 負面！'
    },
    6: {
      stage: 6, name: '深淵噬魂魔君', title: '暗界冥火暴君', themeColor: '#ec4899',
      startGold: 250, clearBonusGold: 140,
      hp: 240000, attackDamage: 144, attackInterval: 1.85, phaseInterval: 22, phaseAtkStep: 58,
      armorFlat: 10, regenPer3s: 210, staminaDrainInterval: 10.0, staminaDrainAmount: 26,
      cleanseInterval: 13.5, cleanseRatio: 0.74,
      chargeInterval: 14.0, chargeDuration: 4.8, chargeBaseNeeded: 1850, chargePhaseStep: 340, chargeBigDamage: 415,
      traitDesc: '【深淵噬生】減傷 10 點＋每 3 秒噬魂回血 210（腐化減半）＋抽體 26＋每 13.5 秒淨化 74%！'
    },
    7: {
      stage: 7, name: '緋月蒼穹吸血姬', title: '紅月血族真祖', themeColor: '#f43f5e',
      startGold: 290, clearBonusGold: 165,
      hp: 360000, attackDamage: 174, attackInterval: 1.7, phaseInterval: 21, phaseAtkStep: 70,
      armorFlat: 12, regenPer3s: 290, staminaDrainInterval: 9.0, staminaDrainAmount: 32,
      cleanseInterval: 13.0, cleanseRatio: 0.76,
      chargeInterval: 13.5, chargeDuration: 4.6, chargeBaseNeeded: 2500, chargePhaseStep: 440, chargeBigDamage: 505,
      traitDesc: '【緋月血宴】超高速 1.7s 連擊＋減傷 12＋每 3 秒回血 290＋每 9 秒抽體 32＋每 13 秒淨化 76%！'
    },
    8: {
      stage: 8, name: '虛空創世神機', title: '天穹星律聖機', themeColor: '#eab308',
      startGold: 340, clearBonusGold: 200,
      hp: 520000, attackDamage: 208, attackInterval: 1.6, phaseInterval: 20, phaseAtkStep: 84,
      armorFlat: 14, regenPer3s: 380, staminaDrainInterval: 8.5, staminaDrainAmount: 36,
      cleanseInterval: 12.0, cleanseRatio: 0.78,
      chargeInterval: 13.0, chargeDuration: 4.5, chargeBaseNeeded: 3300, chargePhaseStep: 560, chargeBigDamage: 610,
      traitDesc: '【創世終律】減傷 14 點＋每 3 秒修復 380＋每 8.5 秒抽體 36＋每 12 秒淨化 78% 負面！'
    }
  };

  /**
   * 取得任意關卡數的 Boss 設定：
   * - 第 1~8 關：8 大獨特頭目逐關遞增
   * - 第 9 關起（無限循環）：依序循環 1~8 號頭目外觀與機制，但以第 8 關為基準每關嚴格疊乘 +10%（1.10^n）
   */
  function resolveStageConfig(stageNum) {
    const stage = Math.max(1, Math.floor(Number(stageNum) || 1));
    if (stage <= BASE_STAGE_COUNT) {
      const base = STAGES[stage] || STAGES[1];
      return {
        ...base,
        stage,
        baseStage: stage,
        loopCycle: 0,
        endlessStep: 0,
        scaleMultiplier: 1.0,
        isEndless: false
      };
    }

    const endlessStep = stage - BASE_STAGE_COUNT;
    const baseStage = ((stage - 1) % BASE_STAGE_COUNT) + 1;
    const loopCycle = Math.floor((stage - 1) / BASE_STAGE_COUNT);
    const baseCfg = STAGES[baseStage] || STAGES[1];
    const anchor = STAGES[BASE_STAGE_COUNT];
    const scaleMultiplier = Math.pow(1 + ENDLESS_STAGE_GROWTH, endlessStep);

    const hp = Math.round(anchor.hp * scaleMultiplier);
    const attackDamage = Math.round(anchor.attackDamage * scaleMultiplier);
    const phaseAtkStep = Math.round(anchor.phaseAtkStep * scaleMultiplier);
    const armorFlat = Math.round(anchor.armorFlat * Math.pow(1.05, endlessStep));
    const regenPer3s = baseCfg.regenPer3s > 0
      ? Math.round(Math.max(baseCfg.regenPer3s, anchor.regenPer3s * 0.72) * scaleMultiplier)
      : 0;
    const staminaDrainInterval = baseCfg.staminaDrainInterval;
    const staminaDrainAmount = baseCfg.staminaDrainAmount > 0
      ? Math.min(60, Math.round(Math.max(baseCfg.staminaDrainAmount, 28) * Math.pow(1.03, endlessStep)))
      : 0;
    const attackInterval = Math.max(
      1.35,
      Number((Math.min(baseCfg.attackInterval, anchor.attackInterval) - Math.min(0.3, endlessStep * 0.015)).toFixed(2))
    );
    const cleanseInterval = Math.max(
      10.0,
      Number((Math.min(baseCfg.cleanseInterval, anchor.cleanseInterval) - Math.min(2.0, endlessStep * 0.1)).toFixed(1))
    );
    const cleanseRatio = Math.min(
      0.85,
      Number((Math.max(baseCfg.cleanseRatio, anchor.cleanseRatio) + Math.min(0.07, endlessStep * 0.005)).toFixed(2))
    );
    const chargeInterval = Math.max(11.0, Number((anchor.chargeInterval - Math.min(2.0, endlessStep * 0.1)).toFixed(1)));
    const chargeDuration = Math.max(4.0, Number((anchor.chargeDuration - Math.min(0.5, endlessStep * 0.03)).toFixed(2)));
    const chargeBaseNeeded = Math.round(anchor.chargeBaseNeeded * scaleMultiplier);
    const chargePhaseStep = Math.round(anchor.chargePhaseStep * scaleMultiplier);
    const chargeBigDamage = Math.round(anchor.chargeBigDamage * scaleMultiplier);

    const traitParts = [`減傷 ${armorFlat}`];
    if (regenPer3s > 0) traitParts.push(`每 3 秒回血 ${regenPer3s}`);
    if (staminaDrainAmount > 0) traitParts.push(`每 ${staminaDrainInterval} 秒抽體 ${staminaDrainAmount}`);
    traitParts.push(`每 ${cleanseInterval} 秒淨化 ${Math.round(cleanseRatio * 100)}%`);

    return {
      stage,
      baseStage,
      loopCycle,
      endlessStep,
      scaleMultiplier: Number(scaleMultiplier.toFixed(4)),
      isEndless: true,
      name: `【無盡+${loopCycle}】${baseCfg.name}`,
      title: `${baseCfg.title}・循環強化`,
      themeColor: baseCfg.themeColor,
      startGold: anchor.startGold + endlessStep * 12,
      clearBonusGold: anchor.clearBonusGold + endlessStep * 15,
      hp,
      attackDamage,
      attackInterval,
      phaseInterval: anchor.phaseInterval,
      phaseAtkStep,
      armorFlat,
      regenPer3s,
      staminaDrainInterval,
      staminaDrainAmount,
      cleanseInterval,
      cleanseRatio,
      chargeInterval,
      chargeDuration,
      chargeBaseNeeded,
      chargePhaseStep,
      chargeBigDamage,
      traitDesc: `【無盡循環 Lv.${endlessStep}｜強度 ×${scaleMultiplier.toFixed(2)}（每關 +10%）】${traitParts.join('＋')}！`
    };
  }

  // 7 大職業（各自擁有高度辨識度的核心定位、6-7 件成形平衡曲線與不可替代的團隊連攜）
  const CLASSES = {
    berserker: {
      id: 'berserker', name: '狂戰士', icon: '🪓', color: '#ef4444',
      signatureKeywords: ['流血', '嗜血連擊', '破甲', '戰意'],
      passiveDesc: '【肉搏吸血・高血戰士】團隊血量上限 +60、武器傷害 +18%；造成傷害時吸取 16% 生命並有 45% 機率疊加 1 層【戰意】',
      passiveMods: (ctx) => ctx.def && ctx.def.type === 'weapon' ? [{ stat: 'damage', op: 'pctAdd', value: 0.18 }] : [],
      onTrigger: ({ dmg }) => {
        if (dmg > 0) {
          return {
            heal: Math.max(1, Math.round(dmg * 0.16)),
            addBuff: Math.random() < 0.45 ? { id: 'might', stacks: 1 } : null
          };
        }
        return null;
      }
    },
    paladin: {
      id: 'paladin', name: '聖騎士', icon: '🛡️', color: '#3b82f6',
      signatureKeywords: ['尖刺反傷', '護盾引爆', '堅壁', '護盾過熱'],
      passiveDesc: '【穩健坦盾・反傷爆盾副C】護盾獲得 +15%；獲得護盾時治療 5 生命抵銷穿盾漏傷並疊加 1 層【尖刺】，中後期以【護盾引爆】轉化穩健輸出',
      passiveMods: () => [{ stat: 'shield', op: 'pctAdd', value: 0.15 }],
      onTrigger: ({ shield }) => {
        if (shield > 0) return { heal: 5, addBuff: { id: 'thorns', stacks: 1 } };
        return null;
      }
    },
    ranger: {
      id: 'ranger', name: '遊俠', icon: '🏹', color: '#22c55e',
      signatureKeywords: ['獵印', '壓制射擊', '暴擊連擊', '迅捷'],
      passiveDesc: '【純傷天花板・牽制輔佐】冷卻速度 +12%、暴擊傷害 +15%（1.80×）；每觸發 3 次發動【壓制射擊】：施加 2 層【虛弱】、擊退 Boss 攻速條 0.35s 並回 7 體力＋1【迅捷】【專注】',
      passiveMods: () => [{ stat: 'cooldownSpeed', op: 'pctAdd', value: 0.12 }],
      onTrigger: ({ ownerPlayer }) => {
        if (!ownerPlayer) return null;
        ownerPlayer.triggerCounter = (ownerPlayer.triggerCounter || 0) + 1;
        if (ownerPlayer.triggerCounter % 3 === 0) {
          return {
            stamGain: 7,
            addBuff: { id: 'haste', stacks: 1 },
            addBuff2: { id: 'focus', stacks: 1 },
            addDebuff: { id: 'weaken', stacks: 2 },
            bossDelaySec: 0.35
          };
        }
        return null;
      }
    },
    arcanist: {
      id: 'arcanist', name: '秘術師', icon: '🔮', color: '#a855f7',
      signatureKeywords: ['魔印銘刻', '淨化反噬', '熾灼', '魔力共鳴'],
      passiveDesc: '【負面純狀態・抗淨化核爆】體力消耗 -20%、全隊負面持續傷害 +25%；【魔印銘刻】使 Boss 淨化效率減緩 42% 並將被淨化的每層負面引爆為巨額【淨化反噬】！',
      passiveMods: () => [{ stat: 'staminaCost', op: 'pctAdd', value: -0.20 }],
      onTrigger: ({ teamStaminaBefore }) => {
        if (teamStaminaBefore >= 40) {
          return { addBuff: { id: 'empower', stacks: 1 }, addDebuff: { id: 'scorch', stacks: 1 } };
        }
        return { addDebuff: { id: 'scorch', stacks: 1 } };
      }
    },
    alchemist: {
      id: 'alchemist', name: '草藥師', icon: '🌿', color: '#eab308',
      signatureKeywords: ['回生', '腐化', '體力灌注', '血蝕反應'],
      passiveDesc: '【穩健續航・受控血蝕副C】治療與回體 +22%；在 15% 穿盾扣血下穩固全隊血線，觸發藥水/食物/治療時疊加 1【回生】與 2【腐化】轉化穩健副輸出',
      passiveMods: () => [
        { stat: 'heal', op: 'pctAdd', value: 0.22 },
        { stat: 'staminaGain', op: 'pctAdd', value: 0.22 }
      ],
      onTrigger: ({ def, heal }) => {
        if (def.type === 'potion' || def.type === 'food' || heal > 0) {
          return { addBuff: { id: 'revive', stacks: 1 }, addDebuff: { id: 'corrupt', stacks: 2 } };
        }
        return null;
      }
    },
    summoner: {
      id: 'summoner', name: '召靈師', icon: '🌟', color: '#06b6d4',
      signatureKeywords: ['召喚編隊', '合體升階', '靈能連結'],
      passiveDesc: '【召喚編隊流・上限 6 隻零卡頓】喚出靈獸自動協戰，滿編自動【合體升階】至 Lv.5；每次觸發道具使場上召喚獸冷卻推進 0.14s 並疊加 1 層【靈能連結】',
      passiveMods: () => [{ stat: 'cooldownSpeed', op: 'pctAdd', value: 0.06 }],
      onTrigger: ({ def }) => ({
        addBuff: { id: 'spirit', stacks: def && def.summon ? 1 : (Math.random() < 0.5 ? 1 : 0) },
        summonAdvanceSec: 0.14
      })
    },
    bloodmage: {
      id: 'bloodmage', name: '猩紅契約師', icon: '🩸', color: '#e11d48',
      signatureKeywords: ['獻祭', '背水增傷', '猩紅血契', '不屈契約'],
      passiveDesc: '【高風險自殘・全場最高上限】獻祭 HP 轉化 65% 血盾並吃最高近 ×1.98【背水增傷】；全隊享每 25 秒 1 次【不屈契約】防秒殺鎖血容錯，與草藥師／聖騎士連攜極佳',
      passiveMods: () => [{ stat: 'damage', op: 'pctAdd', value: 0.10 }],
      onTrigger: ({ dmg }) => {
        if (dmg > 0) return { addBuff: { id: 'bloodpact', stacks: 1 } };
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
      summon: it.summon || null,
      selfHarm: it.selfHarm || null,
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
    BASE_STAGE_COUNT,
    ENDLESS_STAGE_GROWTH,
    STAGES,
    resolveStageConfig,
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
