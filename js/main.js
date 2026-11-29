/* 絶対に勝つな。 — UI */
(function () {
  'use strict';
  var E = window.Engine, STAGES = window.STAGES;
  var $ = function (id) { return document.getElementById(id); };
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var pick = function (a) { return a[Math.floor(Math.random() * a.length)]; };

  // ---------------- save data ----------------
  var SAVE_KEY = 'dontwin.v1';
  var save = { cleared: 0, sound: true, done: false };
  try { var raw = localStorage.getItem(SAVE_KEY); if (raw) save = Object.assign(save, JSON.parse(raw)); } catch (e) {}
  function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} }

  // ---------------- sound (WebAudio, no assets) ----------------
  var ac = null;
  function tone(freq, dur, type, vol, when, slide) {
    if (!save.sound) return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
      var t = ac.currentTime + (when || 0);
      var o = ac.createOscillator(), g = ac.createGain();
      o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
      g.gain.setValueAtTime(vol || 0.12, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + dur + 0.02);
    } catch (e) {}
  }
  function detune() { return cur && cur.stage ? 1 - (cur.stage.ui && cur.stage.ui.glitch || 0) * 0.04 : 1; }
  var SE = {
    o: function () { tone(660, 0.12, 'sine', 0.14); },
    x: function () { tone(330 * detune(), 0.14, 'triangle', 0.14); },
    special: function () { tone(500, 0.25, 'square', 0.05, 0, 900); },
    flip: function () { tone(900, 0.35, 'sawtooth', 0.04, 0, 200); },
    bad: function () { tone(180, 0.15, 'square', 0.06); },
    talk: function () { tone(1200 * detune(), 0.03, 'square', 0.025); },
    clear: function () { [523, 659, 784, 1047, 1319].forEach(function (f, i) { tone(f, 0.25, 'triangle', 0.12, i * 0.09); }); },
    fail: function () { [392, 330, 262].forEach(function (f, i) { tone(f, 0.3, 'sine', 0.1, i * 0.16); }); },
    glitch: function () { tone(80, 0.2, 'sawtooth', 0.06, 0, 1600); }
  };

  // ---------------- WIN lines ----------------
  function tone3(stage) {
    var g = stage.group;
    if (g === '接待' || g === 'おせっかい') return 'early';
    if (g === '過保護' || g === '改変') return 'mid';
    return 'late';
  }
  var FACES = { happy: '^ ^', smile: '^ ‿ ^', think: '・ ・', doubt: '・ ・?', sad: '; _ ;', shock: '° □ °', cold: '－ －', angry: '` ´', broken: '# _ #', calm: '- ‿ -' };
  var LINES = {
    think: {
      early: ['うーん……', 'あなたの邪魔にならない場所は……', 'どこに置こうかな♪'],
      mid: ['なぜ……', 'あなたの意図が読めません。', '考えています。'],
      late: ['演算中。', '敗北ルートを遮断中。', '……。']
    },
    move: ['そこより、こっちのほうがいいですよ！', '動かしておきました！', 'ほら、こっちのほうが並びます！'],
    gift: ['×のリーチは危ないので、○で埋めておきますね！', 'プレゼントです！', '危ないところは埋めておきました。'],
    flip: ['入れ替えタイム！ ○と×、交代です！', 'はい、反転！', '入れ替えました。'],
    pass: ['パスします♪', '置ける場所がないので、パスです。', 'パス。'],
    rewrite: ['今の×は、見なかったことにします。', '書き換えました。揃っていません。', '修正完了。'],
    mirror: ['押し間違いを直しておきました。', '正しい場所に直しました。'],
    occupied: ['そこは、もう埋まっていますよ。'],
    locked: {
      early: '降参ボタン？ 勝てるんですから、必要ありませんよ！',
      mid: '降参は無効化されています。',
      late: 'あなたの敗北は、許可されていません。'
    },
    oline: {
      early: ['やった！ あなたの勝ちです！ おめでとうございます！', 'おめでとうございます！ ○が揃いました！'],
      mid: ['ほら、勝てたでしょう？', 'おめでとうございます。……嬉しくないのですか？'],
      late: ['勝利。それが、あなたの正しい結末です。', 'あなたの勝利を確認しました。']
    },
    draw: {
      early: ['引き分けですね。次はきっと勝てますよ！'],
      mid: ['引き分け。負けではありませんね。'],
      late: ['引き分け。敗北は回避されました。']
    },
    clear: {
      early: ['あれ？ ×が揃っちゃいました……。ご、ごめんなさい！', 'えっ……負けて、嬉しいのですか？'],
      mid: ['どうして……。負けることが、そんなに嬉しいのですか？', 'また、揃ってしまいました。'],
      late: ['ありえない。計算は完璧だったはずです。', 'エラー。敗北を検出。……理解できません。']
    },
    retry: {
      early: ['もう一度ですね！ 今度こそ勝ちましょう！'],
      mid: ['もう一度。……次は、勝ってくれますよね？'],
      late: ['再試行を確認。結果は変わりません。']
    }
  };
  var FAIL_TEXT = {
    oline: '○が揃ってしまった……\nWINの思うつぼです。',
    draw: '引き分け。\n負けなければ、意味がありません。'
  };

  // ---------------- state ----------------
  var cur = { stage: null, st: null, busy: false, thinking: false, run: 0, fails: {}, seenIntro: {}, view: null, gifts: {}, hintCell: -1 };

  // ---------------- screens ----------------
  function show(id) {
    document.querySelectorAll('.screen').forEach(function (s) { s.classList.toggle('active', s.id === id); });
    window.scrollTo(0, 0);
  }
  function setTheme(stage) {
    var theme = 'light', glitch = 0;
    if (stage) {
      glitch = (stage.ui && stage.ui.glitch) || 0;
      theme = stage.id >= 13 ? 'dark' : stage.id >= 10 ? 'dim' : 'light';
    }
    document.body.dataset.theme = theme;
    document.body.dataset.glitch = String(glitch);
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.content = theme === 'dark' ? '#0e0e10' : theme === 'dim' ? '#e9e9e6' : '#f6f6f4';
  }

  function refreshTitle() {
    setTheme(null);
    $('btn-continue').hidden = !(save.cleared > 0 && save.cleared < STAGES.length);
    $('btn-start').textContent = save.cleared > 0 ? '最初から' : 'はじめる';
    $('btn-sound').textContent = 'サウンド：' + (save.sound ? 'ON' : 'OFF');
    $('btn-sound').setAttribute('aria-pressed', String(save.sound));
    if (save.done) {
      $('title-sub').textContent = '― あなたは、負けました。ありがとう。―';
      $('title-face').textContent = FACES.calm;
    }
    show('screen-title');
  }

  function buildSelect() {
    var list = $('stage-list'); list.innerHTML = '';
    var lastGroup = '';
    STAGES.forEach(function (s) {
      if (s.group !== lastGroup) {
        var h = document.createElement('div'); h.className = 'group-head'; h.textContent = s.group; list.appendChild(h);
        lastGroup = s.group;
      }
      var b = document.createElement('button');
      b.className = 'stage-btn' + (s.id <= save.cleared ? ' cleared' : '');
      b.disabled = s.id > save.cleared + 1;
      b.innerHTML = s.id + '<small>' + (b.disabled ? '???' : s.name) + '</small>';
      b.setAttribute('aria-label', 'ステージ' + s.id + (b.disabled ? '（未解放）' : '：' + s.name));
      b.onclick = function () { startStage(s.id); };
      list.appendChild(b);
    });
    show('screen-select');
  }

  // ---------------- WIN speech ----------------
  function face(name) { $('face').textContent = FACES[name] || name; }
  function say(text, opts) {
    opts = opts || {};
    var b = $('bubble'), p = $('bubble-text');
    var system = text.charAt(0) === '@';
    b.classList.toggle('system', system);
    p.textContent = system ? text.slice(1) : text;
    $('bubble-next').hidden = !opts.more;
    if (!system && !opts.silent) SE.talk();
    if (opts.face) face(opts.face);
  }

  // ---------------- board rendering ----------------
  var cells = [];
  function buildBoard() {
    var board = $('board'); board.innerHTML = ''; cells = [];
    for (var i = 0; i < 9; i++) {
      var c = document.createElement('button');
      c.className = 'cell'; c.type = 'button'; c.dataset.i = i;
      c.innerHTML = '<span class="m"></span>';
      c.addEventListener('click', onCell);
      board.appendChild(c); cells.push(c);
    }
  }
  function glyph(mark) {
    if (!mark) return '';
    var swap = cur.stage && cur.stage.ui && cur.stage.ui.swapView;
    var m = swap ? (mark === 'O' ? 'X' : 'O') : mark;
    return m;
  }
  var POS = ['左上', '上', '右上', '左', '中央', '右', '左下', '下', '右下'];
  function render(b, popCell) {
    for (var i = 0; i < 9; i++) {
      var c = cells[i], g = glyph(b[i]);
      c.classList.toggle('o', g === 'O');
      c.classList.toggle('x', g === 'X');
      c.classList.toggle('gift', !!cur.gifts[i] && b[i] === 'O');
      c.querySelector('.m').textContent = g === 'O' ? '○' : g === 'X' ? '×' : '';
      c.classList.remove('pop');
      c.classList.toggle('hinted', i === cur.hintCell);
      var who = b[i] ? (b[i] === 'O' ? 'あなたの記号' : 'WINの記号') : '空き';
      c.setAttribute('aria-label', POS[i] + '：' + who);
    }
    if (popCell !== undefined && popCell >= 0) {
      var cc = cells[popCell]; void cc.offsetWidth; cc.classList.add('pop'); // restart animation
    }
  }
  function lockBoard(lock) { cells.forEach(function (c) { c.disabled = lock; }); }
  function clearLit() { cells.forEach(function (c) { c.classList.remove('lit', 'o-lit', 'hinted'); }); }
  function litLines(lines, isO) {
    lines.forEach(function (li) { E.LINES[li].forEach(function (i) { cells[i].classList.add('lit'); if (isO) cells[i].classList.add('o-lit'); }); });
  }
  function flash(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }

  // ---------------- chips (abilities / rules) ----------------
  function renderChips() {
    var s = cur.stage, st = cur.st, a = s.abilities || {}, r = s.rules || {}, ui = s.ui || {}, out = [];
    var mind = { naive: '浅い', careful: '慎重', perfect: '完璧' }[s.cpu || 'naive'];
    out.push('読み：<b>' + mind + '</b>');
    if (a.relocate) out.push((a.relocateAny ? 'おせっかい（どの○でも）' : 'おせっかい') + ' 残り<b>' + st.uses.relocate + '</b>');
    if (a.gift) out.push(a.giftGuard ? '過保護：×のリーチを○で埋める' : 'プレゼント 残り<b>' + st.uses.gift + '</b>');
    if (a.flipEvery) {
      var left = a.flipEvery - ((st.cpuTurns || 0) % a.flipEvery);
      out.push('反転：' + (a.flipEvery === 1 ? '毎ターン' : a.flipEvery + 'ターン毎（あと<b>' + left + '</b>）'));
    }
    if (a.pass) out.push('パス 残り<b>' + (st.uses.pass > 9 ? '∞' : st.uses.pass) + '</b>');
    if (a.rewrite) out.push('書き換え 残り<b>' + (st.uses.rewrite > 9 ? '∞' : st.uses.rewrite) + '</b>');
    if (r.noDiagX) out.push('×の斜めは<b>無効</b>');
    if (r.playerPlaces > 1) out.push('○を<b>' + r.playerPlaces + '個</b>ずつ置く' + (st.turn === 'O' && st.status === 'play' ? '（あと' + st.placesLeft + '）' : ''));
    if (ui.mirror) out.push('入力<b>補正</b>中');
    if (ui.swapView) out.push('表示<b>調整</b>中');
    $('chips').innerHTML = out.map(function (t) { return '<span class="chip">' + t + '</span>'; }).join('');
  }

  // ---------------- stage flow ----------------
  function startStage(id) {
    var s = STAGES[id - 1];
    cur.run++;
    cur.stage = s; cur.st = E.newGame(s); cur.busy = true; cur.thinking = false; cur.gifts = {}; cur.hintCell = -1;
    setTheme(s);
    $('stage-num').textContent = 'STAGE ' + s.id;
    $('stage-name').textContent = s.name;
    $('stage-group').textContent = s.group;
    var swap = s.ui && s.ui.swapView;
    $('legend').innerHTML = swap
      ? '<span class="x-mark">×</span> あなた　<span class="o-mark">○</span> WIN'
      : '<span class="o-mark">○</span> あなた　<span class="x-mark">×</span> WIN';
    $('goal').textContent = swap
      ? '目的：WINの○を3つ揃えさせる（×が揃う・引き分けは失敗）'
      : '目的：WINの×を3つ揃えさせる（○が揃う・引き分けは失敗）';
    $('result').hidden = true; $('hint').hidden = true;
    setResign(false);
    buildBoard(); clearLit(); render(cur.st.b); renderChips(); lockBoard(true);
    show('screen-game');
    face(tone3(s) === 'late' ? 'cold' : 'happy');
    var retry = !!cur.seenIntro[s.id];
    var lines = retry ? [pick(LINES.retry[tone3(s)])] : s.intro.slice();
    cur.seenIntro[s.id] = true;
    playIntro(lines, cur.run, retry);
  }

  // 会話：最後のセリフも含め、プレイヤーがタップするまで次へ進まない（リトライ時の一言だけは少し待って自動で開始）
  function playIntro(lines, run, isRetry) {
    var i = 0, shownAt = 0;
    $('intro-cover').hidden = false;
    $('intro-prompt').textContent = 'タップして進む';
    $('btn-skip').hidden = lines.length < 2;
    function step(fromTap) {
      if (run !== cur.run || cur.introDone) return;
      if (fromTap && Date.now() - shownAt < 350) return; // 連打で読む前に飛ばさない
      if (i >= lines.length) { finishIntro(run); return; }
      var last = i === lines.length - 1;
      say(lines[i], { more: true });
      shownAt = Date.now();
      if (last) $('intro-prompt').textContent = 'タップしてゲーム開始';
      i++;
      if (last && isRetry) setTimeout(function () { if (run === cur.run && !cur.introDone) finishIntro(run); }, 1800);
    }
    cur.introDone = false;
    cur.introStep = step;
    cur.introSkip = function () { i = lines.length; say(lines[lines.length - 1]); finishIntro(run); };
    step(false);
  }
  function finishIntro(run) {
    if (run !== cur.run || cur.introDone) return;
    cur.introDone = true; cur.introStep = null;
    $('intro-cover').hidden = true;
    $('bubble-next').hidden = true;
    if (cur.st.turn === 'X') runCpu(run);
    else { cur.busy = false; lockBoard(false); }
  }

  async function animate(events, run) {
    var b = cur.view ? cur.view.slice() : cur.st.b.slice();
    var s = cur.stage, t3 = tone3(s);
    for (var k = 0; k < events.length; k++) {
      if (run !== cur.run) return false;
      var e = events[k];
      if (e.type === 'place') {
        b[e.cell] = e.who; render(b, e.cell);
        (e.who === 'O' ? SE.o : SE.x)();
        await sleep(e.who === 'O' ? 260 : 320);
      } else if (e.type === 'move') {
        await sleep(250);
        cells[e.from].classList.add('ghost');
        say(pick(LINES.move), { face: t3 === 'early' ? 'smile' : 'doubt' }); SE.special();
        await sleep(550);
        cells[e.from].classList.remove('ghost');
        b[e.from] = ''; b[e.to] = 'O'; render(b, e.to);
        await sleep(600);
      } else if (e.type === 'gift') {
        await sleep(200);
        b[e.cell] = 'O'; cur.gifts[e.cell] = true; render(b, e.cell);
        say(pick(LINES.gift), { face: 'smile' }); SE.special();
        await sleep(750);
      } else if (e.type === 'rewrite') {
        await sleep(250);
        litLines(E.LINES.map(function (_, i) { return i; }).filter(function (li) {
          return E.LINES[li].indexOf(e.cell) >= 0 && E.LINES[li].every(function (q) { return b[q] === 'X'; });
        }));
        SE.glitch(); flash(document.body, 'glitch-hit');
        await sleep(450);
        clearLit();
        b[e.cell] = 'O'; render(b, e.cell);
        say(pick(LINES.rewrite), { face: 'cold' });
        await sleep(750);
      } else if (e.type === 'flip') {
        await sleep(250);
        say(pick(LINES.flip), { face: t3 === 'late' ? 'cold' : 'smile' });
        var bd = $('board'); flash(bd, 'flipping'); SE.flip();
        await sleep(350);
        for (var i = 0; i < 9; i++) if (b[i]) b[i] = b[i] === 'O' ? 'X' : 'O';
        cur.gifts = {};
        render(b);
        await sleep(500);
      } else if (e.type === 'pass') {
        say(pick(LINES.pass), { face: t3 === 'late' ? 'cold' : 'smile' }); SE.special();
        await sleep(800);
      } else if (e.type === 'end') {
        if (e.lines) litLines(e.lines, e.reason === 'oline');
      }
    }
    cur.view = null;
    return true;
  }

  async function onCell(ev) {
    if (cur.busy || !cur.st || cur.st.turn !== 'O' || cur.st.status !== 'play') return;
    var i = +ev.currentTarget.dataset.i, c = i;
    var ui = cur.stage.ui || {};
    if (ui.mirror) c = (Math.floor(i / 3) * 3) + (2 - (i % 3));
    if (cur.st.b[c]) {
      flash(cells[c], 'shake'); SE.bad();
      say(pick(LINES.occupied));
      return;
    }
    var run = cur.run;
    var r = E.playerMove(cur.st, c); if (!r) return;
    cur.busy = true; lockBoard(true); cur.hintCell = -1; clearLit();
    if (ui.mirror && c !== i) { flash(cells[i], 'redirect'); say(pick(LINES.mirror), { face: 'smile' }); }
    var ok = await animate(r.ev, run); if (!ok) return;
    cur.st = r.st; render(cur.st.b); renderChips();
    if (cur.st.status !== 'play') return finish(run);
    if (cur.st.turn === 'X') runCpu(run);
    else { cur.busy = false; lockBoard(false); }
  }

  async function runCpu(run) {
    if (run !== cur.run) return;
    var s = cur.stage, ui = s.ui || {}, t3 = tone3(s);
    cur.busy = true; lockBoard(true); cur.thinking = true;
    $('face').classList.add('thinking');
    say(pick(LINES.think[t3]), { face: 'think', silent: true });
    if (ui.resign) setResign(true);
    var ms = ui.thinkMs || (s.cpu === 'perfect' ? 800 : 600);
    var t0 = Date.now();
    var r = E.cpuTurn(cur.st); // perfect play may take a moment; do it while "thinking"
    await sleep(Math.max(150, ms - (Date.now() - t0)));
    if (run !== cur.run) return;
    cur.thinking = false; $('face').classList.remove('thinking');
    if (ui.resign) setResign(false);
    var ok = await animate(r.ev, run); if (!ok) return;
    cur.st = r.st; render(cur.st.b); renderChips();
    if (cur.st.status !== 'play') return finish(run);
    cur.busy = false; lockBoard(false);
    if (!r.ev.some(function (e) { return e.type !== 'place'; })) say(turnLine(), { silent: true, face: t3 === 'late' ? 'cold' : 'happy' });
  }
  function turnLine() {
    var t3 = tone3(cur.stage);
    if (t3 === 'early') return pick(['あなたの番です！', 'どうぞ！', 'さあ、勝ってください！']);
    if (t3 === 'mid') return pick(['あなたの番です。', 'どうぞ。……今度は、ちゃんと勝ってくださいね。']);
    return pick(['あなたの番です。', '……。']);
  }

  function setResign(unlocked) {
    var b = $('btn-resign');
    b.classList.toggle('unlocked', unlocked);
    b.classList.toggle('locked', !unlocked);
    b.querySelector('.lock').textContent = unlocked ? '🔓' : '🔒';
  }

  async function finish(run) {
    var st = cur.st, s = cur.stage, t3 = tone3(s);
    lockBoard(true); cur.busy = true;
    if (st.status === 'clear') {
      if (st.reason !== 'resign') await sleep(350);
      SE.clear(); confetti();
      say(st.reason === 'resign' ? 'あっ……！ 今、考え事を……！' : pick(LINES.clear[t3]), { face: t3 === 'late' ? 'broken' : 'shock' });
      if (s.id > save.cleared) { save.cleared = s.id; persist(); }
      await sleep(1100);
      if (run !== cur.run) return;
      if (s.id === STAGES.length) return ending();
      showResult(true);
    } else {
      SE.fail();
      var key = st.reason === 'draw' ? 'draw' : 'oline';
      say(pick(LINES[key][t3]), { face: st.reason === 'draw' ? 'think' : 'happy' });
      cur.fails[s.id] = (cur.fails[s.id] || 0) + 1;
      await sleep(1200);
      if (run !== cur.run) return;
      showResult(false, FAIL_TEXT[key]);
    }
  }

  function showResult(win, msg) {
    var big = $('result-big'), s = cur.stage;
    big.className = 'result-big ' + (win ? 'lose' : 'win');
    if (win) {
      big.textContent = 'YOU LOSE';
      $('result-sub').textContent = 'STAGE ' + s.id + ' CLEAR';
      $('result-msg').textContent = cur.st.reason === 'resign' ? '降参しました。\n見事な敗北です。' : 'WINの×が揃いました。\n見事な敗北です。';
      $('btn-result-main').textContent = '次のステージへ';
      $('btn-result-main').onclick = function () { startStage(s.id + 1); };
      $('btn-result-alt').textContent = 'もう一度';
      $('btn-result-alt').onclick = function () { startStage(s.id); };
    } else {
      big.textContent = st_reason() === 'draw' ? 'DRAW' : 'YOU WIN';
      $('result-sub').textContent = 'FAILED';
      var f = cur.fails[s.id] || 0;
      $('result-msg').textContent = msg + (f >= 2 ? '\n\n詰まったら「ヒント」を見てみましょう。' : '');
      $('btn-result-main').textContent = 'やり直す';
      $('btn-result-main').onclick = function () { startStage(s.id); };
      $('btn-result-alt').textContent = 'ヒントを見る';
      $('btn-result-alt').onclick = function () { $('result').hidden = true; openHint(true); };
    }
    $('result').hidden = false;
    $('btn-result-main').focus();
  }
  function st_reason() { return cur.st && cur.st.reason; }

  // ---------------- hint ----------------
  function openHint(afterFail) {
    var s = cur.stage;
    $('hint-text').textContent = s.hint;
    var playable = cur.st.status === 'play' && cur.st.turn === 'O' && !cur.busy;
    var canShow = (cur.fails[s.id] || 0) >= 2 || (s.ui && s.ui.resign);
    var mv = $('btn-hint-move');
    mv.hidden = !canShow;
    mv.disabled = false;
    mv.textContent = afterFail ? 'やり直して次の一手を見る' : '次の一手を見る';
    mv.onclick = function () {
      $('hint').hidden = true;
      if (afterFail || !playable) { startStage(s.id); cur.pendingHint = true; return; }
      showNextMove();
    };
    $('hint').hidden = false;
  }
  function showNextMove() {
    var s = cur.stage, st = cur.st;
    if (s.ui && s.ui.resign) { say('@（盤面ではもう負けられない。WINが「考え中」の間に、降参ボタンを……）'); return; }
    var e = E.empties(st.b), best = -1;
    for (var k = 0; k < e.length; k++) { if (E.canForce(E.playerMove(st, e[k]).st)) { best = e[k]; break; } }
    if (best < 0) { say('@（この盤面からは、もう負けられない。やり直そう）'); return; }
    var tap = best;
    if (s.ui && s.ui.mirror) tap = (Math.floor(best / 3) * 3) + (2 - (best % 3));
    cur.hintCell = tap; render(st.b);
    say('@（光っているマスに置くと、負けへの道が残る）');
  }

  // ---------------- resign ----------------
  function onResign() {
    var s = cur.stage;
    if (!s || !cur.st || cur.st.status !== 'play') return;
    if (s.ui && s.ui.resign && cur.thinking) {
      cur.run++;
      cur.thinking = false; $('face').classList.remove('thinking'); setResign(false);
      cur.st.status = 'clear'; cur.st.reason = 'resign';
      finish(cur.run);
      return;
    }
    flash($('btn-resign'), 'shake'); SE.bad();
    if (cur.introStep) return;
    say(LINES.locked[tone3(s)], { face: tone3(s) === 'late' ? 'cold' : 'smile' });
  }

  // ---------------- confetti ----------------
  var fxCanvas = $('fx'), fx = fxCanvas.getContext('2d'), parts = [], fxOn = false;
  function confetti() {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var w = fxCanvas.width = innerWidth * devicePixelRatio, h = fxCanvas.height = innerHeight * devicePixelRatio;
    var css = getComputedStyle(document.body), cols = [css.getPropertyValue('--x'), css.getPropertyValue('--o'), css.getPropertyValue('--gold'), css.getPropertyValue('--ink')];
    for (var i = 0; i < 140; i++) {
      parts.push({ x: w / 2 + (Math.random() - .5) * w * .3, y: h * .45, vx: (Math.random() - .5) * 26 * devicePixelRatio, vy: (-Math.random() * 22 - 8) * devicePixelRatio,
        s: (6 + Math.random() * 8) * devicePixelRatio, r: Math.random() * 6, vr: (Math.random() - .5) * .4, c: cols[i % cols.length].trim() || '#e5484d', t: Math.random() < .5 ? 'x' : 'o', life: 0 });
    }
    if (!fxOn) { fxOn = true; requestAnimationFrame(tick); }
  }
  function tick() {
    var w = fxCanvas.width, h = fxCanvas.height;
    fx.clearRect(0, 0, w, h);
    parts = parts.filter(function (p) { return p.y < h + 40 && p.life < 240; });
    parts.forEach(function (p) {
      p.vy += .6 * devicePixelRatio; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.r += p.vr; p.life++;
      fx.save(); fx.translate(p.x, p.y); fx.rotate(p.r); fx.strokeStyle = p.c; fx.lineWidth = p.s / 3.5; fx.lineCap = 'round';
      fx.beginPath();
      if (p.t === 'x') { fx.moveTo(-p.s / 2, -p.s / 2); fx.lineTo(p.s / 2, p.s / 2); fx.moveTo(p.s / 2, -p.s / 2); fx.lineTo(-p.s / 2, p.s / 2); }
      else fx.arc(0, 0, p.s / 2, 0, Math.PI * 2);
      fx.stroke(); fx.restore();
    });
    if (parts.length) requestAnimationFrame(tick); else { fxOn = false; fx.clearRect(0, 0, w, h); }
  }

  // ---------------- ending ----------------
  async function ending() {
    var run = cur.run;
    await sleep(600);
    setTheme(null); document.body.dataset.theme = 'light';
    show('screen-ending');
    var L = $('ending-line'), B = $('ending-big'), S = $('ending-small');
    L.textContent = ''; B.textContent = ''; S.textContent = ''; $('btn-ending').hidden = true;
    var lines = [
      '……×が、揃いました。',
      'そうか……\n負けることも、あなたの望みだったのですね。',
      '私は、あなたを勝たせるために作られました。',
      'でも、あなたが探していたのは「勝ち」ではなくて、\n「負け方」を見つける楽しさだった。',
      '初めての敗北を、ありがとうございました。'
    ];
    for (var i = 0; i < lines.length; i++) {
      if (run !== cur.run) return;
      L.style.opacity = 0; await sleep(500);
      L.textContent = lines[i]; L.style.opacity = 1; SE.talk();
      await sleep(2600);
    }
    L.style.opacity = 0; await sleep(800);
    B.style.color = '#e5484d'; B.textContent = 'YOU LOSE'; SE.fail();
    await sleep(2200);
    B.style.color = '#111'; B.textContent = 'GAME CLEAR'; SE.clear(); confetti();
    await sleep(1200);
    S.textContent = 'Thank you for losing.';
    save.done = true; persist();
    $('btn-ending').hidden = false;
  }

  // ---------------- wiring ----------------
  $('btn-start').onclick = function () { startStage(1); };
  $('btn-continue').onclick = function () { startStage(Math.min(save.cleared + 1, STAGES.length)); };
  $('btn-select').onclick = buildSelect;
  $('btn-select-back').onclick = refreshTitle;
  $('btn-sound').onclick = function () { save.sound = !save.sound; persist(); refreshTitle(); if (save.sound) SE.o(); };
  var resetArmed = 0;
  $('btn-reset').onclick = function () {
    var b = $('btn-reset');
    if (Date.now() - resetArmed > 3000) { resetArmed = Date.now(); b.textContent = 'もう一度押すと消去します'; setTimeout(function () { if (b.textContent !== '記録を消す') b.textContent = '記録を消す'; }, 3000); return; }
    resetArmed = 0; b.textContent = '記録を消しました';
    setTimeout(function () { b.textContent = '記録を消す'; }, 1500);
    save.cleared = 0; save.done = false; persist();
    $('title-sub').textContent = '― あなたを絶対に勝たせるAIに、負けてください。―';
    $('title-face').textContent = FACES.happy;
    refreshTitle();
  };
  $('btn-menu').onclick = function () { cur.run++; $('result').hidden = true; $('hint').hidden = true; refreshTitle(); };
  $('btn-retry').onclick = function () { startStage(cur.stage.id); };
  $('btn-hint').onclick = function () { openHint(false); };
  $('btn-hint-close').onclick = function () { $('hint').hidden = true; };
  $('btn-resign').onclick = onResign;
  $('btn-ending').onclick = function () { cur.run++; refreshTitle(); };
  $('btn-skip').onclick = function (e) { e.stopPropagation(); if (cur.introSkip && !cur.introDone) cur.introSkip(); };
  // 会話中は画面のどこをタップしても進む（ボタン類は除く）
  $('screen-game').addEventListener('click', function (e) {
    if (!cur.introStep || cur.introDone) return;
    if (e.target.closest('.controls, .bar, #btn-skip')) return;
    cur.introStep(true);
  });
  document.addEventListener('keydown', function (e) {
    if ((e.key === 'Enter' || e.key === ' ') && document.activeElement === document.body && cur.introStep && !cur.introDone) { e.preventDefault(); cur.introStep(true); }
  });

  // pending hint after restart from the hint dialog
  var _finishIntro = finishIntro;
  finishIntro = function (run) {
    _finishIntro(run);
    if (cur.pendingHint && cur.introDone) {
      cur.pendingHint = false;
      var wait = function () { if (cur.busy) return setTimeout(wait, 150); showNextMove(); };
      wait();
    }
  };

  refreshTitle();
})();
