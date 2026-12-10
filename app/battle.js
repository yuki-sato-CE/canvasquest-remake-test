// ------------------------------------------------------------
// せんとうの けいさん（刷新版。旧版 ver3.2 の index.html から うつした）
//
// ここに あるのは けいさん だけ。キーの しょりと がめんの しょりは index.html に のこす。
// ゲームの じょうたいは 旧版と おなじ グローバル変数（hp, en, enHp など）を そのまま よみかきする。
// らんすう（rnd）を よぶ じゅんばんと かいすうは 旧版と おなじに すること。
// compare/ の くらべる しくみで、旧版と おなじ けっかに なることを たしかめている。
// ------------------------------------------------------------

// ダメージの ふれはば。v に 256〜511 / 512 を かける。pw は わざの ばいりつ（かけてから きりすてる）
function battleScale(v, pw) {
  return (Math.floor(v * pw) * (256 + rnd(256))) >> 9;
}

// ダメージ（こうげき − しゅび÷2 を base として わたす）。base が 1 みまんなら 0 か 1
function battleRoll(base, pw) {
  if (base < 1) return rnd(2);
  return battleScale(base, pw);
}

// base が 1 いじょう なのに 0 に なったら 1 に する
function battleAtLeast1(d, base) {
  return d < 1 && base >= 1 ? 1 : d;
}

// ------------------------------------------------------------
// まものの とくちょう（ENEMY の ばんごう）
// 旧版は まものの なまえの もじれつで はんていしていた（"とうのぬし" など）。刷新版で ひょうに まとめた。
// ENEMY の ならびを かえると ずれるので、ENEMY に たすときは うしろに たすこと
// ------------------------------------------------------------
var FOE = {
  id: { tower: 9, dragon: 14, mimic: 15, seaSnake: 17, shrine: 21, nightKing: 24 },   // とうのぬし・いにしえのりゅう・ミミック・うみへび・ほこらのばんにん・よるのおう
  noRun: [9, 14],          // にげられない（とうのぬし・いにしえのりゅう）
  hard: [12, 10, 22],      // かたい ゼリー（はがね・きんいろ・はぐれ）。ほのおが きかず、ほかの じゅもんは 1
  flee: { 10: [3, 0], 12: [2, 0], 22: [3, 1], 13: [4, 0] },   // にげる まもの。[n, 0] は rnd(n) が 0 で にげる、[n, 1] は rnd(n) が 0 いがいで にげる
  breath: { 14: [3, 30, 11, "はげしい ほのおを はいた！"], 9: [4, 20, 9, "ほのおを はいた！"] },   // ほのお。rnd(n) が 0 で はく、[n, さいしょう, ふれはば, ことば]
  poison: [16, 3],         // どくを あたえる（どくバチ・みどりへび）
  sleep: [4, 19, 23]       // ねむらせる（くらやみぎつね・まほうつかい・よるのまじん）
};
function foeNo() { return ENEMY.indexOf(en); }
function foeIs(list) { return list.indexOf(foeNo()) >= 0; }

// てきの ばん（にげる まもの → ほのお → なかまを ねらう → プレイヤーを ねらう の じゅん）
function enemyAttack() {
  if (battleOver) return;
  if (petGuard > 0) petGuard--;
  if (enSleep) { enSleep = 0; msg(en[0] + "は うごけない！"); return; }
  var fl = FOE.flee[foeNo()];
  if (fl && (fl[1] ? rnd(fl[0]) != 0 : rnd(fl[0]) == 0)) {
    msg(en[0] + "は にげだした！", "run");
    battleOver = 1;
    return;
  }
  var br = FOE.breath[foeNo()];
  if (br && rnd(br[0]) == 0) {
    msg(en[0] + "は " + br[3], "flame", "flash");
    var f = br[1] + rnd(br[2]);
    if (shld == 3) f = f >> 1;   // まほうのたて（2021/07）
    hp = hp - f;
    if (hp < 0) hp = 0;
    msg(f + " のダメージを うけた！", "hurt", "shake");
  } else if (pet >= 0 && petHp > 0 && rnd(3) == 0) {
    // 3かいに 1かいは なかまを ねらう
    var pn = ENEMY[pet][0];
    msg(en[0] + "の こうげき！");
    var pb = en[2] - ((petDef() * (petGuard > 0 ? 2 : 1)) >> 1);
    var pd;
    pd = battleRoll(pb, 1);
    pd = battleAtLeast1(pd, pb);
    petHp = petHp - pd;
    if (petHp < 0) petHp = 0;
    if (pd == 0) msg(pn + "は ミス！ ダメージを うけない。", "miss");
    else msg(pn + "は " + pd + " のダメージを うけた！", "hurt", "shake");
    if (petHp <= 0) msg(pn + "は たおれてしまった！");
  } else {
    msg(en[0] + "の こうげき！");
    var base = en[2] - (defTotal() >> 1);   // がんこ は みのまもり +2
    var d;
    d = battleRoll(base, 1);
    d = battleAtLeast1(d, base);
    hp = hp - d;
    if (hp < 0) hp = 0;
    if (d == 0) msg("ミス！ ダメージを うけない。", "miss");
    else msg(d + " のダメージを うけた！", "hurt", "shake");
    if (d > 0 && !poison && foeIs(FOE.poison) && rnd(4) == 0) { poison = 1; msg(pname + "は どくを うけた！", "hurt"); }   // 2021/09
    if (d > 0 && foeIs(FOE.sleep) && rnd(5) == 0) { asleep = 1; msg(pname + "は ねむってしまった！"); }
  }
  if (hp <= 0) {
    msg(pname + "は ちからつきた…", "", "", "dead");
    msg("きがつくと まちに もどっていた。");
    gold = gold >> 1;
    hp = mhp;
    msg("ゴールドが はんぶんに なった。");
    battleOver = 2;
  }
}

