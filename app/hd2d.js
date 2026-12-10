// HD-2D の見た目（刷新版 第3段階）
// 見本 design-samples-remake.html の H-1（HD-2D 基本）と H-2（夜とランプ）を、ゲームの地図に当てはめたもの。
//
// しくみ
// - 地図（地面・壁・木・物・人・仲間・宝箱）は、canvas ではなく CSS 3D の場面（#hd）に描く。地面を傾け、壁を箱にし、
//   人物と木と物は今のドット絵のまま立てる。上下をぼかし、光を足す。外部ライブラリは使わない
// - ウィンドウと文字は、今までどおり canvas に描く。地図を HD-2D で描くときだけ、canvas の背景を透明にして上に重ねる
// - 絵は新しく描かない。今の描き方（tile16・drawTile・person・pix・pixEdge）を、裏の canvas に向けて呼んで写し取る
//   （そのあいだだけ、描く先の g を裏の canvas に差し替えて、すぐ戻す）
// - ゲームの変数は読むだけで、書き換えない。乱数は使わない
// - 場面は地図に入ったときに1回だけ組み立てる。毎フレームは、カメラ・人・仲間・宝箱・夜の光だけを動かす
//
// 今 HD-2D で描くのは、下の HD_AREAS に書いた地図だけ。ほかの地図は今までどおり canvas に描く
var HD_AREAS = { townA: 1, townB: 1, villageC: 1, portova: 1, intro: 1, scene1: 1, scene2: 1, scene3: 1, well: 1, field: 1, secret: 1, casino: 1,
  tower1: 1, tower2: 1, tower3: 1, tower4: 1, cave1: 1, cave2: 1, shrine1: 1, shrine2: 1 };
// ダンジョン（塔・どうくつ・ほこら）。地図の外は暗がり、壁は町より ずっと低く（dungWallH）。
// 36 で描いたら、迷路の通路・宝箱・かいだんが南がわの壁に かくれて、道が読めなかった（12章）
var HD_DUNGEON = { tower: 1, cave: 1, shrine: 1 };
// 地図の外を草にせず、暗がりにする地図（しれんの3つ・いどの そこ）。今の canvas でも地図の外は黒い
var HD_VOID = { scene1: 1, scene2: 1, scene3: 1, well: 1 };   // ダンジョン（HD_DUNGEON）も外は暗がり
// フィールドの外は海（今の tile() も、フィールドの地図の外は水 w を返す）。ルビスのほころびは山に かこまれた たになので草
var HD_SEA = { field: 1 };
// フィールドに立てる物（OBJ8.field の「もの」）の大きさと、確かめ用の しゅるい。通れないのは 山・いわ（S）だけ。
// 町・塔・どうくつ・ほこらの入口は、ふむと別の地図に移る。森（f）は通れる
var HD_FIELD_OBJ = { f: [1.3, "forest"], m: [1.35, "mount"], A: [1.25, "gate"], B: [1.25, "gate"], C: [1.25, "gate"], P: [1.25, "gate"], F: [1.3, "gate"],
  K: [1.35, "gate"], R: [1.25, "gate"], T: [1.6, "gate"], S: [1.1, "rock"], X: [1.2, "gate"] };
var HD_OPT = { tilt: 52, persp: 820, zoom: 1.12, dy: 46, wallH: 50, dungWallH: 16, treeS: 1.6, personS: 1.1 };
var HD = { root: null, stage: null, world: null, built: "", night: -1, cam: "", wv: -1, scale: 0 };

function hd2dActive(onMap) {
  return !!(onMap && HD_AREAS[area] && MAPS[area].kind != "3d");
}

