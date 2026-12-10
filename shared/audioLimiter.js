(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AudioLimiter = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const PRIORITY = {
    AMBIENT: 1,
    MEDIUM: 2,
    CRITICAL: 3
  };

  // 各類音效優先權、最小間隔 (ms)、語音持續時間與基礎音量
  const SFX_PROFILES = {
    coop:          { priority: PRIORITY.CRITICAL, minGapMs: 180, durationMs: 420, baseGain: 0.22 },
    boss_heavy:    { priority: PRIORITY.CRITICAL, minGapMs: 140, durationMs: 360, baseGain: 0.24 },
    boss_break:    { priority: PRIORITY.CRITICAL, minGapMs: 180, durationMs: 380, baseGain: 0.23 },
    victory:       { priority: PRIORITY.CRITICAL, minGapMs: 300, durationMs: 520, baseGain: 0.24 },
    defeat:        { priority: PRIORITY.CRITICAL, minGapMs: 300, durationMs: 520, baseGain: 0.22 },
    boss_hit:      { priority: PRIORITY.MEDIUM,   minGapMs: 120, durationMs: 220, baseGain: 0.16 },
    crit:          { priority: PRIORITY.MEDIUM,   minGapMs: 115, durationMs: 170, baseGain: 0.14 },
    block:         { priority: PRIORITY.MEDIUM,   minGapMs: 135, durationMs: 140, baseGain: 0.11 },
    thorns:        { priority: PRIORITY.MEDIUM,   minGapMs: 160, durationMs: 140, baseGain: 0.11 },
    weapon_slash:  { priority: PRIORITY.AMBIENT,  minGapMs: 150, durationMs: 120, baseGain: 0.085 },
    heal_tick:     { priority: PRIORITY.AMBIENT,  minGapMs: 260, durationMs: 140, baseGain: 0.07 },
    panting:       { priority: PRIORITY.AMBIENT,  minGapMs: 480, durationMs: 120, baseGain: 0.065 },
    ui_buy:        { priority: PRIORITY.AMBIENT,  minGapMs: 70,  durationMs: 110, baseGain: 0.10 },
    ui_place:      { priority: PRIORITY.AMBIENT,  minGapMs: 60,  durationMs: 90,  baseGain: 0.09 }
  };

  // 五聲音階比例微調，讓大量武器連續揮砍時節奏悅耳不單調
  const PENTATONIC_RATIOS = [1.0, 1.06, 1.122, 1.189, 1.26, 0.944];

  class AudioMixLimiter {
    constructor(options = {}) {
      this.maxVoices = options.maxVoices || 5;
      this.muted = Boolean(options.muted);
      this.activeVoices = [];
      this.lastPlayedByKind = new Map();
      this.playCounter = 0;
    }

    setMuted(muted) {
      this.muted = Boolean(muted);
    }

    pruneExpired(nowMs) {
      this.activeVoices = this.activeVoices.filter((v) => v.expiresAt > nowMs);
    }

    /**
     * 決定此次音效是否該播放、是否擠掉低優先度語音，並回傳動態壓縮後音量與音高倍率
     */
    requestPlay(kind, nowMs = Date.now()) {
      if (this.muted) return { play: false, reason: 'muted' };
      const profile = SFX_PROFILES[kind] || SFX_PROFILES.weapon_slash;
      this.pruneExpired(nowMs);

      const lastAt = this.lastPlayedByKind.get(kind);
      if (lastAt !== undefined && nowMs - lastAt < profile.minGapMs) {
        return { play: false, reason: 'cooldown' };
      }

      let preempted = false;
      if (this.activeVoices.length >= this.maxVoices) {
        // 高優先度音效可取代最舊的低優先度語音；同級或低級直接丟棄避免爆音
        let victimIdx = -1;
        let lowestPrio = profile.priority;
        for (let i = 0; i < this.activeVoices.length; i++) {
          if (this.activeVoices[i].priority < lowestPrio) {
            lowestPrio = this.activeVoices[i].priority;
            victimIdx = i;
          }
        }
        if (victimIdx === -1) {
          return { play: false, reason: 'voice_cap' };
        }
        this.activeVoices.splice(victimIdx, 1);
        preempted = true;
      }

      const concurrentAfter = this.activeVoices.length + 1;
      // 動態閃避（Ducking）：同時發聲數越多，單聲道音量平滑收斂避免疊加炸耳
      const duckFactor = 1 / Math.sqrt(concurrentAfter);
      const gain = Number((profile.baseGain * duckFactor).toFixed(4));
      const pitchRatio = profile.priority === PRIORITY.CRITICAL
        ? 1.0
        : PENTATONIC_RATIOS[this.playCounter % PENTATONIC_RATIOS.length];

      this.playCounter += 1;
      this.lastPlayedByKind.set(kind, nowMs);
      this.activeVoices.push({
        kind,
        priority: profile.priority,
        startedAt: nowMs,
        expiresAt: nowMs + profile.durationMs
      });

      return {
        play: true,
        gain,
        pitchRatio,
        priority: profile.priority,
        preempted,
        activeCount: this.activeVoices.length
      };
    }

    getActiveCount(nowMs = Date.now()) {
      this.pruneExpired(nowMs);
      return this.activeVoices.length;
    }
  }

  /**
   * 計算棋盤上二次元 Q 版角色揮舞武器的即時姿態（呼吸、蓄力、揮砍前衝、體力不足喘氣暈眩）
   */
  function computeChibiAnimPose({ timeSec = 0, swingProgress = 0, cdRatio = 0, outOfStamina = false, phaseSeed = 0 }) {
    const t = timeSec * 5.2 + phaseSeed;
    const clampedSwing = Math.max(0, Math.min(1, swingProgress));
    const clampedCd = Math.max(0, Math.min(1, cdRatio));

    if (outOfStamina) {
      // 體力不足喘氣姿態：劇烈搖晃、低頭、暈眩 >< 眼＋汗珠
      const wobbleX = Math.sin(timeSec * 14 + phaseSeed) * 2.2;
      const slumpY = 2.4 + Math.abs(Math.sin(timeSec * 6.5 + phaseSeed)) * 1.4;
      return {
        expression: 'panting',
        bodyOffsetX: Number(wobbleX.toFixed(2)),
        bodyOffsetY: Number(slumpY.toFixed(2)),
        hairSway: Number((Math.sin(timeSec * 8 + phaseSeed) * 0.16).toFixed(3)),
        weaponAngleOffset: Number((-0.45 + Math.sin(timeSec * 7 + phaseSeed) * 0.14).toFixed(3)),
        slashAlpha: 0,
        isBlinking: false
      };
    }

    if (clampedSwing > 0) {
      // 揮擊瞬間：前衝 + 彈跳 + 大幅揮砍弧線
      const arc = Math.sin(clampedSwing * Math.PI);
      const lungeX = arc * 6.5;
      const hopY = -arc * 4.5;
      const weaponAngleOffset = -0.55 + Math.sin(clampedSwing * Math.PI * 0.92) * 2.15;
      return {
        expression: 'attack',
        bodyOffsetX: Number(lungeX.toFixed(2)),
        bodyOffsetY: Number(hopY.toFixed(2)),
        hairSway: Number((-0.28 * arc).toFixed(3)),
        weaponAngleOffset: Number(weaponAngleOffset.toFixed(3)),
        slashAlpha: Number(Math.max(0, Math.sin(clampedSwing * Math.PI)).toFixed(3)),
        isBlinking: false
      };
    }

    // 待機呼吸與蓄力前傾
    const windup = clampedCd > 0.80 ? (clampedCd - 0.80) / 0.20 : 0;
    const bounceY = Math.sin(t) * 1.45 - windup * 1.2;
    const bodyOffsetX = -windup * 2.2;
    const hairSway = Math.sin(t * 0.85 + 0.6) * 0.13;
    const blinkCycle = ((timeSec + phaseSeed * 0.7) % 3.4);
    const isBlinking = windup === 0 && blinkCycle > 3.24;

    return {
      expression: windup > 0.35 ? 'charge' : 'idle',
      bodyOffsetX: Number(bodyOffsetX.toFixed(2)),
      bodyOffsetY: Number(bounceY.toFixed(2)),
      hairSway: Number(hairSway.toFixed(3)),
      weaponAngleOffset: Number((-windup * 0.42 + Math.sin(t * 0.5) * 0.08).toFixed(3)),
      slashAlpha: 0,
      isBlinking
    };
  }

  return {
    PRIORITY,
    SFX_PROFILES,
    AudioMixLimiter,
    computeChibiAnimPose
  };
});