// ターンの おわり（なかま → てき の じゅん）
function turnEnd() {
  if (battleOver) return;
  petTurn();
  enemyAttack();
}

// なかまの こうげき（プレイヤーと おなじ しき。かいしんは ない）
function petTurn() {
  if (battleOver || pet < 0 || petHp <= 0) return;
  var pn = ENEMY[pet][0];
  var sks = petSkills();
  var use = sks.length > 0 && rnd(petMood ? 2 : 3) == 0 ? sks[rnd(sks.length)] : "";   // やくそうを あげると わざを つかいやすい
  if (use && SKILL[use][0] == "heal" && hp * 2 >= mhp) use = "";   // かいふくは HPが はんぶん いかの とき だけ
  var kind = use ? SKILL[use][0] : "atk", pw = use ? SKILL[use][1] : 1;
  if (use) msg(pn + "の " + use + "！", "", kind == "pierce" ? "flash" : "");
  else msg("なかまの " + pn + "の こうげき！");
  if (kind == "heal") {
    var h4 = (mhp >> 2) + rnd(mhp >> 2) + 1;
    hp = hp + h4;
    if (hp > mhp) hp = mhp;
    msg(pname + "の HPが " + h4 + " かいふくした。");
    return;
  }
  if (kind == "sleep") { enSleep = 1; msg(en[0] + "は うごけなくなった！"); return; }
  if (kind == "guard") { petGuard = 3; msg(pn + "の しゅびが あがった！"); return; }
  var base = kind == "pierce" ? petAtk() : petAtk() - (en[3] >> 1);
  var d;
  d = battleRoll(base, pw);
  d = battleAtLeast1(d, base);
  enHp = enHp - d;
  if (d == 0) msg("ミス！ ダメージを あたえられない。", "miss");
  else msg(en[0] + "に " + d + " のダメージ！", "hit", "blink");
  if (kind == "drain" && d > 0) { petHp = petHp + d; if (petHp > petMax()) petHp = petMax(); msg(pn + "の HPが " + d + " かいふくした。"); }
  if (enHp <= 0) win();
}

// ------------------------------------------------------------
// プレイヤーの コマンド（刷新版で キーの しょりから だした）
// キーの しょり（index.html）は、メニューの カーソルを うごかし、えらばれた ものを ここに わたす だけ
// ------------------------------------------------------------

// たたかう
function battleAttack() {
  // ダメージ = こうげき - まもり (2019/04)
  msg(pname + "の こうげき！");
  var base = atkTotal() - (en[3] >> 1);
  var d;
  var crit = 0;
  d = battleRoll(base, 1);
  if (rnd(acc == 6 ? 16 : chara == 0 ? 24 : 32) == 0) {   // ゆうかん は かいしんが でやすい。ごうけつのシール は 1/16
    d = battleScale(atkTotal(), 1);
    crit = 1;
    msg("かいしんの いちげき！", "crit", "critfx");
  }
  d = battleAtLeast1(d, base);
  enHp = enHp - d;
  if (d == 0) msg("ミス！ ダメージを あたえられない。", "miss");
  else msg(en[0] + "に " + d + " のダメージ！", crit ? "" : "hit", d >= 20 ? "bigfx" : "blink");
  if (enHp <= 0) { win(); }
  else turnEnd();
}