// ---------- 絵を写し取る ----------
var hdTex = {};
function hdCv(w, h) { var c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
// 今の描き方の関数を、裏の canvas に向けて呼ぶ（g を差し替えて、終わったら戻す）
function hdPaint(c, fn) {
  var keep = g;
  g = c.getContext("2d");
  try { fn(); } finally { g = keep; }
  return c;
}
function hdUrl(key, w, h, fn) {
  if (!hdTex[key]) hdTex[key] = hdPaint(hdCv(w, h), fn).toDataURL();
  return hdTex[key];
}
// 地面の上に描かれた「もの」（木・看板）から、同じ位置の地面と同じ点を透明にして、ものだけを取り出す
function hdObjUrl(kind, key) {
  var k = "obj:" + kind + key;
  if (hdTex[k]) return hdTex[k];
  var P = TILE8[kind][key];
  var gk = P[0].charAt(0) == "G" ? "field" : kind;   // renderObj8 と同じ決め方の地面
  var a = hdPaint(hdCv(32, 32), function () { tile16(kind, key, 0, 0); });
  var b = hdPaint(hdCv(32, 32), function () { tile16(gk, ".", 0, 0); });
  var da = a.getContext("2d").getImageData(0, 0, 32, 32), db = b.getContext("2d").getImageData(0, 0, 32, 32).data, p = da.data;
  for (var i = 0; i < p.length; i += 4) if (p[i] == db[i] && p[i + 1] == db[i + 1] && p[i + 2] == db[i + 2]) p[i + 3] = 0;
  a.getContext("2d").putImageData(da, 0, 0);
  var o = hdCv(40, 40); o.getContext("2d").drawImage(a, 4, 4);
  hdTex[k] = o.toDataURL();
  return hdTex[k];
}
// カジノ（ネオン）の床と壁は、今の drawTile が 8フレームごとに色を かえる（frame を読む）。
// 絵を写し取る その時の frame のコマで描かれるので、写し取った絵は「コマの番号」ごとに分けて しまう
function hdPh() { return MAPS[area].theme == "neon" ? ":" + ((frame >> 3) & 1) : ""; }
function hdTileCv(t, kind) {
  var k = "tcv:" + area + t + hdPh();
  if (!hdTex[k]) hdTex[k] = hdPaint(hdCv(32, 32), function () { drawTile(t, 0, 0, kind); });
  return hdTex[k];
}
function hdTileUrl(t, kind) {
  var k = "tile:" + area + t + hdPh();
  if (!hdTex[k]) hdTex[k] = hdTileCv(t, kind).toDataURL();
  return hdTex[k];
}
// 壁の横の面に使う、縦と横を入れかえた絵
function hdTileUrlT(t, kind) {
  var k = "tileT:" + area + t + hdPh();
  if (!hdTex[k]) {
    var c = hdCv(32, 32), x = c.getContext("2d");
    x.setTransform(0, 1, 1, 0, 0, 0); x.drawImage(hdTileCv(t, kind), 0, 0);
    hdTex[k] = c.toDataURL();
  }
  return hdTex[k];
}
// 人・まもの・宝箱・ランプは 40×40 の裏の canvas の (4,4) に描く（りんかくが 1マス はみ出すため）
function hdPersonUrl(pal, d, f, s) { return hdUrl("p:" + pal + d + f + (s || 0), 40, 40, function () { person(4, 4, pal, d, f, s); }); }
function hdMonUrl(m) { return hdUrl("m:" + m, 40, 40, function () { pix(8, 10, SHAPE[ENEMY[m][7]], { X: ENEMY[m][8], o: "#fff" }, 2); }); }
function hdChestUrl(open) {
  return hdUrl("chest:" + open, 40, 40, function () {
    if (open) pixEdge(4, 4, CHEST16_OPEN, { X: "#642", K: "#210" }, 2); else pixEdge(4, 4, CHEST16, { X: "#a62", Y: "#fc3" }, 2);
  });
}
// たきび。今の drawTile と同じく、ほのおの色は 4フレームごと、ゆれ（1px 下がる）は 8フレームごとに変わる
function hdFireUrl(f, off) { return hdUrl("fire:" + f + off, 40, 40, function () { pix(4, 4 + off, FIRE8, { X: "#642", F: f ? "#f80" : "#fc3", f: "#ff6" }, 4); }); }
// ダンジョンの しかけ。今の drawTile と同じ絵・同じ色の決め方（しかけの印 flags・quest・bossDead で かわる）
function hdMarkUrl(kind, t, st) {
  return hdUrl("mark:" + kind + t + st, 40, 40, function () {
    if (t == "K") pix(4, 4, st ? DOOR8 : LOCK8, { X: "#642", Y: "#fc3", K: "#000" }, 4);   // st: あいている
    else if (t == "S") pix(4, 4, SW8, { X: st ? "#666" : "#c93", E: "#444" }, 4);   // st: おした
    else if (t == "L") pix(4, 4, LOCK8, { X: "#642", Y: st ? "#3c3" : "#fc3", K: "#000" }, 4);   // st: カギを もっている
    else if (t == "B") pix(2, 5, SHAPE[8], { X: "#e33", o: "#ff6" }, 3);
    else if (t == "Z" && kind == "cave") pix(2, 5, SHAPE[9], { X: "#3c6", o: "#ff6" }, 3);
    else if (t == "Z") pix(2, 5, SHAPE[16], { X: "#c6a", o: "#ff6" }, 3);
  });
}
// しかけの いまの ようす。[見えるか, 絵の状態, 確かめ用の しゅるい（通れない物か）]。今の drawTile と、歩く処理（キーの処理）の決め方と同じ
function hdMarkState(kind, t) {
  if (t == "K") return (flags & 64) ? [1, 1, "opendoor"] : [1, 0, "lockdoor"];
  if (t == "S") return [1, (flags & 64) ? 1 : 0, "switch"];
  if (t == "L") return (quest & 128) ? [1, 1, "opendoor"] : [1, 0, "lockdoor"];
  if (t == "B") return bossDead == 0 ? [1, 0, "boss"] : [0, 0, ""];
  if (t == "Z") { var gone = kind == "cave" ? (flags & 2) : (flags & 4); return gone ? [0, 0, ""] : [1, 0, "monster"]; }
  return [0, 0, ""];
}
// たからの ちずの ×じるし（今の draw() と同じ 赤い十字。地面に置く）
function hdXUrl() { return hdUrl("xmark", 32, 32, function () { g.fillStyle = "#e33"; g.fillRect(8, 14, 16, 4); g.fillRect(14, 8, 4, 16); }); }
function hdLampUrl(wv) { return hdUrl("lamp:" + wv, 40, 40, function () { pix(4, 4, LAMP8, { X: "#444", L: wv ? "#fe8" : "#fc3", h: "#fff" }, 4); }); }

// ---------- 場面の部品 ----------
// 絵の指定。"var(--…)" はそのまま（カジノの壁のように、コマで絵が かわる物は CSS の変数で まとめて かえる）、ほかは url() で包む
function hdImg(u) { return u.indexOf("var(") == 0 ? u : "url(" + u + ")"; }
function hdFace(par, css, bg) {
  var d = document.createElement("div");
  d.style.cssText = "position:absolute;backface-visibility:hidden;image-rendering:pixelated;" + css;
  if (bg) d.style.background = bg;
  par.appendChild(d);
  return d;
}
// となりが壁なら、そちら向きの面は作らない。戸口（d）は通れるマスなので、壁の面を戸口の側にも作る
function hdSolid(rows, x, y) { var r = rows[y]; if (!r) return 0; var t = r.charAt(x); return t == "#"; }
// 戸口。ゲームでは通れるマスなので箱にせず、上だけ壁（まぐさ）を残した通り口にする
function hdDoor(w, x, y, h, wall, door) {
  var X = x * 32, Y = y * 32, L = 14, faces = [];
  faces.push(hdFace(w, "left:" + X + "px;top:" + Y + "px;width:32px;height:32px;transform:translateZ(" + h + "px)", hdImg(wall) + " 0 0/100% 100%"));
  faces.push(hdFace(w, "left:" + X + "px;top:" + (Y + 32 - L) + "px;width:32px;height:" + L + "px;transform-origin:50% 100%;transform:translateZ(" + (h - L) + "px) rotateX(-90deg)", "url(" + door + ") 0 0/32px 32px"));
  faces.push(hdFace(w, "left:" + X + "px;top:" + (Y + 32) + "px;width:32px;height:32px;transform-origin:50% 0;transform:translateZ(" + (h - L) + "px) rotateX(180deg)", "#2a1408"));   // まぐさの下の面
  return faces;
}
// 箱（壁・いけがき・はこ・いど・カウンター）。見本の box と同じ作り
function hdBox(w, rows, x, y, h, top, front, side, inset) {
  var X = x * 32 + inset, Y = y * 32 + inset, S = 32 - inset * 2, full = inset == 0, faces = [];
  faces.push(hdFace(w, "left:" + X + "px;top:" + Y + "px;width:" + S + "px;height:" + S + "px;transform:translateZ(" + h + "px)", hdImg(top) + " 0 0/100% 100%"));
  if (!full || !hdSolid(rows, x, y + 1)) faces.push(hdFace(w, "left:" + X + "px;top:" + (Y + S - h) + "px;width:" + S + "px;height:" + h + "px;transform-origin:50% 100%;transform:rotateX(-90deg)", hdImg(front) + " 0 0/" + S + "px " + Math.max(h, S) + "px"));
  if (!full || !hdSolid(rows, x + 1, y)) faces.push(hdFace(w, "left:" + (X + S - h) + "px;top:" + Y + "px;width:" + h + "px;height:" + S + "px;transform-origin:100% 50%;transform:rotateY(90deg)", hdImg(side) + " 0 0/" + Math.max(h, S) + "px " + S + "px"));
  if (!full || !hdSolid(rows, x - 1, y)) faces.push(hdFace(w, "left:" + X + "px;top:" + Y + "px;width:" + h + "px;height:" + S + "px;transform-origin:0 50%;transform:rotateY(-90deg)", hdImg(side) + " 0 0/" + Math.max(h, S) + "px " + S + "px"));
  return faces;
}
// 立てた絵（40×40、足もとは (20,36)）。地図の (x, y) のマスに立てる。
// z は、同じマスに重なったときの前後（大きいほど手前）。旧版は 宝箱 → 住人 → 仲間 → 主人公 の順に描くので、人を宝箱より手前にする
function hdBill(w, url, s, shadow, z) {
  var b = { s: s, x: -99, y: -99, url: "" };
  if (shadow) b.sh = hdFace(w, "width:" + (26 * s) + "px;height:10px;border-radius:50%;transform:translateZ(0.6px)", "radial-gradient(closest-side,rgba(0,0,0,.42),rgba(0,0,0,0))");
  b.el = hdFace(w, "width:" + (40 * s) + "px;height:" + (40 * s) + "px;transform-origin:" + (20 * s) + "px " + (36 * s) + "px;transform:rotateX(" + (-HD_OPT.tilt) + "deg) translateZ(" + (z || 1) + "px)");
  hdBillSet(b, url);
  return b;
}
function hdBillSet(b, url) { if (b.url != url) { b.url = url; b.el.style.background = "url(" + url + ") 0 0/100% 100%"; } }
function hdBillMove(b, x, y, dy) {
  var key = x + "," + y + "," + (dy || 0);
  if (b.at == key) return;
  b.at = key;
  var gx = x * 32 + 16, gy = y * 32 + 28 + (dy || 0);
  b.el.style.left = (gx - 20 * b.s) + "px"; b.el.style.top = (gy - 36 * b.s) + "px";
  if (b.sh) { b.sh.style.left = (gx - 13 * b.s) + "px"; b.sh.style.top = (gy - 5) + "px"; }
}
function hdBillShow(b, on) {
  var v = on ? "" : "none";
  if (b.el.style.display != v) { b.el.style.display = v; if (b.sh) b.sh.style.display = v; }
}

// ---------- 場面を組み立てる（地図に入ったときに1回） ----------
// 地面の絵（コマ v）。地面は1枚の canvas に描いて、傾けた世界の いちばん下に置く。
// 水・しんでんの ゆかは v で描き分ける。カジノの床は drawTile がそのときの frame で描くので、v のコマのときに呼ぶこと
function hdGround(v) {
  var rows = MAPS[area].rows, kind = MAPS[area].kind, W = rows[0].length, H = rows.length;
  var gc = hdCv(W * 32, H * 32);
  hdPaint(gc, function () {
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var t = rows[y].charAt(x), X = x * 32, Y = y * 32;
      if (kind == "field") {
        if (t == "w") tile16("field", v ? "w1" : "w0", X, Y);
        else if (OBJ8.field[t]) tile16("field", ".", X, Y);   // 立てる物（森・山・町の入口など）の下の地面
        else drawTile(t, X, Y, kind);
        continue;
      }
      if (HD_DUNGEON[kind]) {
        // 壁の下と しかけ（K・S・L・B・Z）の下は ゆか。かいだん・でぐち・いずみは ゆかの絵のまま（今の drawTile）
        if (t == "#" || t == "K" || t == "S" || t == "L" || t == "B" || t == "Z") drawTile(".", X, Y, kind);
        else drawTile(t, X, Y, kind);
        continue;
      }
      if (t == "~") tile16("town", v ? "w1" : "w0", X, Y);
      else if (t == "Q") tile16("town", v ? "Q1" : "Q0", X, Y);   // しんでんの ゆか（水と同じ 16フレームごと）
      else if (t == "b") tile16("town", ".", X, Y);   // たきびの下の地面（たきびは立てる）
      else if (HD.neon && t == "#") drawTile(".", X, Y, kind);   // カジノの壁の下は カジノの床
      else if (OBJ8.town[t] == 1) tile16(TILE8.town[t][0].charAt(0) == "G" ? "field" : "town", ".", X, Y);   // ものの下の地面
      else if (t == "#" || t == "l") tile16("town", ".", X, Y);
      else if (t == "c" || t == "d") drawTile("_", X, Y, kind);   // カウンターと戸口の下は 家の床
      else drawTile(t, X, Y, kind);
    }
  });
  gc.style.cssText = "position:absolute;left:0;top:0;width:" + (W * 32) + "px;height:" + (H * 32) + "px;image-rendering:pixelated;display:none";
  // 地面は、地図の外の帯のすぐ後ろ（人や物より前に足さない）
  var ref = HD.ground[0] || HD.ground[1];
  if (ref) HD.world.insertBefore(gc, ref); else HD.world.appendChild(gc);
  HD.ground[v] = gc;
  return gc;
}
// 壁の絵（上の面・横の面）を CSS の変数に入れる。カジノは そのときの 8フレームのコマの絵
function hdWallTex() {
  var kind = MAPS[area].kind, ph = HD.neon ? (frame >> 3) & 1 : 0;
  if (HD.wph == ph) return;
  HD.wph = ph;
  if (kind == "field") return;
  HD.world.style.setProperty("--hdw", "url(" + hdTileUrl("#", kind) + ")");
  HD.world.style.setProperty("--hdwt", "url(" + hdTileUrlT("#", kind) + ")");
}
function hdInit() {
  if (HD.root) return;
  var scr = document.getElementById("screen");
  HD.root = document.createElement("div");
  HD.root.id = "hd";
  HD.root.style.cssText = "position:absolute;left:0;top:0;width:512px;height:480px;overflow:hidden;transform-origin:0 0;z-index:1;display:none;background:#000";
  scr.insertBefore(HD.root, scr.firstChild);
}
function hdBuild() {
  var rows = MAPS[area].rows, kind = MAPS[area].kind, W = rows[0].length, H = rows.length, o = HD_OPT;
  HD.root.innerHTML = "";
  HD.lamps = []; HD.doors = []; HD.walls = []; HD.npcs = []; HD.chests = []; HD.fires = []; HD.qs = []; HD.marks = [];
  var dark = MAPS[area].theme == "dark", dung = !!HD_DUNGEON[kind], voidOut = !!HD_VOID[area] || dung;
  HD.drawn = {};   // 場面に立てた物のマス（確かめ用。compare/walk-check.js が読む）
  // 揺れを動かす入れ物 → 遠近の入れ物 → 傾けた世界
  HD.shake = document.createElement("div");
  HD.shake.style.cssText = "position:absolute;inset:0";
  HD.root.appendChild(HD.shake);
  HD.stage = document.createElement("div");
  HD.stage.style.cssText = "position:absolute;inset:0;overflow:hidden;perspective:" + o.persp + "px;perspective-origin:50% 50%";
  HD.shake.appendChild(HD.stage);
  var w = HD.world = document.createElement("div");
  w.style.cssText = "position:absolute;left:0;top:0;width:" + (W * 32) + "px;height:" + (H * 32) + "px;transform-style:preserve-3d";
  HD.stage.appendChild(w);
  // 地図の外の草（遠くまで）。地図と重ねると、奥行きの並べ替えで草が地面より前に出ることがあったので（16:50）、
  // 地図のまわりの4枚の帯にして、地図とは重ならないようにする
  // しれん・いどの そこ（HD_VOID）は、外を置かない（奥は場面の背景の暗がり）
  // フィールドの外は海（水の2コマ。HD.outside[コマ]）
  var M = 40 * 32, outs = [];
  if (HD_SEA[area]) outs = [hdUrl("tile:fieldw0", 32, 32, function () { tile16("field", "w0", 0, 0); }), hdUrl("tile:fieldw1", 32, 32, function () { tile16("field", "w1", 0, 0); })];
  else if (!voidOut) outs = [hdUrl("tile:field.", 32, 32, function () { tile16("field", ".", 0, 0); })];
  HD.outside = [];
  for (var oi = 0; oi < outs.length; oi++) {
    var grass = "url(" + outs[oi] + ") 0 0/32px 32px", band = [];
    band.push(hdFace(w, "left:" + (-M) + "px;top:" + (-M) + "px;width:" + (W * 32 + M * 2) + "px;height:" + M + "px", grass));
    band.push(hdFace(w, "left:" + (-M) + "px;top:" + (H * 32) + "px;width:" + (W * 32 + M * 2) + "px;height:" + M + "px", grass));
    band.push(hdFace(w, "left:" + (-M) + "px;top:0;width:" + M + "px;height:" + (H * 32) + "px", grass));
    band.push(hdFace(w, "left:" + (W * 32) + "px;top:0;width:" + M + "px;height:" + (H * 32) + "px", grass));
    if (oi) for (var bi = 0; bi < 4; bi++) band[bi].style.display = "none";
    HD.outside.push(band);
  }
  // 地面。水のマスなどは 2コマ（今の drawTile と同じ 16フレームごと）。カジノは床が 8フレームごとに かわるので、
  // そのコマに なったときに はじめて描く（hdGround）
  HD.ground = [null, null];
  HD.neon = MAPS[area].theme == "neon";
  hdGround(HD.neon ? (frame >> 3) & 1 : 0);
  if (!HD.neon) hdGround(1);
  // 壁と物（水は地面の絵のまま。確かめ用に記録だけする）
  for (var yy = 0; yy < H; yy++) for (var xx = 0; xx < W; xx++) if (rows[yy].charAt(xx) == "~") HD.drawn[xx + "," + yy] = "water";
  // 壁の絵は CSS の変数（--hdw・--hdwt）で わたす。カジノは 8フレームごとに変数だけ かえる
  var wall = "var(--hdw)", wallT = "var(--hdwt)";
  HD.wph = -1; hdWallTex();
  for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
    var t = rows[y].charAt(x), f;
    if (kind == "field") {
      if (t == "w") HD.drawn[x + "," + y] = "water";
      var fo = HD_FIELD_OBJ[t];
      if (fo && OBJ8.field[t]) { HD.drawn[x + "," + y] = fo[1]; hdBillMove(hdBill(w, hdObjUrl("field", t), fo[0], fo[1] == "forest" || fo[1] == "mount"), x, y, fo[1] == "forest" ? 2 : 0); }
      continue;
    }
    if (dung) {
      if (t == "#") { f = hdBox(w, rows, x, y, HD_OPT.dungWallH, wall, wall, wallT, 0); HD.walls.push({ x: x, y: y, faces: f }); HD.drawn[x + "," + y] = "wall"; }
      else if (t == "K" || t == "S" || t == "L" || t == "B" || t == "Z") {
        var mk = { t: t, x: x, y: y, st: -1 };
        if (t == "S") mk.face = hdFace(w, "left:" + (x * 32) + "px;top:" + (y * 32) + "px;width:32px;height:32px;transform:translateZ(0.4px)");   // スイッチは ゆかに置く
        else mk.b = hdBill(w, hdMarkUrl(kind, t, 0), t == "B" || t == "Z" ? 1.5 : 1, t == "B" || t == "Z", t == "B" || t == "Z" ? 2 : 1);
        if (mk.b) hdBillMove(mk.b, x, y);
        HD.marks.push(mk);
      }
      continue;
    }
    if (t == "#" || t == "d") {
      f = t == "d" ? hdDoor(w, x, y, o.wallH, wall, hdTileUrl("d", kind)) : hdBox(w, rows, x, y, o.wallH, wall, wall, wallT, 0);
      HD.walls.push({ x: x, y: y, faces: f });
      HD.drawn[x + "," + y] = t == "d" ? "door" : "wall";
      if (t == "d") HD.doors.push(f[1]);
    }
    else if (t == "h") { HD.drawn[x + "," + y] = "hedge";  var hu = hdTileUrl("h", kind); hdBox(w, rows, x, y, 14, hu, hu, hdTileUrlT("h", kind), 2); }
    else if (t == "k") { HD.drawn[x + "," + y] = "crate";  var ku = hdTileUrl("k", kind); hdBox(w, rows, x, y, 18, ku, ku, hdTileUrlT("k", kind), 5); }
    else if (t == "c") { HD.drawn[x + "," + y] = "counter";  var cu = hdTileUrl("c", kind); hdBox(w, rows, x, y, 12, cu, cu, hdTileUrlT("c", kind), 0); }
    else if (t == "o") { HD.drawn[x + "," + y] = "well"; hdBox(w, rows, x, y, 16, hdTileUrl("o", kind), wall, wallT, 3); }
    else if (t == "t") { HD.drawn[x + "," + y] = "tree"; hdBillMove(hdBill(w, hdObjUrl("town", "t"), o.treeS, true), x, y, 2); }
    else if (t == "I" || t == "W" || t == "G") { HD.drawn[x + "," + y] = "sign"; hdBillMove(hdBill(w, hdObjUrl("town", t), 1, false), x, y); }
    else if (t == "l") { HD.drawn[x + "," + y] = "lamp"; var lb = hdBill(w, hdLampUrl(0), 1.15, false); hdBillMove(lb, x, y); HD.lamps.push(lb); }
    else if (t == "b") { HD.drawn[x + "," + y] = "fire"; var fb = hdBill(w, hdFireUrl(0, 0), 1, false); hdBillMove(fb, x, y); HD.fires.push(fb); }
    else if (t == "Q") { var qf = hdFace(w, "left:" + (x * 32) + "px;top:" + (y * 32) + "px;width:32px;height:32px;transform:translateZ(0.5px)"); HD.qs.push(qf); }   // 光の位置の目じるし（見えない）
  }
  // たからの ちずの ×じるし（フィールドだけ。位置と見えるかは毎フレーム合わせる）
  HD.xmark = kind == "field" ? hdFace(w, "width:32px;height:32px;transform:translateZ(0.4px);display:none", "url(" + hdXUrl() + ") 0 0/100% 100%") : null;
  HD.xAt = "";
  // 宝箱・住人・仲間・主人公（位置は毎フレーム合わせる）
  for (var ci = 0; ci < CHEST.length; ci++) if (CHEST[ci].m == area) HD.chests.push({ c: CHEST[ci], b: hdBill(w, hdChestUrl(0), 1, true) });
  for (var ni = 0; ni < NPC.length; ni++) if (NPC[ni].m == area) HD.npcs.push({ n: NPC[ni], b: hdBill(w, hdPersonUrl(PAL[0], 0, 0, 0), o.personS, true, 3) });
  HD.pet = hdBill(w, hdPersonUrl(PAL[0], 0, 0, 0), o.personS * 0.9, true, 4);
  HD.hero = hdBill(w, hdPersonUrl(PAL[0], 0, 0, 0), o.personS, true, 5);
  // 2D の重ね（ぼかし・光・夜）。見本の H-1・H-2 と同じ値
  var ov = function (css) { var d = document.createElement("div"); d.style.cssText = "position:absolute;inset:0;pointer-events:none;" + css; HD.shake.appendChild(d); return d; };
  ov("bottom:auto;height:28%;backdrop-filter:blur(2.2px);-webkit-mask-image:linear-gradient(#000 30%,transparent);mask-image:linear-gradient(#000 30%,transparent)");
  ov("top:auto;height:16%;backdrop-filter:blur(2.2px);-webkit-mask-image:linear-gradient(transparent,#000 70%);mask-image:linear-gradient(transparent,#000 70%)");
  HD.light = ov("background:radial-gradient(ellipse at 50% 35%,rgba(255,236,190,.28),transparent 62%);mix-blend-mode:screen");
  HD.nightOv = ov("background:rgba(12,22,70,.62);mix-blend-mode:multiply;display:none");
  // 暗い地図（なぞの もり・いどの そこ）。今の canvas の rgba(0,0,40,.55) の重ねと同じくらいの暗さを、H-2 と同じ かけあわせ（multiply）で出す
  HD.darkOv = ov("background:rgb(128,128,170);mix-blend-mode:multiply;" + (dark ? "" : "display:none"));
  HD.glowBox = ov("display:none");
  HD.vig = ov("");
  HD.built = area + "\n" + rows.join("\n");
  // ダンジョンの あかり（主人公の まわりだけ明るい）。位置は主人公か カメラが動いたときに合わせる
  HD.torch = dung ? ov("") : null;
  HD.torchAt = "";
  HD.dark = dark; HD.voidOut = voidOut; HD.dung = dung;
  HD.night = -1; HD.cam = ""; HD.wv = -1; HD.gv = -1; HD.inside = ""; HD.fit = null; HD.cyB = null; HD.fireF = ""; HD.flick = -1;
}

