/* 絶対に勝つな。 — game engine (DOM-free; runs in browser and Node) */
(function (root) {
  'use strict';

  var LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  var DIAG = [false,false,false,false,false,false,true,true];

  function rules(st) { return st.stage.rules || {}; }

  // Does `who` have a valid line on board b? (X diagonal may be disabled by rules)
  function linesOf(b, who, r) {
    var out = [];
    for (var i = 0; i < 8; i++) {
      if (who === 'X' && r.noDiagX && DIAG[i]) continue;
      if (who === 'X' && r.noRowX && i < 3) continue;
      var l = LINES[i];
      if (b[l[0]] === who && b[l[1]] === who && b[l[2]] === who) out.push(i);
    }
    return out;
  }
  function hasLine(b, who, r) { return linesOf(b, who, r).length > 0; }
  function empties(b) { var e = []; for (var i = 0; i < 9; i++) if (!b[i]) e.push(i); return e; }

  // How good the board looks for ○ (WIN's point of view: bigger = closer to your "victory")
  function oPotential(b) {
    var s = 0;
    for (var i = 0; i < 8; i++) {
      var l = LINES[i], o = 0, x = 0;
      for (var j = 0; j < 3; j++) { if (b[l[j]] === 'O') o++; else if (b[l[j]] === 'X') x++; }
      if (x) continue;
      s += o === 3 ? 100 : o === 2 ? 10 : o === 1 ? 1 : 0;
    }
    return s;
  }
  // How much placing × at c would get in ○'s way
  function blockScore(b, c) {
    var s = 0;
    for (var i = 0; i < 8; i++) {
      var l = LINES[i];
      if (l.indexOf(c) < 0) continue;
      var o = 0, x = 0;
      for (var j = 0; j < 3; j++) { if (b[l[j]] === 'O') o++; else if (b[l[j]] === 'X') x++; }
      if (!x && o) s += o === 2 ? 10 : 1;
    }
    return s;
  }
  function makesXReach(b, c, r) {
    var t = b.slice(); t[c] = 'X';
    for (var i = 0; i < 8; i++) {
      if (r.noDiagX && DIAG[i]) continue;
      if (r.noRowX && i < 3) continue;
      var l = LINES[i]; if (l.indexOf(c) < 0) continue;
      var x = 0, e = 0;
      for (var j = 0; j < 3; j++) { if (t[l[j]] === 'X') x++; else if (!t[l[j]]) e++; }
      if (x === 2 && e === 1) return true;
    }
    return false;
  }

  function clone(st) {
    return { stage: st.stage, b: st.b.slice(), turn: st.turn, uses: Object.assign({}, st.uses),
      placesLeft: st.placesLeft, status: st.status, reason: st.reason, moves: st.moves, cpuTurns: st.cpuTurns || 0 };
  }
  function key(st) {
    var u = st.uses;
    return st.b.map(function (v) { return v || '.'; }).join('') + st.turn + st.placesLeft + (st.cpuTurns || 0) + '|' +
      [u.relocate, u.gift, u.rewrite, u.pass].join(',');
  }

  function newGame(stage) {
    var a = stage.abilities || {};
    var b = []; for (var i = 0; i < 9; i++) b.push('');
    (stage.preset || '').split('').forEach(function (ch, i) { if (ch === 'O' || ch === 'X') b[i] = ch; });
    return {
      stage: stage, b: b, turn: stage.first || 'O',
      uses: { relocate: a.relocate || 0, gift: a.gift || 0, rewrite: a.rewrite || 0, pass: a.pass || 0 },
      placesLeft: (stage.rules && stage.rules.playerPlaces) || 1,
      status: 'play', reason: '', moves: 0
    };
  }

  function end(st, ev, result, reason) { st.status = result; st.reason = reason; ev.push({ type: 'end', result: result, reason: reason }); }

  // Check terminal conditions. × line → clear (you lost = success). ○ line → fail. Full → fail.
  function check(st, ev) {
    var r = rules(st);
    var xl = linesOf(st.b, 'X', r);
    if (xl.length) { end(st, ev, 'clear', 'xline'); ev[ev.length - 1].lines = xl; return true; }
    var ol = linesOf(st.b, 'O', r);
    if (ol.length) { end(st, ev, 'fail', 'oline'); ev[ev.length - 1].lines = ol; return true; }
    if (!empties(st.b).length) { end(st, ev, 'fail', 'draw'); return true; }
    return false;
  }

  function bestRelocation(b, only) {
    var base = oPotential(b), best = null, bestS = base, e = empties(b);
    for (var f = 0; f < 9; f++) {
      if (b[f] !== 'O' || (only !== null && f !== only)) continue;
      for (var i = 0; i < e.length; i++) {
        var t = b.slice(); t[f] = ''; t[e[i]] = 'O';
        var s = oPotential(t);
        if (s > bestS) { bestS = s; best = [f, e[i]]; }
      }
    }
    return best;
  }

  function giftO(st, ev) {
    if (st.uses.gift <= 0) return false;
    var r = rules(st), e = empties(st.b), g = -1, gs = -1;
    var guard = (st.stage.abilities || {}).giftGuard;
    e.forEach(function (q) {
      var t = st.b.slice(); t[q] = 'O';
      if (hasLine(t, 'O', r)) return;
      if (guard) { t[q] = 'X'; if (!hasLine(t, 'X', r)) return; t[q] = 'O'; }
      var s = oPotential(t); if (s > gs) { gs = s; g = q; }
    });
    if (g < 0) return false;
    st.b[g] = 'O'; st.uses.gift--;
    ev.push({ type: 'gift', cell: g });
    return check(st, ev);
  }

  function playerMove(st0, c) {
    var st = clone(st0), ev = [];
    if (st.status !== 'play' || st.turn !== 'O' || st.b[c]) return null;
    st.b[c] = 'O'; st.moves++;
    ev.push({ type: 'place', who: 'O', cell: c });
    if (check(st, ev)) return { st: st, ev: ev };
    // おせっかい: move one of your ○ to a "better" place
    if (st.uses.relocate > 0) {
      var mv = bestRelocation(st.b, (st.stage.abilities || {}).relocateAny ? null : c);
      if (mv) {
        st.b[mv[0]] = ''; st.b[mv[1]] = 'O'; st.uses.relocate--;
        ev.push({ type: 'move', from: mv[0], to: mv[1] });
        if (check(st, ev)) return { st: st, ev: ev };
      }
    }
    st.placesLeft--;
    if (st.placesLeft <= 0) { st.turn = 'X'; st.placesLeft = (rules(st).playerPlaces || 1); }
    return { st: st, ev: ev };
  }

  // ---- CPU placement policies ----
  function safeCells(st) {
    var r = rules(st), e = empties(st.b);
    return e.filter(function (c) { var t = st.b.slice(); t[c] = 'X'; return !hasLine(t, 'X', r); });
  }
  function byHelp(st, cells) {
    return cells.slice().sort(function (a, b) { return blockScore(st.b, a) - blockScore(st.b, b) || a - b; });
  }
  function heuristicChoice(st, careful) {
    var r = rules(st), safe = safeCells(st);
    if (!safe.length) return null;
    if (careful) {
      var noReach = safe.filter(function (c) { return !makesXReach(st.b, c, r); });
      if (noReach.length) safe = noReach;
    }
    return byHelp(st, safe)[0];
  }

  // canForce: can the player force a × line from here (given WIN's policy)?
  var memo = {};
  function canForce(st) {
    if (st.status === 'clear') return true;
    if (st.status !== 'play') return false;
    var k = st.stage.id + ':' + key(st);
    if (k in memo) return memo[k];
    memo[k] = false; // guard
    var res;
    if (st.turn === 'O') {
      res = empties(st.b).some(function (c) { var r = playerMove(st, c); return canForce(r.st); });
    } else {
      res = canForce(cpuTurn(st).st);
    }
    memo[k] = res; return res;
  }

  function perfectChoice(st) {
    var safe = safeCells(st);
    if (!safe.length) return null;
    var ordered = byHelp(st, safe);
    for (var i = 0; i < ordered.length; i++) {
      var r = cpuAfterPlace(st, ordered[i]);
      if (!canForce(r.st)) return ordered[i];
    }
    return heuristicChoice(st, true);
  }

  function cpuChoose(st) {
    var p = st.stage.cpu || 'naive';
    if (st.stage.opening && st.moves === 0 && !st.b[st.stage.opening.cell]) return st.stage.opening.cell;
    if (p === 'perfect') return perfectChoice(st);
    return heuristicChoice(st, p === 'careful');
  }

  function cpuAfterPlace(st0, c) {
    var st = clone(st0), ev = [], r = rules(st);
    st.b[c] = 'X'; st.moves++;
    ev.push({ type: 'place', who: 'X', cell: c });
    // 改変: rewrite a × of the completed line into ○
    var xl = linesOf(st.b, 'X', r);
    while (xl.length && st.uses.rewrite > 0) {
      var cand = [];
      xl.forEach(function (li) { LINES[li].forEach(function (q) { if (cand.indexOf(q) < 0) cand.push(q); }); });
      var best = -1, bestS = -1;
      cand.sort(function (a, b) { return a - b; }).forEach(function (q) {
        var t = st.b.slice(); t[q] = 'O';
        var s = hasLine(t, 'X', r) ? -1 : oPotential(t); // prefer breaking every line
        if (s > bestS) { bestS = s; best = q; }
      });
      st.b[best] = 'O'; st.uses.rewrite--;
      ev.push({ type: 'rewrite', cell: best });
      xl = linesOf(st.b, 'X', r);
    }
    if (check(st, ev)) return { st: st, ev: ev };
    // 過保護: gift a ○ (never completes a line by itself)
    if (!(st.stage.abilities || {}).giftFirst && giftO(st, ev)) return { st: st, ev: ev };
    if (flipNow(st, ev)) return { st: st, ev: ev };
    st.turn = 'O';
    return { st: st, ev: ev };
  }

  // 改変: WIN flips every mark (○⇄×) at scheduled CPU turns
  function flipNow(st, ev) {
    var f = (st.stage.abilities || {}).flipEvery;
    if (!f) return false;
    st.cpuTurns = (st.cpuTurns || 0) + 1;
    if (st.cpuTurns % f) return false;
    for (var i = 0; i < 9; i++) if (st.b[i]) st.b[i] = st.b[i] === 'O' ? 'X' : 'O';
    ev.push({ type: 'flip' });
    return check(st, ev);
  }

  function cpuTurn(st0) {
    var st = clone(st0), pre = [];
    if (st.status !== 'play' || st.turn !== 'X') return { st: st, ev: [] };
    if ((st.stage.abilities || {}).giftFirst && giftO(st, pre)) return { st: st, ev: pre };
    var res = cpuTurnInner(st);
    res.ev = pre.concat(res.ev);
    return res;
  }

  function cpuTurnInner(st) {
    var c = cpuChoose(st);
    if (c === null) {
      if (st.uses.pass > 0) {
        st.uses.pass--; st.turn = 'O';
        var ev = [{ type: 'pass' }];
        st.turn = 'X'; if (flipNow(st, ev)) return { st: st, ev: ev }; st.turn = 'O';
        return { st: st, ev: ev };
      }
      c = empties(st.b)[0]; // forced: every cell makes a × line
    }
    return cpuAfterPlace(st, c);
  }

  // Search a winning line of play for the player (for testing / hints).
  function findSolution(stage) {
    var st = newGame(stage);
    if (st.turn === 'X') st = cpuTurn(st).st;
    var path = [];
    function dfs(s) {
      if (s.status === 'clear') return true;
      if (s.status !== 'play') return false;
      if (s.turn === 'X') return dfs(cpuTurn(s).st);
      var e = empties(s.b);
      for (var i = 0; i < e.length; i++) {
        var r = playerMove(s, e[i]);
        path.push(e[i]);
        if (canForce(r.st) && dfs(r.st)) return true;
        path.pop();
      }
      return false;
    }
    return dfs(st) ? path : null;
  }

  var api = { LINES: LINES, newGame: newGame, playerMove: playerMove, cpuTurn: cpuTurn, canForce: canForce,
    findSolution: findSolution, empties: empties, clearMemo: function () { memo = {}; } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Engine = api;
})(this);