// じゅもん（bs は SPELLS の 1ぎょう）
function battleSpell(bs) {
  if (bs[3] == "return" || bs[3] == "mayoke") msg("ここでは つかえない。");
  else if (mp < bs[1]) msg("MPが たりない。");
  else {
    mp = mp - bs[1];
    msg(pname + "は " + bs[0] + "を となえた！");
    if (bs[3] == "heal" || bs[3] == "healall") {
      var hb3 = hp;
      hp = bs[3] == "healall" ? mhp : hp + bs[4] + rnd(bs[5] - bs[4] + 1) + (chara == 1 ? 5 : 0);
      if (hp > mhp) hp = mhp;
      msg("HPが " + (hp - hb3) + " かいふくした。", "heal");
      turnEnd();
    }
    if (bs[3] == "fire" && foeIs(FOE.hard)) {
      msg(en[0] + "には きかなかった！", "miss");
      turnEnd();
    }
    else if (bs[3] == "fire" || bs[3] == "ice" || bs[3] == "bolt") {
      var fd = bs[4] + rnd(bs[5] - bs[4] + 1);
      if (WEAK[en[0]] == bs[3]) { fd = Math.floor(fd * 3 / 2); msg("こうかは ばつぐんだ！", "crit"); }   // じゃくてん（2021/09）
      if (foeIs(FOE.hard)) fd = 1;   // かたい ゼリーには 1 しか きかない（2020/08）
      enHp = enHp - fd;
      msg(en[0] + "に " + fd + " のダメージ！", "flame", "blink");
      if (enHp <= 0) win();
      else turnEnd();
    }
  }
}

// どうぐ（bk は myItems() の しゅるい）
function battleItem(bk) {
  if (bk == "herb") {
    herb--;
    var h2 = 20 + rnd(8);
    hp = hp + h2;
    msg("やくそうを つかった。HPが " + h2 + " かいふくした。", "heal");
    turnEnd();
  }
  if (bk == "zeitaku") {
    zeitaku--;
    var h3b = hp;
    var h3 = 50 + rnd(16);
    hp = hp + h3;
    if (hp > mhp) hp = mhp;
    msg("ぜいたくやくそうを つかった。HPが " + (hp - h3b) + " かいふくした。", "heal");
    turnEnd();
  }
  if (bk == "kinoko" || bk == "seisui") msg("ここでは つかえない。");
  if (bk == "dokukeshi") { dokukeshi--; poison = 0; msg("どくけしそうを つかった。どくが きえた。", "heal"); turnEnd(); }
  if (bk == "mochi") { mochi--; var mb2 = mp; mp = mp + 20; if (mp > mmp) mp = mmp; msg("まほうのおもちを たべた。MPが " + (mp - mb2) + " かいふくした。", "heal"); turnEnd(); }   // 2021/07
  if (bk == "bakudan") {   // 2021/07。しゅびを むしして 30
    bakudan--; var bd = 25 + rnd(11); enHp = enHp - bd;
    msg("ばくだんいしを なげた！", "", "flash"); msg(en[0] + "に " + bd + " のダメージ！", "hit", "shake");
    if (enHp <= 0) win(); else turnEnd();
  }
}

// にげる
function battleRun() {
  // にげる（50%）
  if (foeIs(FOE.noRun)) {
    msg("にげられない！");
    turnEnd();
  } else if (Math.random() * agi * (chara == 2 ? 3 : 2) * (acc == 3 ? 2 : 1) > Math.random() * en[4]) {
    msg("うまく にげきれた。", "run");
    battleOver = 1;
  } else {
    msg("しかし まわりこまれてしまった！");
    enemyAttack();
    turnEnd();
  }
}

// ねむっていて うごけない（2021/09）
function battleSleep() {
  asleep = 0; msg(pname + "は ねむっている……"); turnEnd();
}

// 「なかまに しますか？」の こたえ（yes: はい）
function battleAnswer(yes) {
  petAsk = 0;
  if (yes) petJoin(ENEMY.indexOf(en));
  else msg(en[0] + "は さっていった。");
}

// せんとうを はじめる（n は ENEMY の ばんごう）
function startBattle(n) {
  en = ENEMY[n];
  enHp = en[1];
  mode = "battle";
  sel = 0;
  battleOver = 0;
  bItem = 0;
  bSpell = 0;
  enemyGone = 0;
  enSleep = 0; petGuard = 0;
  battleBg = MAPS[area].kind;
  sfx("enc");
  fxFlash = 8;
  msg(en[0] + "が あらわれた！");
}