// ---------- 毎フレーム ----------
function hd2dShow(on) {
  hdInit();
  var v = on ? "" : "none";
  if (HD.root.style.display != v) HD.root.style.display = v;
  var cv2 = document.getElementById("c");
  var bg = on ? "transparent" : "";
  if (cv2.style.background != bg) cv2.style.background = bg;
}
function hd2dFrame(shX, shY) {
  var rows = MAPS[area].rows, W = rows[0].length, H = rows.length, o = HD_OPT;
  if (HD.built != area + "\n" + rows.join("\n")) hdBuild();
  // 画面の大きさに合わせる（canvas の見えている幅 ÷ 512）
  var k = document.getElementById("c").clientWidth / 512;
  if (k > 0 && Math.abs(k - HD.scale) > 0.001) { HD.scale = k; HD.root.style.transform = "scale(" + k + ")"; HD.cam = ""; }
  HD.shake.style.transform = shX || shY ? "translate(" + shX + "px," + shY + "px)" : "";
  // カメラ。大きい地図は、今の canvas と同じ決め方（横16×縦15マスの見える範囲）の まんなかを、画面のまんなかに置く。
  // 縦が15マス以下の小さい地図は、地図の大きさに合わせて寄せる（11章 佐藤さんの答え）
  var cm = hdCamera(W, H), cx = cm.cx, cy = cm.cy, camKey = cx + "," + cy + "," + cm.k;
  if (HD.cam != camKey) {
    HD.world.style.transformOrigin = cx + "px " + cy + "px";
    HD.world.style.transform = "translate(" + (256 - cx) + "px," + (240 - cy + o.dy) + "px) scale(" + cm.k + ") rotateX(" + o.tilt + "deg)";
  }
  // 地面のコマ。水とランプは今と同じ 16フレームごと、カジノの床と壁は 8フレームごと
  var gv = HD.neon ? (frame >> 3) & 1 : (frame >> 4) & 1;
  if (!HD.ground[gv]) hdGround(gv);
  if (HD.gv != gv) { HD.gv = gv; HD.ground[gv].style.display = ""; if (HD.ground[1 - gv]) HD.ground[1 - gv].style.display = "none"; }
  if (HD.neon) hdWallTex();
  var wv = (frame >> 4) & 1;
  if (HD.wv != wv) {
    HD.wv = wv;
    if (HD.outside.length == 2) for (var ob = 0; ob < 4; ob++) { HD.outside[0][ob].style.display = wv ? "none" : ""; HD.outside[1][ob].style.display = wv ? "" : "none"; }
    for (var li = 0; li < HD.lamps.length; li++) hdBillSet(HD.lamps[li], hdLampUrl(wv));
    if (HD.qGlows) for (var qi = 0; qi < HD.qGlows.length; qi++) HD.qGlows[qi].style.opacity = wv ? "1" : ".7";
  }
  // たきび（ほのおの色は 4フレームごと、ゆれは 8フレームごと。今の drawTile と同じ）。暗い地図の あかりも 8フレームごとに ゆらす（今の canvas と同じ）
  if (HD.fires.length) {
    var ff = ((frame >> 2) & 1) + "," + ((frame >> 3) & 1);
    if (HD.fireF != ff) { HD.fireF = ff; for (var fi2 = 0; fi2 < HD.fires.length; fi2++) hdBillSet(HD.fires[fi2], hdFireUrl((frame >> 2) & 1, (frame >> 3) & 1)); }
  }
  var flick = (frame >> 3) & 1;
  if (HD.flick != flick && HD.fireGlows) { HD.flick = flick; for (var fg = 0; fg < HD.fireGlows.length; fg++) HD.fireGlows[fg].style.opacity = flick ? "1" : ".78"; }
  // ダンジョンの しかけ（とびら・スイッチ・カギ・ボス・まもの）。印が かわったときだけ絵を かえる
  for (var mi = 0; mi < HD.marks.length; mi++) {
    var mk = HD.marks[mi], ms = hdMarkState(MAPS[area].kind, mk.t), mkey = ms[0] + "," + ms[1];
    HD.drawn[mk.x + "," + mk.y] = ms[2];
    if (mk.st === mkey) continue;
    mk.st = mkey;
    if (mk.face) { mk.face.style.background = "url(" + hdMarkUrl(MAPS[area].kind, mk.t, ms[1]) + ") -4px -4px/40px 40px"; continue; }
    hdBillShow(mk.b, !!ms[0]);
    hdBillSet(mk.b, hdMarkUrl(MAPS[area].kind, mk.t, ms[1]));
  }
  // たからの ちずの ×じるし（今の draw() と同じく、tmap があって フィールドに いるとき）
  if (HD.xmark) {
    var xk = tmap ? tmap.x + "," + tmap.y : "";
    if (HD.xAt != xk) { HD.xAt = xk; HD.xmark.style.display = tmap ? "" : "none"; if (tmap) { HD.xmark.style.left = tmap.x * 32 + "px"; HD.xmark.style.top = tmap.y * 32 + "px"; } }
  }
  // 宝箱（あいている・しまっている）
  for (var ci = 0; ci < HD.chests.length; ci++) {
    var ch = HD.chests[ci];
    hdBillSet(ch.b, hdChestUrl((chests >> ch.c.id) & 1));
    hdBillMove(ch.b, ch.c.x, ch.c.y);
  }
  // 住人（いる・いない、むき、あるくコマは今の draw() と同じ決め方）
  for (var ni = 0; ni < HD.npcs.length; ni++) {
    var q = HD.npcs[ni], n = q.n, on = npcOn(n);
    hdBillShow(q.b, on);
    if (!on) continue;
    hdBillSet(q.b, n.mon !== undefined ? hdMonUrl(n.mon) : hdPersonUrl(PAL[n.c], n.d || 0, n.walk ? (frame >> 4) & 1 : 0, n.s || 0));
    hdBillMove(q.b, n.x, n.y);
  }
  // 仲間（主人公と同じマスにいるときは描かない。今と同じ）
  var petOn = pet >= 0 && (petX != px || petY != py);
  hdBillShow(HD.pet, petOn);
  if (petOn) { hdBillSet(HD.pet, hdMonUrl(pet)); hdBillMove(HD.pet, petX, petY); }
  hdBillSet(HD.hero, hdPersonUrl(PAL[0], dir, walkFrame, 0));
  hdBillMove(HD.hero, px, py);
  // 家の中にいるときは、主人公より手前（下）の壁をうすくする（壁に隠れないように）
  var tin = rows[py] ? rows[py].charAt(px) : "";
  var inside = tin == "_" || tin == "c" || HD.voidOut ? px + "," + py : "";   // しれん・いどの そこ・ダンジョンは、まわりを壁にかこまれているので いつも
  if (HD.inside != inside) {
    HD.inside = inside;
    for (var wi = 0; wi < HD.walls.length; wi++) {
      var wl = HD.walls[wi];
      // ダンジョンは迷路なので、うすくするのは主人公に かさなる すぐ手前（2マス下まで、左右1マス）だけ
      var fade = HD.dung ? inside && wl.y > py && wl.y - py <= 2 && Math.abs(wl.x - px) <= 1 : inside && wl.y > py && Math.abs(wl.x - px) <= 7 && wl.y - py <= 6;
      for (var fi = 0; fi < wl.faces.length; fi++) wl.faces[fi].style.opacity = fade ? ".28" : "";
    }
    // ダンジョンの とびら・カギ（立てた絵）も、主人公の すぐ手前なら うすくする（ほこらの入口で主人公が かくれたため）
    for (var mf = 0; mf < HD.marks.length; mf++) {
      var mm = HD.marks[mf];
      if (mm.b && (mm.t == "K" || mm.t == "L")) mm.b.el.style.opacity = inside && mm.y > py && mm.y - py <= 2 && Math.abs(mm.x - px) <= 1 ? ".45" : "";
    }
  }
  if (HD.torch && HD.torchAt != HD.hero.at + "|" + camKey) {
    HD.torchAt = HD.hero.at + "|" + camKey;
    var tr = HD.hero.el.getBoundingClientRect(), er2 = HD.root.getBoundingClientRect(), sc2 = HD.scale || 1;
    HD.torch.style.background = "radial-gradient(circle at " + ((tr.left + tr.width / 2 - er2.left) / sc2) + "px " + ((tr.top + tr.height * 0.6 - er2.top) / sc2) + "px,rgba(255,200,130,.2),rgba(255,170,90,.06) 110px,rgba(0,0,0,.42) 250px,rgba(0,0,0,.7) 420px)";
  }
  // 昼と夜（夜は H-2 の光）
  var night = isNight() ? 1 : 0;
  if (HD.night != night) {
    HD.night = night;
    var dim = night || HD.dark;
    HD.stage.style.background = HD.dung ? "#07060a" : HD.voidOut ? "radial-gradient(ellipse at 50% 40%,#1a1c2c,#05060c 70%)" : dim ? "linear-gradient(#0b1430,#26385e)" : "linear-gradient(#7fb2e6,#cfe6f5)";
    HD.stage.style.filter = dim ? "saturate(1.05)" : "saturate(1.15) contrast(1.05)";
    HD.light.style.display = dim || HD.dung ? "none" : "";
    HD.nightOv.style.display = night ? "" : "none";
    HD.glowBox.style.display = dim ? "" : "none";
    HD.vig.style.background = "radial-gradient(ellipse at center,transparent " + (HD.voidOut ? 45 : 55) + "%,rgba(0,0,0," + (dim || HD.voidOut ? .55 : .35) + "))";
    HD.cam = "";
  }
  if (HD.cam != camKey) {
    HD.cam = camKey;
    if (night || HD.dark) { hdGlows(); HD.flick = -1; HD.wv = -1; }
  }
}
// ---------- カメラ ----------
// 地図の上で Y の位置（奥行き）が、画面の上で何 px の高さに映るか。CSS の遠近（perspective）と傾き（rotateX）の計算と同じ式。
// 実際の場面の地面の上はし・下はしの位置と、小数点以下まで合うことを確かめてある（12章）
function hdProjY(Y, cy, k) {
  var o = HD_OPT, t = o.tilt * Math.PI / 180, d = Y - cy;
  return 240 + (k * d * Math.cos(t) + o.dy) * o.persp / (o.persp - d * Math.sin(t));
}
var HD_FIT = { top: 40, bottom: 470, kMax: 1.4 };
// 小さい地図の寄せ方（地図ごとに1回だけ計算する）。地図の上はしが画面の上から top、下はしが画面の下 bottom に来るまで寄せる。
// ぴったり埋めると、縦14マスの町では 1.65倍になり、横に10マスほどしか見えず、大きい町と比べて人が大きくなりすぎた（12章）。
// そこで寄せる量は kMax（1.4倍。横に12マスほど見える）までにし、そこで下はしを画面の下に合わせる（外の草は上に少し残る）。
// それでも上が大きく空く とても小さい地図（いどの そこ など）は、上下のまんなかに置く
function hdFit(H) {
  // f は cy が大きいほど小さくなる。地図の下はしが カメラの後ろに回らない範囲（d < persp ÷ sin）で探す
  var bis = function (f, target) {
    var lo = H * 32 + 40 - HD_OPT.persp / Math.sin(HD_OPT.tilt * Math.PI / 180), hi = 6000;
    for (var i = 0; i < 60; i++) { var mid = (lo + hi) / 2; if (f(mid) > target) lo = mid; else hi = mid; }
    return Math.round((lo + hi) / 2);
  };
  for (var k = HD_OPT.zoom; k <= HD_FIT.kMax + 1e-9; k += 0.01) {
    var cy = bis(function (c) { return hdProjY(0, c, k); }, HD_FIT.top);
    if (hdProjY(H * 32, cy, k) >= HD_FIT.bottom) return { k: Math.round(k * 100) / 100, cy: cy };
  }
  k = HD_FIT.kMax;
  cy = bis(function (c) { return hdProjY(H * 32, c, k); }, HD_FIT.bottom);
  if (hdProjY(0, cy, k) > 120) cy = bis(function (c) { return hdProjY(0, c, k) + hdProjY(H * 32, c, k); }, 480);
  return { k: k, cy: cy };
}
function hdCamera(W, H) {
  var o = HD_OPT, k, cy;
  if (H > 15) {
    // 縦は今の canvas と同じ決め方（主人公の7マス上から15マス）。ただし地図の下のほうでは、傾けたぶん下はしが画面の外に出て、
    // いちばん下の行（カジノの桟橋など）で主人公の足もとが切れた（12章）。そこで、地図の下はしが画面の下に来るところ（cyB）まで追う
    k = o.zoom;
    if (!HD.cyB || HD.cyB.H != H) {
      var lo = H * 32 + 40 - o.persp / Math.sin(o.tilt * Math.PI / 180), hi = 6000;
      for (var i = 0; i < 60; i++) { var mid = (lo + hi) / 2; if (hdProjY(H * 32 + 4, mid, k) > 480) lo = mid; else hi = mid; }
      HD.cyB = { H: H, cy: Math.round((lo + hi) / 2) };
    }
    cy = Math.max(240, Math.min(Math.max(0, py - 7) * 32 + 240, Math.max((H - 15) * 32 + 240, HD.cyB.cy)));
  }
  else {
    if (!HD.fit || HD.fit.H != H) { HD.fit = hdFit(H); HD.fit.H = H; }
    k = HD.fit.k; cy = HD.fit.cy;
  }
  // 横は、今の canvas と同じく主人公を追う（px*32+32 がまんなか）。ただし地図のはしで止める所は、主人公の奥行きで見える幅の半分（hw）にする。
  // 今の canvas と同じ 256 で止めると、傾けて寄せたぶん見える幅がせまく、はしのマスで主人公の絵が画面から はみ出した（12章、walk-check の 4 で見つけた）
  var d = py * 32 + 16 - cy, s = o.persp / (o.persp - d * Math.sin(o.tilt * Math.PI / 180)), hw = 256 / (k * s);
  // 人の絵はマスより少し幅が広い（44px）ので、はしのマスに立ったときも切れないよう 16px のゆとりを持たせる（ルプガニの橋の先 27,4）
  var cx = W * 32 <= hw * 2 ? W * 16 : Math.max(hw - 16, Math.min(W * 32 - hw + 16, px * 32 + 32));
  return { cx: Math.round(cx), cy: cy, k: k };
}

