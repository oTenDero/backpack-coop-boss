(() => {
  // 60fps 獨立骨架多零件動態角色演出引擎（初音 / 夢子 / 蕾米 / 芙蘭 / 靈夢）
  // 真正具備：呼吸、自然眨眼、表情切換、雙馬尾/長髮/蝙蝠翼/七彩晶翼/巫女袖物理擺動、手臂揮舞武器與招式粒子
  const FIGHTER_PALETTES = {
    miku: {
      hairMain: '#2dd4bf',
      hairShadow: '#0d9488',
      hairHi: '#99f6e4',
      eye: '#06b6d4',
      eyeHi: '#cffafe',
      outfitDark: '#1e293b',
      outfitTrim: '#2dd4bf',
      outfitAccent: '#f43f5e',
      skin: '#fde7d9',
      blush: 'rgba(244, 114, 182, 0.45)',
      bgTop: '#071b24',
      bgBot: '#090e1c',
      aura: '#2dd4bf',
      aura2: '#38bdf8',
      symbols: ['♪', '♫', '✦']
    },
    yumeko: {
      hairMain: '#18181b',
      hairShadow: '#09090b',
      hairHi: '#3f3f46',
      eye: '#e11d48',
      eyeHi: '#fda4af',
      outfitDark: '#b91c1c',
      outfitTrim: '#f8fafc',
      outfitAccent: '#fbbf24',
      skin: '#fde8dc',
      blush: 'rgba(244, 63, 94, 0.48)',
      bgTop: '#240814',
      bgBot: '#0b0a14',
      aura: '#f43f5e',
      aura2: '#fbbf24',
      symbols: ['♠', '♥', '♦']
    },
    remilia: {
      hairMain: '#cbd5f5',
      hairShadow: '#818cf8',
      hairHi: '#eef2ff',
      eye: '#dc2626',
      eyeHi: '#fca5a5',
      outfitDark: '#f4d3df',
      outfitTrim: '#e11d48',
      outfitAccent: '#be123c',
      skin: '#fff1f2',
      blush: 'rgba(244, 63, 94, 0.35)',
      bgTop: '#220919',
      bgBot: '#090914',
      aura: '#e11d48',
      aura2: '#c084fc',
      symbols: ['✦', '🌙', '♦']
    },
    flandre: {
      hairMain: '#fde047',
      hairShadow: '#eab308',
      hairHi: '#fef9c3',
      eye: '#ef4444',
      eyeHi: '#fca5a5',
      outfitDark: '#dc2626',
      outfitTrim: '#fef3c7',
      outfitAccent: '#f59e0b',
      skin: '#fff0e6',
      blush: 'rgba(251, 113, 133, 0.45)',
      bgTop: '#231308',
      bgBot: '#0d0914',
      aura: '#f59e0b',
      aura2: '#ec4899',
      symbols: ['💎', '✦', '🔥']
    },
    reimu: {
      hairMain: '#272025',
      hairShadow: '#120e12',
      hairHi: '#574751',
      eye: '#dc2626',
      eyeHi: '#fecaca',
      outfitDark: '#dc2626',
      outfitTrim: '#ffffff',
      outfitAccent: '#facc15',
      skin: '#fde8dc',
      blush: 'rgba(248, 113, 113, 0.42)',
      bgTop: '#260b10',
      bgBot: '#0b0e18',
      aura: '#ef4444',
      aura2: '#f8fafc',
      symbols: ['☯', '✦', '🌸']
    }
  };

  const CRYSTAL_COLORS = ['#ef4444', '#f97316', '#facc15', '#22c55e', '#38bdf8', '#6366f1', '#ec4899'];

  function createFighterStageAnimator(canvasEl) {
    if (!canvasEl) {
      return {
        setFighter() {},
        triggerAction() {},
        setCalmMode() {},
        setPaused() {},
        destroy() {}
      };
    }

    const ctx = canvasEl.getContext('2d');
    const W = 240;
    const H = 224;
    let dpr = Math.min(2, window.devicePixelRatio || 1);
    canvasEl.width = W * dpr;
    canvasEl.height = H * dpr;

    let fighterId = 'miku';
    let calmMode = false;
    let paused = false;
    let destroyed = false;

    let action = 'idle';
    let actionElapsed = 0;
    let actionDuration = 0.6;
    let totalTime = 0;
    let nextBlinkAt = 2.4;
    let blinkTimer = 0;
    let lastTs = performance.now();

    const particles = [];

    function spawnBurst(kind, count) {
      if (calmMode) return;
      const pal = FIGHTER_PALETTES[fighterId] || FIGHTER_PALETTES.miku;
      const n = Math.min(18, count || 8);
      for (let i = 0; i < n; i++) {
        const ang = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.45;
        const spd = 42 + Math.random() * 88;
        particles.push({
          x: W * 0.5 + (Math.random() - 0.5) * 28,
          y: H * 0.52 + (Math.random() - 0.5) * 24,
          vx: Math.cos(ang) * spd + (kind === 'attack' || kind === 'crit' ? 36 : 0),
          vy: Math.sin(ang) * spd - (kind === 'heal' || kind === 'victory' ? 42 : 12),
          life: 0,
          maxLife: 0.55 + Math.random() * 0.45,
          size: 9 + Math.random() * 7,
          color: i % 2 === 0 ? pal.aura : pal.aura2,
          sym: kind === 'heal' ? '✚' : kind === 'hurt' ? '!' : pal.symbols[i % pal.symbols.length],
          rot: (Math.random() - 0.5) * 0.6
        });
      }
      if (particles.length > 44) particles.splice(0, particles.length - 44);
    }

    function drawMagicCircle(cx, cy, t, pal, boost) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, 0.34);
      ctx.rotate(t * (0.65 + boost * 1.4));
      ctx.strokeStyle = pal.aura;
      ctx.globalAlpha = 0.34 + boost * 0.42;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, 62 + boost * 12, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = pal.aura2;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, 48 + boost * 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // 六芒星幾何線
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a1 = (i * Math.PI) / 3;
        const a2 = ((i + 2) * Math.PI) / 3;
        ctx.moveTo(Math.cos(a1) * 44, Math.sin(a1) * 44);
        ctx.lineTo(Math.cos(a2) * 44, Math.sin(a2) * 44);
      }
      ctx.stroke();
      ctx.restore();
    }

    function drawBackAccessories(t, pal, wingFlap, hairSway) {
      if (fighterId === 'miku') {
        // 初音：雙長馬尾（左、右兩段物理弧線擺動）
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.translate(side * 24, -42);
          ctx.rotate(side * (0.18 + hairSway * 0.22));
          const grad = ctx.createLinearGradient(0, 0, side * 14, 96);
          grad.addColorStop(0, pal.hairMain);
          grad.addColorStop(0.7, pal.hairShadow);
          grad.addColorStop(1, '#38bdf8');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.bezierCurveTo(side * 28, 18, side * (36 + hairSway * 10), 62, side * (22 + hairSway * 14), 102);
          ctx.bezierCurveTo(side * (6 + hairSway * 8), 86, side * 8, 44, -side * 4, 14);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.4;
          ctx.stroke();
          // 髮飾方框（紅黑科技髮圈）
          ctx.fillStyle = '#0f172a';
          ctx.strokeStyle = '#f43f5e';
          ctx.lineWidth = 1.8;
          ctx.fillRect(side > 0 ? -3 : -8, -4, 11, 11);
          ctx.strokeRect(side > 0 ? -3 : -8, -4, 11, 11);
          ctx.restore();
        }
      } else if (fighterId === 'yumeko') {
        // 夢子：長直黑髮背景＋漂浮撲克牌
        ctx.save();
        ctx.fillStyle = pal.hairMain;
        ctx.beginPath();
        ctx.moveTo(-30, -48);
        ctx.quadraticCurveTo(-38 + hairSway * 7, 14, -26 + hairSway * 10, 62);
        ctx.lineTo(26 + hairSway * 10, 62);
        ctx.quadraticCurveTo(38 + hairSway * 7, 14, 30, -48);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#09090b';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        // 身後旋轉撲克牌
        for (let i = 0; i < 3; i++) {
          const ang = t * 1.4 + i * 2.1;
          const px = Math.cos(ang) * 58;
          const py = -22 + Math.sin(ang * 1.3) * 18;
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(Math.sin(t * 2 + i) * 0.35);
          ctx.fillStyle = '#f8fafc';
          ctx.strokeStyle = '#f43f5e';
          ctx.lineWidth = 1.4;
          ctx.fillRect(-8, -11, 16, 22);
          ctx.strokeRect(-8, -11, 16, 22);
          ctx.fillStyle = i === 1 ? '#0f172a' : '#e11d48';
          ctx.font = 'bold 11px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(i === 0 ? '♥' : i === 1 ? '♠' : '♦', 0, 1);
          ctx.restore();
        }
        ctx.restore();
      } else if (fighterId === 'remilia') {
        // 蕾米：獨立拍動的深紅蝙蝠雙翼
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.translate(side * 12, -8);
          ctx.rotate(side * (-0.15 + wingFlap * 0.34));
          ctx.fillStyle = '#1f1022';
          ctx.strokeStyle = '#e11d48';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(side * 34, -36, side * 62, -16);
          ctx.quadraticCurveTo(side * 46, -2, side * 50, 14);
          ctx.quadraticCurveTo(side * 32, 4, side * 26, 22);
          ctx.quadraticCurveTo(side * 14, 10, 0, 14);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      } else if (fighterId === 'flandre') {
        // 芙蘭：動態拍動的七彩水晶羽翼（7 顆發光寶石）
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.translate(side * 10, -8);
          ctx.rotate(side * (-0.12 + wingFlap * 0.32));
          ctx.strokeStyle = '#1e1b2e';
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(side * 58, -18);
          ctx.stroke();
          for (let g = 0; g < 7; g++) {
            const gx = side * (12 + g * 7.6);
            const gy = -4 - g * 2.2;
            const sway = Math.sin(t * 4.5 + g * 0.8) * 2.5;
            ctx.save();
            ctx.translate(gx, gy);
            ctx.fillStyle = CRYSTAL_COLORS[g];
            ctx.shadowColor = CRYSTAL_COLORS[g];
            ctx.shadowBlur = 7;
            ctx.beginPath();
            ctx.moveTo(0, 2);
            ctx.lineTo(4.2, 10 + sway);
            ctx.lineTo(0, 20 + sway);
            ctx.lineTo(-4.2, 10 + sway);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
          }
          ctx.restore();
        }
      } else if (fighterId === 'reimu') {
        // 靈夢：長髮＋大蝴蝶結飄帶＋繞身陰陽玉
        ctx.save();
        ctx.fillStyle = pal.hairMain;
        ctx.beginPath();
        ctx.moveTo(-28, -46);
        ctx.quadraticCurveTo(-34 + hairSway * 6, 8, -22 + hairSway * 8, 50);
        ctx.lineTo(22 + hairSway * 8, 50);
        ctx.quadraticCurveTo(34 + hairSway * 6, 8, 28, -46);
        ctx.closePath();
        ctx.fill();
        // 大紅蝴蝶結（隨頭微晃）
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.translate(side * 14, -64);
          ctx.rotate(side * (0.28 + hairSway * 0.14));
          ctx.fillStyle = '#ef4444';
          ctx.strokeStyle = '#991b1b';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(side * 24, -12);
          ctx.lineTo(side * 22, 10);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
        // 繞身旋轉陰陽玉
        const orbAng = t * 2.0;
        const ox = Math.cos(orbAng) * 56;
        const oy = -26 + Math.sin(orbAng) * 16;
        ctx.save();
        ctx.translate(ox, oy);
        ctx.rotate(t * 2.6);
        ctx.shadowColor = '#ef4444';
        ctx.shadowBlur = 9;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(0, 0, 10, -Math.PI / 2, Math.PI / 2);
        ctx.arc(0, 5, 5, Math.PI / 2, -Math.PI / 2, true);
        ctx.arc(0, -5, 5, Math.PI / 2, -Math.PI / 2, false);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, -5, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(0, 5, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.restore();
      }
    }

    function drawWeaponInHand(t, pal, swingBoost) {
      if (fighterId === 'miku') {
        // 發光大蔥魔導棒
        ctx.save();
        ctx.translate(0, 16);
        ctx.rotate(-0.45);
        ctx.shadowColor = '#4ade80';
        ctx.shadowBlur = 8 + swingBoost * 10;
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(-3.5, -26, 7, 16);
        ctx.fillStyle = '#22c55e';
        ctx.fillRect(-4, -52, 8, 28);
        ctx.fillStyle = '#86efac';
        ctx.beginPath();
        ctx.moveTo(-4, -52);
        ctx.lineTo(-9, -66);
        ctx.lineTo(0, -56);
        ctx.lineTo(8, -68);
        ctx.lineTo(4, -52);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (fighterId === 'yumeko') {
        // 緋紅發光王牌扇
        ctx.save();
        ctx.translate(2, 14);
        ctx.shadowColor = '#f43f5e';
        ctx.shadowBlur = 8 + swingBoost * 10;
        for (let c = -1; c <= 1; c++) {
          ctx.save();
          ctx.rotate(c * 0.28 - 0.2);
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#e11d48';
          ctx.lineWidth = 1.5;
          ctx.fillRect(-7, -24, 14, 22);
          ctx.strokeRect(-7, -24, 14, 22);
          ctx.fillStyle = '#e11d48';
          ctx.font = 'bold 10px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('A♥', 0, -10);
          ctx.restore();
        }
        ctx.restore();
      } else if (fighterId === 'remilia') {
        // 神槍・岡格尼爾
        ctx.save();
        ctx.translate(0, 14);
        ctx.rotate(-0.55);
        ctx.shadowColor = '#e11d48';
        ctx.shadowBlur = 10 + swingBoost * 12;
        ctx.strokeStyle = '#fb7185';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(0, 26);
        ctx.lineTo(0, -56);
        ctx.stroke();
        ctx.fillStyle = '#e11d48';
        ctx.beginPath();
        ctx.moveTo(0, -76);
        ctx.lineTo(10, -52);
        ctx.lineTo(0, -58);
        ctx.lineTo(-10, -52);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (fighterId === 'flandre') {
        // 魔劍・萊瓦汀（火焰大劍）
        ctx.save();
        ctx.translate(0, 14);
        ctx.rotate(-0.5);
        ctx.shadowColor = '#f97316';
        ctx.shadowBlur = 12 + swingBoost * 14;
        ctx.strokeStyle = '#92400e';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(0, 16);
        ctx.lineTo(0, -14);
        ctx.stroke();
        const flameGrad = ctx.createLinearGradient(0, -14, 0, -76);
        flameGrad.addColorStop(0, '#dc2626');
        flameGrad.addColorStop(0.5, '#f97316');
        flameGrad.addColorStop(1, '#fef08a');
        ctx.fillStyle = flameGrad;
        const flicker = Math.sin(t * 16) * 3;
        ctx.beginPath();
        ctx.moveTo(-6, -14);
        ctx.quadraticCurveTo(-12, -42, flicker, -76);
        ctx.quadraticCurveTo(12, -42, 6, -14);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (fighterId === 'reimu') {
        // 博麗御幣（帶物理飄動紙垂）
        ctx.save();
        ctx.translate(0, 14);
        ctx.rotate(-0.4);
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(0, 14);
        ctx.lineTo(0, -48);
        ctx.stroke();
        const flutter = Math.sin(t * 7.5) * 4;
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(0, -46);
        ctx.lineTo(14, -40 + flutter * 0.4);
        ctx.lineTo(6, -32 + flutter * 0.6);
        ctx.lineTo(18, -24 + flutter);
        ctx.lineTo(4, -20 + flutter * 0.5);
        ctx.lineTo(-10, -26 - flutter * 0.5);
        ctx.lineTo(-4, -36 - flutter * 0.3);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    function drawHeadAndFace(t, pal, expr, isBlinking, hairSway) {
      ctx.save();
      ctx.translate(0, -40);
      ctx.rotate(hairSway * 0.045);

      // 臉龐
      ctx.fillStyle = pal.skin;
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 2, 24, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 雙頰紅暈
      ctx.fillStyle = pal.blush;
      ctx.beginPath();
      ctx.ellipse(-13, 8, 5, 2.7, 0, 0, Math.PI * 2);
      ctx.ellipse(13, 8, 5, 2.7, 0, 0, Math.PI * 2);
      ctx.fill();

      // 眼睛（支援眨眼、受傷 ><、勝利/治癒彎月眼、戰意亮眼）
      for (const side of [-1, 1]) {
        const ex = side * 9.5;
        const ey = 2;
        if (expr === 'hurt') {
          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(ex - side * 4, ey - 3.5);
          ctx.lineTo(ex + side * 3, ey);
          ctx.lineTo(ex - side * 4, ey + 3.5);
          ctx.stroke();
        } else if (isBlinking || expr === 'happy') {
          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          if (expr === 'happy') {
            ctx.arc(ex, ey + 2, 5, Math.PI * 1.12, Math.PI * 1.88);
          } else {
            ctx.moveTo(ex - 5, ey + 1);
            ctx.quadraticCurveTo(ex, ey + 4, ex + 5, ey + 1);
          }
          ctx.stroke();
        } else {
          // 大眼瞳孔＋高光
          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.ellipse(ex, ey, 5.2, 6.2, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = pal.eye;
          ctx.beginPath();
          ctx.ellipse(ex, ey + 0.8, 4.1, 4.8, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = pal.eyeHi;
          ctx.beginPath();
          ctx.arc(ex - 1.5, ey - 2, 2.0, 0, Math.PI * 2);
          ctx.fill();
          if (expr === 'hype') {
            ctx.fillStyle = '#fef08a';
            ctx.beginPath();
            ctx.arc(ex + 1.4, ey + 1.8, 1.3, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // 嘴巴（隨動作切換表情）
      ctx.strokeStyle = '#be123c';
      ctx.lineWidth = 1.8;
      if (expr === 'hype' || expr === 'happy') {
        ctx.fillStyle = '#fb7185';
        ctx.beginPath();
        ctx.arc(0, 11.5, 4.4, 0, Math.PI);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (expr === 'hurt') {
        ctx.beginPath();
        ctx.arc(0, 15, 3.6, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
      } else if (expr === 'fierce') {
        ctx.fillStyle = '#fda4af';
        ctx.beginPath();
        ctx.ellipse(0, 12.5, 3.6, 2.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(0, 10.5, 3.8, 0.2 * Math.PI, 0.8 * Math.PI);
        ctx.stroke();
      }

      // 前瀏海＋側髮（依角色造型客製）
      ctx.fillStyle = pal.hairMain;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, -4, 26, Math.PI * 1.02, Math.PI * -0.02);
      ctx.lineTo(25, 10);
      ctx.lineTo(18, -4);
      ctx.lineTo(11, 2);
      ctx.lineTo(4, -7);
      ctx.lineTo(-2, 3);
      ctx.lineTo(-10, -7);
      ctx.lineTo(-17, 2);
      ctx.lineTo(-25, 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 頭頂高光環
      ctx.strokeStyle = pal.hairHi;
      ctx.lineWidth = 2.2;
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.arc(0, -10, 15, Math.PI * 1.2, Math.PI * 1.8);
      ctx.stroke();
      ctx.globalAlpha = 1;

      // 蕾米／芙蘭專屬蕾絲帽
      if (fighterId === 'remilia' || fighterId === 'flandre') {
        ctx.fillStyle = '#fff5f7';
        ctx.strokeStyle = '#e11d48';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(0, -24, 21, 9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#e11d48';
        ctx.beginPath();
        ctx.arc(-11, -24, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    function renderFrame(dt) {
      if (!paused) {
        totalTime += dt;
        if (action !== 'idle') {
          actionElapsed += dt;
          if (actionElapsed >= actionDuration) {
            action = 'idle';
            actionElapsed = 0;
          }
        }
        // 自然眨眼計時器
        if (blinkTimer > 0) {
          blinkTimer = Math.max(0, blinkTimer - dt);
        } else if (totalTime >= nextBlinkAt) {
          blinkTimer = 0.14;
          nextBlinkAt = totalTime + 2.3 + Math.random() * 2.6;
        }
      }

      const pal = FIGHTER_PALETTES[fighterId] || FIGHTER_PALETTES.miku;
      ctx.save();
      ctx.scale(dpr, dpr);

      // 1. 深邃動態舞台背景
      const bgGrad = ctx.createRadialGradient(W * 0.5, H * 0.42, 12, W * 0.5, H * 0.5, W * 0.75);
      bgGrad.addColorStop(0, pal.bgTop);
      bgGrad.addColorStop(1, pal.bgBot);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);

      // 計算動作時間進度 p ∈ [0, 1]
      const p = action === 'idle' ? 0 : Math.min(1, actionElapsed / Math.max(0.05, actionDuration));
      const pulse = Math.sin(p * Math.PI);
      const t = calmMode ? 0 : totalTime;

      let bodyX = 0;
      let bodyY = Math.sin(t * 2.8) * 4.5;
      let bodyRot = Math.sin(t * 1.4) * 0.03;
      let rightArmRot = -0.35 + Math.sin(t * 3.1) * 0.14;
      let leftArmRot = 0.38 - Math.sin(t * 2.9) * 0.12;
      let wingFlap = Math.sin(t * 4.8);
      let hairSway = Math.sin(t * 2.6);
      let expr = 'normal';
      let auraBoost = 0;

      if (action === 'attack') {
        bodyX = Math.sin(p * Math.PI) * 18;
        bodyY -= pulse * 8;
        bodyRot = pulse * 0.14;
        rightArmRot = -1.65 + p * 2.85;
        leftArmRot = 0.65;
        expr = 'fierce';
        auraBoost = pulse * 0.55;
      } else if (action === 'crit' || action === 'coop') {
        bodyX = Math.sin(p * Math.PI) * 20;
        bodyY -= pulse * 20;
        bodyRot = Math.sin(p * Math.PI * 2) * 0.14;
        rightArmRot = -2.0 + p * 3.5;
        leftArmRot = -1.1 * pulse + 0.35;
        wingFlap = Math.sin(t * 14) * 1.5;
        expr = 'hype';
        auraBoost = pulse * 1.0;
      } else if (action === 'heal' || action === 'poke') {
        bodyY -= pulse * 14;
        bodyRot = Math.sin(p * Math.PI * 2) * 0.08;
        rightArmRot = -1.45 * pulse - 0.35;
        leftArmRot = 1.35 * pulse + 0.35;
        expr = 'happy';
        auraBoost = pulse * 0.65;
      } else if (action === 'hurt') {
        bodyX = -Math.sin(p * Math.PI * 2) * 12;
        bodyRot = -0.22 * pulse;
        rightArmRot = 0.25;
        leftArmRot = -0.55;
        expr = 'hurt';
      } else if (action === 'victory') {
        const hop = Math.abs(Math.sin(t * 6.5));
        bodyY = -hop * 18;
        bodyRot = Math.sin(t * 6.5) * 0.09;
        rightArmRot = -1.85 + Math.sin(t * 12) * 0.25;
        leftArmRot = 1.65 - Math.sin(t * 12) * 0.25;
        expr = 'happy';
        auraBoost = 0.7;
      }

      // 2. 地面旋轉魔法陣
      drawMagicCircle(W * 0.5, H * 0.80, t, pal, auraBoost);

      // 技能爆發光柱
      if (auraBoost > 0.2 && !calmMode) {
        ctx.save();
        const beamGrad = ctx.createLinearGradient(0, 0, 0, H);
        beamGrad.addColorStop(0, 'transparent');
        beamGrad.addColorStop(0.5, pal.aura);
        beamGrad.addColorStop(1, 'transparent');
        ctx.globalAlpha = auraBoost * 0.28;
        ctx.fillStyle = beamGrad;
        ctx.fillRect(W * 0.5 - 38 * auraBoost, 0, 76 * auraBoost, H);
        ctx.restore();
      }

      // 3. 角色骨架主體（座標原點在軀幹中央）
      ctx.save();
      ctx.translate(W * 0.5 + bodyX, H * 0.58 + bodyY);
      ctx.rotate(bodyRot);

      // 背面配件（雙馬尾／黑長髮／蝙蝠翼／七彩晶翼／蝴蝶結＋陰陽玉）
      drawBackAccessories(t, pal, wingFlap, hairSway);

      // 雙腿（隨跳躍／呼吸輕微擺動）
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(side * 9, 26);
        ctx.rotate(side * 0.08 + Math.sin(t * 3 + side) * 0.06);
        ctx.fillStyle = pal.skin;
        ctx.fillRect(-3.5, 0, 7, 15);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(-4, 12, 8, 12);
        ctx.fillStyle = pal.outfitTrim;
        ctx.fillRect(-4.5, 22, 9, 4);
        ctx.restore();
      }

      // 左手臂（副手）
      ctx.save();
      ctx.translate(-16, -12);
      ctx.rotate(leftArmRot);
      ctx.fillStyle = fighterId === 'reimu' ? '#ffffff' : pal.outfitDark;
      ctx.strokeStyle = pal.outfitTrim;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-5, 0, fighterId === 'reimu' ? 12 : 9, 22, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = pal.skin;
      ctx.beginPath();
      ctx.arc(0, 23, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 軀幹與裙擺（依呼吸輕微縮放）
      const breath = 1 + Math.sin(t * 2.8) * 0.025;
      ctx.save();
      ctx.scale(breath, 1 / breath);
      ctx.fillStyle = pal.outfitDark;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-14, -18);
      ctx.lineTo(14, -18);
      ctx.lineTo(24 + hairSway * 2, 30);
      ctx.lineTo(-24 + hairSway * 2, 30);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 衣領與領結／飾條
      ctx.fillStyle = pal.outfitTrim;
      ctx.beginPath();
      ctx.moveTo(-10, -18);
      ctx.lineTo(0, -5);
      ctx.lineTo(10, -18);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = pal.outfitAccent;
      ctx.beginPath();
      ctx.arc(0, -6, 4.2, 0, Math.PI * 2);
      ctx.fill();
      // 裙擺花邊
      ctx.strokeStyle = pal.outfitTrim;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-22 + hairSway * 2, 27);
      ctx.lineTo(22 + hairSway * 2, 27);
      ctx.stroke();
      ctx.restore();

      // 頭部與生動表情
      drawHeadAndFace(t, pal, expr, blinkTimer > 0, hairSway);

      // 右手臂＋專屬動態武器
      ctx.save();
      ctx.translate(16, -12);
      ctx.rotate(rightArmRot);
      ctx.fillStyle = fighterId === 'reimu' ? '#ffffff' : pal.outfitDark;
      ctx.strokeStyle = pal.outfitTrim;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-4.5, 0, fighterId === 'reimu' ? 12 : 9, 22, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = pal.skin;
      ctx.beginPath();
      ctx.arc(0.5, 23, 4.4, 0, Math.PI * 2);
      ctx.fill();
      drawWeaponInHand(t, pal, auraBoost);
      ctx.restore();

      ctx.restore();

      // 4. 揮斬刀光弧線（attack / crit / coop 時）
      if ((action === 'attack' || action === 'crit' || action === 'coop') && !calmMode) {
        ctx.save();
        ctx.strokeStyle = action === 'coop' ? pal.aura2 : pal.aura;
        ctx.lineWidth = action === 'attack' ? 4 : 6.5;
        ctx.shadowColor = pal.aura;
        ctx.shadowBlur = 14;
        ctx.globalAlpha = Math.sin(p * Math.PI);
        ctx.beginPath();
        ctx.arc(W * 0.55, H * 0.52, 54 + p * 26, -1.1 + p * 0.7, 0.9 + p * 0.6);
        ctx.stroke();
        ctx.restore();
      }

      // 5. 更新並繪製動態粒子（音符／撲克／蝙蝠／晶芒／陰陽）
      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        if (!paused) {
          pt.life += dt;
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.vx *= 0.96;
          pt.vy *= 0.96;
        }
        if (pt.life >= pt.maxLife) {
          particles.splice(i, 1);
          continue;
        }
        const alpha = 1 - pt.life / pt.maxLife;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.rot * pt.life * 4);
        ctx.fillStyle = pt.color;
        ctx.shadowColor = pt.color;
        ctx.shadowBlur = 6;
        ctx.font = `bold ${Math.round(pt.size)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(pt.sym, 0, 0);
        ctx.restore();
      }

      // 背景漂浮氛圍符號（待機時也自然飄動）
      if (!calmMode) {
        for (let i = 0; i < 4; i++) {
          const prog = ((t * 0.28 + i * 0.25) % 1);
          const ax = 26 + ((i * 61) % (W - 52)) + Math.sin(t * 1.8 + i) * 10;
          const ay = H - 24 - prog * (H - 52);
          ctx.save();
          ctx.globalAlpha = Math.sin(prog * Math.PI) * 0.55;
          ctx.fillStyle = i % 2 === 0 ? pal.aura : pal.aura2;
          ctx.font = 'bold 12px sans-serif';
          ctx.fillText(pal.symbols[i % pal.symbols.length], ax, ay);
          ctx.restore();
        }
      }

      ctx.restore();
    }

    function loop(ts) {
      if (destroyed) return;
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;
      // 僅在元素可見時繪製，避免工作偽裝模式或隱藏時浪費效能
      if (canvasEl.offsetParent !== null) {
        renderFrame(dt);
      }
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);

    return {
      setFighter(nextId) {
        if (FIGHTER_PALETTES[nextId]) {
          fighterId = nextId;
          spawnBurst('poke', 7);
        }
      },
      triggerAction(act, durationMs) {
        action = act || 'attack';
        actionElapsed = 0;
        actionDuration = Math.max(0.35, (Number(durationMs) || 600) / 1000);
        spawnBurst(action, action === 'crit' || action === 'coop' ? 14 : 7);
      },
      setCalmMode(flag) {
        calmMode = Boolean(flag);
        if (calmMode) particles.length = 0;
      },
      setPaused(flag) {
        paused = Boolean(flag);
      },
      destroy() {
        destroyed = true;
      }
    };
  }

  window.FighterStageAnimator = {
    createFighterStageAnimator
  };
})();
