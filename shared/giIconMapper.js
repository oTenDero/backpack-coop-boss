(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.GiIconMapper = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const FALLBACK_GI_ICON = 'GiCube';

  // 所有實際從 react-icons/gi 導入並驗證存在的圖示清單（含 GiCube 備援）
  const REGISTERED_GI_ICONS = [
    'GiCube',
    // 人氣角色主題與特殊圖示
    'GiLeek', 'GiCardPlay', 'GiFireAce', 'GiPokerHand', 'GiCrownCoin',
    'GiFlamingTrident', 'GiTeapotLeaves', 'GiBatWing', 'GiVampireDracula',
    // 武器（普通/稀有 vs 史詩/傳說進階華麗版）
    'GiBroadsword', 'GiWingedSword', 'GiBloodySword', 'GiCrossedSwords',
    'GiBattleAxe', 'GiWarAxe', 'GiStoneAxe', 'GiScythe',
    'GiWarhammer', 'GiMaceHead', 'GiHalberd', 'GiSpearFeather', 'GiTrident',
    'GiDaggers', 'GiBowieKnife', 'GiPocketBow', 'GiLightningBow', 'GiCrossbow',
    'GiCrystalWand', 'GiOrbWand', 'GiWizardStaff',
    // 防具與護盾
    'GiRoundShield', 'GiBellShield', 'GiTemplarShield', 'GiSpikedShield',
    'GiDragonShield', 'GiWingedShield', 'GiFireShield', 'GiEnergyShield',
    'GiBreastplate', 'GiSpikedArmor', 'GiVisoredHelm', 'GiCloak',
    // 飾品與時間/增益道具
    'GiPocketWatch', 'GiHourglass', 'GiCompass', 'GiRing', 'GiGemPendant',
    'GiCrown', 'GiSharpCrown', 'GiFeather', 'GiQuiver', 'GiAnvilImpact',
    'GiThornedArrow', 'GiThornyVine', 'GiThornHelix', 'GiSpikesFull',
    // 魔導器 / 旗幟 / 樂器 / 聖物
    'GiSpellBook', 'GiBookAura', 'GiScrollUnfurled', 'GiCrystalBall',
    'GiCrystalCluster', 'GiMagicSwirl', 'GiStarSwirl', 'GiRuneStone',
    'GiVortex', 'GiCursedStar', 'GiLightningStorm', 'GiSparkSpirit',
    'GiSun', 'GiMoon', 'GiLanternFlame', 'GiCandleFlame',
    'GiVerticalBanner', 'GiKnightBanner', 'GiStarFlag',
    'GiDrum', 'GiBugleCall', 'GiFlute', 'GiMusicalNotes',
    'GiTotem', 'GiTotemMask', 'GiSkullMask', 'GiCauldron',
    // 藥水 / 聖杯 / 食物
    'GiHeartBottle', 'GiHealthPotion', 'GiPotionBall', 'GiBubblingFlask',
    'GiPoisonBottle', 'GiAcid', 'GiSyringe', 'GiVial',
    'GiChaliceDrops', 'GiHolyGrail', 'GiPouringChalice',
    'GiBread', 'GiFishCooked', 'GiMeat', 'GiRoastChicken'
  ];

  function isHighTier(def) {
    return def && (def.rarity === 'epic' || def.rarity === 'legendary');
  }

  /**
   * 依據道具名稱、職業、類型與稀有度，為 315 件道具精準配對 react-icons/gi 圖示；
   * 史詩（epic）與傳說（legendary）等級自動升級為更華麗精細的進階圖示，
   * 並保證在任何找不到圖示的異常情況下安全退回 GiCube。
   */
  function mapItemToGiIconName(def) {
    if (!def || typeof def !== 'object') return FALLBACK_GI_ICON;
    const n = String(def.name || '');
    const cls = def.cls || 'shared';
    const type = def.type || 'relic';
    const high = isHighTier(def);
    const leg = def.rarity === 'legendary';

    // 1. 人氣主題裝備專屬對應
    if (n.includes('大蔥') || n.includes('蔥律')) return 'GiLeek';
    if (n.includes('同花順') || n.includes('王牌')) return 'GiFireAce';
    if (n.includes('賭牌') || n.includes('撲克')) return high ? 'GiPokerHand' : 'GiCardPlay';
    if (n.includes('籌碼')) return 'GiCrownCoin';
    if (n.includes('岡格尼爾') || (n.includes('紅魔') && n.includes('槍'))) return 'GiFlamingTrident';
    if (n.includes('紅月紅茶') || n.includes('紅茶')) return 'GiTeapotLeaves';
    if (n.includes('紅魔') && n.includes('懷錶')) return 'GiMoon';

    // 2. 具體關鍵字精細對應（區分普通/稀有 vs 史詩/傳說精緻圖示）
    if (n.includes('針筒') || n.includes('注射')) return 'GiSyringe';
    if (n.includes('酸') || n.includes('腐蝕') || n.includes('毒液')) return high ? 'GiBubblingFlask' : (n.includes('酸') ? 'GiAcid' : 'GiPoisonBottle');
    if (n.includes('釜') || n.includes('坩堝') || n.includes('鍋') || n.includes('爐') || n.includes('蒸餾')) return 'GiCauldron';
    if (n.includes('聖杯') || n.includes('聖盃') || n.includes('血杯')) return leg ? 'GiHolyGrail' : 'GiChaliceDrops';
    if (n.includes('湧泉') || n.includes('仙泉') || n.includes('聖泉')) return 'GiPouringChalice';

    if (n.includes('戰旗') || n.includes('旗')) return high ? 'GiKnightBanner' : 'GiVerticalBanner';
    if (n.includes('戰鼓') || n.includes('鼓')) return 'GiDrum';
    if (n.includes('號角')) return 'GiBugleCall';
    if (n.includes('笛')) return 'GiFlute';
    if (n.includes('御幣') || n.includes('靈符') || n.includes('符咒')) return high ? 'GiScrollUnfurled' : 'GiStarSwirl';
    if (n.includes('法典') || n.includes('聖典') || n.includes('書') || n.includes('祈禱') || n.includes('秘典')) return high ? 'GiBookAura' : 'GiSpellBook';
    if (n.includes('懷錶') || n.includes('時鐘') || n.includes('沙漏') || n.includes('時光')) return high ? 'GiHourglass' : 'GiPocketWatch';
    if (n.includes('冠') || n.includes('冕')) return leg ? 'GiSharpCrown' : 'GiCrown';
    if (n.includes('羅盤')) return 'GiCompass';
    if (n.includes('羽') || n.includes('翼')) return cls === 'berserker' ? 'GiBatWing' : 'GiFeather';
    if (n.includes('箭袋') || n.includes('箭匣')) return 'GiQuiver';
    if (n.includes('箭塔') || n.includes('弩')) return 'GiCrossbow';
    if (n.includes('磨刀石') || n.includes('磨石') || n.includes('研缽') || n.includes('鐵砧')) return 'GiAnvilImpact';
    if (n.includes('鬼面') || n.includes('面具') || n.includes('頭盔') || n.includes('盔')) return high ? 'GiSkullMask' : 'GiVisoredHelm';
    if (n.includes('圖騰') || n.includes('方尖碑') || n.includes('石碑') || n.includes('碑')) return high ? 'GiTotemMask' : 'GiTotem';
    if (n.includes('披風') || n.includes('斗篷') || n.includes('長袍') || n.includes('袍')) return 'GiCloak';
    if (n.includes('戒') || n.includes('環')) return 'GiRing';
    if (n.includes('護符') || n.includes('護佩') || n.includes('墜') || n.includes('吊墜') || n.includes('寶石') || n.includes('賢者石') || n.includes('棱鏡')) {
      return high ? 'GiCrystalCluster' : 'GiGemPendant';
    }
    if (n.includes('核心') || n.includes('聖晶') || n.includes('引擎') || n.includes('導管') || n.includes('寶珠') || n.includes('球')) {
      return leg ? 'GiVortex' : (high ? 'GiCrystalBall' : 'GiMagicSwirl');
    }
    if (n.includes('燈') || n.includes('燭') || n.includes('火種')) return high ? 'GiLanternFlame' : 'GiCandleFlame';
    if (n.includes('荊棘') || n.includes('尖刺') || n.includes('棘甲')) return high ? 'GiThornHelix' : 'GiThornyVine';

    // 3. 武器類依外觀與品質細分
    if (type === 'weapon') {
      if (n.includes('弓')) return high ? 'GiLightningBow' : 'GiPocketBow';
      if (n.includes('鐮')) return 'GiScythe';
      if (n.includes('斧')) return leg ? 'GiWarAxe' : (high ? 'GiBattleAxe' : 'GiStoneAxe');
      if (n.includes('鎚') || n.includes('錘') || n.includes('鐘')) return high ? 'GiWarhammer' : 'GiMaceHead';
      if (n.includes('槍') || n.includes('戟') || n.includes('矛')) return leg ? 'GiFlamingTrident' : (high ? 'GiHalberd' : 'GiSpearFeather');
      if (n.includes('杖')) return leg ? 'GiWizardStaff' : (high ? 'GiOrbWand' : 'GiCrystalWand');
      if (n.includes('匕') || n.includes('短刀') || n.includes('飛刃') || n.includes('飛刀')) return high ? 'GiDaggers' : 'GiBowieKnife';
      if (n.includes('劍') || n.includes('刃') || n.includes('刀')) {
        if (cls === 'berserker') return high ? 'GiBloodySword' : 'GiBroadsword';
        if (leg) return 'GiWingedSword';
        return high ? 'GiCrossedSwords' : 'GiBroadsword';
      }
      return leg ? 'GiWingedSword' : (high ? 'GiCrossedSwords' : 'GiBroadsword');
    }

    // 4. 防具類依品質與職業細分
    if (type === 'armor') {
      if (n.includes('盾') || n.includes('壁壘') || n.includes('牆')) {
        if (leg) return 'GiDragonShield';
        if (high) return cls === 'paladin' ? 'GiWingedShield' : 'GiSpikedShield';
        return cls === 'paladin' ? 'GiTemplarShield' : 'GiRoundShield';
      }
      if (n.includes('罩') || n.includes('障')) return high ? 'GiEnergyShield' : 'GiBellShield';
      if (high) return cls === 'berserker' ? 'GiSpikedArmor' : 'GiFireShield';
      return 'GiBreastplate';
    }

    // 5. 藥水類
    if (type === 'potion') {
      if (leg) return 'GiHolyGrail';
      if (high) return 'GiPotionBall';
      if (n.includes('毒') || n.includes('腐')) return 'GiPoisonBottle';
      if (n.includes('體力') || n.includes('耐力') || n.includes('活力')) return 'GiBubblingFlask';
      if (n.includes('瓶') || n.includes('劑')) return 'GiVial';
      return n.includes('治療') || n.includes('生命') || n.includes('回生') ? 'GiHeartBottle' : 'GiHealthPotion';
    }

    // 6. 食物類
    if (type === 'food') {
      if (n.includes('魚')) return 'GiFishCooked';
      if (n.includes('麵包') || n.includes('餅')) return 'GiBread';
      if (high || n.includes('大餐') || n.includes('全席') || n.includes('烤乳豬') || n.includes('龍肉')) return 'GiRoastChicken';
      return 'GiMeat';
    }

    // 7. 飾品與魔導器預設高辨識度分類
    if (type === 'accessory') {
      if (leg) return 'GiSharpCrown';
      if (high) return 'GiStarSwirl';
      return cls === 'ranger' ? 'GiThornedArrow' : 'GiGemPendant';
    }

    // relic fallback
    if (leg) return 'GiLightningStorm';
    if (high) return 'GiCursedStar';
    if (cls === 'arcanist') return 'GiRuneStone';
    if (cls === 'alchemist') return 'GiCauldron';
    if (cls === 'paladin') return 'GiSun';
    if (cls === 'berserker') return 'GiSpikesFull';
    return 'GiSparkSpirit';
  }

  /**
   * 取得保證有效的 react-icons/gi 名稱（若無對應圖資則安全退回 GiCube）
   */
  function resolveGiIconName(def, availableIcons) {
    const mapped = mapItemToGiIconName(def);
    if (availableIcons && typeof availableIcons === 'object') {
      if (availableIcons[mapped]) return mapped;
      return FALLBACK_GI_ICON;
    }
    return mapped || FALLBACK_GI_ICON;
  }

  return {
    FALLBACK_GI_ICON,
    REGISTERED_GI_ICONS,
    mapItemToGiIconName,
    resolveGiIconName
  };
});