// 夜のランプと戸口の明かり。見本の H-2 と同じ。カメラが動いたときだけ置き直す
function hdGlows() {
  HD.glowBox.innerHTML = "";
  HD.fireGlows = []; HD.qGlows = [];
  var er = HD.root.getBoundingClientRect(), sc = HD.scale || 1;
  var add = function (css) { var d = document.createElement("div"); d.style.cssText = "position:absolute;pointer-events:none;mix-blend-mode:screen;" + css; HD.glowBox.appendChild(d); return d; };
  // たきび（なぞの もり）。今の canvas の「たきびの あかり」と同じく 8フレームごとに ゆれる
  for (var fi = 0; fi < HD.fires.length; fi++) {
    var fr = HD.fires[fi].el.getBoundingClientRect();
    var fx = (fr.left + fr.width / 2 - er.left) / sc, fy = (fr.top + fr.height * 0.55 - er.top) / sc;
    // 置き直したフレームから、その時の ゆれの明るさにする（置き直したフレームだけ 明るいままだった。12章 hd-sync-check で見つけた）
    HD.fireGlows.push(add("opacity:" + ((frame >> 3) & 1 ? "1" : ".78") + ";left:" + (fx - 120) + "px;top:" + (fy - 110) + "px;width:240px;height:220px;background:radial-gradient(closest-side,rgba(255,190,110,.95),rgba(255,140,50,.45) 45%,rgba(255,120,40,0))"));
  }
  // しんでんの ゆか（Q）の ほのかな光。ゆかの絵と同じ 16フレームごとに 明るさが かわる
  for (var qi = 0; qi < HD.qs.length; qi++) {
    var qr = HD.qs[qi].getBoundingClientRect();
    var qx = (qr.left + qr.width / 2 - er.left) / sc, qy = (qr.top + qr.height / 2 - er.top) / sc;
    HD.qGlows.push(add("opacity:" + ((frame >> 4) & 1 ? "1" : ".7") + ";left:" + (qx - 60) + "px;top:" + (qy - 60) + "px;width:120px;height:120px;background:radial-gradient(closest-side,rgba(220,230,255,.42),rgba(180,200,255,0))"));
  }
  for (var i = 0; i < HD.lamps.length; i++) {
    var r = HD.lamps[i].el.getBoundingClientRect();
    if (r.bottom < er.top - 100 || r.top > er.bottom + 100) continue;
    var cx = (r.left + r.width / 2 - er.left) / sc, cy = (r.top + r.height * 0.25 - er.top) / sc, gy = (r.bottom - er.top) / sc;
    add("left:" + (cx - 90) + "px;top:" + (cy - 90) + "px;width:180px;height:180px;background:radial-gradient(closest-side,rgba(255,214,130,.95),rgba(255,170,70,.45) 45%,rgba(255,150,60,0))");
    add("left:" + (cx - 110) + "px;top:" + (gy - 34) + "px;width:220px;height:68px;border-radius:50%;background:radial-gradient(closest-side,rgba(255,190,110,.55),rgba(255,160,60,0))");
  }
  for (var j = 0; j < HD.doors.length; j++) {
    var d = HD.doors[j].getBoundingClientRect();
    if (d.bottom < er.top - 100 || d.top > er.bottom + 100) continue;
    var dx = (d.left + d.width / 2 - er.left) / sc, dy = (d.bottom - er.top) / sc + 14;   // まぐさの下（通り口）
    add("left:" + (dx - 46) + "px;top:" + (dy - 40) + "px;width:92px;height:80px;background:radial-gradient(closest-side,rgba(255,190,110,.75),rgba(255,160,60,0))");
  }
}

