/**
 * wicked_lab.js - 三个《恶意不息》式斜俯视像素动作演示共用的页面控制器
 * 页面需先设置 window.WICKED_WEAPON_ID，并加载 pixel_action_core.js、wicked_iso_engine.js 与对应武器文件。
 */
(function (root) {
  'use strict';
  const doc = root.document;
  const W = root.WickedWeapons[root.WICKED_WEAPON_ID];
  const world = new root.WickedIso.World(W, { autoPilot: true });
  let worldOff = null;
  const stageWrap = doc.getElementById('stageWrap');
  const canvas = doc.getElementById('stage');
  const ctx = canvas.getContext('2d');
  const canvasOff = doc.getElementById('stageOff');
  const ctxOff = canvasOff ? canvasOff.getContext('2d') : null;
  let compare = false;
  let scale = 5;

  const ui = {
    auto: doc.getElementById('btnAuto'),
    hf: doc.getElementById('btnHitfeel'),
    cmp: doc.getElementById('btnCompare'),
    slow: doc.getElementById('btnSlow'),
    boxes: doc.getElementById('btnBoxes'),
    mute: doc.getElementById('btnMute'),
    reset: doc.getElementById('btnReset'),
    mode: doc.getElementById('modeBadge'),
    tlName: doc.getElementById('tlName'),
    tlBar: doc.getElementById('tlBar'),
    tlCursor: doc.getElementById('tlCursor'),
    tlInfo: doc.getElementById('tlInfo'),
    stats: doc.getElementById('stats'),
    log: doc.getElementById('log'),
    table: doc.getElementById('frameTable'),
  };

  let slow = false, paused = false, acc = 0, last = 0, muted = true;

  // ---------- 帧数据表 ----------
  (function buildTable() {
    if (!ui.table) return;
    const rows = [];
    const mv = W.moves;
    const list = W.combo.map((k) => mv[k]).concat([mv.charged, mv.rune]);
    for (const m of list) {
      const h0 = m.hits[0], h1 = m.hits[m.hits.length - 1];
      const su = h0.a - (m.chargeAt ? m.chargeAt : 0), ac = h1.b - h0.a + 1, rc = m.total - h1.b;
      const dmg = m.hits.map((h) => h.dmg).join('+');
      const cost = m.focus ? '专注 ' + m.focus : String(m.cost);
      const hs = m.hits.map((h) => h.hs + 'f').join('+');
      rows.push(`<tr><td>${m.name}</td><td>${su} / ${ac} / ${rc}</td><td>${cost}</td><td>${dmg}</td><td>${m.hits.map((h) => h.poise).join('+')}</td><td>${hs}</td></tr>`);
    }
    const d = W.dodge;
    rows.push(`<tr><td>${d.name}</td><td>共 ${d.total}f · 无敌 f${d.iframes[0]}–f${d.iframes[1]}</td><td>${d.stamina}</td><td>—</td><td>${d.barge ? d.barge.poise + '（肩撞）' : '—'}</td><td>—</td></tr>`);
    rows.push(`<tr><td>弹反 / 格挡</td><td>弹反窗 ${W.parryWindow}f · 落空 ${W.parryWhiff}f</td><td>受击伤害 × ${W.blockStamina}</td><td>减伤 ${Math.round(W.blockReduce * 100)}%</td><td>弹反 −30</td><td>6f / 3f</td></tr>`);
    ui.table.innerHTML = '<tr><th>动作</th><th>起手 / 判定 / 收招</th><th>体力</th><th>伤害</th><th>韧性伤害</th><th>顿帧</th></tr>' + rows.join('');
  })();

  // ---------- 输入 ----------
  const keys = {};
  function syncInputTo(target) {
    target.input.mx = world.input.mx;
    target.input.my = world.input.my;
    target.input.guard = world.input.guard;
    target.input.heavy = world.input.heavy;
  }
  function renderBoth() {
    world.render(ctx, scale);
    if (compare && worldOff && ctxOff) {
      worldOff.render(ctxOff, 3);
    }
  }
  function stepWorlds() {
    world.step();
    if (compare && worldOff) {
      worldOff.step();
    }
  }
  function setAuto(on) {
    world.opts.autoPilot = on;
    if (!on) { world.input.guard = false; world.input.heavy = false; world.input.mx = 0; world.input.my = 0; }
    if (worldOff) {
      worldOff.opts.autoPilot = on;
      if (!on) { worldOff.input.guard = false; worldOff.input.heavy = false; worldOff.input.mx = 0; worldOff.input.my = 0; }
    }
    if (ui.auto) {
      ui.auto.classList.toggle('on', on);
      ui.auto.textContent = on ? '自动演示：开' : '自动演示：关';
    }
    if (ui.mode) {
      ui.mode.textContent = on ? '自动演示中 · 按任意操作键接管' : '手动操作中';
      ui.mode.classList.toggle('manual', !on);
    }
  }
  function setHitfeel(on) {
    world.hitfeel = !!on;
    if (ui.hf) {
      ui.hf.classList.toggle('on', world.hitfeel);
      ui.hf.textContent = world.hitfeel ? '打击感：开' : '打击感：关';
    }
  }
  function setSlowMo(on) {
    slow = !!on;
    if (ui.slow) {
      ui.slow.classList.toggle('on', slow);
      ui.slow.textContent = slow ? '慢放 0.25×：开' : '慢放 0.25×：关';
    }
  }
  function setCompare(on) {
    compare = !!(on && stageWrap && canvasOff && ctxOff);
    stageWrap && stageWrap.classList.toggle('compare', compare);
    if (ui.cmp) {
      ui.cmp.classList.toggle('on', compare);
      ui.cmp.textContent = compare ? '双屏对比 OFF/ON：开' : '双屏对比 OFF/ON：关';
    }
    if (compare) {
      scale = 3;
      canvas.width = 768;
      canvas.height = 432;
      if (!worldOff) {
        worldOff = new root.WickedIso.World(W, { autoPilot: world.opts.autoPilot });
      } else {
        worldOff.opts.autoPilot = world.opts.autoPilot;
        worldOff.reset();
      }
      worldOff.hitfeel = false;
      worldOff.showBoxes = world.showBoxes;
      worldOff.audio.setMuted(true);
      syncInputTo(worldOff);
      world.reset();
      acc = 0;
    } else {
      scale = 5;
      canvas.width = 1280;
      canvas.height = 720;
    }
    renderBoth();
    syncPanel();
  }
  function pressAct(act) {
    world.press(act);
    if (compare && worldOff) worldOff.press(act);
  }
  function resetAll() {
    world.reset();
    if (worldOff) {
      worldOff.hitfeel = false;
      worldOff.audio.setMuted(true);
      worldOff.reset();
    }
    renderBoth();
    syncPanel();
  }
  function takeover() { if (world.opts.autoPilot) setAuto(false); unlockAudio(); }
  function unlockAudio() {
    if (!muted) world.audio.unlock();
  }
  function updateMove() {
    let mx = 0, my = 0;
    if (keys.KeyA || keys.ArrowLeft) mx -= 1;
    if (keys.KeyD || keys.ArrowRight) mx += 1;
    if (keys.KeyW || keys.ArrowUp) my += 1;
    if (keys.KeyS || keys.ArrowDown) my -= 1;
    world.input.mx = mx; world.input.my = my;
    if (compare && worldOff) { worldOff.input.mx = mx; worldOff.input.my = my; }
  }
  const ACT_KEYS = { KeyJ: 'light', KeyK: 'heavy', Space: 'dodge', KeyL: 'guard', ShiftLeft: 'guard', KeyR: 'rune', KeyI: 'rune' };
  doc.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    const code = e.code;
    const isMove = /^(KeyW|KeyA|KeyS|KeyD|Arrow)/.test(code);
    const act = ACT_KEYS[code];
    if (!isMove && !act) return;
    e.preventDefault();
    if (keys[code]) return;
    keys[code] = true;
    takeover();
    if (isMove) updateMove();
    if (act === 'light') pressAct('light');
    if (act === 'heavy') pressAct('heavyDown');
    if (act === 'dodge') pressAct('dodge');
    if (act === 'guard') pressAct('guardDown');
    if (act === 'rune') pressAct('rune');
  });
  doc.addEventListener('keyup', (e) => {
    const code = e.code;
    if (!keys[code]) return;
    keys[code] = false;
    const act = ACT_KEYS[code];
    if (/^(KeyW|KeyA|KeyS|KeyD|Arrow)/.test(code)) updateMove();
    if (act === 'heavy') pressAct('heavyUp');
    if (act === 'guard' && !keys.KeyL && !keys.ShiftLeft) pressAct('guardUp');
  });

  // 屏幕按钮（按下 / 松开）
  doc.querySelectorAll('[data-act]').forEach((b) => {
    const act = b.getAttribute('data-act');
    const down = (e) => {
      e.preventDefault();
      takeover();
      if (act === 'heavy') pressAct('heavyDown');
      else if (act === 'guard') pressAct('guardDown');
      else pressAct(act);
      b.classList.add('held');
    };
    const up = () => {
      if (!b.classList.contains('held')) return;
      b.classList.remove('held');
      if (act === 'heavy') pressAct('heavyUp');
      if (act === 'guard') pressAct('guardUp');
    };
    b.addEventListener('pointerdown', down);
    b.addEventListener('pointerup', up);
    b.addEventListener('pointerleave', up);
  });

  ui.auto && ui.auto.addEventListener('click', () => setAuto(!world.opts.autoPilot));
  ui.hf && ui.hf.addEventListener('click', () => setHitfeel(!world.hitfeel));
  ui.cmp && ui.cmp.addEventListener('click', () => setCompare(!compare));
  ui.slow && ui.slow.addEventListener('click', () => setSlowMo(!slow));
  ui.boxes && ui.boxes.addEventListener('click', () => {
    world.showBoxes = !world.showBoxes;
    if (worldOff) worldOff.showBoxes = world.showBoxes;
    ui.boxes.classList.toggle('on', world.showBoxes);
    ui.boxes.textContent = world.showBoxes ? '判定范围：显示' : '判定范围：隐藏';
  });
  ui.mute && ui.mute.addEventListener('click', () => {
    muted = !muted;
    world.audio.setMuted(muted);
    if (!muted) world.audio.unlock();
    ui.mute.classList.toggle('on', !muted);
    ui.mute.textContent = muted ? '音效：关' : '音效：开';
  });
  ui.reset && ui.reset.addEventListener('click', () => { resetAll(); });

  // ---------- 面板刷新 ----------
  let lastLogF = -1;
  function syncPanel() {
    const tl = world.timeline();
    if (tl) {
      ui.tlName.textContent = tl.name + (tl.charge !== null && tl.charge !== undefined && tl.charge > 0 ? ` · 蓄力 ${Math.round(tl.charge * 100)}%` : '');
      ui.tlBar.innerHTML = tl.segs.map((s) => `<i class="seg ${s[2]}" style="left:${(s[0] / tl.total) * 100}%;width:${((s[1] - s[0]) / tl.total) * 100}%"></i>`).join('') +
        (tl.chainFrom ? `<i class="mark chain" style="left:${(tl.chainFrom / tl.total) * 100}%"></i>` : '') +
        (tl.cancelFrom ? `<i class="mark cancel" style="left:${(tl.cancelFrom / tl.total) * 100}%"></i>` : '');
      ui.tlCursor.style.left = (tl.t / tl.total) * 100 + '%';
      ui.tlInfo.textContent = `第 ${tl.t} / ${tl.total} 帧` + (world.hitstop > 0 ? ` · 顿帧 ${world.hitstop}f` : '');
    } else {
      ui.tlName.textContent = world.player.state === 'guard' ? `防御中 · 已举盾 ${world.player.guardT}f（前 ${W.parryWindow}f 为弹反窗）` : '待机 · 可立即行动';
      ui.tlBar.innerHTML = '';
      ui.tlCursor.style.left = '0%';
      ui.tlInfo.textContent = world.hitstop > 0 ? `顿帧 ${world.hitstop}f` : '';
    }
    const p = world.player, s = world.stats;
    ui.stats.innerHTML =
      `<span>体力 <b>${Math.round(p.stamina)}</b></span><span>专注 <b>${Math.round(p.focus)}</b></span>` +
      `<span>敌人韧性 <b>${Math.round(world.enemy.poise)}</b>/${world.enemy.maxPoise}</span>` +
      `<span>弹反 <b>${s.parry}</b></span><span>格挡 <b>${s.block}</b></span><span>破韧 <b>${s.breaks}</b></span>` +
      `<span>1 秒顿帧 <b>${world.hsUsed()}</b>/18f</span>`;
    if (world.log.length && world.log[0].f !== lastLogF) {
      lastLogF = world.log[0].f;
      ui.log.innerHTML = world.log.map((l) => `<li>${l.msg}</li>`).join('');
    }
  }

  // ---------- 主循环（固定 60Hz） ----------
  const isAutoSceneParam = typeof root.location !== 'undefined' && /autoscene=1/i.test(root.location.search || '');
  function frame(ts) {
    if (!paused) {
      if (!last) last = ts;
      let dt = Math.min(100, ts - last);
      last = ts;
      acc += dt * (slow ? 0.25 : 1);
      let n = 0;
      while (acc >= 1000 / 60 && n < 4) { stepWorlds(); acc -= 1000 / 60; n++; }
      renderBoth();
      syncPanel();
    }
    if (!isAutoSceneParam) root.requestAnimationFrame(frame);
  }
  setAuto(true);
  renderBoth();
  syncPanel();
  if (!isAutoSceneParam) root.requestAnimationFrame(frame);

  root.ACTION_DEMO = {
    ready: true,
    fps: 60,
    get frames() { return world.frame; },
    world,
    get worldOff() { return worldOff; },
    pause() { paused = true; },
    resume() { paused = false; last = 0; },
    step(n) {
      const count = Math.max(1, (n === undefined ? 1 : n) | 0);
      for (let i = 0; i < count; i++) stepWorlds();
      renderBoth();
      syncPanel();
      return world.frame;
    },
    setCompare,
    setView() { return 'iso'; },
    setSlowMo: setSlowMo,
    setHitfeel,
    setAuto,
    press: pressAct,
    reset: resetAll,
    getState() {
      const p = world.player, e = world.enemy;
      return {
        ready: true,
        compare,
        view: 'iso',
        slowMo: slow,
        hitfeel: world.hitfeel,
        autoPilot: !!world.opts.autoPilot,
        frame: world.frame,
        offFrame: worldOff ? worldOff.frame : 0,
        hitstop: world.hitstop,
        hs1s: world.hsUsed(),
        stats: Object.assign({}, world.stats),
        player: { state: p.state, hp: p.hp, stamina: p.stamina, focus: p.focus, move: p.move && p.move.name },
        enemy: { state: e.state, hp: e.hp, poise: e.poise, move: e.move && e.move.name, alive: e.alive },
      };
    },
  };
})(window);
