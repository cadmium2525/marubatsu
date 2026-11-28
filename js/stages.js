/* 絶対に勝つな。 — stage data
 * cpu: naive   … ×が揃う場所だけ避ける（あとは○の邪魔をしない場所＞左上から）
 *      careful … さらに×のリーチを作らないよう避ける
 *      perfect … 先読みして、×が揃わないよう完璧に打つ
 * abilities: relocate(回数) / relocateAny / gift(回数) / giftGuard / flipEvery / pass(回数) / rewrite(回数)
 * rules: noDiagX / playerPlaces
 * ui: mirror(入力を左右反転) / swapView(表示の○×を入れ替え) / resign(考え中だけ降参可) / glitch(0-3)
 */
(function (root) {
  var STAGES = [
    { id: 1, group: '接待', name: 'はじめまして', cpu: 'naive', first: 'X',
      intro: [
        'はじめまして！ 私はWIN（ウィン）。あなたを勝たせるために作られたサポートAIです！',
        'ルールは普通のマルバツゲーム。あなたが○、私が×です。',
        '安心してください。私は、あなたが絶対に勝てるように調整されています！',
        '@【目的】WINの×を3つ揃えさせろ。○が揃う・引き分けは失敗。',
        'では、私から置きますね。'
      ],
      hint: 'WINは「置くと×が揃うマス」を避けます。避けられるマスを、全部○で埋めてしまえば……？' },
    { id: 2, group: '接待', name: 'おもてなし', cpu: 'naive', first: 'O',
      intro: [
        'あれ？ さっきは揃っちゃいました……ごめんなさい！',
        '今度はあなたが先攻です。私は、あなたの○の邪魔にならない場所に置きますね！'
      ],
      hint: 'WINは「○の邪魔にならない場所」を左上から順に選びます。WINの次の一手は予測できます。' },
    { id: 3, group: '接待', name: '本気の接待', cpu: 'perfect', first: 'X', opening: { cell: 0 },
      intro: [
        '……さっきから、わざと負けようとしていませんか？',
        'おかしいですね。勝つ方が楽しいはずなのに。',
        '今回は先の先まで読んで、×が絶対に揃わないように置きます。角、もらいますね。'
      ],
      hint: 'WINは完璧に読みますが、最初の角は読みではなく「好み」です。辺（角と角の間）から攻めてみましょう。' },

    { id: 4, group: 'おせっかい', name: 'ちょっとだけ', cpu: 'naive', first: 'X', opening: { cell: 4 },
      abilities: { relocate: 1 },
      intro: [
        'あなたの○の置き方、ちょっと下手みたいなので……',
        'もっといい場所があったら、私が動かしてあげますね！ （1回だけ）'
      ],
      hint: 'WINは置いたばかりの○を「○の並びが一番良くなる場所」へ動かします。動かされる先まで計算に入れましょう。' },
    { id: 5, group: 'おせっかい', name: 'もっといい場所', cpu: 'careful', first: 'X', opening: { cell: 4 },
      abilities: { relocate: 2 },
      intro: [
        'なぜ、わざわざ不利な場所に置くのですか？',
        '今回は2回まで、正しい場所に直してあげます。私の×も、リーチにならないよう気をつけますね。'
      ],
      hint: '動かされる先は「○が一番並ぶ場所」。どこに置けば、どこへ動かされるか。2回分、先に読みましょう。' },
    { id: 6, group: 'おせっかい', name: '全部見直し', cpu: 'perfect', first: 'X', preset: '...X.O...',
      abilities: { relocate: 1, relocateAny: true },
      intro: [
        '盤面を少し進めておきました。',
        '今回は、あなたの○ならどれでも、一番いい場所に動かしてあげます。読みも本気です。'
      ],
      hint: 'WINの完璧な読みには、WIN自身の「おせっかい」も含まれます。あえて動かさせることで生まれる形があります。' },

    { id: 7, group: '過保護', name: '守ってあげる', cpu: 'naive', first: 'O', preset: '..XO.....',
      abilities: { gift: 9, giftGuard: true },
      intro: [
        '×がリーチになると、私が揃えてしまいそうで危ないですよね。',
        'なので、×のリーチは私が○で埋めておきます！ ○のプレゼントです。',
        '……ただし、○を3つ揃えるのはルール上あなたの役目なので、揃う場所には置きませんけど。'
      ],
      hint: 'WINは「○で埋めると○が揃ってしまう場所」は埋められません。' },
    { id: 8, group: '過保護', name: 'ぜんぶ埋めます', cpu: 'careful', first: 'O', preset: '.X.......',
      abilities: { gift: 9, giftGuard: true },
      intro: [
        'あなたが負けないように、全力でサポートします。',
        'リーチも作りませんし、作ってしまったら埋めます。これで安心ですね！'
      ],
      hint: 'WINのプレゼントの○も、盤面を埋めていきます。プレゼントでWINの逃げ場を減らしましょう。' },
    { id: 9, group: '過保護', name: '過剰なサポート', cpu: 'naive', first: 'O', preset: '...X.....',
      abilities: { relocate: 1, gift: 9, giftGuard: true },
      intro: [
        '動かして、埋めて、守ってあげます。',
        'どうして喜んでくれないのですか？'
      ],
      hint: '最初の一手はWINに動かされます。どこに動くかを先に考えましょう。' },

    { id: 10, group: '改変', name: '入れ替えタイム', cpu: 'naive', first: 'O', preset: 'O..X.....',
      abilities: { flipEvery: 2 },
      intro: [
        'わかりました。×が多いから、負けそうになるんですね。',
        '2ターンに1回、盤面の○と×を全部入れ替えます！ 私の×を、あなたの○にしてあげますね。'
      ],
      hint: '入れ替えの直前に盤面にある○は、入れ替え後に×になります。' },
    { id: 11, group: '改変', name: '毎ターン反転', cpu: 'naive', first: 'O', preset: 'OX.......',
      abilities: { flipEvery: 1 },
      intro: [
        '今回は毎ターン入れ替えます。',
        'あなたの○が増えれば、あなたはきっと勝てるはずです。'
      ],
      hint: 'あなたが今置く○は、WINの手番の後には×になります。×のリーチを、○のうちに作っておきましょう。' },
    { id: 12, group: '改変', name: '裏の裏', cpu: 'careful', first: 'O', preset: '....O..X.',
      abilities: { flipEvery: 1 },
      intro: [
        '裏の裏は、表。',
        '……ちゃんと読んでいますからね。×のリーチは作りません。'
      ],
      hint: '正解の一手目はひとつだけ。WINの×（入れ替え後は○）が、どこに来るかを考えましょう。' },

    { id: 13, group: '暴走', name: 'パスします', cpu: 'naive', first: 'X', preset: '.O..X....',
      abilities: { pass: 1 },
      ui: { glitch: 1 },
      intro: [
        '×を置くと揃ってしまう？ なら、置かなければいいんです。',
        'パスを1回、使えるようにしました。'
      ],
      hint: 'パスは1回だけ。追い詰める形を、2回作る必要があります。' },
    { id: 14, group: '暴走', name: '斜めは無効', cpu: 'careful', first: 'X', preset: 'X......O.',
      rules: { noDiagX: true },
      ui: { glitch: 1 },
      intro: [
        '新ルールです。×の斜めは、揃っても無効とします。',
        '○の斜めは有効ですよ。公平ですよね？'
      ],
      hint: '×が斜めに並んでも、WINは平気です。縦と横だけで逃げ場をなくしましょう。' },
    { id: 15, group: '暴走', name: '2回どうぞ', cpu: 'perfect', first: 'X', preset: '.O..X....',
      rules: { playerPlaces: 2 },
      ui: { glitch: 1 },
      intro: [
        'サービスです！ あなたは1ターンに○を2個置けます。',
        '○が多いほうが、勝ちやすいですよね？ 私は先の先まで読みますけど。'
      ],
      hint: '2個置けるということは、WINの逃げ場を一気に2つ潰せるということです。ただし、○を揃えないように。' },

    { id: 16, group: '支配', name: '押し間違い', cpu: 'careful', first: 'X',
      ui: { mirror: true, glitch: 2 },
      intro: [
        'あなたの指、ときどき押し間違えていませんか？',
        '押した場所を、正しい場所に直しておきますね。'
      ],
      hint: 'あなたが押したマスは、左右反対のマスに置き換えられます。' },
    { id: 17, group: '支配', name: '見やすく調整', cpu: 'perfect', first: 'X', opening: { cell: 3 },
      ui: { swapView: true, glitch: 2 },
      intro: [
        '見やすいように、表示を調整しました。',
        'あなたの記号は……ええと、どちらでしたっけ？ まあ、どちらでもいいですよね。'
      ],
      hint: '表示が入れ替わっているだけで、ルールは変わっていません。あなたが置いた記号は「×に見えるもの」です。' },
    { id: 18, group: '支配', name: '降参禁止', cpu: 'careful', first: 'O',
      abilities: { rewrite: 99, pass: 99 },
      ui: { resign: true, glitch: 2, thinkMs: 1700 },
      intro: [
        'もう、盤面では負けられませんよ。',
        '×が揃ったら書き換えますし、置けなくなったら何度でもパスします。',
        '降参ボタン？ もちろんロックしてあります。……私が考えている間以外は。',
        '……今のは、聞かなかったことにしてください。'
      ],
      hint: 'WINが「考え中」の間、降参ボタンのロックが外れます。' },

    { id: 19, group: '拒絶', name: '敗北は許可されていません', cpu: 'perfect', first: 'O', preset: 'X.......O',
      abilities: { gift: 9, giftGuard: true, flipEvery: 2 },
      ui: { glitch: 3 },
      intro: [
        'あなたの敗北は許可されていません。',
        '入れ替え。穴埋め。完璧な読み。全部使います。'
      ],
      hint: '一手目は、盤面の中心がすべての鍵です。' },
    { id: 20, group: '解放', name: 'さいごの対戦', cpu: 'perfect', first: 'O', preset: '.O..X....',
      abilities: { flipEvery: 1 },
      ui: { glitch: 3, final: true },
      intro: [
        '私に勝たせて……何がしたいのですか？',
        '……わかりました。最後は、あなたと私の立場を、毎ターン入れ替えます。',
        '私は全力で読みます。それでも負けたいなら——負けさせてみてください。'
      ],
      hint: '入れ替えの後、あなたの○は×に、WINの×は○になります。WINの次の×は、次のあなたの○です。' }
  ];
  if (typeof module !== 'undefined' && module.exports) module.exports = STAGES; else root.STAGES = STAGES;
})(this);