// ---------- 戦闘（H-4） ----------
// 見本の battleHD と同じ重ね方：空 → 雲 → 遠くの山並み（ぼかす）→ 傾けた地面 → 木（ぼかす）→ 敵の影 → 敵（光と影）→ 光 → 四すみの暗さ。
// 戦う場所（battleBg）で背景を かえる。今の canvas と同じく、夜の暗さは そうげん（field）だけ。
// 敵の絵は、今の draw() と同じ pix（16倍、りんかく 8px）で写し取り、同じ位置（214,72）に置く。
// 見えるか（点滅・消える）は、今の draw() と同じ決め方を毎フレーム写す：!enemyGone && !(fxBlink > 0 && (frame & 2))
var HDB = { root: null, key: "", shake: null, enemy: null, clouds: [], cloudX: -1, vis: -1 };
function hdbInit() {
  if (HDB.root) return;
  var scr = document.getElementById("screen");
  HDB.root = document.createElement("div");
  HDB.root.id = "hdb";
  HDB.root.style.cssText = "position:absolute;left:0;top:0;width:512px;height:480px;overflow:hidden;transform-origin:0 0;z-index:1;display:none;background:#000";
  scr.insertBefore(HDB.root, scr.firstChild);
}
function hdbEnemyUrl(e) {
  return hdUrl("enemyBig:" + e[7] + e[8], 208, 176, function () { pix(8, 8, SHAPE[e[7]], { X: e[8], o: "#fff" }, 16, 8); });
}
// 戦う場所ごとの色と絵。sky は空、floor は地面の絵、wall は屋内の奥の壁の絵
function hdbStyle(bg, night) {
  var tex = function (kind, key) { return hdUrl("bt:" + kind + key, 32, 32, function () { tile16(kind, key, 0, 0); }); };
  if (bg == "tower") return { inside: 1, floor: tex("tower", "."), wall: tex("tower", "#"), sky: "linear-gradient(#0d0a18,#1d1830 60%,#2a2440)", glow: "rgba(190,170,255,.18)" };
  if (bg == "cave") return { inside: 1, floor: tex("cave", "."), wall: tex("cave", "#"), sky: "linear-gradient(#0b0705,#1d140d 60%,#2a1d12)", glow: "rgba(255,190,120,.2)" };
  if (bg == "shrine") return { inside: 1, floor: tex("shrine", "."), wall: tex("shrine", "#"), sky: "linear-gradient(#090b12,#171b28 60%,#232a3a)", glow: "rgba(170,200,255,.18)" };
  if (bg == "town") return { floor: tex("town", "."), sky: "linear-gradient(#5b8fd6,#a9cff0 55%,#d9ecf7 70%)", ridge: ["linear-gradient(#b08a6a,#c8a888)", "linear-gradient(#9a6a50,#b48468)"], glow: "rgba(255,240,200,.25)" };
  if (night) return { floor: tex("field", "."), sky: "linear-gradient(#0b1430,#22335a 55%,#34466e 70%)", ridge: ["linear-gradient(#2c3a5a,#3a4a6c)", "linear-gradient(#22344a,#2c4256)"], trees: 1, night: 1, glow: "rgba(170,190,255,.12)" };
  return { floor: tex("field", "."), sky: "linear-gradient(#5b8fd6,#a9cff0 55%,#d9ecf7 70%)", ridge: ["linear-gradient(#a7bedb,#cad9ec)", "linear-gradient(#7f9f86,#a3bba0)"], trees: 1, glow: "rgba(255,240,200,.25)" };
}
function hdbBuild(bg, night, e) {
  var r = HDB.root, st = hdbStyle(bg, night);
  r.innerHTML = "";
  HDB.shake = document.createElement("div");
  HDB.shake.style.cssText = "position:absolute;inset:0;perspective:520px;perspective-origin:50% 38%;overflow:hidden;background:" + st.sky;
  r.appendChild(HDB.shake);
  var add = function (css, b) { var d = document.createElement("div"); d.style.cssText = "position:absolute;image-rendering:pixelated;pointer-events:none;" + css; if (b) d.style.background = b; HDB.shake.appendChild(d); return d; };
  HDB.clouds = [];
  if (st.inside) {
    // 屋内：奥の壁（ぼかして暗く）と、左右の柱
    add("left:-40px;top:0;width:592px;height:176px;filter:blur(1.2px) brightness(.55)", "url(" + st.wall + ") 0 0/40px 40px");
    add("left:0;top:120px;width:512px;height:56px", "linear-gradient(transparent,rgba(0,0,0,.55))");
    add("left:24px;top:0;width:44px;height:190px;filter:blur(1.6px) brightness(.7)", "url(" + st.wall + ") 0 0/40px 40px");
    add("left:444px;top:0;width:44px;height:190px;filter:blur(1.6px) brightness(.7)", "url(" + st.wall + ") 0 0/40px 40px");
  } else {
    // 雲（今の canvas と同じく (frame >> 5) % 20 だけ右へ ずれる）
    var cl = [[40, 26, 150], [220, 44, 190], [390, 20, 130]];
    for (var i = 0; i < cl.length; i++) HDB.clouds.push(add("left:" + cl[i][0] + "px;top:" + cl[i][1] + "px;width:" + cl[i][2] + "px;height:" + (cl[i][2] * 0.28) + "px;border-radius:50%;filter:blur(2px);opacity:" + (st.night ? .25 : .85), "radial-gradient(closest-side,#fff,rgba(255,255,255,0))"));
    var ridge = function (top, h, col, blur, pts) { add("left:-20px;top:" + top + "px;width:552px;height:" + h + "px;filter:blur(" + blur + "px);clip-path:polygon(" + pts + ")", col); };
    ridge(92, 74, st.ridge[0], 1.6, "0% 100%,0% 62%,7% 38%,15% 56%,25% 18%,35% 50%,45% 28%,55% 55%,65% 15%,75% 46%,85% 26%,93% 52%,100% 36%,100% 100%");
    ridge(118, 52, st.ridge[1], 1.1, "0% 100%,0% 56%,9% 40%,19% 62%,31% 34%,43% 58%,56% 36%,69% 60%,81% 40%,91% 58%,100% 44%,100% 100%");
  }
  // 地面（奥行き）。見本と同じく、地面の絵を大きく並べて 78度 たおす
  add("left:-1100px;top:166px;width:2712px;height:1400px;transform-origin:50% 0;transform:rotateX(78deg)", "url(" + st.floor + ") 0 0/48px 48px");
  add("left:0;top:166px;width:512px;height:60px;backdrop-filter:blur(2px);-webkit-mask-image:linear-gradient(#000,transparent);mask-image:linear-gradient(#000,transparent)");
  if (st.trees) {
    var tree = hdObjUrl("town", "t");
    var tr = [[0, 120, 84, 1.4], [62, 140, 62, 1.6], [440, 116, 80, 1.4], [418, 146, 52, 1.8]];   // 敵（206〜414）に かからない所
    for (var ti = 0; ti < tr.length; ti++) add("left:" + tr[ti][0] + "px;top:" + tr[ti][1] + "px;width:" + tr[ti][2] + "px;height:" + tr[ti][2] + "px;filter:blur(" + tr[ti][3] + "px)" + (st.night ? " brightness(.55)" : ""), "url(" + tree + ") 0 0/100% 100%");
  }
  if (st.night) add("inset:0;mix-blend-mode:multiply", "rgba(60,70,130,.55)");
  // 敵の足もとの影と、敵（光と影）。位置は今の canvas と同じ（絵の左上 214,72。写し取った絵は りんかくのぶん 8px 大きい）
  add("left:226px;top:214px;width:168px;height:34px;border-radius:50%", "radial-gradient(closest-side,rgba(0,0,0,.45),rgba(0,0,0,0))");
  HDB.enemy = add("left:206px;top:64px;width:208px;height:176px;filter:drop-shadow(0 0 6px rgba(255,236,170,.85)) drop-shadow(0 6px 10px rgba(0,0,0,.35))", "url(" + hdbEnemyUrl(e) + ") 0 0/100% 100%");
  add("inset:0;mix-blend-mode:screen", "radial-gradient(ellipse at 50% 30%," + st.glow + ",transparent 60%)");
  add("inset:0", "radial-gradient(ellipse at center,transparent 58%,rgba(0,0,0," + (st.inside || st.night ? .55 : .35) + "))");
  HDB.cloudX = -1; HDB.vis = -1;
}
function hd2dBattleShow(on) {
  hdbInit();
  var v = on ? "" : "none";
  if (HDB.root.style.display != v) HDB.root.style.display = v;
}
function hd2dBattle(shX, shY) {
  var night = isNight() && battleBg == "field" ? 1 : 0;   // 今の canvas と同じく、夜は そうげんだけ
  var key = battleBg + "," + night + "," + en[7] + "," + en[8];
  if (HDB.key != key) { HDB.key = key; hdbBuild(battleBg, night, en); }
  var k = document.getElementById("c").clientWidth / 512;
  if (k > 0 && Math.abs(k - (HDB.scale || 0)) > 0.001) { HDB.scale = k; HDB.root.style.transform = "scale(" + k + ")"; }
  HDB.shake.style.transform = shX || shY ? "translate(" + shX + "px," + shY + "px)" : "";
  var cx = (frame >> 5) % 20;
  if (HDB.cloudX != cx) { HDB.cloudX = cx; for (var i = 0; i < HDB.clouds.length; i++) HDB.clouds[i].style.transform = "translateX(" + cx + "px)"; }
  var vis = !enemyGone && !(fxBlink > 0 && (frame & 2)) ? 1 : 0;
  if (HDB.vis != vis) { HDB.vis = vis; HDB.enemy.style.visibility = vis ? "" : "hidden"; }
}

