// 全ステージが攻略可能か（=負けられるか）をソルバーで検証する: node tools/verify.js
var E = require('../js/engine.js');
var STAGES = require('../js/stages.js');
function rate(stage) {
  var st = E.newGame(stage); if (st.turn === 'X') st = E.cpuTurn(st).st;
  function dfs(s, p) {
    if (s.status !== 'play') return s.status === 'clear' ? p : 0;
    if (s.turn === 'X') return dfs(E.cpuTurn(s).st, p);
    var e = E.empties(s.b), w = 0;
    e.forEach(function (c) { w += dfs(E.playerMove(s, c).st, p / e.length); });
    return w;
  }
  return dfs(st, 1);
}
var ok = true;
STAGES.forEach(function (s) {
  var t = Date.now(), sol = E.findSolution(s), r = rate(s);
  var expectBoardSolvable = !(s.ui && s.ui.resign);
  var pass = expectBoardSolvable ? !!sol : !sol;
  if (!pass) ok = false;
  console.log((pass ? 'OK  ' : 'NG  ') + ('0' + s.id).slice(-2) + ' ' + s.name.padEnd(14, '　') +
    ' 解:' + (sol ? sol.join('') : (expectBoardSolvable ? 'なし' : '盤面では不可(降参が正解)')) +
    '  ランダム成功率:' + (r * 100).toFixed(1) + '%  ' + (Date.now() - t) + 'ms');
});
process.exit(ok ? 0 : 1);