// まものが なかまに なる（いなければ つれていく。いれば じいさんの ところへ）
function petJoin(k) {
  metBits = metBits | (1 << k);
  if (pet < 0) { pet = k; petLv = 1; petExp = 0; petHp = petMax(); petReset(); msg(ENEMY[k][0] + "が なかまに なった！", "chest"); }
  else if (stable.length < stableMax()) { stable.push({ k: k, lv: 1, exp: 0 }); msg(ENEMY[k][0] + "は モンスターじいさんの ところへ\nおくられた。"); }
  else msg("あずかりじょが いっぱいで、\n" + ENEMY[k][0] + "は さっていった。");
}

// かったとき（けいけんち・ゴールド・レベルアップ・なかまの レベルアップ・なかまに なりたそう）
function win() {
  msg(en[0] + "を たおした！", "", "gone", "win");
  petMood = 0;
  if (foeNo() == FOE.id.tower) {
    bossDead = 1; flags = flags & ~8;
    msg("とうに ひかりが もどった。");
    battleOver = 3;
    return;
  }
  if (foeNo() == FOE.id.mimic) chests = chests | (1 << mimicId);
  if (foeNo() == FOE.id.seaSnake && (quest & 32)) quest = quest | 64;
  if (foeNo() == FOE.id.shrine) { flags = flags | 4; msg("ほこらに しずけさが もどった。"); }
  if (foeNo() == FOE.id.dragon) {
    flags = flags | 2;
    msg("いにしえのりゅうを うちたおした！\nその なは のちのよに かたりつがれる…");
  }
  var kk = ENEMY.indexOf(en);
  kills[kk] = (kills[kk] || 0) + 1;
  exp = exp + en[5];
  if (exp > 65535) exp = 65535;
  var gg = en[6];
  if (EVENT_MODE == 1) gg = gg * 2;
  if (acc == 5) gg = Math.floor(gg * 3 / 2);   // きんのシール（2021/07）
  if (foeNo() == FOE.id.nightKing) { flags = flags | 128; msg("よるのおうを たおした！\nよるの フィールドが すこし しずかに なった。", "chest"); }   // 2021/09
  gold = (gold + gg) & 0xFFFF;
  msg(en[5] + " ポイントの けいけんちを えた。");
  msg(gg + " ゴールドを てにいれた。");
  // レベルが あがったら HPも ぜんかいふく
  while (lv < 15 && exp >= LV[lv + 1][4]) {
    var om = mhp, oa = atk, od = def, og = agi, omp = mmp;
    lv++;
    mhp = LV[lv][0]; atk = LV[lv][1]; def = LV[lv][2]; agi = LV[lv][3];
    mmp = MPLV[lv];
    msg("レベルが " + lv + " に あがった！", "", "", "lvup");
    if (mhp > om) msg("さいだいHPが " + (mhp - om) + " あがった。");
    if (mmp > omp) msg("さいだいMPが " + (mmp - omp) + " あがった。");
    if (atk > oa) msg("ちからが " + (atk - oa) + " あがった。");
    if (def > od) msg("みのまもりが " + (def - od) + " あがった。");
    if (agi > og) msg("すばやさが " + (agi - og) + " あがった。");
    for (var si2 = 0; si2 < SPELLS.length; si2++) if (SPELLS[si2][2] == lv) msg(SPELLS[si2][0] + "を おぼえた！");
  }
  // なかまの けいけんち と レベル（2020/06）。たおれていると もらえない
  if (pet >= 0 && petHp > 0) {
    petExp = petExp + en[5];
    var pmax = PETDATA[pet][0];
    while (petLv < pmax && petExp >= petNeed(petLv + 1)) {
      var oph = petMax(), opa = petAtk(), opd = petDef();
      petLv++;
      msg(ENEMY[pet][0] + "は レベル " + petLv + " に あがった！", "", "", "lvup");
      if (petMax() > oph) msg("さいだいHPが " + (petMax() - oph) + " あがった。");
      if (petAtk() > opa) msg("こうげきが " + (petAtk() - opa) + " あがった。");
      if (petDef() > opd) msg("しゅびが " + (petDef() - opd) + " あがった。");
      var pks = PETDATA[pet][5];
      for (var pki = 0; pki < pks.length; pki++) if (pks[pki][1] == petLv) msg(ENEMY[pet][0] + "は " + pks[pki][0] + "を おぼえた！");
    }
  }
  // なかまに なりたそう（PETDATA に ある まもの だけ。おなじ しゅるいは 1ぴき）
  var kn = ENEMY.indexOf(en);
  if (PETDATA[kn] && !havePet(kn) && rnd(chara == 5 ? 4 : 6) == 0) {   // ひとなつっこい は なつきやすい
    petAsk = 1; sel = 0;
    msg(en[0] + "は おきあがり なかまに なりたそうに\nこちらを みている。");
    ask("なかまに しますか？");
  }
  battleOver = 1;
}