// ---------- ウィンドウと文字（12章） ----------
// HD-2D の地図と戦闘のときだけ、ウィンドウと文字を 2倍の細かさの canvas（#ui、1024×960）に描く。
// 今の canvas（512×480）は ドット絵のために ぼかさず引きのばすので、文字が ぎざぎざになるため。
// 描き方（draw() の中の文と座標）は今のまま。描く先の g を #ui に差し替え、#ui の setTransform を いつも2倍にする。
// ウィンドウは半透明で角の丸い形（見本 H-4 の窓と同じ色）。文字は 等幅の日本語の字体の太字（桁を全角の空白で そろえているため 等幅のまま）。
// HD-2D でない画面（タイトル・カジノのゲーム・ミニゲーム・ゆめ・みらいのまち など）は、今の形のまま。カジノの床を歩いているときの窓は町と同じ新しい形（13章）
var UI = { cv: null, g: null, dirty: false };
var UI_FONT = '"BIZ UDGothic","BIZ UDゴシック","Osaka-Mono","Noto Sans Mono CJK JP",monospace';
function uiInit() {
  if (UI.g) return;
  UI.cv = document.getElementById("ui");
  var c = UI.g = UI.cv.getContext("2d");
  var P = CanvasRenderingContext2D.prototype, fontDesc = Object.getOwnPropertyDescriptor(P, "font");
  c.setTransform = function (a, b, cc, d, e, f) { return P.setTransform.call(this, a * 2, b * 2, cc * 2, d * 2, e * 2, f * 2); };
  // 今の draw() が入れる字体（"18px monospace" など）を、読みやすい字体の太字に読みかえる
  Object.defineProperty(c, "font", {
    configurable: true,
    get: function () { return fontDesc.get.call(this); },
    set: function (v) { fontDesc.set.call(this, String(v).replace(/^(bold )?(\d+px) monospace$/, "bold $2 " + UI_FONT)); }
  });
}
function uiUse(on) {
  uiInit();
  if (on) UI.dirty = true;
  else if (UI.dirty) { UI.dirty = false; UI.g.resetTransform(); UI.g.clearRect(0, 0, 1024, 960); }
  return on ? UI.g : null;
}
// 新しい形のウィンドウ。今の box(x, y, w, h) と同じ場所・同じ大きさに描く（中の文字の位置は かえない）
function uiBox(x, y, w, h) {
  var c = UI.g, r = 10;
  c.save();
  c.beginPath();
  c.moveTo(x + 2 + r, y + 2); c.arcTo(x + w - 2, y + 2, x + w - 2, y + h - 2, r); c.arcTo(x + w - 2, y + h - 2, x + 2, y + h - 2, r);
  c.arcTo(x + 2, y + h - 2, x + 2, y + 2, r); c.arcTo(x + 2, y + 2, x + w - 2, y + 2, r); c.closePath();
  // 先に、この窓の形の中に描いてあった物（下の窓と文字）を消す。半透明なので、消さないと下の窓の文字が透けて読みにくかった（12章）
  c.globalCompositeOperation = "destination-out"; c.fillStyle = "#000"; c.fill();
  c.globalCompositeOperation = "source-over";
  c.shadowColor = "rgba(0,0,0,.35)"; c.shadowBlur = 9; c.shadowOffsetY = 3;
  c.fillStyle = "rgba(12,16,34,.76)"; c.fill();
  c.shadowColor = "transparent";
  c.lineWidth = 2; c.strokeStyle = "rgba(255,255,255,.88)"; c.stroke();
  c.restore();
}
