/* 国語演習アプリ
 * data.js（generate.py web で生成）の授業データを使い、授業プリントと同じ問題をブラウザで解く。
 * 進み具合はこのブラウザの localStorage に保存する（使えない環境では保存せずに動く）。
 */
(function () {
  "use strict";

  var D = window.KOKUGO;
  var view = document.getElementById("view");
  var CIRCLED = D.circled;
  var TYPE = {};
  D.types.forEach(function (t) { TYPE[t.code] = t; });
  D.levels.forEach(function (lv) {
    lv.lessons.forEach(function (L) { L.level = lv.key; L.levelName = lv.name; L.unit = lv.unit; L.winter = !!lv.unit; });
  });

  // ------------------------------------------------------------ 保存

  // 基礎はレベル導入前と同じキー（それまでの進み具合を引きつぐ）
  function key(L) { return L.level === "kiso" ? "kokugo:v2:lesson:" + L.no : "kokugo:v2:" + L.level + ":" + L.no; }

  function blankState() {
    return {
      kanji: { ans: [], graded: false, over: {} },
      goku: { ans: [], graded: false, over: {} },
      q: {}, guide: false, read: false
    };
  }

  function load(L) {
    try {
      var s = JSON.parse(localStorage.getItem(key(L)));
      return s && s.kanji ? s : blankState();
    } catch (e) { return blankState(); }
  }

  function save(L, s) {
    try { localStorage.setItem(key(L), JSON.stringify(s)); } catch (e) { /* 保存できなくても続ける */ }
  }

  // ------------------------------------------------------------ 学習した日

  // 答え合わせをした日を「YYYY-MM-DD」（端末の日付）で記録する。ホームのカレンダーと連続日数に使う。
  var DAYS_KEY = "kokugo:v2:days";

  function ymd(d) {
    return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
  }

  function studyDays() {
    try { return JSON.parse(localStorage.getItem(DAYS_KEY)) || {}; } catch (e) { return {}; }
  }

  // 答え合わせの記録：kokugo:v2:log に [{ d: 日付, lv, no, k: 漢字/語句/長文/直し, ok, n }] を追加する（最新500件）
  function logGrade(entry) {
    var log;
    try { log = JSON.parse(localStorage.getItem("kokugo:v2:log")) || []; } catch (e) { log = []; }
    entry.d = ymd(new Date());
    log.push(entry);
    if (log.length > 500) log = log.slice(-500);
    try { localStorage.setItem("kokugo:v2:log", JSON.stringify(log)); } catch (e) { /* 保存できなくても続ける */ }
    // 時間帯ごとの正答率：kokugo:v2:gradehour に { "時(0〜23)": [正解数, 問題数] } で足していく（新しいキー）
    if (entry.n > 0) {
      var gh = gradeHours(), hk = String(new Date().getHours()), v = gh[hk] || [0, 0];
      gh[hk] = [v[0] + (entry.ok || 0), v[1] + entry.n];
      try { localStorage.setItem("kokugo:v2:gradehour", JSON.stringify(gh)); } catch (e) { /* 続ける */ }
    }
  }
  function gradeHours() { try { return JSON.parse(localStorage.getItem("kokugo:v2:gradehour")) || {}; } catch (e) { return {}; } }

  function markStudied() {
    var days = studyDays(), t = ymd(new Date());
    days[t] = (days[t] || 0) + 1;
    try { localStorage.setItem(DAYS_KEY, JSON.stringify(days)); } catch (e) { /* 保存できなくても続ける */ }
  }

  function streak(days) {
    // 今日（まだなら昨日）からさかのぼって、続けて学習した日数
    var d = new Date(), n = 0;
    if (!days[ymd(d)]) d.setDate(d.getDate() - 1);
    while (days[ymd(d)]) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }

  // ------------------------------------------------------------ 学習時間（画面を開いて手を動かしていた時間）

  // 15秒ごとに、画面が見えていて、1分以内に操作があり、学習の画面（授業・カード・ドリルなど）なら15秒を足す。
  // kokugo:v2:studytime に { "日付": 秒 } で保存
  var STUDY_PAGES = ["lesson", "cards", "quiz", "review", "drill", "typedrill", "kinddrill", "write", "words", "puzzle", "usage", "conj", "evgame", "rephrase", "reason", "pairs", "para", "feel", "over", "split", "titleq", "rewrite", "kcmp", "pace", "saku", "oyako", "revmemo", "trap", "gyaku", "exbook"];
  var lastActive = 0;
  ["pointerdown", "keydown", "scroll", "input"].forEach(function (t) { window.addEventListener(t, function () { lastActive = Date.now(); }, { passive: true, capture: true }); });
  function studyTimes() { try { return JSON.parse(localStorage.getItem("kokugo:v2:studytime")) || {}; } catch (e) { return {}; } }
  setInterval(function () {
    if (document.hidden || Date.now() - lastActive > 60000) return;
    if (STUDY_PAGES.indexOf(route().page) < 0) return;
    var t = studyTimes(), d = ymd(new Date());
    t[d] = (t[d] || 0) + 15;
    try { localStorage.setItem("kokugo:v2:studytime", JSON.stringify(t)); } catch (e) { /* 続ける */ }
    // 時間帯：kokugo:v2:studyhour に { "時(0〜23)": 秒 } で足していく（新しいキー）
    var hr = studyHours(), hk = String(new Date().getHours());
    hr[hk] = (hr[hk] || 0) + 15;
    try { localStorage.setItem("kokugo:v2:studyhour", JSON.stringify(hr)); } catch (e) { /* 続ける */ }
  }, 15000);
  // 時間帯ごとの正答率のひとこと（5問以上答え合わせした時間帯が2つ以上あるとき）
  function hcRateNote(zones) {
    var z = zones.filter(function (x) { return x.q >= 5; });
    if (z.length < 2) return '<p class="small muted">正答率は、答え合わせを5問以上した時間帯だけ出します（この機能を入れた日から記録します）。</p>';
    z.sort(function (a, b) { return b.ok / b.q - a.ok / a.q; });
    var a = z[0], b = z[z.length - 1], d = Math.round((a.ok / a.q - b.ok / b.q) * 100);
    return '<p class="small hc-note">' + (d >= 5 ? '<b>' + esc(a.n.replace(/（.*）/, "")) + '</b> の正答率がいちばん高く、<b>' + esc(b.n.replace(/（.*）/, "")) + '</b> より ' + d + 'ポイント高くなっています。集中しやすい時間帯かもしれません。'
      : '時間帯による正答率の差は、あまりありません。') + '</p>';
  }
  function studyHours() { try { return JSON.parse(localStorage.getItem("kokugo:v2:studyhour")) || {}; } catch (e) { return {}; } }
  // 学習時間の時間帯グラフ：1時間ごとの棒グラフ（記録を始めた日からの合計）
  function hourChart() {
    var hr = studyHours(), gh = gradeHours(), tot = 0, mx = 0, i;
    for (i = 0; i < 24; i++) { var v = hr[i] || 0; tot += v; if (v > mx) mx = v; }
    var h = '<section class="panel record hc-box"><h2>学習する時間帯</h2>';
    if (tot < 60) return h + '<p class="muted">まだ時間帯の記録がありません。授業やカードで学習すると、何時ごろに学習しているかがここに出ます（この機能を入れた日から記録します）。</p></section>';
    var bars = "";
    for (i = 0; i < 24; i++) {
      var s = hr[i] || 0, pc = mx ? Math.round(s / mx * 100) : 0;
      bars += '<div class="hc-col' + (s && s === mx ? ' top' : '') + '" title="' + i + '時台 ' + minutesLabel(s) + '"><i style="height:' + pc + '%"></i><span>' + (i % 3 === 0 ? i : '') + '</span></div>';
    }
    var zones = [["朝（5〜11時）", 5, 11], ["昼（12〜16時）", 12, 16], ["夕方（17〜19時）", 17, 19], ["夜（20〜4時）", 20, 28]].map(function (z) {
      var sec = 0; for (var j = z[1]; j <= z[2]; j++) sec += hr[j % 24] || 0;
      var ok = 0, n = 0; for (j = z[1]; j <= z[2]; j++) { var g = gh[j % 24]; if (g) { ok += g[0]; n += g[1]; } }
      return { n: z[0], sec: sec, ok: ok, q: n };
    });
    var top = zones.slice().sort(function (a, b) { return b.sec - a.sec; })[0];
    var peak = 0; for (i = 1; i < 24; i++) if ((hr[i] || 0) > (hr[peak] || 0)) peak = i;
    h += '<p class="small">いちばん多いのは <b>' + peak + '時台</b>（' + minutesLabel(hr[peak]) + '）。時間帯で見ると <b>' + esc(top.n.replace(/（.*）/, "")) + '</b> がいちばん多く、全体の ' + Math.round(top.sec / tot * 100) + '% です。</p>' +
      '<div class="hc-chart" role="img" aria-label="1時間ごとの学習時間の棒グラフ">' + bars + '</div><p class="small muted hc-axis">（時）</p>' +
      '<ul class="hc-zones">' + zones.map(function (z) { return '<li><span>' + esc(z.n) + '</span><b>' + (z.sec >= 60 ? minutesLabel(z.sec) : '―') + '</b><small class="hc-rate">正答率 ' + (z.q >= 5 ? Math.round(z.ok / z.q * 100) + '%（' + z.q + '問）' : '―') + '</small></li>'; }).join("") + '</ul>' + hcRateNote(zones) +
      '<p class="small muted">合計 ' + minutesLabel(tot) + '。画面で手を動かしていた時間を、時刻ごとに足したものです。毎日同じ時間帯に学習すると、習慣になりやすくなります。</p></section>';
    return h;
  }
  function minutesLabel(sec) {
    var m = Math.round((sec || 0) / 60);
    return m >= 60 ? Math.floor(m / 60) + "時間" + (m % 60 ? m % 60 + "分" : "") : m + "分";
  }

  // 連続日数の目標：kokugo:v2:streakgoal に { goal, done: [たっせいした目標] }
  var STREAK_GOALS = [3, 7, 14, 30, 50, 100];
  function streakGoal() { try { return JSON.parse(localStorage.getItem("kokugo:v2:streakgoal")) || null; } catch (e) { return null; } }
  function streakGoalHTML(n) {
    var g = streakGoal();
    var sel = '<select data-act="streak-goal" aria-label="連続日数の目標"><option value="">目標を決める</option>' + STREAK_GOALS.map(function (x) {
      return '<option value="' + x + '"' + (g && g.goal === x ? " selected" : "") + '>' + x + '日れんぞく</option>';
    }).join("") + '</select>';
    if (!g || !g.goal) return '<div class="sg-row">' + sel + '</div>';
    var left = Math.max(0, g.goal - n), pct = Math.min(100, Math.round(n / g.goal * 100));
    if (!left && (g.done || []).indexOf(g.goal) < 0) {
      g.done = (g.done || []).concat([g.goal]);
      try { localStorage.setItem("kokugo:v2:streakgoal", JSON.stringify(g)); } catch (e) { /* 続ける */ }
      setTimeout(function () { toast("🎉 目標の " + g.goal + "日れんぞく をたっせいしました！ 次の目標を決めよう"); }, 400);
    }
    return '<div class="sg-row">' + sel + '<span class="sg-bar" aria-hidden="true"><i style="width:' + pct + '%"></i></span><span class="small">' +
      (left ? 'あと <b>' + left + '</b> 日' : '🎉 たっせい！') + '</span></div>';
  }
  view.addEventListener("change", function (e) {
    var t = e.target;
    if (!t.dataset || t.dataset.act !== "streak-goal") return;
    var g = streakGoal() || { done: [] };
    g.goal = +t.value || null;
    try { localStorage.setItem("kokugo:v2:streakgoal", JSON.stringify(g)); } catch (err) { /* 続ける */ }
    render();
  });

  // この7日間の学習時間（日ごとの小さな棒グラフ）
  function weekTimeChart(times) {
    var days = [], max = 0, total = 0, WD = ["日", "月", "火", "水", "木", "金", "土"];
    for (var i = 6; i >= 0; i--) {
      var d = new Date(); d.setDate(d.getDate() - i);
      var sec = times[ymd(d)] || 0;
      days.push({ d: d, sec: sec }); max = Math.max(max, sec); total += sec;
    }
    if (!total) return "";
    return '<div class="wt-chart" aria-label="この7日間の学習時間"><div class="wt-head"><b>この7日間の学習時間</b><span class="small">合計 ' + minutesLabel(total) + '</span></div><div class="wt-bars">' +
      days.map(function (x, i) {
        var h = Math.round(x.sec / max * 100);
        return '<div class="wt-col' + (i === 6 ? " today" : "") + '" title="' + (x.d.getMonth() + 1) + '/' + x.d.getDate() + '　' + minutesLabel(x.sec) + '">' +
          '<span class="wt-v">' + (x.sec ? Math.round(x.sec / 60) : "") + '</span><span class="wt-bar"><i style="height:' + h + '%"></i></span><span class="wt-d">' + WD[x.d.getDay()] + '</span></div>';
      }).join("") + '</div><p class="muted small">棒の上の数字は分。</p></div>';
  }

  function renderCalendar() {
    var days = studyDays(), total = Object.keys(days).length, times = studyTimes();
    var today = new Date(), WD = ["日", "月", "火", "水", "木", "金", "土"], diary = diaryAll();
    var h = '<section class="study-cal" aria-label="学習カレンダー"><div class="cal-head"><b>学習カレンダー</b>' +
      '<span>連続 <strong>' + streak(days) + '</strong> 日</span><span>これまで ' + total + ' 日</span>' +
      (times[ymd(today)] ? '<span>今日 ' + minutesLabel(times[ymd(today)]) + '</span>' : '') + '</div>' + streakGoalHTML(streak(days)) + '<div class="cal-weeks">';
    // 4週間分（今日がいちばん右下）
    var start = new Date(today); start.setDate(today.getDate() - 27);
    for (var i = 0; i < 28; i++) {
      var d = new Date(start); d.setDate(start.getDate() + i);
      var k = ymd(d), n = days[k] || 0, isToday = i === 27;
      h += '<span role="button" tabindex="0" data-act="cal-diary" data-d="' + k + '" class="cal-day' + (n ? " on" : "") + (n >= 3 ? " many" : "") + (isToday ? " today" : "") + (diary[k] ? " has-diary" : "") + (k === calSel ? " sel" : "") + '" title="' + (d.getMonth() + 1) + '/' + d.getDate() + '（' + WD[d.getDay()] + '）' + (n ? '　答え合わせ' + n + '回' : '') + (times[k] ? '　学習時間' + minutesLabel(times[k]) : '') + '">' +
        '<i>' + d.getDate() + '</i></span>';
    }
    h += '</div>' + diaryBox(days, times, diary) + weekTimeChart(times) + '<p class="muted small">答え合わせをした日に色がつきます（この端末の記録）。日にちを押すと、その日のふり返りを書けます。' +
      (days[ymd(today)] ? '今日も学習できました！' : '今日はまだ答え合わせをしていません。') + '</p></section>';
    return h;
  }

  // ふり返り日記：カレンダーの日を押すと、その日の一言ふり返りを書ける。kokugo:v2:diary に { "YYYY-MM-DD": 文 }
  var calSel = null;
  function diaryAll() { try { return JSON.parse(localStorage.getItem("kokugo:v2:diary")) || {}; } catch (e) { return {}; } }
  function diaryBox(days, times, diary) {
    if (!calSel) return "";
    var p = calSel.split("-"), info = [];
    if (days[calSel]) info.push("答え合わせ " + days[calSel] + "回");
    if (times[calSel]) info.push("学習時間 " + minutesLabel(times[calSel]));
    return '<div class="diary-box"><p class="small"><b>' + (+p[1]) + '/' + (+p[2]) + 'のふり返り</b>　<span class="muted">' + (info.join("・") || "学習の記録なし") + '</span></p>' +
      '<textarea data-diary rows="2" maxlength="80" aria-label="ふり返り（80字まで）" placeholder="例：理由の問題で、根拠を前後からさがせた。">' + esc(diary[calSel] || "") + '</textarea>' +
      '<div class="btn-row"><button class="btn small primary" data-act="diary-save">保存</button>' + (diary[calSel] ? '<button class="btn small" data-act="diary-del">消す</button>' : '') +
      '<button class="btn small" data-act="diary-close">とじる</button></div></div>';
  }
  function diaryClick(el) {
    var act = el.dataset.act, a = diaryAll();
    if (act === "cal-diary") calSel = calSel === el.dataset.d ? null : el.dataset.d;
    else if (act === "diary-save" && calSel) {
      var ta = document.querySelector("textarea[data-diary]"), t = ta ? ta.value.trim().slice(0, 80) : "";
      if (t) a[calSel] = t; else delete a[calSel];
      try { localStorage.setItem("kokugo:v2:diary", JSON.stringify(a)); } catch (e) { /* 続ける */ }
      toast(t ? "ふり返りを保存しました" : "ふり返りを消しました");
    } else if (act === "diary-del" && calSel) {
      delete a[calSel];
      try { localStorage.setItem("kokugo:v2:diary", JSON.stringify(a)); } catch (e) { /* 続ける */ }
      toast("ふり返りを消しました");
    } else if (act === "diary-close") calSel = null;
    else return false;
    var y = window.scrollY; render(); window.scrollTo(0, y);
    if (act === "cal-diary" && calSel) { var t2 = document.querySelector("textarea[data-diary]"); if (t2) t2.focus({ preventScroll: true }); }
    return true;
  }

  // ふり返り日記の一覧（先生・保護者ページ）：月ごとに新しい順で表示し、その月の分を印刷できる
  var dlMonth = null;
  function diaryList() {
    var a = diaryAll(), keys = Object.keys(a).sort().reverse(), days = studyDays(), times = studyTimes();
    var h = '<section class="panel diary-list"><h2>ふり返り日記の一覧</h2>';
    if (!keys.length) return h + '<p class="muted">まだふり返りはありません。ホームの学習カレンダーで日にちを押すと、その日のふり返りを書けます。</p></section>';
    var months = [];
    keys.forEach(function (k) { var m = k.slice(0, 7); if (months.indexOf(m) < 0) months.push(m); });
    var cur = months.indexOf(dlMonth) >= 0 ? dlMonth : months[0];
    var mLabel = function (m) { var p = m.split("-"); return p[0] + "年" + (+p[1]) + "月"; };
    var WD = ["日", "月", "火", "水", "木", "金", "土"];
    h += '<p class="muted">ホームの学習カレンダーで書いたふり返りです（この端末の記録）。面談や声かけの参考に、月ごとに印刷できます。</p>' +
      '<div class="btn-row dl-months">' + months.map(function (m) { return '<button class="btn small' + (m === cur ? ' primary' : '') + '" data-act="dl-month" data-m="' + m + '">' + mLabel(m) + '</button>'; }).join("") + '</div>' +
      '<div class="dl-sheet"><h3 class="dl-title">ふり返り日記（' + mLabel(cur) + '）' + (curProfile().name ? '　' + esc(curProfile().name) : '') + '</h3><ul class="dl-items">' +
      keys.filter(function (k) { return k.slice(0, 7) === cur; }).map(function (k) {
        var d = new Date(k + "T00:00:00"), info = [];
        if (days[k]) info.push("答え合わせ" + days[k] + "回");
        if (times[k]) info.push(minutesLabel(times[k]));
        return '<li><span class="dl-date">' + (d.getMonth() + 1) + '/' + d.getDate() + '（' + WD[d.getDay()] + '）</span><span class="dl-text">' + esc(a[k]) + '</span>' +
          (info.length ? '<span class="dl-info small muted">' + info.join("・") + '</span>' : '') + '</li>';
      }).join("") + '</ul></div><div class="btn-row"><button class="btn" data-act="dl-print">この月を印刷する</button></div></section>';
    return h;
  }

  // ------------------------------------------------------------ 小物

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function norm(s) { return String(s || "").replace(/[\s　]/g, ""); }

  function lineLabel(s, e) { return s === e ? s + "行目" : s + "〜" + e + "行目"; }

  var toastTimer;
  function toast(msg) {
    var t = document.getElementById("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2200);
  }

  function levelOf(k) {
    for (var i = 0; i < D.levels.length; i++) if (D.levels[i].key === k) return D.levels[i];
    return D.levels[0];
  }

  function lessonOf(level, n) {
    var lv = levelOf(level);
    for (var i = 0; i < lv.lessons.length; i++) if (lv.lessons[i].no === n) return lv.lessons[i];
    return null;
  }

  function path(L, step) { return "#/lesson/" + L.level + "/" + L.no + "/" + step; }

  function lastLevel() {
    try { return localStorage.getItem("kokugo:level") || D.levels[0].key; } catch (e) { return D.levels[0].key; }
  }

  function steps(L) {
    var list = [
      { key: "cover", label: "はじめに" },
      { key: "kanji", label: "1 漢字" },
      { key: "goku", label: "2 語句" },
      { key: "guide", label: "3 解き方ガイド" },
      { key: "read", label: "4 長文を読む" }
    ];
    L.passage.questions.forEach(function (q) { list.push({ key: "q" + q.no, label: "問" + q.kanji }); });
    list.push({ key: "result", label: "結果" });
    return list;
  }

  function isDone(st, k) {
    if (k === "kanji" || k === "goku") return st[k].graded;
    if (k === "guide" || k === "read") return st[k];
    if (k[0] === "q") return !!(st.q[k.slice(1)] && st.q[k.slice(1)].graded);
    return false;
  }

  function testItems(T) {
    return T.sections.reduce(function (all, sec) { return all.concat(sec.items); }, []);
  }

  function isRight(it, ans) {
    var a = norm(ans);
    if (!a) return false;
    if (it.accept.some(function (x) { return norm(x) === a; })) return true;
    // 送りがなのゆるい判定：漢字で答える問題で、傍線部のあとの送りがな（ひらがな）まで書いた答えも正解にする
    //   例）「サ」める → 答え「覚」。「覚める」「覚め」も○
    var after = okuri(it);
    return !!after && it.accept.some(function (x) {
      var k = norm(x);
      if (!/[一-龯々]/.test(k) || a.indexOf(k) !== 0) return false;
      var rest = a.slice(k.length);
      return rest.length > 0 && after.indexOf(rest) === 0;
    });
  }

  // 傍線部のすぐあとに続くひらがな（送りがなの候補）
  function okuri(it) {
    var i = -1;
    it.q.forEach(function (g, j) { if (g.u && i < 0) i = j; });
    if (i < 0 || !it.q[i + 1]) return "";
    var m = it.q[i + 1].t.match(/^[ぁ-ゖー]+/);
    return m ? m[0] : "";
  }

  function testScore(L, st, kind) {
    var s = st[kind], ok = 0;
    testItems(L[kind]).forEach(function (it, i) { if (s.over[i] || isRight(it, s.ans[i])) ok++; });
    return ok;
  }

  function segHTML(segs) {
    return segs.map(function (g) {
      var t = esc(g.t);
      if (g.u) t = "<u>" + t + "</u>";
      return g.s ? "<small>" + t + "</small>" : t;
    }).join("");
  }

  function pdfButtons(L, small) {
    var c = small ? "btn small" : "btn";
    return '<a class="' + c + '" href="' + esc(L.pdf.student) + '" download="' + esc(L.download.student) + '">PDF（生徒用）</a>' +
      '<a class="' + c + '" href="' + esc(L.pdf.full) + '" download="' + esc(L.download.full) + '">PDF（解答つき）</a>';
  }

  // ------------------------------------------------------------ ルーティング

  function route() {
    var m = location.hash.match(/^#\/lesson\/([a-z]+)\/(\d+)\/(\w+)/);
    if (m) return { page: "lesson", level: m[1], n: +m[2], step: m[3] };
    m = location.hash.match(/^#\/lesson\/(\d+)\/(\w+)/);   // レベル導入前のURL（基礎）
    if (m) return { page: "lesson", level: "kiso", n: +m[1], step: m[2] };
    m = location.hash.match(/^#\/cards\/([a-z]+)(?:\/(\d+|today|nigate|miss|weak))?(\/test)?/);
    if (m) return { page: "cards", level: m[1], cat: m[2] === undefined ? null : /^\d+$/.test(m[2]) ? +m[2] : m[2], test: !!m[3] };
    m = location.hash.match(/^#\/words(?:\/(cards))?/);
    if (m) return { page: "words", level: lastLevel(), cards: !!m[1] };
    m = location.hash.match(/^#\/bookmarks/);
    if (m) return { page: "bookmarks", level: lastLevel() };
    m = location.hash.match(/^#\/quiz\/([a-z]+)/);
    if (m) return { page: "quiz", level: m[1] };
    m = location.hash.match(/^#\/class\/([a-z]+)/);
    if (m) return { page: "class", level: m[1] };
    m = location.hash.match(/^#\/oyako\/([a-z]+)/);
    if (m) return { page: "oyako", level: m[1] };
    m = location.hash.match(/^#\/gyaku\/([a-z]+)/);
    if (m) return { page: "gyaku", level: m[1] };
    m = location.hash.match(/^#\/trap\/([a-z]+)/);
    if (m) return { page: "trap", level: m[1] };
    m = location.hash.match(/^#\/exbook\/([a-z]+)/);
    if (m) return { page: "exbook", level: m[1] };
    m = location.hash.match(/^#\/revmemo\/([a-z]+)/);
    if (m) return { page: "revmemo", level: m[1] };
    m = location.hash.match(/^#\/saku\/([a-z]+)/);
    if (m) return { page: "saku", level: m[1] };
    m = location.hash.match(/^#\/pace\/([a-z]+)/);
    if (m) return { page: "pace", level: m[1] };
    m = location.hash.match(/^#\/kcmp\/([a-z]+)/);
    if (m) return { page: "kcmp", level: m[1] };
    m = location.hash.match(/^#\/rewrite\/([a-z]+)/);
    if (m) return { page: "rewrite", level: m[1] };
    m = location.hash.match(/^#\/titleq\/([a-z]+)/);
    if (m) return { page: "titleq", level: m[1] };
    m = location.hash.match(/^#\/split\/([a-z]+)/);
    if (m) return { page: "split", level: m[1] };
    m = location.hash.match(/^#\/over\/([a-z]+)/);
    if (m) return { page: "over", level: m[1] };
    m = location.hash.match(/^#\/feel\/([a-z]+)/);
    if (m) return { page: "feel", level: m[1] };
    m = location.hash.match(/^#\/para\/([a-z]+)/);
    if (m) return { page: "para", level: m[1] };
    m = location.hash.match(/^#\/pairs\/([a-z]+)/);
    if (m) return { page: "pairs", level: m[1] };
    m = location.hash.match(/^#\/reason\/([a-z]+)/);
    if (m) return { page: "reason", level: m[1] };
    m = location.hash.match(/^#\/rephrase\/([a-z]+)/);
    if (m) return { page: "rephrase", level: m[1] };
    m = location.hash.match(/^#\/evgame\/([a-z]+)/);
    if (m) return { page: "evgame", level: m[1] };
    m = location.hash.match(/^#\/conj\/([a-z]+)\/(\d+)/);
    if (m) return { page: "conj", level: m[1], n: +m[2] };
    m = location.hash.match(/^#\/puzzle\/([a-z]+)\/(\d+)/);
    if (m) return { page: "puzzle", level: m[1], n: +m[2] };
    m = location.hash.match(/^#\/usage/);
    if (m) return { page: "usage", level: lastLevel() };
    m = location.hash.match(/^#\/profiles/);
    if (m) return { page: "profiles", level: lastLevel() };
    m = location.hash.match(/^#\/write\/([a-z]+)/);
    if (m) return { page: "write", level: m[1] };
    m = location.hash.match(/^#\/kinddrill\/([a-z]+)(?:\/(\d+))?/);
    if (m) return { page: "kinddrill", level: m[1], g: m[2] === undefined ? null : +m[2] };
    m = location.hash.match(/^#\/typedrill\/([a-z]+)/);
    if (m) return { page: "typedrill", level: m[1] };
    m = location.hash.match(/^#\/drill\/([a-z]+)/);
    if (m) return { page: "drill", level: m[1] };
    m = location.hash.match(/^#\/review\/([a-z]+)/);
    if (m) return { page: "review", level: m[1] };
    m = location.hash.match(/^#\/teachers(?:\/([a-z]+))?/);
    if (m) return { page: "teachers", level: m[1] || lastLevel() };
    m = location.hash.match(/^#\/level\/([a-z]+)/);
    return { page: "home", level: m ? m[1] : lastLevel() };
  }

  var lastHash = null;

  function render() {
    var r = route();
    var same = location.hash === lastHash;
    var pas = view.querySelector(".passage");
    var keep = same ? { x: pas ? pas.scrollLeft : null, y: window.scrollY } : null;
    if (!same) document.getElementById("toast").classList.remove("show");
    lastHash = location.hash;
    if (!same) pmTouch(r);
    if (!same) setTimeout(lastPageSave, 0);

    if (r.page === "home") {
      view.innerHTML = renderHome(levelOf(r.level));
    } else if (r.page === "teachers") {
      view.innerHTML = renderTeachers(levelOf(r.level));
    } else if (r.page === "words") {
      view.innerHTML = renderWords(r.cards);
    } else if (r.page === "bookmarks") {
      view.innerHTML = renderBookmarks();
    } else if (r.page === "quiz") {
      view.innerHTML = renderQuiz(levelOf(r.level));
    } else if (r.page === "class") {
      view.innerHTML = renderClass(levelOf(r.level));
    } else if (r.page === "cards") {
      view.innerHTML = renderCards(levelOf(r.level), r.cat, r.test);
    } else if (r.page === "review") {
      view.innerHTML = renderReview(levelOf(r.level));
    } else if (r.page === "evgame") {
      view.innerHTML = renderEvGame(levelOf(r.level));
    } else if (r.page === "oyako") {
      view.innerHTML = renderOyako(levelOf(r.level));
    } else if (r.page === "gyaku") {
      view.innerHTML = renderGyaku(levelOf(r.level));
    } else if (r.page === "trap") {
      view.innerHTML = renderTrap(levelOf(r.level));
    } else if (r.page === "exbook") {
      view.innerHTML = renderExBook(levelOf(r.level));
    } else if (r.page === "revmemo") {
      view.innerHTML = renderRevMemo(levelOf(r.level));
    } else if (r.page === "saku") {
      view.innerHTML = renderSaku(levelOf(r.level));
    } else if (r.page === "pace") {
      view.innerHTML = renderPace(levelOf(r.level));
    } else if (r.page === "kcmp") {
      view.innerHTML = renderKcmp(levelOf(r.level));
    } else if (r.page === "rewrite") {
      view.innerHTML = renderRewrite(levelOf(r.level));
    } else if (r.page === "titleq") {
      view.innerHTML = renderTitleQ(levelOf(r.level));
    } else if (r.page === "split") {
      view.innerHTML = renderSplit(levelOf(r.level));
    } else if (r.page === "over") {
      view.innerHTML = renderOver(levelOf(r.level));
    } else if (r.page === "feel") {
      view.innerHTML = renderReason(levelOf(r.level), "feel");
    } else if (r.page === "para") {
      view.innerHTML = renderPara(levelOf(r.level));
    } else if (r.page === "pairs") {
      view.innerHTML = renderPairs(levelOf(r.level));
    } else if (r.page === "reason") {
      view.innerHTML = renderReason(levelOf(r.level));
    } else if (r.page === "rephrase") {
      view.innerHTML = renderRephrase(levelOf(r.level));
    } else if (r.page === "conj") {
      var CL = lessonOf(r.level, r.n);
      if (!CL) { location.hash = "#/"; return; }
      view.innerHTML = renderConj(CL);
    } else if (r.page === "puzzle") {
      var PL = lessonOf(r.level, r.n);
      if (!PL) { location.hash = "#/"; return; }
      view.innerHTML = renderPuzzle(PL);
    } else if (r.page === "usage") {
      view.innerHTML = renderUsage();
    } else if (r.page === "profiles") {
      view.innerHTML = renderProfiles();
    } else if (r.page === "write") {
      view.innerHTML = renderWrite(levelOf(r.level));
      setupWriteCanvas();
    } else if (r.page === "kinddrill") {
      view.innerHTML = renderKindDrill(levelOf(r.level), r.g);
    } else if (r.page === "typedrill") {
      view.innerHTML = renderTypeDrill(levelOf(r.level));
    } else if (r.page === "drill") {
      view.innerHTML = renderDrill(levelOf(r.level));
    } else {
      var L = lessonOf(r.level, r.n);
      if (!L) { location.hash = "#/"; return; }
      view.innerHTML = renderLesson(L, r.step);
      if (r.step === "read") markReread(L);
    }
    if ((r.page === "drill" && !drillState.pick) || (r.page === "kinddrill" && !kdState.pick) || (r.page === "evgame" && !evg.flash) || (r.page === "typedrill" && !tdState.graded && tdState.part === null && !tdState.type)) {
      // 傍線部が見えるところまで本文を横にスクロールする
      var dp = view.querySelector(".passage"), du = dp && dp.querySelector(".u.active");
      if (dp && du) dp.scrollLeft += du.getBoundingClientRect().left + du.offsetWidth / 2 - (dp.getBoundingClientRect().left + dp.clientWidth / 2);
    }
    if (pendingJump && r.page === "lesson" && r.step === "read") {
      var jl = pendingJump; pendingJump = null;
      setTimeout(function () { gotoLines(jl, jl); }, 50);
    }
    if (keep) {
      var p2 = view.querySelector(".passage");
      if (p2 && keep.x !== null) p2.scrollLeft = keep.x;
      window.scrollTo(0, keep.y);
    } else {
      window.scrollTo(0, 0);
    }
  }


  // ------------------------------------------------------------ 練習メニュー（ホームのたためる一覧）

  // 最後に開いた日は kokugo:v2:pmlast に { ページ名: 日付 }（レベルを問わずページごと）
  var PM_PAGES = ["exbook", "gyaku", "trap", "revmemo", "oyako", "saku", "pace", "kcmp", "rewrite", "titleq", "split", "over", "feel", "para", "typedrill", "kinddrill", "evgame", "reason", "rephrase", "quiz", "usage", "pairs", "write", "words"];
  function pmLast() { try { return JSON.parse(localStorage.getItem("kokugo:v2:pmlast")) || {}; } catch (e) { return {}; } }
  // 日ごとの回数は kokugo:v2:pmdays に { 日付: { ページ名: 開いた回数 } }（14日分だけ残す）
  function pmDays() { try { return JSON.parse(localStorage.getItem("kokugo:v2:pmdays")) || {}; } catch (e) { return {}; } }
  function pmCount(page) {
    var a = pmDays(), t = ymd(new Date()), lim = new Date();
    lim.setDate(lim.getDate() - 13);
    var l = ymd(lim);
    Object.keys(a).forEach(function (d) { if (d < l) delete a[d]; });
    a[t] = a[t] || {};
    a[t][page] = (a[t][page] || 0) + 1;
    try { localStorage.setItem("kokugo:v2:pmdays", JSON.stringify(a)); } catch (e) { /* 続ける */ }
  }
  // この7日間（今日をふくむ）の回数のグラフ
  function pmWeek() {
    var a = pmDays(), d = new Date(), days = [], tot = 0, max = 1, pages = {};
    d.setDate(d.getDate() - 6);
    for (var i = 0; i < 7; i++) {
      var k = ymd(d), n = 0, x = a[k] || {};
      Object.keys(x).forEach(function (p) { n += x[p]; pages[p] = (pages[p] || 0) + x[p]; });
      days.push({ d: k, w: "日月火水木金土"[d.getDay()], n: n });
      tot += n; if (n > max) max = n;
      d.setDate(d.getDate() + 1);
    }
    var h = '<div class="pm-week" aria-label="この7日間に練習ページを開いた回数"><p class="small"><b>この7日間の練習：' + tot + '回</b>';
    var kinds = Object.keys(pages).length;
    h += kinds ? '<span class="muted">（' + kinds + '種類）</span>' : '<span class="muted">（まだありません）</span>';
    h += '</p><div class="pm-bars">';
    days.forEach(function (x, i) {
      h += '<div class="pm-bar' + (i === 6 ? ' today' : '') + '"><span class="pm-n">' + (x.n || '') + '</span><i style="height:' + (x.n ? Math.max(8, Math.round(x.n / max * 100)) : 0) + '%"></i><span class="pm-w">' + (i === 6 ? '今日' : x.w) + '</span></div>';
    });
    return { html: h + '</div></div>', tot: tot };
  }
  function pmTouch(r) {
    if (PM_PAGES.indexOf(r.page) < 0) return;
    pmCount(r.page);
    var a = pmLast(), t = ymd(new Date());
    if (a[r.page] === t) return;
    a[r.page] = t;
    try { localStorage.setItem("kokugo:v2:pmlast", JSON.stringify(a)); } catch (e) { /* 続ける */ }
  }
  function pmDate(d) { var t = ymd(new Date()); if (d === t) return "今日"; var m = d.split("-"); return +m[1] + "/" + +m[2]; }
  function pmGet(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  // それぞれの練習の記録を、短い文字に（記録がなければ空）
  function pmStat(lv, page) {
    var pre = lv.key === "kiso" ? "kokugo:v2:lesson:" : "kokugo:v2:" + lv.key + ":";
    function sumStats(d) { var ok = 0, n = 0; if (d && d.stats) Object.keys(d.stats).forEach(function (k) { ok += d.stats[k].ok || 0; n += d.stats[k].n || 0; }); return n ? "正答率 " + Math.round(ok / n * 100) + "%" : ""; }
    if (page === "typedrill") return sumStats(loadTD(lv));
    if (page === "kinddrill") return sumStats(loadKD(lv));
    if (page === "evgame") { var b = evgBest(lv); return b ? "ベスト " + b + "秒" : ""; }
    if (page === "rewrite") {
      var rw = rwAll(), ro = 0, rn = 0;
      Object.keys(rw).forEach(function (k) { if (k.indexOf(pre) === 0) { rn++; if (rw[k].s === "○") ro++; } });
      return rn ? "○ " + ro + "/" + rn + "問" : "";
    }
    if (page === "titleq") { var tb = tqBest(lv); return tb !== undefined ? "ベスト " + tb + "/10" : ""; }
    if (page === "split") { var sb = spBest(lv); return sb !== undefined ? "ベスト " + sb + "/8" : ""; }
    if (page === "over") { var ob = ovBest(lv); return ob !== undefined ? "ベスト " + ob + "/10" : ""; }
    if (page === "pairs") { var pb = prBest(lv); return pb !== undefined ? "ベスト " + pb + "/10" : ""; }
    if (page === "reason" || page === "feel") {
      var ra = rsAll(page), ok = 0, n = 0;
      Object.keys(ra).forEach(function (k) { if (k.indexOf(pre) === 0) { n++; if (ra[k]) ok++; } });
      return n ? "正解 " + ok + "/" + n + "問" : "";
    }
    if (page === "para") {
      var pq = paAll(), po = 0, pn = 0;
      Object.keys(pq).forEach(function (k) { if (k.indexOf(pre) === 0) { pn++; if (pq[k]) po++; } });
      return pn ? "正解 " + po + "/" + pn + "回" : "";
    }
    if (page === "rephrase") {
      var pa = rpAll(), o = 0, m = 0;
      Object.keys(pa).forEach(function (k) { if (k.indexOf(pre) === 0) { m++; if (pa[k].s === "○") o++; } });
      return m ? "○ " + o + "/" + m + "問" : "";
    }
    if (page === "quiz") { var qm = quizMiss(lv).length; return qm ? "にがて " + qm + "語" : ""; }
    if (page === "usage") { var us = pmGet("kokugo:v2:usage"), um = us && us.miss ? Object.keys(us.miss).length : 0; return um ? "にがて " + um + "語" : ""; }
    if (page === "write") { var w = loadWrite(lv), wk = Object.keys(w).filter(function (k) { return w[k] === "ok"; }).length; return wk ? "書けた " + wk + "字" : ""; }
    if (page === "words") { var aw = allWords().length; return aw ? aw + "語" : ""; }
    return "";
  }
  // 開いているかどうかは kokugo:v2:pmenu（"1" / "0"）。はじめは閉じている
  function practiceMenu(lv) {
    var k = lv.key, open = false;
    try { open = localStorage.getItem("kokugo:v2:pmenu") === "1"; } catch (e) { /* 続ける */ }
    var groups = [
      { name: "長文読解", items: [
        ["#/typedrill/" + k, "×の種類ドリル", "どこが×か・×の種類（A〜F）を当てる"],
        ["#/kinddrill/" + k, "設問の種類別ドリル", "心情・理由・内容説明などを種類ごとに"],
        ["#/gyaku/" + k, "🔄 意味から答える（語句の逆向き）", "意味を見て、ことわざ・慣用句・故事成語をまるごと書く"],
        ["#/trap/" + k, "🪤 ひっかけ選択肢ランキング", "自分が選んでしまった×の選択肢を、多い種類から読み直す"],
        ["#/exbook/" + k, "✏️ 例文づくり帳", "語句テスト・カードで作った自分の例文を分野ごとに見直す・印刷"],
        ["#/revmemo/" + k, "📝 見直しメモの一覧", "書いた「次はこうする」を設問の種類ごとに見直す"],
        ["#/oyako/" + k, "👪 おうちの人と「親子で1問」", "おうちの人がヒントを出しながら1問いっしょに解く"],
        ["#/saku/" + k, "✍️ 語句の使い方作文カード", "まちがえたことわざ・慣用句で短い文を作る"],
        ["#/pace/" + k, "⏱ 長文の時間配分練習", "読む時間と解く時間を分けて計る"],
        ["#/kcmp/" + k, "🔍 漢字の「にた字」くらべカード", "書き取りでまちがえた字と正しい字をならべる"],
        ["#/rewrite/" + k, "🖊 ×の選択肢の書き直し", "×の部分を本文に合うように直す"],
        ["#/titleq/" + k, "🏷 題名あてクイズ", "本文の終わりの部分から題名を当てる"],
        ["#/split/" + k, "／ 選択肢の区切り練習", "選択肢を内容のまとまりで区切る"],
        ["#/over/" + k, "⚠ 言いすぎさがし", "選択肢の言いすぎの部分を見つける"],
        ["#/evgame/" + k, "⏱ 根拠さがしタイムアタック", "根拠の行をできるだけ早くタップ"],
        ["#/reason/" + k, "🔎 理由の文さがし", "理由が書いてある文を選ぶ"],
        ["#/feel/" + k, "💗 心情の文さがし", "気持ちが表れている文を選ぶ"],
        ["#/para/" + k, "📍 筆者の考えの段落さがし", "筆者の考えが書いてある段落を選ぶ"],
        ["#/rephrase/" + k, "✏ 傍線部の言いかえ練習", "傍線部を自分の言葉で言いかえる"]
      ] },
      { name: "漢字・語句", items: [
        ["#/quiz/" + k, "意味クイズ", "ことわざ・慣用句などの意味を4択で"],
        ["#/usage", "使い方クイズ", "正しい使い方の文を選ぶ"],
        ["#/pairs/" + k, "⇔ 反対語・類義語クイズ", "反対・似た意味の言葉を選ぶ"],
        ["#/write/" + k, "✍ 漢字を手で書く", "画面に指で書いて練習"],
        ["#/words", "📒 自分の単語帳", "長文で知らなかった言葉を集める"]
      ] }
    ];
    var n = 0, h = '', last = pmLast();
    groups.forEach(function (g) {
      h += '<h3>' + g.name + '</h3><div class="pm-grid">';
      g.items.forEach(function (it) {
        n++;
        var page = it[0].split("/")[1], rec = pmStat(lv, page), d = last[page];
        h += '<a class="pm-item" href="' + it[0] + '"><b>' + esc(it[1]) + '</b><span>' + esc(it[2]) + '</span>' +
          (rec || d ? '<em class="pm-rec">' + (rec ? esc(rec) : '') + (rec && d ? '・' : '') + (d ? '最後 ' + esc(pmDate(d)) : '') + '</em>' : '') + '</a>';
      });
      h += '</div>';
    });
    var wk = pmWeek();
    return '<details class="panel practice-menu"' + (open ? " open" : "") + '><summary><b>練習メニュー（' + n + '）</b><span class="muted small">　' + (wk.tot ? 'この7日間 ' + wk.tot + '回' : 'ドリル・クイズ・ゲームの一覧') + '</span></summary>' + wk.html + h + '</details>';
  }
  document.addEventListener("toggle", function (e) {
    if (e.target.classList && e.target.classList.contains("tm-box")) tmOpen = e.target.open;
    if (e.target.classList && e.target.classList.contains("practice-menu")) {
      try { localStorage.setItem("kokugo:v2:pmenu", e.target.open ? "1" : "0"); } catch (err) { /* 続ける */ }
    }
  }, true);

  // ------------------------------------------------------------ ホーム

  // ホームの表示の並べかえ：ホームの欄の順番と表示・非表示を選べる。kokugo:v2:homelayout に { order: [欄のキー], hide: { 欄のキー: 1 } }
  var HOME_SECS = [
    { k: "today", name: "今日のメニュー・ゴール", f: function (lv) { return renderTodayMenu(lv); } },
    { k: "kind", name: "設問の種類別おすすめ", f: function (lv) { return kindRecommend(lv); } },
    { k: "bm", name: "しおり・単語帳", f: function () {
      var nb = allBookmarks().length, nw = allWords().length;
      return nb || nw ? '<p class="small bm-home">' + (nb ? '<a href="#/bookmarks">🔖 しおり（' + nb + '）を見る</a>' : '') + (nb && nw ? '　' : '') +
        (nw ? '<a href="#/words">📒 自分の単語帳（' + nw + '語）</a>' : '') + '</p>' : '';
    } },
    { k: "goal", name: "今週のめあて", f: function () { return renderGoal(); } },
    { k: "time", name: "学習時間の目標", f: function () { return renderTimeGoal(); } },
    { k: "cal", name: "学習カレンダー", f: function () { return renderCalendar(); } },
    { k: "seal", name: "今週のがんばりシール", f: function () { return sealBoard(); } },
    { k: "wcmp", name: "先週とくらべて", f: function () { return weekCompare(); } },
    { k: "badges", name: "バッジ", f: function () { return renderBadges(); } },
    { k: "review", name: "まちがい直しのお知らせ", f: function (lv) { return reviewBanner(lv); } },
    { k: "redo", name: "長文の解き直し予定", f: function () { return redoBox(); } },
    { k: "cards", name: "暗記カード", f: function (lv) {
      return '<a class="teacher-banner cards-banner" href="#/cards/' + lv.key + '"><b>暗記カード（' + esc(lv.name) + '）</b>' +
        '<span>これまでの回の漢字・語句をカードにしました。めくって答えを確かめ、「覚えた」をつけていこう。</span></a>' + weakHome(lv);
    } },
    { k: "pmenu", name: "練習メニュー", f: function (lv) { return practiceMenu(lv); } }
  ];
  function homeLayout() {
    var x = null; try { x = JSON.parse(localStorage.getItem("kokugo:v2:homelayout")); } catch (e) { x = null; }
    x = x && typeof x === "object" ? x : {};
    var all = HOME_SECS.map(function (s) { return s.k; }), order = (Array.isArray(x.order) ? x.order : []).filter(function (k) { return all.indexOf(k) >= 0; });
    all.forEach(function (k) { if (order.indexOf(k) < 0) order.push(k); });
    return { order: order, hide: x.hide && typeof x.hide === "object" ? x.hide : {} };
  }
  function homeLayoutSave(x) { try { localStorage.setItem("kokugo:v2:homelayout", JSON.stringify(x)); } catch (e) { /* 続ける */ } }
  var hlOpen = false;
  function homeSections(lv) {
    var lay = homeLayout(), byK = {};
    HOME_SECS.forEach(function (s) { byK[s.k] = s; });
    var h = lay.order.filter(function (k) { return !lay.hide[k]; }).map(function (k) { return byK[k].f(lv); }).join("");
    var nh = lay.order.filter(function (k) { return lay.hide[k]; }).length;
    h += '<div class="hl-box"><button class="linkbtn small" data-act="hl-open" aria-expanded="' + hlOpen + '">⚙ ホームの表示を変える' + (nh ? '（' + nh + 'つ非表示）' : '') + '</button>';
    if (hlOpen) {
      h += '<div class="panel hl-panel"><p class="small muted">ホームに出す欄を選び、▲▼で順番を変えられます（このブラウザだけに保存）。</p><ol class="hl-list">' +
        lay.order.map(function (k, i) {
          return '<li><label><input type="checkbox" data-act="hl-show" data-k="' + k + '"' + (lay.hide[k] ? '' : ' checked') + '> ' + esc(byK[k].name) + '</label>' +
            '<span class="hl-mv"><button class="btn small" data-act="hl-mv" data-k="' + k + '" data-d="-1" aria-label="' + esc(byK[k].name) + 'を上へ"' + (i ? '' : ' disabled') + '>▲</button>' +
            '<button class="btn small" data-act="hl-mv" data-k="' + k + '" data-d="1" aria-label="' + esc(byK[k].name) + 'を下へ"' + (i < lay.order.length - 1 ? '' : ' disabled') + '>▼</button></span></li>';
        }).join("") + '</ol><div class="btn-row"><button class="btn small" data-act="hl-reset">はじめの表示にもどす</button><button class="btn small primary" data-act="hl-open">閉じる</button></div></div>';
    }
    return h + '</div>';
  }
  // 長文の解き直し予定：答え合わせで×だった設問を、3日後・1週間後に解き直す。
  // kokugo:v2:redo に { "レベル|回|問": { d: "×だった日／前に正解した日", s: 0〜1（すんだ回数） } }（新しいキー）
  var REDO_GAP = [3, 7];
  function redoAll() { try { return JSON.parse(localStorage.getItem("kokugo:v2:redo")) || {}; } catch (e) { return {}; } }
  function redoSave(a) { try { localStorage.setItem("kokugo:v2:redo", JSON.stringify(a)); } catch (e) { /* 続ける */ } }
  function redoDue(x) { var t = new Date(x.d + "T00:00:00"); t.setDate(t.getDate() + REDO_GAP[x.s] ); return ymd(t); }
  function redoGraded(L, no, right) {
    var a = redoAll(), k = L.level + "|" + L.no + "|" + no, x = a[k], today = ymd(new Date());
    if (!x) { if (!right) { a[k] = { d: today, s: 0 }; redoSave(a); } return; }
    if (today < redoDue(x)) return;          // 予定の日より前に解いた分は数えない
    if (!right) a[k] = { d: today, s: 0 };
    else if (x.s + 1 >= REDO_GAP.length) { delete a[k]; var dn = +(localStorage.getItem("kokugo:v2:redodone") || 0); try { localStorage.setItem("kokugo:v2:redodone", String(dn + 1)); } catch (e) { /* 続ける */ } toast("解き直し完了！ この問題はもうだいじょうぶ"); }
    else a[k] = { d: today, s: x.s + 1 };
    redoSave(a);
  }
  function redoList() {
    var a = redoAll(), out = [];
    Object.keys(a).forEach(function (k) {
      var p = k.split("|"), L = lessonOf(p[0], +p[1]);
      if (!L) return;
      var Q = L.passage.questions.filter(function (q) { return q.no === +p[2]; })[0];
      if (Q) out.push({ k: k, L: L, Q: Q, x: a[k], due: redoDue(a[k]) });
    });
    return out.sort(function (p, q) { return p.due < q.due ? -1 : p.due > q.due ? 1 : 0; });
  }
  function redoBox() {
    var list = redoList(); if (!list.length) return "";
    var today = ymd(new Date()), due = list.filter(function (x) { return x.due <= today; }), later = list.filter(function (x) { return x.due > today; });
    var md = function (s) { var p = s.split("-"); return +p[1] + "/" + +p[2]; };
    var h = '<section class="panel redo-box"><h2>🔁 長文の解き直し予定</h2>';
    var kinds = {}; due.forEach(function (x) { kinds[x.Q.kind] = (kinds[x.Q.kind] || 0) + 1; });
    var kk = Object.keys(kinds).filter(function (k) { return kinds[k] >= 2; });
    if (kk.length) h += '<div class="redo-kinds"><span class="small">同じ種類をまとめて解く：</span>' + kk.map(function (k) { return '<button class="btn small" data-act="redo-kind" data-kind="' + esc(k) + '">' + esc(k) + '（' + kinds[k] + '問）</button>'; }).join("") + '</div>';
    if (due.length) h += '<p class="small">今日解き直す問題が <b>' + due.length + '問</b> あります。×だった問題を、3日後と1週間後にもう一度解くと、根拠の見つけ方が身につきます。</p><ul class="redo-list">' +
      due.slice(0, 5).map(function (x) {
        return '<li><span><b>' + esc(x.L.levelName) + ' ' + esc(noLabel(x.L)) + ' 問' + esc(x.Q.kanji) + '</b><small>' + esc(x.L.passage.title) + '・' + (x.x.s ? '2回目（1週間後）' : '1回目（3日後）') + '</small></span>' +
          '<button class="btn small primary" data-act="redo-go" data-k="' + esc(x.k) + '">解き直す</button></li>';
      }).join("") + '</ul>' + (due.length > 5 ? '<p class="small muted">ほかに ' + (due.length - 5) + '問あります。</p>' : '');
    else h += '<p class="small">今日の解き直しはありません。</p>';
    if (later.length) h += '<p class="small muted">これからの予定：' + later.slice(0, 4).map(function (x) { return md(x.due) + ' ' + esc(noLabel(x.L)) + '問' + esc(x.Q.kanji); }).join("、") + (later.length > 4 ? ' ほか' + (later.length - 4) + '問' : '') + '</p>';
    var dn = +(localStorage.getItem("kokugo:v2:redodone") || 0);
    return h + (dn ? '<p class="small muted">これまでに解き直しを終えた問題：' + dn + '問</p>' : '') + '</section>';
  }
  // 同じ種類をまとめて解く：今日までの解き直しのうち、選んだ種類の設問を順番に開く（画面を閉じると終わる）
  var redoQ = null;
  function redoOpen(k) {
    var p = k.split("|"), L = lessonOf(p[0], +p[1]); if (!L) return;
    var st = load(L); if (st.q) delete st.q[p[2]]; save(L, st);
    location.hash = path(L, "q" + p[2]);
  }
  function redoQBar(L, no, qs) {
    if (!redoQ) return "";
    var k = L.level + "|" + L.no + "|" + no, i = redoQ.keys.indexOf(k);
    if (i < 0) return "";
    var left = redoQ.keys.length - i - 1;
    return '<div class="panel redoq-bar"><b>🔁 「' + esc(redoQ.kind) + '」をまとめて解き直し中　' + (i + 1) + ' / ' + redoQ.keys.length + '問</b>' +
      (qs.graded ? (left ? '<button class="btn small primary" data-act="redoq-next" data-i="' + (i + 1) + '">次の「' + esc(redoQ.kind) + '」へ（あと' + left + '問）</button>' : '<span class="small">これで最後です。おつかれさま！</span><button class="btn small" data-act="redoq-end">おわる</button>') : '<span class="small muted">答え合わせをすると、次の問題に進めます。</span>') + '</div>';
  }
  view.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest('[data-act="redo-kind"],[data-act="redoq-next"],[data-act="redoq-end"]');
    if (!b) return;
    var act = b.dataset.act;
    if (act === "redo-kind") {
      var today = ymd(new Date()), kind = b.dataset.kind;
      var keys = redoList().filter(function (x) { return x.due <= today && x.Q.kind === kind; }).map(function (x) { return x.k; });
      if (!keys.length) return;
      redoQ = { kind: kind, keys: keys }; redoOpen(keys[0]);
    } else if (act === "redoq-next" && redoQ) redoOpen(redoQ.keys[+b.dataset.i]);
    else if (act === "redoq-end") { redoQ = null; location.hash = "#/"; }
  });
  view.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest('[data-act="redo-go"]');
    if (!b) return;
    var p = b.dataset.k.split("|"), L = lessonOf(p[0], +p[1]);
    if (!L) return;
    var st = load(L); if (st.q) delete st.q[p[2]]; save(L, st);
    location.hash = path(L, "q" + p[2]);
  });

  // 読む前の予想：題名と最初の段落だけを見て、どんな話かを1行で予想する。結果の画面で、読み終えたあとの自分の感想とくらべる。
  // kokugo:v2:yoso に { "レベル|回": { t: 予想, d: 日付, r: 0〜2（読んだあとの自己評価：ぴったり・半分・ちがった） } }（新しいキー）
  function yosoAll() { try { return JSON.parse(localStorage.getItem("kokugo:v2:yoso")) || {}; } catch (e) { return {}; } }
  function yosoSave(a) { try { localStorage.setItem("kokugo:v2:yoso", JSON.stringify(a)); } catch (e) { /* 続ける */ } }
  var YOSO_R = ["ぴったり当たった", "半分くらい当たった", "思っていた話とちがった"];
  function yosoBox(L) {
    var y = yosoAll()[L.level + "|" + L.no], pa = paragraphs(L.passage)[0];
    var first = L.passage.lines.slice(pa.s - 1, pa.e).map(function (line) { return line.map(function (g) { return g.t; }).join(""); }).join("");
    var h = '<details class="panel ys-box"' + (y ? '' : ' open') + '><summary>🔮 読む前の予想' + (y ? '　<span class="small ys-done">予想：' + esc(y.t) + '</span>' : '') + '</summary>' +
      '<p class="small muted">題名と最初の段落だけを読んで、どんな話（文章）になりそうか、1行で予想しよう。読み終えたら、結果の画面でくらべます。</p>' +
      '<div class="ys-first"><b>' + esc(L.passage.kind) + '「' + esc(L.passage.title) + '」</b><p>' + esc(first) + '</p></div>' +
      '<label class="small ys-lab">予想（1行）<input type="text" class="ys-in" maxlength="60" value="' + esc(y ? y.t : "") + '" placeholder="例：主人公が友だちとけんかして、仲直りする話"></label>' +
      '<div class="btn-row"><button class="btn small primary" data-act="ys-save" data-lv="' + L.level + '" data-no="' + L.no + '">予想を保存</button></div></details>';
    return h;
  }
  function yosoReview(L) {
    var y = yosoAll()[L.level + "|" + L.no];
    if (!y) return "";
    var r = typeof y.r === "number" ? y.r : -1;
    var msg = r === 0 ? '題名と書き出しから、話の中心をつかめていました。この読み方を続けよう。' : r === 1 ? '大まかな方向は合っていました。どこからずれたのか、本文で話が変わるところをさがしてみよう。' : r === 2 ? '予想とちがった所こそ、筆者や作者が伝えたかった所かもしれません。どこで「あれ？」と思ったかを思い出そう。' : '読み終えた今、予想は当たっていましたか？ 近いものを選ぼう。';
    return '<div class="panel ys-rev"><h3>🔮 読む前の予想とくらべよう</h3><p>読む前の予想：<b>' + esc(y.t) + '</b></p><div class="btn-row ys-rate">' +
      YOSO_R.map(function (t, i) { return '<button class="btn small' + (i === r ? ' primary' : '') + '" data-act="ys-rate" data-lv="' + L.level + '" data-no="' + L.no + '" data-r="' + i + '" aria-pressed="' + (i === r) + '">' + t + '</button>'; }).join("") +
      '</div><p class="small muted">' + msg + '</p></div>';
  }
  view.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest('[data-act="ys-save"],[data-act="ys-rate"]');
    if (!b) return;
    var a = yosoAll(), k = b.dataset.lv + "|" + b.dataset.no, y = window.scrollY;
    if (b.dataset.act === "ys-save") {
      var inp = b.closest(".ys-box").querySelector(".ys-in"), t = inp ? inp.value.trim() : "";
      if (!t) { toast("予想を1行で書こう"); if (inp) inp.focus(); return; }
      a[k] = { t: t, d: ymd(new Date()), r: a[k] && typeof a[k].r === "number" ? a[k].r : undefined }; yosoSave(a); toast("予想を保存しました。読み終えたら結果の画面でくらべよう");
    } else { if (!a[k]) return; a[k].r = +b.dataset.r; yosoSave(a); }
    render(); window.scrollTo(0, y);
  });

  // 保護者向け「声かけのヒント」：今週（月曜〜今日）と先週の同じ日数のようす、冬休みのおくれ、今週ひっかかった×の種類、解き直しの予定から、声かけの例を出す
  var VOICE_TYPE = {
    A: "「その答え、本文のどこに書いてあった？ 指でさしてみて」と、根拠の場所をいっしょにさがす声かけを。",
    B: "「本文では、うれしかったの？ くやしかったの？」と、気持ちの向きを一言で言わせてみましょう。",
    C: "「『必ず』『すべて』みたいな強いことばが入ってない？」と、選択肢の言いきりに気づかせる声かけを。",
    D: "「この気持ちになったのは、だれ？」と、主語（だれが）を確かめる習慣をほめながら続けましょう。",
    E: "「どうしてそうなったの？ 『から』でつないで言ってみて」と、理由のつながりを口で説明させてみましょう。",
    F: "「それは、どの場面のこと？ 前？ あと？」と、傍線部のまわりの場面にしぼる声かけを。"
  };
  function voiceHints(lv) {
    var w = weekRange(), today = new Date(), days = studyDays(), tm = studyTimes(), log;
    try { log = JSON.parse(localStorage.getItem("kokugo:v2:log")) || []; } catch (e) { log = []; }
    var span = Math.floor((new Date(ymd(today)) - new Date(ymd(w.mon))) / 86400000) + 1;
    function sum(off) {
      var from = new Date(w.mon); from.setDate(from.getDate() + off);
      var r = { d: 0, sec: 0, ok: 0, n: 0, nos: {} }, ks = {};
      for (var i = 0; i < span; i++) {
        var d = new Date(from); d.setDate(from.getDate() + i); var k = ymd(d); ks[k] = 1;
        if (days[k] || (tm[k] || 0) >= 60) r.d++; r.sec += tm[k] || 0;
      }
      log.forEach(function (x) { if (ks[x.d] && x.n) { r.ok += x.ok || 0; r.n += x.n; if (x.lv === lv.key && x.no) r.nos[x.no] = 1; } });
      return r;
    }
    var a = sum(-7), b = sum(0), hints = [];
    var ra = a.n >= 5 ? Math.round(a.ok / a.n * 100) : null, rb = b.n >= 5 ? Math.round(b.ok / b.n * 100) : null;
    // ペース
    if (!b.d) hints.push({ k: "ペース", s: "今週はまだ学習の記録がありません。", v: "「今日は1つだけ、漢字テストだけやってみようか」と、小さく始める声かけを。いっしょに画面を開くのも効果的です。" });
    else if (b.d > a.d) hints.push({ k: "ペース", s: "先週より学習した日がふえています（" + a.d + "日 → " + b.d + "日）。", v: (b.d >= 4 ? "「今週は毎日のように開いているね」" : "「先週よりたくさん取り組めているね」") + "と、続けていること自体をほめましょう。点数より回数をほめると習慣になります。" });
    else if (b.d < a.d) hints.push({ k: "ペース", s: "先週より学習した日が少なめです（" + a.d + "日 → " + b.d + "日）。", v: "「今週いそがしかったね。どの時間ならできそう？」と、責めずに時間をいっしょに決めましょう。" });
    else hints.push({ k: "ペース", s: "先週と同じくらいのペースです（" + b.d + "日）。", v: "「先週と同じだけ続いているね」と、安定していることを認める声かけを。" });
    // 冬休みのおくれ
    if (lv.winter || lv.unit === "日") {
      var st0 = getStart(lv);
      if (st0) {
        var total = lv.lessons.length, done = lv.lessons.filter(dayDone).length;
        var planned = Math.min(total, Math.max(0, Math.floor((new Date(ymd(today)) - new Date(st0)) / 86400000) + 1));
        if (planned - done >= 2) hints.push({ k: "おくれ", s: "冬休みテキストが予定より " + (planned - done) + "日分おくれています。", v: "「全部取りもどさなくていいよ。今日は1日分＋漢字だけにしよう」と、目標を小さく区切ってあげましょう（「おくれ取りもどしプラン」も参考に）。" });
        else if (done && done >= planned) hints.push({ k: "おくれ", s: "冬休みテキストは予定どおり進んでいます（" + done + " / " + total + "日）。", v: "「計画どおりだね、すごい」と、計画を守れていることをほめましょう。" });
      }
    }
    // のびた所
    if (ra !== null && rb !== null && rb - ra >= 5) hints.push({ k: "のびた所", s: "答え合わせの正答率が上がっています（" + ra + "% → " + rb + "%）。", v: "「正しく選べる問題がふえたね。どうやって選んだの？」と、やり方を本人に説明してもらうと、力が定着します。" });
    else if (b.sec - a.sec >= 600) hints.push({ k: "のびた所", s: "学習時間がふえています（" + minutesLabel(a.sec) + " → " + minutesLabel(b.sec) + "）。", v: "「集中してやる時間が長くなったね」と、取り組む姿勢をほめましょう。" });
    else if (ra !== null && rb !== null && ra - rb >= 10) hints.push({ k: "正答率", s: "正答率が先週より下がっています（" + ra + "% → " + rb + "%）。", v: "「むずかしい回だったのかな。どの問題でまよった？」と、点数ではなく、まよった所を聞く声かけを。" });
    // 今週ひっかかった×の種類
    var fell = {}, nos = Object.keys(b.nos), src = "今週";
    function countFell(L) {
      var st = load(L);
      L.passage.questions.forEach(function (Q) {
        var qs = st.q[Q.no]; if (!qs || !qs.graded) return;
        Q.choices.forEach(function (c) { if (!c.ok && qs.pick === c.kana) fell[c.type] = (fell[c.type] || 0) + 1; });
      });
    }
    nos.forEach(function (no) { var L = lessonOf(lv.key, +no); if (L) countFell(L); });
    if (!Object.keys(fell).length) { src = "これまで"; lv.lessons.forEach(countFell); }
    var worst = Object.keys(fell).sort(function (x, y) { return fell[y] - fell[x]; })[0];
    if (worst && TYPE[worst] && VOICE_TYPE[worst]) hints.push({ k: "多い×", s: src + "いちばん多くひっかかった×の種類は「" + worst + "　" + TYPE[worst].name + "」（" + fell[worst] + "回）です。", v: VOICE_TYPE[worst] });
    // 解き直し
    var due = redoList().filter(function (x) { return x.L.level === lv.key && x.due <= ymd(today); }).length;
    if (due) hints.push({ k: "解き直し", s: "解き直しの日が来た長文の設問が " + due + "問あります。", v: "「前に×だった問題、今ならできるか試してみる？」と、ゲーム感覚で声をかけましょう。できたら大いにほめてください。" });
    var name = curProfile().name;
    return '<section class="panel record vh-box"><h2>💬 声かけのヒント（' + esc(lv.name) + '）</h2><p class="small muted">' + (name ? esc(name) + 'さんの' : '') + '今週（月曜〜今日）と先週の同じ日数のようすから、声かけの例を出しています。点数よりも、続けたこと・考え方をほめるのがコツです。</p>' +
      '<ul class="vh-list">' + hints.map(function (x) { return '<li><span class="vh-k">' + esc(x.k) + '</span><div><p class="vh-s">' + esc(x.s) + '</p><p class="vh-v">' + esc(x.v) + '</p></div></li>'; }).join("") + '</ul>' +
      '<div class="btn-row"><button class="btn small" data-act="vh-print">🖨 A4 1枚に印刷（冷蔵庫などにはれます）</button></div>' +
      '<div class="vh-sheet"><h2>今週の声かけメモ' + (name ? '　' + esc(name) + 'さん' : '') + '</h2>' +
      '<p class="vh-sub">' + (w.mon.getMonth() + 1) + '/' + w.mon.getDate() + '〜' + (w.sun.getMonth() + 1) + '/' + w.sun.getDate() + '　' + esc(lv.name) + '　作成日 ' + ymd(today) + '</p>' +
      '<ol class="vh-plist">' + hints.map(function (x) { return '<li><b>【' + esc(x.k) + '】</b>' + esc(x.s) + '<p>' + esc(x.v) + '</p></li>'; }).join("") + '</ol>' +
      '<div class="vh-pmemo"><b>今週ほめたこと・話したこと</b><span></span><span></span><span></span></div>' +
      '<p class="vh-pnote">点数よりも、続けたこと・考え方をほめるのがコツです。</p></div></section>';
  }
  view.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest('[data-act="vh-print"]'); if (!b) return;
    var sh = b.closest(".vh-box").querySelector(".vh-sheet"); if (!sh) return;
    var root = document.createElement("div");
    root.id = "vh-print-root"; root.innerHTML = sh.outerHTML; document.body.appendChild(root);
    document.body.classList.add("printing-vh"); window.print();
    setTimeout(function () { document.body.classList.remove("printing-vh"); if (root.parentNode) root.parentNode.removeChild(root); }, 500);
  });

  // 先生・保護者ページ：読む前の予想のふり返り一覧（このレベル）。回ごとの予想と自己評価、「ぴったり・半分・ちがった」の割合
  function yosoTeacher(lv) {
    var a = yosoAll(), rows = [];
    lv.lessons.forEach(function (L) { var y = a[L.level + "|" + L.no]; if (y && y.t) rows.push({ L: L, y: y }); });
    if (!rows.length) return "";
    var cnt = [0, 0, 0], rated = 0;
    rows.forEach(function (x) { if (typeof x.y.r === "number" && cnt[x.y.r] !== undefined) { cnt[x.y.r]++; rated++; } });
    var lab = ["ぴったり", "半分", "ちがった"];
    var h = '<section class="panel record ys-teacher"><h2>🔮 読む前の予想のふり返り（' + esc(lv.name) + '）</h2>' +
      '<p class="small">予想を書いた長文 <b>' + rows.length + '題</b>' + (rated ? '。ふり返りをした ' + rated + '題の内訳：' : '') + '</p>';
    if (rated) h += '<div class="ys-bars">' + cnt.map(function (n, i) {
      var pc = Math.round(n / rated * 100);
      return '<div class="ys-bar-row"><span>' + lab[i] + '</span><span class="ys-bar"><i class="r' + i + '" style="width:' + pc + '%"></i></span><span>' + n + '題（' + pc + '%）</span></div>';
    }).join("") + '</div>';
    h += '<div class="table-wrap"><table class="dl-table ys-table"><thead><tr><th>' + (lv.unit || '回') + '</th><th>長文</th><th>読む前の予想</th><th>ふり返り</th></tr></thead><tbody>' +
      rows.map(function (x) {
        var r = typeof x.y.r === "number" ? x.y.r : -1;
        return '<tr><td>' + noLabel(x.L) + '</td><td>' + esc(x.L.passage.kind) + '「' + esc(x.L.passage.title) + '」</td><td>' + esc(x.y.t) + '</td><td class="ys-r' + r + '">' + (r >= 0 ? lab[r] : '<span class="muted">まだ</span>') + '</td></tr>';
      }).join("") + '</tbody></table></div>';
    var msg = !rated ? '結果の画面で「ぴったり・半分・ちがった」を選ぶと、ここに割合が出ます。' : cnt[0] / rated >= 0.5 ? '題名と書き出しから話の中心をつかむ力がついています。予想の理由をたずねてみてください。' : cnt[2] / rated >= 0.5 ? '予想がはずれやすいようです。題名のことばに注目して、「何についての話か」を一言で言う練習をすすめてください。' : '予想と本文をくらべる習慣がついてきています。ちがった所はどこかを話し合うと読みが深まります。';
    return h + '<p class="small muted">' + msg + '</p></section>';
  }

  // 先生・保護者ページ：長文の解き直し予定の残り（このレベル）と、これまでに終えた数
  function redoTeacher(lv) {
    var list = redoList().filter(function (x) { return x.L.level === lv.key; }), today = ymd(new Date());
    var dn = +(localStorage.getItem("kokugo:v2:redodone") || 0);
    var h = '<section class="panel record rdt-box"><h2>長文の解き直し予定（' + esc(lv.name) + '）</h2>';
    if (!list.length && !dn) return h + '<p class="muted">まだ解き直しの予定はありません。長文で×だった設問は、3日後と1週間後に解き直す予定としてホームに出ます。</p></section>';
    var due = list.filter(function (x) { return x.due <= today; }), late = due.filter(function (x) { return x.due < today; });
    h += '<ul class="rdt-nums"><li>のこり<b>' + list.length + '問</b></li><li>今日まで<b>' + due.length + '問</b></li><li>終えた<small>（全レベル）</small><b>' + dn + '問</b></li></ul>';
    if (list.length) {
      var md = function (s) { var p = s.split("-"); return +p[1] + "/" + +p[2]; };
      h += '<div class="table-wrap"><table class="dl-table rdt-table"><thead><tr><th>設問</th><th>段階</th><th>予定日</th></tr></thead><tbody>' +
        list.slice(0, 15).map(function (x) {
          return '<tr><td><a href="' + path(x.L, "q" + x.Q.no) + '">' + esc(noLabel(x.L)) + ' 問' + esc(x.Q.kanji) + '</a><br><small class="muted">' + esc(x.Q.kind) + '</small></td><td>' + (x.x.s ? '2回目' : '1回目') + '</td><td' + (x.due < today ? ' class="rdt-late"' : '') + '>' + md(x.due) + (x.due < today ? '（すぎています）' : x.due === today ? '（今日）' : '') + '</td></tr>';
        }).join("") + '</tbody></table></div>' + (list.length > 15 ? '<p class="small muted">予定日の早い15問を表示しています。</p>' : '');
    }
    h += '<p class="small muted">×だった設問を、3日後（1回目）と1週間後（2回目）に解き直します。' + (late.length ? '予定日をすぎた設問が ' + late.length + '問あります。声をかけてあげてください。' : '') + '</p></section>';
    return h;
  }

  // 暗記カードの分野ごとの覚えた割合：分野（漢字の書き取り・ことわざ など）ごとに、覚えた枚数の割合を横棒グラフで見せる
  function cardFieldChart(lv) {
    var decks = cardDecks(lv), known = loadKnown(lv), tk = 0, tn = 0;
    var rows = decks.map(function (d) {
      var k = d.cards.filter(function (c) { return known[c.id]; }).length; tk += k; tn += d.cards.length;
      return { name: d.name, k: k, n: d.cards.length, r: d.cards.length ? k / d.cards.length : 0 };
    }).filter(function (x) { return x.n; });
    if (!rows.length) return "";
    var h = '<section class="panel record cfc-box"><h2>暗記カード 分野ごとの覚えた割合（' + esc(lv.name) + '）</h2>';
    if (!tk) return h + '<p class="muted">まだ「覚えた」にしたカードがありません。暗記カードで「覚えた」を押すと、ここに分野ごとの割合が出ます。</p></section>';
    var low = rows.slice().sort(function (a, b) { return a.r - b.r; })[0], high = rows.slice().sort(function (a, b) { return b.r - a.r; })[0];
    h += '<p class="small">全体で <b>' + tk + ' / ' + tn + '枚（' + Math.round(tk / tn * 100) + '%）</b> 覚えました。いちばん進んでいるのは <b>' + esc(high.name) + '</b>、これからなのは <b>' + esc(low.name) + '</b> です。</p><ul class="cfc-bars">' +
      rows.map(function (x) {
        var pc = Math.round(x.r * 100);
        return '<li class="' + (x === low ? 'low' : x === high ? 'high' : '') + '"><span class="cfc-k">' + esc(x.name) + '</span><span class="cfc-bar"><i style="width:' + pc + '%"></i></span><span class="cfc-n">' + pc + '%<small>' + x.k + '/' + x.n + '</small></span></li>';
      }).join("") + '</ul><p class="small muted"><a href="#/cards/' + lv.key + '">暗記カードを開く</a>（これからの分野から始めるのがおすすめです）</p></section>';
    return h;
  }

  // 先週とくらべて：今週（月曜〜今日）と、先週の同じ曜日まで（月曜〜同じ曜日）の学習日数・時間・正答率をならべ、のびたところをほめる
  function weekCompare() {
    var w = weekRange(), today = new Date(), days = studyDays(), tm = studyTimes(), log;
    try { log = JSON.parse(localStorage.getItem("kokugo:v2:log")) || []; } catch (e) { log = []; }
    var span = Math.floor((new Date(ymd(today)) - new Date(ymd(w.mon))) / 86400000) + 1;
    function sum(off) {
      var from = new Date(w.mon); from.setDate(from.getDate() + off);
      var r = { d: 0, sec: 0, ok: 0, n: 0 }, ks = {};
      for (var i = 0; i < span; i++) {
        var d = new Date(from); d.setDate(from.getDate() + i); var k = ymd(d); ks[k] = 1;
        if (days[k] || (tm[k] || 0) >= 60) r.d++; r.sec += tm[k] || 0;
      }
      log.forEach(function (x) { if (ks[x.d] && x.n) { r.ok += x.ok || 0; r.n += x.n; } });
      return r;
    }
    var a = sum(-7), b = sum(0);
    if (!a.d && !b.d && !a.n && !b.n) return "";
    var ra = a.n ? Math.round(a.ok / a.n * 100) : null, rb = b.n ? Math.round(b.ok / b.n * 100) : null;
    var items = [
      { k: "学習した日", a: a.d + "日", b: b.d + "日", up: b.d > a.d },
      { k: "学習時間", a: a.sec >= 60 ? minutesLabel(a.sec) : "―", b: b.sec >= 60 ? minutesLabel(b.sec) : "―", up: b.sec - a.sec >= 300 },
      { k: "正答率", a: ra === null ? "―" : ra + "%", b: rb === null ? "―" : rb + "%", up: ra !== null && rb !== null && rb - ra >= 5 && b.n >= 5 },
      { k: "答え合わせした問題", a: a.n + "問", b: b.n + "問", up: b.n > a.n }
    ];
    var ups = items.filter(function (x) { return x.up; }).map(function (x) { return x.k; });
    var wd = "日月火水木金土".charAt(today.getDay());
    var msg = ups.length ? '先週より <b>' + esc(ups.join("・")) + '</b> がのびています。すごい！' : (b.d ? '先週と同じくらいのペースです。この調子で続けよう。' : '今週はまだこれから。今日から取り組んで、先週をこえよう！');
    return '<section class="panel wcmp-box"><h2>📈 先週とくらべて</h2><p class="small muted">月曜〜' + wd + '曜日の同じ日数でくらべています。</p>' +
      '<table class="wcmp-table"><thead><tr><th></th><th>先週</th><th>今週</th></tr></thead><tbody>' +
      items.map(function (x) { return '<tr' + (x.up ? ' class="up"' : '') + '><th>' + x.k + '</th><td>' + x.a + '</td><td><b>' + x.b + '</b>' + (x.up ? ' <span class="wcmp-up">▲</span>' : '') + '</td></tr>'; }).join("") +
      '</tbody></table><p class="wcmp-msg">' + msg + '</p></section>';
  }

  // 今週のがんばりシール：月〜日の7日に、学習した日（学習日の記録か、学習時間1分以上）はシールをはる。
  // おうちの人が「サイン」をおすと kokugo:v2:sealsign に { "YYYY-MM-DD": 1 } で残し、マスにサインの印をつける。印刷用の1枚もある
  var SEALS = ["🌟", "🍎", "🐻", "🌈", "🎈", "🍀", "🐬"];
  function sealSigns() { try { return JSON.parse(localStorage.getItem("kokugo:v2:sealsign")) || {}; } catch (e) { return {}; } }
  function sealBoard() {
    var w = weekRange(), days = studyDays(), tm = studyTimes(), sg = sealSigns(), today = ymd(new Date()), wd = ["月", "火", "水", "木", "金", "土", "日"], nd = 0, sec = 0;
    var cells = wd.map(function (n, i) {
      var d = new Date(w.mon); d.setDate(w.mon.getDate() + i);
      var k = ymd(d), on = !!days[k] || (tm[k] || 0) >= 60, m = Math.round((tm[k] || 0) / 60), fut = k > today;
      if (on) { nd++; sec += tm[k] || 0; }
      return '<div class="seal-day' + (on ? ' on' : '') + (k === today ? ' today' : '') + (fut ? ' fut' : '') + '">' +
        '<span class="seal-wd">' + n + '<small>' + (d.getMonth() + 1) + '/' + d.getDate() + '</small></span>' +
        '<span class="seal-c" aria-label="' + (on ? 'シールあり' : 'シールなし') + '">' + (on ? SEALS[i] : '') + '</span>' +
        '<small class="seal-m">' + (m ? m + '分' : on ? '◎' : '') + '</small>' +
        (on ? (sg[k] ? '<button class="seal-sign done" data-act="seal-sign" data-d="' + k + '" aria-label="サインずみ（おすと取り消す）">✍済</button>' : '<button class="seal-sign" data-act="seal-sign" data-d="' + k + '">サイン</button>') : '<span class="seal-sign none"></span>') +
        '</div>';
    }).join("");
    var msg = nd >= 6 ? "すばらしい！ ほぼ毎日がんばったね" : nd >= 4 ? "いい調子！ この調子で続けよう" : nd >= 2 ? "シールがふえてきたね" : nd ? "1枚目のシール、スタートできたね" : "今日学習すると、1枚目のシールがはられるよ";
    var name = curProfile().name;
    return '<section class="panel seal-box"><div class="seal-head"><h2>🎖 今週のがんばりシール</h2><span class="small"><b>' + nd + '</b> / 7日' + (sec >= 60 ? '・' + esc(minutesLabel(sec)) : '') + '</span></div>' +
      '<div class="seal-sheet"><h3 class="seal-ptitle">今週のがんばりシール　' + (w.mon.getMonth() + 1) + '/' + w.mon.getDate() + '〜' + (w.sun.getMonth() + 1) + '/' + w.sun.getDate() + (name ? '　' + esc(name) : '') + '</h3>' +
      '<div class="seal-row">' + cells + '</div><p class="small seal-msg">' + esc(msg) + '</p>' +
      '<p class="seal-pnote">おうちの方のサイン（1週間分）<span class="seal-pbox"></span></p></div>' +
      '<p class="muted small">シールの日は、おうちの方が「サイン」をおして「見たよ」を伝えられます。　<button class="linkbtn small" data-act="seal-print">🖨 印刷する</button></p></section>';
  }

  function hlClick(el) {
    var act = el.dataset.act;
    if (!/^hl-/.test(act)) return false;
    var lay = homeLayout(), k = el.dataset.k, y = window.scrollY;
    if (act === "hl-open") hlOpen = !hlOpen;
    else if (act === "hl-show") { if (el.checked) delete lay.hide[k]; else lay.hide[k] = 1; homeLayoutSave(lay); }
    else if (act === "hl-mv") {
      var i = lay.order.indexOf(k), j = i + (+el.dataset.d);
      if (i >= 0 && j >= 0 && j < lay.order.length) { lay.order[i] = lay.order[j]; lay.order[j] = k; homeLayoutSave(lay); }
    } else if (act === "hl-reset") { try { localStorage.removeItem("kokugo:v2:homelayout"); } catch (e) { /* 続ける */ } toast("はじめの表示にもどしました"); }
    render(); window.scrollTo(0, y);
    var f = act !== "hl-reset" && k && view.querySelector('[data-act="' + act + '"][data-k="' + k + '"]' + (act === "hl-mv" ? '[data-d="' + el.dataset.d + '"]' : ''));
    if (f && !f.disabled) f.focus();
    return true;
  }

  function renderHome(lv) {
    try { localStorage.setItem("kokugo:level", lv.key); } catch (e) { /* 保存できなくても続ける */ }
    var h = '<section class="hero"><h1>国語演習　授業プリント＆アプリ</h1>' +
      '<p class="muted">授業プリントと同じ問題を、アプリでもPDFでも学習できます。' +
      '漢字・ことわざ・慣用句のテストと、傍線部の前後10行から根拠をさがす「消去法」の長文演習。</p></section>' +
      profileLine() + awayBanner() + resumeBanner() + homeNotices(lv) + homeSections(lv) +
      '<div class="how">' +
      '<div><b>アプリで学習</b>答えを入力するとその場で採点。長文は縦書きで、選択肢を区切って○×をつけます。</div>' +
      '<div><b>PDFで印刷</b>同じ回の授業プリントをダウンロード。生徒用と、解答つき（先生用）があります。</div>' +
      '<div><b>進み具合を保存</b>このブラウザに自動で保存されるので、続きから再開できます。</div>' +
      '</div>' +
      '<a class="teacher-banner" href="#/teachers/' + lv.key + '"><b>先生・保護者の方へ</b>' +
      '<span>授業プリント・暗記ドリル・長文読解のPDFをまとめてダウンロードできます。お子さんの学習の記録もここで確認できます。</span></a>' +
      '<nav class="level-tabs" aria-label="レベル">' +
      D.levels.map(function (x) {
        return '<a href="#/level/' + x.key + '" class="' + (x.key === lv.key ? "on" : "") + '"' + (x.key === lv.key ? ' aria-current="page"' : '') + '>' +
          '<b>' + esc(x.name) + '</b><span>' + esc(x.desc) + '</span></a>';
      }).join("") +
      '</nav>' + (lv.unit ? renderWinterDates(lv) : renderFilter(lv)) + '<div class="lessons">';
    lv.lessons.forEach(function (L) {
      var st = load(L), P = L.passage;
      var qDone = P.questions.filter(function (q) { return st.q[q.no] && st.q[q.no].graded; }).length;
      var qOk = P.questions.filter(function (q) { return st.q[q.no] && st.q[q.no].graded && st.q[q.no].pick === q.answer; }).length;
      h += '<article class="lesson-card" data-kind="' + esc(P.kind) + '" data-text="' + esc(P.title + " " + P.about + " " + noLabel(L)) + '"' + (filterHides(P, L) ? " hidden" : "") + '>' +
        '<h2><span class="lv-chip">' + esc(L.levelName) + '</span>' + noLabel(L) + dayDate(L) + '</h2>' +
        '<p class="about">長文：' + esc(P.kind) + '「' + esc(P.title) + '」<br>' + esc(P.about) + '</p>' +
        '<div class="badges">' +
        badge(st.kanji.graded, "漢字", testScore(L, st, "kanji"), testItems(L.kanji).length) +
        badge(st.goku.graded, goName(L), testScore(L, st, "goku"), testItems(L.goku).length) +
        badge(qDone, "長文", qOk, P.questions.length) +
        '</div>' +
        '<div class="btn-row"><a class="btn primary" href="' + path(L, qDone || st.kanji.graded ? resumeStep(L, st) : "cover") + '">' +
        (qDone || st.kanji.graded ? "続きから学習" : "アプリで学習する") + '</a></div>' +
        '<div class="btn-row">' + pdfButtons(L, true) + '</div>' +
        '</article>';
    });
    return h + '</div>';
  }

  function noLabel(L) {
    return "第" + L.no + (L.unit || "回");
  }

  // ------------------------------------------------------------ 冬休みコースの日付

  // 開始日（YYYY-MM-DD）を kokugo:v2:start:<コース> に保存し、第N日に日付をつける
  function startKey(lv) { return "kokugo:v2:start:" + lv.key; }
  function getStart(lv) { try { return localStorage.getItem(startKey(lv)) || ""; } catch (e) { return ""; } }

  function dateOfDay(start, n) {
    var p = start.split("-").map(Number), d = new Date(p[0], p[1] - 1, p[2]);
    d.setDate(d.getDate() + n - 1);
    return d;
  }

  function dayDate(L) {
    if (!L.unit) return "";
    var start = getStart(levelOf(L.level));
    if (!start) return "";
    var d = dateOfDay(start, L.no), today = ymd(new Date()) === ymd(d);
    return '<span class="day-date' + (today ? " today" : "") + '">' + (d.getMonth() + 1) + '/' + d.getDate() + '（' + "日月火水木金土"[d.getDay()] + '）' + (today ? '・今日' : '') + '</span>';
  }

  // 終わった日＝漢字・語句の答え合わせと、長文の全設問の答え合わせがすんだ日
  function dayDone(L) {
    var st = load(L);
    return st.kanji.graded && st.goku.graded && L.passage.questions.every(function (Q) { var x = st.q[Q.no]; return x && x.graded; });
  }

  function winterProgress(lv, start) {
    var total = lv.lessons.length, done = lv.lessons.filter(dayDone).length, pctv = Math.round(done / total * 100);
    var note = "";
    if (start) {
      var end = dateOfDay(start, total), left = Math.floor((new Date(ymd(end)) - new Date(ymd(new Date()))) / 86400000);
      var planned = Math.min(total, Math.max(0, Math.floor((new Date(ymd(new Date())) - new Date(start)) / 86400000) + 1));
      note = left >= 0 ? '最終日（' + (end.getMonth() + 1) + '/' + end.getDate() + '）まで あと' + left + '日' : 'コースの期間は終わりました';
      if (planned > done && left >= 0) note += '・予定より ' + (planned - done) + '日分おくれています';
      else if (planned && done >= planned) note += '・予定どおり進んでいます';
    }
    return '<div class="wprog"><div class="wprog-head"><b>' + done + ' / ' + total + '日 終わった</b><span class="muted small">' + note + '</span></div>' +
      '<div class="wprog-bar" role="progressbar" aria-valuemin="0" aria-valuemax="' + total + '" aria-valuenow="' + done + '"><i style="width:' + pctv + '%"></i></div>' +
      '<div class="wprog-days">' + lv.lessons.map(function (L) { return '<a href="' + path(L, "cover") + '" class="' + (dayDone(L) ? "on" : "") + '" title="第' + L.no + '日">' + L.no + '</a>'; }).join("") + '</div></div>' +
      (start ? catchUpPlan(lv, start) : '');
  }
  // おくれ取りもどしプラン：予定よりおくれているとき、のこりの日数（今日をふくむ）で終わるための1日あたりの量と、日ごとの割りふりを出す
  function catchUpPlan(lv, start) {
    var total = lv.lessons.length, today = new Date(ymd(new Date())), end = dateOfDay(start, total);
    var daysLeft = Math.floor((new Date(ymd(end)) - today) / 86400000) + 1;
    var planned = Math.min(total, Math.max(0, Math.floor((today - new Date(start)) / 86400000) + 1));
    var rest = lv.lessons.filter(function (L) { return !dayDone(L); });
    if (daysLeft < 1 || !rest.length || rest.length <= total - planned + 1) return "";   // 今日の分がまだなだけなら出さない
    var per = Math.ceil(rest.length / daysLeft), wd = "日月火水木金土", plan = [], i = 0, d = 0;
    while (i < rest.length && d < daysLeft) {
      var n = Math.ceil((rest.length - i) / (daysLeft - d)), day = new Date(today); day.setDate(today.getDate() + d);
      plan.push({ day: day, ls: rest.slice(i, i + n) }); i += n; d++;
    }
    return '<div class="cu-box"><b>🏃 おくれ取りもどしプラン</b><p class="small">のこり <b>' + rest.length + '日分</b> を、最終日までの <b>' + daysLeft + '日</b> で終わらせるには、1日 <b>' + (per > 1 ? '最大' + per + '日分' : '1日分') + '</b> 進めればだいじょうぶ。</p><ul class="cu-list">' +
      plan.slice(0, 5).map(function (x, k) {
        return '<li><span>' + (k === 0 ? '今日' : (x.day.getMonth() + 1) + '/' + x.day.getDate()) + '（' + wd.charAt(x.day.getDay()) + '）</span>' + x.ls.map(function (L) { return '<a href="' + path(L, "cover") + '">第' + L.no + '日</a>'; }).join("・") + '</li>';
      }).join("") + '</ul>' + (plan.length > 5 ? '<p class="small muted">そのあとも同じペースで進めよう。</p>' : '') + '</div>';
  }

  // 冬休みテキストの「ふり返りシート」：20日分の点数と「今日のひとこと」をならべた1枚を印刷する
  function winterSheet(lv, start) {
    var rows = [], dn = 0, sk = 0, nk = 0, sg = 0, ng = 0, sc = 0, nc = 0;
    lv.lessons.forEach(function (L) {
      var st = load(L), P = L.passage, q = 0, qd = 0;
      P.questions.forEach(function (Q) { var x = st.q[Q.no]; if (x && x.graded) { qd++; if (x.pick === Q.answer) q++; } });
      var k = st.kanji.graded ? testScore(L, st, "kanji") : null, g = st.goku.graded ? testScore(L, st, "goku") : null, done = dayDone(L);
      if (done) dn++;
      if (k !== null) { sk += k; nk += testItems(L.kanji).length; }
      if (g !== null) { sg += g; ng += testItems(L.goku).length; }
      sc += q; nc += qd;
      var d = start ? dateOfDay(start, L.no) : null;
      rows.push('<tr' + (done ? ' class="ws-done"' : '') + '><td>' + L.no + '日' + (d ? '<br><small>' + (d.getMonth() + 1) + '/' + d.getDate() + '</small>' : '') + '</td>' +
        '<td>' + (k === null ? '' : k + '/' + testItems(L.kanji).length) + '</td><td>' + (g === null ? '' : g + '/' + testItems(L.goku).length) + '</td><td>' + (qd ? q + '/' + qd : '') + '</td>' +
        '<td class="ws-w">' + (done ? esc(winterWordText(L, st, q).t) : '') + '</td></tr>');
    });
    var pc = function (a, b) { return b ? Math.round(a / b * 100) + '%' : '―'; }, name = curProfile().name;
    return '<section class="panel ws-box"><h2>📝 冬休みのふり返りシート</h2><p class="small">' + lv.lessons.length + '日分の点数と「今日のひとこと」を1枚にまとめます。終わった日は ' + dn + ' / ' + lv.lessons.length + ' 日です。' +
      '冬休みの最後に印刷して、おうちの人や先生に見せよう。</p><div class="btn-row"><button class="btn" data-act="ws-print">ふり返りシートを印刷する</button></div>' +
      '<div class="ws-sheet" aria-hidden="true"><h2>冬休みのふり返りシート（' + esc(lv.name) + '）</h2><p class="ws-sub">' + (name ? esc(name) + '　' : '') + '作成日 ' + ymd(new Date()) + '　終えた日 ' + dn + ' / ' + lv.lessons.length + '日</p>' +
      '<p class="ws-tot">正答率　漢字 <b>' + pc(sk, nk) + '</b>　語句 <b>' + pc(sg, ng) + '</b>　長文 <b>' + pc(sc, nc) + '</b></p>' +
      '<table class="ws-table"><thead><tr><th>日</th><th>漢字</th><th>語句</th><th>長文</th><th>今日のひとこと</th></tr></thead><tbody>' + rows.join("") + '</tbody></table>' +
      '<div class="ws-memo"><div><b>冬休みにがんばったこと</b><i></i><i></i></div><div><b>3学期のめあて</b><i></i><i></i></div></div><div class="ws-sign">おうちの人・先生から<span></span></div></div></section>';
  }
  view.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest('[data-act="ws-print"]'); if (!b) return;
    var sh = b.closest(".ws-box").querySelector(".ws-sheet"), root = document.createElement("div");
    root.id = "ws-print-root"; root.innerHTML = sh.outerHTML; document.body.appendChild(root);
    document.body.classList.add("printing-ws"); window.print();
    setTimeout(function () { document.body.classList.remove("printing-ws"); if (root.parentNode) root.parentNode.removeChild(root); }, 500);
  });

  function renderWinterDates(lv) {
    var start = getStart(lv), h = '<div class="panel winter-dates">' + winterProgress(lv, start) +
      '<label>冬休みの学習を始める日 <input type="date" class="start-date" data-level="' + lv.key + '" value="' + esc(start) + '"></label>';
    if (start) {
      var n = Math.floor((new Date(ymd(new Date())) - new Date(start)) / 86400000) + 1;
      if (n >= 1 && n <= lv.lessons.length) {
        var L = lv.lessons[n - 1];
        h += '<a class="btn primary" href="' + path(L, "cover") + '">今日の分（第' + n + '日）を開く</a>';
      } else if (n < 1) {
        h += '<span class="muted small">開始まで あと' + (1 - n) + '日です。</span>';
      } else {
        h += '<span class="muted small">冬休みコースの期間は終わりました。のこった日の分を進めよう。</span>';
      }
    } else {
      h += '<span class="muted small">開始日を決めると、各日に日付が入り、「今日の分」をすぐ開けます。</span>';
    }
    return h + renderFuriNote(lv) + '</div>' + winterCalendar(lv, start) + winterSheet(lv, start) + renderStamps(lv) + renderCheckSheet(lv);
  }

  // 冬休みテキストの進み具合カレンダー：開始日から20日分を、日曜はじまりのカレンダーのマスで見せる。
  // 各マスに「第N日」と状態（済・途中・おくれ・今日）を出し、済の日は答え合わせをしたさいごの日付（kokugo:v2:log）もそえる
  function winterCalendar(lv, start) {
    if (!start) return '';
    var log; try { log = JSON.parse(localStorage.getItem("kokugo:v2:log")) || []; } catch (e) { log = []; }
    var fin = {};
    log.forEach(function (x) { if (x.lv === lv.key && x.d && (!fin[x.no] || x.d > fin[x.no])) fin[x.no] = x.d; });
    var today = ymd(new Date()), first = dateOfDay(start, 1), byDate = {}, nDone = 0, nLate = 0;
    lv.lessons.forEach(function (L) {
      var d = ymd(dateOfDay(start, L.no)), st = load(L), done = dayDone(L);
      var started = st.kanji.graded || st.goku.graded || L.passage.questions.some(function (Q) { var x = st.q[Q.no]; return x && x.graded; });
      var state = done ? "done" : d < today ? "late" : d === today ? "today" : started ? "part" : "";
      if (done) nDone++; else if (d < today) nLate++;
      byDate[d] = { L: L, state: state, started: started };
    });
    var cur = new Date(first); cur.setDate(cur.getDate() - cur.getDay());
    var last = dateOfDay(start, lv.lessons.length), endW = new Date(last); endW.setDate(endW.getDate() + (6 - endW.getDay()));
    var h = '<section class="panel wcal"><h3>📅 進み具合カレンダー</h3><div class="wcal-grid" role="table" aria-label="冬休みの進み具合カレンダー">' +
      "日月火水木金土".split("").map(function (w, i) { return '<div class="wcal-w' + (i === 0 ? ' sun' : i === 6 ? ' sat' : '') + '">' + w + '</div>'; }).join("");
    var prevM = -1;
    while (cur <= endW) {
      var k = ymd(cur), x = byDate[k], md = (cur.getMonth() !== prevM ? (cur.getMonth() + 1) + '/' : '') + cur.getDate();
      prevM = cur.getMonth();
      if (!x) h += '<div class="wcal-c off"><span class="wcal-d">' + md + '</span></div>';
      else {
        var lab = x.state === "done" ? "済" : x.state === "late" ? (x.started ? "途中" : "まだ") : x.state === "today" ? "今日" : x.state === "part" ? "途中" : "";
        var fd = x.state === "done" && fin[x.L.no] && fin[x.L.no] !== k ? '<small>' + (+fin[x.L.no].slice(5, 7)) + '/' + (+fin[x.L.no].slice(8)) + '済</small>' : '';
        h += '<a class="wcal-c ' + (x.state || "next") + (k === today ? ' is-today' : '') + '" href="' + path(x.L, x.state === "done" ? "result" : "cover") + '" title="第' + x.L.no + '日（' + k + '）">' +
          '<span class="wcal-d">' + md + '</span><b>' + x.L.no + '日目</b><span class="wcal-s">' + lab + '</span>' + fd + '</a>';
      }
      cur.setDate(cur.getDate() + 1);
    }
    h += '</div><p class="small wcal-key"><span class="k done">済</span>終わった日　<span class="k late">まだ・途中</span>予定の日をすぎた日　<span class="k today">今日</span></p>';
    h += '<p class="small">' + nDone + '日分 終わりました' + (nLate ? '。予定の日をすぎた分が <b>' + nLate + '日</b> あります。1日に2日分進めて追いつこう。' : '。') + '</p>';
    return h + '</section>';
  }

  // ------------------------------------------------------------ 冬休みのごほうびスタンプ・表彰状

  // その日の漢字・語句・長文の答え合わせがすべて終わると、スタンプが1つおされる（記録は各日の学習の記録から計算するだけ）
  var STAMPS = ["⭐", "❄️", "🍊", "⛄", "🎍", "🐇", "🌸", "🍡", "🎐", "🏅"];
  function renderStamps(lv) {
    var done = lv.lessons.filter(dayDone).length, total = lv.lessons.length;
    var msg = done >= total ? "🎉 全部そろいました！表彰状を印刷しよう" : done >= 15 ? "あと少し！ゴールが見えてきたよ" : done >= 10 ? "半分をこえたよ。このまま続けよう" : done >= 5 ? "いいペース！スタンプがふえてきたね" : done ? "スタートできたね。毎日1つずつためよう" : "その日の漢字・語句・長文を全部答え合わせすると、スタンプがおされます";
    var h = '<section class="panel stamp-box"><h3>🎁 ごほうびスタンプ　<span class="stamp-count">' + done + ' / ' + total + '</span></h3><p class="small">' + msg + '</p><div class="stamp-grid">';
    lv.lessons.forEach(function (L, i) {
      var ok = dayDone(L);
      h += '<a class="stamp' + (ok ? ' on' : '') + '" href="' + path(L, ok ? "result" : "cover") + '" title="第' + L.no + '日">' +
        (ok ? '<span class="stamp-mark">' + STAMPS[i % STAMPS.length] + '</span>' : '<span class="stamp-no">' + L.no + '</span>') + '</a>';
    });
    h += '</div>';
    if (done >= total) {
      var nm = curProfile().name || "";
      var t = new Date();
      h += '<div class="award-ctl"><label class="small">表彰状の名前 <input type="text" class="award-name" maxlength="20" value="' + esc(nm) + '" placeholder="名前"></label>' +
        '<button class="btn primary" data-act="award-print">🏆 表彰状を印刷する</button></div>' +
        '<div class="award-sheet"><div class="award-in"><h2>表　彰　状</h2><p class="award-to"><span class="award-nm">' + esc(nm || "　　　　　　") + '</span>　さん</p>' +
        '<p class="award-body">あなたは、国語の冬休みコース「' + esc(lv.name) + '」の<br>' + total + '日分の学習を、さいごまでやりとげました。<br>毎日こつこつと続けたがんばりをたたえ、<br>ここに表彰します。</p>' +
        '<p class="award-date">' + t.getFullYear() + '年' + (t.getMonth() + 1) + '月' + t.getDate() + '日</p><p class="award-from">国語演習</p>' +
        '<div class="award-stamps">' + STAMPS.join("") + '</div></div></div>';
    }
    return h + '</section>';
  }

  // ------------------------------------------------------------ 冬休みの毎日チェック表（印刷用）

  // 20日分の表。日付（開始日を決めたとき）・長文の題名・漢字／語句／長文の○らん・おうちの人のサインらん。
  // 「アプリの記録から○を入れる」をつけると、答え合わせのすんだところに○が入る（画面の中だけの設定）
  var chkFill = true;
  function renderCheckSheet(lv) {
    var start = getStart(lv), unit = lv.unit || "日";
    var h = '<details class="panel chk-box"><summary><b>📋 毎日チェック表（印刷用）</b><span class="muted small">　' + lv.lessons.length + unit + '分の表を1枚に。やった日に○をつけて、冷蔵庫などにはっておこう</span></summary>' +
      '<label class="small chk-opt"><input type="checkbox" data-act="chk-fill"' + (chkFill ? " checked" : "") + '> アプリの記録から○を入れる</label>' +
      '<div class="btn-row"><button class="btn" data-act="chk-print">印刷する</button></div>' +
      '<div class="chk-sheet"><h3>' + esc(lv.name) + '　毎日チェック表' + (curProfile().name ? '　<span class="chk-name">' + esc(curProfile().name) + '</span>' : '　<span class="chk-name">名前（　　　　　　　）</span>') + '</h3>' +
      '<div class="table-wrap"><table class="chk-table"><thead><tr><th>' + unit + '</th><th>日付</th><th class="chk-title">長文</th><th>漢字</th><th>語句</th><th>長文</th><th>おうちの人</th></tr></thead><tbody>';
    lv.lessons.forEach(function (L) {
      var st = load(L), d = start ? dateOfDay(start, L.no) : null;
      var mk = function (b) { return chkFill && b ? "○" : ""; };
      var qd = L.passage.questions.every(function (Q) { var x = st.q[Q.no]; return x && x.graded; });
      h += '<tr><td>' + L.no + '</td><td>' + (d ? (d.getMonth() + 1) + '/' + d.getDate() + '（' + "日月火水木金土"[d.getDay()] + '）' : '　/　') + '</td>' +
        '<td class="chk-title">' + esc(L.passage.title) + '</td><td class="chk-c">' + mk(st.kanji.graded) + '</td><td class="chk-c">' + mk(st.goku.graded) + '</td><td class="chk-c">' + mk(qd) + '</td><td class="chk-c"></td></tr>';
    });
    return h + '</tbody></table></div><p class="small chk-foot">全部に○がついたら、がんばった自分に花まる！</p></div></details>';
  }

  // ------------------------------------------------------------ 冬休みコースの毎日のふり返り

  // kokugo:v2:furikaeri:<コース> に { "<日>": { mood, good, hard, d } } で保存
  var MOODS = [["4", "😊", "よくできた"], ["3", "🙂", "まあまあ"], ["2", "😐", "むずかしかった"], ["1", "😣", "とてもむずかしかった"]];
  function loadFuri(lvKey) { try { return JSON.parse(localStorage.getItem("kokugo:v2:furikaeri:" + lvKey)) || {}; } catch (e) { return {}; } }
  function saveFuri(lvKey, f) { try { localStorage.setItem("kokugo:v2:furikaeri:" + lvKey, JSON.stringify(f)); } catch (e) { /* 続ける */ } }

  function renderFurikaeri(L) {
    var x = loadFuri(L.level)[L.no] || {};
    return '<section class="panel furi"><h3>📝 今日のふり返り（第' + L.no + '日）</h3>' +
      '<div class="furi-mood" role="group" aria-label="今日の手ごたえ">' + MOODS.map(function (m) {
        return '<button class="btn small' + (x.mood === m[0] ? " on" : "") + '" data-act="furi-mood" data-v="' + m[0] + '" aria-pressed="' + (x.mood === m[0]) + '">' + m[1] + ' ' + m[2] + '</button>';
      }).join("") + '</div>' +
      '<label class="furi-l">今日できたこと<input type="text" data-furi="good" maxlength="80" value="' + esc(x.good || "") + '" placeholder="例：理由の問題で根拠を見つけられた"></label>' +
      '<label class="furi-l">むずかしかったこと<input type="text" data-furi="hard" maxlength="80" value="' + esc(x.hard || "") + '" placeholder="例：慣用句の意味を3つまちがえた"></label>' +
      '<p class="muted small">書いたことは自動で保存され、冬休みコースのホームの「ふり返りノート」で見返せます。</p></section>';
  }

  function furiSave(L, field, value) {
    var f = loadFuri(L.level), x = f[L.no] = f[L.no] || {};
    x[field] = value; x.d = ymd(new Date());
    saveFuri(L.level, f);
  }

  function renderFuriNote(lv) {
    var f = loadFuri(lv.key), days = Object.keys(f).map(Number).filter(function (n) { var x = f[n]; return x && (x.mood || x.good || x.hard); }).sort(function (a, b) { return a - b; });
    if (!days.length) return "";
    var h = '<details class="furi-note"><summary>📝 ふり返りノート（' + days.length + '日分）</summary><ul>';
    days.forEach(function (n) {
      var x = f[n], L = lessonOf(lv.key, n), m = MOODS.filter(function (mm) { return mm[0] === x.mood; })[0];
      h += '<li><a href="' + (L ? path(L, "result") : "#") + '"><b>第' + n + '日</b></a> ' + (m ? m[1] : "") + ' <span class="muted small">' + esc(x.d || "") + '</span>' +
        (x.good ? '<br>○ ' + esc(x.good) : '') + (x.hard ? '<br>△ ' + esc(x.hard) : '') + '</li>';
    });
    return h + '</ul></details>';
  }

  view.addEventListener("input", function (e) {
    var t = e.target;
    if (!t.dataset || !t.dataset.furi) return;
    var L = current();
    if (L) furiSave(L, t.dataset.furi, t.value.trim());
  });

  view.addEventListener("change", function (e) {
    var t = e.target;
    if (!t.classList || !t.classList.contains("start-date")) return;
    try {
      if (t.value) localStorage.setItem("kokugo:v2:start:" + t.dataset.level, t.value);
      else localStorage.removeItem("kokugo:v2:start:" + t.dataset.level);
    } catch (err) { /* 保存できなくても続ける */ }
    render();
  });

  // ------------------------------------------------------------ 回のさがし方（長文の種類・ことば）

  var filter = { kind: "", q: "" };

  function filterHides(P, L) {
    if (filter.kind && P.kind !== filter.kind) return true;
    if (filter.q && (P.title + " " + P.about + " " + noLabel(L)).indexOf(filter.q) < 0) return true;
    return false;
  }

  function renderFilter(lv) {
    var kinds = [];
    lv.lessons.forEach(function (L) { if (kinds.indexOf(L.passage.kind) < 0) kinds.push(L.passage.kind); });
    var h = '<div class="filter" role="search"><div class="kind-chips">' +
      '<button class="chip' + (!filter.kind ? " on" : "") + '" data-act="fkind" data-k="">すべて</button>';
    kinds.forEach(function (k) { h += '<button class="chip' + (filter.kind === k ? " on" : "") + '" data-act="fkind" data-k="' + esc(k) + '">' + esc(k) + '</button>'; });
    return h + '</div><input class="fq" type="search" placeholder="題名・ことばでさがす（例：ネコ、祖母）" aria-label="題名・ことばでさがす" value="' + esc(filter.q) + '">' +
      '<span class="fcount muted small"></span></div>';
  }

  function applyFilter() {
    var cards = view.querySelectorAll(".lesson-card"), n = 0;
    cards.forEach(function (c) {
      var hide = (filter.kind && c.dataset.kind !== filter.kind) || (filter.q && c.dataset.text.indexOf(filter.q) < 0);
      c.hidden = !!hide;
      if (!hide) n++;
    });
    var fc = view.querySelector(".fcount");
    if (fc) fc.textContent = (filter.kind || filter.q) ? n + "回が見つかりました" : "";
    view.querySelectorAll('[data-act="fkind"]').forEach(function (b) { b.classList.toggle("on", b.dataset.k === filter.kind); });
  }

  view.addEventListener("input", function (e) {
    if (e.target.classList && e.target.classList.contains("fq")) { filter.q = e.target.value.trim(); applyFilter(); }
  });
  view.addEventListener("click", function (e) {
    var b = e.target.closest('[data-act="fkind"]');
    if (b) { filter.kind = b.dataset.k; applyFilter(); }
  });

  function goName(L) {
    return L.goku.sections.map(function (s) { return s.name; }).join("・");
  }

  function badge(done, label, score, n) {
    return done ? '<span class="badge done">' + esc(label) + ' ' + score + '/' + n + '</span>'
      : '<span class="badge">' + esc(label) + ' ' + n + '問</span>';
  }

  function resumeStep(L, st) {
    var list = steps(L);
    for (var i = 1; i < list.length - 1; i++) if (!isDone(st, list[i].key)) return list[i].key;
    return "result";
  }

  // ------------------------------------------------------------ 授業

  function renderLesson(L, step) {
    try { localStorage.setItem("kokugo:level", L.level); } catch (e) { /* 保存できなくても続ける */ }
    var st = load(L);
    var list = steps(L);
    var idx = 0;
    list.forEach(function (s, i) { if (s.key === step) idx = i; });
    step = list[idx].key;
    try { localStorage.setItem("kokugo:v2:last", JSON.stringify({ level: L.level, no: L.no, step: step })); } catch (e) { /* 保存できなくても続ける */ }
    if (step === "guide" && !st.guide) { st.guide = true; save(L, st); }
    if (step === "read" && !st.read) { st.read = true; save(L, st); }

    var h = '<div class="lesson-head"><h1><span class="lv-chip">' + esc(L.levelName) + '</span>' + noLabel(L) + '　' + (L.winter ? '冬休みテキスト' : '国語演習') + '</h1>' +
      '<span class="muted">' + esc(L.passage.kind) + '「' + esc(L.passage.title) + '」</span></div>' +
      '<nav class="steps" aria-label="授業の流れ">';
    list.forEach(function (s, i) {
      h += '<a href="' + path(L, s.key) + '" class="' + (i === idx ? "on " : "") + (isDone(st, s.key) ? "done" : "") + '">' + s.label + '</a>';
    });
    h += '</nav>';

    if (step === "cover") h += renderCover(L);
    else if (step === "kanji" || step === "goku") h += renderTest(L, st, step);
    else if (step === "guide") h += renderGuide();
    else if (step === "read") h += renderRead(L);
    else if (step[0] === "q") h += renderQuestion(L, st, +step.slice(1));
    else h += renderResult(L, st);

    h += '<div class="pager">' +
      (idx > 0 ? '<a class="btn" href="' + path(L, list[idx - 1].key) + '">← ' + list[idx - 1].label + '</a>' : '<a class="btn" href="#/level/' + L.level + '">← もどる</a>') +
      (idx < list.length - 1 ? '<a class="btn primary" href="' + path(L, list[idx + 1].key) + '">' + list[idx + 1].label + ' →</a>' : '<a class="btn" href="#/level/' + L.level + '">一覧へ</a>') +
      '</div>';
    return h;
  }

  function renderCover(L) {
    var total = 0;
    var h = '<div class="panel"><h2>今日のめあて</h2>' +
      '<p>一　漢字と' + esc(goName(L)) + 'を、書けるところまで確実に覚える。</p>' +
      '<p>二　傍線部の前後10行から根拠をさがし、消去法で選択肢を選べるようになる。</p></div>' +
      '<div class="panel"><h2>授業の流れ</h2><ol>';
    L.plan.forEach(function (p) { total += p.min; h += '<li>' + esc(p.what) + '　<span class="muted">' + p.min + '分</span></li>'; });
    h += '</ol><p class="muted">合計' + total + '分。アプリでは各ステップの答え合わせがその場でできます。</p></div>' +
      '<div class="panel"><h2>プリントで解く場合</h2><p class="muted">同じ問題の授業プリントをダウンロードして印刷できます（A4横・縦書き）。</p>' +
      '<div class="btn-row">' + pdfButtons(L) + '</div></div>';
    return flowPanel(L) + h;
  }

  // ------------------------------------------------------------ 1日の流れタイマー

  // 授業の流れ（L.plan）の目安時間で、今やること・次にやることを画面の下に出す。
  // 状態は kokugo:v2:dayflow に { lv, no, i: 今のステップ, t0: そのステップを始めた時刻(ms), rang: 時間切れを知らせたか }
  function flowGet() { try { return JSON.parse(localStorage.getItem("kokugo:v2:dayflow")); } catch (e) { return null; } }
  function flowSet(f) { try { if (f) localStorage.setItem("kokugo:v2:dayflow", JSON.stringify(f)); else localStorage.removeItem("kokugo:v2:dayflow"); } catch (e) { /* 続ける */ } }
  function flowLesson(f) { return f ? lessonOf(f.lv, f.no) : null; }
  function flowStepKey(what) {
    if (/漢字/.test(what)) return "kanji";
    if (/語句/.test(what)) return "goku";
    if (/ガイド/.test(what)) return "guide";
    if (/長文を読む/.test(what)) return "read";
    if (/ワークシート|問一/.test(what)) return "q1";
    if (/答え合わせ/.test(what)) return "result";
    return "cover";
  }
  function flowPanel(L) {
    var f = flowGet(), on = f && f.lv === L.level && f.no === L.no;
    return '<div class="panel flow-box"><h2>⏱ 1日の流れタイマー</h2><p class="small muted">授業の流れの目安時間で、今やることと次にやることを画面の下に出します。時間になったらお知らせします。</p>' +
      '<div class="btn-row">' + (on ? '<button class="btn" data-act="flow-stop">タイマーを止める</button>' : '<button class="btn primary" data-act="flow-start" data-lv="' + L.level + '" data-no="' + L.no + '">タイマーを始める</button>') + '</div></div>';
  }
  function mmssFlow(sec) { var a = Math.abs(sec); return (sec < 0 ? "-" : "") + Math.floor(a / 60) + ":" + ("0" + (a % 60)).slice(-2); }
  function flowTick() {
    var bar = document.getElementById("flowbar"), f = flowGet(), L = flowLesson(f);
    if (!f || !L || !L.plan[f.i]) { if (bar) bar.remove(); return; }
    if (!bar) {
      bar = document.createElement("div"); bar.id = "flowbar"; bar.className = "flowbar"; bar.setAttribute("role", "status");
      document.body.appendChild(bar); document.body.classList.add("has-flowbar");
    }
    var p = L.plan[f.i], nx = L.plan[f.i + 1], left = p.min * 60 - Math.floor((Date.now() - f.t0) / 1000);
    if (left <= 0 && !f.rang) { f.rang = true; flowSet(f); toast("⏰ 「" + p.what.replace(/（.*）/, "") + "」の時間です。" + (nx ? "次へ進もう" : "おつかれさま！")); }
    var html = '<div class="fb-main"><span class="fb-step">' + (f.i + 1) + '/' + L.plan.length + '</span> <b>' + esc(p.what.replace(/（.*）/, "")) + '</b>' +
      '<span class="fb-time' + (left <= 0 ? ' over' : '') + '">' + mmssFlow(left) + '</span></div>' +
      '<div class="fb-sub">' + (nx ? '次：' + esc(nx.what.replace(/（.*）/, "")) + '（' + nx.min + '分）' : '最後のステップです') +
      '<span class="fb-btns"><a class="fb-btn" href="' + path(L, flowStepKey(p.what)) + '">開く</a><button class="fb-btn" data-flow="next">' + (nx ? '次へ' : 'おわり') + '</button><button class="fb-btn" data-flow="stop" aria-label="タイマーを止める">✕</button></span></div>';
    if (bar.innerHTML !== html) bar.innerHTML = html;
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-flow]");
    if (!b) return;
    var f = flowGet(), L = flowLesson(f);
    if (b.dataset.flow === "stop" || !L) { flowSet(null); }
    else if (b.dataset.flow === "next") {
      if (f.i + 1 >= L.plan.length) { flowSet(null); toast("🎉 今日の流れをさいごまでやりきりました！"); }
      else { f.i++; f.t0 = Date.now(); f.rang = false; flowSet(f); location.hash = path(L, flowStepKey(L.plan[f.i].what)); }
    }
    var bar = document.getElementById("flowbar"); if (bar && !flowGet()) { bar.remove(); document.body.classList.remove("has-flowbar"); }
    flowTick();
    if (route().page === "lesson") render();
  });
  setInterval(flowTick, 1000);
  setTimeout(flowTick, 0);

  function renderTest(L, st, kind) {
    var T = L[kind], s = st[kind], i = -1;
    var hasMean = testItems(T).some(function (it) { return it.mean; });
    var h = '<h2>' + (kind === "kanji" ? "1　" : "2　") + esc(T.title) + '</h2>' + renderTimer(L, kind, s.graded) +
      (kind === "goku" && !s.graded ? '<label class="hide-mean-toggle"><input type="checkbox" data-act="choicemode"' + (choiceMode() ? " checked" : "") + '> 選んで答える（やさしいモード）<span class="muted small">　書くかわりに4つから選ぶ</span></label>' : '') +
      (hasMean && !s.graded ? '<label class="hide-mean-toggle"><input type="checkbox" data-act="hidemean"' + (hideMean() ? " checked" : "") + '> 意味をかくす（上級）<span class="muted small">　意味を見ずに答え、わからないときだけ「意味を見る」</span></label>' : '');
    T.sections.forEach(function (sec) {
      h += '<h3>■' + esc(sec.name) + '</h3><div class="inst">' + esc(sec.inst) + '</div><div class="qlist">';
      sec.items.forEach(function (it) {
        i++;
        h += renderTestItem(it, i, s, kind, sec);
      });
      h += '</div>';
    });
    h += '<div class="score-line">';
    if (s.graded) {
      h += '<span class="score-big">' + testScore(L, st, kind) + ' / ' + testItems(T).length + '</span>' +
        '<span class="muted">別の書き方で合っているときは「○にする」で直せます。</span>' +
        '<button class="btn" data-act="retest" data-kind="' + kind + '">やり直す</button>';
    } else {
      h += '<button class="btn primary" data-act="grade" data-kind="' + kind + '">答え合わせ</button>';
    }
    h += '</div>';
    if (s.graded) h += renderWrongRetry(L, st, kind);
    return h;
  }

  // ------------------------------------------------------------ まちがえた問題だけ、その場でもう一度（点数は変えない）

  var wrongRetry = {};   // "<回のキー>|<kind>" → { on, ans: {}, graded }

  function wrongItems(L, st, kind) {
    var s = st[kind], out = [], i = -1;
    L[kind].sections.forEach(function (sec) {
      sec.items.forEach(function (it) { i++; if (!(s.over[i] || isRight(it, s.ans[i]))) out.push({ i: i, it: it, sec: sec }); });
    });
    return out;
  }

  function renderWrongRetry(L, st, kind) {
    var list = wrongItems(L, st, kind);
    if (!list.length) return "";
    var k = key(L) + "|" + kind, W = wrongRetry[k];
    if (!W || !W.on) return '<div class="btn-row wr-start"><button class="btn primary" data-act="wr-start" data-kind="' + kind + '">まちがえた' + list.length + '問だけ、もう一度</button>' +
      '<span class="muted small">今の点数はそのまま。その場で確かめるための練習です。</span></div>';
    var h = '<section class="panel wr-box"><h3>まちがえた問題だけ、もう一度（' + list.length + '問）</h3><div class="qlist">';
    list.forEach(function (x, n) {
      var a = W.ans[x.i] || "", ok = W.graded && isRight(x.it, a);
      h += '<div class="qitem' + (W.graded ? (ok ? " ok" : " ng") : "") + '"><span class="no">' + (n + 1) + '</span><div class="text">' + segHTML(x.it.q) + '</div>' +
        (x.it.mean ? '<div class="mean">意味：' + esc(x.it.mean) + '</div>' : '') +
        '<div class="ans"><input type="text" autocomplete="off" aria-label="もう一度(' + (n + 1) + ')の答え" data-act="wr-ans" data-kind="' + kind + '" data-i="' + x.i + '" value="' + esc(a) + '"' + (W.graded ? " disabled" : "") + '>' +
        (W.graded ? (ok ? '<span class="mark-ok">○</span>' : '<span class="mark-ng">×</span><span class="correct">' + esc(x.it.a) + '</span>') : '') + '</div></div>';
    });
    h += '</div><div class="score-line">';
    if (!W.graded) h += '<button class="btn primary" data-act="wr-grade" data-kind="' + kind + '">答え合わせ</button>';
    else {
      var okN = list.filter(function (x) { return isRight(x.it, W.ans[x.i]); }).length;
      h += '<span class="score-big">' + okN + ' / ' + list.length + '</span>' + (okN === list.length ? '<span>全部書けました！</span>' : '') +
        '<button class="btn" data-act="wr-start" data-kind="' + kind + '">もう一度（まちがえた問題だけ）</button>';
    }
    return h + '</div></section>';
  }

  // ------------------------------------------------------------ 意味をかくすモード（語句テスト）

  function hideMean() { try { return localStorage.getItem("kokugo:v2:hidemean") === "1"; } catch (e) { return false; } }

  view.addEventListener("change", function (e) {
    var t = e.target;
    if (t.dataset && t.dataset.act === "choicemode") {
      try { localStorage.setItem("kokugo:v2:choicemode", t.checked ? "1" : "0"); } catch (err) { /* 続ける */ }
      render(); return;
    }
    if (!t.dataset || t.dataset.act !== "hidemean") return;
    try { localStorage.setItem("kokugo:v2:hidemean", t.checked ? "1" : "0"); } catch (err) { /* 保存できなくても続ける */ }
    render();
  });

  // ------------------------------------------------------------ テストのタイマー（目標10分）

  // 開始時刻とかかった時間は kokugo:v2:timer に { "<回のキー>|<kanji/goku>": { start, used } } で保存する
  var TIMER_KEY = "kokugo:v2:timer", TIMER_LIMIT = 10 * 60;

  function timers() { try { return JSON.parse(localStorage.getItem(TIMER_KEY)) || {}; } catch (e) { return {}; } }
  function saveTimers(t) { try { localStorage.setItem(TIMER_KEY, JSON.stringify(t)); } catch (e) { /* 保存できなくても続ける */ } }
  function timerId(L, kind) { return key(L) + "|" + kind; }

  function mmss(sec) {
    sec = Math.max(0, Math.round(sec));
    return Math.floor(sec / 60) + ":" + ("0" + sec % 60).slice(-2);
  }

  function renderTimer(L, kind, graded) {
    var t = timers()[timerId(L, kind)];
    if (graded) {
      return t && t.used != null ? '<div class="timer done">かかった時間 <b>' + mmss(t.used) + '</b>' +
        (t.used <= TIMER_LIMIT ? '（目標10分以内 ◎）' : '（目標の10分をこえました）') + '</div>' : '';
    }
    if (!t || !t.start) {
      return '<div class="timer"><button class="btn small" data-act="timer-start" data-kind="' + kind + '">⏱ タイマー（10分）をスタート</button>' +
        '<span class="muted small">本番のつもりで、時間をはかって解こう。</span></div>';
    }
    return '<div class="timer running" data-timer-start="' + t.start + '">のこり <b class="timer-left">' + mmss(TIMER_LIMIT - (Date.now() - t.start) / 1000) + '</b>' +
      '<button class="btn small" data-act="timer-stop" data-kind="' + kind + '">止める</button></div>';
  }

  // 表示中のタイマーを1秒ごとに書きかえる（入力中の文字を消さないよう、画面全体は描き直さない）
  setInterval(function () {
    var el = view.querySelector(".timer.running");
    if (!el) return;
    var b = el.querySelector(".timer-left");
    if (el.dataset.countup) { b.textContent = mmss((Date.now() - +el.dataset.timerStart) / 1000); return; }
    var left = (+el.dataset.limit || TIMER_LIMIT) - (Date.now() - +el.dataset.timerStart) / 1000;
    b.textContent = left > 0 ? mmss(left) : "時間です（" + mmss(-left) + " こえた）";
    el.classList.toggle("over", left <= 0);
  }, 1000);

  // ------------------------------------------------------------ 長文のタイムアタック

  // kokugo:v2:ta に { "<回のキー>": { start, limit, end, ok, n, best: { sec, ok } } } で保存する
  function taAll() { try { return JSON.parse(localStorage.getItem("kokugo:v2:ta")) || {}; } catch (e) { return {}; } }
  function taSave(t) { try { localStorage.setItem("kokugo:v2:ta", JSON.stringify(t)); } catch (e) { /* 続ける */ } }
  function taLimit(L) { return (L.level === "hatten" ? 20 : 15) * 60; }

  function renderTA(L, st) {
    var t = taAll()[key(L)], lim = taLimit(L);
    var anyGraded = L.passage.questions.some(function (Q) { return st.q[Q.no] && st.q[Q.no].graded; });
    if (t && t.start && !t.end) {
      return '<div class="timer running ta" data-timer-start="' + t.start + '" data-limit="' + t.limit + '">タイムアタック　のこり <b class="timer-left">' + mmss(t.limit - (Date.now() - t.start) / 1000) + '</b>' +
        '<span class="muted small">問' + L.passage.questions.map(function (Q) { return (st.q[Q.no] && st.q[Q.no].graded ? "✓" : "") + Q.kanji; }).join("・") + '</span>' +
        '<button class="btn small" data-act="ta-stop">やめる</button></div>';
    }
    if (t && t.end) return taDone(L, t);
    if (anyGraded) return "";
    return '<div class="timer"><button class="btn small" data-act="ta-start">⏱ タイムアタック（' + lim / 60 + '分で3問）</button>' +
      '<span class="muted small">本番のように、時間内に3問とも答え合わせまで進もう。</span></div>';
  }

  function taDone(L, t) {
    var used = (t.end - t.start) / 1000;
    return '<div class="timer done ta-done">タイムアタック　<b>' + mmss(used) + '</b>（目安 ' + t.limit / 60 + '分' + (used <= t.limit ? '以内 ◎' : 'をこえました') + '）　正解 <b>' + t.ok + '</b> / ' + t.n +
      (t.best ? '<span class="muted small">　ベスト ' + mmss(t.best.sec) + '・' + t.best.ok + '問正解</span>' : '') + '</div>';
  }

  // 答え合わせのたびに呼ぶ：全問すんだら終了を記録する
  function taCheck(L, st) {
    var all = taAll(), t = all[key(L)];
    if (!t || !t.start || t.end) return;
    var qs = L.passage.questions;
    if (!qs.every(function (Q) { return st.q[Q.no] && st.q[Q.no].graded; })) return;
    t.end = Date.now();
    t.ok = qs.filter(function (Q) { return st.q[Q.no].pick === Q.answer; }).length;
    t.n = qs.length;
    var sec = (t.end - t.start) / 1000;
    // ベスト：正解数が多いほう、同じなら速いほう
    if (!t.best || t.ok > t.best.ok || (t.ok === t.best.ok && sec < t.best.sec)) t.best = { sec: Math.round(sec), ok: t.ok, d: ymd(new Date()) };
    taSave(all);
    setTimeout(function () { toast("タイムアタック終了：" + mmss(sec) + "・" + t.ok + "/" + t.n + "問正解"); }, 600);
  }

  // やさしいモード：同じ分野のほかの答えから3つを選んで、4択にする（同じ問題ならいつも同じ並び）
  function choiceMode() { try { return localStorage.getItem("kokugo:v2:choicemode") === "1"; } catch (e) { return false; } }

  function itemChoices(sec, it) {
    var others = [];
    sec.items.forEach(function (x) { if (x.a !== it.a && others.indexOf(x.a) < 0) others.push(x.a); });
    var seed = 0, t = it.a + it.q.map(function (g) { return g.t; }).join("");
    for (var i = 0; i < t.length; i++) seed = (seed * 31 + t.charCodeAt(i)) >>> 0;
    function rnd() { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; }
    for (var j = others.length - 1; j > 0; j--) { var k = Math.floor(rnd() * (j + 1)); var x = others[j]; others[j] = others[k]; others[k] = x; }
    var list = others.slice(0, 3).concat([it.a]);
    for (var m = list.length - 1; m > 0; m--) { var n = Math.floor(rnd() * (m + 1)); var y = list[m]; list[m] = list[n]; list[n] = y; }
    return list;
  }

  // 語句テストのヒント：答えの最初の1字を出す。使った問題は kokugo:v2:hint:<回のキー> に { "<番号>": 1 } で記録
  function hintKey(L) { return "kokugo:v2:hint:" + key(L); }
  function loadHints(L) { try { return JSON.parse(localStorage.getItem(hintKey(L))) || {}; } catch (e) { return {}; } }
  function hintHTML(it, i, s) {
    var L = current();
    if (!L) return "";
    var used = loadHints(L)[i];
    if (s.graded) return used ? '<span class="hint-used" title="ヒントを使った問題">ヒント</span>' : "";
    return used ? '<span class="hint-ch">ヒント：「' + esc(Array.from(it.a)[0]) + '…」</span>'
      : '<button class="btn small hint-btn" data-act="ghint" data-i="' + i + '" aria-label="(' + (i + 1) + ')のヒント（最初の1字）">ヒント</button>';
  }

  // ことわざ・慣用句・故事成語の自分の例文。kokugo:v2:examples に { ことば全体: 例文 } で保存
  function examples() { try { return JSON.parse(localStorage.getItem("kokugo:v2:examples")) || {}; } catch (e) { return {}; } }
  function exampleHTML(phrase) {
    if (!phrase) return "";
    var ex = examples()[phrase] || "";
    return '<label class="kmemo exmemo">✏️ 例文<input type="text" data-example="' + esc(phrase) + '" value="' + esc(ex) + '" maxlength="80" placeholder="「' + esc(phrase) + '」を使った文を作ろう"></label>';
  }
  view.addEventListener("input", function (e) {
    var t = e.target;
    if (!t.dataset || t.dataset.example === undefined) return;
    var m = examples();
    if (t.value.trim()) m[t.dataset.example] = t.value.trim(); else delete m[t.dataset.example];
    try { localStorage.setItem("kokugo:v2:examples", JSON.stringify(m)); } catch (err) { /* 続ける */ }
  });

  // 語句の例文づくり帳：kokugo:v2:examples の例文を、ことわざ・慣用句・故事成語などの分野ごとに一覧にし、
  // 意味といっしょに見直したり、書き直したり、印刷したりする（分野と意味は暗記カードのデータからさがす）
  function exInfo(lv) {
    var info = {}, lvs = [lv].concat(D.levels.filter(function (x) { return x.key !== lv.key; }));
    lvs.forEach(function (l) {
      cardDecks(l).forEach(function (d) {
        if (!/ことわざ|慣用句|故事/.test(d.name)) return;
        d.cards.forEach(function (c) { var ph = cardSpeech(d.name, c.it); if (ph && !info[ph]) info[ph] = { deck: d.name, mean: c.it.mean || "" }; });
      });
    });
    return info;
  }
  function renderExBook(lv) {
    var ex = examples(), info = exInfo(lv), groups = {}, order = [];
    Object.keys(ex).forEach(function (ph) {
      var g = (info[ph] || {}).deck || "その他";
      if (!groups[g]) { groups[g] = []; order.push(g); }
      groups[g].push(ph);
    });
    var pri = ["ことわざ", "慣用句", "故事成語"];
    order.sort(function (a, b) { var ia = pri.indexOf(a), ib = pri.indexOf(b); return (ia < 0 ? 9 : ia) - (ib < 0 ? 9 : ib) || a.localeCompare(b, "ja"); });
    var n = Object.keys(ex).length;
    var h = '<section class="hero"><h1>✏️ 例文づくり帳</h1><p class="muted">語句テストの答え合わせのあとや暗記カードで作った、自分の例文の一覧です。意味と合った使い方になっているか、ときどき読み返そう。</p></section>';
    if (!n) return h + '<p class="panel muted">まだ例文がありません。語句テストの答え合わせのあと、ことわざ・慣用句・故事成語の「✏️ 例文」に文を書くと、ここに集まります。</p>' +
      '<div class="pager"><a class="btn" href="#/level/' + lv.key + '">← 学習の一覧へ</a></div>';
    h += '<p class="small">例文 <b>' + n + '</b>こ。ここで書き直すと、そのまま保存されます（消すと一覧からなくなります）。</p>' +
      '<div class="btn-row"><button class="btn" data-act="exb-print">🖨 例文づくり帳を印刷する</button></div><div class="exb-sheet"><h2 class="exb-ptitle">例文づくり帳（' + esc(lv.name) + '）　名前（　　　　　　）</h2>';
    order.forEach(function (g) {
      h += '<section class="panel exb-g"><h3>' + esc(g) + '<small>（' + groups[g].length + '）</small></h3><ol class="exb-list">' + groups[g].sort(function (a, b) { return a.localeCompare(b, "ja"); }).map(function (ph) {
        var m = (info[ph] || {}).mean;
        return '<li><div class="exb-ph"><b>' + esc(ph) + '</b>' + (m ? '<span class="small exb-mean">意味：' + esc(m) + '</span>' : '') + '</div>' +
          '<input type="text" class="exb-in" data-example="' + esc(ph) + '" value="' + esc(ex[ph]) + '" maxlength="80" aria-label="「' + esc(ph) + '」の例文">' +
          '<p class="exb-ptext">' + esc(ex[ph]) + '</p><div class="exb-line"><span>もう一つ作ろう：</span><i></i></div></li>';
      }).join("") + '</ol></section>';
    });
    return h + '</div><div class="pager"><a class="btn" href="#/level/' + lv.key + '">← 学習の一覧へ</a></div>';
  }

  // まちがえた漢字の覚え方メモ（部首・形・まちがえたところなど）。kokugo:v2:kanjimemo に { 答えの語: メモ } で保存
  function kanjiMemos() { try { return JSON.parse(localStorage.getItem("kokugo:v2:kanjimemo")) || {}; } catch (e) { return {}; } }
  function kanjiMemoHTML(word) {
    var m = kanjiMemos()[word] || "";
    return '<label class="kmemo">📝 覚え方メモ<input type="text" data-kmemo="' + esc(word) + '" value="' + esc(m) + '" maxlength="60" placeholder="例：「候」は人べんの右に縦ぼうがある"></label>';
  }
  view.addEventListener("input", function (e) {
    var t = e.target;
    if (!t.dataset || t.dataset.kmemo === undefined) return;
    var m = kanjiMemos();
    if (t.value.trim()) m[t.dataset.kmemo] = t.value.trim(); else delete m[t.dataset.kmemo];
    try { localStorage.setItem("kokugo:v2:kanjimemo", JSON.stringify(m)); } catch (err) { /* 続ける */ }
  });

  // 書き取りで字数は合っているのに一部の字がちがうとき、ちがう字を色で示す（例：侯補 → 候補）
  function charDiff(ans, right) {
    var a = Array.from(String(ans || "").trim()), r = Array.from(right);
    if (!a.length || a.length !== r.length || !/[一-龥々]/.test(right)) return "";
    var diff = 0;
    a.forEach(function (ch, j) { if (ch !== r[j]) diff++; });
    if (!diff || diff > Math.max(1, Math.floor(r.length / 2))) return "";
    function mark(list, other) { return list.map(function (ch, j) { return ch !== other[j] ? '<mark>' + esc(ch) + '</mark>' : esc(ch); }).join(""); }
    return '<div class="char-diff">あなた <span class="cd-w">' + mark(a, r) + '</span> → 正しくは <span class="cd-r">' + mark(r, a) + '</span>' +
      '<span class="muted small">　色の字に注意（形や部首の似た字に気をつけよう）</span></div>';
  }

  function renderTestItem(it, i, s, kind, sec) {
    var h = "";
    var ok = s.over[i] || isRight(it, s.ans[i]);
    var cls = s.graded ? (ok ? " ok" : " ng") : "";
    h += '<div class="qitem' + cls + '"><span class="no">' + (i + 1) + '</span>' +
      '<div class="text">' + segHTML(it.q) + '</div>' +
      (it.mean ? (hideMean() && !s.graded ? '<div class="mean"><button class="btn small" data-act="showmean">意味を見る</button><span hidden>意味：' + esc(it.mean) + '</span></div>'
        : '<div class="mean">意味：' + esc(it.mean) + '</div>') : '') +
      '<div class="ans">' + (kind === "goku" && sec && choiceMode() && !s.graded
        ? '<div class="pick-ans" role="group" aria-label="(' + (i + 1) + ')の答えを選ぶ">' + itemChoices(sec, it).map(function (c) {
            return '<button class="btn small' + (s.ans[i] === c ? " on" : "") + '" data-act="pickans" data-kind="' + kind + '" data-i="' + i + '" data-v="' + esc(c) + '">' + esc(c) + '</button>';
          }).join("") + '</div>'
        : '<input type="text" autocomplete="off" aria-label="(' + (i + 1) + ')の答え" data-act="ans" data-kind="' + kind + '" data-i="' + i + '" value="' + esc(s.ans[i] || "") + '"' + (s.graded ? " disabled" : "") + '>');
    if (kind === "goku" && !(sec && choiceMode() && !s.graded)) h += hintHTML(it, i, s);
    if (kind === "goku" && s.graded && sec && /ことわざ|慣用句|故事/.test(sec.name)) h += exampleHTML(cardSpeech(sec.name, it));
    if (kind === "kanji" && s.graded && sec && ttsOK()) {
      // 読みの問題は答え（ひらがな）、書き取りは傍線部（カタカナ）を読み上げる
      var yomi = /読み/.test(sec.name) ? it.a : it.q.filter(function (g) { return g.u; }).map(function (g) { return g.t; }).join("");
      if (yomi) h += '<button class="btn small say-btn" data-act="say" data-t="' + esc(yomi) + '" aria-label="「' + esc(yomi) + '」の読みを聞く">🔊</button>';
    }
    if (s.graded) {
      h += ok ? '<span class="mark-ok">○</span>' : '<span class="mark-ng">×</span><span class="correct">' + esc(it.a) + '</span>';
      if (!ok && kind === "kanji") h += charDiff(s.ans[i], it.a) + kanjiMemoHTML(it.a);
      if (s.over[i] || !ok) {
        h += '<button class="btn small" data-act="over" data-kind="' + kind + '" data-i="' + i + '">' + (s.over[i] ? "×にもどす" : "○にする") + '</button>';
      }
    }
    return h + '</div></div>';
  }

  function renderGuide() {
    var h = '<h2>3　消去法の解き方ガイド</h2><div class="guide-steps">';
    D.steps.forEach(function (s) { h += '<div><b>' + esc(s.title) + '</b>' + esc(s.body) + '</div>'; });
    h += '</div><h3>×の種類（ひっかけのパターン）</h3><table class="types"><thead><tr><th>記号</th><th>×の種類</th><th>見分け方</th></tr></thead><tbody>';
    D.types.forEach(function (t) { h += '<tr><td>' + t.code + '</td><td>' + esc(t.name) + '</td><td>' + esc(t.hint) + '</td></tr>'; });
    return h + '</tbody></table><p class="muted" style="margin-top:10px">正解の選択肢は、本文の言葉をそのまま使わず「言いかえ」ていることが多いです。言葉が同じかどうかではなく、内容が同じかどうかで判断しましょう。</p>';
  }

  // ------------------------------------------------------------ 縦書き本文

  function renderPassage(P, opt) {
    opt = opt || {};
    var win = opt.window, marks = opt.marks || [], show = opt.evidence || [];
    var seenU = {};
    var h = '<div class="passage-box"><div class="passage-title"><b>' + esc(P.kind) + '「' + esc(P.title) + '」</b>' +
      '<span>' + (opt.note || "右から左へ読みます。上の数字は行番号。") + '</span></div>' +
      '<div class="passage" lang="ja" tabindex="0" role="region" aria-label="' + esc(P.kind + "「" + P.title + "」の本文（横にスクロールできます）") + '">';
    P.lines.forEach(function (line, i) {
      var no = i + 1 + (opt.offset || 0);
      var cls = "ln";
      if (win && no >= win[0] && no <= win[1]) cls += " win";
      if (marks.indexOf(no) >= 0) cls += " mark";
      if (opt.bookmarks && opt.bookmarks.indexOf(no) >= 0) cls += " bm";
      if (opt.evLines) {
        // 答え合わせのあと：印と正解の根拠のくらべ（重なった行／見落とした根拠の行）
        if (opt.evLines[no] && marks.indexOf(no) >= 0) cls += " hit";
        else if (opt.evLines[no]) cls += " missev";
      }
      h += '<div class="' + cls + '"' + (opt.noTap ? '' : ' data-act="line"') + ' data-no="' + no + '">' + (no % 5 === 0 ? '<span class="no">' + no + '</span>' : '');
      line.forEach(function (seg) {
        var c = [], label = "";
        seg.tags.forEach(function (t) {
          if (t[0] === "u") {
            c.push("u");
            if (+t.slice(1) === opt.active) c.push("active");
            if (!seenU[t]) { seenU[t] = 1; label = '<span class="ulabel">' + CIRCLED[+t.slice(1)] + '</span>'; }
          } else if (show.indexOf(t) >= 0) {
            c.push("ev", "show");
          }
        });
        h += label + (c.length ? '<span class="' + c.join(" ") + '">' + esc(seg.t) + '</span>' : esc(seg.t));
      });
      h += '</div>';
    });
    h += '</div>';
    if (opt.legend) {
      h += '<div class="legend"><span><i style="background:var(--win)"></i>前後10行の範囲</span>' +
        '<span><i style="background:var(--mark)"></i>あなたが印をつけた行</span>' +
        (show.length ? '<span><i style="background:var(--ev)"></i>正解の根拠</span>' : '') +
        (opt.evLines ? '<span><i class="lg-hit"></i>印と根拠が重なった行</span><span><i class="lg-miss"></i>見落とした根拠の行</span>' : '') + '</div>';
    }
    return h + '</div>';
  }

  // 長文の「設問を先に読む」練習：本文の前に設問（問いの文だけ）を見せ、どこに注意して読むかを1行メモする。
  // メモは kokugo:v2:premem に { "<回のキー>": { t, d } }、「毎回、本文の前に設問を見る」の設定は kokugo:v2:preread（"1"）に保存
  var prSkip = {};
  function preMemos() { try { return JSON.parse(localStorage.getItem("kokugo:v2:premem")) || {}; } catch (e) { return {}; } }
  function preOn() { try { return localStorage.getItem("kokugo:v2:preread") === "1"; } catch (e) { return false; } }
  function preRead(L) {
    var k = key(L), m = preMemos()[k], on = preOn(), gate = on && !m && !prSkip[k];
    var qs = '<ol class="pr-qs">' + L.passage.questions.map(function (Q) { return '<li><b>問' + Q.kanji + '</b>（' + esc(Q.kind) + '）' + esc(Q.prompt.replace(/を、次のア〜エから一つ選び、記号で答えなさい。$/, "を選ぶ。")) + '</li>'; }).join("") + '</ol>';
    var form = '<label class="pr-lab small">どこに注意して読む？（1行メモ）<input type="text" class="pr-in" maxlength="60" value="' + esc(m ? m.t : "") + '" placeholder="例：「わたし」の気持ちが変わるところ"></label>' +
      '<div class="btn-row"><button class="btn small primary" data-act="pr-save">' + (gate ? 'メモして本文へ進む' : 'メモを保存') + '</button>' +
      (gate ? '<button class="btn small" data-act="pr-skip">メモせずに本文を読む</button>' : '') + '</div>';
    var opt = '<label class="small pr-opt"><input type="checkbox" data-pr-on' + (on ? ' checked' : '') + '> 毎回、本文の前に設問を見る</label>';
    var h = '<details class="panel pr-box"' + (gate ? ' open' : '') + '><summary>📝 設問を先に読む' + (m ? '　<span class="small pr-done">メモ：' + esc(m.t) + '</span>' : '') + '</summary>' +
      '<p class="small muted">本文を読む前に、何がきかれるかを知っておくと、読みながら大事なところに気づきやすくなります。選択肢はまだ見ません。</p>' + qs + form + opt + '</details>';
    return { html: h, gate: gate };
  }

  // 設問の先読みメモのふり返り：結果の画面で、「設問を先に読む」で書いたメモと、その回の設問の○×をならべ、
  // メモが役に立ったかを ○△× で記録する（kokugo:v2:premrate に { "<回のキー>": "o" | "s" | "x" }）。これまでの評価の数も出す
  function preRates() { try { return JSON.parse(localStorage.getItem("kokugo:v2:premrate")) || {}; } catch (e) { return {}; } }
  function preReview(L, st) {
    var m = preMemos()[key(L)];
    if (!m) return '';
    var done = L.passage.questions.filter(function (Q) { return st.q[Q.no] && st.q[Q.no].graded; });
    var rate = preRates()[key(L)], all = preRates(), cnt = { o: 0, s: 0, x: 0 };
    Object.keys(all).forEach(function (k) { if (cnt[all[k]] != null) cnt[all[k]]++; });
    var lab = { o: "○ 役に立った", s: "△ 少し役に立った", x: "× 役に立たなかった" };
    var h = '<div class="panel prr-box"><h3>📝 先読みメモのふり返り</h3><p class="prr-memo">読む前のメモ：「' + esc(m.t) + '」</p>';
    if (done.length) h += '<ul class="prr-qs">' + done.map(function (Q) {
      var ok = st.q[Q.no].pick === Q.answer;
      return '<li class="' + (ok ? 'ok' : 'ng') + '"><b>' + (ok ? '○' : '×') + '</b> 問' + Q.kanji + '（' + esc(Q.kind) + '）</li>';
    }).join("") + '</ul>';
    h += '<p class="small">メモしたところに注意して読めたかな？ 設問を解くのに役に立った？</p><div class="btn-row prr-rate">' +
      ["o", "s", "x"].map(function (k) { return '<button class="btn small' + (rate === k ? ' primary' : '') + '" data-act="prr-rate" data-r="' + k + '" aria-pressed="' + (rate === k) + '">' + lab[k] + '</button>'; }).join("") + '</div>';
    var tot = cnt.o + cnt.s + cnt.x;
    if (tot) h += '<p class="small muted">これまでのふり返り：○ ' + cnt.o + '回・△ ' + cnt.s + '回・× ' + cnt.x + '回' +
      (tot >= 3 && cnt.x > cnt.o ? '。メモは「だれの気持ちが変わるか」「筆者の意見はどこか」など、設問の種類に合わせて書いてみよう。' : '') + '</p>';
    return h + '</div>';
  }

  function renderRead(L) {
    var pr = preRead(L);
    if (pr.gate) return '<h2>4　長文を読む</h2><p class="muted">まず設問を読んで、どこに注意して読むかをメモしよう。</p>' + pr.html;
    return '<h2>4　長文を読む</h2><p class="muted">傍線部①②③に注意しながら、最後まで読みましょう。本文は横にスクロールできます。</p>' + yosoBox(L) + pr.html +
      renderTTS() + renderOndoku(L) + renderSpeed(L) +
      '<div class="btn-row"><button class="btn small" data-act="bigprint">🖨 本文だけを大きな文字で印刷</button><span class="muted small">音読や書きこみ用（縦書き・行番号つき）</span></div>' + renderBigPrint(L) +
      '<p class="muted small">本文の行をタップすると、しおり（🔖）をはさめます。もう一度タップで外れます。<a href="#/bookmarks">しおりの一覧</a></p>' +
      renderPassage(L.passage, { bookmarks: lessonBookmarks(L).map(function (b) { return b.line; }),
        evidence: memoCheck === key(L) ? summaryKey(L).tags : [] }) + renderWordAdd(L) + renderMemo(L) + renderCharMemo(L) +
      '<p class="small"><a href="#/puzzle/' + L.level + '/' + L.no + '">🧩 段落の並べかえパズルに挑戦</a>（読んだあとに、話の流れを確かめよう）</p>' +
      (findConj(L).length ? '<p class="small"><a href="#/conj/' + L.level + '/' + L.no + '">🔗 接続語さがし（' + findConj(L).length + 'か所）</a>（「しかし」「つまり」などの前後の関係を考えよう）</p>' : '');
  }

  // ------------------------------------------------------------ 長文の読む速さ

  // kokugo:v2:readspeed に [{ lv, no, chars, sec, cpm, d }] で保存（古い順・最新200件）
  function speedLog() { try { return JSON.parse(localStorage.getItem("kokugo:v2:readspeed")) || []; } catch (e) { return []; } }
  function passageChars(L) {
    var n = 0;
    L.passage.lines.forEach(function (line) { line.forEach(function (g) { n += g.t.replace(/[\s　]/g, "").length; }); });
    return n;
  }
  var speedStart = null;   // { key, t }

  function renderSpeed(L) {
    var mine = speedLog().filter(function (x) { return x.lv === L.level && x.no === L.no; });
    var last = mine[mine.length - 1], best = mine.reduce(function (a, x) { return !a || x.cpm > a.cpm ? x : a; }, null);
    var running = speedStart && speedStart.key === key(L);
    var h = '<div class="speed-box">';
    if (running) {
      h += '<div class="timer running" data-timer-start="' + speedStart.t + '" data-countup="1">読んでいます <b class="timer-left">0:00</b>' +
        '<button class="btn small primary" data-act="speed-stop">読み終わった</button><button class="btn small" data-act="speed-cancel">やめる</button></div>';
    } else {
      h += '<button class="btn small" data-act="speed-start">⏱ 読む速さをはかる</button>' +
        '<span class="muted small">本文（' + passageChars(L) + '字）を読み始めるときに押し、読み終わったら「読み終わった」を押します。</span>';
    }
    if (last) h += '<p class="small speed-last">前回 <b>' + last.cpm + '字/分</b>（' + mmss(last.sec) + '・' + esc(last.d) + '）' +
      (best && mine.length > 1 ? '　この回のベスト ' + best.cpm + '字/分' : '') + '</p>';
    return h + '</div>';
  }

  function speedClick(el, L) {
    var act = el.dataset.act;
    if (act === "speed-start") { speedStart = { key: key(L), t: Date.now() }; render(); return true; }
    if (act === "speed-cancel") { speedStart = null; render(); return true; }
    if (act === "speed-stop" && speedStart) {
      var sec = (Date.now() - speedStart.t) / 1000;
      speedStart = null;
      if (sec < 20) { toast("短すぎるため記録しませんでした。最後まで読んでから押そう"); render(); return true; }
      var chars = passageChars(L), cpm = Math.round(chars / (sec / 60));
      var log = speedLog();
      log.push({ lv: L.level, no: L.no, chars: chars, sec: Math.round(sec), cpm: cpm, d: ymd(new Date()) });
      try { localStorage.setItem("kokugo:v2:readspeed", JSON.stringify(log.slice(-200))); } catch (e) { /* 続ける */ }
      markStudied();
      render();
      toast("1分あたり " + cpm + " 字で読みました（" + mmss(sec) + "）");
      return true;
    }
    return false;
  }

  function renderSpeedHistory(lv) {
    var log = speedLog();
    var h = '<section class="panel record"><h2>長文を読む速さ</h2>';
    if (!log.length) return h + '<p class="muted">「長文を読む」で「読む速さをはかる」を使うと、ここに1分あたりの字数の変化が出ます。</p></section>';
    var recent = log.slice(-15), max = Math.max.apply(null, recent.map(function (x) { return x.cpm; }));
    var avg = function (a) { return a.length ? Math.round(a.reduce(function (s2, x) { return s2 + x.cpm; }, 0) / a.length) : null; };
    var first = avg(log.slice(0, 3)), lastA = avg(log.slice(-3));
    h += '<p class="muted small">最近の' + recent.length + '回（全レベル）。速さよりも、内容をつかめているかが大切です。設問の正答率といっしょに見ましょう。</p><div class="speed-bars">';
    recent.forEach(function (x) {
      var L = lessonOf(x.lv, x.no);
      h += '<div class="sb-row"><span class="sb-name">' + esc(L ? L.levelName + " " + noLabel(L) : x.lv + " " + x.no) + '</span>' +
        '<span class="sb-bar"><i style="width:' + Math.round(x.cpm / max * 100) + '%"></i></span><b>' + x.cpm + '</b><span class="muted small">' + esc(x.d.slice(5)) + '</span></div>';
    });
    h += '</div>';
    if (log.length >= 6) h += '<p class="small">はじめの3回の平均 ' + first + '字/分 → 最近の3回の平均 ' + lastA + '字/分</p>';
    return h + speedChart(lv) + '</section>';
  }

  // 長文の読む速さを回ごとの折れ線グラフで見せる（kokugo:v2:readspeed を読むだけ）。
  // その回で最初にはかった速さ（○）と、いちばん速かった速さ（●）を、回の番号順に結ぶ
  function speedChart(lv) {
    var lk = typeof lv === "string" ? lv : lv.key, byNo = {};
    speedLog().forEach(function (x) {
      if (x.lv !== lk || !(x.cpm > 0)) return;
      var b = byNo[x.no] || (byNo[x.no] = { no: x.no, first: x.cpm, best: x.cpm, n: 0 });
      b.best = Math.max(b.best, x.cpm); b.n++;
    });
    var pts = Object.keys(byNo).map(function (k) { return byNo[k]; }).sort(function (a, b) { return Number(a.no) - Number(b.no); });
    var lvName = levelOf(lk).name || lk;
    var goal = speedGoal(lk);
    var h = '<div class="spc"><h3 class="small">' + esc(lvName) + '：回ごとの読む速さ（字/分）</h3>' +
      '<label class="small spg">目安の速さ <input type="number" inputmode="numeric" min="100" max="2000" step="10" data-spg="' + esc(lk) + '" value="' + (goal || "") + '" placeholder="例 500"> 字/分</label>';
    if (pts.length < 2) return h + '<p class="muted small">2回分以上はかると、回ごとの折れ線グラフが出ます。</p></div>';
    var W = 340, H = 170, L0 = 34, R0 = 10, T0 = 12, B0 = 26;
    var vals = goal ? [goal] : []; pts.forEach(function (p) { vals.push(p.first, p.best); });
    var lo = Math.max(0, Math.floor(Math.min.apply(null, vals) / 50) * 50 - 50), hi = Math.ceil(Math.max.apply(null, vals) / 50) * 50 + 50;
    var xOf = function (i) { return L0 + (pts.length === 1 ? 0 : i * (W - L0 - R0) / (pts.length - 1)); };
    var yOf = function (v) { return T0 + (hi - v) / (hi - lo) * (H - T0 - B0); };
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="回ごとの読む速さの折れ線グラフ">';
    var step = Math.max(50, Math.ceil((hi - lo) / 4 / 50) * 50);
    for (var g = lo; g <= hi; g += step) svg += '<line class="spc-grid" x1="' + L0 + '" x2="' + (W - R0) + '" y1="' + yOf(g) + '" y2="' + yOf(g) + '"/><text class="spc-ax" x="' + (L0 - 4) + '" y="' + (yOf(g) + 3) + '" text-anchor="end">' + g + '</text>';
    var line = function (k) { return pts.map(function (p, i) { return (i ? "L" : "M") + xOf(i).toFixed(1) + " " + yOf(p[k]).toFixed(1); }).join(" "); };
    if (goal) svg += '<line class="spc-goal" x1="' + L0 + '" x2="' + (W - R0) + '" y1="' + yOf(goal) + '" y2="' + yOf(goal) + '"/><text class="spc-goal-t" x="' + (W - R0) + '" y="' + (yOf(goal) - 4) + '" text-anchor="end">目安 ' + goal + '</text>';
    svg += '<path class="spc-first" d="' + line("first") + '"/><path class="spc-best" d="' + line("best") + '"/>';
    var every = Math.ceil(pts.length / 8);
    pts.forEach(function (p, i) {
      svg += '<circle class="spc-first-pt" cx="' + xOf(i) + '" cy="' + yOf(p.first) + '" r="3"><title>' + esc(String(p.no)) + '回 はじめ ' + p.first + '字/分</title></circle>' +
        '<circle class="spc-best-pt" cx="' + xOf(i) + '" cy="' + yOf(p.best) + '" r="3.5"><title>' + esc(String(p.no)) + '回 ベスト ' + p.best + '字/分（' + p.n + '回はかった）</title></circle>';
      if (i % every === 0 || i === pts.length - 1) svg += '<text class="spc-ax" x="' + xOf(i) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(String(p.no)) + '</text>';
    });
    svg += '</svg>';
    var last = pts[pts.length - 1];
    if (goal) {
      var hit = pts.filter(function (p) { return p.best >= goal; }).length;
      svg += '<p class="small spg-sum">目安 ' + goal + '字/分にとどいた回：<b>' + hit + ' / ' + pts.length + '</b>' + (last.best >= goal ? '　最新の回もとどいています。' : '　最新の回まで、あと ' + (goal - last.best) + '字/分。') + '</p>';
    }
    return h + svg + '<p class="small spc-key"><span class="spc-k1">○ はじめてはかった速さ</span><span class="spc-k2">● その回のベスト</span><span>（横は回の番号）</span></p>' +
      '<p class="muted small">最新の第' + esc(String(last.no)) + '回：はじめ ' + last.first + '字/分' + (last.n > 1 ? '、ベスト ' + last.best + '字/分' : '') + '</p></div>';
  }

  // ------------------------------------------------------------ 本文だけを大きな文字で印刷

  function renderBigPrint(L) {
    var P = L.passage, PER = 14, pages = Math.ceil(P.lines.length / PER);
    var h = '<section class="bigprint" aria-hidden="true">';
    for (var pg = 0; pg < pages; pg++) {
      h += '<div class="bp-page"><div class="bp-head">' + esc(L.levelName + " " + noLabel(L)) + '　' + esc(P.kind) + '「' + esc(P.title) + '」（' + (pg + 1) + '/' + pages + '）　名前（　　　　　　）</div><div class="bp-body">';
      P.lines.slice(pg * PER, pg * PER + PER).forEach(function (line, j) {
        var no = pg * PER + j + 1;
        h += '<div class="bp-line">' + (no % 5 === 0 ? '<span class="bp-no">' + no + '</span>' : '') + line.map(function (g) {
          var u = g.tags.filter(function (t) { return t[0] === "u"; })[0];
          return u ? '<span class="bp-u">' + esc(g.t) + '</span>' : esc(g.t);
        }).join("") + '</div>';
      });
      h += '</div></div>';
    }
    return h + '</section>';
  }

  // ------------------------------------------------------------ おうちで音読カード（保護者向け）

  // 傍線部をふくむ段落を中心に、12行までの本文を大きな縦書きで1枚に。下に「読んだ日・回数・サイン」の欄
  var olQ = {};
  function olRange(L, Q) {
    var P = L.passage, ps = paragraphs(P), MAX = 12, u0 = Q.u[0], u1 = Q.u[1];
    var sel = ps.filter(function (p) { return p.e >= u0 - 3 && p.s <= u1 + 3; });
    var core = function (p) { return p.e >= u0 && p.s <= u1; };
    var span = function () { return sel[sel.length - 1].e - sel[0].s + 1; };
    while (span() > MAX && sel.length > 1) {
      var a = sel[0], b = sel[sel.length - 1];
      if (core(a) && core(b)) break;
      if (!core(a) && (core(b) || u0 - a.s >= b.e - u1)) sel.shift(); else sel.pop();
    }
    var s0 = sel[0].s, e0 = sel[sel.length - 1].e;
    if (e0 - s0 + 1 > MAX) { s0 = Math.max(s0, u0 - 2); e0 = Math.min(e0, s0 + MAX - 1); }
    return [s0, e0];
  }
  function ondokuCard(L) {
    var P = L.passage, qi = olQ[key(L)] || 0, Q = P.questions[qi], r = olRange(L, Q);
    var h = '<details class="panel ol-box"><summary><b>🏠 おうちで音読カード</b><span class="muted small">　保護者の方へ：傍線部のまわりを大きな字で印刷し、読んだらサイン</span></summary>' +
      '<p class="small">どの傍線部のまわりを読みますか？</p><div class="btn-row">';
    P.questions.forEach(function (x, i) {
      h += '<button class="btn small' + (i === qi ? ' on' : '') + '" data-act="ol-q" data-i="' + i + '">傍線部' + "①②③④⑤"[x.no - 1] + '（問' + x.kanji + '）</button>';
    });
    h += '<button class="btn primary small" data-act="ol-print">🖨 印刷する</button></div>';
    h += '<div class="ol-sheet"><div class="ol-head"><b>おうちで音読カード</b>　' + esc(L.levelName + " " + noLabel(L)) + '　' + esc(P.kind) + '「' + esc(P.title) + '」　' + r[0] + '〜' + r[1] + '行目</div>' +
      '<div class="ol-text"><div class="ol-body">';
    P.lines.slice(r[0] - 1, r[1]).forEach(function (line) {
      h += '<div class="ol-line">' + line.map(function (g) {
        var u = g.tags.indexOf("u" + Q.no) >= 0;
        return u ? '<span class="bp-u">' + esc(g.t) + '</span>' : esc(g.t);
      }).join("") + '</div>';
    });
    h += '</div></div><p class="ol-tips">めあて：①はっきりした声で　②「、」「。」で区切って　③傍線部の気持ち・考えを思いうかべて</p>' +
      '<table class="ol-table"><thead><tr><th>読んだ日</th><th>読んだ回数</th><th>①</th><th>②</th><th>③</th><th>おうちの人のサイン・ひとこと</th></tr></thead><tbody>';
    for (var i = 0; i < 3; i++) h += '<tr><td>　/　</td><td>○ ○ ○</td><td></td><td></td><td></td><td></td></tr>';
    return h + '</tbody></table><p class="ol-foot">①〜③は ◎（よくできた）・○（できた）・△（もう少し）でつけよう。</p></div></details>';
  }

  // ------------------------------------------------------------ 長文のしおり

  // kokugo:v2:bookmarks に [{ lv, no, line, text, d }] で保存（新しいものが先）
  function allBookmarks() { try { return JSON.parse(localStorage.getItem("kokugo:v2:bookmarks")) || []; } catch (e) { return []; } }
  function saveBookmarks(b) { try { localStorage.setItem("kokugo:v2:bookmarks", JSON.stringify(b.slice(0, 300))); } catch (e) { /* 続ける */ } }
  function lessonBookmarks(L) { return allBookmarks().filter(function (b) { return b.lv === L.level && b.no === L.no; }); }

  function toggleBookmark(L, line) {
    var b = allBookmarks(), i = -1;
    b.forEach(function (x, j) { if (x.lv === L.level && x.no === L.no && x.line === line) i = j; });
    if (i >= 0) { b.splice(i, 1); toast("しおりを外しました"); }
    else {
      var text = L.passage.lines[line - 1].map(function (g) { return g.t; }).join("").replace(/^[　\s]+/, "");
      b.unshift({ lv: L.level, no: L.no, line: line, text: text, d: ymd(new Date()) });
      toast("🔖 " + line + "行目にしおりをはさみました");
    }
    saveBookmarks(b);
  }

  var pendingJump = null;   // しおりの一覧から開いたとき、本文のその行へ移る

  function renderBookmarks() {
    var b = allBookmarks();
    var h = '<section class="hero"><h1>しおりの一覧</h1><p class="muted">「長文を読む」で本文の行をタップすると、しおりをはさめます。</p></section>';
    if (!b.length) return h + '<p class="muted">しおりはまだありません。</p><div class="pager"><a class="btn" href="#/">← ホームへ</a></div>';
    h += '<ul class="bm-list">';
    b.forEach(function (x, i) {
      var L = lessonOf(x.lv, x.no);
      if (!L) return;
      h += '<li><a href="' + path(L, "read") + '" data-act="bm-open" data-i="' + i + '"><span class="lv-chip">' + esc(L.levelName) + '</span>' + esc(noLabel(L)) + '「' + esc(L.passage.title) + '」' + x.line + '行目</a>' +
        '<p>' + esc(x.text) + '</p><span class="muted small">' + esc(x.d) + '</span>' +
        '<button class="btn small" data-act="bm-del" data-i="' + i + '" aria-label="このしおりを外す">外す</button></li>';
    });
    return h + '</ul><div class="pager"><a class="btn" href="#/">← ホームへ</a></div>';
  }

  // ------------------------------------------------------------ 自分の単語帳

  // kokugo:v2:words に [{ id, w, mean, lv, no, line, d, known }] で保存（新しいものが先）
  function allWords() { try { return JSON.parse(localStorage.getItem("kokugo:v2:words")) || []; } catch (e) { return []; } }
  function saveWords(w) { try { localStorage.setItem("kokugo:v2:words", JSON.stringify(w.slice(0, 500))); } catch (e) { /* 続ける */ } }

  function renderWordAdd(L) {
    var mine = allWords().filter(function (x) { return x.lv === L.level && x.no === L.no; });
    return '<section class="panel word-add"><h3>📒 わからない言葉を単語帳へ</h3>' +
      '<p class="muted small">本文の言葉を指でなぞって選び「選んだ言葉を入れる」を押すか、言葉を入力して登録しよう。意味はあとから辞書で調べて書きこめます。</p>' +
      '<div class="wa-row"><input type="text" data-wa="w" aria-label="登録する言葉" placeholder="言葉" maxlength="30">' +
      '<button class="btn small" data-act="wa-sel">選んだ言葉を入れる</button></div>' +
      '<div class="wa-row"><input type="text" data-wa="mean" aria-label="言葉の意味" placeholder="意味（わかれば）" maxlength="120">' +
      '<button class="btn small primary" data-act="wa-add">登録</button></div>' +
      (mine.length ? '<p class="small">この回で登録した言葉：' + mine.map(function (x) { return esc(x.w); }).join("、") + '　<a href="#/words">単語帳を開く</a></p>' : '') + '</section>';
  }

  var wordSel = { w: "", line: null };   // 選んだ言葉（ボタンを押すと選択が消える端末があるため、選んだときに覚えておく）
  document.addEventListener("selectionchange", function () {
    var sel = window.getSelection && window.getSelection();
    if (!sel || !String(sel).trim()) return;
    var n = sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentNode);
    var ln = n && n.closest && n.closest(".passage .ln");
    if (!ln) return;
    wordSel = { w: String(sel).replace(/\s+/g, "").slice(0, 30), line: +ln.dataset.no };
  });

  function addWord(L, w, mean, line) {
    w = (w || "").trim(); mean = (mean || "").trim();
    if (!w) { toast("言葉を入力してください"); return false; }
    var list = allWords();
    if (list.some(function (x) { return x.w === w && x.lv === L.level && x.no === L.no; })) { toast("「" + w + "」はもう登録してあります"); return false; }
    list.unshift({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), w: w, mean: mean, lv: L.level, no: L.no, line: line || null, d: ymd(new Date()), known: false });
    saveWords(list);
    toast("📒「" + w + "」を単語帳に登録しました");
    return true;
  }

  var wordCard = { pos: 0, flipped: false };

  function renderWords(cardsMode) {
    var list = allWords();
    var h = '<section class="hero"><h1>自分の単語帳</h1><p class="muted">長文を読んでいてわからなかった言葉を集めました。辞書で調べて意味を書きこもう。</p></section>';
    var back = '<div class="pager"><a class="btn" href="#/">← ホームへ</a></div>';
    if (!list.length) return h + '<p class="muted">まだ言葉はありません。「長文を読む」の本文の下から登録できます。</p>' + back;
    var left = list.filter(function (x) { return !x.known; });
    if (cardsMode) {
      h += '<div class="btn-row" style="margin-bottom:10px"><a class="btn small" href="#/words">← 一覧へ</a><span class="muted small">まだ覚えていない言葉 ' + left.length + '語</span></div>';
      if (!left.length) return h + '<div class="panel"><p>全部「覚えた」になりました！</p></div>' + back;
      if (wordCard.pos >= left.length) wordCard.pos = 0;
      var x = left[wordCard.pos], L = lessonOf(x.lv, x.no);
      h += '<button class="flashcard' + (wordCard.flipped ? " flipped" : "") + '" data-act="wc-flip" aria-label="カードをめくる"><span class="fc-q">' + esc(x.w) + '</span>' +
        (wordCard.flipped ? '<span class="fc-a wc-mean">' + (x.mean ? esc(x.mean) : '（意味はまだ書いていません）') + '</span>' : '<span class="fc-hint">意味を思い出してからタップ</span>') +
        '<span class="fc-from">' + (L ? esc(L.levelName + " " + noLabel(L)) : "") + '</span></button>' +
        '<div class="btn-row card-btns"><button class="btn" data-act="wc-next">もう一度</button><button class="btn primary" data-act="wc-known" data-id="' + x.id + '">覚えた</button></div>' +
        '<p class="muted small">' + (wordCard.pos + 1) + ' / ' + left.length + '</p>';
      return h + back;
    }
    h += '<div class="btn-row" style="margin-bottom:12px">' + (left.length ? '<a class="btn primary" href="#/words/cards">カードで見直す（' + left.length + '語）</a>' : '') +
      '<span class="muted small">' + list.length + '語・覚えた ' + (list.length - left.length) + '語</span></div><ul class="word-list">';
    list.forEach(function (x) {
      var L = lessonOf(x.lv, x.no);
      h += '<li class="' + (x.known ? "known" : "") + '"><div class="wl-head"><b>' + esc(x.w) + '</b>' +
        (L ? '<a class="small" href="' + path(L, "read") + '" data-act="wl-open" data-line="' + (x.line || "") + '">' + esc(L.levelName + " " + noLabel(L)) + (x.line ? " " + x.line + "行目" : "") + '</a>' : '') + '</div>' +
        '<input type="text" class="wl-mean" data-act="wl-mean" data-id="' + x.id + '" value="' + esc(x.mean || "") + '" placeholder="意味を書こう" aria-label="「' + esc(x.w) + '」の意味" maxlength="120">' +
        '<div class="wl-btns"><label class="small"><input type="checkbox" data-act="wl-known" data-id="' + x.id + '"' + (x.known ? " checked" : "") + '> 覚えた</label>' +
        '<button class="btn small" data-act="wl-del" data-id="' + x.id + '" aria-label="「' + esc(x.w) + '」を消す">消す</button></div></li>';
    });
    return h + '</ul>' + back;
  }

  function wordsClick(el) {
    var act = el.dataset.act, list = allWords();
    if (act === "wc-flip") { wordCard.flipped = !wordCard.flipped; render(); return true; }
    if (act === "wc-next") { wordCard.pos++; wordCard.flipped = false; render(); return true; }
    if (act === "wc-known") {
      list.forEach(function (x) { if (x.id === el.dataset.id) x.known = true; });
      saveWords(list); wordCard.flipped = false; render(); return true;
    }
    if (act === "wl-del") {
      if (!window.confirm("この言葉を単語帳から消しますか？")) return true;
      saveWords(list.filter(function (x) { return x.id !== el.dataset.id; })); render(); return true;
    }
    if (act === "wl-open") { if (el.dataset.line) pendingJump = +el.dataset.line; return true; }
    return false;
  }

  view.addEventListener("change", function (e) {
    var t = e.target;
    if (!t.dataset || route().page !== "words") return;
    if (t.dataset.act === "wl-mean" || t.dataset.act === "wl-known") {
      var list = allWords();
      list.forEach(function (x) {
        if (x.id !== t.dataset.id) return;
        if (t.dataset.act === "wl-mean") x.mean = t.value.trim(); else x.known = t.checked;
      });
      saveWords(list);
      if (t.dataset.act === "wl-known") render();
    }
  });

  // ------------------------------------------------------------ 長文の要約メモ（段落ごとに一言）

  // 段落：行の頭が全角スペースか「」で始まる行から、次の段落の前まで
  function paragraphs(P) {
    var out = [];
    P.lines.forEach(function (line, i) {
      var t = line.map(function (g) { return g.t; }).join("");
      if (i === 0 || /^[　「『]/.test(t)) out.push({ s: i + 1, e: i + 1, head: t.replace(/^[　\s]+/, "") });
      else out[out.length - 1].e = i + 1;
    });
    return out;
  }

  function memoKey(L) { return "kokugo:v2:memo:" + key(L).replace(/^kokugo:v2:/, ""); }
  function loadMemo(L) { try { return JSON.parse(localStorage.getItem(memoKey(L))) || { p: [], all: "" }; } catch (e) { return { p: [], all: "" }; } }

  function renderMemo(L) {
    var M = loadMemo(L), paras = paragraphs(L.passage);
    var h = '<details class="panel memo"' + (M.all || M.p.some(Boolean) || memoCheck === key(L) ? " open" : "") + '><summary><b>要約メモ</b><span class="muted small">　段落ごとに、何が書いてあるかを一言でまとめよう</span></summary><ol class="memo-list">';
    paras.forEach(function (pa, i) {
      h += '<li><div class="memo-head"><button class="goline" data-act="goline" data-s="' + pa.s + '" data-e="' + pa.e + '">' + lineLabel(pa.s, pa.e) + '</button>' +
        '<span class="muted small">' + esc(pa.head.slice(0, 18)) + (pa.head.length > 18 ? "…" : "") + '</span></div>' +
        '<input type="text" class="memo-in" data-memo="' + i + '" aria-label="第' + (i + 1) + '段落のメモ" value="' + esc(M.p[i] || "") + '" placeholder="例：〜について書いている"></li>';
    });
    h += '</ol><label class="memo-all">全体の要約（筆者がいちばん言いたいこと・話の中心）<textarea data-memo="all" rows="3">' + esc(M.all || "") + '</textarea></label>' +
      '<div class="btn-row"><button class="btn small" data-act="memo-check">要約を確かめる</button><button class="btn small" data-act="memo-print">メモを印刷する</button><span class="muted small">書いたメモはこの端末に自動で保存されます。</span></div>' +
      (memoCheck === key(L) ? renderSummaryCheck(L, M) : '') +
      '<section class="memo-print" aria-hidden="true"><h1>要約メモ　' + esc(L.levelName + " " + noLabel(L) + "　" + L.passage.kind + "「" + L.passage.title + "」") + '</h1><ol>' +
      paras.map(function (pa, i) { return '<li><b>' + lineLabel(pa.s, pa.e) + '</b>　' + esc(M.p[i] || "") + '</li>'; }).join("") +
      '</ol><p><b>全体の要約</b><br>' + esc(M.all || "").replace(/\n/g, "<br>") + '</p></section></details>';
    return h;
  }

  // ------------------------------------------------------------ 登場人物メモ（物語文）

  // kokugo:v2:chars:<回> に [{ n: 名前, r: 関係, a: はじめの気持ち, b: 終わりの気持ち }]
  function charKey(L) { return "kokugo:v2:chars:" + key(L).replace(/^kokugo:v2:/, ""); }
  function loadChars(L) { try { return JSON.parse(localStorage.getItem(charKey(L))) || []; } catch (e) { return []; } }
  function saveChars(L, c) { try { localStorage.setItem(charKey(L), JSON.stringify(c)); } catch (e) { /* 続ける */ } }

  function renderCharMemo(L) {
    if (!/物語/.test(L.passage.kind)) return "";
    var rows = loadChars(L);
    if (!rows.length) rows = [{ n: "", r: "主人公", a: "", b: "" }];
    var h = '<details class="panel char-memo"' + (loadChars(L).length ? " open" : "") + '><summary><b>登場人物メモ</b><span class="muted small">　人物ごとに、関係と気持ちの変化をまとめよう</span></summary>' +
      '<div class="table-wrap"><table class="char-tbl"><thead><tr><th>名前</th><th>主人公との関係</th><th>はじめの気持ち</th><th>終わりの気持ち</th></tr></thead><tbody>';
    rows.forEach(function (x, i) {
      h += '<tr>' + ["n", "r", "a", "b"].map(function (f) {
        return '<td><input type="text" data-char="' + i + '" data-f="' + f + '" value="' + esc(x[f] || "") + '" maxlength="40" aria-label="' + (i + 1) + '人目の' + { n: "名前", r: "関係", a: "はじめの気持ち", b: "終わりの気持ち" }[f] + '"></td>';
      }).join("") + '</tr>';
    });
    var named = rows.filter(function (x) { return (x.n || "").trim(); });
    h += '</tbody></table></div><div class="btn-row"><button class="btn small" data-act="char-add">＋ 人物を追加</button>' +
      (named.length ? '<button class="btn small" data-act="char-print">🖨 登場人物カードを印刷</button>' : '') +
      '<span class="muted small">気持ちが変わったきっかけ（できごと・言葉）にも注目しよう。心情の設問のヒントになります。</span></div>';
    h += '<div class="char-cards"><p class="cc-head">' + esc(L.levelName + " " + noLabel(L)) + '　' + esc(L.passage.kind) + '「' + esc(L.passage.title) + '」　登場人物カード</p><div class="cc-grid">';
    named.forEach(function (x) {
      h += '<div class="cc-card"><p class="cc-name">' + esc(x.n) + '</p><p class="cc-rel">' + esc(x.r || "　") + '</p>' +
        '<p class="cc-feel"><span>はじめ</span>' + esc(x.a || "") + '</p><p class="cc-arrow">↓ きっかけ：</p><p class="cc-feel"><span>終わり</span>' + esc(x.b || "") + '</p></div>';
    });
    return h + '</div></div></details>';
  }

  view.addEventListener("input", function (e) {
    var t = e.target, L = current();
    if (!L || !t.dataset || t.dataset.char === undefined) return;
    var rows = loadChars(L), i = +t.dataset.char;
    while (rows.length <= i) rows.push({ n: "", r: rows.length ? "" : "主人公", a: "", b: "" });
    rows[i][t.dataset.f] = t.value;
    saveChars(L, rows);
  });

  // ------------------------------------------------------------ 要約チェック

  var memoCheck = null;   // 確かめている回のキー
  var KEY_KINDS = ["筆者の考え", "本文の内容に合うもの", "内容一致", "心情", "心情の変化"];

  // 話の中心になる行：筆者の考え・心情などの設問の根拠（なければ最後の設問の根拠）
  function summaryKey(L) {
    var qs = L.passage.questions.filter(function (Q) { return KEY_KINDS.indexOf(Q.kind) >= 0; });
    if (!qs.length) qs = L.passage.questions.slice(-1);
    var ev = [];
    qs.forEach(function (Q) { Q.evidence.forEach(function (e) { ev.push(e); }); });
    var words = [], seen = {};
    ev.forEach(function (e) {
      (e.text.match(/[一-龥々]{2,}|[ァ-ヴー]{2,}/g) || []).forEach(function (w) {
        if (!seen[w] && words.length < 10) { seen[w] = 1; words.push(w); }
      });
    });
    return { ev: ev, tags: ev.map(function (e) { return e.tag; }), words: words };
  }

  function renderSummaryCheck(L, M) {
    var K = summaryKey(L), text = (M.all || "") + (M.p || []).join("");
    var h = '<div class="sum-check"><h4>話の中心になる部分（本文に色をつけました）</h4><ul>';
    K.ev.forEach(function (e) {
      h += '<li><button class="goline" data-act="goline" data-s="' + e.s + '" data-e="' + e.e + '">' + lineLabel(e.s, e.e) + '</button> ' + esc(e.text) + '</li>';
    });
    h += '</ul>';
    if (!(M.all || "").trim()) return h + '<p class="muted small">「全体の要約」を書いてから押すと、大事な言葉が入っているかも確かめられます。</p></div>';
    var inW = K.words.filter(function (w) { return text.indexOf(w) >= 0; }), outW = K.words.filter(function (w) { return text.indexOf(w) < 0; });
    h += '<p class="small">あなたの要約に入っている大事な言葉：' + (inW.length ? inW.map(function (w) { return '<span class="kw in">' + esc(w) + '</span>'; }).join("") : '―') + '</p>' +
      '<p class="small">まだ入っていない言葉：' + (outW.length ? outW.map(function (w) { return '<span class="kw out">' + esc(w) + '</span>'; }).join("") : '―') + '</p>' +
      '<p class="muted small">言葉が同じでなくても、同じ内容を自分の言葉で言いかえていれば大丈夫です。上の部分とくらべて、筆者の考え（話の中心）がぬけていないかを確かめよう。設問を解き終わってから使うのがおすすめです。</p>';
    return h + '</div>';
  }

  view.addEventListener("input", function (e) {
    var t = e.target, L = current();
    if (!L || !t.dataset || t.dataset.memo === undefined) return;
    var M = loadMemo(L);
    if (t.dataset.memo === "all") M.all = t.value; else M.p[+t.dataset.memo] = t.value;
    try { localStorage.setItem(memoKey(L), JSON.stringify(M)); } catch (err) { /* 保存できなくても続ける */ }
  });

  // ------------------------------------------------------------ 音読チェック（1文ずつ「読めた／つかえた」）

  // 結果は kokugo:v2:ondoku に { "<回のキー>": { d: 日付, n: 文の数, miss: [つかえた文の番号] } } で保存
  var ondoku = null;   // { key, pos, miss: [] }

  function ondokuSaved() { try { return JSON.parse(localStorage.getItem("kokugo:v2:ondoku")) || {}; } catch (e) { return {}; } }

  function passageSentences(P) {
    // 読み上げと同じ区切り。行のかわりに本文データから作る（画面を描く前でも使える）
    var fake = P.lines.map(function (line, i) { return { textContent: line.map(function (g) { return g.t; }).join(""), no: i + 1 }; });
    return ttsChunks(fake).map(function (c) { return { text: c.text.replace(/[\s　]/g, ""), lines: c.lines.map(function (x) { return x.no; }) }; });
  }

  function renderOndoku(L) {
    var k = key(L), last = ondokuSaved()[k];
    if (!ondoku || ondoku.key !== k) {
      return '<div class="ondoku-start btn-row"><button class="btn small" data-act="ondoku-start">🎤 音読チェックをする</button>' +
        (last ? '<span class="muted small">前回（' + esc(last.d) + '）：' + last.n + '文中 つかえた文 ' + last.miss.length + '</span>' : '<span class="muted small">1文ずつ声に出して読み、「読めた／つかえた」をつけます。</span>') + '</div>';
    }
    var S = passageSentences(L.passage);
    if (ondoku.pos >= S.length) {
      var h = '<div class="panel ondoku"><h3>音読チェックの結果</h3><p><b>' + S.length + '文中 ' + (S.length - ondoku.miss.length) + '文</b> をすらすら読めました。</p>';
      if (ondoku.miss.length) {
        h += '<p class="small">つかえた文（もう一度読んでみよう）：</p><ol class="ondoku-miss">' + ondoku.miss.map(function (i) {
          return '<li><button class="goline" data-act="goline" data-s="' + S[i].lines[0] + '" data-e="' + S[i].lines[S[i].lines.length - 1] + '">' + lineLabel(S[i].lines[0], S[i].lines[S[i].lines.length - 1]) + '</button>　' + esc(S[i].text) + '</li>';
        }).join("") + '</ol>';
      }
      return h + '<div class="btn-row"><button class="btn small" data-act="ondoku-start">もう一度</button><button class="btn small" data-act="ondoku-close">とじる</button></div></div>';
    }
    var cur = S[ondoku.pos];
    return '<div class="panel ondoku"><div class="muted small">音読チェック　' + (ondoku.pos + 1) + ' / ' + S.length + '文　（' + lineLabel(cur.lines[0], cur.lines[cur.lines.length - 1]) + '）</div>' +
      '<p class="ondoku-text">' + esc(cur.text) + '</p>' +
      '<div class="btn-row"><button class="btn primary" data-act="ondoku-ok">○ 読めた</button><button class="btn" data-act="ondoku-ng">△ つかえた</button>' +
      '<button class="btn small" data-act="ondoku-close">やめる</button></div></div>';
  }

  function ondokuClick(el, L) {
    var act = el.dataset.act, k = key(L);
    if (act === "ondoku-start") { ondoku = { key: k, pos: 0, miss: [] }; render(); return true; }
    if (act === "ondoku-close") { ondoku = null; render(); return true; }
    if ((act === "ondoku-ok" || act === "ondoku-ng") && ondoku) {
      if (act === "ondoku-ng") ondoku.miss.push(ondoku.pos);
      ondoku.pos++;
      var S = passageSentences(L.passage);
      if (ondoku.pos >= S.length) {
        var all = ondokuSaved();
        all[k] = { d: ymd(new Date()), n: S.length, miss: ondoku.miss };
        try { localStorage.setItem("kokugo:v2:ondoku", JSON.stringify(all)); } catch (e) { /* 保存できなくても続ける */ }
        markStudied();
      }
      render();
      // 読んでいる文の行を本文で光らせる
      if (ondoku.pos < S.length) gotoLines(S[ondoku.pos].lines[0], S[ondoku.pos].lines[S[ondoku.pos].lines.length - 1]);
      return true;
    }
    return false;
  }

  // ------------------------------------------------------------ 長文の読み上げ（端末の音声読み上げ）

  var tts = { on: false, rate: 1, line: 0 };

  function ttsOK() { return "speechSynthesis" in window && "SpeechSynthesisUtterance" in window; }

  function renderTTS() {
    if (!ttsOK()) return "";
    return '<div class="tts btn-row"><button class="btn small" data-act="tts">' + (tts.on ? "■ 読み上げを止める" : "▶ 本文を読み上げる") + '</button>' +
      '<label class="muted small">速さ <select data-act="tts-rate">' +
      [[0.8, "ゆっくり"], [1, "ふつう"], [1.3, "はやい"]].map(function (r) {
        return '<option value="' + r[0] + '"' + (tts.rate === r[0] ? " selected" : "") + '>' + r[1] + '</option>';
      }).join("") + '</select></label><span class="muted small">読んでいる行が光ります。</span></div>';
  }

  function ttsStop() {
    tts.on = false;
    if (ttsOK()) window.speechSynthesis.cancel();
    view.querySelectorAll(".ln.reading").forEach(function (el) { el.classList.toggle("reading", false); });
  }

  // 本文を文（。！？まで）ごとに区切って読む。読んでいる文の行を光らせる
  function ttsChunks(lines) {
    var chunks = [], cur = { text: "", lines: [] };
    lines.forEach(function (el) {
      var text = el.textContent.replace(/^\d+/, "");   // 先頭の行番号は読まない
      for (var i = 0; i < text.length; i++) {
        var ch = text[i];
        cur.text += ch;
        if (cur.lines[cur.lines.length - 1] !== el) cur.lines.push(el);
        var nx = text[i + 1];
        if (/[。！？]/.test(ch) && nx !== "」" && nx !== "』" || (ch === "」" && /[。！？]/.test(text[i - 1] || ""))) {
          chunks.push(cur); cur = { text: "", lines: [] };
        }
      }
    });
    if (cur.text.trim()) chunks.push(cur);
    return chunks;
  }

  // 1語だけ読み上げる（漢字テストの読み）
  function sayWord(text) {
    if (!ttsOK() || !text) return;
    window.speechSynthesis.cancel();
    var u = new SpeechSynthesisUtterance(text);
    u.lang = "ja-JP"; u.rate = 0.85;
    var voice = (window.speechSynthesis.getVoices() || []).filter(function (v) { return /^ja/i.test(v.lang); })[0];
    if (voice) u.voice = voice;
    window.speechSynthesis.speak(u);
  }

  function ttsStart() {
    var lines = Array.prototype.slice.call(view.querySelectorAll('.passage [data-act="line"]'));
    if (!lines.length) return;
    tts.on = true;
    var voice = (window.speechSynthesis.getVoices() || []).filter(function (v) { return /^ja/i.test(v.lang); })[0];
    var chunks = ttsChunks(lines), i = 0;
    function next() {
      if (!tts.on || i >= chunks.length) { ttsStop(); render(); return; }
      var c = chunks[i];
      lines.forEach(function (x) { x.classList.toggle("reading", c.lines.indexOf(x) >= 0); });
      c.lines[0].scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
      var u = new SpeechSynthesisUtterance(c.text.replace(/[\s　]/g, ""));
      u.lang = "ja-JP"; u.rate = tts.rate;
      if (voice) u.voice = voice;
      u.onend = function () { i++; next(); };
      u.onerror = function () { ttsStop(); };
      window.speechSynthesis.speak(u);
    }
    next();
  }

  window.addEventListener("hashchange", ttsStop);

  // ------------------------------------------------------------ 問題（消去法ワークシート）

  function qState(st, no) {
    if (!st.q[no]) st.q[no] = { line: "", lo: "", hi: "", s1: null, marks: [], parts: {}, types: {}, pick: null, graded: false };
    return st.q[no];
  }

  function partMarks(qs, ci, n) {
    var a = (qs.parts && qs.parts[ci]) || [];   // 読みこんだ古い記録などで parts がなくても動くように
    while (a.length < n) a.push(0);
    return a;
  }

  function eliminated(qs, ci, n) { return partMarks(qs, ci, n).indexOf(2) >= 0; }

  // ------------------------------------------------------------ 設問ごとの時間

  // 設問を最初に開いた時刻と、答え合わせまでの時間を kokugo:v2:qtime に { "<回のキー>|<問>": { start, used } } で保存
  function qtimes() { try { return JSON.parse(localStorage.getItem("kokugo:v2:qtime")) || {}; } catch (e) { return {}; } }
  function saveQtimes(t) { try { localStorage.setItem("kokugo:v2:qtime", JSON.stringify(t)); } catch (e) { /* 保存できなくても続ける */ } }

  function qtimeStart(L, no) {
    var t = qtimes(), k = key(L) + "|" + no;
    if (!t[k]) { t[k] = { start: Date.now() }; saveQtimes(t); }
  }

  function qtimeStop(L, no) {
    var t = qtimes(), k = key(L) + "|" + no;
    if (t[k] && t[k].start && t[k].used == null) { t[k].used = (Date.now() - t[k].start) / 1000; saveQtimes(t); }
  }

  function qtimeReset(L, no) {
    var t = qtimes(), k = key(L) + "|" + no;
    // 解き直しのくらべ用に、前回の時間を kokugo:v2:qtimeprev に残す（いちばん新しい1回分）
    if (t[k] && t[k].used != null) {
      var pv = qtimePrevAll(); pv[k] = Math.round(t[k].used);
      try { localStorage.setItem("kokugo:v2:qtimeprev", JSON.stringify(pv)); } catch (e) { /* 続ける */ }
    }
    delete t[k]; saveQtimes(t);
  }
  function qtimePrevAll() { try { return JSON.parse(localStorage.getItem("kokugo:v2:qtimeprev")) || {}; } catch (e) { return {}; } }
  function qtimeCompare(L, no) {
    var prev = qtimePrevAll()[key(L) + "|" + no], now = qtimeUsed(L, no);
    if (prev == null || now == null) return "";
    var diff = Math.round(prev - now);
    return '<div class="msg ' + (diff > 0 ? "ok" : "hint") + ' qt-cmp">⏱ 解き直し：前回 ' + mmss(prev) + ' → 今回 ' + mmss(now) +
      (diff > 0 ? '（' + diff + '秒速くなりました）' : diff < 0 ? '（' + (-diff) + '秒長くかかりました。根拠をていねいにさがせたなら大丈夫）' : '（同じ時間）') + '</div>';
  }

  function qtimeUsed(L, no) { var x = qtimes()[key(L) + "|" + no]; return x && x.used != null ? x.used : null; }

  // 読み返しボタン：設問を解いている途中で、本文の傍線部の行へすぐもどる。もう一度押すと、もとの場所（設問）へ。
  var rbBack = null;
  function rbJump(el) {
    var btn = view.querySelector(".rb-btn"), circ = CIRCLED[+el.dataset.no];
    if (rbBack !== null) { var y = rbBack; rbBack = null; window.scrollTo({ top: y, behavior: "smooth" }); if (btn) btn.textContent = "📖 傍線部" + circ + "へ"; return; }
    var box = view.querySelector(".passage-box"), u = view.querySelector(".passage .u.active"), ln = u && u.closest(".ln");
    if (!box) return;
    rbBack = window.scrollY;
    var pas = box.querySelector(".passage");
    if (ln && pas) { var pr = pas.getBoundingClientRect(), lr = ln.getBoundingClientRect(); pas.scrollLeft += (lr.left + lr.width / 2) - (pr.left + pr.width / 2); }
    var top = box.getBoundingClientRect().top + window.scrollY - 70;
    window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    if (ln) { ln.classList.remove("rb-flash"); void ln.offsetWidth; ln.classList.add("rb-flash"); }
    if (btn) btn.textContent = "↓ 設問にもどる";
  }
  window.addEventListener("hashchange", function () { rbBack = null; });

  function renderQuestion(L, st, no) {
    var P = L.passage, Q = null;
    P.questions.forEach(function (q) { if (q.no === no) Q = q; });
    var qs = qState(st, no);
    if (!qs.graded) qtimeStart(L, no);
    var showWin = qs.s1 === true || qs.graded;
    var ev = qs.graded ? Q.evidence.map(function (e) { return e.tag; }) : [];
    var dis = qs.graded ? " disabled" : "";
    var circ = CIRCLED[no];

    var h = '<div class="rb-float"><button class="btn rb-btn" data-act="rb-jump" data-no="' + no + '" aria-label="本文の傍線部' + circ + 'へもどる">' + (rbBack !== null ? '↓ 設問にもどる' : '📖 傍線部' + circ + 'へ') + '</button></div>' +
      renderTA(L, st) + renderPassage(P, { active: no, window: showWin ? Q.window : null, marks: qs.marks, evidence: ev, legend: true,
      evLines: qs.graded ? evidenceLines(Q) : null,
      note: "行をタップすると印をつけられます。" });
    var own = loadOwn(L, no), hideChoices = ownMode() && !qs.graded && !own.open;
    h += redoQBar(L, no, qs);
    h += '<div class="panel ws"><h2>問' + Q.kanji + '　' + esc(Q.kind) + '</h2><p>' + esc(Q.prompt) + '</p>' + (qs.graded ? '' : rmHint(L, Q)) +
      (qs.graded ? '' : '<label class="hide-mean-toggle"><input type="checkbox" data-act="ownmode"' + (ownMode() ? " checked" : "") + '> 自分のことばで先に答える<span class="muted small">　選択肢を見る前に、答えを短く書いてみる</span></label>');
    if (hideChoices) {
      h += '<div class="own-box"><label>自分のことばで答えを書こう（本文の根拠をもとに、30〜60字くらい）<textarea data-own="' + no + '" rows="3" maxlength="200">' + esc(own.t || "") + '</textarea></label>' +
        '<div class="btn-row"><button class="btn primary" data-act="own-open" data-no="' + no + '">書けたので選択肢を見る</button></div></div>';
    } else {
      h += '<div class="choices-read">';
      Q.choices.forEach(function (c) { h += '<p><b>' + c.kana + '</b>　' + esc(c.parts.join("")) + '</p>'; });
      h += '</div>';
      if (own.t && !qs.graded) h += '<p class="small own-mine">あなたのことば：' + esc(own.t) + '<br><span class="muted">いちばん近い選択肢はどれかな？ ちがうところが×の手がかりです。</span></p>';
    }

    // ステップ1
    h += '<div class="step"><h3><span class="step-label">ステップ1</span>範囲を決める</h3>' +
      '<div class="inline-form">傍線部' + circ + 'は <input class="num" inputmode="numeric" aria-label="傍線部' + circ + 'の行番号" data-act="qf" data-f="line" data-no="' + no + '" value="' + esc(qs.line) + '"' + dis + '> 行目。' +
      '　範囲は <input class="num" inputmode="numeric" aria-label="範囲のはじめの行" data-act="qf" data-f="lo" data-no="' + no + '" value="' + esc(qs.lo) + '"' + dis + '> 〜 ' +
      '<input class="num" inputmode="numeric" aria-label="範囲のおわりの行" data-act="qf" data-f="hi" data-no="' + no + '" value="' + esc(qs.hi) + '"' + dis + '> 行目' +
      (qs.graded ? '' : ' <button class="btn small" data-act="s1" data-no="' + no + '">確認</button>') + '</div>';
    if (qs.s1 === true || qs.graded) {
      h += '<div class="msg ok">傍線部' + circ + 'は' + lineLabel(Q.u[0], Q.u[1]) + '。前後10行の <b>' + Q.window[0] + '〜' + Q.window[1] + '行目</b> に色をつけました。この中から根拠をさがそう。</div>';
    } else if (qs.s1 === false) {
      h += '<div class="msg ng">' + esc(qs.s1msg || "もう一度確かめよう。") + '</div>';
    }
    h += '</div>';

    // ステップ2
    h += '<div class="step"><h3><span class="step-label">ステップ2</span>根拠に印をつける</h3>' +
      '<p class="muted">本文の中で、根拠だと思う行をタップしよう（もう一度タップで消える）。</p>' +
      '<p>印をつけた行：<span data-marks="' + no + '">' + marksText(qs.marks) + '</span></p>' +
      (qs.graded ? '' : renderEvidenceHint(L, Q, qs)) + '</div>';

    // ステップ3
    if (hideChoices) return h + '<p class="muted small">ステップ3・4（選択肢の○×）は、自分のことばで答えを書いてから出てきます。</p></div></div>';
    h += '<div class="step"><h3><span class="step-label">ステップ3</span>選択肢を区切って○×をつける</h3>' +
      '<p class="muted">区切りをタップすると「・→○→×」と変わります。×があれば、その種類（A〜F）も選ぼう。</p>' +
      (qs.graded ? '' : partHintHTML(L, Q, qs));
    Q.choices.forEach(function (c, ci) {
      var pm = partMarks(qs, ci, c.parts.length);
      h += '<div class="choice-row"><span class="kana">' + c.kana + '</span><div class="parts">';
      c.parts.forEach(function (p, pi) {
        var s = pm[pi];
        var truthBad = qs.graded && !c.ok && pi === c.bad;
        h += '<button class="part' + (s === 1 ? " o" : s === 2 ? " x" : "") + (truthBad ? " truth-bad" : "") + '" data-act="part" data-no="' + no + '" data-ci="' + ci + '" data-pi="' + pi + '"' + dis + ' aria-label="' + esc(p) + '（' + (s === 1 ? "○" : s === 2 ? "×" : "まだ") + '）">' +
          '<span class="st">' + (s === 1 ? "○" : s === 2 ? "×" : "・") + '</span>' + esc(p) + '</button>';
      });
      h += '</div>';
      if (pm.indexOf(2) >= 0) {
        h += '<label class="type-sel">×の種類 <select data-act="type" data-no="' + no + '" data-ci="' + ci + '"' + dis + '><option value="">えらぶ</option>';
        D.types.forEach(function (t) { h += '<option value="' + t.code + '"' + (qs.types[ci] === t.code ? " selected" : "") + '>' + t.code + '　' + esc(t.name) + '</option>'; });
        h += '</select></label>';
      }
      h += '</div>';
    });
    h += '</div>';

    // ステップ4
    h += '<div class="step"><h3><span class="step-label">ステップ4</span>×のない選択肢が答え</h3><div class="picks">';
    Q.choices.forEach(function (c, ci) {
      h += '<button class="pick' + (qs.pick === c.kana ? " on" : "") + (eliminated(qs, ci, c.parts.length) ? " elim" : "") + '" data-act="pick" data-no="' + no + '" data-k="' + c.kana + '"' + dis + ' aria-pressed="' + (qs.pick === c.kana) + '">' + c.kana + '</button>';
    });
    h += '</div>';
    if (!qs.graded) {
      h += '<div class="score-line"><button class="btn primary" data-act="qgrade" data-no="' + no + '"' + (qs.pick ? "" : " disabled") + '>答え合わせ</button>' +
        (qs.pick ? '' : '<span class="muted">答えをえらぶと答え合わせできます。</span>') +
        '<span class="muted small key-hint">キーボードの 1〜4 でも選べます</span></div>';
    } else {
      Q.usedTime = qtimeUsed(L, no);
      if (own.t) {
        var okc = Q.choices.filter(function (c) { return c.ok; })[0];
        h += '<div class="msg hint own-cmp"><b>自分のことばとくらべよう</b><br>あなた：' + esc(own.t) + '<br>正解（' + okc.kana + '）：' + esc(okc.parts.join("")) + '</div>';
      }
      h += qtimeCompare(L, no) + renderExplanation(Q, qs);
    }
    return h + '</div></div>';
  }

  // ------------------------------------------------------------ 自分のことばで先に答える（記述の練習）

  // 設定は kokugo:v2:ownmode（"1"）、書いた答えは kokugo:v2:own に { "<回のキー>|<問>": { t, open } }
  function ownMode() { try { return localStorage.getItem("kokugo:v2:ownmode") === "1"; } catch (e) { return false; } }
  function ownAll() { try { return JSON.parse(localStorage.getItem("kokugo:v2:own")) || {}; } catch (e) { return {}; } }
  function loadOwn(L, no) { return ownAll()[key(L) + "|" + no] || {}; }
  function saveOwn(L, no, patch) {
    var a = ownAll(), k = key(L) + "|" + no, x = a[k] = a[k] || {};
    Object.keys(patch).forEach(function (p) { x[p] = patch[p]; });
    try { localStorage.setItem("kokugo:v2:own", JSON.stringify(a)); } catch (e) { /* 続ける */ }
  }
  view.addEventListener("input", function (e) {
    var t = e.target, L = current();
    if (L && t.dataset && t.dataset.own) saveOwn(L, +t.dataset.own, { t: t.value.trim() });
  });
  view.addEventListener("change", function (e) {
    var t = e.target;
    if (!t.dataset || t.dataset.act !== "ownmode") return;
    try { localStorage.setItem("kokugo:v2:ownmode", t.checked ? "1" : "0"); } catch (err) { /* 続ける */ }
    render();
  });

  // ------------------------------------------------------------ 区切りのヒント（くらべる行を1つだけ教える）

  var partHint = {};   // "<回のキー>|<問>" → 何回目のヒントか（画面を開いている間だけ）

  function partHintTarget(Q, qs, k) {
    // まだ×をつけていない×の選択肢から、k番目を選ぶ
    var cand = [];
    Q.choices.forEach(function (c, ci) {
      if (c.ok || c.bad === null || c.bad === undefined) return;
      if (partMarks(qs, ci, c.parts.length)[c.bad] === 2) return;
      cand.push({ c: c, ci: ci });
    });
    return cand.length ? cand[k % cand.length] : null;
  }

  function partHintHTML(L, Q, qs) {
    var id = key(L) + "|" + Q.no, k = partHint[id];
    var h = '<div class="btn-row"><button class="btn small" data-act="part-hint" data-no="' + Q.no + '">区切りのヒント</button></div>';
    if (k === undefined) return h;
    var t = partHintTarget(Q, qs, k);
    if (!t) return h + '<div class="msg ok">×の選択肢の、×になる区切りにはみんな×がついています。あとは×の種類を確かめよう。</div>';
    var m = String(t.c.why || "").match(/(\d+)(?:〜(\d+))?行目/), where;
    if (m) where = '<button class="goline" data-act="goline" data-s="' + m[1] + '" data-e="' + (m[2] || m[1]) + '">' + lineLabel(+m[1], +(m[2] || m[1])) + '</button>のあたり';
    else where = '傍線部の前後10行（' + Q.window[0] + '〜' + Q.window[1] + '行目）';
    return h + '<div class="msg hint">ヒント：選択肢' + t.c.kana + 'の「' + esc(t.c.parts[t.c.bad]) + '」の部分を、本文の' + where + 'とくらべてみよう。同じことが書いてあるかな？' +
      '<span class="muted small">（もう一度押すと、別の選択肢のヒント）</span></div>';
  }

  // ------------------------------------------------------------ 根拠さがしのヒント

  // 「根拠を確かめる」を押すたびにヒントが一段ずつくわしくなる（画面を開いている間だけ覚えておく）
  var hintLevel = {};

  function evidenceLines(Q) {
    var lines = {};
    Q.evidence.forEach(function (e) { for (var n = e.s; n <= e.e; n++) lines[n] = true; });
    return lines;
  }

  function renderEvidenceHint(L, Q, qs) {
    var id = key(L) + "|" + Q.no, lv = hintLevel[id] || 0;
    var h = '<div class="btn-row"><button class="btn small" data-act="ev-check" data-no="' + Q.no + '">根拠を確かめる</button>' +
      (lv > 0 && lv < 3 ? '<button class="btn small" data-act="ev-check" data-no="' + Q.no + '" data-more="1">もっとヒント</button>' : '') + '</div>';
    if (!lv) return h;
    var ev = evidenceLines(Q), hit = qs.marks.filter(function (n) { return ev[n]; }), miss = qs.marks.length - hit.length;
    var first = Infinity, last = 0;
    Object.keys(ev).forEach(function (n) { n = +n; if (n < first) first = n; if (n > last) last = n; });
    var msg;
    if (hit.length && !miss) {
      msg = '<div class="msg ok">よくできました。印をつけた行は根拠になっています。選択肢とくらべて○×をつけよう。</div>';
    } else if (hit.length) {
      msg = '<div class="msg ok">根拠になる行に印がついています（' + hit.length + '行）。ほかに' + miss + '行、根拠とはいえない行にも印があります。</div>';
    } else if (!qs.marks.length) {
      msg = '<div class="msg ng">まだ印がありません。色のついた範囲の中から、問いに答えている文をさがして行をタップしよう。</div>';
    } else {
      msg = '<div class="msg ng">印をつけた行には、まだ根拠がありません。</div>';
    }
    var done = hit.length && !miss;
    if (!done && (!hit.length || lv >= 2)) {
      var side = last < Q.u[0] ? "傍線部より前" : first > Q.u[1] ? "傍線部よりあと" : "傍線部の前後両方（傍線部をふくむ）";
      msg += '<div class="msg hint">ヒント1：根拠は<b>' + side + '</b>にあります。' + (Q.kind.indexOf("理由") >= 0 ? '「〜から」「〜ので」「なぜなら」など、理由を表す言葉に注目しよう。' :
        Q.kind.indexOf("心情") >= 0 ? '人物の動作・表情・せりふに、気持ちが表れています。' : '傍線部の言葉を言いかえている文をさがそう。') + '</div>';
    }
    if (lv >= 2 && !done) {
      msg += '<div class="msg hint">ヒント2：根拠は <b>' + Math.max(Q.window[0], first - 2) + '〜' + Math.min(Q.window[1], last + 2) + '行目</b> のあたりにあります。</div>';
    }
    if (lv >= 3 && !done) {
      msg += '<div class="msg hint">ヒント3：根拠は <b>' + rangesText(ev) + '</b> です。その行に印をつけて、読み直してみよう。</div>';
    }
    return h + msg;
  }

  // 自分の印と正解の根拠のくらべ（解説の上に出す）
  function evidenceCompare(Q, qs) {
    var ev = evidenceLines(Q), hit = [], extra = [], miss = {};
    Object.keys(ev).forEach(function (n) { miss[n] = true; });
    qs.marks.forEach(function (n) { if (ev[n]) { hit.push(n); delete miss[n]; } else extra.push(n); });
    if (!qs.marks.length) return '<p class="small cmp">根拠の行に印をつけていませんでした。根拠は ' + lineLinks(rangesText(ev)) + ' です。次は印をつけてから選ぼう。</p>';
    var h = '<p class="small cmp">あなたの印：' + qs.marks.length + '行のうち、根拠と重なったのは <b>' + hit.length + '行</b>。';
    if (Object.keys(miss).length) h += '見落とした根拠：' + lineLinks(rangesText(miss)) + '。';
    if (extra.length) h += '根拠ではない行への印：' + extra.length + '行。';
    if (hit.length && !Object.keys(miss).length) h += 'ばっちりです！';
    return h + '</p>';
  }

  function rangesText(lines) {
    // { 12: true, 13: true, 20: true } → 「12〜13行目、20行目」
    var ns = Object.keys(lines).map(Number).sort(function (a, b) { return a - b; }), out = [], i = 0;
    while (i < ns.length) {
      var j = i;
      while (j + 1 < ns.length && ns[j + 1] === ns[j] + 1) j++;
      out.push(lineLabel(ns[i], ns[j]));
      i = j + 1;
    }
    return out.join("、");
  }

  function marksText(marks) {
    if (!marks.length) return "まだありません";
    return marks.slice().sort(function (a, b) { return a - b; }).map(function (n) { return n + "行目"; }).join("、");
  }

  // 「12行目」「16〜17行目」をタップできるボタンにする（本文のその行へスクロールして光らせる）
  function lineLinks(html) {
    return html.replace(/(\d+)(?:〜(\d+))?行目/g, function (m, a, b) {
      return '<button class="goline" data-act="goline" data-s="' + a + '" data-e="' + (b || a) + '">' + m + '</button>';
    });
  }

  function gotoLines(s, e) {
    var lines = [];
    for (var n = s; n <= e; n++) {
      var el = view.querySelector('.passage [data-act="line"][data-no="' + n + '"]');
      if (el) lines.push(el);
    }
    if (!lines.length) return;
    var box = view.querySelector(".passage-box");
    if (box) box.scrollIntoView({ block: "start", behavior: "smooth" });
    lines[0].scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
    lines.forEach(function (el) {
      el.classList.toggle("flash", false);
      void el.offsetWidth;   // アニメーションをもう一度始めるため
      el.classList.toggle("flash", true);
    });
  }

  // 選択肢の言いかえヒント：正解の選択肢と、その解説が引く本文の根拠をならべ、両方に出てくる同じ言葉（漢字・カタカナをふくむ2字以上、またはひらがな5字以上）に印をつける。
  // 印のない部分が「言いかえ」られたところ。どの言葉をどう言いかえたかは、自分で考える（自動で対応づけはしない）
  function phSpans(text, other) {
    var out = [], i = 0, n = text.length;
    while (i < n) {
      var best = 0;
      for (var len = Math.min(12, n - i); len >= 2; len--) {
        var sub = text.substr(i, len);
        if ((/[一-龥々ァ-ヶー]/.test(sub) ? !/^[ぁ-ん]/.test(sub) : len >= 5) && !/[、。「」]/.test(sub) && other.indexOf(sub) >= 0) { best = len; break; }
      }
      out.push(best ? { t: text.substr(i, best), m: 1 } : { t: text.charAt(i), m: 0 });
      i += best || 1;
    }
    var h = "";
    out.forEach(function (x) { h += x.m ? '<mark class="ph-same">' + esc(x.t) + '</mark>' : esc(x.t); });
    return h;
  }
  function paraHint(Q) {
    var c = Q.choices.filter(function (x) { return x.ok; })[0];
    if (!c) return "";
    var ev = Q.evidence.filter(function (e) { return e.text && c.why.indexOf(e.text) >= 0; });
    if (!ev.length) ev = Q.evidence.filter(function (e) { return e.text; });
    if (!ev.length) return "";
    var evText = ev.map(function (e) { return e.text; }).join(""), chText = c.parts.join("");
    return '<details class="panel ph-box"><summary>🔁 選択肢の言いかえを見くらべる（正解 ' + c.kana + '）</summary>' +
      '<p class="small muted">正解の選択肢は、本文の根拠をべつの言葉で言いかえていることが多いです。両方に出てくる同じ言葉に<mark class="ph-same">印</mark>をつけました。印のない部分が、どの本文の言葉の言いかえなのかを考えよう。</p>' +
      '<div class="ph-cols"><div class="ph-col"><h4>正解の選択肢 ' + c.kana + '</h4><ol class="ph-parts">' + c.parts.map(function (pt) { return '<li>' + phSpans(pt, evText) + '</li>'; }).join("") + '</ol></div>' +
      '<div class="ph-col"><h4>本文の根拠</h4><ul class="ph-ev">' + ev.map(function (e) { return '<li><span class="small muted">' + lineLabel(e.s, e.e) + '</span><br>' + phSpans(e.text, chText) + '</li>'; }).join("") + '</ul></div></div></details>';
  }

  function renderExplanation(Q, qs) {
    var right = qs.pick === Q.answer;
    var h = '<div class="result-box ' + (right ? "ok" : "ng") + '"><div class="big">' + (right ? "○ 正解！" : "× ざんねん") + '　答えは ' + Q.answer + '</div>' +
      (Q.usedTime != null ? '<p class="small">この問題にかかった時間：<b>' + mmss(Q.usedTime) + '</b></p>' : '') +
      evidenceCompare(Q, qs) +
      '<p>範囲：' + Q.window[0] + '〜' + Q.window[1] + '行目（本文で黄色の部分）</p>' +
      '<p>根拠（本文で青い部分）：<br>' + Q.evidence.map(function (e) { return "・" + lineLinks(lineLabel(e.s, e.e)) + "「" + esc(e.text) + "」"; }).join("<br>") + '</p>' +
      '<p><b>ポイント</b>　' + esc(Q.point) + '</p></div><div class="expl">';
    Q.choices.forEach(function (c, ci) {
      var pm = partMarks(qs, ci, c.parts.length);
      var verdict = c.ok ? '<span class="verdict ok">○ 正解の選択肢</span>'
        : '<span class="verdict ng">× ' + c.type + '　' + esc(TYPE[c.type].name) + '</span>';
      var yours = "";
      if (!c.ok) {
        var caught = pm[c.bad] === 2;
        yours = caught ? "×の部分を見つけられた！" : "×の部分（赤わく）を見落としていたよ。";
        if (qs.types[ci]) yours += qs.types[ci] === c.type ? "　種類も正解。" : "　種類は " + qs.types[ci] + " ではなく " + c.type + "。";
      } else if (pm.indexOf(2) >= 0) {
        yours = "正解の選択肢に×をつけていたよ。本文の言いかえに注意。";
      }
      h += '<div class="choice-row' + (c.ok ? " right" : "") + '"><span class="kana">' + c.kana + '</span>' + verdict +
        (yours ? '<div class="yours">' + yours + '</div>' : '') + '<div class="why">' + lineLinks(esc(c.why)) + '</div></div>';
    });
    return h + '</div>' + paraHint(Q) + '<div class="btn-row"><button class="btn" data-act="qreset" data-no="' + Q.no + '">この問題をやり直す</button>' +
      '<button class="btn" data-act="reset-chobun">長文の全問を最初から</button></div>';
  }

  // ------------------------------------------------------------ 結果

  // ------------------------------------------------------------ 週間レポート（この7日間）

  function renderWeekly(lv) {
    var log;
    try { log = JSON.parse(localStorage.getItem("kokugo:v2:log")) || []; } catch (e) { log = []; }
    var today = new Date(), from = new Date(today); from.setDate(today.getDate() - 6);
    var f = ymd(from), t = ymd(today);
    var week = log.filter(function (x) { return x.d >= f && x.d <= t; });
    var days = studyDays(), nDays = 0;
    for (var d = new Date(from); ymd(d) <= t; d.setDate(d.getDate() + 1)) if (days[ymd(d)]) nDays++;
    var h = '<section class="panel weekly record"><h2>週間レポート（' + (from.getMonth() + 1) + '/' + from.getDate() + '〜' + (today.getMonth() + 1) + '/' + today.getDate() + '）</h2>';
    if (!week.length) return h + '<p class="muted">この7日間の答え合わせの記録はまだありません。' + (nDays ? '（学習した日：' + nDays + '日）' : '') + '</p></section>';
    var by = {};
    week.forEach(function (x) { var b = by[x.k] = by[x.k] || { ok: 0, n: 0, c: 0 }; b.ok += x.ok; b.n += x.n; b.c++; });
    var lessons = {};
    week.forEach(function (x) { if (x.no) lessons[x.lv + ":" + x.no] = x; });
    var names = Object.keys(lessons).map(function (k) {
      var x = lessons[k], L = lessonOf(x.lv, x.no);
      return L ? L.levelName + " " + noLabel(L) : "";
    }).filter(Boolean);
    h += '<div class="scores"><div>学習した日<b>' + nDays + '</b>/ 7日</div><div>答え合わせ<b>' + week.length + '</b>回</div>';
    ["漢字", "語句", "長文", "直し", "クイズ"].forEach(function (k) {
      if (by[k]) h += '<div>' + k + (k === "長文" ? "（設問）" : "") + '<b>' + Math.round(by[k].ok / by[k].n * 100) + '%</b>' + by[k].ok + ' / ' + by[k].n + '</div>';
    });
    h += '</div><p class="small">取り組んだ回：' + (names.length ? esc(names.join("、")) : "―") + '</p>';
    h += weeklyAdvice(lv, log, week, by, nDays);
    h += homeTalk(log, week, by, nDays);
    return h + '<p class="muted small">この端末で答え合わせをした記録から集計しています（全レベル）。</p></section>';
  }


  // ------------------------------------------------------------ 保護者向け：今週の1問

  // 家で話し合える長文の設問を、週ごとに1つ選ぶ。お子さんがまちがえた設問 → 解いた設問 → まだの回の設問 の順に候補にする。
  // 選び方は週の番号で決まるので、同じ週なら同じ問題（「別の問題にする」で画面の中だけ切りかえ）。保存するものはない。
  var weekQShift = 0;
  var WQ_TALK = {
    "心情": "このとき、どんな気持ちだったと思う？ それは本文のどの言葉からわかる？",
    "心情の変化": "はじめと終わりで、気持ちはどう変わった？ 変わったきっかけは何？",
    "場面の様子": "どんな場面か、目に見えるように説明してみて。",
    "理由": "なぜそうなったの？ 理由が書いてある文はどれ？",
    "内容説明": "傍線部を、自分の言葉で言うとどういうこと？",
    "指示語": "「それ」「この」は、何を指している？",
    "筆者の考え": "筆者がいちばん言いたいことは何？ あなたは賛成？ 反対？",
    "表現": "この書き方で、どんな感じが伝わってくる？",
    "表現の効果": "この書き方で、どんな感じが伝わってくる？"
  };
  function weekNo(d) { var t = new Date(d.getFullYear(), d.getMonth(), d.getDate()); return Math.floor((t - new Date(2026, 0, 5)) / 6048e5); }
  function weekQPick(lv) {
    var wrong = [], done = [], rest = [];
    lv.lessons.forEach(function (L) {
      var st = load(L);
      L.passage.questions.forEach(function (Q) {
        var q = st.q[Q.no], it = { L: L, Q: Q, q: q };
        if (q && q.graded) (q.pick === Q.answer ? done : wrong).push(it); else rest.push(it);
      });
    });
    var pool = wrong.length ? wrong : done.length ? done : rest.slice(0, 12);
    if (!pool.length) return null;
    var n = ((weekNo(new Date()) + weekQShift) % pool.length + pool.length) % pool.length;
    var x = pool[n]; x.from = wrong.length ? "wrong" : done.length ? "done" : "rest";
    return x;
  }
  function renderWeekQ(lv) {
    var x = weekQPick(lv);
    if (!x) return "";
    var L = x.L, Q = x.Q, P = L.passage, okc = Q.choices.filter(function (c) { return c.ok; })[0], u = lv.unit || "回";
    // 前後10行を横書きに。段落の頭で改行し、文のとちゅうで始まる・終わる部分はけずる
    var segs = [];
    P.lines.slice(Q.window[0] - 1, Q.window[1]).forEach(function (line, i) {
      line.forEach(function (g, j) { segs.push({ t: g.t, u: g.tags.indexOf("u" + Q.no) >= 0, br: i > 0 && j === 0 && /^　/.test(g.t) }); });
    });
    if (Q.window[0] > 1 && segs.length && !segs[0].br && !/^　/.test(segs[0].t)) {
      while (segs.length && !segs[0].u) {
        var m = segs[0].t.search(/[。」]/);
        if (m >= 0) { segs[0].t = segs[0].t.slice(m + 1); if (!segs[0].t) segs.shift(); break; }
        segs.shift();
      }
    }
    if (Q.window[1] < P.lines.length) {
      while (segs.length && !segs[segs.length - 1].u) {
        var g2 = segs[segs.length - 1], k2 = Math.max(g2.t.lastIndexOf("。"), g2.t.lastIndexOf("」"));
        if (k2 >= 0) { g2.t = g2.t.slice(0, k2 + 1); break; }
        segs.pop();
      }
    }
    var lines = segs.map(function (g) { var t = esc(g.t); return (g.br ? "<br>" : "") + (g.u ? '<u>' + t + '</u>' : t); }).join("") + (Q.window[1] < P.lines.length ? "……" : "");
    if (Q.window[0] > 1) lines = "……" + lines;
    var h = '<section class="panel wq-box"><h2>今週の1問（保護者の方へ）</h2>' +
      '<p class="muted small">お子さんと一緒に読んで、答えとその理由を話し合ってみてください。' +
      (x.from === "wrong" ? 'お子さんが<b>まちがえた設問</b>から選んでいます。' : x.from === "done" ? 'お子さんが解いた設問から選んでいます。' : 'まだ解いていない' + u + 'から選んでいます。') +
      '印刷すると、下半分（答えと話し合いのヒント）は切りはなせる形になります。</p>' +
      '<div class="btn-row"><button class="btn" data-act="wq-print">印刷する</button><button class="btn" data-act="wq-next">別の問題にする</button></div>' +
      '<div class="wq-sheet"><h3>今週の1問　' + esc(lv.name + "・" + noLabel(L)) + '　' + esc(P.kind + "「" + P.title + "」") + '</h3>' +
      '<p class="wq-text">' + lines + '</p>' +
      '<p class="wq-prompt"><b>問</b>　' + esc(Q.prompt) + '</p><ol class="wq-choices">' +
      Q.choices.map(function (c) { return '<li><b>' + c.kana + '</b>　' + esc(c.parts.join("")) + '</li>'; }).join("") + '</ol>' +
      '<div class="wq-cut">✂ ― ― ― ここから下は保護者用 ― ― ―</div><div class="wq-ans">' +
      '<p><b>答え　' + okc.kana + '</b>' + (x.q && x.q.graded ? '　<span class="muted">（お子さんの答え：' + esc(x.q.pick || "―") + (x.q.pick === Q.answer ? '　○' : '　×') + '）</span>' : '') + '</p>' +
      (okc.why ? '<p class="small">根拠（行の番号は本文全体の行）：' + esc(okc.why) + '</p>' : '') +
      '<p class="small"><b>ポイント</b>　' + esc(Q.point) + '</p>' +
      '<p class="small"><b>話し合いのヒント</b></p><ul class="small">' +
      '<li>' + esc(WQ_TALK[Q.kind] || "答えの理由を、本文の言葉を使って説明してみて。") + '</li>' +
      '<li>選ばなかった選択肢は、どこがちがう？ 1つ選んで説明してみて。</li>' +
      '<li>答えを言う前に「本文のどこに書いてある？」と聞いて、指でさしてもらいましょう。</li></ul></div></div></section>';
    return h;
  }

  // ------------------------------------------------------------ 答えあわせシート（先生用・答えだけを1枚に）

  var ansRange = { lv: null, from: 1, to: 5 };

  function renderAnswerSheet(lv) {
    if (ansRange.lv !== lv.key) ansRange = { lv: lv.key, from: 1, to: Math.min(5, lv.lessons.length) };
    var u = lv.unit || "回", opts = function (sel) {
      return lv.lessons.map(function (L) { return '<option value="' + L.no + '"' + (L.no === sel ? " selected" : "") + '>第' + L.no + u + '</option>'; }).join("");
    };
    var list = lv.lessons.filter(function (L) { return L.no >= ansRange.from && L.no <= ansRange.to; });
    var h = '<section class="panel ans-sheet-box"><h2>答えあわせシート（先生用）</h2><p class="muted small">選んだ' + u + 'の漢字・語句・長文の答えだけを、表にまとめて印刷できます（丸つけ用）。</p>' +
      '<div class="plan-form"><label><select data-ans="from">' + opts(ansRange.from) + '</select></label>〜<label><select data-ans="to">' + opts(ansRange.to) + '</select></label>' +
      '<button class="btn" data-act="ans-print">印刷する（' + list.length + u + '分）</button></div><div class="ans-sheet">';
    list.forEach(function (L) {
      var num = function (items) { return items.map(function (it, i) { return '<span><i>' + (i + 1) + '</i>' + esc(it.a) + '</span>'; }).join(""); };
      h += '<div class="as-lesson"><h3>' + esc(L.levelName) + '　第' + L.no + u + '　' + esc(L.passage.kind) + '「' + esc(L.passage.title) + '」</h3>' +
        '<p><b>漢字</b>' + num(testItems(L.kanji)) + '</p><p><b>' + esc(goName(L)) + '</b>' + num(testItems(L.goku)) + '</p>' +
        '<p><b>長文</b>' + L.passage.questions.map(function (Q) { return '<span><i>問' + Q.kanji + '</i>' + Q.answer + '</span>'; }).join("") + '</p></div>';
    });
    return h + '</div></section>';
  }

  view.addEventListener("change", function (e) {
    var t = e.target;
    if (!t.dataset || !t.dataset.ans) return;
    ansRange[t.dataset.ans] = +t.value;
    if (ansRange.from > ansRange.to) { var x = ansRange.from; ansRange.from = ansRange.to; ansRange.to = x; }
    render();
  });

  // ------------------------------------------------------------ 配布用の学習計画表（先生用）

  // 設定は kokugo:planopt に { start, days: [曜日0-6], from, n } で保存（学習の記録ではないので記録の書き出しには入れない）
  function planOpt(lv) {
    var o = null;
    try { o = JSON.parse(localStorage.getItem("kokugo:planopt")); } catch (e) { o = null; }
    o = o || {};
    return { start: o.start || ymd(new Date()), days: o.days && o.days.length ? o.days : [1, 3, 5], from: Math.min(o.from || 1, lv.lessons.length), n: o.n || 10 };
  }

  function planRows(lv, o) {
    var rows = [], d = new Date(o.start + "T00:00:00"), guard = 0;
    var list = lv.lessons.filter(function (L) { return L.no >= o.from; }).slice(0, o.n);
    list.forEach(function (L) {
      while (o.days.indexOf(d.getDay()) < 0 && guard++ < 400) d.setDate(d.getDate() + 1);
      rows.push({ L: L, d: new Date(d) });
      d.setDate(d.getDate() + 1);
    });
    return rows;
  }

  var WD = ["日", "月", "火", "水", "木", "金", "土"];

  function renderPlanMaker(lv) {
    var o = planOpt(lv), rows = planRows(lv, o), unit = lv.unit || "回";
    var h = '<section class="panel plan-maker"><h2>配布用の学習計画表（先生用）</h2>' +
      '<p class="muted small">開始日と学習する曜日を選ぶと、' + unit + 'ごとの予定日が入った計画表をA4で印刷できます。</p>' +
      '<div class="plan-form"><label>開始日 <input type="date" data-plan="start" value="' + esc(o.start) + '"></label>' +
      '<label>第 <input type="number" class="num" data-plan="from" min="1" max="' + lv.lessons.length + '" value="' + o.from + '"> ' + unit + 'から</label>' +
      '<label><input type="number" class="num" data-plan="n" min="1" max="40" value="' + o.n + '"> ' + unit + '分</label></div>' +
      '<div class="plan-days" role="group" aria-label="学習する曜日">' + [1, 2, 3, 4, 5, 6, 0].map(function (w) {
        return '<label class="chip' + (o.days.indexOf(w) >= 0 ? " on" : "") + '"><input type="checkbox" data-plan="day" value="' + w + '"' + (o.days.indexOf(w) >= 0 ? " checked" : "") + '> ' + WD[w] + '</label>';
      }).join("") + '</div>' +
      '<div class="btn-row"><button class="btn primary" data-act="plan-print">計画表を印刷する</button></div>';
    h += '<div class="plan-sheet"><div class="ps-head"><h3>国語演習　学習計画表（' + esc(lv.name) + '）</h3><span>名前（　　　　　　　　　）</span></div>' +
      '<table class="dl-table ps-table"><thead><tr><th>' + unit + '</th><th>予定日</th><th>題名</th><th>漢字</th><th>語句</th><th>長文</th><th>直し</th><th>先生</th></tr></thead><tbody>';
    rows.forEach(function (r) {
      h += '<tr><td>第' + r.L.no + unit + '</td><td class="ps-date">' + (r.d.getMonth() + 1) + '/' + r.d.getDate() + '（' + WD[r.d.getDay()] + '）</td>' +
        '<td class="ps-title">' + esc(r.L.passage.kind) + '「' + esc(r.L.passage.title) + '」</td><td class="ps-box"></td><td class="ps-box"></td><td class="ps-box"></td><td class="ps-box"></td><td class="ps-box"></td></tr>';
    });
    h += '</tbody></table><p class="ps-note">終わったらそのらんに○、まちがい直しまでできたら「直し」に○。先生のらんには確認の印を。</p></div>';
    return h + '</section>';
  }

  view.addEventListener("change", function (e) {
    var t = e.target;
    if (!t.dataset || !t.dataset.plan) return;
    var lv = levelOf(route().level), o = planOpt(lv);
    if (t.dataset.plan === "start" && t.value) o.start = t.value;
    if (t.dataset.plan === "from") o.from = Math.max(1, Math.min(lv.lessons.length, +t.value || 1));
    if (t.dataset.plan === "n") o.n = Math.max(1, Math.min(40, +t.value || 10));
    if (t.dataset.plan === "day") {
      var days = [];
      view.querySelectorAll('[data-plan="day"]').forEach(function (c) { if (c.checked) days.push(+c.value); });
      if (!days.length) { toast("曜日を1つ以上選んでください"); t.checked = true; return; }
      o.days = days;
    }
    try { localStorage.setItem("kokugo:planopt", JSON.stringify(o)); } catch (err) { /* 続ける */ }
    render();
  });

  // ------------------------------------------------------------ 月間レポート（保護者用・A4で印刷）

  var monthSel = null;   // "YYYY-MM"

  function monthData(ym) {
    var log;
    try { log = JSON.parse(localStorage.getItem("kokugo:v2:log")) || []; } catch (e) { log = []; }
    var days = studyDays(), inM = function (d) { return d && d.slice(0, 7) === ym; };
    var mlog = log.filter(function (x) { return inM(x.d); });
    var studied = Object.keys(days).filter(inM).sort();
    var by = {};
    mlog.forEach(function (x) { var b = by[x.k] = by[x.k] || { ok: 0, n: 0, c: 0 }; b.ok += x.ok; b.n += x.n; b.c++; });
    // 週ごと（月曜はじまり）
    var y = +ym.slice(0, 4), m = +ym.slice(5, 7), last = new Date(y, m, 0).getDate(), weeks = [], cur = null;
    for (var dd = 1; dd <= last; dd++) {
      var dt = new Date(y, m - 1, dd), ds = ymd(dt);
      if (!cur || dt.getDay() === 1) { cur = { from: dd, to: dd, days: 0, by: {} }; weeks.push(cur); }
      cur.to = dd;
      if (days[ds]) cur.days++;
      mlog.filter(function (x) { return x.d === ds; }).forEach(function (x) { var b = cur.by[x.k] = cur.by[x.k] || { ok: 0, n: 0 }; b.ok += x.ok; b.n += x.n; });
    }
    var lessons = {}, names = [];
    mlog.forEach(function (x) {
      if (!x.no || lessons[x.lv + ":" + x.no]) return;
      lessons[x.lv + ":" + x.no] = 1;
      var L = lessonOf(x.lv, x.no);
      if (L) names.push(L.levelName + " " + noLabel(L) + "「" + L.passage.title + "」");
    });
    var bd = badgeDates(), badges = badgeList().filter(function (b) { return inM(bd[b.id]); });
    var best = 0, run = 0;
    for (var d2 = 1; d2 <= last; d2++) { if (days[ymd(new Date(y, m - 1, d2))]) { run++; best = Math.max(best, run); } else run = 0; }
    var tt = studyTimes(), sec = 0;
    Object.keys(tt).forEach(function (d3) { if (inM(d3)) sec += tt[d3]; });
    return { ym: ym, y: y, m: m, last: last, days: days, studied: studied, by: by, n: mlog.length, weeks: weeks, names: names, badges: badges, streak: best, sec: sec };
  }

  function monthOptions() {
    var set = {}, log;
    try { log = JSON.parse(localStorage.getItem("kokugo:v2:log")) || []; } catch (e) { log = []; }
    log.forEach(function (x) { if (x.d) set[x.d.slice(0, 7)] = 1; });
    Object.keys(studyDays()).forEach(function (d) { set[d.slice(0, 7)] = 1; });
    set[ymd(new Date()).slice(0, 7)] = 1;
    return Object.keys(set).sort().reverse();
  }

  function pctOf(b) { return b && b.n ? Math.round(b.ok / b.n * 100) + "%" : "―"; }

  function monthReportHTML(M) {
    var h = '<div class="mr-head"><h2>' + M.y + '年' + M.m + '月の学習レポート</h2><span class="muted small">国語演習　作成日 ' + ymd(new Date()) + '</span></div>';
    h += '<div class="scores mr-scores"><div>学習した日<b>' + M.studied.length + '</b>/ ' + M.last + '日</div><div>いちばん長い連続<b>' + M.streak + '</b>日</div><div>答え合わせ<b>' + M.n + '</b>回</div>' +
      (M.sec ? '<div>学習時間<b>' + minutesLabel(M.sec) + '</b>' + (M.studied.length ? '1日平均 ' + minutesLabel(M.sec / Math.max(1, M.studied.length)) : '') + '</div>' : '');
    ["漢字", "語句", "長文", "直し", "クイズ"].forEach(function (k) {
      if (M.by[k]) h += '<div>' + k + (k === "長文" ? "（設問）" : "") + '<b>' + pctOf(M.by[k]) + '</b>' + M.by[k].ok + ' / ' + M.by[k].n + '</div>';
    });
    h += '</div><div class="mr-grid"><div><h3>学習した日</h3><div class="mr-cal">' +
      ["月", "火", "水", "木", "金", "土", "日"].map(function (w) { return '<span class="mr-w">' + w + '</span>'; }).join("");
    var first = (new Date(M.y, M.m - 1, 1).getDay() + 6) % 7;
    for (var i = 0; i < first; i++) h += '<span></span>';
    for (var d = 1; d <= M.last; d++) h += '<span class="mr-d' + (M.days[ymd(new Date(M.y, M.m - 1, d))] ? ' on' : '') + '">' + d + '</span>';
    h += '</div></div><div><h3>週ごとの正答率</h3><table class="dl-table mr-weeks"><thead><tr><th>週</th><th>日数</th><th>漢字</th><th>語句</th><th>長文</th></tr></thead><tbody>';
    M.weeks.forEach(function (w) {
      h += '<tr><td>' + M.m + '/' + w.from + (w.to > w.from ? '〜' + w.to : '') + '</td><td>' + w.days + '</td><td>' + pctOf(w.by["漢字"]) + '</td><td>' + pctOf(w.by["語句"]) + '</td><td>' + pctOf(w.by["長文"]) + '</td></tr>';
    });
    h += '</tbody></table></div></div>';
    h += '<h3>取り組んだ回（' + M.names.length + '）</h3><p class="small mr-names">' + (M.names.length ? esc(M.names.join("、")) : "―") + '</p>';
    h += '<h3>この月にもらったバッジ</h3><p class="small">' + (M.badges.length ? M.badges.map(function (b) { return b.icon + esc(b.name); }).join("　") : "―") + '</p>';
    h += '<div class="mr-comment"><h3>おうちの方から・先生から</h3><div class="mr-lines"></div></div>';
    return h;
  }

  function renderMonthly() {
    var opts = monthOptions();
    if (!monthSel || opts.indexOf(monthSel) < 0) monthSel = opts[0];
    var M = monthData(monthSel);
    return '<section class="panel record-month"><h2>月間レポート（保護者用）</h2>' +
      '<div class="btn-row"><label>月 <select data-act="month-sel">' + opts.map(function (o) {
        return '<option value="' + o + '"' + (o === monthSel ? " selected" : "") + '>' + o.slice(0, 4) + '年' + (+o.slice(5)) + '月</option>';
      }).join("") + '</select></label><button class="btn" data-act="month-print">A4で印刷する</button></div>' +
      '<p class="muted small">この端末で答え合わせをした記録から、1か月分をA4・1枚にまとめます（全レベル）。</p>' +
      '<div class="month-report">' + monthReportHTML(M) + '</div>' + monthCard(M) + '</section>';
  }

  // 保護者向け：1か月の学習ふり返りカード（ほめポイント・次の目標・ひとことらん）
  function monthCard(M) {
    var good = [], next = [];
    function rate(k) { var b = M.by[k]; return b && b.n ? b.ok / b.n : null; }
    if (M.studied.length) good.push("この月は " + M.studied.length + " 日、学習しました。");
    if (M.streak >= 3) good.push(M.streak + " 日つづけて学習できた期間がありました。");
    var bestK = null, bestR = -1;
    ["漢字", "語句", "長文"].forEach(function (k) { var r = rate(k); if (r !== null && M.by[k].n >= 5 && r > bestR) { bestR = r; bestK = k; } });
    if (bestK && bestR >= 0.7) good.push(bestK + "の正答率が " + Math.round(bestR * 100) + "% でした。");
    if (M.names.length >= 3) good.push(M.names.length + " 回分の授業に取り組みました。");
    if (M.badges.length) good.push("バッジを " + M.badges.length + " こもらいました（" + M.badges.map(function (b) { return b.name; }).join("・") + "）。");
    if (M.sec >= 3600) good.push("学習時間は合計 " + minutesLabel(M.sec) + " でした。");
    // 次の目標：日数 → いちばん低い分野 → 発展・れんぞく
    if (M.studied.length < 15) next.push("学習する日を " + Math.min(M.last, M.studied.length + 4) + " 日にふやす（1日10分でOK）。");
    var lowK = null, lowR = 2;
    ["漢字", "語句", "長文"].forEach(function (k) { var r = rate(k); if (r !== null && M.by[k].n >= 5 && r < lowR) { lowR = r; lowK = k; } });
    if (lowK && lowR < 0.8) next.push(lowK + "の正答率を " + Math.min(100, Math.round(lowR * 100) + 10) + "% 以上にする" + (lowK === "長文" ? "（根拠の行を見つけてから選ぶ）。" : lowK === "漢字" ? "（まちがえた字を3回書き直す）。" : "（暗記カードの「にがて」を毎日5枚）。"));
    if (next.length < 2) next.push("れんぞく学習 " + Math.max(5, M.streak + 2) + " 日にチャレンジ。");
    if (!good.length) good.push("この月の記録はまだありません。来月は、まず1回分に取り組んでみよう。");
    return '<details class="mcard-box"><summary><b>🌸 ふり返りカード</b><span class="muted small">　ほめポイントと次の目標を1枚に（お子さんと一緒に書きこめます）</span></summary>' +
      '<div class="btn-row"><button class="btn" data-act="mcard-print">カードを印刷する</button></div>' +
      '<div class="mcard"><h3>' + M.y + '年' + M.m + '月の ふり返りカード' + (curProfile().name ? '　<span class="mcard-name">' + esc(curProfile().name) + ' さん</span>' : '') + '</h3>' +
      '<div class="mcard-sec good"><h4>⭐ がんばったこと</h4><ul>' + good.slice(0, 4).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join("") + '</ul></div>' +
      '<div class="mcard-sec next"><h4>🎯 来月の目標</h4><ul>' + next.slice(0, 2).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join("") + '<li class="mcard-blank">自分で決めた目標：</li></ul></div>' +
      '<div class="mcard-sec"><h4>✏ 自分からひとこと</h4><div class="mcard-lines"><i></i><i></i><i></i></div></div>' +
      '<div class="mcard-sec"><h4>💬 おうちの人からひとこと</h4><div class="mcard-lines"><i></i><i></i><i></i></div></div></div></details>';
  }

  view.addEventListener("change", function (e) {
    if (e.target && e.target.dataset && e.target.dataset.act === "month-sel") { monthSel = e.target.value; render(); }
  });

  // 週間レポートの「今週のおすすめ」：先週とのくらべ・苦手な×の種類・学習日数から1〜3行
  // 保護者向け：今週の結果に合わせた、家庭での声かけのヒント（最大3つ）
  function homeTalk(log, week, by, nDays) {
    var t = new Date(), f2 = new Date(t), t2 = new Date(t);
    f2.setDate(t.getDate() - 13); t2.setDate(t.getDate() - 7);
    var prev = log.filter(function (x) { return x.d >= ymd(f2) && x.d <= ymd(t2); });
    function rate(list, k) { var ok = 0, n = 0; list.forEach(function (x) { if (x.k === k) { ok += x.ok; n += x.n; } }); return n ? ok / n : null; }
    var tips = [], st = streak(studyDays());
    if (nDays >= 5) tips.push("「今週は" + nDays + "日も続けたね」と、続けたこと自体をほめましょう。点数より、取り組んだ回数を認める言葉が次につながります。");
    else if (nDays >= 1) tips.push("「" + nDays + "日やったね。あと1日ふやせそう？」と、小さな目標をいっしょに決めてみましょう。");
    else tips.push("「今日は長文を1問だけやってみよう」など、5分で終わる小さな一歩を声かけしてみましょう。");
    var cNow = rate(week, "長文"), cPrev = rate(prev, "長文");
    if (cNow !== null && cPrev !== null && cNow - cPrev >= 0.1) tips.push("長文の正答率が上がっています。「どこに答えの根拠があったの？」と聞くと、説明しながら考え方がかたまります。");
    else if (cNow !== null && cNow < 0.5) tips.push("長文でまちがいが多い週です。答えを教えるより、「×の選択肢はどこがちがった？」といっしょに解説を読むのがおすすめです。");
    var kNow = rate(week, "漢字");
    if (kNow !== null && kNow >= 0.9) tips.push("漢字の正答率が" + Math.round(kNow * 100) + "%でした。「よく覚えているね」とすぐにほめ、まちがえた字だけ一緒に確かめましょう。");
    else if (kNow !== null && kNow < 0.6) tips.push("漢字は短い時間で何度もくり返すのが効果的です。「寝る前に暗記カードを5枚だけ」など、習慣にしやすい声かけを。");
    if (st >= 3 && tips.length < 3) tips.push("いま" + st + "日れんぞくで学習中です。「れんぞく記録、すごいね」と、カレンダーをいっしょに見るのもはげみになります。");
    return '<div class="home-talk"><b>おうちでの声かけ</b><ul>' + tips.slice(0, 3).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join("") + '</ul></div>';
  }

  function weeklyAdvice(lv, log, week, by, nDays) {
    var t = new Date(), f2 = new Date(t), t2 = new Date(t);
    f2.setDate(t.getDate() - 13); t2.setDate(t.getDate() - 7);
    var prev = log.filter(function (x) { return x.d >= ymd(f2) && x.d <= ymd(t2); });
    function rate(list, k) {
      var ok = 0, n = 0;
      list.forEach(function (x) { if (x.k === k) { ok += x.ok; n += x.n; } });
      return n ? ok / n : null;
    }
    var tips = [];
    ["漢字", "長文"].forEach(function (k) {
      var a = rate(week, k), b = rate(prev, k);
      if (a !== null && b !== null) {
        var d = Math.round((a - b) * 100);
        if (d >= 10) tips.push(k + "の正答率が先週より " + d + " ポイント上がりました。この調子です。");
        else if (d <= -10) tips.push(k + "の正答率が先週より " + (-d) + " ポイント下がっています。" + (k === "漢字" ? "まちがい直しのページで、まちがえた漢字を書き直すのがおすすめです。" : "解説の「見落とした根拠」を本文で確かめる時間をとりましょう。"));
      }
    });
    var S = typeStats(lv), worst = null, wn = 0;
    D.types.forEach(function (ty) { var n = (S.fell[ty.code] || 0) + (S.missed[ty.code] || 0); if (n > wn) { wn = n; worst = ty; } });
    if (worst && wn >= 2) tips.push("長文では「" + worst.code + " " + worst.name + "」の×にひっかかりやすいようです。" + worst.hint);
    if (nDays <= 2) tips.push("この1週間の学習は " + nDays + " 日でした。1日10分でも、毎日続けると力がつきます。ホームの「今日のメニュー」から始めましょう。");
    else if (nDays >= 5) tips.push("この1週間で " + nDays + " 日学習しました。よく続いています。");
    if (by["長文"] && by["長文"].ok / by["長文"].n >= 0.8) tips.push("長文の正答率が高いので、次は発展レベルの長文にも挑戦してみましょう。");
    if (!tips.length) return "";
    return '<div class="advice"><b>今週のおすすめ</b><ul>' + tips.slice(0, 3).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join("") + '</ul></div>';
  }

  // ------------------------------------------------------------ 点数の推移グラフ

  function renderTrend(lv) {
    var pts = [];   // { no, k, g, c }（正答率 0〜100、未実施は null）
    lv.lessons.forEach(function (L) {
      var st = load(L), P = L.passage, done = 0, ok = 0;
      P.questions.forEach(function (q) { var x = st.q[q.no]; if (x && x.graded) { done++; if (x.pick === q.answer) ok++; } });
      var k = st.kanji.graded ? testScore(L, st, "kanji") / testItems(L.kanji).length * 100 : null;
      var g = st.goku.graded ? testScore(L, st, "goku") / testItems(L.goku).length * 100 : null;
      var c = done ? ok / done * 100 : null;
      if (k !== null || g !== null || c !== null) pts.push({ no: L.no, k: k, g: g, c: c });
    });
    var h = '<section class="panel trend"><h2>点数の推移（' + esc(lv.name) + '）</h2>';
    if (pts.length < 2) return h + '<p class="muted">2回以上答え合わせをすると、回ごとの正答率がグラフになります。</p></section>';
    var W = 640, H = 240, L0 = 44, R0 = 12, T0 = 12, B0 = 30, n = pts.length;
    function x(i) { return L0 + (n === 1 ? 0 : i * (W - L0 - R0) / (n - 1)); }
    function y(v) { return T0 + (100 - v) * (H - T0 - B0) / 100; }
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="回ごとの正答率のグラフ">';
    [0, 50, 100].forEach(function (v) {
      svg += '<line x1="' + L0 + '" x2="' + (W - R0) + '" y1="' + y(v) + '" y2="' + y(v) + '" class="grid"/><text x="' + (L0 - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + v + '</text>';
    });
    pts.forEach(function (p, i) {
      if (n <= 16 || i % Math.ceil(n / 16) === 0) svg += '<text x="' + x(i) + '" y="' + (H - 8) + '" text-anchor="middle">' + p.no + '</text>';
    });
    [["k", "s-k", "漢字"], ["g", "s-g", "語句"], ["c", "s-c", "長文"]].forEach(function (sr) {
      var d = "", dots = "";
      pts.forEach(function (p, i) {
        if (p[sr[0]] === null) return;
        d += (d ? " L" : "M") + x(i).toFixed(1) + " " + y(p[sr[0]]).toFixed(1);
        dots += '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(p[sr[0]]).toFixed(1) + '" r="5" class="' + sr[1] + '"><title>' + (lv.unit ? "第" + p.no + "日" : "第" + p.no + "回") + " " + sr[2] + " " + Math.round(p[sr[0]]) + '%</title></circle>';
      });
      if (d) svg += '<path d="' + d + '" class="' + sr[1] + '" fill="none"/>' + dots;
    });
    svg += '</svg>';
    return h + '<div class="trend-legend"><span class="s-k">漢字</span><span class="s-g">語句</span><span class="s-c">長文</span><span class="muted small">（正答率％・横は' + (lv.unit || "回") + '）</span></div>' + svg + '</section>';
  }

  // ------------------------------------------------------------ ×の種類の苦手分析（レベルの全回）

  // fell：まちがえて選んだ選択肢の×の種類、missed：区切りの○×で見落とした×の種類
  function typeStats(lv) {
    var fell = {}, missed = {}, nQ = 0;
    lv.lessons.forEach(function (L) {
      var st = load(L);
      L.passage.questions.forEach(function (Q) {
        var qs = st.q[Q.no];
        if (!qs || !qs.graded) return;
        nQ++;
        Q.choices.forEach(function (c, ci) {
          if (!c.ok && qs.pick === c.kana) fell[c.type] = (fell[c.type] || 0) + 1;
          var pm = partMarks(qs, ci, c.parts.length);
          if (!c.ok && pm.some(function (m) { return m; }) && pm[c.bad] !== 2) missed[c.type] = (missed[c.type] || 0) + 1;
        });
      });
    });
    return { fell: fell, missed: missed, nQ: nQ };
  }

  // 漢字・語句テストの分野別の正答率（答え合わせした回から集計）
  function renderGokuStats(lv) {
    var stat = {}, order = [];
    lv.lessons.forEach(function (L) {
      var st = load(L);
      ["kanji", "goku"].forEach(function (kind) {
        var s = st[kind];
        if (!s.graded) return;
        var i = -1;
        L[kind].sections.forEach(function (sec) {
          if (!stat[sec.name]) { stat[sec.name] = { ok: 0, n: 0, kind: kind }; order.push(sec.name); }
          sec.items.forEach(function (it) { i++; stat[sec.name].n++; if (s.over[i] || isRight(it, s.ans[i])) stat[sec.name].ok++; });
        });
      });
    });
    var h = '<section class="panel record goku-stats"><h2>漢字・語句の分野別の正答率（' + esc(lv.name) + '）</h2>';
    if (!order.length) return h + '<p class="muted">漢字・語句テストの答え合わせをすると、分野ごとの正答率がここに出ます。</p></section>';
    var worst = null;
    h += '<div class="ts-rows">';
    order.forEach(function (nm) {
      var x = stat[nm], r = x.ok / x.n;
      if (x.kind === "goku" && x.n >= 5 && (!worst || r < worst.r)) worst = { nm: nm, r: r };
      h += '<div class="ts-row"><span class="ts-name">' + esc(nm) + '</span><span class="ts-bar"><i class="f" style="width:' + Math.round(r * 100) + '%;background:var(--ok)"></i></span>' +
        '<span class="small">' + Math.round(r * 100) + '%（' + x.ok + '/' + x.n + '）</span></div>';
    });
    h += '</div>';
    if (worst && worst.r < 0.8) h += '<p class="small">いちばん苦手な語句の分野は <b>' + esc(worst.nm) + '</b>（' + Math.round(worst.r * 100) + '%）。暗記カードのこの分野や「意味クイズ」でくり返そう。</p>';
    return h + '</section>';
  }

  function renderTypeStats(lv, title) {
    var S = typeStats(lv);
    var h = '<section class="panel type-stats"><h2>' + esc(title) + '</h2>';
    if (!S.nQ) return h + '<p class="muted">長文の答え合わせをすると、どの×の種類にひっかかりやすいかがここに出ます。</p></section>';
    var max = 1;
    D.types.forEach(function (t) { max = Math.max(max, (S.fell[t.code] || 0) + (S.missed[t.code] || 0)); });
    h += '<p class="small"><a href="#/typedrill/' + lv.key + '">×の種類ドリルで練習する →</a></p>';
    h += '<p class="muted">答え合わせした長文の設問 ' + S.nQ + '問から集計。赤＝その×の選択肢を答えに選んでしまった回数、うすい赤＝区切りの○×で×を見落とした回数。</p><div class="ts-rows">';
    var worst = null, wn = 0;
    D.types.forEach(function (t) {
      var f = S.fell[t.code] || 0, m = S.missed[t.code] || 0;
      if (f + m > wn) { wn = f + m; worst = t; }
      h += '<div class="ts-row"><span class="ts-name"><b>' + t.code + '</b> ' + esc(t.name) + '</span>' +
        '<span class="ts-bar"><i class="f" style="width:' + (f / max * 100) + '%"></i><i class="m" style="width:' + (m / max * 100) + '%"></i></span>' +
        '<span class="ts-num">' + f + '／' + m + '</span></div>';
    });
    h += '</div>';
    if (worst) h += '<p class="ts-tip">いちばん多いのは <b>' + worst.code + '　' + esc(worst.name) + '</b>。' + esc(worst.hint) + '</p>';
    return h + mtCard(lv) + '</section>';
  }

  // 選択肢の「まちがいの型」ふり返りカード：答えに選んでしまった×の選択肢を型（言いすぎ・逆・ない など）ごとに数え、
  // 多い型から3つを、注意のしかたと、じっさいに選んだ選択肢の例（新しい回から1つ）といっしょに1枚にまとめて印刷する（記録は読むだけ）
  function mtCard(lv) {
    var by = {}, total = 0;
    lv.lessons.slice().reverse().forEach(function (L) {
      var st = load(L);
      L.passage.questions.forEach(function (Q) {
        var qs = st.q[Q.no];
        if (!qs || !qs.graded || qs.pick === Q.answer) return;
        var c = Q.choices.filter(function (x) { return x.kana === qs.pick; })[0];
        if (!c || c.ok || !c.type) return;
        var x = by[c.type] || (by[c.type] = { n: 0, ex: null });
        x.n++; total++;
        if (!x.ex) x.ex = { L: L, Q: Q, c: c };
      });
    });
    var codes = Object.keys(by).sort(function (a, b) { return by[b].n - by[a].n; }).slice(0, 3);
    if (!codes.length) return '';
    var t = new Date();
    var h = '<details class="mt-box"><summary>🗂 まちがいの型ふり返りカード（印刷用）</summary>' +
      '<div class="mt-sheet"><h3 class="mt-title">まちがいの型ふり返りカード　<small>' + esc(lv.name) + '・' + (t.getMonth() + 1) + '/' + t.getDate() + '　名前（　　　　　　　）</small></h3>' +
      '<p class="small">長文でまちがえて選んだ選択肢 ' + total + '問を、×の型ごとに数えました。多い順に3つです。</p>';
    codes.forEach(function (code, i) {
      var T = TYPE[code] || { name: code, hint: "" }, x = by[code], ex = x.ex;
      h += '<div class="mt-item"><div class="mt-head"><b>' + (i + 1) + '．' + esc(code) + '　' + esc(T.name) + '</b><span class="mt-n">' + x.n + '回</span></div>' +
        (T.hint ? '<p class="mt-hint">気をつけること：' + esc(T.hint) + '</p>' : '') +
        '<div class="mt-ex"><span class="small">例：' + esc(noLabel(ex.L)) + '「' + esc(ex.L.passage.title) + '」問' + esc(String(ex.Q.kanji || ex.Q.no)) + 'で選んだ「' + esc(ex.c.kana) + '」</span>' +
        '<p>' + ex.c.parts.map(function (pt, j) { return j === ex.c.bad ? '<u>' + esc(pt) + '</u>' : esc(pt); }).join("") + '</p>' +
        (ex.c.why ? '<p class="small mt-why">なぜ×か：' + esc(ex.c.why) + '</p>' : '') + '</div>' +
        '<div class="mt-write"><span class="small">次からどうする？（自分のことばで）</span><div class="mt-lines"><i></i><i></i></div></div></div>';
    });
    return h + '</div><div class="btn-row"><button class="btn" data-act="mt-print">このカードを印刷する</button></div></details>';
  }

  // 結果の画面の「今日の3行まとめ」：漢字・語句／長文／×の種類を、記録から自動で3行に
  function threeLines(L, st, missed) {
    var P = L.passage, lines = [];
    function wrongs(kind) {
      var s = st[kind], w = [];
      testItems(L[kind]).forEach(function (it, i) { if (!s.over[i] && !isRight(it, s.ans[i])) w.push(it.a); });
      return w;
    }
    var parts = [], miss = [];
    [["kanji", "漢字"], ["goku", goName(L)]].forEach(function (k) {
      if (!st[k[0]].graded) return;
      var n = testItems(L[k[0]]).length, w = wrongs(k[0]);
      parts.push(k[1] + " " + (n - w.length) + "/" + n);
      miss = miss.concat(w);
    });
    if (parts.length) lines.push({ h: "漢字・語句", t: parts.join("、") + "。" + (miss.length ? "覚え直すもの：" + miss.slice(0, 4).join("・") + (miss.length > 4 ? " ほか" + (miss.length - 4) : "") + "。" : "全問正解！") });
    var done = P.questions.filter(function (Q) { return st.q[Q.no] && st.q[Q.no].graded; });
    if (done.length) {
      var ok = done.filter(function (Q) { return st.q[Q.no].pick === Q.answer; }), ng = done.filter(function (Q) { return st.q[Q.no].pick !== Q.answer; });
      lines.push({ h: "長文", t: P.kind + "「" + P.title + "」で " + ok.length + "/" + done.length + "問正解。" +
        (ng.length ? ng.map(function (Q) { return "問" + Q.kanji + "（" + Q.kind + "）"; }).join("・") + "を、根拠の行にもどって見直そう。" : "根拠をもとに正しく選べた。") });
    }
    var ks = Object.keys(missed).sort(function (a, b) { return missed[b] - missed[a]; });
    if (done.length) lines.push({ h: "×の種類", t: ks.length ? "いちばん見落としたのは " + ks[0] + "「" + TYPE[ks[0]].name.replace(/（.*）/, "") + "」（" + missed[ks[0]] + "か所）。" + TYPE[ks[0]].hint : "×の選択肢の見落としはなし。この調子！" });
    if (!lines.length) return "";
    var txt = noLabel(L) + "のまとめ\n" + lines.map(function (x, i) { return (i + 1) + ". " + x.h + "：" + x.t; }).join("\n");
    return '<div class="panel three-lines"><h3>📌 今日の3行まとめ</h3><ol>' + lines.map(function (x) { return '<li><b>' + esc(x.h) + '</b>　' + esc(x.t) + '</li>'; }).join("") + '</ol>' +
      '<div class="btn-row"><button class="btn small" data-act="tl-copy" data-text="' + esc(txt) + '">まとめをコピー</button></div></div>';
  }

  // 設問ごとの見直しメモ：結果ページで、まちがえた設問に「次はこうする」を一言書く。
  // 次に同じ種類（理由・心情など）の設問を解くとき、その設問の上に新しいメモから2つまで出す。
  // 保存は kokugo:v2:revmemo に { "<回のキー>|<問>": { kind, t, d, lv, no, q } }
  function rmAll() { try { return JSON.parse(localStorage.getItem("kokugo:v2:revmemo")) || {}; } catch (e) { return {}; } }
  function rmPanel(L, st) {
    var a = rmAll(), wrong = L.passage.questions.filter(function (Q) { var qs = st.q[Q.no]; return qs && qs.graded && qs.pick !== Q.answer; });
    if (!wrong.length) return "";
    return '<div class="panel rm-box"><h3>📝 見直しメモ（次はこうする）</h3><p class="small muted">まちがえた設問ごとに、次に同じ種類の設問を解くときに気をつけることを一言書こう。次に同じ種類の設問を解くとき、問題の上に表示されます。<a href="#/revmemo/' + L.level + '">メモの一覧</a></p>' +
      wrong.map(function (Q) {
        var k = key(L) + "|" + Q.no, m = a[k];
        return '<div class="rm-item"><p class="small"><b>問' + Q.kanji + '（' + esc(Q.kind) + '）</b>　選んだ答え ' + esc(st.q[Q.no].pick || "―") + ' → 正解 ' + Q.answer + '</p>' +
          '<textarea data-rm="' + Q.no + '" rows="2" maxlength="60" placeholder="例：傍線部のすぐあとの文まで読んでから選ぶ">' + esc(m ? m.t : "") + '</textarea>' +
          '<div class="btn-row"><button class="btn small" data-act="rm-save" data-no="' + Q.no + '">保存</button>' + (m ? '<span class="small muted">保存ずみ（' + esc(m.d) + '）</span>' : '') + '</div></div>';
      }).join("") + '</div>';
  }
  function rmHint(L, Q) {
    var a = rmAll(), me = key(L) + "|" + Q.no;
    var list = Object.keys(a).filter(function (k) { return k !== me && a[k].kind === Q.kind && a[k].t; })
      .map(function (k) { return a[k]; }).sort(function (x, y) { return x.d < y.d ? 1 : x.d > y.d ? -1 : 0; }).slice(0, 2);
    if (!list.length) return "";
    return '<div class="rm-hint"><b>📝 前に「' + esc(Q.kind) + '」の設問で決めたこと</b><ul>' + list.map(function (m) {
      return '<li>' + esc(m.t) + '<span class="small muted">（' + esc(m.q || "") + '）</span></li>';
    }).join("") + '</ul></div>';
  }
  function rmSave(L, no) {
    var ta = view.querySelector('textarea[data-rm="' + no + '"]'), t = ta ? ta.value.trim().slice(0, 60) : "";
    var Q = L.passage.questions.filter(function (q) { return q.no === no; })[0], a = rmAll(), k = key(L) + "|" + no;
    if (!Q) return;
    if (t) a[k] = { kind: Q.kind, t: t, d: ymd(new Date()), lv: L.level, no: L.no, q: noLabel(L) + " 問" + Q.kanji };
    else delete a[k];
    try { localStorage.setItem("kokugo:v2:revmemo", JSON.stringify(a)); } catch (e) { /* 続ける */ }
    toast(t ? "見直しメモを保存しました" : "見直しメモを消しました");
  }

  // 語句テストの「意味から答える」逆向きモード：ことわざ・慣用句・故事成語の意味を見て、ことばをまるごと書く。
  // 書いた答えと正しいことばを見くらべて、自分で○×をつける（空白をのぞいて同じなら自動で○）。
  // 記録は kokugo:v2:gyaku:<レベル> に { カードid: "ok" | "ng" }
  var GY_DECKS = ["ことわざ", "慣用句", "故事成語"];
  var gy = { lv: null, items: null, pos: 0, ans: "", show: false, hint: false, ok: 0 };
  function gyAll(lv) { try { return JSON.parse(localStorage.getItem("kokugo:v2:gyaku:" + lv.key)) || {}; } catch (e) { return {}; } }
  function gyCards(lv) {
    var out = [];
    cardDecks(lv).forEach(function (d) {
      if (GY_DECKS.indexOf(d.name) < 0) return;
      d.cards.forEach(function (c) { if (c.it.mean && /（[\s　]*）/.test(c.it.q.map(function (g) { return g.t; }).join(""))) out.push({ id: c.id, it: c.it, from: c.from, deck: d.name }); });
    });
    return out;
  }
  function gyNew(lv) {
    var all = gyCards(lv), rec = gyAll(lv);
    var ng = shuffle(all.filter(function (c) { return rec[c.id] === "ng"; })), nw = shuffle(all.filter(function (c) { return !rec[c.id]; })), ok = shuffle(all.filter(function (c) { return rec[c.id] === "ok"; }));
    gy = { lv: lv.key, items: ng.concat(nw, ok).slice(0, 10), pos: 0, ans: "", show: false, hint: false, ok: 0 };
  }
  function renderGyaku(lv) {
    if (gy.lv !== lv.key || !gy.items) gyNew(lv);
    var all = gyCards(lv), rec = gyAll(lv), nOk = all.filter(function (c) { return rec[c.id] === "ok"; }).length;
    var h = '<section class="hero"><h1>🔄 意味から答える</h1><p class="muted">ふだんの語句テストとは反対に、意味を見て、ことわざ・慣用句・故事成語をまるごと書きます。思い出せないときは「ヒント」で一部を見よう。</p></section>';
    var back = '<div class="pager"><a class="btn" href="#/level/' + lv.key + '">← 学習の一覧へ</a></div>';
    if (!gy.items.length) return h + '<section class="panel"><p class="muted">まだ問題がありません。</p></section>' + back;
    if (gy.pos >= gy.items.length) {
      return h + '<section class="panel"><h2>' + gy.items.length + '問中 ○ ' + gy.ok + '問</h2><p class="muted">×だったことばは、次の10問で先に出ます。（これまでに○：' + nOk + ' / ' + all.length + '）</p>' +
        '<div class="btn-row"><button class="btn primary" data-act="gy-again">次の10問</button></div></section>' + back;
    }
    var x = gy.items[gy.pos], phrase = skPhrase(x.it), q = x.it.q.map(function (g) { return g.t; }).join("");
    h += '<p class="muted small drill-meta">' + (gy.pos + 1) + ' / ' + gy.items.length + '問　' + esc(x.deck) + '　' + esc(noLabel(x.from)) + (rec[x.id] === "ng" ? '　<span class="fc-nigate">前回×</span>' : '') + '</p>' +
      '<div class="panel gy-card"><p class="gy-label">意味</p><p class="gy-mean">' + esc(x.it.mean) + '</p>' +
      (gy.hint || gy.show ? '<p class="gy-hint"><span class="small muted">ヒント</span>' + esc(q) + '</p>' : '') +
      '<label class="small">この意味の' + esc(x.deck) + 'を書こう<input type="text" class="gy-input" data-gy autocomplete="off" value="' + esc(gy.ans) + '"' + (gy.show ? ' disabled' : '') + '></label>';
    if (!gy.show) {
      h += '<div class="btn-row"><button class="btn primary" data-act="gy-show">答えを見る</button>' + (gy.hint ? '' : '<button class="btn" data-act="gy-hint">ヒント（一部を見る）</button>') + '</div>';
    } else {
      var same = norm(gy.ans) && norm(gy.ans) === norm(phrase);
      h += '<div class="msg ' + (same ? 'ok' : 'hint') + '"><b>答え：</b><span class="gy-ans">' + esc(phrase) + '</span>' + (gy.ans ? '<br>あなた：' + esc(gy.ans) : '') + (same ? '<br>ぴったり合っています！' : '') + '</div>';
      h += same ? '<div class="btn-row"><button class="btn primary" data-act="gy-mark" data-s="ok">次へ</button></div>'
        : '<p class="small">送りがなや、ひらがな・漢字のちがいだけなら○にしよう。</p><div class="btn-row card-btns"><button class="btn" data-act="gy-mark" data-s="ng">× まちがえた</button><button class="btn primary" data-act="gy-mark" data-s="ok">○ 合っていた</button></div>';
    }
    return h + '</div>' + back;
  }
  view.addEventListener("input", function (e) { if (e.target.dataset && e.target.dataset.gy !== undefined) gy.ans = e.target.value; });
  view.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && e.target.dataset && e.target.dataset.gy !== undefined && !gy.show) { e.preventDefault(); var b = view.querySelector('[data-act="gy-show"]'); if (b) b.click(); }
  });
  function gyClick(el, rr) {
    var act = el.dataset.act;
    if (!/^gy-/.test(act)) return false;
    var lv = levelOf(rr.level);
    if (act === "gy-again") gyNew(lv);
    else if (act === "gy-hint") gy.hint = true;
    else if (act === "gy-show") { var inp = view.querySelector("[data-gy]"); if (inp) gy.ans = inp.value.trim(); gy.show = true; }
    else if (act === "gy-mark" && gy.show) {
      var x = gy.items[gy.pos], rec = gyAll(lv);
      rec[x.id] = el.dataset.s === "ok" ? "ok" : "ng";
      try { localStorage.setItem("kokugo:v2:gyaku:" + lv.key, JSON.stringify(rec)); } catch (e) { /* 続ける */ }
      if (rec[x.id] === "ok") gy.ok++;
      gy.pos++; gy.ans = ""; gy.show = false; gy.hint = false;
      if (gy.pos >= gy.items.length) { markStudied(); logGrade({ lv: lv.key, no: 0, k: "クイズ", ok: gy.ok, n: gy.items.length }); }
    }
    render();
    var f = view.querySelector("[data-gy]:not([disabled])"); if (f) f.focus();
    return true;
  }

  // ひっかけ選択肢ランキング：このレベルの長文で、答え合わせのときに選んでしまった×の選択肢を集め、
  // ×の種類の多い順にならべる。上位の種類から5つの選択肢を、×の部分と解説つきで読み直す（記録は変えない）
  var trapAll = {};
  function trapList(lv) {
    var out = [];
    lv.lessons.forEach(function (L) {
      var st = load(L);
      L.passage.questions.forEach(function (Q) {
        var q = st.q[Q.no];
        if (!q || !q.graded || q.pick === Q.answer) return;
        var c = Q.choices.filter(function (x) { return x.kana === q.pick; })[0];
        if (c && !c.ok) out.push({ L: L, Q: Q, c: c });
      });
    });
    return out;
  }
  function renderTrap(lv) {
    var list = trapList(lv), cnt = {};
    var h = '<section class="hero"><h1>🪤 ひっかけ選択肢ランキング</h1><p class="muted">長文の答え合わせで、あなたが選んでしまった×の選択肢を集めました。多い×の種類から順に、どこが×だったのかを読み直そう。同じひっかけに二度かからないことが、得点アップの近道です。</p></section>';
    var back = '<div class="pager"><a class="btn" href="#/level/' + lv.key + '">← 学習の一覧へ</a></div>';
    if (!list.length) return h + '<section class="panel"><p class="muted">まだ記録がありません。長文の設問を答え合わせして、×の選択肢を選んでしまうと、ここに集まります。</p></section>' + back;
    list.forEach(function (x) { cnt[x.c.type] = (cnt[x.c.type] || 0) + 1; });
    var ks = Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; }), max = cnt[ks[0]];
    h += '<section class="panel"><h2>選んでしまった×の種類（全' + list.length + '問）</h2><ol class="trap-rank">' + ks.map(function (k) {
      return '<li><span class="trap-k"><b>' + k + '</b> ' + esc(TYPE[k].name) + '</span><span class="trap-bar"><i style="width:' + Math.round(cnt[k] / max * 100) + '%"></i></span><span class="trap-n">' + cnt[k] + '問</span></li>';
    }).join("") + '</ol><p class="small muted">いちばん多い「' + esc(TYPE[ks[0]].name) + '」のヒント：' + esc(TYPE[ks[0]].hint) + '</p></section>';
    // 上位の種類から順に、新しい回のものを先に5つ
    var pick = [];
    ks.forEach(function (k) { list.filter(function (x) { return x.c.type === k; }).reverse().forEach(function (x) { if (pick.length < (trapAll[lv.key] ? 99 : 5)) pick.push(x); }); });
    h += '<h2 class="trap-h">読み直す選択肢（' + pick.length + ' / ' + list.length + '）</h2>' + pick.map(function (x, i) {
      return '<article class="panel trap-item"><p class="small muted"><span class="trap-no">' + (i + 1) + '</span>' + esc(noLabel(x.L)) + '「' + esc(x.L.passage.title) + '」問' + x.Q.kanji + '（' + esc(x.Q.kind) + '）</p>' +
        '<p class="trap-choice"><b>' + x.c.kana + '</b>　' + x.c.parts.map(function (pt, pi) { return pi === x.c.bad ? '<span class="trap-bad">' + esc(pt) + '</span>' : esc(pt); }).join("") + '</p>' +
        '<details><summary>なぜ×？（' + x.c.type + ' ' + esc(TYPE[x.c.type].name) + '）</summary><p class="small">' + esc(x.c.why) + '</p>' +
        '<p class="small">正解は <b>' + x.Q.answer + '</b>。<a href="' + path(x.L, "q" + x.Q.no) + '">この設問を開く</a></p></details></article>';
    }).join("") + (list.length > 5 ? '<div class="btn-row"><button class="btn" data-act="trap-all">' + (trapAll[lv.key] ? '5つだけ表示' : 'すべて表示（' + list.length + '）') + '</button></div>' : '') + back;
    return h;
  }
  function trapClick(el, rr) {
    if (el.dataset.act !== "trap-all") return false;
    trapAll[rr.level] = !trapAll[rr.level]; render(); return true;
  }

  // 見直しメモの一覧：kokugo:v2:revmemo を設問の種類ごとにまとめる（この級の分だけ）。書きかえ・消すもここでできる。
  var rml = { edit: null };
  function rmSaveAll(a) { try { localStorage.setItem("kokugo:v2:revmemo", JSON.stringify(a)); } catch (e) { /* 続ける */ } }
  function renderRevMemo(lv) {
    var a = rmAll(), ks = Object.keys(a).filter(function (k) { return a[k] && a[k].lv === lv.key && a[k].t; });
    var h = '<section class="hero"><h1>📝 見直しメモの一覧</h1><p class="muted">結果ページで書いた「次はこうする」を、設問の種類ごとにまとめました。同じ種類の設問を解く前に読み返そう。書きかえ・消すもできます。</p></section>';
    var back = '<div class="pager"><a class="btn" href="#/level/' + lv.key + '">← 学習の一覧へ</a></div>';
    if (!ks.length) return h + '<section class="panel"><p class="muted">まだメモはありません。授業の長文を答え合わせして、まちがえた設問があると、結果ページの「見直しメモ」に書けます。</p></section>' + back;
    var groups = {}, order = [];
    ks.sort(function (x, y) { return a[x].d < a[y].d ? 1 : a[x].d > a[y].d ? -1 : 0; }).forEach(function (k) {
      var kd = a[k].kind || "その他";
      if (!groups[kd]) { groups[kd] = []; order.push(kd); }
      groups[kd].push(k);
    });
    order.sort(function (x, y) { return groups[y].length - groups[x].length; });
    h += '<p class="small muted">' + ks.length + '件のメモ・' + order.length + '種類</p><nav class="rml-nav">' + order.map(function (kd, i) {
      return '<a class="chip" href="javascript:void 0" data-act="rml-jump" data-i="' + i + '">' + esc(kd) + '（' + groups[kd].length + '）</a>';
    }).join("") + '</nav>';
    h += order.map(function (kd, i) {
      return '<section class="panel rml-group" id="rml-' + i + '"><h2>' + esc(kd) + '<span class="small muted">　' + groups[kd].length + '件</span></h2>' + groups[kd].map(function (k) {
        var m = a[k], href = "";
        var L = lessonOf(lv.key, m.no); if (L) href = path(L, "result");
        var head = '<p class="small muted">' + (href ? '<a href="' + href + '">' + esc(m.q || "") + '</a>' : esc(m.q || "")) + '　' + esc(m.d) + '</p>';
        if (rml.edit === k) return '<div class="rm-item rml-item">' + head + '<textarea data-rml="' + esc(k) + '" rows="2" maxlength="60">' + esc(m.t) + '</textarea>' +
          '<div class="btn-row"><button class="btn small primary" data-act="rml-save" data-k="' + esc(k) + '">保存</button><button class="btn small" data-act="rml-cancel">やめる</button></div></div>';
        return '<div class="rml-item">' + head + '<p class="rml-text">' + esc(m.t) + '</p><div class="btn-row"><button class="btn small" data-act="rml-edit" data-k="' + esc(k) + '">書きかえる</button><button class="btn small" data-act="rml-del" data-k="' + esc(k) + '">消す</button></div></div>';
      }).join("") + '</section>';
    }).join("");
    return h + '<div class="btn-row"><button class="btn" data-act="rml-print">🖨 印刷する</button></div>' + back;
  }
  function rmlClick(el, rr) {
    var act = el.dataset.act;
    if (!/^rml-/.test(act)) return false;
    var k = el.dataset.k, a = rmAll(), y = window.scrollY;
    if (act === "rml-jump") { var g = document.getElementById("rml-" + el.dataset.i); if (g) g.scrollIntoView({ behavior: "smooth", block: "start" }); return true; }
    if (act === "rml-print") { document.body.classList.add("printing-rml"); window.print(); setTimeout(function () { document.body.classList.remove("printing-rml"); }, 500); return true; }
    if (act === "rml-edit") rml.edit = k;
    else if (act === "rml-cancel") rml.edit = null;
    else if (act === "rml-save" && a[k]) {
      var ta = view.querySelector('textarea[data-rml]'), t = ta ? ta.value.trim().slice(0, 60) : "";
      if (t) { a[k].t = t; a[k].d = ymd(new Date()); toast("見直しメモを書きかえました"); } else { delete a[k]; toast("見直しメモを消しました"); }
      rmSaveAll(a); rml.edit = null;
    } else if (act === "rml-del" && a[k]) {
      if (!confirm("このメモを消しますか？")) return true;
      delete a[k]; rmSaveAll(a); toast("見直しメモを消しました");
    }
    render(); window.scrollTo(0, y);
    return true;
  }

  // 設問ごとの「考えた時間」グラフ：横棒で問ごとの時間を見せ、目安（基礎8分・発展10分）の線をひく
  function qtimeTarget(L) { return /hatten/.test(L.level) ? 600 : 480; }
  function qtimeChart(L, times) {
    var tg = qtimeTarget(L), max = Math.max(tg * 1.25, Math.max.apply(null, times.map(function (x) { return x.t; })));
    return '<div class="qtc" role="img" aria-label="設問ごとにかかった時間のグラフ">' + times.map(function (x) {
      var over = x.t > tg, mark = x.st && x.st.graded ? (x.st.pick === x.Q.answer ? "○" : "×") : "";
      return '<div class="qtc-row"><span class="qtc-k">問' + x.Q.kanji + '<small>' + esc(x.Q.kind) + '</small></span>' +
        '<span class="qtc-track"><i class="qtc-bar' + (over ? ' over' : '') + '" style="width:' + Math.max(2, Math.round(x.t / max * 100)) + '%"></i>' +
        '<i class="qtc-line" style="left:' + Math.round(tg / max * 100) + '%" aria-hidden="true"></i></span>' +
        '<span class="qtc-v"><b>' + mmss(x.t) + '</b>' + (mark ? ' <span class="' + (mark === "○" ? "qtc-ok" : "qtc-ng") + '">' + mark + '</span>' : '') + '</span></div>';
    }).join("") + '</div>';
  }
  // このレベルで記録のある設問を、種類ごとに平均した時間（2問以上ある種類だけ、長い順に3つ）
  function qtimeKinds(L) {
    var lv = levelOf(L.level), t = qtimes(), by = {};
    lv.lessons.forEach(function (L2) {
      L2.passage.questions.forEach(function (Q) {
        var x = t[key(L2) + "|" + Q.no];
        if (x && x.used != null) { var b = by[Q.kind] = by[Q.kind] || { s: 0, n: 0 }; b.s += x.used; b.n++; }
      });
    });
    var ks = Object.keys(by).filter(function (k) { return by[k].n >= 2; }).sort(function (a, b) { return by[b].s / by[b].n - by[a].s / by[a].n; });
    if (ks.length < 2) return "";
    return '<p class="small qtc-kinds">これまでの記録で、時間がかかりやすい設問の種類：' + ks.slice(0, 3).map(function (k) {
      return '<b>' + esc(k) + '</b>（平均' + mmss(by[k].s / by[k].n) + '・' + by[k].n + '問）';
    }).join("、") + '</p>';
  }

  // 冬休みテキストの「今日のひとこと」：その日の結果に合わせて、決まった文の中からはげましのことばを1つ出す（同じ日は同じ文）
  var WW = {
    left: ["あと少しで今日の分がおわるよ。のこりも、この調子でいこう。", "ここまでよくがんばったね。のこりを終わらせて、今日のシールをもらおう。"],
    perfect: ["全部正解！ 今日のあなたは、まさに満点の冬休み。", "漢字も語句も長文も、ぜんぶできたね。この力を明日につなげよう。"],
    chobun: ["長文が全問正解！ 根拠を見つける目が、しっかり育っているね。", "長文はばっちり。答えの理由を本文から言えるのは、大きな力だよ。"],
    kanji: ["漢字が満点！ コツコツ覚えたことが、ちゃんと身についているね。", "漢字テストはパーフェクト。この調子で語句も仲間にしよう。"],
    good: ["よくできたね。まちがえたところを解説で見直せば、もっと強くなれるよ。", "いい調子！ ×の種類を確かめておくと、次はもっと点がのびるよ。"],
    tough: ["今日はむずかしかったね。でも、最後までやりきったことがいちばん大事。", "点数より、最後まで取り組んだことがえらい。解説を読んで、明日またチャレンジしよう。"],
    first: "1日目、スタートおめでとう！ 20日間の冬休みテキスト、いっしょに進めていこう。",
    half: "これで折り返し地点！ 半分まで来たあなたなら、最後まで行けるよ。",
    last: "20日間、本当によくがんばりました！ 冬休みにつけた力は、新しい学期でもきっと役に立つよ。"
  };
  function winterWordText(L, st, qOk) {
    var nq = L.passage.questions.length, nk = testItems(L.kanji).length, ng = testItems(L.goku).length;
    var k = st.kanji.graded ? testScore(L, st, "kanji") : null, g = st.goku.graded ? testScore(L, st, "goku") : null;
    var lv = levelOf(L.level), total = lv.lessons.length, pick = function (a) { return a[(L.no - 1) % a.length]; }, t, sub = "";
    if (!dayDone(L)) {
      var rest = [];
      if (!st.kanji.graded) rest.push("漢字テスト"); if (!st.goku.graded) rest.push(goName(L));
      if (L.passage.questions.some(function (Q) { var x = st.q[Q.no]; return !x || !x.graded; })) rest.push("長文");
      t = rest.length === 3 ? "今日の分は、まだこれから。一つずつ進めていこう！" : pick(WW.left); sub = "のこり：" + rest.join("・");
    } else {
      var rate = (k + g + qOk) / (nk + ng + nq);
      if (k === nk && g === ng && qOk === nq) t = pick(WW.perfect);
      else if (qOk === nq) t = pick(WW.chobun);
      else if (k === nk) t = pick(WW.kanji);
      else if (rate >= 0.6) t = pick(WW.good);
      else t = pick(WW.tough);
      if (L.no === 1) sub = WW.first; else if (L.no === Math.ceil(total / 2)) sub = WW.half; else if (L.no === total) sub = WW.last;
      else { var dn = lv.lessons.filter(dayDone).length; sub = "冬休みテキスト " + dn + " / " + total + " 日分 おわったよ。"; }
    }
    return { t: t, sub: sub };
  }
  function winterWord(L, st, qOk) {
    var w = winterWordText(L, st, qOk), t = w.t, sub = w.sub;
    return '<div class="panel ww-box"><span class="ww-icon" aria-hidden="true">⛄</span><div><b class="ww-h">今日のひとこと</b><p class="ww-t">' + esc(t) + '</p>' + (sub ? '<p class="small muted ww-s">' + esc(sub) + '</p>' : '') + '</div></div>';
  }

  // 根拠メモのふり返り：設問ごとに、自分で印をつけた行（根拠メモ）と正しい根拠の行をくらべ、重なった行とずれた行数を出す
  function evMemoCmp(Q, qs) {
    var ev = evidenceLines(Q), evs = Object.keys(ev).map(Number).sort(function (a, b) { return a - b; }), mk = (qs.marks || []).slice().sort(function (a, b) { return a - b; });
    var hit = mk.filter(function (n) { return ev[n]; }), gap = null;
    if (mk.length && !hit.length) mk.forEach(function (n) { evs.forEach(function (e) { var d = Math.abs(n - e); if (gap === null || d < gap) gap = d; }); });
    return { mk: mk, evs: evs, hit: hit, gap: hit.length ? 0 : gap };
  }
  function lnRange(a) {
    if (!a.length) return "―";
    var out = [], s0 = a[0], p = a[0];
    for (var i = 1; i <= a.length; i++) { if (i < a.length && a[i] === p + 1) { p = a[i]; continue; } out.push(s0 === p ? String(s0) : s0 + "〜" + p); if (i < a.length) { s0 = p = a[i]; } }
    return out.join("・") + "行";
  }
  function evMemoReview(L, st) {
    var rows = [], nm = 0, nh = 0;
    L.passage.questions.forEach(function (Q) {
      var qs = st.q[Q.no]; if (!qs || !qs.graded) return;
      var c = evMemoCmp(Q, qs); if (c.mk.length) { nm++; if (c.hit.length) nh++; }
      rows.push('<tr><td>問' + esc(Q.kanji) + '</td><td>' + lnRange(c.mk) + '</td><td>' + lnRange(c.evs) + '</td><td class="' + (c.hit.length ? 'emr-ok' : c.mk.length ? 'emr-ng' : '') + '">' +
        (!c.mk.length ? '印なし' : c.hit.length ? '◎ 重なった' : c.gap + '行ずれ') + '</td></tr>');
    });
    if (!rows.length) return "";
    var msg = !nm ? '本文の行をタップして根拠に印をつけてから答えると、ここで正しい根拠とくらべられます。' : nh === nm ? '印をつけた設問は、すべて根拠と重なりました。根拠を見つける力がついています！' : 'ずれた設問は、正しい根拠の行を本文で読み直して、どこに書いてあったかを確かめよう。';
    return '<div class="panel emr-box"><h3>根拠メモのふり返り</h3><div class="table-wrap"><table class="dl-table emr-table"><thead><tr><th>設問</th><th>自分の印</th><th>正しい根拠</th><th>くらべ</th></tr></thead><tbody>' + rows.join("") + '</tbody></table></div><p class="small muted">' + msg + '</p></div>';
  }
  // 先生・保護者ページ：このレベルの根拠メモのまとめ（印をつけた設問のうち、根拠と重なった割合と、ずれの平均）
  function evMemoLevel(lv) {
    var n = 0, hit = 0, gs = 0, gn = 0, none = 0;
    lv.lessons.forEach(function (L) {
      var st = load(L);
      L.passage.questions.forEach(function (Q) {
        var qs = st.q[Q.no]; if (!qs || !qs.graded) return;
        var c = evMemoCmp(Q, qs); if (!c.mk.length) { none++; return; }
        n++; if (c.hit.length) hit++; else { gs += c.gap; gn++; }
      });
    });
    if (!n && !none) return "";
    return '<section class="panel record emr-lv"><h2>根拠メモ（' + esc(lv.name) + '）</h2>' + (n ?
      '<p>印をつけて答えた設問 <b>' + n + '問</b> のうち、正しい根拠と重なったのは <b>' + hit + '問（' + Math.round(hit / n * 100) + '%）</b>' + (gn ? '、ずれた設問は平均 <b>' + (Math.round(gs / gn * 10) / 10) + '行</b> はなれていました' : '') + '。</p>' : '') +
      (none ? '<p class="small muted">印をつけずに答えた設問：' + none + '問。本文の根拠の行に印をつけてから答えるようにすすめてください。</p>' : '') + '</section>';
  }

  function renderResult(L, st) {
    var P = L.passage;
    var qOk = 0, judged = 0, judgedOk = 0, missed = {};
    P.questions.forEach(function (Q) {
      var qs = st.q[Q.no];
      if (!qs || !qs.graded) return;
      if (qs.pick === Q.answer) qOk++;
      Q.choices.forEach(function (c, ci) {
        var pm = partMarks(qs, ci, c.parts.length);
        pm.forEach(function (m, pi) {
          if (!m) return;
          judged++;
          var truth = (c.ok || pi !== c.bad) ? 1 : 2;
          if (m === truth) judgedOk++;
        });
        if (!c.ok && pm[c.bad] !== 2) missed[c.type] = (missed[c.type] || 0) + 1;
      });
    });
    var h = '<h2>今日の結果</h2><div class="scores">' +
      '<div>漢字テスト<b>' + (st.kanji.graded ? testScore(L, st, "kanji") : "―") + '</b>/ ' + testItems(L.kanji).length + '</div>' +
      '<div>' + esc(goName(L)) + '<b>' + (st.goku.graded ? testScore(L, st, "goku") : "―") + '</b>/ ' + testItems(L.goku).length + '</div>' +
      '<div>長文（選択問題）<b>' + qOk + '</b>/ ' + P.questions.length + '</div>' +
      '<div>○×の判断の正確さ<b>' + (judged ? Math.round(judgedOk / judged * 100) + "%" : "―") + '</b>' + (judged ? judgedOk + " / " + judged + " か所" : "区切りに○×をつけよう") + '</div>' +
      '</div>';
    if (L.winter) h += winterWord(L, st, qOk);
    h += threeLines(L, st, missed);
    h += preReview(L, st);
    h += evMemoReview(L, st);
    h += yosoReview(L);
    h += rmPanel(L, st);
    var taR = taAll()[key(L)];
    if (taR && taR.end) h += taDone(L, taR);
    var keys = Object.keys(missed);
    h += '<div class="panel" style="margin-top:14px"><h3>見落としやすい×の種類</h3>';
    if (keys.length) {
      h += '<ul>' + keys.map(function (k) { return '<li><b>' + k + '　' + esc(TYPE[k].name) + '</b>（' + missed[k] + 'か所）<br><span class="muted">' + esc(TYPE[k].hint) + '</span></li>'; }).join("") + '</ul>';
    } else {
      h += '<p class="muted">答え合わせした問題では、見落としはありませんでした。</p>';
    }
    var times = P.questions.map(function (Q) { return { Q: Q, t: qtimeUsed(L, Q.no), st: st.q[Q.no] }; }).filter(function (x) { return x.t != null; });
    if (times.length) {
      var sum = 0;
      h += '</div><div class="panel"><h3>設問ごとにかかった時間</h3>' + qtimeChart(L, times);
      times.forEach(function (x) { sum += x.t; });
      h += '<p class="muted small">合計 ' + mmss(sum) + '。1問あたりの目安は、基礎で8分、発展で10分です（グラフの線）。長くかかった問題は、根拠さがしのステップを見直そう。</p>' + qtimeKinds(L);
    }
    h += '</div>' + ondokuCard(L) + '<div class="panel"><h3>プリントで復習</h3><div class="btn-row">' + pdfButtons(L) + '</div></div>' +
      '<div class="btn-row">' + (P.questions.some(function (Q) { return st.q[Q.no]; }) ? '<button class="btn" data-act="reset-chobun">長文をもう一度最初から解く</button>' : '') +
      '<button class="btn" data-act="reset-lesson">この回を最初からやり直す</button></div>' +
      '<p class="muted small">「長文をもう一度最初から解く」は、長文の答え・印・区切り・時間だけを消します（漢字・語句の結果やメモはそのまま）。</p>';
    h += '<p class="small"><a href="#/puzzle/' + L.level + '/' + L.no + '">🧩 段落の並べかえパズル</a>' + (puzzleBest(L) ? '（ベスト：' + puzzleBest(L) + '）' : '') +
      (findConj(L).length ? '　<a href="#/conj/' + L.level + '/' + L.no + '">🔗 接続語さがし</a>' : '') + '</p>';
    if (levelOf(L.level).unit) h += renderFurikaeri(L);
    return h + renderTypeStats(levelOf(L.level), "×の種類の苦手分析（" + L.levelName + "・これまでの全回）");
  }

  // ------------------------------------------------------------ 先生・保護者の方へ

  function dl(file, name, label, cls) {
    return '<a class="' + (cls || "btn small") + '" href="' + esc(file) + '" download="' + esc(name) + '">' + label + '</a>';
  }

  function lessonRecord(L) {
    var st = load(L), P = L.passage, cells = [];
    cells.push(st.kanji.graded ? testScore(L, st, "kanji") + " / " + testItems(L.kanji).length : "―");
    cells.push(st.goku.graded ? testScore(L, st, "goku") + " / " + testItems(L.goku).length : "―");
    var done = 0, ok = 0;
    P.questions.forEach(function (q) {
      var qs = st.q[q.no];
      if (qs && qs.graded) { done++; if (qs.pick === q.answer) ok++; }
    });
    cells.push(done ? ok + " / " + done + (done < P.questions.length ? "（" + P.questions.length + "問中）" : "") : "―");
    var tm = timers(), tk = tm[timerId(L, "kanji")], tg = tm[timerId(L, "goku")];
    var t1 = tk && tk.used != null ? mmss(tk.used) : "―", t2 = tg && tg.used != null ? mmss(tg.used) : "―";
    cells.push(t1 === "―" && t2 === "―" ? "―" : t1 + "／" + t2);
    return { cells: cells, started: st.kanji.graded || st.goku.graded || done > 0 };
  }

  // 保護者向け：この7日間の学習レポート（全レベル）。LINE・メールに貼れる文章にしてコピー
  function weekReportText() {
    var t = new Date(), from = new Date(); from.setDate(from.getDate() - 6);
    var f = ymd(from), to = ymd(t), pf = new Date(from); pf.setDate(pf.getDate() - 7);
    var pfs = ymd(pf), days = studyDays(), times = studyTimes(), nd = 0, sec = 0;
    var d = new Date(from);
    for (var i = 0; i < 7; i++) { var k = ymd(d); if (days[k]) nd++; sec += times[k] || 0; d.setDate(d.getDate() + 1); }
    var log; try { log = JSON.parse(localStorage.getItem("kokugo:v2:log")) || []; } catch (e) { log = []; }
    function sum(from_, to_, k) { var ok = 0, n = 0, c = 0; log.forEach(function (x) { if (x.d >= from_ && x.d <= to_ && x.k === k) { ok += x.ok; n += x.n; c++; } }); return { ok: ok, n: n, c: c }; }
    var kj = sum(f, to, "漢字"), gk = sum(f, to, "語句"), cb = sum(f, to, "長文"), cbPrev = sum(pfs, ymd(new Date(from.getTime() - 86400000)), "長文"), qz = sum(f, to, "クイズ"), nao = sum(f, to, "直し");
    var pm = pmDays(), np = 0; Object.keys(pm).forEach(function (k) { if (k >= f && k <= to) Object.keys(pm[k]).forEach(function (p) { np += pm[k][p]; }); });
    var pct = function (x) { return Math.round(x.ok / x.n * 100) + "%"; };
    var md = function (s2) { var m = s2.split("-"); return +m[1] + "/" + +m[2]; };
    var name = curProfile().name, L = [];
    L.push("【国語の学習レポート】" + md(f) + "〜" + md(to) + (name ? "（" + name + "）" : ""));
    L.push("・学習した日：" + nd + "日／7日" + (sec >= 60 ? "（学習時間 " + minutesLabel(sec) + "）" : "") + "　れんぞく " + streak(days) + "日");
    var tests = [];
    if (kj.n) tests.push("漢字 " + pct(kj) + "（" + kj.c + "回）");
    if (gk.n) tests.push("語句 " + pct(gk) + "（" + gk.c + "回）");
    if (cb.n) tests.push("長文 " + cb.ok + "/" + cb.n + "問正解");
    L.push("・答え合わせ：" + (tests.length ? tests.join("、") : "なし"));
    if (np || qz.c || nao.n) L.push("・練習：" + (np ? "練習メニュー " + np + "回" : "") + (np && (qz.c || nao.n) ? "、" : "") + (qz.c ? "クイズ・ドリル " + qz.c + "回" : "") + (qz.c && nao.n ? "、" : "") + (nao.n ? "まちがい直し " + nao.n + "問" : ""));
    var good = [], next = [];
    if (nd >= 5) good.push("ほぼ毎日取り組めました");
    if (cb.n >= 3 && cbPrev.n >= 3 && cb.ok / cb.n > cbPrev.ok / cbPrev.n + 0.05) good.push("長文の正答率が先週より上がりました");
    if (kj.n && kj.ok / kj.n >= 0.9) good.push("漢字がよくできています");
    if (!nd) next.push("まずは1日1回、アプリを開くところから");
    else if (nd < 3) next.push("学習する日をもう1〜2日ふやせるとよいです");
    if (kj.n && kj.ok / kj.n < 0.7) next.push("まちがえた漢字の書き直しを");
    if (cb.n >= 3 && cb.ok / cb.n < 0.5) next.push("長文は根拠の行を見つけてから選ぶ練習を");
    if (good.length) L.push("・よかったこと：" + good.join("。") + "。");
    if (next.length) L.push("・次のめあて：" + next.join("。") + "。");
    return L.join("\n");
  }
  function weekReport() {
    var txt = weekReportText();
    return '<section class="panel wr-box"><h2>📨 この7日間の学習レポート</h2><p class="muted small">この端末の記録（全レベル）から自動で作ります。LINEやメール、連絡帳にそのまま貼れます。</p>' +
      '<pre class="wr-text">' + esc(txt) + '</pre><div class="btn-row"><button class="btn primary small" data-act="tl-copy" data-text="' + esc(txt) + '">レポートをコピー</button></div></section>';
  }

  // 保護者用：1週間のふり返りカード（月〜日）。学習した日・時間・よくできた回・気をつける×の種類を1枚にして印刷する
  var wcWeek = 0;
  function weekCard() {
    var w = weekRange(), mon = new Date(w.mon); mon.setDate(mon.getDate() + wcWeek * 7);
    var ds = [], wd = ["月", "火", "水", "木", "金", "土", "日"], days = studyDays(), tm = studyTimes(), nd = 0, sec = 0;
    for (var i = 0; i < 7; i++) { var d = new Date(mon); d.setDate(mon.getDate() + i); ds.push(d); }
    var from = ymd(ds[0]), to = ymd(ds[6]);
    var cells = ds.map(function (d, i) {
      var k = ymd(d), on = !!days[k] || (tm[k] || 0) >= 60, m = Math.round((tm[k] || 0) / 60);
      if (on) nd++; sec += tm[k] || 0;
      return '<div class="wc-day' + (on ? ' on' : '') + '"><span>' + wd[i] + '<small>' + (d.getMonth() + 1) + '/' + d.getDate() + '</small></span><b>' + (on ? '◎' : '') + '</b><small>' + (m ? m + '分' : '') + '</small></div>';
    }).join("");
    var log; try { log = JSON.parse(localStorage.getItem("kokugo:v2:log")) || []; } catch (e) { log = []; }
    var wk = log.filter(function (x) { return x.d >= from && x.d <= to && x.no && x.n && /^(漢字|語句|長文)$/.test(x.k); });
    var best = wk.slice().sort(function (a, b) { return b.ok / b.n - a.ok / a.n || b.n - a.n; }).filter(function (x) { return x.ok / x.n >= 0.7; }).slice(0, 3);
    var fell = {}, seen = {};
    wk.forEach(function (x) {
      if (x.k !== "長文" || seen[x.lv + "|" + x.no]) return;
      seen[x.lv + "|" + x.no] = 1;
      var L = lessonOf(x.lv, x.no); if (!L) return;
      var st = load(L);
      L.passage.questions.forEach(function (Q) { var q = st.q[Q.no]; if (q && q.graded) Q.choices.forEach(function (c) { if (!c.ok && q.pick === c.kana) fell[c.type] = (fell[c.type] || 0) + 1; }); });
    });
    var fk = Object.keys(fell).sort(function (a, b) { return fell[b] - fell[a]; }).slice(0, 2);
    var md = function (d) { return (d.getMonth() + 1) + "/" + d.getDate(); }, name = curProfile().name;
    var lvName = function (k) { var l = D.levels.filter(function (x) { return x.key === k; })[0]; return l ? l.name : ""; };
    var sheet = '<div class="wc-sheet"><h3 class="wc-title">国語　1週間のふり返りカード<span>' + md(ds[0]) + '〜' + md(ds[6]) + (name ? '　' + esc(name) : '') + '</span></h3>' +
      '<div class="wc-days">' + cells + '</div>' +
      '<p class="wc-sum">学習した日 <b>' + nd + '</b> 日／7日　学習時間 <b>' + (sec >= 60 ? minutesLabel(sec) : '―') + '</b></p>' +
      '<div class="wc-grid"><div class="wc-cell"><h4>よくできた回</h4>' + (best.length ? '<ul>' + best.map(function (x) {
        var L = lessonOf(x.lv, x.no);
        return '<li>' + esc(lvName(x.lv)) + ' ' + esc(L ? noLabel(L) : "第" + x.no + "回") + ' ' + esc(x.k) + '　<b>' + x.ok + '/' + x.n + '</b></li>';
      }).join("") + '</ul>' : '<p class="muted small">この週の答え合わせの記録はまだありません。</p>') + '</div>' +
      '<div class="wc-cell"><h4>気をつける×の種類</h4>' + (fk.length ? '<ul>' + fk.map(function (k) {
        return '<li><b>' + k + ' ' + esc(TYPE[k].name) + '</b>（' + fell[k] + '回）<br><small>' + esc(TYPE[k].hint) + '</small></li>';
      }).join("") + '</ul>' : '<p class="muted small">この週の長文で、選んでしまった×はありませんでした。</p>') + '</div></div>' +
      '<div class="wc-write"><h4>自分のふり返り（がんばったこと・来週のめあて）</h4><div class="wc-lines"><i></i><i></i><i></i></div></div>' +
      '<div class="wc-write"><h4>おうちの人から</h4><div class="wc-lines two"><i></i><i></i></div><span class="wc-sign">サイン</span></div></div>';
    return '<section class="panel wc-box"><h2>🗓 1週間のふり返りカード</h2><p class="muted small">この端末の記録から、月曜〜日曜の1週間をカード1枚にまとめます。印刷して、お子さんのふり返りとおうちの方のひとことを書きこめます。</p>' +
      '<div class="btn-row gb-week"><button class="btn small" data-act="wc-week" data-d="-1">← 前の週</button><b>' + md(ds[0]) + '〜' + md(ds[6]) + (wcWeek === 0 ? '（今週）' : '') + '</b>' +
      (wcWeek < 0 ? '<button class="btn small" data-act="wc-week" data-d="1">次の週 →</button>' : '') + '</div>' + sheet +
      '<div class="btn-row"><button class="btn" data-act="wc-print">カードを印刷する</button></div></section>';
  }

  function renderTeachers(lv) {
    try { localStorage.setItem("kokugo:level", lv.key); } catch (e) { /* 保存できなくても続ける */ }
    var D2 = lv.downloads;
    var h = '<section class="hero"><h1>先生・保護者の方へ</h1>' +
      '<p class="muted">アプリで使っている問題は、すべて印刷用のPDF（A4横・縦書き）でダウンロードできます。' +
      '授業での配布や、ご家庭での学習・復習にお使いください。</p></section>' +
      '<div class="how">' +
      '<div><b>先生の方へ</b>授業プリントは1回90分の流れで作ってあります。「生徒用」を配り、「解答つき」は後ろの解答・解説を答え合わせに使えます。</div>' +
      '<div><b>保護者の方へ</b>お子さんはアプリで解き、まちがえた所をプリントで復習するのがおすすめです。下の「学習の記録」で、この端末での点数を確認できます。</div>' +
      '<div><b>消去法の考え方</b>長文の選択問題は「傍線部の前後10行から根拠をさがす → 選択肢を区切る → ×を消す」の手順です。解答には、どこが×かと×の種類（A〜F）を示してあります。</div>' +
      '</div><nav class="level-tabs" aria-label="レベル">' +
      D.levels.map(function (x) {
        return '<a href="#/teachers/' + x.key + '" class="' + (x.key === lv.key ? "on" : "") + '"' + (x.key === lv.key ? ' aria-current="page"' : '') + '>' +
          '<b>' + esc(x.name) + '</b><span>' + esc(x.desc) + '</span></a>';
      }).join("") + '</nav>';

    // 授業プリント
    if (D2.book) {
      h += '<section class="panel"><h2>冬休みテキスト（' + esc(lv.name) + '・冊子）</h2>' +
        '<p class="muted">表紙・使い方・学習計画表（チェック表）・全' + lv.lessons.length + '日分・まちがい直しノートを1冊にまとめた問題編と、全日の解答・解説をまとめた解答編です。</p>' +
        '<div class="btn-row">' + dl(D2.book.student.file, D2.book.student.download, "問題編（冊子）をダウンロード", "btn primary") +
        dl(D2.book.answers.file, D2.book.answers.download, "解答編をダウンロード", "btn") + '</div></section>';
    }
    h += '<section class="panel"><h2>' + (lv.unit === '日' ? '1日分ずつのプリント' : '授業プリント') + '（' + esc(lv.name) + '・全' + lv.lessons.length + (lv.unit || '回') + '）</h2>' +
      '<div class="btn-row" style="margin-bottom:10px">' +
      dl(D2.zip.student.file, D2.zip.student.download, "まとめてダウンロード（生徒用 ZIP）", "btn primary") +
      dl(D2.zip.full.file, D2.zip.full.download, "まとめてダウンロード（解答つき ZIP）", "btn") + '</div>' +
      renderRangeDl(lv) +
      '<div class="table-wrap"><table class="dl-table"><thead><tr><th>' + (lv.unit || '回') + '</th><th>長文</th><th>語句テスト</th><th>PDF</th></tr></thead><tbody>';
    lv.lessons.forEach(function (L) {
      h += '<tr><td>' + noLabel(L) + '</td><td>' + esc(L.passage.kind) + '「' + esc(L.passage.title) + '」' +
        (L.passage.questions.length > 3 ? '<br><small>選択問題' + L.passage.questions.length + '問</small>' : '') + '</td>' +
        '<td>' + esc(L.goku_name) + '</td><td class="dl-cell">' +
        dl(L.pdf.student, L.download.student, "生徒用") + dl(L.pdf.full, L.download.full, "解答つき") + '</td></tr>';
    });
    h += '</tbody></table></div></section>';

    // 暗記ドリル
    if (D2.anki.length) h += '<section class="panel"><h2>暗記ドリル（' + esc(lv.name) + '）</h2>' +
      '<p class="muted">分野ごとに「暗記シート（答えは朱色・赤シート対応）→ テスト3回分（各回に解答つき）」の順です。</p><div class="dl-grid">';
    D2.anki.forEach(function (a) { h += dl(a.file, a.download, esc(a.name), "btn"); });
    if (D2.anki.length) h += '</div></section>';

    // 長文読解
    h += '<section class="panel"><h2>長文読解（' + esc(lv.name) + '・1題ずつ）</h2>' +
      '<p class="muted">解き方ガイド・本文・消去法ワークシート・解答解説・根拠に網かけした解答用本文が1つのPDFに入っています。</p>' +
      '<div class="table-wrap"><table class="dl-table"><thead><tr><th>番号</th><th>長文</th><th>問題数</th><th>PDF</th></tr></thead><tbody>';
    D2.chobun.forEach(function (c) {
      h += '<tr><td>' + esc(c.id) + '</td><td>' + esc(c.kind) + '「' + esc(c.title) + '」</td><td>' + c.questions + '問</td>' +
        '<td class="dl-cell">' + dl(c.file, c.download, "ダウンロード") + '</td></tr>';
    });
    h += '</tbody></table></div></section>';

    h += voiceHints(lv);
    h += weekReport();
    h += weekCard();
    h += distTable(lv);
    h += goalList(lv);
    h += answerKey(lv);
    h += diaryList();
    h += pmMemoPanel();
    // 学習の記録
    var rows = lv.lessons.map(function (L) { return { L: L, r: lessonRecord(L) }; }).filter(function (x) { return x.r.started; });
    h += '<section class="panel record"><h2>学習の記録（この端末・' + esc(lv.name) + '）</h2>';
    if (rows.length) {
      h += '<div class="table-wrap"><table class="dl-table"><thead><tr><th>' + (lv.unit || '回') + '</th><th>漢字</th><th>語句</th><th>長文（正解 / 答え合わせ済み）</th><th>かかった時間<br><small>漢字／語句</small></th><th></th></tr></thead><tbody>';
      rows.forEach(function (x) {
        h += '<tr><td>' + noLabel(x.L) + '</td><td>' + x.r.cells.join("</td><td>") + '</td>' +
          '<td><a class="btn small" href="' + path(x.L, "result") + '">結果を見る</a></td></tr>';
      });
      h += '</tbody></table></div><div class="btn-row" style="margin-top:10px"><button class="btn" data-act="print">この記録を印刷する</button></div>';
    } else {
      h += '<p class="muted">この端末では、' + esc(lv.name) + 'の学習の記録はまだありません。アプリで答え合わせをすると、ここに点数が表示されます。</p>';
    }
    h += '<p class="muted" style="margin-top:8px">記録は、このブラウザの中だけに保存されています。別の端末やブラウザの記録は表示されません。</p></section>';
    h += renderWeekly(lv);
    h += renderMonthly();
    h += hourChart();
    h += redoTeacher(lv);
    h += evMemoLevel(lv);
    h += yosoTeacher(lv);
    h += cardFieldChart(lv);
    h += renderSpeedHistory(lv);
    h += kindMonthly(lv);
    h += kanjiFixSheet(lv);
    h += renderPlanMaker(lv);
    h += renderAnswerSheet(lv);
    h += renderWeekQ(lv);
    h += '<div class="graph-print-head" aria-hidden="true"><h1>学習のようす（' + esc(lv.name) + '）</h1><p>' +
      (curProfile().name ? esc(curProfile().name) + '　' : '') + '作成日 ' + ymd(new Date()) + '　国語演習</p></div>';
    h += renderTrend(lv);
    h += renderTypeStats(lv, "×の種類の苦手分析（この端末・" + lv.name + "）");
    h += renderGokuStats(lv);
    h += '<div class="btn-row graph-print-btn"><button class="btn" data-act="graph-print">グラフを1枚に印刷する（保護者用）</button>' +
      '<span class="muted small">点数の推移と×の種類の分析を、A4・1枚にまとめて印刷します。</span></div>';
    h += '<a class="teacher-banner" href="#/class/' + lv.key + '"><b>クラスの記録をまとめて見る（先生用）</b>' +
      '<span>生徒が「記録をファイルに保存」したファイルを何人分でも読みこんで、点数と苦手な×の種類を一覧で比べられます。</span></a>';
    h += '<section class="panel"><h2>記録の書き出し・読みこみ</h2>' +
      '<p class="muted">この端末の学習の記録（全レベル・全回の答え、まちがい直し、学習カレンダー）を1つのファイルに保存できます。' +
      '別の端末でそのファイルを読みこむと、続きから学習できます。読みこむと、その端末の記録は置きかわります。</p>' +
      '<div class="btn-row"><button class="btn primary" data-act="export">記録をファイルに保存</button>' +
      '<label class="btn file-btn">ファイルから読みこむ<input type="file" accept=".json,application/json" data-act="import" hidden></label></div>' +
      renderBackupStatus() +
      '<h3>文字にして送る（メール・メッセージ用）</h3>' +
      '<p class="muted small">ファイルを送れないときは、記録を1行の文字（「KOKUGO」で始まる）にしてコピーし、メールやメッセージに貼りつけて送れます。受け取った人は下の「文字から読みこむ」や、先生用の「クラスの記録」に貼りつけます。</p>' +
      '<div class="wa-row"><input type="text" data-rc="name" aria-label="名前（先生に送るとき）" placeholder="名前（先生に送るとき・なくてもよい）" maxlength="20"></div>' +
      '<div class="btn-row"><button class="btn" data-act="code-make">記録を文字にしてコピー</button></div>' +
      '<textarea class="rec-code" data-rc="out" readonly rows="3" aria-label="記録の文字" hidden></textarea>' +
      '<h3>文字から読みこむ</h3>' +
      '<textarea class="rec-code" data-rc="in" rows="3" aria-label="記録の文字を貼りつける" placeholder="KOKUGO… で始まる文字を貼りつけ"></textarea>' +
      '<div class="btn-row"><button class="btn" data-act="code-load">この端末に読みこむ</button></div></section>';
    return h + '<div class="pager"><a class="btn" href="#/level/' + lv.key + '">← 学習の一覧へ</a></div>';
  }

  // ------------------------------------------------------------ まちがい直し

  // 答え合わせ済みのテストでまちがえた漢字・語句と、まちがえた長文の設問を集める。
  // 直しで正解した問題は「克服」として記録し、リストから外す。
  function reviewKey(lv) { return "kokugo:v2:review:" + lv.key; }

  function loadReview(lv) {
    try { return JSON.parse(localStorage.getItem(reviewKey(lv))) || { done: {}, ans: {} }; } catch (e) { return { done: {}, ans: {} }; }
  }

  function saveReview(lv, R) {
    try { localStorage.setItem(reviewKey(lv), JSON.stringify(R)); } catch (e) { /* 保存できなくても続ける */ }
  }

  function mistakes(lv) {
    var items = [], qs = [];
    lv.lessons.forEach(function (L) {
      var st = load(L);
      ["kanji", "goku"].forEach(function (kind) {
        var s = st[kind];
        if (!s.graded) return;
        var i = -1;
        L[kind].sections.forEach(function (sec) {
          sec.items.forEach(function (it) {
            i++;
            if (s.over[i] || isRight(it, s.ans[i])) return;
            items.push({ id: L.no + ":" + kind + ":" + i, L: L, kind: kind, sec: sec, it: it, was: s.ans[i] || "" });
          });
        });
      });
      L.passage.questions.forEach(function (q) {
        var x = st.q[q.no];
        if (x && x.graded && x.pick !== q.answer) qs.push({ L: L, q: q, pick: x.pick });
      });
    });
    return { items: items, qs: qs };
  }

  function reviewBanner(lv) {
    var M = mistakes(lv), R = loadReview(lv);
    var left = M.items.filter(function (x) { return !R.done[x.id]; }).length + M.qs.length;
    if (!left) return "";
    return '<a class="teacher-banner review-banner" href="#/review/' + lv.key + '"><b>まちがい直し（' + esc(lv.name) + '・' + left + '問）</b>' +
      '<span>これまでにまちがえた漢字・語句・長文の問題を、まとめてもう一度解けます。</span></a>';
  }

  function renderReview(lv) {
    var M = mistakes(lv), R = loadReview(lv);
    var todo = M.items.filter(function (x) { return !R.done[x.id]; });
    var fixed = M.items.length - todo.length;
    var h = '<section class="hero"><h1>まちがい直し（' + esc(lv.name) + '）</h1>' +
      '<p class="muted">答え合わせでまちがえた問題を集めました。もう一度答えて「答え合わせ」を押すと、正解した問題はリストから消えます（克服）。</p></section>';
    h += '<section class="panel"><h2>漢字・語句（のこり' + todo.length + '問' + (fixed ? '・克服' + fixed + '問' : '') + '）</h2>';
    if (!todo.length) {
      h += '<p class="muted">直す問題はありません。' + (M.items.length ? 'まちがえた問題はすべて克服しました。' : '各回の漢字・語句テストで答え合わせをすると、まちがえた問題がここに集まります。') + '</p>';
    } else {
      h += '<div class="qlist">';
      todo.forEach(function (x, n) {
        var a = R.ans[x.id] || "", graded = R.graded && R.graded[x.id];
        var ok = graded && isRight(x.it, a);
        h += '<div class="qitem' + (graded ? (ok ? " ok" : " ng") : "") + '"><span class="no">' + (n + 1) + '</span>' +
          '<div class="text">' + segHTML(x.it.q) + '</div>' +
          '<div class="mean"><span class="lv-chip">' + esc(noLabel(x.L)) + '</span>' + esc(x.sec.name) + '　' + esc(x.sec.inst) +
          (x.it.mean ? '<br>意味：' + esc(x.it.mean) : '') + '</div>' +
          '<div class="ans"><input type="text" autocomplete="off" aria-label="(' + (n + 1) + ')の答え" data-act="rans" data-id="' + esc(x.id) + '" value="' + esc(a) + '"' + (graded ? " disabled" : "") + '>' +
          (graded ? (ok ? '<span class="mark-ok">○</span>' : '<span class="mark-ng">×</span><span class="correct">' + esc(x.it.a) + '</span>') : '') +
          '<span class="muted small">前の答え：' + esc(x.was || "（空らん）") + '</span>' + (x.kind === "kanji" ? kanjiMemoHTML(x.it.a) : '') + '</div></div>';
      });
      h += '</div><div class="score-line"><button class="btn primary" data-act="rgrade">答え合わせ</button>' +
        '<button class="btn" data-act="rclear">次へ（正解した問題を外し、まちがえた問題をもう一度）</button></div>';
    }
    h += '</section>';
    if (todo.length) {
      h += '<div class="btn-row" style="margin:-4px 0 14px"><button class="btn" data-act="rprint">まちがい直しプリントを印刷する</button></div>';
      // 印刷用（画面には出さない）：問題と、最後に解答
      h += '<section class="review-print" aria-hidden="true"><h1>まちがい直しプリント（' + esc(lv.name) + '）</h1>' +
        '<p class="rp-sub">' + ymd(new Date()) + '　' + todo.length + '問　名前（　　　　　　　　）</p><ol class="rp-list">';
      todo.forEach(function (x) {
        h += '<li><span class="rp-q">' + segHTML(x.it.q) + '</span>' + (x.it.mean ? '<span class="rp-mean">' + esc(x.it.mean) + '</span>' : '') +
          '<span class="rp-from">' + esc(noLabel(x.L)) + '・' + esc(x.sec.name) + '</span><span class="rp-box"></span></li>';
      });
      h += '</ol><h2 class="rp-ans-h">解答</h2><ol class="rp-ans">';
      todo.forEach(function (x) { h += '<li>' + esc(x.it.a) + '</li>'; });
      h += '</ol></section>';
    }
    h += '<section class="panel"><h2>長文（' + M.qs.length + '問）</h2>';
    if (!M.qs.length) {
      h += '<p class="muted">まちがえた長文の設問はありません。</p>';
    } else {
      var dl = drillPool(lv).length;
      h += (dl ? '<div class="btn-row" style="margin-bottom:10px"><a class="btn primary" href="#/drill/' + lv.key + '">設問ドリルで解き直す（' + dl + '問）</a></div>' : '') +
        '<p class="muted">解説で「どこが×か」と根拠の行を確かめてから、「やり直す」でもう一度解こう。正解するとリストから消えます。</p><div class="table-wrap"><table class="dl-table"><thead><tr><th>回</th><th>長文</th><th>問</th><th>自分の答え → 正解</th><th></th></tr></thead><tbody>';
      M.qs.forEach(function (x) {
        h += '<tr><td>' + esc(noLabel(x.L)) + '</td><td>' + esc(x.L.passage.kind) + '「' + esc(x.L.passage.title) + '」</td><td>問' + x.q.kanji + '（' + esc(x.q.kind) + '）</td>' +
          '<td>' + esc(x.pick) + ' → ' + esc(x.q.answer) + '</td><td><a class="btn small" href="' + path(x.L, "q" + x.q.no) + '">解説・やり直す</a></td></tr>';
      });
      h += '</tbody></table></div>';
    }
    h += '</section>';
    return h + '<div class="pager"><a class="btn" href="#/level/' + lv.key + '">← 学習の一覧へ</a></div>';
  }

  // ------------------------------------------------------------ 設問ドリル（まちがえた長文の設問だけをくり返す）

  // kokugo:v2:drill:<レベル> に { done: { "回:問": 日付 } } で保存。正解した設問は「克服」として外れる
  function drillKey(lv) { return "kokugo:v2:drill:" + lv.key; }
  function loadDrill(lv) {
    try { var d = JSON.parse(localStorage.getItem(drillKey(lv))); if (d && d.done) return d; } catch (e) { /* 続ける */ }
    return { done: {} };
  }
  function saveDrill(lv, d) { try { localStorage.setItem(drillKey(lv), JSON.stringify(d)); } catch (e) { /* 続ける */ } }
  function drillId(x) { return x.L.no + ":" + x.q.no; }
  function drillPool(lv) {
    var D0 = loadDrill(lv);
    return mistakes(lv).qs.filter(function (x) { return !D0.done[drillId(x)]; });
  }

  // 画面を開いている間の状態：何問目か・選んだ答え・この回の成績
  var drillState = { lv: null, pos: 0, pick: null, ok: 0, n: 0 };

  function renderDrill(lv) {
    if (drillState.lv !== lv.key) drillState = { lv: lv.key, pos: 0, pick: null, ok: 0, n: 0, ids: null };
    var pool = drillPool(lv), D0 = loadDrill(lv), fixed = Object.keys(D0.done).length;
    // 一巡する間は、始めたときの並びを使う（克服した設問はとばす）
    if (!drillState.ids) drillState.ids = pool.map(drillId);
    var h = '<section class="hero"><h1>設問ドリル（' + esc(lv.name) + '）</h1>' +
      '<p class="muted">まちがえた長文の設問だけを、傍線部の前後10行といっしょに出します。根拠をさがして答えよう。正解した設問は「克服」としてドリルから外れます。</p></section>';
    var byId = {};
    pool.forEach(function (x) { byId[drillId(x)] = x; });
    if (drillState.pick) mistakes(lv).qs.forEach(function (y) { if (drillId(y) === drillState.ids[drillState.pos]) byId[drillId(y)] = y; });
    var x = null;
    while (drillState.pos < drillState.ids.length && !(x = byId[drillState.ids[drillState.pos]])) drillState.pos++;
    var back = '<div class="pager"><a class="btn" href="#/review/' + lv.key + '">← まちがい直しへ</a></div>';
    if (!x) {
      h += '<section class="panel"><h2>' + (drillState.n ? 'ひとまわり終わりました' : 'ドリルの設問はありません') + '</h2>';
      if (drillState.n) h += '<p class="score-big">' + drillState.ok + ' / ' + drillState.n + '</p>';
      h += '<p class="muted">' + (pool.length ? 'まだ克服していない設問が' + pool.length + '問あります。もう一度ひとまわりしよう。' :
        (fixed ? 'まちがえた設問はすべて克服しました（' + fixed + '問）。' : '長文の設問で答え合わせをしてまちがえると、ここに集まります。')) + '</p>';
      if (pool.length) h += '<div class="btn-row"><button class="btn primary" data-act="drill-again">もう一度ひとまわりする</button></div>';
      return h + '</section>' + back;
    }
    var L = x.L, Q = x.q, P = L.passage, picked = drillState.pick, left = drillState.ids.length - drillState.pos;
    var excerpt = { kind: P.kind, title: P.title, lines: P.lines.slice(Q.window[0] - 1, Q.window[1]) };
    h += '<p class="muted small drill-meta">のこり' + left + '問' + (fixed ? '・克服' + fixed + '問' : '') +
      (drillState.n ? '・この回 ' + drillState.ok + '/' + drillState.n + '問正解' : '') + '</p>';
    h += renderPassage(excerpt, { offset: Q.window[0] - 1, active: Q.no, noTap: true,
      evidence: picked ? Q.evidence.map(function (e) { return e.tag; }) : [],
      note: noLabel(L) + '・' + Q.window[0] + '〜' + Q.window[1] + '行目（傍線部の前後10行）' });
    h += '<div class="panel ws"><h2>' + esc(noLabel(L)) + '　問' + Q.kanji + '　' + esc(Q.kind) + '</h2><p>' + esc(Q.prompt) + '</p>' +
      '<p class="muted small">前の答え：' + esc(x.pick) + '</p><div class="drill-choices">';
    Q.choices.forEach(function (c) {
      var cls = "drill-choice";
      if (picked) cls += c.ok ? " right" : picked === c.kana ? " wrong" : "";
      h += '<button class="' + cls + '" data-act="drill-pick" data-k="' + c.kana + '"' + (picked ? " disabled" : "") + '><b>' + c.kana + '</b>' + esc(c.parts.join("")) +
        (picked ? '<span class="why">' + (c.ok ? '○ 正解　' : '× ' + (c.type ? esc(c.type + " " + TYPE[c.type].name) + '　' : '')) + esc(c.why) + '</span>' : '') + '</button>';
    });
    h += '</div>';
    if (!picked) {
      h += '<p class="muted small key-hint">キーボードの 1〜4 でも選べます</p>';
    } else {
      var right = picked === Q.answer;
      h += '<div class="msg ' + (right ? 'ok' : 'ng') + '">' + (right ? '正解！ この設問は克服しました。' : 'ざんねん。正解は ' + Q.answer + ' です。根拠（本文の色のついた部分）を読み直そう。') + '</div>' +
        '<div class="msg hint">根拠：' + Q.evidence.map(function (e) { return lineLabel(e.s, e.e) + '「' + esc(e.text) + '」'; }).join('　') + '</div>' +
        '<div class="btn-row"><button class="btn primary" data-act="drill-next">次の設問へ</button>' +
        '<a class="btn" href="' + path(L, "q" + Q.no) + '">くわしい解説を開く</a></div>';
    }
    return h + '</div>' + back;
  }

  function drillClick(el, rr) {
    var lv = levelOf(rr.level), act = el.dataset.act;
    if (act === "drill-pick") {
      if (drillState.pick) return true;
      var x = null, id = drillState.ids[drillState.pos];
      drillPool(lv).forEach(function (y) { if (drillId(y) === id) x = y; });
      if (!x) return true;
      drillState.pick = el.dataset.k;
      var right = drillState.pick === x.q.answer;
      drillState.n++; if (right) drillState.ok++;
      markStudied();
      logGrade({ lv: lv.key, no: 0, k: "直し", ok: right ? 1 : 0, n: 1 });
      render();
      if (right) {   // 解説を見せてから外す
        var D0 = loadDrill(lv); D0.done[id] = ymd(new Date()); saveDrill(lv, D0);
      }
      return true;
    }
    if (act === "drill-next") {
      drillState.pos++; drillState.pick = null; render(); window.scrollTo(0, 0); return true;
    }
    if (act === "drill-again") {
      drillState = { lv: lv.key, pos: 0, pick: null, ok: 0, n: 0, ids: null }; render(); return true;
    }
    return false;
  }

  // ------------------------------------------------------------ 語句の使い方クイズ

  // 正しい使い方の文1つと、よくある誤用の文3つ（人が確かめて書いた問題）
  var USAGE_Q = [{"w": "気が置けない", "m": "遠慮や気づかいをしなくてよい。うちとけている。", "ok": "気が置けない友だちと、旅行の計画を気楽に話し合った。", "ng": ["気が置けない相手なので、話すときはいつも緊張してしまう。", "あの人は気が置けないので、何をするかわからず油断できない。", "気が置けないほど忙しい一日だった。"]}, {"w": "情けは人のためならず", "m": "人に親切にすれば、めぐりめぐって自分にもよいことが返ってくる。", "ok": "情けは人のためならずというから、困っている人には進んで手を貸そう。", "ng": ["情けは人のためならずというから、甘やかさずに自分で解決させよう。", "情けは人のためならずで、親切にしても損をするだけだ。", "情けは人のためならずというように、人にたよらず一人で生きるべきだ。"]}, {"w": "役不足", "m": "力に対して、あたえられた役目が軽すぎること。", "ok": "全国大会で活躍した選手に球拾いだけをさせるのは、役不足だ。", "ng": ["わたしには役不足の大役ですが、精一杯がんばります。", "人手が役不足で、作業がなかなか進まない。", "まだ練習が役不足なので、もっと練習してから出場したい。"]}, {"w": "手をこまねく", "m": "何もしないで、ただ見ている。", "ok": "問題が起きているのに、手をこまねいて見ているだけではいけない。", "ng": ["手をこまねいて、遠くにいる友だちをこちらへ呼んだ。", "手をこまねいて、一生懸命に準備を進めた。", "手をこまねくほどおいしい料理だった。"]}, {"w": "舌を巻く", "m": "あまりにすぐれていて、ひどく感心する。", "ok": "小学生とは思えない見事な演奏に、大人たちは舌を巻いた。", "ng": ["苦い薬を飲んで、思わず舌を巻いた。", "うそがばれそうになり、舌を巻いてごまかした。", "舌を巻くほど退屈な話だった。"]}, {"w": "足が出る", "m": "予定していたお金より多くかかる。赤字になる。", "ok": "旅行先で買い物をしすぎて、足が出てしまった。", "ng": ["毎日走っているので、足が出るようになった。", "あわてて家を出たので、足が出た。", "練習の成果で、試合では足が出る活躍をした。"]}, {"w": "鼻が高い", "m": "ほこらしい。得意である。", "ok": "弟が絵のコンクールで入賞し、家族みんな鼻が高い。", "ng": ["失敗ばかりして、鼻が高い思いをした。", "先生にしかられて、すっかり鼻が高くなった。", "鼻が高いので、遠くのにおいまでよくわかる。"]}, {"w": "腹を割る", "m": "かくさずに本心を打ち明ける。", "ok": "けんかをした二人は、腹を割って話し合い、仲直りした。", "ng": ["腹を割るほど大笑いした。", "腹を割って、言いたいことをぐっとがまんした。", "おなかがすきすぎて、腹を割った。"]}, {"w": "耳が痛い", "m": "自分の弱点や欠点を言われて、聞くのがつらい。", "ok": "「部屋をかたづけなさい」と言われ、いつも散らかしているぼくは耳が痛かった。", "ng": ["ほめられてばかりで、耳が痛い。", "好きな音楽を聞いて、耳が痛いほど楽しかった。", "耳が痛いので、小さな音までよく聞こえる。"]}, {"w": "猫の手も借りたい", "m": "とてもいそがしくて、だれでもいいから手伝ってほしい。", "ok": "年末の大そうじで、猫の手も借りたいほどいそがしい。", "ng": ["毎日ひまなので、猫の手も借りたい。", "猫の手も借りたいほどかわいい子犬だ。", "一人で十分にできるので、猫の手も借りたい。"]}, {"w": "石橋をたたいてわたる", "m": "用心の上にも用心を重ねて、物事を行う。", "ok": "慎重な兄は、石橋をたたいてわたるように、何度も計画を確かめた。", "ng": ["石橋をたたいてわたるように、思いついたらすぐに行動した。", "石橋をたたいてわたるほど急いで、駅まで走った。", "大胆でこわいもの知らずの彼女は、石橋をたたいてわたる性格だ。"]}, {"w": "二の足を踏む", "m": "思い切れずに、ためらう。", "ok": "値段が高すぎて、買うのに二の足を踏んだ。", "ng": ["二の足を踏んで、すぐに決めた。", "二の足を踏んで、勢いよく走り出した。", "一度は失敗したが、二の足を踏んで成功した。"]}, {"w": "胸をなでおろす", "m": "心配がなくなって、ほっとする。", "ok": "迷子になった妹が見つかり、母は胸をなでおろした。", "ng": ["これから発表なので、胸をなでおろして緊張した。", "試合に負けて、くやしさのあまり胸をなでおろした。", "胸をなでおろすほど心配が大きくなった。"]}, {"w": "焼け石に水", "m": "わずかな助けや努力では、まったく効き目がない。", "ok": "大きな赤字に対して、少しの節約では焼け石に水だ。", "ng": ["焼け石に水で、問題はすっかり解決した。", "暑い日に飲む冷たい水は、焼け石に水でおいしい。", "焼け石に水のように、努力がすぐに実を結んだ。"]}, {"w": "雨降って地固まる", "m": "もめごとのあとは、かえって前よりよい状態になる。", "ok": "大げんかをしたが、雨降って地固まるで、前より仲よくなった。", "ng": ["雨降って地固まるで、二人はそれきり口をきかなくなった。", "雨降って地固まるというから、雨の日は外で遊ぼう。", "雨降って地固まるように、急に計画がくずれた。"]}, {"w": "水を差す", "m": "うまくいっていることや、もり上がっている場のじゃまをする。", "ok": "みんなが楽しくもり上がっているのに、水を差すようなことを言ってしまった。", "ng": ["落ちこんでいる友だちに水を差して、元気づけた。", "水を差すように、会をいっそうもり上げた。", "試合に勝って、みんなで水を差し合って喜んだ。"]}, {"w": "肩を持つ", "m": "対立している一方の味方をする。", "ok": "先生は、いつも弱い立場の子の肩を持ってくれる。", "ng": ["責任が重くて、肩を持つ思いだ。", "試合に負けて、肩を持って落ちこんだ。", "肩を持つように強く反対した。"]}, {"w": "歯が立たない", "m": "相手が強すぎて、とてもかなわない。", "ok": "強い相手に、まったく歯が立たなかった。", "ng": ["やさしい問題ばかりで、歯が立たない。", "歯が立たないほど、かんたんに勝った。", "よくかんで食べると、歯が立たない。"]}, {"w": "目から鼻へぬける", "m": "非常にかしこく、物事の理解がはやい。", "ok": "彼は目から鼻へぬけるような子で、一度説明を聞いただけですぐに理解する。", "ng": ["目から鼻へぬけるほど、理解がおそい。", "花粉のせいで、目から鼻へぬけるほど涙が出た。", "目から鼻へぬけるように、習ったことを何も覚えていない。"]}, {"w": "気が気でない", "m": "心配で落ち着いていられない。", "ok": "大雨の中、帰りのおそい弟のことが気が気でなかった。", "ng": ["好きな本を読んでいるときは、気が気でないほど落ち着く。", "気が気でないので、のんびり昼寝をした。", "気が気でないほど、まったく心配していない。"]}];
  var usageState = { items: null, pos: 0, pick: null, ok: 0, choices: null };

  function usageNew() {
    var miss = {};
    try { miss = JSON.parse(localStorage.getItem("kokugo:v2:usage")) || {}; } catch (e) { miss = {}; }
    var m = miss.miss || {};
    // まちがえたことのある語を先に
    var list = shuffle(USAGE_Q.slice()).sort(function (a, b) { return (m[b.w] ? 1 : 0) - (m[a.w] ? 1 : 0); });
    usageState = { items: list.slice(0, 10), pos: 0, pick: null, ok: 0, choices: null };
  }

  function renderUsage() {
    if (!usageState.items) usageNew();
    var h = '<section class="hero"><h1>使い方クイズ</h1><p class="muted">ことわざ・慣用句が<b>正しく使われている文</b>を、4つから1つ選ぼう。意味を知っていても、使い方をまちがえやすい言葉ばかりです。</p></section>';
    var back = '<div class="pager"><a class="btn" href="#/cards/' + lastLevel() + '">← 暗記カードへ</a></div>';
    var it = usageState.items[usageState.pos];
    if (!it) {
      return h + '<section class="panel"><h2>10問おわり</h2><p class="score-big">' + usageState.ok + ' / ' + usageState.items.length + '</p>' +
        '<div class="btn-row"><button class="btn primary" data-act="us-again">もう一度（ちがう問題も出ます）</button></div></section>' + back;
    }
    if (!usageState.choices) usageState.choices = shuffle([{ t: it.ok, ok: true }].concat(it.ng.map(function (t) { return { t: t, ok: false }; })));
    var picked = usageState.pick;
    h += '<p class="muted small drill-meta">' + (usageState.pos + 1) + ' / ' + usageState.items.length + '問' + (usageState.pos ? '・' + usageState.ok + '問正解' : '') + '</p>' +
      '<div class="panel ws"><h2>「' + esc(it.w) + '」</h2><p>正しく使われている文はどれ？</p><div class="drill-choices">';
    usageState.choices.forEach(function (c, i) {
      var cls = "drill-choice";
      if (picked !== null) cls += c.ok ? " right" : picked === i ? " wrong" : "";
      h += '<button class="' + cls + '" data-act="us-pick" data-i="' + i + '"' + (picked !== null ? " disabled" : "") + '><b>' + "アイウエ".charAt(i) + '</b>' + esc(c.t) + '</button>';
    });
    h += '</div>';
    if (picked === null) h += '<p class="muted small key-hint">キーボードの 1〜4 でも選べます</p>';
    else {
      var right = usageState.choices[picked].ok;
      h += '<div class="msg ' + (right ? 'ok' : 'ng') + '">' + (right ? '正解！' : 'ざんねん。') + '「' + esc(it.w) + '」は「' + esc(it.m) + '」という意味です。</div>' +
        '<div class="btn-row"><button class="btn primary" data-act="us-next">' + (usageState.pos + 1 < usageState.items.length ? '次の問題へ' : '結果を見る') + '</button></div>';
    }
    return h + '</div>' + back;
  }

  function usageClick(el) {
    var act = el.dataset.act;
    if (!/^us-/.test(act)) return false;
    if (act === "us-pick" && usageState.pick === null) {
      usageState.pick = +el.dataset.i;
      var it = usageState.items[usageState.pos], right = usageState.choices[usageState.pick].ok;
      if (right) usageState.ok++;
      var st = {};
      try { st = JSON.parse(localStorage.getItem("kokugo:v2:usage")) || {}; } catch (e) { st = {}; }
      st.miss = st.miss || {};
      if (right) delete st.miss[it.w]; else st.miss[it.w] = 1;
      try { localStorage.setItem("kokugo:v2:usage", JSON.stringify(st)); } catch (e) { /* 続ける */ }
      markStudied();
      logGrade({ lv: lastLevel(), no: 0, k: "クイズ", ok: right ? 1 : 0, n: 1 });
    } else if (act === "us-next") {
      usageState.pos++; usageState.pick = null; usageState.choices = null; window.scrollTo(0, 0);
    } else if (act === "us-again") {
      usageState.items = null;
    }
    render();
    return true;
  }

  // ------------------------------------------------------------ 根拠さがしタイムアタック

  // 5問。正解の選択肢を見せ、根拠の行をタップするまでの時間をはかる（まちがえると5秒たす）。ベストは kokugo:v2:evgame に { レベル: 秒 }
  var evg = { lv: null, items: null, pos: 0, start: 0, total: 0, miss: 0, done: false, flash: null };

  // ふく習モード：答え合わせ済みの設問だけで出し、1問ごとのタイムを kokugo:v2:evtimes に
  // { "<レベル>|<回>|<問>": { last, prev, best, d } } で残して、前回とくらべる（新しいキー）
  function evgNew(lv, mode) {
    var all = [];
    lv.lessons.forEach(function (L) {
      var st = mode === "rev" ? load(L) : null;
      L.passage.questions.forEach(function (Q) {
        if (!Q.evidence.length) return;
        if (st && !(st.q[Q.no] && st.q[Q.no].graded)) return;
        all.push({ L: L, Q: Q });
      });
    });
    evg = { lv: lv.key, mode: mode || "", items: shuffle(all).slice(0, 5), pos: 0, start: 0, total: 0, miss: 0, done: false, flash: null, qStart: 0, qMiss: 0, res: [] };
  }
  function evTimes() { try { return JSON.parse(localStorage.getItem("kokugo:v2:evtimes")) || {}; } catch (e) { return {}; } }
  function evTimeKey(x) { return x.L.level + "|" + x.L.no + "|" + x.Q.no; }
  function evRevCount(lv) {
    var n = 0;
    lv.lessons.forEach(function (L) { var st = load(L); L.passage.questions.forEach(function (Q) { if (Q.evidence.length && st.q[Q.no] && st.q[Q.no].graded) n++; }); });
    return n;
  }
  function evgBest(lv) { try { return (JSON.parse(localStorage.getItem("kokugo:v2:evgame")) || {})[lv.key] || null; } catch (e) { return null; } }

  function renderEvGame(lv) {
    if (evg.lv !== lv.key || !evg.items) evgNew(lv);
    var best = evgBest(lv), rev = evg.mode === "rev";
    var h = '<section class="hero"><h1>⏱ 根拠さがしタイムアタック' + (rev ? '<small>（ふく習モード）</small>' : '') + '</h1><p class="muted">正解の選択肢の内容が書いてある本文の行（根拠）を、できるだけ早くタップしよう。まちがえると5秒プラス。5問の合計タイムをきそいます。' +
      (rev ? '<br>答え合わせした設問から出します。1問ごとのタイムを、前回とくらべます。' : best ? '<br>ベスト：<b>' + best + '秒</b>' : '') + '</p></section>';
    var back = '<div class="pager"><a class="btn" href="#/level/' + lv.key + '">← 学習の一覧へ</a></div>';
    if (evg.done) {
      var tbl = '';
      if (rev && evg.res.length) {
        var faster = evg.res.filter(function (r) { return r.prev != null && r.t < r.prev; }).length;
        tbl = '<div class="table-wrap"><table class="dl-table evt-t"><thead><tr><th>設問</th><th>今回</th><th>前回</th><th></th></tr></thead><tbody>' + evg.res.map(function (r) {
          var diff = r.prev == null ? '<span class="muted small">はじめて</span>' : r.t < r.prev ? '<span class="evt-up">' + (r.prev - r.t).toFixed(1) + '秒 速い</span>' : r.t > r.prev ? '<span class="evt-dn">' + (r.t - r.prev).toFixed(1) + '秒 おそい</span>' : '同じ';
          return '<tr><td><a href="' + path(r.L, "q" + r.Q.no) + '">' + esc(noLabel(r.L)) + ' 問' + r.Q.kanji + '</a><br><small class="muted">' + esc(r.Q.kind) + '</small></td><td><b>' + r.t.toFixed(1) + '秒</b>' + (r.miss ? '<br><small class="muted">×' + r.miss + '</small>' : '') + '</td><td>' + (r.prev == null ? '―' : r.prev.toFixed(1) + '秒') + '</td><td>' + diff + '</td></tr>';
        }).join("") + '</tbody></table></div>' +
          (evg.res.some(function (r) { return r.prev != null; }) ? '<p class="small">前回より速くなった設問：<b>' + faster + '</b> / ' + evg.res.filter(function (r) { return r.prev != null; }).length + '問</p>' : '');
      }
      return h + '<section class="panel"><h2>タイム：' + evg.total.toFixed(1) + '秒</h2><p class="muted">まちがえたタップ ' + evg.miss + '回（+' + evg.miss * 5 + '秒）</p>' +
        (!rev && best && evg.total <= best ? '<p class="msg ok">ベスト記録です！</p>' : '') + tbl +
        '<div class="btn-row"><button class="btn primary" data-act="evg-again">もう一度（ちがう問題）</button>' +
        (rev ? '<button class="btn" data-act="evg-normal">ふつうのモードへ</button>' : '') + '</div></section>' + back;
    }
    if (!evg.start) {
      var nRev = evRevCount(lv);
      if (rev && !evg.items.length) return h + '<p class="panel muted">答え合わせした長文の設問がまだありません。長文を解いて答え合わせをしてから使おう。</p><div class="btn-row"><button class="btn" data-act="evg-normal">ふつうのモードへ</button></div>' + back;
      return h + '<div class="btn-row"><button class="btn primary" data-act="evg-start">スタート</button>' +
        (rev ? '<button class="btn" data-act="evg-normal">ふつうのモードにする</button>' :
          '<button class="btn" data-act="evg-rev"' + (nRev ? '' : ' disabled') + '>ふく習モード（答え合わせした設問' + nRev + '問から・前回とくらべる）</button>') + '</div>' + back;
    }
    var x = evg.items[evg.pos], L = x.L, Q = x.Q, P = L.passage, okc = Q.choices.filter(function (c) { return c.ok; })[0];
    var excerpt = { kind: P.kind, title: P.title, lines: P.lines.slice(Q.window[0] - 1, Q.window[1]) };
    h += '<p class="muted small drill-meta">' + (evg.pos + 1) + ' / ' + evg.items.length + '問　<span class="evg-time" data-start="' + evg.start + '">' + evg.total.toFixed(1) + '秒</span>' +
      (evg.miss ? '　まちがい ' + evg.miss : '') + '</p>';
    h += '<div class="panel ws evg-q"><p class="small">' + esc(noLabel(L)) + '　問' + Q.kanji + '（' + esc(Q.kind) + '）</p><p><b>正解：' + okc.kana + '</b>　' + esc(okc.parts.join("")) + '</p>' +
      '<p class="muted small">この内容が書いてある行は？（傍線部' + CIRCLED[Q.no] + 'の前後10行）</p></div>';
    h += renderPassage(excerpt, { offset: Q.window[0] - 1, active: Q.no, marks: evg.flash ? [evg.flash] : [], note: "根拠の行をタップ" });
    return h + back;
  }

  function evgClick(el, rr) {
    var lv = levelOf(rr.level), act = el.dataset.act;
    if (act === "evg-start") { evg.start = Date.now(); evg.qStart = evg.start; evg.qMiss = 0; evg.total = 0; render(); return true; }
    if (act === "evg-again") { evgNew(lv, evg.mode); render(); return true; }
    if (act === "evg-rev") { evgNew(lv, "rev"); render(); return true; }
    if (act === "evg-normal") { evgNew(lv); render(); return true; }
    if (act === "line" && evg.start && !evg.done) {
      var x = evg.items[evg.pos], no = +el.dataset.no;
      if (evidenceLines(x.Q)[no]) {
        evg.total = (Date.now() - evg.start) / 1000 + evg.miss * 5;
        var qt = Math.round(((Date.now() - evg.qStart) / 1000 + evg.qMiss * 5) * 10) / 10, cmpMsg = "";
        if (evg.mode === "rev") {
          var ets = evTimes(), ek = evTimeKey(x), old = ets[ek] || null;
          evg.res.push({ L: x.L, Q: x.Q, t: qt, prev: old ? old.last : null, miss: evg.qMiss });
          ets[ek] = { last: qt, prev: old ? old.last : null, best: old && old.best != null && old.best < qt ? old.best : qt, d: ymd(new Date()) };
          try { localStorage.setItem("kokugo:v2:evtimes", JSON.stringify(ets)); } catch (e) { /* 続ける */ }
          cmpMsg = old ? (qt < old.last ? "（前回より " + (old.last - qt).toFixed(1) + "秒 速い）" : "（前回 " + old.last.toFixed(1) + "秒）") : "";
        }
        evg.qStart = Date.now(); evg.qMiss = 0;
        evg.pos++; evg.flash = null;
        if (evg.pos >= evg.items.length) {
          evg.done = true;
          var b = {};
          try { b = JSON.parse(localStorage.getItem("kokugo:v2:evgame")) || {}; } catch (e) { b = {}; }
          var t = Math.round(evg.total * 10) / 10;
          if (evg.mode !== "rev" && (!b[lv.key] || t < b[lv.key])) { b[lv.key] = t; try { localStorage.setItem("kokugo:v2:evgame", JSON.stringify(b)); } catch (e) { /* 続ける */ } }
          markStudied();
        } else toast("○ 根拠の行です！" + (evg.mode === "rev" ? " " + qt.toFixed(1) + "秒" + cmpMsg : ""));
      } else {
        evg.miss++; evg.qMiss++; evg.flash = no;
        toast("× その行ではありません（+5秒）");
      }
      render();
      return true;
    }
    return act === "line";
  }

  setInterval(function () {
    var el = view.querySelector(".evg-time");
    if (!el || !evg.start || evg.done) return;
    el.textContent = ((Date.now() - evg.start) / 1000 + evg.miss * 5).toFixed(1) + "秒";
  }, 200);


  // ------------------------------------------------------------ 反対語・類義語クイズ

  // 語句テストの「対義語」「類義語」（延長　⇔　□縮 など）から組を作り、10問出す。
  //   pick：「延長」の反対の意味の言葉は？（4択）　rel：「延長」と「短縮」の関係は？（反対／似た）
  // まぎらわしい選択肢をさけるため、まちがいの選択肢には、問題の言葉・正解と同じ漢字をふくむ言葉や、その言葉と組になっている言葉を使わない。
  // ベストは kokugo:v2:pairs に { レベル: 正解数 }
  var pr = { lv: null, items: null, pos: 0, ok: 0, pick: null };

  function prPairs(lv) {
    var out = [], seen = {};
    lv.lessons.forEach(function (L) {
      L.goku.sections.forEach(function (sec) {
        if (sec.name !== "対義語" && sec.name !== "類義語") return;
        sec.items.forEach(function (it) {
          var m = it.q.map(function (x) { return x.t; }).join("").match(/^(.+?)　([⇔＝])　(.+)$/);
          if (!m) return;
          var b = m[3].replace("□", it.a), k = m[1] + "|" + b;
          if (seen[k]) return;
          seen[k] = 1;
          out.push({ a: m[1], b: b, anti: m[2] === "⇔" });
        });
      });
    });
    return out;
  }
  function shareKanji(x, y) { for (var i = 0; i < x.length; i++) if (/[一-龥]/.test(x[i]) && y.indexOf(x[i]) >= 0) return true; return false; }
  function prNew(lv) {
    var all = prPairs(lv), items = [];
    shuffle(all.slice()).slice(0, 10).forEach(function (P, i) {
      if (i % 2) { items.push({ kind: "rel", P: P }); return; }
      var partners = all.filter(function (Q) { return Q.a === P.a || Q.b === P.a; }).map(function (Q) { return Q.a === P.a ? Q.b : Q.a; });
      var pool = all.map(function (Q) { return Q.b; }).filter(function (w, j, arr) {
        return arr.indexOf(w) === j && w !== P.b && partners.indexOf(w) < 0 && !shareKanji(w, P.a) && !shareKanji(w, P.b);
      });
      var ch = shuffle(pool).slice(0, 3).concat([P.b]);
      items.push({ kind: "pick", P: P, ch: shuffle(ch) });
    });
    pr = { lv: lv.key, items: items, pos: 0, ok: 0, pick: null };
  }
  function prBest(lv) { try { return (JSON.parse(localStorage.getItem("kokugo:v2:pairs")) || {})[lv.key]; } catch (e) { return undefined; } }

  function renderPairs(lv) {
    if (pr.lv !== lv.key || !pr.items) prNew(lv);
    var best = prBest(lv);
    var h = '<section class="hero"><h1>⇔ 反対語・類義語クイズ</h1><p class="muted">これまでの回の語句テストに出た対義語（反対の意味）・類義語（似た意味）から10問。' +
      (best !== undefined ? '<br>ベスト：<b>' + best + ' / 10問</b>' : '') + '</p></section>';
    var back = '<div class="pager"><a class="btn" href="#/level/' + lv.key + '">← 学習の一覧へ</a></div>';
    if (pr.items.length < 10) return h + '<p class="muted">このレベルには、まだ対義語・類義語の問題が足りません。</p>' + back;
    if (pr.pos >= pr.items.length) {
      return h + '<section class="panel"><h2>10問中 ' + pr.ok + '問 正解</h2>' + (best !== undefined && pr.ok >= best ? '<p class="msg ok">ベスト記録です！</p>' : '') +
        '<p class="muted">対義語は「長い⇔短い」のように一字ずつ反対になっている組（延長⇔短縮）が多く、類義語は同じ漢字を一字使う組（風習＝習慣）が多いです。漢字の意味を考えると見分けやすくなります。</p>' +
        '<div class="btn-row"><button class="btn primary" data-act="pr-again">もう一度（ちがう問題）</button></div></section>' + back;
    }
    var x = pr.items[pr.pos], P = x.P, done = pr.pick !== null;
    h += '<p class="muted small drill-meta">' + (pr.pos + 1) + ' / 10問　正解 ' + pr.ok + '</p><div class="panel pr-q">';
    var right;
    if (x.kind === "pick") {
      h += '<p class="pr-word">「' + esc(P.a) + '」と<b>' + (P.anti ? "反対の意味" : "似た意味") + '</b>の言葉は？</p><div class="pr-btns">';
      x.ch.forEach(function (w) {
        var cls = "btn";
        if (done) cls += w === P.b ? " right" : w === pr.pick ? " wrong" : "";
        h += '<button class="' + cls + '" data-act="pr-pick" data-v="' + esc(w) + '"' + (done ? " disabled" : "") + '>' + esc(w) + '</button>';
      });
      right = P.b;
    } else {
      h += '<p class="pr-word">「' + esc(P.a) + '」と「' + esc(P.b) + '」は？</p><div class="pr-btns">';
      [["anti", "反対の意味（対義語）"], ["syn", "似た意味（類義語）"]].forEach(function (o) {
        var cls = "btn", ok = (o[0] === "anti") === P.anti;
        if (done) cls += ok ? " right" : o[0] === pr.pick ? " wrong" : "";
        h += '<button class="' + cls + '" data-act="pr-pick" data-v="' + o[0] + '"' + (done ? " disabled" : "") + '>' + o[1] + '</button>';
      });
      right = P.anti ? "anti" : "syn";
    }
    h += '</div>';
    if (done) {
      h += '<p class="' + (pr.pick === right ? "conj-ok" : "conj-ng") + '">' + (pr.pick === right ? "○ 正解" : "× ざんねん") + '　' + esc(P.a) + (P.anti ? "　⇔　" : "　＝　") + esc(P.b) + '（' + (P.anti ? "対義語" : "類義語") + '）</p>' +
        '<div class="btn-row"><button class="btn primary" data-act="pr-next">' + (pr.pos < 9 ? "次へ" : "結果を見る") + '</button></div>';
    }
    return h + '</div>' + back;
  }

  function prClick(el, rr) {
    var act = el.dataset.act;
    if (!/^pr-/.test(act)) return false;
    var lv = levelOf(rr.level);
    if (act === "pr-again") prNew(lv);
    else if (act === "pr-pick" && pr.pick === null) {
      var x = pr.items[pr.pos];
      pr.pick = el.dataset.v;
      if (pr.pick === (x.kind === "pick" ? x.P.b : x.P.anti ? "anti" : "syn")) pr.ok++;
    } else if (act === "pr-next" && pr.pick !== null) {
      pr.pos++; pr.pick = null;
      if (pr.pos >= pr.items.length) {
        var b = {};
        try { b = JSON.parse(localStorage.getItem("kokugo:v2:pairs")) || {}; } catch (e) { b = {}; }
        if (b[lv.key] === undefined || pr.ok > b[lv.key]) { b[lv.key] = pr.ok; try { localStorage.setItem("kokugo:v2:pairs", JSON.stringify(b)); } catch (e) { /* 続ける */ } }
        markStudied();
        logGrade({ lv: lv.key, no: 0, k: "クイズ", ok: pr.ok, n: pr.items.length });
      }
    }
    render();
    return true;
  }

  // ------------------------------------------------------------ 言いすぎさがし

  // ×の種類が「C 言いすぎ」の選択肢を10こ。区切った部分のうち、言いすぎになっている部分をタップする（正解は選択肢データの bad）。
  // 答え合わせのあとに「必ず・すべて」などの強い言葉に色をつけ、解説を出す。ベストは kokugo:v2:over に { レベル: 正解数 }
  var OV_WORDS = ["必ず", "かならず", "少しも", "すべて", "全て", "どんなときも", "どんなときでも", "どんなに", "決して", "絶対", "だけ", "しか", "いつも", "全く", "まったく", "きっと", "一度も", "二度と", "だれにも", "誰にも", "何も", "完全", "自体", "すっかり", "なんでも", "何でも", "あらゆる", "一番", "いちばん", "もう"];
  var ov = { lv: null, items: null, pos: 0, pick: null, ok: 0 };
  function ovBest(lv) { try { return (JSON.parse(localStorage.getItem("kokugo:v2:over")) || {})[lv.key]; } catch (e) { return undefined; } }
  function ovNew(lv) {
    var all = [];
    lv.lessons.forEach(function (L) {
      L.passage.questions.forEach(function (Q) {
        Q.choices.forEach(function (c) { if (!c.ok && c.type === "C" && c.parts.length >= 2 && c.bad !== null && c.bad !== undefined) all.push({ L: L, Q: Q, c: c }); });
      });
    });
    ov = { lv: lv.key, items: shuffle(all).slice(0, 10), pos: 0, pick: null, ok: 0 };
  }
  function ovMark(t) {
    var h = esc(t);
    OV_WORDS.forEach(function (w) { h = h.split(w).join('<b class="rs-kw">' + w + '</b>'); });
    return h.replace(/<b class="rs-kw">(<b class="rs-kw">)?([^<]*)(<\/b>)?<\/b>/g, '<b class="rs-kw">$2</b>');
  }
  function renderOver(lv) {
    if (ov.lv !== lv.key || !ov.items) ovNew(lv);
    var best = ovBest(lv);
    var h = '<section class="hero"><h1>⚠ 言いすぎさがし</h1><p class="muted">「必ず」「すべて」「決して」など、本文より強く言いきっている選択肢は×です（×の種類 C）。下の選択肢は、どれも言いすぎで×になったものです。<b>言いすぎになっている部分</b>をタップしよう。' +
      (best !== undefined ? '<br>ベスト：<b>' + best + ' / 10</b>' : '') + '</p></section>';
    var back = '<div class="pager"><a class="btn" href="#/level/' + lv.key + '">← 学習の一覧へ</a></div>';
    if (ov.items.length < 10) return h + '<p class="muted">このレベルには、まだ問題が足りません。</p>' + back;
    if (ov.pos >= ov.items.length) {
      return h + '<section class="panel"><h2>10問中 ' + ov.ok + '問 正解</h2>' + (best !== undefined && ov.ok >= best ? '<p class="msg ok">ベスト記録です！</p>' : '') +
        '<p class="muted">言いすぎの選択肢は、本文の内容に「必ず」「すべて」「だけ」「決して〜ない」などを足して、話を大きくしています。選択肢を区切って読み、本文にその強さまで書いてあるかを確かめよう。</p>' +
        '<div class="btn-row"><button class="btn primary" data-act="ov-again">もう一度（ちがう問題）</button></div></section>' + back;
    }
    var x = ov.items[ov.pos], done = ov.pick !== null;
    h += '<p class="muted small drill-meta">' + (ov.pos + 1) + ' / 10問　正解 ' + ov.ok + '　' + esc(noLabel(x.L)) + ' 問' + x.Q.kanji + '（' + esc(x.Q.kind) + '）</p>' +
      '<div class="panel"><p class="small muted">' + esc(x.Q.prompt.replace(/最も適切なもの[\s\S]*$/, "").replace(/。$/, "")) + '。</p>' +
      '<p class="small">選択肢 ' + x.c.kana + '（×・言いすぎ）：言いすぎの部分はどれ？</p><div class="ov-parts">';
    x.c.parts.forEach(function (pt, i) {
      var cls = "btn ov-part";
      if (done) cls += i === x.c.bad ? " right" : i === ov.pick ? " wrong" : "";
      h += '<button class="' + cls + '" data-act="ov-pick" data-i="' + i + '"' + (done ? " disabled" : "") + '>' + (done && i === x.c.bad ? ovMark(pt) : esc(pt)) + '</button>';
    });
    h += '</div>';
    if (done) {
      h += '<p class="' + (ov.pick === x.c.bad ? "conj-ok" : "conj-ng") + '">' + (ov.pick === x.c.bad ? "○ 正解" : "× ざんねん") + '</p>' +
        (x.c.why ? '<p class="small">💡 ' + esc(x.c.why) + '</p>' : '') +
        '<div class="btn-row"><button class="btn primary" data-act="ov-next">' + (ov.pos < 9 ? "次へ" : "結果を見る") + '</button></div>';
    }
    return h + '</div>' + back;
  }
  function ovClick(el, rr) {
    var act = el.dataset.act;
    if (!/^ov-/.test(act)) return false;
    var lv = levelOf(rr.level);
    if (act === "ov-again") ovNew(lv);
    else if (act === "ov-pick" && ov.pick === null) { ov.pick = +el.dataset.i; if (ov.pick === ov.items[ov.pos].c.bad) ov.ok++; }
    else if (act === "ov-next" && ov.pick !== null) {
      ov.pos++; ov.pick = null;
      if (ov.pos >= ov.items.length) {
        var b = {};
        try { b = JSON.parse(localStorage.getItem("kokugo:v2:over")) || {}; } catch (e) { b = {}; }
        if (b[lv.key] === undefined || ov.ok > b[lv.key]) { b[lv.key] = ov.ok; try { localStorage.setItem("kokugo:v2:over", JSON.stringify(b)); } catch (e) { /* 続ける */ } }
        markStudied();
        logGrade({ lv: lv.key, no: 0, k: "クイズ", ok: ov.ok, n: ov.items.length });
      }
    }
    render();
    return true;
  }

  // ------------------------------------------------------------ 漢字テストのまちがい直しノート（印刷用）

  // 答え合わせ済みの漢字テストの「書き取り」でまちがえた字を、新しい回から集め、
  // 正しい字（手本）と、3回ずつ書けるマスをならべた1枚にして印刷する（記録は読むだけ）
  var kfHide = false;
  function kanjiFixList(lv) {
    var out = [];
    lv.lessons.slice().reverse().forEach(function (L) {
      var st = load(L), s = st.kanji;
      if (!s.graded) return;
      var i = -1;
      L.kanji.sections.forEach(function (sec) {
        sec.items.forEach(function (it) {
          i++;
          if (!/書き取り/.test(sec.name)) return;
          if (s.over[i] || isRight(it, s.ans[i])) return;
          if (out.some(function (x) { return x.it.a === it.a; })) return;
          out.push({ L: L, it: it, mine: s.ans[i] || "" });
        });
      });
    });
    return out;
  }
  function kanjiFixSheet(lv) {
    var list = kanjiFixList(lv), PER = 12;
    var h = '<section class="panel record kf-box"><h2>✏️ 漢字のまちがい直しノート</h2>';
    if (!list.length) return h + '<p class="muted">漢字テストの「書き取り」でまちがえた字があると、3回ずつ書いて練習できるノートを印刷できます。</p></section>';
    h += '<p class="small">書き取りでまちがえた字 <b>' + list.length + '字</b>（新しい回から・同じ字は1つ）。正しい字を見ながら、マスに3回ずつ書こう。</p>' +
      '<div class="btn-row"><button class="btn" data-act="kf-print">ノートを印刷する（' + Math.ceil(list.length / PER) + '枚）</button>' +
      '<label class="small"><input type="checkbox" data-kf-hide' + (kfHide ? ' checked' : '') + '> 正しい字をかくす（書けるかためす用）</label></div>';
    h += '<details class="kf-det"><summary>ノートを画面で見る</summary>';
    var sentence = function (it) { return it.q.map(function (g) { return g.u ? '<span class="kf-u">' + esc(g.t) + '</span>' : esc(g.t); }).join(""); };
    for (var pg = 0; pg * PER < list.length; pg++) {
      h += '<div class="kf-sheet' + (pg ? ' kf-more' : '') + '"><div class="kf-head"><b>漢字のまちがい直しノート</b>　' + esc(lv.name) + '　' + (pg + 1) + '/' + Math.ceil(list.length / PER) + '　名前（　　　　　　）</div>';
      list.slice(pg * PER, pg * PER + PER).forEach(function (x) {
        var n = Math.max(1, Array.from(x.it.a).length), box = '<span class="kf-box1">' + new Array(n + 1).join('<i></i>') + '</span>';
        h += '<div class="kf-row"><div class="kf-q"><small>' + esc(noLabel(x.L)) + '</small>' + sentence(x.it) + '</div>' +
          '<div class="kf-a">' + (kfHide ? '<span class="kf-blank">' + new Array(n + 1).join('<i></i>') + '</span>' : '<span class="kf-model">' + esc(x.it.a) + '</span>') + '</div>' +
          '<div class="kf-w">' + box + box + box + '</div></div>';
      });
      h += '</div>';
    }
    return h + '</details></section>';
  }

  // ------------------------------------------------------------ 設問の種類別・月ごとの正答率

  // 長文の設問を答え合わせした日を kokugo:v2:qklog に [{ lv, no, q, ok, d }] で残す（新しいキー・最新1000件）。
  // このキーができる前の記録は、その回の「長文」の答え合わせ記録（kokugo:v2:log）のいちばん新しい日付の月に入れる
  function qkLog() { try { return JSON.parse(localStorage.getItem("kokugo:v2:qklog")) || []; } catch (e) { return []; } }
  function qkLogAdd(L, q, ok) {
    var a = qkLog(); a.push({ lv: L.level, no: L.no, q: q, ok: ok ? 1 : 0, d: ymd(new Date()) });
    if (a.length > 1000) a = a.slice(-1000);
    try { localStorage.setItem("kokugo:v2:qklog", JSON.stringify(a)); } catch (e) { /* 続ける */ }
  }
  function kindMonthly(lv) {
    var exact = {}, byLesson = {}, log;
    qkLog().forEach(function (x) { if (x.lv === lv.key) exact[x.no + "|" + x.q] = x.d; });
    try { log = JSON.parse(localStorage.getItem("kokugo:v2:log")) || []; } catch (e) { log = []; }
    log.forEach(function (x) { if (x.lv === lv.key && x.k === "長文" && x.d && (!byLesson[x.no] || x.d > byLesson[x.no])) byLesson[x.no] = x.d; });
    var cell = {}, months = {}, kinds = [];
    lv.lessons.forEach(function (L) {
      var st = load(L);
      L.passage.questions.forEach(function (Q) {
        var qs = st.q[Q.no];
        if (!qs || !qs.graded) return;
        var d = exact[L.no + "|" + Q.no] || byLesson[L.no];
        if (!d) return;
        var m = d.slice(0, 7); months[m] = 1;
        if (kinds.indexOf(Q.kind) < 0) kinds.push(Q.kind);
        var c = cell[Q.kind + "|" + m] || (cell[Q.kind + "|" + m] = { ok: 0, n: 0 });
        c.n++; if (qs.pick === Q.answer) c.ok++;
      });
    });
    var ms = Object.keys(months).sort().slice(-4);
    var h = '<section class="panel record kmon"><h2>設問の種類別・月ごとの正答率</h2>';
    if (!ms.length) return h + '<p class="muted">長文の設問を答え合わせすると、ここに種類ごと・月ごとの正答率が出ます。</p></section>';
    var rate = function (k, m) { var c = cell[k + "|" + m]; return c && c.n ? Math.round(c.ok / c.n * 100) : null; };
    kinds.sort(function (a, b) { return a.localeCompare(b, "ja"); });
    var up = null, low = null, lastM = ms[ms.length - 1], prevM = ms.length > 1 ? ms[ms.length - 2] : null;
    h += '<div class="table-wrap"><table class="kmon-t"><thead><tr><th>種類</th>' + ms.map(function (m) { return '<th>' + (+m.slice(5)) + '月</th>'; }).join("") + '</tr></thead><tbody>';
    kinds.forEach(function (k) {
      h += '<tr><th>' + esc(k) + '</th>' + ms.map(function (m) {
        var r = rate(k, m), c = cell[k + "|" + m];
        return '<td' + (r === null ? ' class="muted"' : r < 50 ? ' class="kmon-low"' : r >= 80 ? ' class="kmon-high"' : '') + '>' + (r === null ? '―' : r + '%<small>（' + c.ok + '/' + c.n + '）</small>') + '</td>';
      }).join("") + '</tr>';
      var rl = rate(k, lastM), rp = prevM ? rate(k, prevM) : null;
      if (rl !== null && rp !== null && rl - rp > 0 && (!up || rl - rp > up.diff)) up = { k: k, diff: rl - rp };
      if (rl !== null && cell[k + "|" + lastM].n >= 2 && (!low || rl < low.r)) low = { k: k, r: rl };
    });
    h += '</tbody></table></div>';
    var notes = [];
    if (up) notes.push('先月よりのびた種類：<b>「' + esc(up.k) + '」</b>（+' + up.diff + 'ポイント）');
    if (low && low.r < 80) notes.push('今月つまずいている種類：<b>「' + esc(low.k) + '」</b>（' + low.r + '%）　<a href="#/kinddrill/' + esc(lv.key) + '">種類別ドリルへ</a>');
    if (notes.length) h += '<ul class="kmon-notes small">' + notes.map(function (x) { return '<li>' + x + '</li>'; }).join("") + '</ul>';
    return h + '<p class="muted small">月は答え合わせをした日で分けています（以前の記録は、その回の長文をさいごに答え合わせした月）。問題数が少ない月は、数字が大きく動きます。</p></section>';
  }

  // ------------------------------------------------------------ 設問の種類別おすすめ順

  // 長文の答え合わせ済みの設問を、設問の種類（理由・心情・内容説明など）ごとに集計し、
  // 正答率がいちばん低い種類の設問をふくむ、まだ答え合わせしていない回を3つすすめる（記録は読むだけ）
  function kindRecommend(lv) {
    var by = {}, total = 0;
    lv.lessons.forEach(function (L) {
      var st = load(L);
      L.passage.questions.forEach(function (q) {
        var x = by[q.kind] || (by[q.kind] = { ok: 0, n: 0, todo: [] }), qs = st.q[q.no];
        if (qs && qs.graded) { x.n++; total++; if (qs.pick === q.answer) x.ok++; }
        else if (x.todo.indexOf(L) < 0) x.todo.push(L);
      });
    });
    if (total < 3) return "";
    var kinds = Object.keys(by).filter(function (k) { return by[k].n > 0; });
    kinds.sort(function (a, b) { return by[a].ok / by[a].n - by[b].ok / by[b].n || by[b].n - by[a].n; });
    var weak = kinds.filter(function (k) { return by[k].todo.length; })[0];
    var h = '<section class="panel kind-rec"><h2>🧭 設問の種類別のおすすめ</h2><ul class="kr-bars">' +
      kinds.map(function (k) {
        var r = Math.round(by[k].ok / by[k].n * 100);
        return '<li' + (k === weak ? ' class="weak"' : '') + '><span class="kr-k">' + esc(k) + '</span><span class="kr-bar"><i style="width:' + r + '%"></i></span><span class="kr-n">' + by[k].ok + '/' + by[k].n + '</span></li>';
      }).join("") + '</ul>';
    if (!weak) return h + '<p class="small muted">どの種類も、答え合わせしていない長文は残っていません。</p></section>';
    var picks = by[weak].todo.slice(0, 3);
    return h + '<p class="small">いちばん正答率が低いのは<b>「' + esc(weak) + '」</b>の設問です。この種類の設問がある長文から解いてみよう。</p><div class="btn-row">' +
      picks.map(function (L) { return '<a class="btn small" href="' + path(L, "read") + '">' + esc(noLabel(L)) + '「' + esc(L.passage.title) + '」</a>'; }).join("") +
      '</div><p class="small muted">この端末の答え合わせの記録から出しています。</p></section>';
  }

  // ------------------------------------------------------------ 保護者向け：今週のひとことメモ

  // 保護者が先生・保護者ページで書いた声かけを、生徒のホームに「おうちの人から」として7日間表示する。
  // 保存は kokugo:v2:parentmemo に { t: 文, d: 書いた日, seen: 生徒が「読んだよ」を押した日 }（この端末だけ）
  var PMM_DAYS = 7;
  function pmMemoGet() { try { return JSON.parse(localStorage.getItem("kokugo:v2:parentmemo")) || null; } catch (e) { return null; } }
  function pmMemoSet(v) { try { if (v) localStorage.setItem("kokugo:v2:parentmemo", JSON.stringify(v)); else localStorage.removeItem("kokugo:v2:parentmemo"); } catch (e) { /* 続ける */ } }
  function pmMemoAge(m) {
    var a = new Date(m.d + "T00:00:00"), b = new Date(ymd(new Date()) + "T00:00:00");
    return Math.round((b - a) / 86400000);
  }
  function pmMemoLive(m) { return m && m.t && m.d && pmMemoAge(m) >= 0 && pmMemoAge(m) < PMM_DAYS; }
  function pmMemoHome() {
    var m = pmMemoGet();
    if (!pmMemoLive(m)) return "";
    return '<section class="panel pmm-home' + (m.seen ? ' seen' : '') + '"><h2>💌 おうちの人から</h2>' +
      '<p class="pmm-text">' + esc(m.t).replace(/\n/g, "<br>") + '</p>' +
      '<p class="small muted">' + esc(m.d.slice(5).replace("-", "/")) + ' に書いたメモ' + (m.seen ? '　✓ 読んだよ' : '') + '</p>' +
      (m.seen ? '' : '<div class="btn-row"><button class="btn small" data-act="pmm-seen">読んだよ</button></div>') + '</section>';
  }
  function pmMemoPanel() {
    var m = pmMemoGet(), live = pmMemoLive(m);
    var h = '<section class="panel pmm-box"><h2>今週のひとことメモ（保護者の方へ）</h2>' +
      '<p class="muted">お子さんへの声かけを書くと、アプリのホームに「おうちの人から」として' + PMM_DAYS + '日間表示されます。この端末の中だけに保存され、どこにも送られません。</p>' +
      '<textarea data-pmm rows="3" maxlength="140" aria-label="ひとことメモ" placeholder="例：毎日漢字をつづけていてえらいね。週末は長文を1つ、いっしょに見よう。">' + esc(live ? m.t : "") + '</textarea>' +
      '<p class="small muted">140字まで。' + (live ? '表示中（' + esc(m.d) + ' に保存・あと' + (PMM_DAYS - pmMemoAge(m)) + '日）' + (m.seen ? '　✓ お子さんが「読んだよ」を押しました' : '') : (m && m.t ? '前のメモは表示期間が終わりました。' : 'まだメモはありません。')) + '</p>' +
      '<div class="btn-row"><button class="btn primary" data-act="pmm-save">保存してホームに表示</button>' + (live ? '<button class="btn" data-act="pmm-clear">メモを消す</button>' : '') + '</div></section>';
    return h;
  }
  function pmMemoClick(el) {
    var act = el.dataset.act;
    if (act === "pmm-save") {
      var ta = view.querySelector("textarea[data-pmm]"), t = ta ? ta.value.trim().slice(0, 140) : "";
      if (!t) { toast("メモを書いてください"); return true; }
      pmMemoSet({ t: t, d: ymd(new Date()) });
      toast("保存しました。ホームに表示されます");
    } else if (act === "pmm-clear") { pmMemoSet(null); toast("メモを消しました"); }
    else if (act === "pmm-seen") { var m = pmMemoGet(); if (m) { m.seen = ymd(new Date()); pmMemoSet(m); } toast("おうちの人に伝わるよ"); }
    else return false;
    var y = window.scrollY; render(); window.scrollTo(0, y);
    return true;
  }

  // ------------------------------------------------------------ 先生用：回ごとの到達目標の一覧

  // 各回の長文（種類・題名・設問の種類）・語句テスト・漢字の内容を1つの表にして印刷できるようにする（データを読むだけ）
  function goalList(lv) {
    var unit = lv.unit || "回";
    var rows = lv.lessons.map(function (L) {
      var P = L.passage, kinds = [];
      P.questions.forEach(function (q) { if (kinds.indexOf(q.kind) < 0) kinds.push(q.kind); });
      var nk = L.kanji.sections.map(function (sec) { return sec.name.replace("漢字の", "") + sec.items.length; }).join("・");
      var goal = "傍線部の前後10行から根拠を見つけ、" + kinds.join("・") + "の設問を消去法で解く";
      return '<tr><td class="gl-no">' + esc(noLabel(L)) + '</td><td>' + esc(P.kind) + '「' + esc(P.title) + '」<br><small>' + esc(goal) + '</small></td>' +
        '<td>' + esc(L.goku_name) + '</td><td class="gl-k">' + esc(nk) + '</td><td class="gl-chk"></td></tr>';
    }).join("");
    return '<section class="panel goals-box"><h2>' + unit + 'ごとの到達目標の一覧（' + esc(lv.name) + '）</h2>' +
      '<p class="muted">各' + unit + 'の長文・語句テスト・漢字の内容と、その' + unit + 'で目ざすことを1つの表にしました。指導計画や保護者への説明に使えます。右の「済」らんは印刷してチェックに使えます。</p>' +
      '<details><summary>一覧を見る（全' + lv.lessons.length + unit + '）</summary><div class="gl-sheet"><h3 class="gl-title">' + unit + 'ごとの到達目標の一覧（' + esc(lv.name) + '）</h3>' +
      '<div class="table-wrap"><table class="dl-table gl-table"><thead><tr><th>' + unit + '</th><th>長文と目標</th><th>語句テスト</th><th>漢字</th><th>済</th></tr></thead><tbody>' + rows + '</tbody></table></div></div></details>' +
      '<div class="btn-row"><button class="btn" data-act="goals-print">一覧を印刷する</button></div></section>';
  }

  // ------------------------------------------------------------ 先生用：答え合わせ用の早見表

  // 回を選ぶと、漢字・語句テストの答えと長文の正解（根拠の行）を1枚にまとめて表示・印刷する。選んだ回は画面の中だけで覚える
  var akNo = {};
  function answerKey(lv) {
    var unit = lv.unit || "回", n = akNo[lv.key] || lv.lessons[lv.lessons.length - 1].no;
    var L = lessonOf(lv.key, n) || lv.lessons[lv.lessons.length - 1];
    function testBlock(kind) {
      var T = L[kind], i = 0;
      return '<div class="ak-test"><h4>' + esc(T.title) + '（' + testItems(T).length + '問）</h4>' + T.sections.map(function (sec) {
        return '<p class="ak-sec"><b>' + esc(sec.name) + '</b></p><ol class="ak-list" start="' + (i + 1) + '">' + sec.items.map(function (it) {
          i++; var ex = (it.accept || []).filter(function (x) { return it.a.indexOf(x) < 0; });
          return '<li>' + esc(it.a) + (ex.length ? '<small>（' + esc(ex.join("・")) + 'も○）</small>' : '') + '</li>';
        }).join("") + '</ol>';
      }).join("") + '</div>';
    }
    var P = L.passage;
    var qs = '<div class="ak-test"><h4>長文　' + esc(P.kind) + '「' + esc(P.title) + '」</h4><table class="dl-table ak-q"><thead><tr><th>問</th><th>種類</th><th>答え</th><th>傍線部</th><th>根拠の行</th></tr></thead><tbody>' +
      P.questions.map(function (Q) {
        var ev = Q.evidence.map(function (e) { return lineLabel(e.s, e.e).replace("行目", ""); }).join("、");
        return '<tr><td>' + Q.kanji + '</td><td>' + esc(Q.kind) + '</td><td class="ak-ans">' + Q.answer + '</td><td>' + lineLabel(Q.u[0], Q.u[1]) + '</td><td>' + ev + '行目</td></tr>';
      }).join("") + '</tbody></table></div>';
    return '<section class="panel ak-box"><h2>答え合わせ用の早見表（' + esc(lv.name) + '）</h2>' +
      '<p class="muted">選んだ' + unit + 'の漢字・語句テストの答えと、長文の正解・根拠の行を1枚にまとめました。授業中の丸つけに使えます。</p>' +
      '<label class="small">' + unit + 'を選ぶ <select data-ak="' + lv.key + '">' + lv.lessons.map(function (x) {
        return '<option value="' + x.no + '"' + (x.no === L.no ? ' selected' : '') + '>' + esc(noLabel(x)) + '　' + esc(x.passage.title) + '</option>';
      }).join("") + '</select></label>' +
      '<details class="ak-details"><summary>早見表を見る</summary><div class="ak-sheet"><h3 class="ak-title">答え合わせ用の早見表　' + esc(lv.name) + '・' + esc(noLabel(L)) + '</h3>' +
      '<div class="ak-cols">' + testBlock("kanji") + testBlock("goku") + '</div>' + qs + '</div></details>' +
      '<div class="btn-row"><button class="btn" data-act="ak-print">早見表を印刷する</button></div></section>';
  }
  view.addEventListener("change", function (e) {
    var t = e.target;
    if (!t.dataset || !t.dataset.ak) return;
    akNo[t.dataset.ak] = +t.value;
    var open = !!view.querySelector(".ak-details[open]"), y = window.scrollY;
    render(); window.scrollTo(0, y);
    var d = view.querySelector(".ak-details"); if (d && open) d.open = true;
  });

  // ------------------------------------------------------------ 先生用：プリント配布チェック表

  // 生徒名（1行1人）と回の表。セルを押すたびに 空 → 配（配った）→ ○（回収した）→ 空 とかわる。
  // 名前は kokugo:v2:distnames（文字列）、しるしは kokugo:v2:dist に { "<級>|<回>|<名前>": 1 または 2 }、表示する回のはじめは kokugo:v2:diststart { 級: 回 }
  var DIST_COLS = 10;
  function distGet(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  function distSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 続ける */ } }
  function distNames() {
    var t = ""; try { t = localStorage.getItem("kokugo:v2:distnames") || ""; } catch (e) { /* 続ける */ }
    var seen = {};
    return t.split(/\n/).map(function (x) { return x.trim(); }).filter(function (x) { if (!x || seen[x]) return false; seen[x] = 1; return true; }).slice(0, 60);
  }
  function distStart(lv) {
    var n = lv.lessons.length, st = distGet("kokugo:v2:diststart", {})[lv.key] || 1;
    return Math.max(1, Math.min(st, Math.max(1, n - DIST_COLS + 1)));
  }
  function distTable(lv) {
    var names = distNames(), marks = distGet("kokugo:v2:dist", {}), n = lv.lessons.length, st = distStart(lv), unit = lv.unit || "回";
    var Ls = lv.lessons.slice(st - 1, st - 1 + DIST_COLS);
    var namesText = ""; try { namesText = localStorage.getItem("kokugo:v2:distnames") || ""; } catch (e) { /* 続ける */ }
    var h = '<section class="panel dist-box"><h2>プリント配布チェック表（' + esc(lv.name) + '）</h2>' +
      '<p class="muted">生徒の名前を1行に1人ずつ入れると、' + unit + 'ごとの表ができます。マスを押すたびに「配（配った）→ ○（回収した）→ 空」とかわります。記録はこの端末だけに保存されます。</p>' +
      '<details class="dist-names"' + (names.length ? '' : ' open') + '><summary>生徒の名前（' + names.length + '人）</summary>' +
      '<textarea data-distnames rows="5" aria-label="生徒の名前（1行に1人）" placeholder="山田 花子&#10;佐藤 太郎">' + esc(namesText) + '</textarea>' +
      '<div class="btn-row">' + (classFiles.length ? '<button class="btn small" data-act="dist-fromclass">クラスの記録の名前を入れる</button>' : '') +
      '<button class="btn small" data-act="dist-save">名前を保存</button></div></details>';
    if (!names.length) return h + '</section>';
    h += '<div class="btn-row dist-nav"><button class="btn small" data-act="dist-move" data-d="-1"' + (st <= 1 ? ' disabled' : '') + '>← 前の' + DIST_COLS + unit + '</button>' +
      '<span class="small muted">' + noLabel(Ls[0]) + '〜' + noLabel(Ls[Ls.length - 1]) + '</span>' +
      '<button class="btn small" data-act="dist-move" data-d="1"' + (st + DIST_COLS > n ? ' disabled' : '') + '>次の' + DIST_COLS + unit + ' →</button></div>' +
      '<div class="dist-sheet"><h3 class="dist-title">プリント配布・回収チェック表（' + esc(lv.name) + '）</h3>' +
      '<p class="dist-legend small">配＝配った　○＝回収した　　作成日 ' + ymd(new Date()) + '</p>' +
      '<div class="table-wrap"><table class="dist-table"><thead><tr><th>名前</th>' +
      Ls.map(function (L) { return '<th>' + esc(noLabel(L)) + '</th>'; }).join("") + '</tr></thead><tbody>';
    names.forEach(function (nm) {
      h += '<tr><th scope="row">' + esc(nm) + '</th>' + Ls.map(function (L) {
        var v = marks[lv.key + "|" + L.no + "|" + nm] || 0;
        return '<td><button class="dist-cell m' + v + '" data-act="dist-cell" data-no="' + L.no + '" data-name="' + esc(nm) + '" aria-label="' + esc(nm) + ' ' + esc(noLabel(L)) + '">' + ["", "配", "○"][v] + '</button></td>';
      }).join("") + '</tr>';
    });
    h += '<tr class="dist-sum"><th scope="row">回収</th>' + Ls.map(function (L) {
      var c = names.filter(function (nm) { return marks[lv.key + "|" + L.no + "|" + nm] === 2; }).length;
      return '<td>' + c + '/' + names.length + '</td>';
    }).join("") + '</tr></tbody></table></div></div>' +
      '<div class="btn-row"><button class="btn" data-act="dist-print">この表を印刷する</button></div></section>';
    return h;
  }
  function distClick(el, rr) {
    var act = el.dataset.act;
    if (!/^dist-/.test(act)) return false;
    var lv = levelOf(rr.level);
    if (act === "dist-save" || act === "dist-fromclass") {
      var ta = view.querySelector("textarea[data-distnames]"), t = ta ? ta.value : "";
      if (act === "dist-fromclass") {
        var have = t.split(/\n/).map(function (x) { return x.trim(); });
        classFiles.forEach(function (f) { if (have.indexOf(f.name) < 0) t = (t.replace(/\s+$/, "") + "\n" + f.name).replace(/^\n/, ""); });
      }
      try { localStorage.setItem("kokugo:v2:distnames", t); } catch (e) { /* 続ける */ }
      toast("名前を保存しました（" + distNames().length + "人）");
    } else if (act === "dist-move") {
      var ss = distGet("kokugo:v2:diststart", {});
      ss[lv.key] = Math.max(1, distStart(lv) + Number(el.dataset.d) * DIST_COLS);
      distSet("kokugo:v2:diststart", ss);
    } else if (act === "dist-cell") {
      var m = distGet("kokugo:v2:dist", {}), k = lv.key + "|" + el.dataset.no + "|" + el.dataset.name, v = ((m[k] || 0) + 1) % 3;
      if (v) m[k] = v; else delete m[k];
      distSet("kokugo:v2:dist", m);
    } else if (act === "dist-print") {
      document.body.classList.add("printing-dist");
      window.print();
      document.body.classList.remove("printing-dist");
      return true;
    }
    var y = window.scrollY; render(); window.scrollTo(0, y);
    return true;
  }

  // ------------------------------------------------------------ おうちの人と読む「親子で1問」

  // 保護者が画面を見ながら、長文の1問をヒントつきで出題する。step 0=問題 1=考え方のヒント 2=根拠の場所 3=答え
  // 授業の記録は変えない。いっしょに解いた日を kokugo:v2:oyako に { "YYYY-MM-DD": 回数 } で残す
  var oy = { lv: null, no: null, q: 0, step: 0 };
  function oyDefault(lv) {
    var best = null;
    lv.lessons.forEach(function (L) { var st = load(L); if (st.read || st.kanji.graded || st.goku.graded || Object.keys(st.q).length) best = L; });
    return (best || lv.lessons[0]).no;
  }
  function renderOyako(lv) {
    if (oy.lv !== lv.key) oy = { lv: lv.key, no: oyDefault(lv), q: 0, step: 0 };
    var L = lessonOf(lv.key, oy.no) || lv.lessons[0], P = L.passage, Q = P.questions[oy.q % P.questions.length];
    var ev = Q.evidence || [], lo = Math.min(Q.u[0], ev.length ? Math.min.apply(null, ev.map(function (e) { return e.s; })) : Q.u[0]) - 2,
      hi = Math.max(Q.u[1], ev.length ? Math.max.apply(null, ev.map(function (e) { return e.e; })) : Q.u[1]) + 2;
    lo = Math.max(1, lo); hi = Math.min(P.lines.length, hi);
    var h = '<section class="hero"><h1>👪 親子で1問</h1><p class="muted">おうちの人が画面を見ながら、長文の問題を1問いっしょに解くページです。答えをすぐに言わず、下のヒントを1つずつ出してあげてください。</p></section>' +
      '<section class="panel"><label class="small">長文をえらぶ<select data-oy-no class="pc-sel">' + lv.lessons.map(function (x) {
        return '<option value="' + x.no + '"' + (x.no === L.no ? ' selected' : '') + '>' + esc(noLabel(x)) + '「' + esc(x.passage.title) + '」</option>';
      }).join("") + '</select></label><div class="btn-row"><button class="btn small" data-act="oy-next">ほかの問題にする（' + (oy.q % P.questions.length + 1) + '/' + P.questions.length + '問め）</button></div></section>';
    h += '<section class="panel oy-card"><p class="small muted">' + esc(noLabel(L)) + '「' + esc(P.title) + '」　問' + Q.kanji + '（' + esc(Q.kind) + '）</p>' +
      '<p class="oy-say">🗣 <b>読み上げてあげましょう</b></p><p class="oy-prompt">' + esc(Q.prompt) + '</p><div class="oy-lines">';
    for (var n = lo; n <= hi; n++) {
      h += '<p><span class="oy-ln">' + n + '</span>' + P.lines[n - 1].map(function (g) {
        var cls = [];
        g.tags.forEach(function (t) {
          if (t === "u" + Q.no) cls.push("oy-u");
          if (oy.step >= 2 && ev.some(function (e) { return e.tag === t; })) cls.push("oy-ev");
        });
        return cls.length ? '<span class="' + cls.join(" ") + '">' + esc(g.t) + '</span>' : esc(g.t);
      }).join("") + '</p>';
    }
    h += '</div><ol class="oy-choices">' + Q.choices.map(function (c) {
      return '<li' + (oy.step >= 3 && c.ok ? ' class="ok"' : '') + '><b>' + c.kana + '</b> ' + esc(c.parts.join("")) + '</li>';
    }).join("") + '</ol>';
    var steps = [
      ["ヒント1：考え方", Q.point ? Q.point : "傍線部のすぐ前とあとに、気持ちや理由が書かれていないか、いっしょにさがしてみよう。"],
      ["ヒント2：根拠の場所", ev.length ? ev.map(function (e) { return lineLabel(e.s, e.e); }).join("・") + "を読んでみよう（色がついた所）。" + "　声かけ例：「ここに書いてあることと同じ選択肢はどれかな？」" : "傍線部の前後10行を読んでみよう。"],
      ["答え", "正解は " + Q.answer + "。" + (Q.choices.filter(function (c) { return c.ok; })[0] || {}).why]
    ];
    h += '<div class="oy-steps">' + steps.map(function (st2, i) {
      return oy.step > i ? '<div class="oy-step open"><b>' + st2[0] + '</b><p>' + esc(st2[1] || "") + '</p></div>' : '';
    }).join("") + '</div>';
    if (oy.step < 3) h += '<div class="btn-row"><button class="btn primary" data-act="oy-step">' + steps[oy.step][0] + 'を見せる</button></div>';
    else h += '<p class="small">💬 さいごに「どうしてその答えにしたの？」と聞いて、根拠の行を指でさしてもらいましょう。</p><div class="btn-row"><button class="btn primary" data-act="oy-done">いっしょに解いた！</button><button class="btn" data-act="oy-next">もう1問</button></div>';
    h += '<div class="btn-row"><button class="btn small" data-act="oy-print">🖨 この1問をカードで印刷（ヒント・答えはおりかえし）</button></div>';
    // 印刷用カード：上半分＝問題、下半分＝ヒントと答え（点線で山おりにする）
    var lineHTML = function (n, showEv) {
      return '<p><span class="oy-ln">' + n + '</span>' + P.lines[n - 1].map(function (g) {
        var u = g.tags.indexOf("u" + Q.no) >= 0, e = showEv && ev.some(function (x) { return g.tags.indexOf(x.tag) >= 0; });
        return u || e ? '<span class="' + (u ? 'oy-u ' : '') + (e ? 'oy-evp' : '') + '">' + esc(g.t) + '</span>' : esc(g.t);
      }).join("") + '</p>';
    };
    // 印刷では、傍線部（前後1行）と根拠の行だけを出し、とんだ所は「⋯」でつなぐ
    var keep = {};
    for (var n3 = Q.u[0] - 1; n3 <= Q.u[1] + 1; n3++) keep[n3] = 1;
    ev.forEach(function (e) { for (var n4 = e.s; n4 <= e.e; n4++) keep[n4] = 1; });
    var body = "", prev = 0;
    Object.keys(keep).map(Number).sort(function (a, b) { return a - b; }).forEach(function (n2) {
      if (n2 < 1 || n2 > P.lines.length) return;
      if (prev && n2 > prev + 1) body += '<p class="oy-gap">⋯</p>';
      body += lineHTML(n2, false); prev = n2;
    });
    h += '<div class="oy-print" aria-hidden="true"><div class="oy-half"><h2>きょうの1問　' + esc(noLabel(L)) + '「' + esc(P.title) + '」　問' + Q.kanji + '（' + esc(Q.kind) + '）</h2>' +
      '<p class="oy-prompt">' + esc(Q.prompt) + '</p><div class="oy-lines">' + body + '</div><ol class="oy-choices">' +
      Q.choices.map(function (c) { return '<li><b>' + c.kana + '</b> ' + esc(c.parts.join("")) + '</li>'; }).join("") + '</ol><p class="oy-ans">答え（　　　）　根拠は　　　行目</p></div>' +
      '<div class="oy-fold">✂ - - - - - - - ここで山おり（下はおうちの人用）- - - - - - -</div><div class="oy-half oy-back">' +
      steps.map(function (st2) { return '<div class="oy-step"><b>' + st2[0] + '</b><p>' + esc(st2[1] || "") + '</p></div>'; }).join("") +
      '<p class="small">声かけ例：「どうしてその答えにしたの？」「その行を指でさしてみて」</p></div></div>';
    var log = {}; try { log = JSON.parse(localStorage.getItem("kokugo:v2:oyako")) || {}; } catch (e) { log = {}; }
    var days = Object.keys(log).length;
    return h + '</section>' + (days ? '<p class="small muted">これまで ' + days + '日、親子で解きました。</p>' : '') +
      '<div class="pager"><a class="btn" href="#/level/' + lv.key + '">← 学習の一覧へ</a></div>';
  }
  function oyClick(el, rr) {
    var act = el.dataset.act;
    if (!/^oy-/.test(act)) return false;
    if (act === "oy-print") { document.body.classList.add("printing-oy"); window.print(); document.body.classList.remove("printing-oy"); return true; }
    if (act === "oy-step") oy.step = Math.min(3, oy.step + 1);
    else if (act === "oy-next") { oy.q++; oy.step = 0; window.scrollTo(0, 0); }
    else if (act === "oy-done") {
      var log = {}; try { log = JSON.parse(localStorage.getItem("kokugo:v2:oyako")) || {}; } catch (e) { log = {}; }
      var d = ymd(new Date()); log[d] = (log[d] || 0) + 1;
      try { localStorage.setItem("kokugo:v2:oyako", JSON.stringify(log)); } catch (e) { /* 続ける */ }
      markStudied(); toast("おつかれさま！ 今日は" + log[d] + "問いっしょに解きました");
      oy.q++; oy.step = 0; window.scrollTo(0, 0);
    }
    var y = window.scrollY; render(); if (act === "oy-step") window.scrollTo(0, y);
    return true;
  }
  view.addEventListener("change", function (e) {
    if (e.target.dataset && e.target.dataset.oyNo !== undefined) { oy.no = +e.target.value; oy.q = 0; oy.step = 0; render(); }
  });

  // ------------------------------------------------------------ 語句の使い方作文カード

  // 語句テストでまちがえた（意味のある）ことわざ・慣用句などで短い文を作り、意味・例文とくらべて ○△× を自分でつける。1回5枚。
  // 記録は kokugo:v2:gokusaku に { "<回のキー>|<問の番号>": { t: 作った文, s: "○"/"△"/"×", d: 日付 } }
  var sk = { lv: null, items: null, pos: 0, shown: false, text: "", ok: 0 };
  function skAll() { try { return JSON.parse(localStorage.getItem("kokugo:v2:gokusaku")) || {}; } catch (e) { return {}; } }
  function skPhrase(it) { return it.q.map(function (g) { return g.t; }).join("").replace(/（[\s　]*）|□/, it.a); }
  function skList(lv) {
    var out = [], done = skAll();
    lv.lessons.forEach(function (L) {
      var s = load(L).goku, idx = 0;
      L.goku.sections.forEach(function (sec) {
        sec.items.forEach(function (it) {
          var i = idx++;
          if (!s.graded || s.over[i] || !it.mean || isRight(it, s.ans[i])) return;
          var k = key(L) + "|" + i, d = done[k];
          out.push({ L: L, it: it, sec: sec.name, k: k, w: d ? (d.s === "○" ? 0 : 1) : 2, r: Math.random() });
        });
      });
    });
    return out.sort(function (a, b) { return b.w - a.w || a.r - b.r; });
  }
  function skNew(lv) { sk = { lv: lv.key, items: skList(lv).slice(0, 5), pos: 0, shown: false, text: "", ok: 0 }; }
  function renderSaku(lv) {
    if (sk.lv !== lv.key || !sk.items) skNew(lv);
    var h = '<section class="hero"><h1>✍️ 語句の使い方作文カード</h1><p class="muted">語句テストでまちがえたことわざ・慣用句などを使って、短い文を作ろう。意味に合った場面で使えているかを、意味や例文とくらべて自分で○△×をつけます。</p></section>';
    var back = '<div class="pager"><a class="btn" href="#/level/' + lv.key + '">← 学習の一覧へ</a></div>';
    if (!sk.items.length) return h + '<section class="panel"><p class="muted">まだカードはありません。授業の語句テスト（ことわざ・慣用句など）で答え合わせをすると、まちがえた語句がここに集まります。</p><p class="small"><a href="#/usage">使い方クイズ</a>で、正しい使い方の文を選ぶ練習もできます。</p></section>' + back;
    if (sk.pos >= sk.items.length) {
      return h + '<section class="panel"><h2>' + sk.items.length + '枚中 ○ ' + sk.ok + '枚</h2><p class="muted">自分で文を作れた語句は、テストでも思い出しやすくなります。△や×の語句は、意味をもう一度読んでから、別の場面で文を作ってみよう。</p>' +
        '<div class="btn-row"><button class="btn primary" data-act="sk-again">もう5枚</button></div></section>' + back;
    }
    var x = sk.items[sk.pos], ph = skPhrase(x.it), ex = USAGE_Q.filter(function (u) { return u.w === ph; })[0];
    h += '<p class="muted small drill-meta">' + (sk.pos + 1) + ' / ' + sk.items.length + '枚　' + esc(noLabel(x.L)) + '（' + esc(x.sec) + '）</p>' +
      '<div class="panel sk-card"><p class="sk-phrase">' + esc(ph) + '</p><p class="sk-mean"><span>意味</span>' + esc(x.it.mean) + '</p>' +
      '<label class="small">「' + esc(ph) + '」を使って短い文を作ろう<textarea data-sk rows="2" maxlength="100"' + (sk.shown ? ' disabled' : '') + '>' + esc(sk.text) + '</textarea></label>';
    if (!sk.shown) h += '<div class="btn-row"><button class="btn primary" data-act="sk-show">例文・チェックとくらべる</button></div>';
    else {
      var used = sk.text && sk.text.indexOf(ph.replace(/[をがにはで].*$/, "").slice(0, 2)) >= 0;
      h += '<div class="msg hint"><b>あなたの文：</b>' + esc(sk.text || "（書いていません）") +
        (ex ? '<br><b>例文：</b>' + esc(ex.ok) : '') +
        '<ul class="sk-check small"><li>' + (used ? '✓ ' : '') + '語句をそのまま（形を大きく変えずに）使っている</li><li>上の「意味」に合う場面になっている</li><li>だれが・どうした が分かる文になっている</li></ul></div>' +
        '<p class="small">' + (ex ? '意味と例文' : '意味と上のチェック') + 'にくらべて、うまく使えたかな？</p><div class="btn-row rw-self">' +
        ['○', '△', '×'].map(function (m) { return '<button class="btn" data-act="sk-self" data-s="' + m + '">' + m + '</button>'; }).join("") + '</div>';
    }
    return h + '</div>' + back;
  }
  view.addEventListener("input", function (e) { if (e.target.dataset && e.target.dataset.sk !== undefined) sk.text = e.target.value; });
  function skClick(el, rr) {
    var act = el.dataset.act;
    if (!/^sk-/.test(act)) return false;
    var lv = levelOf(rr.level);
    if (act === "sk-again") skNew(lv);
    else if (act === "sk-show") { var ta = view.querySelector("textarea[data-sk]"); if (ta) sk.text = ta.value.trim(); sk.shown = true; }
    else if (act === "sk-self" && sk.shown) {
      var x = sk.items[sk.pos], a = skAll();
      a[x.k] = { t: sk.text, s: el.dataset.s, d: ymd(new Date()) };
      try { localStorage.setItem("kokugo:v2:gokusaku", JSON.stringify(a)); } catch (e) { /* 続ける */ }
      if (el.dataset.s === "○") sk.ok++;
      sk.pos++; sk.shown = false; sk.text = "";
      if (sk.pos >= sk.items.length) markStudied();
      window.scrollTo(0, 0);
    }
    render();
    return true;
  }

  // ------------------------------------------------------------ 長文の時間配分練習

  // 1題の長文を「読む」と「解く」に分けて時間を計り、目安（読む＝1分あたり PACE_CPM 字、解く＝1問 PACE_QSEC 秒）とくらべる。
  // 授業の記録（答え）は変えない。記録は kokugo:v2:pace に [{ lv, no, read, solve, ok, n, d }]（最新100件）
  var PACE_CPM = { kiso: 450, hatten: 550 }, PACE_QSEC = 90;
  var pc = { lv: null, no: null, phase: "pick", t0: 0, read: 0, solve: 0, picks: {} };
  function paceLog() { try { return JSON.parse(localStorage.getItem("kokugo:v2:pace")) || []; } catch (e) { return []; } }
  function paceCpm(lv) { return PACE_CPM[lv.key] || (/hatten/.test(lv.key) ? 550 : 450); }
  function paceTarget(lv, L) { return { read: Math.round(passageChars(L) / paceCpm(lv) * 60), solve: L.passage.questions.length * PACE_QSEC }; }
  function paceCmp(sec, target) {
    var r = sec / target;
    return r <= 1 ? '<span class="pc-ok">目安以内</span>' : r <= 1.3 ? '<span class="pc-mid">目安より少し長い</span>' : '<span class="pc-ng">目安より長い</span>';
  }
  function renderPace(lv) {
    if (pc.lv !== lv.key) pc = { lv: lv.key, no: null, phase: "pick", t0: 0, read: 0, solve: 0, picks: {} };
    var h = '<section class="hero"><h1>⏱ 長文の時間配分練習</h1><p class="muted">本番では「読む時間」と「解く時間」の配分が大切です。1題を、読み終わるまでと解き終わるまでに分けて計り、目安の時間とくらべます（読む：1分あたり' + paceCpm(lv) + '字、解く：1問' + PACE_QSEC + '秒）。授業の答えの記録は変わりません。</p></section>';
    var back = '<div class="pager"><a class="btn" href="#/level/' + lv.key + '">← 学習の一覧へ</a></div>';
    var log = paceLog().filter(function (x) { return x.lv === lv.key; });
    if (pc.phase === "pick") {
      var doneNo = {}; log.forEach(function (x) { doneNo[x.no] = 1; });
      var def = (lv.lessons.filter(function (L) { return !doneNo[L.no]; })[0] || lv.lessons[0]).no;
      h += '<section class="panel"><label class="small">練習する長文<select data-pace-no class="pc-sel">' + lv.lessons.map(function (L) {
        var t = paceTarget(lv, L);
        return '<option value="' + L.no + '"' + (L.no === def ? ' selected' : '') + '>' + esc(noLabel(L)) + '「' + esc(L.passage.title) + '」（' + passageChars(L) + '字・' + L.passage.questions.length + '問・目安' + mmss(t.read + t.solve) + '）' + (doneNo[L.no] ? ' ✓' : '') + '</option>';
      }).join("") + '</select></label><div class="btn-row"><button class="btn primary" data-act="pc-start">読み始める（計測スタート）</button></div></section>';
      if (log.length) {
        h += '<section class="panel record"><h2>これまでの時間配分</h2><div class="table-wrap"><table class="dl-table"><thead><tr><th>日付</th><th>' + (lv.unit || '回') + '</th><th>読む</th><th>解く</th><th>正解</th></tr></thead><tbody>' +
          log.slice(-10).reverse().map(function (x) {
            var L = lessonOf(lv.key, x.no), t = L ? paceTarget(lv, L) : null;
            return '<tr><td>' + esc(x.d.slice(5).replace("-", "/")) + '</td><td>' + (L ? esc(noLabel(L)) : x.no) + '</td><td>' + mmss(x.read) + (t ? '<br><small>' + paceCmp(x.read, t.read) + '</small>' : '') + '</td><td>' + mmss(x.solve) + (t ? '<br><small>' + paceCmp(x.solve, t.solve) + '</small>' : '') + '</td><td>' + x.ok + '/' + x.n + '</td></tr>';
          }).join("") + '</tbody></table></div></section>';
      }
      return h + back;
    }
    var L = lessonOf(lv.key, pc.no), t = paceTarget(lv, L);
    if (pc.phase === "read") {
      return h + '<div class="timer running pc-bar" data-timer-start="' + pc.t0 + '" data-countup="1">📖 読んでいます <b class="timer-left">0:00</b><span class="small">目安 ' + mmss(t.read) + '</span>' +
        '<button class="btn small primary" data-act="pc-read-done">読み終わった</button></div>' + renderPassage(L.passage, {}) +
        '<div class="btn-row"><button class="btn primary" data-act="pc-read-done">読み終わった → 設問へ</button><button class="btn" data-act="pc-cancel">やめる</button></div>';
    }
    if (pc.phase === "solve") {
      h += '<div class="timer running pc-bar" data-timer-start="' + pc.t0 + '" data-countup="1">✏️ 解いています <b class="timer-left">0:00</b><span class="small">目安 ' + mmss(t.solve) + '</span>' +
        '<button class="btn small primary" data-act="pc-solve-done">解き終わった</button></div>' +
        '<details class="pc-text"><summary>本文を見る（読み返してもよい）</summary>' + renderPassage(L.passage, {}) + '</details>';
      L.passage.questions.forEach(function (Q) {
        h += '<section class="panel pc-q"><p><b>問' + Q.kanji + '</b>（' + esc(Q.kind) + '）' + esc(Q.prompt) + '</p><div class="pc-choices">' +
          Q.choices.map(function (c) { return '<button class="pc-choice' + (pc.picks[Q.no] === c.kana ? ' on' : '') + '" data-act="pc-pick" data-q="' + Q.no + '" data-k="' + c.kana + '"><b>' + c.kana + '</b> ' + esc(c.parts.join("")) + '</button>'; }).join("") + '</div></section>';
      });
      return h + '<div class="btn-row"><button class="btn primary" data-act="pc-solve-done">解き終わった</button><button class="btn" data-act="pc-cancel">やめる</button></div>';
    }
    // 結果
    var ok = 0, n = L.passage.questions.length;
    L.passage.questions.forEach(function (Q) { if (pc.picks[Q.no] === Q.answer) ok++; });
    var total = pc.read + pc.solve, tt = t.read + t.solve, rr = Math.round(pc.read / Math.max(1, total) * 100);
    var tip = pc.read > t.read * 1.3 && pc.solve <= t.solve ? "読むのに時間がかかっています。段落ごとに「だれが・何を」をつかみながら、止まらずに読む練習をしよう。" :
      pc.solve > t.solve * 1.3 && pc.read <= t.read ? "解くのに時間がかかっています。傍線部の前後10行に根拠をしぼり、選択肢は区切って×を消していこう。" :
      total <= tt && ok * 2 < n ? "時間内に終わりましたが、正解が少なめです。急ぎすぎず、選ぶ前に根拠を本文で確かめよう。" :
      total <= tt ? (ok === n ? "時間内に全問正解！この配分を本番でも使おう。" : "時間内に解けました。まちがえた問題の根拠を確かめよう。") :
      "読む時間・解く時間の両方が目安より長めです。まずは解く手順（根拠をさがす→区切る→×を消す）を決めておこう。";
    return h + '<section class="panel pc-result"><h2>' + esc(noLabel(L)) + '「' + esc(L.passage.title) + '」の時間配分</h2>' +
      '<table class="dl-table"><thead><tr><th></th><th>かかった時間</th><th>目安</th><th></th></tr></thead><tbody>' +
      '<tr><td>読む</td><td>' + mmss(pc.read) + '</td><td>' + mmss(t.read) + '</td><td>' + paceCmp(pc.read, t.read) + '</td></tr>' +
      '<tr><td>解く</td><td>' + mmss(pc.solve) + '</td><td>' + mmss(t.solve) + '</td><td>' + paceCmp(pc.solve, t.solve) + '</td></tr>' +
      '<tr><td>合計</td><td>' + mmss(total) + '</td><td>' + mmss(tt) + '</td><td>' + paceCmp(total, tt) + '</td></tr></tbody></table>' +
      '<div class="pc-split" aria-label="読む時間と解く時間の割合"><i style="width:' + rr + '%">読む ' + rr + '%</i><i>解く ' + (100 - rr) + '%</i></div>' +
      '<p><b>正解 ' + ok + ' / ' + n + '問</b>　' + L.passage.questions.map(function (Q) { return '問' + Q.kanji + (pc.picks[Q.no] === Q.answer ? '○' : '×（正解' + Q.answer + '）'); }).join("　") + '</p>' +
      '<p class="msg hint">💡 ' + tip + '</p><div class="btn-row"><a class="btn" href="' + path(L, "result") + '">この回の解説を見る</a><button class="btn primary" data-act="pc-again">別の長文で練習</button></div></section>' + back;
  }
  function paceClick(el, rr) {
    var act = el.dataset.act;
    if (!/^pc-/.test(act)) return false;
    var lv = levelOf(rr.level), now = Date.now();
    if (act === "pc-start") { var sel = view.querySelector("select[data-pace-no]"); pc.no = sel ? +sel.value : lv.lessons[0].no; pc.phase = "read"; pc.t0 = now; pc.picks = {}; }
    else if (act === "pc-read-done" && pc.phase === "read") { pc.read = Math.round((now - pc.t0) / 1000); pc.phase = "solve"; pc.t0 = now; }
    else if (act === "pc-pick" && pc.phase === "solve") { pc.picks[el.dataset.q] = el.dataset.k; var y = window.scrollY; render(); window.scrollTo(0, y); return true; }
    else if (act === "pc-solve-done" && pc.phase === "solve") {
      var L = lessonOf(lv.key, pc.no), un = L.passage.questions.filter(function (Q) { return !pc.picks[Q.no]; }).length;
      if (un && !el.dataset.sure) { el.dataset.sure = "1"; toast("まだ答えていない問題が" + un + "問あります。もう一度押すと終わります"); return true; }
      pc.solve = Math.round((now - pc.t0) / 1000); pc.phase = "result";
      var ok = 0; L.passage.questions.forEach(function (Q) { if (pc.picks[Q.no] === Q.answer) ok++; });
      var log = paceLog(); log.push({ lv: lv.key, no: pc.no, read: pc.read, solve: pc.solve, ok: ok, n: L.passage.questions.length, d: ymd(new Date()) });
      try { localStorage.setItem("kokugo:v2:pace", JSON.stringify(log.slice(-100))); } catch (e) { /* 続ける */ }
      markStudied();
    }
    else if (act === "pc-cancel" || act === "pc-again") { pc.phase = "pick"; }
    else return true;
    render(); window.scrollTo(0, 0);
    return true;
  }

  // ------------------------------------------------------------ 漢字の「にた字」くらべカード

  // 漢字テストの「書き取り」で、何か書いたのにまちがえた答えを集め、正しい字とならべたカードにする（記録は読むだけ）。
  // 正しい答えにない字（書いた答えの側）と、書いた答えにない字（正しい側）に色をつける。
  function kcmpList(lv) {
    var out = [];
    lv.lessons.forEach(function (L) {
      var st = load(L), s = st.kanji, idx = 0;
      L.kanji.sections.forEach(function (sec) {
        sec.items.forEach(function (it) {
          var i = idx++;
          if (sec.name !== "漢字の書き取り" || !s.graded || s.over[i]) return;
          var a = (s.ans[i] || "").trim();
          if (!a || isRight(it, a) || !/[\u4e00-\u9fff々]/.test(a)) return;
          out.push({ L: L, it: it, a: a });
        });
      });
    });
    return out;
  }
  function kcmpMark(x, other) {
    var same = x.length === other.length;
    return x.split("").map(function (c, i) { return (same ? other.charAt(i) !== c : other.indexOf(c) < 0) ? '<b class="kc-diff">' + esc(c) + '</b>' : esc(c); }).join("");
  }
  function renderKcmp(lv) {
    var list = kcmpList(lv);
    var h = '<section class="hero"><h1>🔍 漢字の「にた字」くらべカード</h1><p class="muted">漢字テストの書き取りで、書いたけれどまちがえた字を、正しい字とならべました。色のついた字がちがうところです。印刷して、正しい字を見ながら練習しよう。</p></section>';
    var back = '<div class="pager"><a class="btn" href="#/level/' + lv.key + '">← 学習の一覧へ</a></div>';
    if (!list.length) return h + '<section class="panel"><p class="muted">まだカードはありません。授業の漢字テストで答え合わせをすると、書き取りでまちがえた字がここに集まります（ひらがなだけの答えはのぞきます）。</p></section>' + back;
    h += '<div class="btn-row"><button class="btn" data-act="kcmp-print">カードを印刷する（' + list.length + '枚）</button></div>' +
      '<div class="kc-sheet"><h2 class="kc-title">漢字の「にた字」くらべカード（' + esc(lv.name) + '）</h2><div class="kc-grid">' +
      list.map(function (x) {
        var q = x.it.q.map(function (g) { return g.u ? '<u>' + esc(g.t) + '</u>' : esc(g.t); }).join("");
        return '<div class="kc-card"><p class="kc-q small">' + esc(noLabel(x.L)) + '　' + q + '</p>' +
          '<div class="kc-pair"><div><span>書いた字</span><p class="kc-ng">' + kcmpMark(x.a, x.it.a) + '</p></div>' +
          '<div><span>正しい字</span><p class="kc-ok">' + kcmpMark(x.it.a, x.a) + '</p></div></div>' +
          '<p class="kc-practice"><span>練習</span><i></i><i></i><i></i></p></div>';
      }).join("") + '</div></div>';
    return h + back;
  }

  // ------------------------------------------------------------ ×の選択肢の書き直し

  // ×の選択肢の×の区切りを、本文（根拠）に合うように自分で書き直し、正解の選択肢とくらべて ○△× を自分でつける。1回5問。
  // 記録は kokugo:v2:rewrite に { "<回のキー>|<問>|<記号>": { t: 書いた文, s: "○"/"△"/"×", d: 日付 } }
  var rw = { lv: null, items: null, pos: 0, shown: false, text: "", ok: 0 };
  function rwAll() { try { return JSON.parse(localStorage.getItem("kokugo:v2:rewrite")) || {}; } catch (e) { return {}; } }
  function rwNew(lv) {
    var all = [], done = rwAll();
    lv.lessons.forEach(function (L) {
      L.passage.questions.forEach(function (Q) {
        Q.choices.forEach(function (c) {
          if (c.ok || !c.parts || c.bad === null || c.bad === undefined || c.parts.length < 2) return;
          var k = key(L) + "|" + Q.no + "|" + c.kana, d = done[k];
          all.push({ L: L, Q: Q, c: c, k: k, w: d ? (d.s === "○" ? 0 : 1) : 2, r: Math.random() });
        });
      });
    });
    all.sort(function (a, b) { return b.w - a.w || a.r - b.r; });
    rw = { lv: lv.key, items: all.slice(0, 5), pos: 0, shown: false, text: "", ok: 0 };
  }
  function renderRewrite(lv) {
    if (rw.lv !== lv.key || !rw.items) rwNew(lv);
    var h = '<section class="hero"><h1>🖊 ×の選択肢の書き直し</h1><p class="muted">×の選択肢の、×になっている部分（下線）を、本文に合うように自分で書き直そう。書けたら正解の選択肢とくらべて、自分で○△×をつけます。</p></section>';
    var back = '<div class="pager"><a class="btn" href="#/level/' + lv.key + '">← 学習の一覧へ</a></div>';
    if (!rw.items.length) return h + '<p class="muted">問題がありません。</p>' + back;
    if (rw.pos >= rw.items.length) {
      return h + '<section class="panel"><h2>' + rw.items.length + '問中 ○ ' + rw.ok + '問</h2><p class="muted">×の部分を直すと、本文に書いてあることがはっきりします。直した文が正解の選択肢に近ければ、根拠をしっかり読めています。</p>' +
        '<div class="btn-row"><button class="btn primary" data-act="rw-again">もう5問</button></div></section>' + back;
    }
    var x = rw.items[rw.pos], c = x.c;
    h += '<p class="muted small drill-meta">' + (rw.pos + 1) + ' / ' + rw.items.length + '問　' + esc(noLabel(x.L)) + ' 問' + x.Q.kanji + '（' + esc(x.Q.kind) + '）</p>' +
      '<div class="panel"><p class="small muted">' + esc(x.Q.prompt) + '</p>' +
      '<p class="rw-ev"><span>本文（根拠）</span>' + esc(x.Q.evidence.map(function (e) { return e.text; }).join("　")) + '</p>' +
      '<p class="small">×の選択肢 ' + c.kana + '（' + c.type + ' ' + esc(TYPE[c.type].name.replace(/（.*）/, "")) + '）：</p><p class="rw-choice">' +
      c.parts.map(function (pt, i) { return i === c.bad ? '<u class="rw-bad">' + esc(pt) + '</u>' : esc(pt); }).join("") + '</p>' +
      '<label class="small">下線の部分を書き直すと？<textarea data-rw rows="2" maxlength="120"' + (rw.shown ? ' disabled' : '') + '>' + esc(rw.text) + '</textarea></label>';
    if (!rw.shown) {
      h += '<div class="btn-row"><button class="btn primary" data-act="rw-show">正解の選択肢とくらべる</button></div>';
    } else {
      var okc = x.Q.choices.filter(function (y) { return y.ok; })[0];
      h += '<div class="msg hint"><b>あなたの文：</b>' + esc(c.parts.map(function (pt, i) { return i === c.bad ? (rw.text || "（書いていません）") : pt; }).join("")) +
        '<br><b>正解（' + okc.kana + '）：</b>' + esc(okc.parts.join("")) + '<br><span class="small">💡 ' + esc(c.why) + '</span></div>' +
        '<p class="small">正解の選択肢とくらべて、内容が合っていたかな？</p><div class="btn-row rw-self">' +
        ['○', '△', '×'].map(function (m) { return '<button class="btn" data-act="rw-self" data-s="' + m + '">' + m + '</button>'; }).join("") + '</div>';
    }
    return h + '</div>' + back;
  }
  view.addEventListener("input", function (e) { if (e.target.dataset && e.target.dataset.rw !== undefined) rw.text = e.target.value; });
  function rwClick(el, rr) {
    var act = el.dataset.act;
    if (!/^rw-/.test(act)) return false;
    var lv = levelOf(rr.level);
    if (act === "rw-again") rwNew(lv);
    else if (act === "rw-show") { var ta = view.querySelector("textarea[data-rw]"); if (ta) rw.text = ta.value.trim(); rw.shown = true; }
    else if (act === "rw-self" && rw.shown) {
      var x = rw.items[rw.pos], a = rwAll();
      a[x.k] = { t: rw.text, s: el.dataset.s, d: ymd(new Date()) };
      try { localStorage.setItem("kokugo:v2:rewrite", JSON.stringify(a)); } catch (e) { /* 続ける */ }
      if (el.dataset.s === "○") rw.ok++;
      rw.pos++; rw.shown = false; rw.text = "";
      if (rw.pos >= rw.items.length) { markStudied(); logGrade({ lv: lv.key, no: 0, k: "クイズ", ok: rw.ok, n: rw.items.length }); }
      window.scrollTo(0, 0);
    }
    render();
    return true;
  }

  // ------------------------------------------------------------ 題名あてクイズ

  // 長文の最後の段落（主題が出やすいところ。長いときは最後の6行）を読み、題名を4つから選ぶ。
  // ほかの3つは同じレベル・なるべく同じ種類（物語文・説明文など）の長文の題名。ベストは kokugo:v2:titleq に { レベル: 正解数 }
  var tq = { lv: null, items: null, pos: 0, pick: null, ok: 0 };
  // あらすじモード：答え合わせをした長文だけから、本文のかわりに「あらすじ（about）」を見せて題名を選ぶ。
  // ベストは新しいキー kokugo:v2:titleqa に { レベル: 正解数 }
  function tqKey(mode) { return mode === "about" ? "kokugo:v2:titleqa" : "kokugo:v2:titleq"; }
  function tqBest(lv, mode) { try { return (JSON.parse(localStorage.getItem(tqKey(mode))) || {})[lv.key]; } catch (e) { return undefined; } }
  function tqDoneLessons(lv) {
    return lv.lessons.filter(function (L) { var st = load(L); return L.passage.about && L.passage.questions.some(function (Q) { return st.q[Q.no] && st.q[Q.no].graded; }); });
  }
  function tqNew(lv, mode) {
    var ls = lv.lessons, pool = mode === "about" ? tqDoneLessons(lv) : ls;
    var items = shuffle(pool.slice()).slice(0, Math.min(10, pool.length)).map(function (L) {
      var same = shuffle(ls.filter(function (x) { return x !== L && x.passage.kind === L.passage.kind && x.passage.title !== L.passage.title; }));
      var other = shuffle(ls.filter(function (x) { return x !== L && x.passage.kind !== L.passage.kind && x.passage.title !== L.passage.title; }));
      var ds = same.concat(other), titles = [];
      ds.forEach(function (x) { if (titles.length < 3 && titles.indexOf(x.passage.title) < 0) titles.push(x.passage.title); });
      var ps = paragraphs(L.passage), last = ps[ps.length - 1], s0 = Math.max(last.s, last.e - 5);
      if (last.e - last.s < 2 && ps.length > 1) s0 = Math.max(ps[ps.length - 2].s, last.e - 5);
      return { L: L, opts: shuffle(titles.concat([L.passage.title])), s: s0, e: last.e };
    });
    tq = { lv: lv.key, mode: mode || "", items: items, pos: 0, pick: null, ok: 0 };
  }
  function renderTitleQ(lv) {
    if (tq.lv !== lv.key || !tq.items) tqNew(lv);
    var ab = tq.mode === "about", best = tqBest(lv, tq.mode), nDone = tqDoneLessons(lv).length;
    var h = '<section class="hero"><h1>🏷 題名あてクイズ' + (ab ? '<small>（あらすじから）</small>' : '') + '</h1><p class="muted">' +
      (ab ? '答え合わせをした長文の「あらすじ」を読んで、その長文の題名を選ぼう。読んだ内容を思い出しながら、中心になっていることばをさがそう。' : '長文の終わりの部分を読んで、その長文の題名を選ぼう。題名は、話や文章の中心（主題）を短く表していることが多いです。') +
      (best !== undefined ? '<br>ベスト：<b>' + best + ' / ' + tq.items.length + '</b>' : '') + '</p>' +
      '<div class="btn-row tq-mode"><button class="btn small' + (ab ? '' : ' primary') + '" data-act="tq-mode" data-m="" aria-pressed="' + !ab + '">本文の終わりから</button>' +
      '<button class="btn small' + (ab ? ' primary' : '') + '" data-act="tq-mode" data-m="about" aria-pressed="' + ab + '"' + (nDone ? '' : ' disabled') + '>あらすじから（答え合わせした' + nDone + '題）</button></div></section>';
    var back = '<div class="pager"><a class="btn" href="#/level/' + lv.key + '">← 学習の一覧へ</a></div>';
    if (ab && tq.items.length < 1) return h + '<p class="muted">答え合わせをした長文がまだありません。</p>' + back;
    if (!ab && tq.items.length < 4) return h + '<p class="muted">このレベルには、まだ長文が足りません。</p>' + back;
    if (tq.pos >= tq.items.length) {
      return h + '<section class="panel"><h2>' + tq.items.length + '問中 ' + tq.ok + '問 正解</h2>' + (best !== undefined && tq.ok >= best ? '<p class="msg ok">ベスト記録です！</p>' : '') +
        '<p class="muted">説明文・論説文は最後の段落に筆者のまとめが、物語文は終わりの場面に主人公の気持ちの変化が出やすいです。そこから中心の言葉を見つけよう。</p>' +
        '<div class="btn-row"><button class="btn primary" data-act="tq-again">もう一度（ちがう問題）</button></div></section>' + back;
    }
    var x = tq.items[tq.pos], P = x.L.passage, done = tq.pick !== null;
    h += '<p class="muted small drill-meta">' + (tq.pos + 1) + ' / ' + tq.items.length + '問　正解 ' + tq.ok + '　' + esc(P.kind) + '</p>' +
      '<div class="panel"><p class="small muted">' + (ab ? 'あらすじ' : x.s + '〜' + x.e + '行目（文章の終わり）') + '</p><div class="tq-text' + (ab ? ' tq-about' : '') + '">';
    if (ab) h += esc(P.about);
    else P.lines.slice(x.s - 1, x.e).forEach(function (line) { h += esc(line.map(function (g) { return g.t; }).join("")); });
    h += '</div><p class="small">この長文の題名は？</p><div class="tq-opts">';
    x.opts.forEach(function (t, i) {
      var cls = "btn tq-opt";
      if (done) cls += t === P.title ? " right" : i === tq.pick ? " wrong" : "";
      h += '<button class="' + cls + '" data-act="tq-pick" data-i="' + i + '"' + (done ? " disabled" : "") + '>「' + esc(t) + '」</button>';
    });
    h += '</div>';
    if (done) {
      var ok = x.opts[tq.pick] === P.title;
      h += '<p class="' + (ok ? "conj-ok" : "conj-ng") + '">' + (ok ? "○ 正解" : "× 正解は「" + esc(P.title) + "」") + '</p>' +
        (P.about && !ab ? '<p class="small">📖 ' + esc(noLabel(x.L)) + '：' + esc(P.about) + '</p>' : ab ? '<p class="small">📖 ' + esc(noLabel(x.L)) + '　' + esc(P.kind) + '「' + esc(P.title) + '」</p>' : '') +
        '<div class="btn-row"><button class="btn primary" data-act="tq-next">' + (tq.pos < tq.items.length - 1 ? "次へ" : "結果を見る") + '</button>' +
        '<a class="btn" href="' + path(x.L, "read") + '">本文を全部読む</a></div>';
    }
    return h + '</div>' + back;
  }
  function tqClick(el, rr) {
    var act = el.dataset.act;
    if (!/^tq-/.test(act)) return false;
    var lv = levelOf(rr.level);
    if (act === "tq-again") tqNew(lv, tq.mode);
    else if (act === "tq-mode") tqNew(lv, el.dataset.m);
    else if (act === "tq-pick" && tq.pick === null) { tq.pick = +el.dataset.i; var x = tq.items[tq.pos]; if (x.opts[tq.pick] === x.L.passage.title) tq.ok++; }
    else if (act === "tq-next" && tq.pick !== null) {
      tq.pos++; tq.pick = null;
      if (tq.pos >= tq.items.length) {
        var b = {};
        try { b = JSON.parse(localStorage.getItem(tqKey(tq.mode))) || {}; } catch (e) { b = {}; }
        if (b[lv.key] === undefined || tq.ok > b[lv.key]) { b[lv.key] = tq.ok; try { localStorage.setItem(tqKey(tq.mode), JSON.stringify(b)); } catch (e) { /* 続ける */ } }
        markStudied();
        logGrade({ lv: lv.key, no: 0, k: "クイズ", ok: tq.ok, n: tq.items.length });
      }
      window.scrollTo(0, 0);
    }
    render();
    return true;
  }

  // ------------------------------------------------------------ 選択肢の区切り練習

  // 3つ以上の区切り（parts）がある選択肢を8問。文字をタップすると、その字のあとに「／」が入る。
  // 人がつけた区切りとくらべる（「、」の直前に入れた区切りは「、」のあととみなす。「、」のない区切りは前後2字までを○）
  // ベストは kokugo:v2:split に { レベル: 正解数 }
  var sp = { lv: null, items: null, pos: 0, cut: {}, graded: false, ok: 0 };
  function spBest(lv) { try { return (JSON.parse(localStorage.getItem("kokugo:v2:split")) || {})[lv.key]; } catch (e) { return undefined; } }
  function spNew(lv) {
    var all = [];
    lv.lessons.forEach(function (L) {
      L.passage.questions.forEach(function (Q) { Q.choices.forEach(function (c) { if (c.parts && c.parts.length >= 3) all.push({ L: L, Q: Q, c: c }); }); });
    });
    sp = { lv: lv.key, items: shuffle(all).slice(0, 8), pos: 0, cut: {}, graded: false, ok: 0 };
  }
  function spTruth(c) { var t = [], n = 0; c.parts.slice(0, -1).forEach(function (p) { n += p.length; t.push({ at: n, comma: /[、，。]$/.test(p) }); }); return t; }
  function spUser(text, cut) {
    return Object.keys(cut).map(Number).sort(function (a, b) { return a - b; }).map(function (i) {
      var at = i + 1;
      while (at < text.length && /[、，。」]/.test(text[at])) at++;
      return at;
    });
  }
  function spGrade(c, cut) {
    var text = c.parts.join(""), u = spUser(text, cut), used = {}, hit = 0;
    var res = spTruth(c).map(function (t) {
      var w = t.comma ? 0 : 2, f = -1;
      u.forEach(function (x, j) { if (f < 0 && !used[j] && Math.abs(x - t.at) <= w) f = j; });
      if (f >= 0) { used[f] = 1; hit++; }
      return f >= 0;
    });
    var extra = u.filter(function (x, j) { return !used[j]; }).length;
    return { res: res, hit: hit, n: res.length, extra: extra, ok: hit === res.length && !extra };
  }
  function renderSplit(lv) {
    if (sp.lv !== lv.key || !sp.items) spNew(lv);
    var best = spBest(lv);
    var h = '<section class="hero"><h1>／ 選択肢の区切り練習</h1><p class="muted">選択肢は、内容のまとまりごとに区切って本文とくらべるのが消去法の第一歩です。区切りたいところの<b>前の字</b>をタップすると「／」が入ります（もう一度タップで消える）。' +
      (best !== undefined ? '<br>ベスト：<b>' + best + ' / 8</b>' : '') + '</p></section>';
    var back = '<div class="pager"><a class="btn" href="#/level/' + lv.key + '">← 学習の一覧へ</a></div>';
    if (!sp.items.length) return h + '<p class="muted">問題がありません。</p>' + back;
    if (sp.pos >= sp.items.length) {
      return h + '<section class="panel"><h2>' + sp.items.length + '問中 ' + sp.ok + '問 ぴったり</h2>' + (best !== undefined && sp.ok >= best ? '<p class="msg ok">ベスト記録です！</p>' : '') +
        '<p class="muted">区切りは「〜て、」「〜ので、」「〜のは」「〜ことで」のように、意味のまとまりが切りかわるところに入れます。区切ったら、1つずつ本文と照らし合わせて○×をつけよう。</p>' +
        '<div class="btn-row"><button class="btn primary" data-act="sp-again">もう一度（ちがう問題）</button></div></section>' + back;
    }
    var x = sp.items[sp.pos], text = x.c.parts.join(""), g = sp.graded, G = g ? spGrade(x.c, sp.cut) : null;
    h += '<p class="muted small drill-meta">' + (sp.pos + 1) + ' / ' + sp.items.length + '問　ぴったり ' + sp.ok + '　' + esc(noLabel(x.L)) + ' 問' + x.Q.kanji + '（' + esc(x.Q.kind) + '）</p>' +
      '<div class="panel"><p class="small muted">' + esc(x.Q.prompt.replace(/最も適切なもの[\s\S]*$/, "").replace(/。$/, "")) + '。</p>' +
      '<p class="small">選択肢 ' + x.c.kana + ' を ' + x.c.parts.length + 'つのまとまりに区切ろう（「／」を ' + (x.c.parts.length - 1) + 'つ）</p><p class="sp-text">';
    for (var i = 0; i < text.length; i++) {
      h += '<button class="sp-ch" data-act="sp-cut" data-i="' + i + '"' + (g || i === text.length - 1 ? ' disabled' : '') + '>' + esc(text[i]) + '</button>' + (sp.cut[i] ? '<span class="sp-sl">／</span>' : '');
    }
    h += '</p>';
    if (!g) {
      var nc = Object.keys(sp.cut).length;
      h += '<div class="btn-row"><button class="btn primary" data-act="sp-grade"' + (nc ? '' : ' disabled') + '>くらべる</button><span class="muted small">いま「／」' + nc + 'つ</span></div>';
    } else {
      h += '<p class="' + (G.ok ? "conj-ok" : "conj-ng") + '">' + (G.ok ? "○ ぴったり！" : "区切り " + G.hit + " / " + G.n + " か所が同じ" + (G.extra ? "（よけいな「／」が " + G.extra + "つ）" : "")) + '</p>' +
        '<p class="small">区切りの例：</p><ol class="sp-ans">' + x.c.parts.map(function (pt, j) { return '<li>' + esc(pt) + (j < G.res.length ? (G.res[j] ? ' <span class="sp-mk ok">○</span>' : ' <span class="sp-mk ng">←ここで区切る</span>') : '') + '</li>'; }).join("") + '</ol>' +
        (x.c.ok ? '<p class="small">この選択肢は<b>正解（○）</b>です。どのまとまりも本文に根拠があります。</p>' :
          '<p class="small">この選択肢は×で、×になっているのは <b>' + "①②③④⑤"[x.c.bad] + '「' + esc(x.c.parts[x.c.bad]) + '」</b>（' + x.c.type + ' ' + esc(TYPE[x.c.type].name.replace(/（.*）/, "")) + '）。区切ると、どこがちがうかが見つけやすくなります。</p>') +
        '<div class="btn-row"><button class="btn primary" data-act="sp-next">' + (sp.pos < sp.items.length - 1 ? "次へ" : "結果を見る") + '</button></div>';
    }
    return h + '</div>' + back;
  }
  function spClick(el, rr) {
    var act = el.dataset.act;
    if (!/^sp-/.test(act)) return false;
    var lv = levelOf(rr.level);
    if (act === "sp-again") spNew(lv);
    else if (act === "sp-cut" && !sp.graded) { var i = +el.dataset.i; if (sp.cut[i]) delete sp.cut[i]; else sp.cut[i] = 1; }
    else if (act === "sp-grade" && !sp.graded) { sp.graded = true; if (spGrade(sp.items[sp.pos].c, sp.cut).ok) sp.ok++; }
    else if (act === "sp-next" && sp.graded) {
      sp.pos++; sp.cut = {}; sp.graded = false;
      if (sp.pos >= sp.items.length) {
        var b = {};
        try { b = JSON.parse(localStorage.getItem("kokugo:v2:split")) || {}; } catch (e) { b = {}; }
        if (b[lv.key] === undefined || sp.ok > b[lv.key]) { b[lv.key] = sp.ok; try { localStorage.setItem("kokugo:v2:split", JSON.stringify(b)); } catch (e) { /* 続ける */ } }
        markStudied();
        logGrade({ lv: lv.key, no: 0, k: "クイズ", ok: sp.ok, n: sp.items.length });
      }
      window.scrollTo(0, 0);
    }
    render();
    return true;
  }

  // ------------------------------------------------------------ 筆者の考えの段落さがし

  // 説明文・論説文・随筆で「筆者の考え」の設問がある回から5回分。段落を一覧にし、筆者の考えが書いてある段落をすべて選ぶ。
  // 正解は「筆者の考え」の設問の根拠（人がつけた印）がふくまれる段落。結果は kokugo:v2:para に { "<回のキー>": 1 | 0 }
  var paSt = { lv: null, items: null, pos: 0, pick: {}, graded: false, ok: 0 };
  function paAll() { try { return JSON.parse(localStorage.getItem("kokugo:v2:para")) || {}; } catch (e) { return {}; } }
  function paInfo(L) {
    var P = L.passage;
    if (!/論説|説明|随筆/.test(P.kind)) return null;
    var Qs = P.questions.filter(function (Q) { return Q.kind === "筆者の考え"; });
    if (!Qs.length) return null;
    var paras = paragraphs(P), hit = {};
    Qs.forEach(function (Q) { Q.evidence.forEach(function (e) { paras.forEach(function (x, j) { if (e.s <= x.e && e.e >= x.s) hit[j] = true; }); }); });
    paras.forEach(function (x) {
      x.text = P.lines.slice(x.s - 1, x.e).map(function (line) { return line.map(function (g) { return g.t; }).join(""); }).join("").replace(/^[　\s]+/, "");
    });
    var n = Object.keys(hit).length;
    return n && n <= 3 ? { paras: paras, hit: hit, n: n, Q: Qs[0] } : null;
  }
  function paNew(lv) {
    var rec = paAll(), list = [];
    lv.lessons.forEach(function (L) {
      if (!paInfo(L)) return;
      var r = rec[key(L)];
      list.push({ L: L, pri: r === undefined ? 0 : r ? 2 : 1, r: Math.random() });
    });
    list.sort(function (a, b) { return a.pri - b.pri || a.r - b.r; });
    paSt = { lv: lv.key, items: list.slice(0, 5).map(function (x) { return x.L; }), pos: 0, pick: {}, graded: false, ok: 0 };
  }

  function renderPara(lv) {
    if (paSt.lv !== lv.key || !paSt.items) paNew(lv);
    var h = '<section class="hero"><h1>📍 筆者の考えの段落さがし</h1><p class="muted">説明文・論説文では、筆者がいちばん言いたいこと（筆者の考え）が書いてある段落を見つけるのが大切です。段落を読んで、筆者の考えが書いてある段落を選ぼう。</p></section>';
    var back = '<div class="pager"><a class="btn" href="#/level/' + lv.key + '">← 学習の一覧へ</a></div>';
    if (!paSt.items.length) return h + '<p class="muted">このレベルには、この練習に使える長文がまだありません。</p>' + back;
    if (paSt.pos >= paSt.items.length) {
      return h + '<section class="panel"><h2>' + paSt.items.length + '回分のうち ' + paSt.ok + '回 正解</h2><p class="muted">筆者の考えは、最後の段落や最初の段落に書かれることが多く、「つまり」「このように」「〜ではないだろうか」「〜べきだ」などの言葉が目じるしになります。具体例や体験の段落と、まとめの段落を見分けよう。</p>' +
        '<div class="btn-row"><button class="btn primary" data-act="pa-again">もう一度（ちがう長文）</button></div></section>' + back;
    }
    var L = paSt.items[paSt.pos], I = paInfo(L);
    h += '<p class="muted small drill-meta">' + (paSt.pos + 1) + ' / ' + paSt.items.length + '　' + esc(noLabel(L)) + '　' + esc(L.passage.kind + "「" + L.passage.title + "」") + '</p>' +
      '<div class="panel"><p>筆者の考えが書いてある段落を<b>' + I.n + 'つ</b>選んで「答え合わせ」を押そう。</p></div><ol class="rs-list pa-list">';
    I.paras.forEach(function (x, i) {
      var on = !!paSt.pick[i], cls = "rs-item" + (on ? " on" : "");
      if (paSt.graded) cls += I.hit[i] ? (on ? " right" : " miss") : (on ? " wrong" : "");
      h += '<li><button class="' + cls + '" data-act="pa-pick" data-i="' + i + '"' + (paSt.graded ? " disabled" : "") + '><span class="muted small">第' + (i + 1) + '段落（' + lineLabel(x.s, x.e) + '）</span><br>' + esc(x.text) +
        (paSt.graded ? '<span class="rs-tag">' + (I.hit[i] ? (on ? "○ 筆者の考えの段落" : "← 見落とした段落") : (on ? "× この段落ではない" : "")) + '</span>' : '') + '</button></li>';
    });
    h += '</ol>';
    var cnt = Object.keys(paSt.pick).filter(function (k) { return paSt.pick[k]; }).length;
    if (!paSt.graded) {
      h += '<div class="btn-row"><button class="btn primary" data-act="pa-grade"' + (cnt ? "" : " disabled") + '>答え合わせ（' + cnt + ' / ' + I.n + '）</button></div>';
    } else {
      var okc = I.Q.choices.filter(function (c) { return c.ok; })[0];
      h += '<div class="panel"><p class="small">設問「筆者の考え」の正解（' + okc.kana + '）：' + esc(okc.parts.join("")) + '</p><p class="small muted">💡 ' + esc(I.Q.point) + '</p>' +
        '<div class="btn-row"><button class="btn primary" data-act="pa-next">' + (paSt.pos + 1 < paSt.items.length ? "次の長文へ" : "結果を見る") + '</button></div></div>';
    }
    return h + back;
  }

  function paClick(el, rr) {
    var act = el.dataset.act;
    if (!/^pa-/.test(act)) return false;
    var lv = levelOf(rr.level);
    if (act === "pa-again") paNew(lv);
    else if (act === "pa-pick" && !paSt.graded) { var i = +el.dataset.i; paSt.pick[i] = !paSt.pick[i]; }
    else if (act === "pa-grade") {
      var L = paSt.items[paSt.pos], I = paInfo(L);
      var right = I.paras.every(function (x, j) { return !!paSt.pick[j] === !!I.hit[j]; });
      paSt.graded = true;
      if (right) paSt.ok++;
      var a = paAll(); a[key(L)] = right ? 1 : 0;
      try { localStorage.setItem("kokugo:v2:para", JSON.stringify(a)); } catch (e) { /* 続ける */ }
      toast(right ? "○ 正解！" : "× 色のついた段落を見て確かめよう");
    } else if (act === "pa-next") {
      paSt.pos++; paSt.pick = {}; paSt.graded = false;
      if (paSt.pos >= paSt.items.length) { markStudied(); logGrade({ lv: lv.key, no: 0, k: "クイズ", ok: paSt.ok, n: paSt.items.length }); }
      window.scrollTo(0, 0);
    }
    render();
    return true;
  }

  // ------------------------------------------------------------ 理由の文さがし

  // 理由の設問を5問。傍線部の前後10行の文から、理由が書いてある文（根拠の文）をすべて選ぶ。
  // 正解は設問データの根拠（人がつけた印）で決める。「から・ので・ため」は答え合わせのあとに色で示すだけ。
  // 結果は kokugo:v2:reason に { "<回のキー>|<問>": 1（正解）| 0 }
  var rs = { lv: null, mode: "reason", items: null, pos: 0, pick: {}, graded: false, ok: 0 };
  // 同じしくみで「心情の文さがし」（心情の設問の根拠＝気持ちが表れている文）も行う。結果は kokugo:v2:feel
  var RS_MODES = {
    reason: { kinds: ["理由"], store: "kokugo:v2:reason", icon: "🔎", title: "理由の文さがし", what: "理由",
      intro: "「なぜですか」の設問は、選択肢を見る前に、<b>理由が書いてある本文の文</b>を見つけるのが近道です。下の文から、理由になっている文をすべて選ぼう（1〜3文）。",
      tip: "理由は、「〜から」「〜ので」「〜ため」で終わる文や、「なぜなら」「そのため」の前後にあることが多いです。ただし、そうした言葉がなくても理由になっている文もあります。傍線部の前後を、行き来して読もう。" },
    feel: { kinds: ["心情", "心情の変化"], store: "kokugo:v2:feel", icon: "💗", title: "心情の文さがし", what: "気持ち",
      intro: "気持ちを問う設問は、選択肢を見る前に、<b>登場人物の気持ちが表れている本文の文</b>を見つけるのが近道です。気持ちは、言葉だけでなく、行動・表情・会話・情景にも表れます。下の文から、根拠になる文をすべて選ぼう（1〜3文）。",
      tip: "気持ちは「うれしい」「くやしい」のような言葉で書かれるとはかぎりません。「うつむいた」「声がふるえた」などの行動や表情、まわりの景色の書き方にも表れます。傍線部の前後で、その人物がしたこと・言ったことに注目しよう。" }
  };
  function rsAll(mode) { try { return JSON.parse(localStorage.getItem(RS_MODES[mode || "reason"].store)) || {}; } catch (e) { return {}; } }
  // 窓の中の文（「。」で区切る）。根拠の印がある文・傍線部をふくむ文を調べる
  function rsSents(L, Q) {
    function depth(t) { var d = 0; for (var k = 0; k < t.length; k++) { if (/[「『]/.test(t[k])) d++; else if (/[」』]/.test(t[k]) && d > 0) d--; } return d; }
    var tags = Q.evidence.map(function (e) { return e.tag; }), out = [], cur = { t: "", ev: false, u: false, line: Q.window[0] };
    L.passage.lines.slice(Q.window[0] - 1, Q.window[1]).forEach(function (line, i) {
      line.forEach(function (g) {
        g.t.split(/(?<=[。」])/).forEach(function (pt) {
          // 「」の中の「。」では区切らない。会話文（「…」）のあとに次の会話・段落が始まるときは区切る
          if (depth(cur.t) === 0 && /」$/.test(cur.t) && /^[　「『]/.test(pt)) { out.push(cur); cur = { t: "", ev: false, u: false, line: Q.window[0] + i }; }
          if (!cur.t.replace(/[　\s]/g, "")) cur.line = Q.window[0] + i;
          cur.t += pt;
          if (g.tags.some(function (t) { return tags.indexOf(t) >= 0; })) cur.ev = true;
          if (g.tags.indexOf("u" + Q.no) >= 0) cur.u = true;
          if (/。$/.test(pt) && depth(cur.t) === 0) { out.push(cur); cur = { t: "", ev: false, u: false, line: Q.window[0] + i }; }
        });
      });
    });
    if (cur.t.replace(/[　\s]/g, "")) out.push(cur);
    out.forEach(function (x) { x.t = x.t.replace(/^[　\s]+/, ""); });
    return out;
  }
  // 選ぶ候補：根拠の文すべて＋その近くの文（傍線部の文はのぞく）で6文まで。本文の順に並べる
  function rsCands(L, Q) {
    var ss = rsSents(L, Q), ev = [], idx = [];
    ss.forEach(function (x, i) { if (x.ev) ev.push(i); });
    if (!ev.length || ev.length > 3 || ev.some(function (i) { return ss[i].u; })) return null;
    idx = ev.slice();
    for (var d = 1; idx.length < 6 && d < ss.length; d++) {
      ev.forEach(function (i) {
        [i - d, i + d].forEach(function (j) {
          if (idx.length < 6 && j >= 0 && j < ss.length && idx.indexOf(j) < 0 && !ss[j].u && ss[j].t.length > 3) idx.push(j);
        });
      });
    }
    idx.sort(function (a, b) { return a - b; });
    return idx.map(function (i) { return ss[i]; });
  }
  function rsNew(lv, mode) {
    var M = RS_MODES[mode], rec = rsAll(mode), list = [];
    lv.lessons.forEach(function (L) {
      L.passage.questions.forEach(function (Q) {
        if (M.kinds.indexOf(Q.kind) < 0 || !rsCands(L, Q)) return;
        var r = rec[key(L) + "|" + Q.no];
        list.push({ L: L, Q: Q, pri: r === undefined ? 0 : r ? 2 : 1, r: Math.random() });
      });
    });
    list.sort(function (a, b) { return a.pri - b.pri || a.r - b.r; });
    rs = { lv: lv.key, mode: mode, items: list.slice(0, 5), pos: 0, pick: {}, graded: false, ok: 0 };
  }
  function rsMark(t) { return esc(t).replace(/(なぜなら|そのため|から|ので|ため)(?=[、。」）]|だ[。、]|です)/g, '<b class="rs-kw">$1</b>').replace(/^(なぜなら|そのため)/, '<b class="rs-kw">$1</b>'); }

  function renderReason(lv, mode) {
    mode = mode || "reason";
    var M = RS_MODES[mode];
    if (rs.lv !== lv.key || rs.mode !== mode || !rs.items) rsNew(lv, mode);
    var h = '<section class="hero"><h1>' + M.icon + ' ' + M.title + '</h1><p class="muted">' + M.intro + '</p></section>';
    var back = '<div class="pager"><a class="btn" href="#/level/' + lv.key + '">← 学習の一覧へ</a></div>';
    if (!rs.items.length) return h + '<p class="muted">このレベルには、この練習に使える設問がまだありません。</p>' + back;
    if (rs.pos >= rs.items.length) {
      return h + '<section class="panel"><h2>' + rs.items.length + '問中 ' + rs.ok + '問 正解</h2><p class="muted">' + M.tip + '</p>' +
        '<div class="btn-row"><button class="btn primary" data-act="rs-again">もう一度（ちがう問題）</button></div></section>' + back;
    }
    var x = rs.items[rs.pos], L = x.L, Q = x.Q, cands = rsCands(L, Q);
    h += '<p class="muted small drill-meta">' + (rs.pos + 1) + ' / ' + rs.items.length + '問　' + esc(noLabel(L)) + '　' + esc(L.passage.kind + "「" + L.passage.title + "」") + '</p>';
    var qtext = Q.prompt.replace(/最も適切なもの[\s\S]*$/, "").replace(/。$/, "") + "。";
    if (mode === "feel" && Q.prompt.indexOf("とありますが") > 0) qtext = Q.prompt.split("とありますが")[0] + "とありますが、このときの気持ちがわかる文はどれですか。";
    h += '<div class="panel rs-q"><p>' + esc(qtext) + '</p><p class="muted small">' + M.what + 'が書いてある文を、すべて選んで「答え合わせ」を押そう。</p></div><ol class="rs-list">';
    cands.forEach(function (c, i) {
      var on = !!rs.pick[i], cls = "rs-item" + (on ? " on" : "");
      if (rs.graded) cls += c.ev ? (on ? " right" : " miss") : (on ? " wrong" : "");
      h += '<li><button class="' + cls + '" data-act="rs-pick" data-i="' + i + '"' + (rs.graded ? " disabled" : "") + '><span class="muted small">' + c.line + '行目〜</span><br>' +
        (rs.graded && mode === "reason" ? rsMark(c.t) : esc(c.t)) + (rs.graded ? '<span class="rs-tag">' + (c.ev ? (on ? "○ " + M.what + "の文" : "← 見落とした" + M.what + "の文") : (on ? "× 根拠ではない" : "")) + '</span>' : '') + '</button></li>';
    });
    h += '</ol>';
    if (!rs.graded) {
      h += '<div class="btn-row"><button class="btn primary" data-act="rs-grade"' + (Object.keys(rs.pick).some(function (k) { return rs.pick[k]; }) ? "" : " disabled") + '>答え合わせ</button></div>';
    } else {
      var okc = Q.choices.filter(function (c) { return c.ok; })[0];
      h += '<div class="panel"><p class="small">💡 ' + esc(Q.point) + '</p><p class="small muted">この設問の正解（' + okc.kana + '）：' + esc(okc.parts.join("")) + '</p>' +
        '<div class="btn-row"><button class="btn primary" data-act="rs-next">' + (rs.pos + 1 < rs.items.length ? "次の問題へ" : "結果を見る") + '</button></div></div>';
    }
    return h + back;
  }

  function rsClick(el, rr) {
    var act = el.dataset.act;
    if (!/^rs-/.test(act)) return false;
    var lv = levelOf(rr.level);
    var mode = rr.page === "feel" ? "feel" : "reason";
    if (act === "rs-again") rsNew(lv, mode);
    else if (act === "rs-pick" && !rs.graded) { var i = +el.dataset.i; rs.pick[i] = !rs.pick[i]; }
    else if (act === "rs-grade") {
      var x = rs.items[rs.pos], cands = rsCands(x.L, x.Q);
      var right = cands.every(function (c, i) { return !!rs.pick[i] === c.ev; });
      rs.graded = true;
      if (right) rs.ok++;
      var a = rsAll(mode); a[key(x.L) + "|" + x.Q.no] = right ? 1 : 0;
      try { localStorage.setItem(RS_MODES[mode].store, JSON.stringify(a)); } catch (e) { /* 続ける */ }
      toast(right ? "○ 正解！" : "× 色のついた文を見て確かめよう");
    } else if (act === "rs-next") {
      rs.pos++; rs.pick = {}; rs.graded = false;
      if (rs.pos >= rs.items.length) { markStudied(); logGrade({ lv: lv.key, no: 0, k: "クイズ", ok: rs.ok, n: rs.items.length }); }
      window.scrollTo(0, 0);
    }
    render();
    return true;
  }

  // ------------------------------------------------------------ 傍線部の言いかえ練習

  // 「どういうことですか」（内容説明・指示語）の設問を5問。傍線部を自分の言葉で言いかえて書き、正解の選択肢とくらべる。
  // 記録は kokugo:v2:rephrase に { "<回のキー>|<問>": { t: 書いた文, s: "○" | "△" | "×", d: 日付 } }
  var RP_KINDS = ["内容説明", "指示語"];
  var rp = { lv: null, items: null, pos: 0, text: "", shown: false };

  function rpAll() { try { return JSON.parse(localStorage.getItem("kokugo:v2:rephrase")) || {}; } catch (e) { return {}; } }
  function rpUnder(Q) { var m = Q.prompt.match(/「([^」]+)」/); return m ? m[1] : ""; }
  function rpNew(lv) {
    var rec = rpAll(), list = [];
    lv.lessons.forEach(function (L) {
      L.passage.questions.forEach(function (Q) {
        if (RP_KINDS.indexOf(Q.kind) < 0 || !rpUnder(Q)) return;
        var r = rec[key(L) + "|" + Q.no];
        // まだ書いていない設問 → ×・△ だった設問 → ○ の設問 の順
        list.push({ L: L, Q: Q, pri: !r ? 0 : r.s === "○" ? 2 : 1, r: Math.random() });
      });
    });
    list.sort(function (a, b) { return a.pri - b.pri || a.r - b.r; });
    rp = { lv: lv.key, items: list.slice(0, 5), pos: 0, text: "", shown: false };
  }
  // 正解の選択肢の大事な言葉（漢字・カタカナ2字以上）
  function rpWords(s) {
    var out = [];
    (s.match(/[一-龥々]{2,}|[ァ-ヴー]{2,}/g) || []).forEach(function (w) { if (out.indexOf(w) < 0) out.push(w); });
    return out.slice(0, 8);
  }

  function renderRephrase(lv) {
    if (rp.lv !== lv.key || !rp.items) rpNew(lv);
    var rec = rpAll(), cnt = { "○": 0, "△": 0, "×": 0 };
    Object.keys(rec).forEach(function (k) { if (k.indexOf(lv.key === "kiso" ? "kokugo:v2:lesson:" : "kokugo:v2:" + lv.key + ":") === 0 && cnt[rec[k].s] !== undefined) cnt[rec[k].s]++; });
    var h = '<section class="hero"><h1>✏ 傍線部の言いかえ練習</h1><p class="muted">「どういうことですか」の設問は、傍線部を<b>やさしい言葉で言いかえた選択肢</b>が正解です。選択肢を見る前に、自分で言いかえて書いてみよう。書いたら正解の選択肢とくらべます。</p>' +
      '<p class="small muted">これまで：○ ' + cnt["○"] + '　△ ' + cnt["△"] + '　× ' + cnt["×"] + '</p></section>';
    var back = '<div class="pager"><a class="btn" href="#/level/' + lv.key + '">← 学習の一覧へ</a></div>';
    if (!rp.items.length) return h + '<p class="muted">このレベルには、言いかえの設問がまだありません。</p>' + back;
    if (rp.pos >= rp.items.length) {
      return h + '<section class="panel"><h2>5問おわり！</h2><p class="muted">言いかえるときは、①たとえ（比喩）をふつうの言葉にする　②「それ」「この」などが指す内容を入れる　③前後の文から、だれが・何を・どうしたかをおぎなう、の3つを意識しよう。</p>' +
        '<div class="btn-row"><button class="btn primary" data-act="rp-again">もう一度（ちがう問題）</button></div></section>' + back;
    }
    var x = rp.items[rp.pos], L = x.L, Q = x.Q, P = L.passage, okc = Q.choices.filter(function (c) { return c.ok; })[0];
    var excerpt = { kind: P.kind, title: P.title, lines: P.lines.slice(Q.window[0] - 1, Q.window[1]) };
    h += '<p class="muted small drill-meta">' + (rp.pos + 1) + ' / ' + rp.items.length + '問　' + esc(noLabel(L)) + '　問' + Q.kanji + '（' + esc(Q.kind) + '）</p>';
    h += renderPassage(excerpt, { offset: Q.window[0] - 1, active: Q.no, noTap: true, evidence: rp.shown ? Q.evidence.map(function (e) { return e.tag; }) : [], note: "傍線部" + CIRCLED[Q.no] + "の前後10行" });
    h += '<div class="panel rp-box"><p>傍線部' + CIRCLED[Q.no] + '<b class="rp-under">「' + esc(rpUnder(Q)) + '」</b>とは、どういうことですか。自分の言葉で言いかえよう。</p>' +
      '<textarea class="rp-text" data-rp="1" rows="3" placeholder="例：〜ということ。"' + (rp.shown ? " readonly" : "") + '>' + esc(rp.text) + '</textarea>';
    if (!rp.shown) {
      h += '<div class="btn-row"><button class="btn primary" data-act="rp-show">正解の選択肢とくらべる</button></div>';
    } else {
      var ans = okc.parts.join(""), ws = rpWords(ans), mine = rp.text;
      h += '<div class="rp-ans"><p class="small muted">正解（' + okc.kana + '）</p><p><b>' + esc(ans) + '</b></p></div>' +
        '<p class="small">正解の大事な言葉：' + ws.map(function (w) { return '<span class="kw ' + (mine.indexOf(w) >= 0 ? "in" : "out") + '">' + esc(w) + '</span>'; }).join("") + '</p>' +
        '<p class="muted small">ぬりつぶした言葉はあなたの文に入っていた言葉、わくだけの言葉はまだ入っていない言葉です。言葉がちがっても、同じ意味なら大丈夫。</p>' +
        '<p class="small rp-point">💡 ' + esc(Q.point) + '</p>' +
        '<p class="small">本文の色をつけた所が根拠です：' + Q.evidence.map(function (e) { return lineLabel(e.s, e.e); }).join("、") + '</p>' +
        '<p>自分の言いかえは？</p><div class="btn-row rp-self">' +
        ['○', '△', '×'].map(function (m, i) { return '<button class="btn" data-act="rp-self" data-s="' + m + '">' + m + [' 同じ', ' 半分', ' ちがう'][i] + '</button>'; }).join("") + '</div>';
    }
    return h + '</div>' + back;
  }

  function rpClick(el, rr) {
    var act = el.dataset.act;
    if (!/^rp-/.test(act)) return false;
    var lv = levelOf(rr.level);
    if (act === "rp-again") rpNew(lv);
    else if (act === "rp-show") rp.shown = true;
    else if (act === "rp-self") {
      var x = rp.items[rp.pos], a = rpAll();
      a[key(x.L) + "|" + x.Q.no] = { t: rp.text, s: el.dataset.s, d: ymd(new Date()) };
      try { localStorage.setItem("kokugo:v2:rephrase", JSON.stringify(a)); } catch (e) { /* 続ける */ }
      markStudied();
      rp.pos++; rp.text = ""; rp.shown = false;
      if (rp.pos >= rp.items.length) {
        var ok = rp.items.filter(function (y) { var r = a[key(y.L) + "|" + y.Q.no]; return r && r.s === "○"; }).length;
        logGrade({ lv: lv.key, no: 0, k: "クイズ", ok: ok, n: rp.items.length });
      }
      window.scrollTo(0, 0);
    }
    render();
    return true;
  }

  view.addEventListener("input", function (e) {
    if (e.target.dataset && e.target.dataset.rp) rp.text = e.target.value;
  });

  // ------------------------------------------------------------ 接続語さがし

  var CONJ = [
    { k: "逆接", d: "前とは反対・くいちがうことが、あとに続く", w: ["しかし", "だが", "けれども", "ところが", "それでも", "でも"] },
    { k: "順接", d: "前のことが理由・原因で、あとがその結果", w: ["だから", "そのため", "それで", "したがって", "すると"] },
    { k: "言いかえ・まとめ", d: "前のことを、まとめたり言いかえたりする", w: ["つまり", "すなわち", "要するに", "このように"] },
    { k: "理由の説明", d: "あとに、前のことの理由が続く", w: ["なぜなら"] },
    { k: "つけ加え", d: "前のことに、さらにつけ加える", w: ["また", "さらに", "そのうえ", "しかも"] },
    { k: "例を挙げる", d: "前のことの例が、あとに続く", w: ["たとえば"] },
    { k: "話題を変える", d: "話をかえる", w: ["ところで", "さて"] }
  ];

  // 文の頭が「接続語＋、」になっている所をさがす（最大8か所）
  function findConj(L) {
    var lines = L.passage.lines, sents = [], cur = { t: "", line: 1 };
    lines.forEach(function (line, i) {
      line.map(function (g) { return g.t; }).join("").split(/(?<=[。！？])/).forEach(function (piece) {
        if (!cur.t) cur.line = i + 1;
        cur.t += piece;
        if (/[。！？]$/.test(piece)) { sents.push(cur); cur = { t: "", line: i + 2 }; }
      });
    });
    if (cur.t) sents.push(cur);
    var out = [];
    sents.forEach(function (sn, j) {
      var x = sn.t.replace(/^[　\s「」]+/, "");
      CONJ.forEach(function (c, ci) {
        c.w.forEach(function (w) {
          if (out.length < 8 && x.indexOf(w + "、") === 0 && !out.some(function (o) { return o.j === j; })) {
            out.push({ j: j, w: w, ci: ci, line: sn.line, prev: j ? sents[j - 1].t.replace(/^[　\s]+/, "") : "", text: x });
          }
        });
      });
    });
    return out;
  }

  var conjState = { key: null, picks: {} };

  function renderConj(L) {
    var list = findConj(L), k = key(L);
    if (conjState.key !== k) conjState = { key: k, picks: {} };
    var h = '<section class="hero"><h1>🔗 接続語さがし</h1><p class="muted">' + esc(L.levelName + " " + noLabel(L) + "　" + L.passage.kind + "「" + L.passage.title + "」") +
      '。文の頭にある接続語（つなぎの言葉）が、前の文とどんな関係でつないでいるかを選ぼう。</p></section>';
    var back = '<div class="pager"><a class="btn" href="' + path(L, "read") + '">← 長文を読む</a></div>';
    if (!list.length) return h + '<p class="muted">この長文には、文の頭の接続語が見つかりませんでした。</p>' + back;
    var done = 0, ok = 0;
    list.forEach(function (x, i) {
      var pk = conjState.picks[i];
      if (pk !== undefined) { done++; if (pk === x.ci) ok++; }
      h += '<div class="panel conj-item"><p class="muted small">' + x.line + '行目のあたり</p>' +
        (x.prev ? '<p class="conj-prev">' + esc(x.prev.length > 60 ? "…" + x.prev.slice(-60) : x.prev) + '</p>' : '') +
        '<p class="conj-text"><mark>' + esc(x.w) + '</mark>' + esc(x.text.slice(x.w.length, x.w.length + 50)) + (x.text.length > x.w.length + 50 ? "…" : "") + '</p>' +
        '<div class="conj-btns">';
      CONJ.forEach(function (c, ci) {
        var cls = "btn small";
        if (pk !== undefined) cls += ci === x.ci ? " right" : pk === ci ? " wrong" : "";
        h += '<button class="' + cls + '" data-act="conj-pick" data-i="' + i + '" data-c="' + ci + '"' + (pk !== undefined ? " disabled" : "") + '>' + esc(c.k) + '</button>';
      });
      h += '</div>';
      if (pk !== undefined) h += '<p class="small ' + (pk === x.ci ? "conj-ok" : "conj-ng") + '">' + (pk === x.ci ? "○ " : "× ") + '「' + esc(x.w) + '」は' + esc(CONJ[x.ci].k) + '：' + esc(CONJ[x.ci].d) + '</p>';
      h += '</div>';
    });
    if (done === list.length) h += '<div class="msg ' + (ok === list.length ? "ok" : "hint") + '">' + list.length + 'か所のうち ' + ok + 'か所 正解。接続語に注目すると、筆者の言いたいこと（「しかし」のあと・「つまり」のあと）が見つけやすくなります。</div>' +
      '<div class="btn-row"><button class="btn" data-act="conj-again">もう一度</button></div>';
    return h + back;
  }

  function conjClick(el, rr) {
    var act = el.dataset.act;
    if (!/^conj-/.test(act)) return false;
    if (act === "conj-pick" && conjState.picks[+el.dataset.i] === undefined) {
      conjState.picks[+el.dataset.i] = +el.dataset.c;
      var L = lessonOf(rr.level, rr.n), list = L ? findConj(L) : [];
      if (L && Object.keys(conjState.picks).length === list.length) {
        var ok = list.filter(function (x, i) { return conjState.picks[i] === x.ci; }).length;
        markStudied();
        logGrade({ lv: L.level, no: 0, k: "クイズ", ok: ok, n: list.length });
      }
    } else if (act === "conj-again") conjState.picks = {};
    render();
    return true;
  }

  // ------------------------------------------------------------ 段落の並べかえパズル

  // 段落を6つ前後のかたまりにまとめ、ばらばらにして正しい順に並べる。
  // 結果は kokugo:v2:puzzle に { "<回のキー>": { best: 正しい位置の数, n: かたまりの数, tries, d } } で保存
  function puzzlePieces(L) {
    var paras = paragraphs(L.passage), want = Math.min(6, paras.length);
    var groups = [];
    for (var g = 0; g < want; g++) groups.push([]);
    paras.forEach(function (pa, i) { groups[Math.floor(i * want / paras.length)].push(pa); });
    return groups.filter(function (x) { return x.length; }).map(function (x, i) {
      var s0 = x[0].s, e0 = x[x.length - 1].e, text = "";
      for (var n = s0; n <= e0; n++) text += L.passage.lines[n - 1].map(function (seg) { return seg.t; }).join("");
      return { i: i, s: s0, e: e0, text: text.replace(/^[　\s]+/, "") };
    });
  }
  function puzzleAll() { try { return JSON.parse(localStorage.getItem("kokugo:v2:puzzle")) || {}; } catch (e) { return {}; } }
  function puzzleBest(L) { var x = puzzleAll()[key(L)]; return x ? (x.best === x.n ? "全部正解" : x.best + "/" + x.n) : ""; }

  var puzState = { key: null, order: null, placed: [], checked: false };

  function renderPuzzle(L) {
    var pieces = puzzlePieces(L), k = key(L);
    if (puzState.key !== k || !puzState.order) {
      var ord = pieces.map(function (x) { return x.i; });
      do { ord = shuffle(ord); } while (pieces.length > 1 && ord.every(function (v, j) { return v === j; }));
      puzState = { key: k, order: ord, placed: [], checked: false };
    }
    var h = '<section class="hero"><h1>🧩 段落の並べかえ</h1><p class="muted">' + esc(L.levelName + " " + noLabel(L) + "　" + L.passage.kind + "「" + L.passage.title + "」") +
      '。ばらばらになった本文を、正しい順にタップして並べよう。並べたものをタップすると、もとにもどせます。</p></section>';
    var back = '<div class="pager"><a class="btn" href="' + path(L, "read") + '">← 長文を読む</a></div>';
    if (pieces.length < 3) return h + '<p class="muted">この長文は段落が少ないため、パズルにできません。</p>' + back;
    var byI = {};
    pieces.forEach(function (x) { byI[x.i] = x; });
    h += '<h3 class="puz-h">並べた順（' + puzState.placed.length + ' / ' + pieces.length + '）</h3><ol class="puz-list puz-placed">';
    puzState.placed.forEach(function (i, pos) {
      var x = byI[i], cls = puzState.checked ? (i === pos ? " ok" : " ng") : "";
      h += '<li class="puz-card' + cls + '"><button data-act="puz-back" data-i="' + i + '"' + (puzState.checked ? " disabled" : "") + '>' + esc(x.text.slice(0, 70)) + (x.text.length > 70 ? "…" : "") +
        (puzState.checked ? '<span class="puz-mark">' + (i === pos ? "○" : "×　正しくは" + (i + 1) + "番目（" + lineLabel(x.s, x.e) + "）") + '</span>' : '') + '</button></li>';
    });
    h += '</ol>';
    var left = puzState.order.filter(function (i) { return puzState.placed.indexOf(i) < 0; });
    if (left.length) {
      h += '<h3 class="puz-h">のこり</h3><ul class="puz-list puz-pool">';
      left.forEach(function (i) {
        var x = byI[i];
        h += '<li class="puz-card"><button data-act="puz-place" data-i="' + i + '">' + esc(x.text.slice(0, 70)) + (x.text.length > 70 ? "…" : "") + '</button></li>';
      });
      h += '</ul>';
    } else if (!puzState.checked) {
      h += '<div class="btn-row"><button class="btn primary" data-act="puz-check">答え合わせ</button></div>';
    } else {
      var okN = puzState.placed.filter(function (i, pos) { return i === pos; }).length;
      h += '<div class="msg ' + (okN === pieces.length ? 'ok' : 'hint') + '">' + (okN === pieces.length ? '全部正しい順です！ 話の流れがつかめています。' : pieces.length + 'つのうち ' + okN + 'つが正しい位置です。「つなぎの言葉」や、前のかたまりの内容を受ける言葉に注目しよう。') + '</div>' +
        '<div class="btn-row"><button class="btn" data-act="puz-again">もう一度（並びを変えて）</button></div>';
    }
    var best = puzzleBest(L);
    if (best) h += '<p class="muted small">これまでのベスト：' + best + '</p>';
    return h + back;
  }

  function puzzleClick(el, rr) {
    var act = el.dataset.act, L = lessonOf(rr.level, rr.n);
    if (!/^puz-/.test(act) || !L) return false;
    if (act === "puz-place") puzState.placed.push(+el.dataset.i);
    else if (act === "puz-back") puzState.placed = puzState.placed.filter(function (i) { return i !== +el.dataset.i; });
    else if (act === "puz-again") puzState.order = null;
    else if (act === "puz-check") {
      puzState.checked = true;
      var n = puzState.placed.length, okN = puzState.placed.filter(function (i, pos) { return i === pos; }).length;
      var all = puzzleAll(), x = all[key(L)] = all[key(L)] || { best: 0, n: n, tries: 0 };
      x.tries++; x.n = n; x.d = ymd(new Date());
      if (okN > x.best) x.best = okN;
      try { localStorage.setItem("kokugo:v2:puzzle", JSON.stringify(all)); } catch (e) { /* 続ける */ }
      markStudied();
    }
    render();
    return true;
  }

  // ------------------------------------------------------------ 学習する人の切りかえ（きょうだいで1台を使う）

  // 学習者の一覧は kokugo:profiles に { list: [{ id, name }], cur: id }。
  // 今の学習者の記録はふだんどおり kokugo:v2:... に置き、ほかの学習者の記録は kokugo:profile:<id> にまとめて預けておく。
  // （切りかえのときに入れかえるので、これまでの記録のキーと中身はそのまま使える）
  function profiles() {
    try { var p = JSON.parse(localStorage.getItem("kokugo:profiles")); if (p && p.list && p.list.length) return p; } catch (e) { /* 続ける */ }
    return { list: [{ id: "p0", name: "" }], cur: "p0" };
  }
  function saveProfiles(p) { try { localStorage.setItem("kokugo:profiles", JSON.stringify(p)); } catch (e) { /* 続ける */ } }
  function curProfile() { var p = profiles(); return p.list.filter(function (x) { return x.id === p.cur; })[0] || p.list[0]; }

  function liveRecordKeys() {
    var keys = [];
    for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf("kokugo:v2:") === 0) keys.push(k); }
    return keys;
  }

  function switchProfile(id) {
    var p = profiles();
    if (id === p.cur) return true;
    try {
      // 今の学習者の記録を預ける
      var mine = {}, keys = liveRecordKeys();
      keys.forEach(function (k) { mine[k] = localStorage.getItem(k); });
      localStorage.setItem("kokugo:profile:" + p.cur, JSON.stringify(mine));
      // 切りかえ先の記録を出す
      var theirs = {};
      try { theirs = JSON.parse(localStorage.getItem("kokugo:profile:" + id)) || {}; } catch (e) { theirs = {}; }
      keys.forEach(function (k) { localStorage.removeItem(k); });
      Object.keys(theirs).forEach(function (k) { if (k.indexOf("kokugo:v2:") === 0) localStorage.setItem(k, theirs[k]); });
      localStorage.removeItem("kokugo:profile:" + id);
      p.cur = id; saveProfiles(p);
      return true;
    } catch (e) {
      toast("切りかえられませんでした（保存できる量をこえた可能性があります）");
      return false;
    }
  }

  // 学習する人ごとの、最後に記録を保存した日（ファイル保存・文字での送信）
  function backupInfo() {
    var p = profiles();
    return p.list.map(function (x) {
      var last = "", days = {};
      if (x.id === p.cur) {
        try { last = localStorage.getItem("kokugo:v2:lastExport") || ""; days = JSON.parse(localStorage.getItem("kokugo:v2:days")) || {}; } catch (e) { /* 続ける */ }
      } else {
        var st = {};
        try { st = JSON.parse(localStorage.getItem("kokugo:profile:" + x.id)) || {}; } catch (e) { st = {}; }
        last = st["kokugo:v2:lastExport"] || "";
        try { days = JSON.parse(st["kokugo:v2:days"] || "{}"); } catch (e) { days = {}; }
      }
      // 最後に保存してから学習した日数
      var after = Object.keys(days).filter(function (d) { return !last || d > last; }).length;
      return { name: x.name || "1人目", cur: x.id === p.cur, last: last, after: after, any: Object.keys(days).length };
    });
  }

  function renderBackupStatus() {
    var rows = backupInfo();
    if (!rows.some(function (r) { return r.any; })) return "";
    var h = '<div class="table-wrap"><table class="dl-table backup-tbl"><thead><tr><th>学習する人</th><th>最後に保存</th><th>保存後の学習日</th></tr></thead><tbody>';
    rows.forEach(function (r) {
      var warn = r.any && (!r.last || daysSince(r.last) >= 14 || r.after >= 7);
      h += '<tr' + (warn ? ' class="warn"' : '') + '><td>' + esc(r.name) + (r.cur ? '<span class="muted small">（今）</span>' : '') + '</td>' +
        '<td>' + (r.last ? esc(r.last) + '<span class="muted small">（' + daysSince(r.last) + '日前）</span>' : 'まだ保存していません') + '</td>' +
        '<td>' + r.after + '日' + (warn ? ' ⚠' : '') + '</td></tr>';
    });
    return h + '</tbody></table></div><p class="muted small">⚠ は、保存してから14日以上たったか、保存後に7日以上学習した人です。その人に切りかえてから保存してください。</p>';
  }

  function profileLine() {
    var p = profiles(), c = curProfile();
    if (p.list.length < 2 && !c.name) return '<p class="small prof-line"><a href="#/profiles">👤 きょうだいで使うときは、学習する人を分けられます</a></p>';
    return '<p class="small prof-line">👤 学習する人：<b>' + esc(c.name || "1人目") + '</b>　<a href="#/profiles">切りかえ</a></p>';
  }

  function renderProfiles() {
    var p = profiles();
    var h = '<section class="hero"><h1>学習する人</h1><p class="muted">1台の端末をきょうだいなどで使うときに、人ごとに記録（答え・まちがい直し・カレンダー・カードなど）を分けられます。文字の大きさなどの設定は共通です。</p></section>';
    h += '<ul class="prof-list">';
    p.list.forEach(function (x, i) {
      var on = x.id === p.cur;
      h += '<li class="' + (on ? "on" : "") + '"><input type="text" data-act="prof-name" data-id="' + x.id + '" value="' + esc(x.name || "") + '" placeholder="' + (i + 1) + '人目の名前" aria-label="' + (i + 1) + '人目の名前" maxlength="12">' +
        (on ? '<span class="prof-cur">使っている人</span>' : '<button class="btn small primary" data-act="prof-use" data-id="' + x.id + '">この人に切りかえ</button>' +
          '<button class="btn small" data-act="prof-del" data-id="' + x.id + '" aria-label="この人の記録を消す">消す</button>') + '</li>';
    });
    h += '</ul>';
    if (p.list.length < 6) h += '<div class="btn-row"><button class="btn" data-act="prof-add">＋ 学習する人を追加</button></div>';
    h += '<p class="muted small">記録はこの端末の中だけにあります。別の端末に移すときは、その人に切りかえてから「先生・保護者の方へ」の「記録をファイルに保存」を使ってください。</p>';
    return h + '<div class="pager"><a class="btn" href="#/">← ホームへ</a></div>';
  }

  function profileClick(el) {
    var act = el.dataset.act, p = profiles();
    if (act === "prof-add") {
      if (!p.list.some(function (x) { return x.id === p.cur; })) p.cur = p.list[0].id;
      var id = "p" + Date.now().toString(36);
      p.list.push({ id: id, name: "" }); saveProfiles(p); render();
      var inp = view.querySelector('[data-act="prof-name"][data-id="' + id + '"]'); if (inp) inp.focus();
      return true;
    }
    if (act === "prof-use") {
      if (switchProfile(el.dataset.id)) { var c = curProfile(); toast("👤 " + (c.name || "この人") + " に切りかえました"); location.hash = "#/"; }
      return true;
    }
    if (act === "prof-del") {
      var x = p.list.filter(function (y) { return y.id === el.dataset.id; })[0];
      if (!x || x.id === p.cur) return true;
      if (!window.confirm((x.name || "この人") + " の記録をすべて消します。よろしいですか？")) return true;
      try { localStorage.removeItem("kokugo:profile:" + x.id); } catch (e) { /* 続ける */ }
      p.list = p.list.filter(function (y) { return y.id !== x.id; }); saveProfiles(p); render();
      return true;
    }
    return false;
  }

  view.addEventListener("change", function (e) {
    var t = e.target;
    if (!t.dataset || t.dataset.act !== "prof-name") return;
    var p = profiles();
    p.list.forEach(function (x) { if (x.id === t.dataset.id) x.name = t.value.trim(); });
    saveProfiles(p);
  });

  // ------------------------------------------------------------ 漢字を手で書く（書き取りの手書き練習）

  // 自分で「書けた／もう一度」をつける。kokugo:v2:write:<レベル> に { カードid: "ok" | "ng" } で保存
  function loadWrite(lv) { try { return JSON.parse(localStorage.getItem("kokugo:v2:write:" + lv.key)) || {}; } catch (e) { return {}; } }
  function saveWrite(lv, w) { try { localStorage.setItem("kokugo:v2:write:" + lv.key, JSON.stringify(w)); } catch (e) { /* 続ける */ } }

  var writeState = { lv: null, order: null, pos: 0, trace: false, show: false, done: 0 };

  function writeCards(lv) {
    var d = cardDecks(lv).filter(function (x) { return x.name === "漢字の書き取り"; })[0];
    return d ? d.cards : [];
  }

  function renderWrite(lv) {
    var cards = writeCards(lv), W = loadWrite(lv);
    if (writeState.lv !== lv.key || !writeState.order) {
      // まだ書けていない（もう一度・未練習）カードを先に、それぞれシャッフル
      var ng = [], nw = [], ok = [];
      shuffle(cards.map(function (c) { return c.id; })).forEach(function (id) { (W[id] === "ng" ? ng : W[id] === "ok" ? ok : nw).push(id); });
      writeState = { lv: lv.key, order: ng.concat(nw, ok), pos: 0, trace: writeState.trace, show: false, done: 0 };
    }
    var nOk = cards.filter(function (c) { return W[c.id] === "ok"; }).length;
    var h = '<section class="hero"><h1>漢字を手で書く（' + esc(lv.name) + '）</h1>' +
      '<p class="muted">カタカナの部分を漢字にして、ますの中に指（またはマウス）で書こう。書けたら「答えを見る」で見くらべて、自分で「書けた」か「もう一度」をえらびます。</p></section>';
    var back = '<div class="pager"><a class="btn" href="#/cards/' + lv.key + '">← 暗記カードへ</a></div>';
    if (!cards.length) return h + '<p class="muted">書き取りの問題がありません。</p>' + back;
    if (writeState.pos >= writeState.order.length) writeState.pos = 0;
    var id = writeState.order[writeState.pos], c = cards.filter(function (x) { return x.id === id; })[0];
    var a = c.it.a, n = Array.from(a).length;
    h += '<p class="muted small drill-meta">' + (writeState.pos + 1) + ' / ' + cards.length + '問・書けた ' + nOk + '問' + (W[id] === "ng" ? '　<span class="fc-nigate">前回「もう一度」</span>' : '') + '</p>';
    h += '<div class="panel write-q"><p class="wq">' + segHTML(c.it.q) + '</p><span class="fc-from">' + esc(noLabel(c.from)) + '</span></div>';
    h += '<div class="write-pad" style="--n:' + n + '"><canvas class="write-canvas" aria-label="ここに漢字を書く（' + n + '字）"></canvas>' +
      (writeState.trace ? '<div class="write-trace" aria-hidden="true">' + Array.from(a).map(function (ch) { return '<span>' + esc(ch) + '</span>'; }).join("") + '</div>' : '') + '</div>';
    h += '<div class="btn-row write-tools"><button class="btn small" data-act="w-clear">消す</button>' +
      '<label class="small"><input type="checkbox" data-act="w-trace"' + (writeState.trace ? " checked" : "") + '> なぞり書き（うすく答えを出す）</label></div>';
    if (!writeState.show) {
      h += '<div class="btn-row"><button class="btn primary" data-act="w-show">答えを見る</button><button class="btn" data-act="w-skip">とばす</button></div>';
    } else {
      h += '<div class="write-ans"><span class="muted small">答え</span><b>' + esc(a) + '</b></div>' +
        '<div class="btn-row card-btns"><button class="btn" data-act="w-ng">もう一度</button><button class="btn primary" data-act="w-ok">書けた</button></div>';
    }
    return h + wlogList(lv) + back;
  }

  // 今日書いた字の一覧：「書けた／もう一度」を押したときの手書きを小さな画像にして、その日の分だけ
  // kokugo:v2:writelog に { d: 日付, items: [{ lv, id, a, q, r: "ok"|"ng", img, t }] }（最大40件・日付が変わると消える）で保存
  var wlogNg = false;
  function wlogGet() {
    var x = null; try { x = JSON.parse(localStorage.getItem("kokugo:v2:writelog")); } catch (e) { x = null; }
    return x && x.d === ymd(new Date()) && Array.isArray(x.items) ? x : { d: ymd(new Date()), items: [] };
  }
  function wlogAdd(lv, id, r) {
    var cv = view.querySelector(".write-canvas"), c = writeCards(lv).filter(function (x) { return x.id === id; })[0];
    if (!cv || !c) return;
    var img = "";
    try {
      var H = 64, W2 = Math.round(cv.width / cv.height * H), oc = document.createElement("canvas");
      oc.width = W2; oc.height = H; oc.getContext("2d").drawImage(cv, 0, 0, W2, H); img = oc.toDataURL("image/png");
    } catch (e) { img = ""; }
    var L = wlogGet(), now = new Date();
    L.items.push({ lv: lv.key, id: id, a: c.it.a, q: c.it.q.map(function (g) { return g.t; }).join(""), r: r, img: img, t: ("0" + now.getHours()).slice(-2) + ":" + ("0" + now.getMinutes()).slice(-2) });
    if (L.items.length > 40) L.items = L.items.slice(-40);
    try { localStorage.setItem("kokugo:v2:writelog", JSON.stringify(L)); }
    catch (e) { L.items = L.items.slice(-10); try { localStorage.setItem("kokugo:v2:writelog", JSON.stringify(L)); } catch (e2) { /* 続ける */ } }
  }
  function wlogList(lv) {
    var all = wlogGet().items.filter(function (x) { return x.lv === lv.key; });
    if (!all.length) return '<p class="muted small wl-none">「書けた」「もう一度」を押すと、書いた字がここに「今日書いた字」として残ります（その日の分だけ）。</p>';
    var ng = all.filter(function (x) { return x.r === "ng"; }).length, list = (wlogNg ? all.filter(function (x) { return x.r === "ng"; }) : all).slice().reverse();
    return '<section class="panel wlog"><h2>今日書いた字（' + all.length + '問・もう一度 ' + ng + '問）</h2>' +
      '<p class="muted small">自分の字と答えを見くらべよう。形がちがうところや、止め・はね・はらいに気をつけて、もう一度書いてみよう。</p>' +
      '<label class="small"><input type="checkbox" data-act="wlog-ng"' + (wlogNg ? ' checked' : '') + '> 「もう一度」だけ見る</label>' +
      (list.length ? '<ul class="wlog-list">' + list.map(function (x) {
        return '<li class="' + (x.r === "ng" ? "ng" : "ok") + '"><div class="wlog-img">' + (x.img ? '<img src="' + x.img + '" alt="自分の字（' + esc(x.a) + '）">' : '<span class="muted small">（画像なし）</span>') + '</div>' +
          '<div class="wlog-a"><b>' + esc(x.a) + '</b><span class="small">' + (x.r === "ng" ? "もう一度" : "書けた") + '・' + esc(x.t) + '</span></div>' +
          '<p class="small muted wlog-q">' + esc(x.q) + '</p></li>';
      }).join("") + '</ul>' : '<p class="muted small">「もう一度」の字はありません。</p>') + '</section>';
  }

  // キャンバス：ますの線をかき、指・ペン・マウスで線を引けるようにする
  function setupWriteCanvas() {
    var cv = view.querySelector(".write-canvas");
    if (!cv) return;
    var pad = cv.parentNode, n = +getComputedStyle(pad).getPropertyValue("--n") || 1;
    var cell = Math.min(130, Math.floor((pad.clientWidth - 2) / n));
    var dpr = window.devicePixelRatio || 1;
    cv.style.width = cell * n + "px"; cv.style.height = cell + "px";
    cv.width = cell * n * dpr; cv.height = cell * dpr;
    pad.style.setProperty("--cell", cell + "px");
    var ctx = cv.getContext("2d");
    ctx.scale(dpr, dpr);
    var ink = getComputedStyle(document.body).color || "#222";
    function grid() {
      ctx.clearRect(0, 0, cell * n, cell);
      ctx.strokeStyle = "rgba(128,128,128,.55)"; ctx.lineWidth = 1; ctx.setLineDash([]);
      for (var i = 0; i < n; i++) ctx.strokeRect(i * cell + .5, .5, cell - 1, cell - 1);
      ctx.setLineDash([4, 4]); ctx.strokeStyle = "rgba(128,128,128,.35)";
      ctx.beginPath();
      for (var j = 0; j < n; j++) {
        ctx.moveTo(j * cell + cell / 2, 0); ctx.lineTo(j * cell + cell / 2, cell);
        ctx.moveTo(j * cell, cell / 2); ctx.lineTo(j * cell + cell, cell / 2);
      }
      ctx.stroke(); ctx.setLineDash([]);
    }
    grid();
    cv._clear = grid;
    var drawing = false, last = null;
    function pos(e) { var r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    cv.addEventListener("pointerdown", function (e) { drawing = true; last = pos(e); cv.setPointerCapture(e.pointerId); e.preventDefault(); });
    cv.addEventListener("pointermove", function (e) {
      if (!drawing) return;
      var p2 = pos(e);
      ctx.strokeStyle = ink; ctx.lineWidth = Math.max(3, cell / 22); ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
      last = p2; e.preventDefault();
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach(function (t) { cv.addEventListener(t, function () { drawing = false; }); });
  }

  function writeClick(el, rr) {
    var lv = levelOf(rr.level), act = el.dataset.act;
    if (!/^w-/.test(act)) return false;
    if (act === "w-trace") return false;   // チェックボックスは change で扱う
    if (act === "w-clear") { var cv = view.querySelector(".write-canvas"); if (cv && cv._clear) cv._clear(); return true; }
    if (act === "w-show") { writeState.show = true; keepCanvas(function () { render(); }); return true; }
    if (act === "w-ok" || act === "w-ng" || act === "w-skip") {
      if (act !== "w-skip") {
        var W = loadWrite(lv); W[writeState.order[writeState.pos]] = act === "w-ok" ? "ok" : "ng"; saveWrite(lv, W);
        wlogAdd(lv, writeState.order[writeState.pos], act === "w-ok" ? "ok" : "ng");
        markStudied();
      }
      writeState.pos++; writeState.show = false; render(); return true;
    }
    return true;
  }

  // 答えを出すときは、書いた線を残したまま描き直す
  function keepCanvas(fn) {
    var cv = view.querySelector(".write-canvas"), img = null;
    if (cv) { try { img = cv.toDataURL(); } catch (e) { img = null; } }
    fn();
    var cv2 = view.querySelector(".write-canvas");
    if (img && cv2) {
      var im = new Image();
      im.onload = function () { var ctx = cv2.getContext("2d"); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(im, 0, 0); };
      im.src = img;
    }
  }

  view.addEventListener("change", function (e) {
    if (e.target && e.target.dataset && e.target.dataset.act === "wlog-ng") { wlogNg = e.target.checked; var wy = window.scrollY; keepCanvas(function () { render(); }); window.scrollTo(0, wy); return; }
    if (e.target && e.target.dataset && e.target.dataset.act === "w-trace") { writeState.trace = e.target.checked; keepCanvas(function () { render(); }); }
  });

  // ------------------------------------------------------------ 設問の種類別ドリル

  var KIND_GROUPS = [
    { name: "心情", kinds: ["心情", "心情の変化", "場面の様子"], tip: "気持ちは、行動・表情・会話・情景にかくれています。傍線部の前後で、気持ちが表れた言葉をさがそう。" },
    { name: "理由", kinds: ["理由"], tip: "「から」「ので」「ため」など、理由を表す言葉の近くに根拠があることが多いです。" },
    { name: "内容説明", kinds: ["内容説明", "指示語"], tip: "傍線部を言いかえている部分をさがそう。指示語は、直前から指している内容をさがします。" },
    { name: "筆者の考え", kinds: ["筆者の考え"], tip: "「〜べきだ」「〜ではないか」「つまり」など、筆者の意見が出る言葉に注目しよう。" },
    { name: "表現", kinds: ["表現", "表現の効果"], tip: "たとえ・くり返し・短い文などが、何を強めているかを考えよう。" },
    { name: "内容一致", kinds: ["本文の内容に合うもの", "内容一致"], tip: "選択肢を区切って、それぞれ本文のどこに書いてあるかを確かめよう。" }
  ];

  // 設問の種類ごとの「解き方カード」（ポケットサイズ。A4に6枚、切り取り線つき）
  var HOW_CARDS = [
    { name: "心情", steps: ["傍線部の人物を確かめる（だれの気持ち？）", "前後10行で、行動・表情・会話・情景をさがす", "「なぜその気持ちになったか（きっかけ）」もセットで読む", "選択肢を区切り、気持ちの言葉が本文と合うかくらべる"],
      mark: "うつむく・にぎりしめる・目をそらす／天気や景色の変化／「……」の間", ng: "B 反対の気持ち・D 人物のとりちがえ" },
    { name: "理由", steps: ["傍線部の「何について」の理由かを確かめる", "「から・ので・ため・なぜなら」をさがす", "傍線部より前（原因）に答えがあることが多い", "選択肢の「〜ので」の前後が本文のつながりと同じか確かめる"],
      mark: "から・ので・ため・なぜなら・〜のは…だからだ", ng: "E 理由・つながりがちがう・A 書いていない" },
    { name: "内容説明", steps: ["傍線部を短く区切り、むずかしい言葉に印をつける", "同じ内容を言いかえている文を前後からさがす", "指示語は、すぐ前から指している内容をさがし、当てはめて読む", "選択肢が傍線部の全部を説明しているか確かめる"],
      mark: "つまり・すなわち・このように・〜ということ", ng: "A 書いていない・一部だけの説明" },
    { name: "筆者の考え", steps: ["具体例と、筆者の意見を分けて読む", "最初と最後の段落に注目する", "意見を表す文末（〜べきだ・〜ではないか）をさがす", "選択肢が具体例だけの話になっていないか確かめる"],
      mark: "〜べきだ・〜ではないだろうか・大切なのは・つまり", ng: "C 言いすぎ・B 反対の主張" },
    { name: "表現", steps: ["どんな表現か名前をつける（たとえ・くり返し・短い文 など）", "その表現が何を強めているかを考える", "場面の気持ちや流れとつなげる", "選択肢の「効果」が本文の場面に合うか確かめる"],
      mark: "〜のような（たとえ）・くり返し・体言止め・「──」「……」", ng: "A 書いていない効果・C 言いすぎ" },
    { name: "内容一致", steps: ["選択肢を2〜3つに区切る", "区切りごとに本文のどこに書いてあるかをさがす", "1つでも本文とちがえば×", "「必ず・すべて・だけ」の強い言葉に注意する"],
      mark: "数字・人物名・時の言葉（はじめ・最後に）", ng: "C 言いすぎ・F 時のとりちがえ" }
  ];
  function howCards() {
    var h = '<details class="panel how-box"><summary><b>🖨 解き方カード（6枚）を印刷</b><span class="muted small">　設問の種類ごとの手順。切ってふでばこに</span></summary>' +
      '<div class="btn-row"><button class="btn primary small" data-act="how-print">印刷する（A4に6枚）</button></div><div class="how-sheet">';
    HOW_CARDS.forEach(function (c) {
      h += '<div class="how-card"><h3>「' + esc(c.name) + '」の問題の解き方</h3><ol>' + c.steps.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join("") + '</ol>' +
        '<p><b>目じるし</b>　' + esc(c.mark) + '</p><p><b>よくある×</b>　' + esc(c.ng) + '</p></div>';
    });
    return h + '</div></details>';
  }

  function kdKey(lv) { return "kokugo:v2:kinddrill:" + lv.key; }
  function loadKD(lv) { try { var d = JSON.parse(localStorage.getItem(kdKey(lv))); if (d && d.stats) return d; } catch (e) { /* 続ける */ } return { stats: {} }; }
  function saveKD(lv, d) { try { localStorage.setItem(kdKey(lv), JSON.stringify(d)); } catch (e) { /* 続ける */ } }

  function kindItems(lv, g) {
    var list = [];
    lv.lessons.forEach(function (L) {
      var st = load(L);
      L.passage.questions.forEach(function (Q) {
        if (KIND_GROUPS[g].kinds.indexOf(Q.kind) < 0) return;
        var q = st.q[Q.no];
        // まだ解いていない・まちがえた設問を先に
        list.push({ L: L, Q: Q, pri: !q || !q.graded ? 1 : q.pick !== Q.answer ? 0 : 2, r: Math.random() });
      });
    });
    list.sort(function (a, b) { return a.pri - b.pri || a.r - b.r; });
    return list.slice(0, 10);
  }

  var kdState = { key: null, items: null, pos: 0, pick: null, ok: 0 };

  function renderKindDrill(lv, g) {
    var T = loadKD(lv).stats;
    var h = '<section class="hero"><h1>設問の種類別ドリル（' + esc(lv.name) + '）</h1>' +
      '<p class="muted">設問の種類を選ぶと、その種類の設問を10問まで続けて出します（まだ解いていない・まちがえた設問が先）。傍線部の前後10行から根拠をさがして答えよう。</p></section>';
    var back = '<div class="pager"><a class="btn" href="#/level/' + lv.key + '">← 学習の一覧へ</a></div>';
    if (g === null || !KIND_GROUPS[g]) {
      h += '<div class="deck-list">';
      KIND_GROUPS.forEach(function (G, i) {
        var n = 0;
        lv.lessons.forEach(function (L) { L.passage.questions.forEach(function (Q) { if (G.kinds.indexOf(Q.kind) >= 0) n++; }); });
        if (!n) return;
        var t = T[G.name];
        h += '<a class="deck" href="#/kinddrill/' + lv.key + '/' + i + '"><b>' + esc(G.name) + '</b><span>' + n + '問' +
          (t && t.n ? '・これまで ' + Math.round(t.ok / t.n * 100) + '%（' + t.ok + '/' + t.n + '）' : '') + '</span></a>';
      });
      return h + '</div>' + howCards() + back;
    }
    var G = KIND_GROUPS[g], key = lv.key + "/" + g;
    if (kdState.key !== key || !kdState.items) kdState = { key: key, items: kindItems(lv, g), pos: 0, pick: null, ok: 0 };
    back = '<div class="pager"><a class="btn" href="#/kinddrill/' + lv.key + '">← 種類の一覧へ</a></div>';
    var items = kdState.items;
    if (kdState.pos >= items.length) {
      var t = T[G.name];
      return h + '<section class="panel"><h2>「' + esc(G.name) + '」' + items.length + '問おわり</h2><p class="score-big">' + kdState.ok + ' / ' + items.length + '</p>' +
        (t && t.n ? '<p class="muted">この種類のこれまでの正答率：' + Math.round(t.ok / t.n * 100) + '%（' + t.ok + '/' + t.n + '）</p>' : '') +
        '<p class="msg hint">コツ：' + esc(G.tip) + '</p><div class="btn-row"><button class="btn primary" data-act="kd-again">もう一度（別の設問も出ます）</button></div></section>' + back;
    }
    var x = items[kdState.pos], L = x.L, Q = x.Q, P = L.passage, picked = kdState.pick;
    var excerpt = { kind: P.kind, title: P.title, lines: P.lines.slice(Q.window[0] - 1, Q.window[1]) };
    h += '<p class="muted small drill-meta">「' + esc(G.name) + '」' + (kdState.pos + 1) + ' / ' + items.length + '問' + (kdState.pos ? '・' + kdState.ok + '問正解' : '') + '</p>';
    h += renderPassage(excerpt, { offset: Q.window[0] - 1, active: Q.no, noTap: true,
      evidence: picked ? Q.evidence.map(function (e) { return e.tag; }) : [],
      note: noLabel(L) + '・' + Q.window[0] + '〜' + Q.window[1] + '行目（傍線部の前後10行）' });
    h += '<div class="panel ws"><h2>' + esc(noLabel(L)) + '　問' + Q.kanji + '　' + esc(Q.kind) + '</h2><p>' + esc(Q.prompt) + '</p><div class="drill-choices">';
    Q.choices.forEach(function (c) {
      var cls = "drill-choice";
      if (picked) cls += c.ok ? " right" : picked === c.kana ? " wrong" : "";
      h += '<button class="' + cls + '" data-act="kd-pick" data-k="' + c.kana + '"' + (picked ? " disabled" : "") + '><b>' + c.kana + '</b>' + esc(c.parts.join("")) +
        (picked ? '<span class="why">' + (c.ok ? '○ 正解　' : '× ' + (c.type ? esc(c.type + " " + TYPE[c.type].name) + '　' : '')) + esc(c.why) + '</span>' : '') + '</button>';
    });
    h += '</div>';
    if (!picked) {
      h += '<p class="muted small key-hint">キーボードの 1〜4 でも選べます。コツ：' + esc(G.tip) + '</p>';
    } else {
      var right = picked === Q.answer;
      h += '<div class="msg ' + (right ? 'ok' : 'ng') + '">' + (right ? '正解！' : 'ざんねん。正解は ' + Q.answer + ' です。') + '</div>' +
        '<div class="msg hint">根拠：' + Q.evidence.map(function (e) { return lineLabel(e.s, e.e) + '「' + esc(e.text) + '」'; }).join('　') + '</div>' +
        '<div class="btn-row"><button class="btn primary" data-act="kd-next">' + (kdState.pos + 1 < items.length ? '次の設問へ' : '結果を見る') + '</button>' +
        '<a class="btn" href="' + path(L, "q" + Q.no) + '">くわしい解説を開く</a></div>';
    }
    return h + '</div>' + back;
  }

  function kindDrillClick(el, rr) {
    var lv = levelOf(rr.level), act = el.dataset.act;
    if (!/^kd-/.test(act)) return false;
    if (act === "kd-pick" && !kdState.pick && kdState.items) {
      var x = kdState.items[kdState.pos], G = KIND_GROUPS[rr.g];
      kdState.pick = el.dataset.k;
      var right = kdState.pick === x.Q.answer;
      if (right) kdState.ok++;
      var d = loadKD(lv), t = d.stats[G.name] = d.stats[G.name] || { ok: 0, n: 0 };
      t.n++; if (right) t.ok++;
      saveKD(lv, d);
      markStudied();
      logGrade({ lv: lv.key, no: 0, k: "長文", ok: right ? 1 : 0, n: 1 });
      render();
    } else if (act === "kd-next") {
      kdState.pos++; kdState.pick = null; render(); window.scrollTo(0, 0);
    } else if (act === "kd-again") {
      kdState.items = null; render(); window.scrollTo(0, 0);
    }
    return true;
  }

  // ------------------------------------------------------------ ×の種類ドリル

  // 長文の×の選択肢を1つずつ出し、×の区切りと種類（A〜F）を当てる。1回10問。
  // 成績は kokugo:v2:typedrill:<レベル> に { stats: { A: { ok, n } … } } で保存する
  function tdKey(lv) { return "kokugo:v2:typedrill:" + lv.key; }
  function loadTD(lv) {
    try { var d = JSON.parse(localStorage.getItem(tdKey(lv))); if (d && d.stats) return d; } catch (e) { /* 続ける */ }
    return { stats: {} };
  }
  function saveTD(lv, d) { try { localStorage.setItem(tdKey(lv), JSON.stringify(d)); } catch (e) { /* 続ける */ } }

  var tdState = { lv: null, items: null, pos: 0, part: null, type: null, graded: false, ok: 0 };

  function typeDrillItems(lv) {
    // 長文に取り組んだ回から出す（まだなら最初の3回）
    var used = lv.lessons.filter(function (L) {
      var st = load(L);
      return L.passage.questions.some(function (Q) { return st.q[Q.no] && st.q[Q.no].graded; });
    });
    if (!used.length) used = lv.lessons.slice(0, 3);
    var S = typeStats(lv), T = loadTD(lv).stats, all = [];
    used.forEach(function (L) {
      L.passage.questions.forEach(function (Q) {
        Q.choices.forEach(function (c) {
          if (c.ok || !c.type || !c.parts || c.bad === null || c.bad === undefined) return;
          // 苦手な種類ほど重く：ひっかかった回数・見落とした回数・このドリルでのまちがい
          var t = T[c.type] || { ok: 0, n: 0 };
          var w = 1 + (S.fell[c.type] || 0) + (S.missed[c.type] || 0) + (t.n - t.ok);
          all.push({ L: L, Q: Q, c: c, w: w, r: Math.random() });
        });
      });
    });
    // 重みつきでかたよらないように選ぶ（r^(1/w) が大きい順）
    all.forEach(function (x) { x.k = Math.pow(x.r, 1 / x.w); });
    all.sort(function (a, b) { return b.k - a.k; });
    return all.slice(0, 10);
  }

  function renderTypeDrill(lv) {
    if (tdState.lv !== lv.key || !tdState.items) tdState = { lv: lv.key, items: typeDrillItems(lv), pos: 0, part: null, type: null, graded: false, ok: 0 };
    var items = tdState.items, T = loadTD(lv).stats;
    var h = '<section class="hero"><h1>×の種類ドリル（' + esc(lv.name) + '）</h1>' +
      '<p class="muted">長文の「×の選択肢」を1つずつ出します。本文とくらべて、①×になっている区切りをタップし、②×の種類（A〜F）を選んで答え合わせしよう。</p></section>';
    var back = '<div class="pager"><a class="btn" href="#/level/' + lv.key + '">← 学習の一覧へ</a></div>';
    if (!items.length) return h + '<p class="muted">出せる問題がありません。</p>' + back;
    if (tdState.pos >= items.length) {
      h += '<section class="panel"><h2>10問おわり</h2><p class="score-big">' + tdState.ok + ' / ' + items.length + '</p>' +
        '<p class="muted">区切りと種類の両方が合っていると正解です。</p><div class="ts-rows">';
      D.types.forEach(function (t) {
        var x = T[t.code];
        h += '<div class="ts-row"><span class="ts-name"><b>' + t.code + '</b> ' + esc(t.name) + '</span><span class="small">' +
          (x && x.n ? 'これまで ' + x.ok + ' / ' + x.n + '問正解（' + Math.round(x.ok / x.n * 100) + '%）' : 'まだ出ていません') + '</span></div>';
      });
      h += '</div><div class="btn-row"><button class="btn primary" data-act="td-again">もう10問</button></div></section>';
      return h + tmBox(lv) + back;
    }
    var x = items[tdState.pos], L = x.L, Q = x.Q, c = x.c, P = L.passage, g = tdState.graded;
    var excerpt = { kind: P.kind, title: P.title, lines: P.lines.slice(Q.window[0] - 1, Q.window[1]) };
    h += '<p class="muted small drill-meta">' + (tdState.pos + 1) + ' / ' + items.length + '問' + (tdState.pos ? '・' + tdState.ok + '問正解' : '') + '</p>';
    h += renderPassage(excerpt, { offset: Q.window[0] - 1, active: Q.no, noTap: true,
      evidence: g ? Q.evidence.map(function (e) { return e.tag; }) : [],
      note: noLabel(L) + '・' + Q.window[0] + '〜' + Q.window[1] + '行目（傍線部の前後10行）' });
    h += '<div class="panel ws"><h2>' + esc(noLabel(L)) + '　問' + Q.kanji + '　' + esc(Q.kind) + '</h2><p class="small">' + esc(Q.prompt) + '</p>' +
      '<h3>この選択肢（' + c.kana + '）は×です。どこが×？</h3><div class="parts td-parts">';
    c.parts.forEach(function (pt, pi) {
      var cls = "part";
      if (tdState.part === pi) cls += " x";
      if (g && pi === c.bad) cls += " truth-bad";
      h += '<button class="' + cls + '" data-act="td-part" data-pi="' + pi + '"' + (g ? " disabled" : "") + ' aria-pressed="' + (tdState.part === pi) + '">' +
        '<span class="st">' + (tdState.part === pi ? "×" : "・") + '</span>' + esc(pt) + '</button>';
    });
    h += '</div><h3>×の種類は？</h3><div class="td-types">';
    D.types.forEach(function (t) {
      var cls = "btn small";
      if (tdState.type === t.code) cls += " on";
      if (g && t.code === c.type) cls += " right";
      h += '<button class="' + cls + '" data-act="td-type" data-t="' + t.code + '"' + (g ? " disabled" : "") + '>' + t.code + ' ' + esc(t.name) + '</button>';
    });
    h += '</div>';
    if (!g) {
      h += '<div class="score-line"><button class="btn primary" data-act="td-grade"' + (tdState.part !== null && tdState.type ? "" : " disabled") + '>答え合わせ</button>' +
        (tdState.part !== null && tdState.type ? '' : '<span class="muted small">区切りと種類を選ぶと答え合わせできます。</span>') + '</div>';
    } else {
      var okP = tdState.part === c.bad, okT = tdState.type === c.type;
      h += '<div class="msg ' + (okP && okT ? 'ok' : 'ng') + '">' + (okP && okT ? '正解！' :
        (okP ? '区切りは正解。' : '×の区切りは「' + esc(c.parts[c.bad]) + '」。') + (okT ? '種類は正解。' : '種類は ' + c.type + '（' + esc(TYPE[c.type].name) + '）。')) + '</div>' +
        '<div class="msg hint"><b>' + c.type + ' ' + esc(TYPE[c.type].name) + '</b>　' + esc(c.why) + '<br><span class="small">見分け方：' + esc(TYPE[c.type].hint) + '</span></div>' +
        '<div class="btn-row"><button class="btn primary" data-act="td-next">' + (tdState.pos + 1 < items.length ? '次の問題へ' : '結果を見る') + '</button></div>';
    }
    return h + '</div>' + tmBox(lv) + back;
  }

  // ×の種類ミニテスト（印刷用）：種類を1つ選び、その種類の×の選択肢を5問集めて1枚に。2枚目は答え（保護者・先生用）
  var tm = { lv: null, type: null, items: null }, tmOpen = false;
  function tmPool(lv, code) {
    var all = [];
    lv.lessons.forEach(function (L) {
      L.passage.questions.forEach(function (Q) {
        Q.choices.forEach(function (c) { if (!c.ok && c.type === code && c.parts && c.bad !== null && c.bad !== undefined) all.push({ L: L, Q: Q, c: c }); });
      });
    });
    return all;
  }
  function tmLen(x) { return x.Q.prompt.length + x.c.parts.join("").length + x.Q.evidence.reduce(function (n, e) { return n + e.text.length; }, 0); }
  function tmNew(lv, code) {
    // 1枚に収まるように、5問の文字数の合計が多くなりすぎないものを選ぶ
    var pool = shuffle(tmPool(lv, code)), pick = [], tot = 0;
    pool.forEach(function (x) { if (pick.length < 5 && tot + tmLen(x) <= 1400) { pick.push(x); tot += tmLen(x); } });
    if (pick.length < Math.min(5, pool.length)) pick = pool.sort(function (a, b) { return tmLen(a) - tmLen(b); }).slice(0, 5);
    tm = { lv: lv.key, type: code, items: pick };
  }
  function tmBox(lv) {
    if (tm.lv !== lv.key || !tm.items) {
      var S = typeStats(lv), T = loadTD(lv).stats, best = null, bw = -1;
      D.types.forEach(function (t) {
        if (!tmPool(lv, t.code).length) return;
        var x = T[t.code] || { ok: 0, n: 0 }, w = (S.fell[t.code] || 0) + (S.missed[t.code] || 0) + (x.n - x.ok);
        if (w > bw) { bw = w; best = t.code; }
      });
      if (!best) return "";
      tmNew(lv, best);
    }
    var t = TYPE[tm.type], h = '<details class="panel tm-box"' + (tmOpen ? ' open' : '') + '><summary><b>🖨 ×の種類ミニテストを印刷</b><span class="muted small">　1つの種類だけを5問。2枚目は答え</span></summary>' +
      '<p class="small">種類をえらぶ（いちばん苦手そうな種類が先にえらばれています）</p><div class="td-types">';
    D.types.forEach(function (x) {
      var n = tmPool(lv, x.code).length;
      h += '<button class="btn small' + (x.code === tm.type ? ' on' : '') + '" data-act="tm-type" data-t="' + x.code + '"' + (n ? '' : ' disabled') + '>' + x.code + ' ' + esc(x.name.replace(/（.*）/, "")) + '</button>';
    });
    h += '</div><div class="btn-row"><button class="btn" data-act="tm-shuffle">別の5問にする</button><button class="btn primary" data-act="tm-print">印刷する</button></div>';
    h += '<div class="tm-sheet"><h3 class="tm-title">×の種類ミニテスト　' + t.code + '「' + esc(t.name) + '」</h3>' +
      '<p class="tm-name">名前（　　　　　　　　）　　　月　　日</p>' +
      '<p class="small tm-lead">どの選択肢も、本文とくらべると「' + esc(t.name.replace(/（.*）/, "")) + '」で×になっています。見分け方：' + esc(t.hint) + '<br>①×になっている区切りの番号に○をつけ、②どこがちがうのかを書こう。</p><ol class="tm-list">';
    var key = '';
    tm.items.forEach(function (x, i) {
      var ev = x.Q.evidence.map(function (e) { return e.text; }).join("　");
      h += '<li><p class="tm-src">' + esc(noLabel(x.L)) + '「' + esc(x.L.passage.title) + '」問' + x.Q.kanji + '</p>' +
        '<p class="tm-q">' + esc(x.Q.prompt) + '</p><p class="tm-ev"><span>本文</span>' + esc(ev) + '</p><p class="tm-c">' + x.c.kana + '　';
      x.c.parts.forEach(function (pt, pi) { h += '<span class="tm-part">' + "①②③④⑤⑥"[pi] + esc(pt) + '</span>'; });
      h += '</p><p class="tm-line">ちがうところ：</p></li>';
      key += '<li>' + "①②③④⑤⑥"[x.c.bad] + '「' + esc(x.c.parts[x.c.bad]) + '」　' + esc(x.c.why) + '</li>';
    });
    h += '</ol><div class="tm-key"><h3>答え（' + t.code + '「' + esc(t.name) + '」）</h3><ol>' + key + '</ol></div></div></details>';
    return h;
  }

  function typeDrillClick(el, rr) {
    var lv = levelOf(rr.level), act = el.dataset.act;
    if (act === "tm-type") { tmNew(lv, el.dataset.t); tmOpen = true; render(); return true; }
    if (act === "tm-shuffle") { tmNew(lv, tm.type); tmOpen = true; render(); return true; }
    if (act === "tm-print") {
      var tb = document.querySelector(".tm-box"); if (tb) tb.open = true;
      document.body.classList.add("printing-tm");
      window.print();
      document.body.classList.remove("printing-tm");
      return true;
    }
    if (!/^td-/.test(act)) return false;
    var x = tdState.items && tdState.items[tdState.pos];
    if (act === "td-part" && !tdState.graded) { tdState.part = +el.dataset.pi; render(); }
    else if (act === "td-type" && !tdState.graded) { tdState.type = el.dataset.t; render(); }
    else if (act === "td-grade" && x && !tdState.graded && tdState.part !== null && tdState.type) {
      tdState.graded = true;
      var ok = tdState.part === x.c.bad && tdState.type === x.c.type;
      if (ok) tdState.ok++;
      var d = loadTD(lv), t = d.stats[x.c.type] = d.stats[x.c.type] || { ok: 0, n: 0 };
      t.n++; if (ok) t.ok++;
      saveTD(lv, d);
      markStudied();
      render();
    } else if (act === "td-next") {
      tdState.pos++; tdState.part = null; tdState.type = null; tdState.graded = false; render(); window.scrollTo(0, 0);
    } else if (act === "td-again") {
      tdState.items = null; render(); window.scrollTo(0, 0);
    }
    return true;
  }

  // ------------------------------------------------------------ 暗記カード

  // 各回の漢字・語句テストの問題を、分野ごとのカードにする（同じ問題は1枚にまとめる）。
  // 「覚えた」の記録は kokugo:v2:cards:<レベル> に { カードid: 1 } で保存する。
  function cardDecks(lv) {
    var decks = [], byName = {};
    lv.lessons.forEach(function (L) {
      ["kanji", "goku"].forEach(function (kind) {
        L[kind].sections.forEach(function (sec) {
          var d = byName[sec.name];
          if (!d) { d = byName[sec.name] = { name: sec.name, inst: sec.inst, cards: [], seen: {} }; decks.push(d); }
          sec.items.forEach(function (it) {
            var q = it.q.map(function (g) { return g.t; }).join("");
            var id = sec.name + "|" + q + "|" + it.a;
            if (d.seen[id]) return;
            d.seen[id] = true;
            d.cards.push({ id: id, it: it, from: L });
          });
        });
      });
    });
    return decks;
  }

  function cardsKey(lv) { return "kokugo:v2:cards:" + lv.key; }
  function loadKnown(lv) { try { return JSON.parse(localStorage.getItem(cardsKey(lv))) || {}; } catch (e) { return {}; } }
  function saveKnown(lv, k) { try { localStorage.setItem(cardsKey(lv), JSON.stringify(k)); } catch (e) { /* 保存できなくても続ける */ } }

  var cardState = { key: null, order: [], pos: 0, flipped: false };

  // テストモード：10枚を続けて出し、答えを書いてから見て、自分で○×をつける。×はにがてカードの回数に入れる
  var cardTest = { key: null, ids: null, pos: 0, show: false, res: [], ans: "" };

  function renderCardTest(lv, d, catRaw, known) {
    var k = lv.key + "/" + catRaw;
    if (cardTest.key !== k || !cardTest.ids) {
      var left = d.cards.filter(function (c) { return !known[c.id]; }), rest = d.cards.filter(function (c) { return known[c.id]; });
      cardTest = { key: k, ids: shuffle(left).concat(shuffle(rest)).slice(0, 10).map(function (c) { return c.id; }), pos: 0, show: false, res: [], ans: "" };
    }
    var byId = {};
    d.cards.forEach(function (c) { byId[c.id] = c; });
    var back = '<div class="pager"><a class="btn" href="#/cards/' + lv.key + '/' + catRaw + '">← カードへもどる</a></div>';
    var h = '<div class="deck-head"><b>' + esc(d.name) + '　テストモード</b><span>' + Math.min(cardTest.pos + 1, cardTest.ids.length) + ' / ' + cardTest.ids.length + '</span></div>';
    if (!cardTest.ids.length) return h + '<p class="muted">カードがありません。</p>' + back;
    if (cardTest.pos >= cardTest.ids.length) {
      var ok = cardTest.res.filter(function (r) { return r.ok; }).length;
      h += '<section class="panel"><h2>' + ok + ' / ' + cardTest.ids.length + '</h2>';
      var ng = cardTest.res.filter(function (r) { return !r.ok; });
      if (ng.length) h += '<p>×だったカード（にがてカードに入りやすくなります）</p><ul class="ct-ng">' + ng.map(function (r) {
        var c = byId[r.id]; return '<li>' + segHTML(c.it.q) + '　→ <b>' + esc(c.it.a) + '</b>' + (r.ans ? '<span class="muted small">（あなた：' + esc(r.ans) + '）</span>' : '') + '</li>';
      }).join("") + '</ul>';
      else h += '<p class="msg ok">全部○です！</p>';
      return h + '<div class="btn-row"><button class="btn primary" data-act="ct-again">もう一度（別の10枚）</button></div></section>' + back;
    }
    var c = byId[cardTest.ids[cardTest.pos]];
    h += '<div class="flashcard ct-card"><span class="fc-q">' + segHTML(c.it.q) + '</span>' + (c.it.mean ? '<span class="fc-mean">' + esc(c.it.mean) + '</span>' : '') +
      (cardTest.show ? '<span class="fc-a">' + esc(c.it.a) + '</span>' : '') + '<span class="fc-from">' + esc(noLabel(c.from)) + '</span></div>';
    if (!cardTest.show) {
      h += '<div class="wa-row"><input type="text" data-ct="ans" value="' + esc(cardTest.ans) + '" placeholder="答えを書こう" aria-label="答え"><button class="btn primary" data-act="ct-show">答えを見る</button></div>';
    } else {
      h += (cardTest.ans ? '<p class="small">あなたの答え：<b>' + esc(cardTest.ans) + '</b></p>' : '') +
        '<div class="btn-row card-btns"><button class="btn" data-act="ct-mark" data-ok="0">× まちがえた</button><button class="btn primary" data-act="ct-mark" data-ok="1">○ 合っていた</button></div>';
    }
    return h + back;
  }

  function cardTestClick(el, lv) {
    var act = el.dataset.act;
    if (!/^ct-/.test(act)) return false;
    if (act === "ct-show") { var inp = view.querySelector('[data-ct="ans"]'); cardTest.ans = inp ? inp.value.trim() : ""; cardTest.show = true; }
    else if (act === "ct-mark") {
      var id = cardTest.ids[cardTest.pos], ok = el.dataset.ok === "1";
      cardTest.res.push({ id: id, ok: ok, ans: cardTest.ans });
      if (!ok) { var ms = loadMiss(lv); ms[id] = (ms[id] || 0) + 1; saveMiss(lv, ms); addMissDay(lv, id); }
      cardTest.pos++; cardTest.show = false; cardTest.ans = "";
      if (cardTest.pos >= cardTest.ids.length) {
        var okN = cardTest.res.filter(function (r) { return r.ok; }).length;
        markStudied();
        logGrade({ lv: lv.key, no: 0, k: "クイズ", ok: okN, n: cardTest.ids.length });
      }
    } else if (act === "ct-again") cardTest.ids = null;
    render();
    if (act !== "ct-show") { var f = view.querySelector('[data-ct="ans"]'); if (f) f.focus(); }
    return true;
  }

  // カードの読み上げる文：分野ごとに、答えを入れた形にする（敬語は読み上げない）
  function cardSpeech(deck, it) {
    var q = it.q.map(function (g) { return g.t; }).join(""), u = it.q.filter(function (g) { return g.u; }).map(function (g) { return g.t; }).join("");
    if (/読み/.test(deck)) return it.a;
    if (/書き取り|同音/.test(deck)) return u;
    if (/ことわざ|慣用句|故事/.test(deck)) return q.replace(/（[　\s]*）/, it.a);
    if (/四字熟語/.test(deck)) return it.a;
    if (/対義語|類義語/.test(deck)) return q.replace(/□/, it.a).replace(/[　\s]*[⇔＝][　\s]*/, "、");
    return "";
  }

  // にがてカード：「もう一度」を押した回数を kokugo:v2:cardmiss:<レベル> に { カードid: 回数 } で保存
  function loadMiss(lv) { try { return JSON.parse(localStorage.getItem("kokugo:v2:cardmiss:" + lv.key)) || {}; } catch (e) { return {}; } }
  function saveMiss(lv, m) { try { localStorage.setItem("kokugo:v2:cardmiss:" + lv.key, JSON.stringify(m)); } catch (e) { /* 続ける */ } }
  // 今日のまちがい：その日に「もう一度」または テストで×にしたカードを kokugo:v2:cardmissday:<レベル> に { d: 日付, ids: { カードid: 回数 } } で保存（前の日の分は消える）
  function loadMissDay(lv) {
    var m = null; try { m = JSON.parse(localStorage.getItem("kokugo:v2:cardmissday:" + lv.key)); } catch (e) { m = null; }
    return m && m.d === ymd(new Date()) && m.ids ? m : { d: ymd(new Date()), ids: {} };
  }
  function addMissDay(lv, id) {
    var m = loadMissDay(lv); m.ids[id] = (m.ids[id] || 0) + 1;
    try { localStorage.setItem("kokugo:v2:cardmissday:" + lv.key, JSON.stringify(m)); } catch (e) { /* 続ける */ }
  }
  function missDayDeck(lv, decks, known) {
    var ids = loadMissDay(lv).ids, all = [];
    decks.forEach(function (d) { d.cards.forEach(function (c) { if (ids[c.id] && !known[c.id]) all.push(c); }); });
    return { name: "今日のまちがい", inst: "今日「もう一度」やテストの×にしたカード。覚えたら「覚えた」を押そう。", cards: all };
  }
  function nigateDeck(lv, decks, known) {
    var miss = loadMiss(lv), all = [];
    decks.forEach(function (d) { d.cards.forEach(function (c) { if ((miss[c.id] || 0) >= 2 && !known[c.id]) all.push(c); }); });
    all.sort(function (a, b) { return miss[b.id] - miss[a.id]; });
    return { name: "にがてカード", inst: "「もう一度」を何度も押したカード。多い順に出ます。", cards: all };
  }

  // 今日の10枚：まだ「覚えた」になっていないカードから、日付で決まる10枚（同じ日は同じ10枚）
  function todayDeck(lv, decks, known) {
    var all = [];
    decks.forEach(function (d) { d.cards.forEach(function (c) { all.push(c); }); });
    var seed = 0, t = ymd(new Date()) + lv.key;
    for (var i = 0; i < t.length; i++) seed = (seed * 31 + t.charCodeAt(i)) >>> 0;
    function rnd() { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; }
    var pool = all.filter(function (c) { return !known[c.id] || known[c.id] === ymd(new Date()); });
    for (var j = pool.length - 1; j > 0; j--) { var k = Math.floor(rnd() * (j + 1)); var x = pool[j]; pool[j] = pool[k]; pool[k] = x; }
    return { name: "今日の10枚", inst: "いろいろな分野から10枚。毎日入れかわります。", cards: pool.slice(0, 10) };
  }

  // にがて分野の今日の5枚：覚えた割合がいちばん低い分野（5枚以上・のこりあり）から、日付で決まる5枚（今日覚えた分も今日はのこす）
  function weakDeck(lv, decks, known) {
    var today = ymd(new Date()), best = null;
    decks.forEach(function (d) {
      if (d.cards.length < 5) return;
      var left = d.cards.filter(function (c) { return !known[c.id] || known[c.id] === today; });
      if (!left.length) return;
      var r = (d.cards.length - left.length) / d.cards.length;
      if (!best || r < best.r) best = { d: d, r: r, left: left };
    });
    if (!best) return null;
    var seed = 0, t = today + lv.key + best.d.name;
    for (var i = 0; i < t.length; i++) seed = (seed * 31 + t.charCodeAt(i)) >>> 0;
    var pool = best.left.slice();
    for (var j = pool.length - 1; j > 0; j--) { seed = (seed * 1103515245 + 12345) >>> 0; var k = Math.floor(seed / 4294967296 * (j + 1)); var x = pool[j]; pool[j] = pool[k]; pool[k] = x; }
    var cards = pool.slice(0, 5);
    return { name: "にがて分野「" + best.d.name + "」今日の5枚", field: best.d.name, inst: best.d.inst, pct: Math.round(best.r * 100), cards: cards,
      left: cards.filter(function (c) { return !known[c.id]; }).length };
  }
  function weakHome(lv) {
    var w = weakDeck(lv, cardDecks(lv), loadKnown(lv));
    if (!w) return "";
    return '<a class="deck today-deck weak-deck" href="#/cards/' + lv.key + '/weak"><b>🎯 にがて分野のおすすめ：' + esc(w.field) + '</b><span>' +
      (w.left ? '覚えた割合 ' + w.pct + '%。今日の5枚（のこり ' + w.left + ' 枚）でのばそう' : '今日の5枚はぜんぶ覚えました！ また明日') + '</span></a>';
  }

  function renderCards(lv, cat, testMode) {
    var decks = cardDecks(lv), known = loadKnown(lv);
    var catRaw = cat, nigateMode = cat === "nigate", missMode = cat === "miss", weakMode = cat === "weak";
    if (cat === "today") { decks = decks.concat([todayDeck(lv, decks, known)]); cat = decks.length - 1; }
    else if (weakMode) { var wd = weakDeck(lv, decks, known) || { name: "にがて分野", cards: [] }; decks = decks.concat([wd]); cat = decks.length - 1; }
    else if (nigateMode) { decks = decks.concat([nigateDeck(lv, decks, known)]); cat = decks.length - 1; }
    else if (missMode) { decks = decks.concat([missDayDeck(lv, decks, known)]); cat = decks.length - 1; }
    var h = '<section class="hero"><h1>暗記カード（' + esc(lv.name) + '）</h1>' +
      '<p class="muted">カードをタップすると答えが出ます。覚えたら「覚えた」、まだなら「もう一度」。「覚えた」カードは次から出ません。</p></section>';
    if (cat === null || !decks[cat]) {
      var td = todayDeck(lv, decks, known), tdLeft = td.cards.filter(function (c) { return !known[c.id]; }).length;
      h += '<a class="deck today-deck" href="#/cards/' + lv.key + '/today"><b>今日の10枚</b><span>' +
        (tdLeft ? 'のこり ' + tdLeft + ' 枚' : '今日の10枚はぜんぶ覚えました！') + '</span></a>';
      var ng = nigateDeck(lv, decks, known);
      var md = missDayDeck(lv, decks, known);
      h += weakHome(lv);
      if (md.cards.length) h += '<a class="deck today-deck miss-deck" href="#/cards/' + lv.key + '/miss"><b>🔁 今日のまちがい</b><span>今日「もう一度」・×にしたカード ' + md.cards.length + ' 枚をもう一度めくる</span></a>';
      if (ng.cards.length) h += '<a class="deck today-deck nigate-deck" href="#/cards/' + lv.key + '/nigate"><b>にがてカード</b><span>「もう一度」を2回以上押したカード ' + ng.cards.length + ' 枚</span></a>';
      h += '<a class="deck today-deck write-deck" href="#/write/' + lv.key + '"><b>✍ 漢字を手で書く</b><span>書き取りの問題を、画面に指で書いて練習（なぞり書きもできます）</span></a>';
      h += '<a class="deck today-deck quiz-deck" href="#/usage"><b>使い方クイズ（4択）</b><span>ことわざ・慣用句が正しく使われている文を選ぶ（10問）</span></a>';
      h += '<a class="deck today-deck quiz-deck" href="#/quiz/' + lv.key + '"><b>意味クイズ（4択）</b><span>ことわざ・慣用句・四字熟語・故事成語の意味を4つから選ぶ（10問）</span></a>';
      h += '<div class="deck-list">';
      decks.forEach(function (d, i) {
        var k = d.cards.filter(function (c) { return known[c.id]; }).length;
        var pct = d.cards.length ? Math.round(k * 100 / d.cards.length) : 0;
        h += '<a class="deck" href="#/cards/' + lv.key + '/' + i + '"><b>' + esc(d.name) + '</b>' +
          '<span>' + d.cards.length + '枚・覚えた ' + k + '枚' + ((streakAll(lv)[lv.key + "/" + i] || {}).best ? '・連続○最高 ' + streakAll(lv)[lv.key + "/" + i].best + '枚' : '') + '</span><span class="bar"><i style="width:' + pct + '%"></i></span></a>';
      });
      h += '</div>' + recheckBox(lv, decks, known) + cardDayCal() + nigatePrintBox(lv, decks);
      return h + '<div class="pager"><a class="btn" href="#/level/' + lv.key + '">← 学習の一覧へ</a></div>';
    }
    var d = decks[cat], key = lv.key + "/" + (nigateMode ? "nigate" : missMode ? "miss" : weakMode ? "weak" : cat);
    if (testMode) return h + renderCardTest(lv, d, catRaw, known);
    var left = d.cards.filter(function (c) { return !known[c.id]; });
    var opt = cardOpt();
    if (cardState.key !== key) {
      var ids = left.map(function (c) { return c.id; });
      var order = opt.order === "seq" ? ids : shuffle(ids), miss = loadMiss(lv);
      // にがてカード（「もう一度」2回以上）を先に。にがて同士・それ以外同士の並びはそのまま
      order = order.filter(function (id) { return (miss[id] || 0) >= 2; }).concat(order.filter(function (id) { return (miss[id] || 0) < 2; }));
      cardState = { key: key, order: order, pos: 0, flipped: false };
    }
    // 今日のまちがい：あとから増えたカードを順番の最後に足す
    if (missMode) left.forEach(function (c) { if (cardState.order.indexOf(c.id) < 0) cardState.order.push(c.id); });
    // 覚えたカードを順番から外す
    var inDeck = {}; left.forEach(function (c) { inDeck[c.id] = 1; });
    cardState.order = cardState.order.filter(function (id) { return !known[id] && inDeck[id]; });
    if (cardState.pos >= cardState.order.length) cardState.pos = 0;
    h += '<div class="deck-head"><b>' + esc(d.name) + '</b><span>のこり ' + left.length + ' / ' + d.cards.length + '枚</span></div>' +
      '<div class="card-opts"><label>順番 <select data-act="cardopt" data-f="order"><option value="shuffle"' + (opt.order !== "seq" ? " selected" : "") + '>シャッフル</option>' +
      '<option value="seq"' + (opt.order === "seq" ? " selected" : "") + '>回の順</option></select></label>' +
      '<label>向き <select data-act="cardopt" data-f="dir"><option value="fwd"' + (opt.dir !== "rev" ? " selected" : "") + '>問題→答え</option>' +
      '<option value="rev"' + (opt.dir === "rev" ? " selected" : "") + '>答え→問題</option></select></label></div>';
    if (!cardState.order.length && missMode) {
      h += '<div class="panel"><p>今日のまちがいカードは、いまはありません。今日「もう一度」を押したカードや、テストモードで×にしたカードがここに集まります。</p></div>';
    } else if (!cardState.order.length && weakMode) {
      h += '<div class="panel"><p>今日の「にがて分野」5枚は、ぜんぶ覚えました！ また明日、新しい5枚が出ます。</p><div class="btn-row"><a class="btn" href="#/cards/' + lv.key + '">分野の一覧へ</a></div></div>';
    } else if (!cardState.order.length && nigateMode) {
      h += '<div class="panel"><p>にがてカードはありません。「もう一度」を2回以上押したカードがここに集まります。</p></div>';
    } else if (!cardState.order.length) {
      h += '<div class="panel"><p>この分野のカードは全部「覚えた」になりました。</p>' +
        '<div class="btn-row"><button class="btn" data-act="cards-reset" data-cat="' + cat + '">「覚えた」を消して、もう一度全部やる</button></div></div>';
    } else {
      var c = null;
      d.cards.forEach(function (x) { if (x.id === cardState.order[cardState.pos]) c = x; });
      var rev = opt.dir === "rev";
      h += '<button class="flashcard' + (cardState.flipped ? " flipped" : "") + '" data-act="card-flip" aria-label="カードをめくる">' +
        (rev ? '<span class="fc-a">' + esc(c.it.a) + '</span>' : '<span class="fc-q">' + segHTML(c.it.q) + '</span>') +
        (c.it.mean ? '<span class="fc-mean">' + esc(c.it.mean) + '</span>' : '') +
        (cardState.flipped ? (rev ? '<span class="fc-q">' + segHTML(c.it.q) + '</span>' : '<span class="fc-a">' + esc(c.it.a) + '</span>')
          : '<span class="fc-hint">タップして' + (rev ? "問題" : "答え") + 'を見る</span>') +
        (cardState.flipped && examples()[cardSpeech(d.name, c.it)] ? '<span class="fc-ex">あなたの例文：' + esc(examples()[cardSpeech(d.name, c.it)]) + '</span>' : '') +
        '<span class="fc-from">' + esc(noLabel(c.from)) + ((loadMiss(lv)[c.id] || 0) >= 2 ? '　<span class="fc-nigate">にがて（もう一度 ' + loadMiss(lv)[c.id] + '回）</span>' : '') + '</span></button>' +
        '<div class="btn-row card-btns">' +
        (cardState.flipped && ttsOK() && cardSpeech(d.name, c.it) ? '<button class="btn say-btn" data-act="card-say" data-t="' + esc(cardSpeech(d.name, c.it)) + '" aria-label="読みを聞く">🔊</button>' : '') +
        '<button class="btn" data-act="card-again" data-id="' + esc(c.id) + '">もう一度</button>' +
        '<button class="btn primary" data-act="card-known" data-id="' + esc(c.id) + '">覚えた</button></div>' +
        '<p class="muted small">' + (cardState.pos + 1) + ' / ' + cardState.order.length + ' 枚目　' + esc(d.inst) + '</p>' + streakLine(lv);
    }
    h += '<div class="btn-row" style="margin-top:10px"><a class="btn" href="#/cards/' + lv.key + '/' + catRaw + '/test">📝 テストモード（10枚）</a><span class="muted small">答えを書いてから見て、自分で○×をつける</span></div>';
    var printCards = left.length ? left : d.cards;
    h += '<div class="btn-row" style="margin-top:10px"><button class="btn" data-act="cards-print">カードを印刷する（' + printCards.length + '枚）</button>' +
      '<span class="muted small">まだ覚えていないカード（全部覚えたときは全部）を、切って使えるカードにします。裏面は両面印刷（長辺とじ）用です。</span></div>';
    h += renderCardsPrint(d.name, printCards);
    return h + '<div class="pager"><a class="btn" href="#/cards/' + lv.key + '">← 分野の一覧へ</a></div>';
  }

  // 印刷用：1ページに 3列×6行＝18枚。表のページのすぐあとに、同じ並びを左右反対にした裏のページ
  // 「覚えた」ふり返りテスト：7日以上前に「覚えた」にしたカードから、日付で決まる10枚をもう一度確かめる。
  // 結果は kokugo:v2:cardrecheck:<レベル> に { カードid: { d: 日付, ok: 1/0 } }（新しいキー）。わすれていたカードは「覚えた」を外し、にがての回数に1足す
  var rcFlip = {};
  function rcLoad(lv) { try { return JSON.parse(localStorage.getItem("kokugo:v2:cardrecheck:" + lv.key)) || {}; } catch (e) { return {}; } }
  function rcSave(lv, a) { try { localStorage.setItem("kokugo:v2:cardrecheck:" + lv.key, JSON.stringify(a)); } catch (e) { /* 続ける */ } }
  function recheckSet(lv, decks, known) {
    var today = ymd(new Date()), lim = new Date(); lim.setDate(lim.getDate() - 7); var limS = ymd(lim);
    var rc = rcLoad(lv), done = [], pool = [];
    decks.forEach(function (d) { d.cards.forEach(function (c) {
      var r = rc[c.id];
      if (r && r.d === today) { done.push({ c: c, d: d, r: r }); return; }
      var kd = known[c.id];
      if (typeof kd !== "string" || kd > limS) return;            // 日付つきで7日以上前に覚えたものだけ
      if (r && r.ok && r.d > ymd(new Date(Date.now() - 30 * 86400000))) return;   // 30日以内に確かめて覚えていたものは出さない
      pool.push({ c: c, d: d });
    }); });
    var seed = 7; for (var i = 0; i < (today + lv.key).length; i++) seed = (seed * 31 + (today + lv.key).charCodeAt(i)) >>> 0;
    pool.sort(function (a, b) { var x = (hs(a.c.id) ^ seed) >>> 0, y = (hs(b.c.id) ^ seed) >>> 0; return x - y; });
    function hs(t) { var v = 0; for (var j = 0; j < t.length; j++) v = (v * 33 + t.charCodeAt(j)) >>> 0; return v; }
    return { done: done, todo: pool.slice(0, Math.max(0, 10 - done.length)) };
  }
  function recheckBox(lv, decks, known) {
    var S = recheckSet(lv, decks, known);
    if (!S.done.length && !S.todo.length) return "";
    var n = S.done.length + S.todo.length, ok = S.done.filter(function (x) { return x.r.ok; }).length;
    var h = '<section class="panel rc-box"><h2>🔍 「覚えた」ふり返りテスト</h2><p class="small">1週間以上前に「覚えた」にしたカードを、本当に覚えているか確かめよう（' + S.done.length + ' / ' + n + '枚）。わすれていたカードは「覚えた」が外れて、もう一度練習に出てきます。</p>';
    if (S.todo.length) {
      var x = S.todo[0], open = rcFlip[x.c.id];
      h += '<div class="rc-card"><span class="small muted">' + esc(x.d.name) + '</span><p class="rc-q">' + segHTML(x.c.it.q) + '</p>' + (x.c.it.mean ? '<p class="small">' + esc(x.c.it.mean) + '</p>' : '') +
        (open ? '<p class="rc-a">答え：<b>' + esc(x.c.it.a) + '</b></p><div class="btn-row"><button class="btn primary" data-act="rc-ok" data-id="' + esc(x.c.id) + '">○ 覚えていた</button><button class="btn" data-act="rc-ng" data-id="' + esc(x.c.id) + '">× わすれていた</button></div>'
          : '<div class="btn-row"><button class="btn primary" data-act="rc-flip" data-id="' + esc(x.c.id) + '">答えを見る</button></div>') + '</div>';
    } else {
      h += '<p class="rc-end"><b>今日のふり返り ' + ok + ' / ' + n + '枚 覚えていました！</b>' + (ok < n ? '　わすれていた ' + (n - ok) + '枚は、もう一度カードで練習しよう。' : '　しっかり身についているね。') + '</p>';
    }
    return h + '</section>';
  }

  // 苦手だけ小テスト：「もう一度」やテストの×が1回以上のカードを多い順に（最大30問）集め、A4の小テスト（答えつき）にして印刷する
  function nigatePrintBox(lv, decks) {
    var miss = loadMiss(lv), all = [];
    decks.forEach(function (d) { d.cards.forEach(function (c) { if ((miss[c.id] || 0) >= 1) all.push({ c: c, d: d, n: miss[c.id] }); }); });
    if (!all.length) return "";
    all.sort(function (a, b) { return b.n - a.n; });
    var list = all.slice(0, 30), name = curProfile().name;
    var h = '<section class="panel ngt-box"><h2>🖨 苦手だけ小テスト</h2><p class="small">「もう一度」やテストで×にした回数が多いカードから <b>' + list.length + '問</b>' +
      (all.length > 30 ? '（全' + all.length + '枚のうち多い順に30問）' : '') + 'を集めて、A4の小テストにします。答えは別のページに出ます。</p>' +
      '<ol class="ngt-peek small">' + list.slice(0, 5).map(function (x) { return '<li>' + segHTML(x.c.it.q) + '<span class="muted">（×' + x.n + '）</span></li>'; }).join("") + '</ol>' +
      (list.length > 5 ? '<p class="small muted">ほか ' + (list.length - 5) + '問</p>' : '') +
      '<div class="btn-row"><button class="btn primary" data-act="ngt-print">苦手だけ小テストを印刷する</button></div>';
    h += '<div class="ngt-sheet" aria-hidden="true"><div class="ngt-page"><h3 class="ngt-title">苦手だけ小テスト（' + esc(lv.name) + '）<span>' + ymd(new Date()) + (name ? '　' + esc(name) : '') + '　　　点 / ' + list.length + '</span></h3><ol class="ngt-qs">' +
      list.map(function (x) { return '<li><span class="ngt-k">' + esc(x.d.name) + '</span><span class="ngt-q">' + segHTML(x.c.it.q) + (x.c.it.mean ? '<small class="ngt-mean">' + esc(x.c.it.mean) + '</small>' : '') + '</span><span class="ngt-box2"></span></li>'; }).join("") +
      '</ol></div><div class="ngt-page ngt-ans"><h3 class="ngt-title">苦手だけ小テスト　答え</h3><ol class="ngt-as">' +
      list.map(function (x) { return '<li><b>' + esc(x.c.it.a) + '</b><small>' + esc(noLabel(x.c.from)) + '</small></li>'; }).join("") + '</ol></div></div></section>';
    return h;
  }

  function renderCardsPrint(name, cards) {
    var COLS = 3, PER = 18, h = '<section class="cards-print" aria-hidden="true">';
    for (var i = 0; i < cards.length; i += PER) {
      var page = cards.slice(i, i + PER);
      h += '<div class="cp-page"><div class="cp-title">' + esc(name) + '（表）</div><div class="cp-grid">';
      page.forEach(function (c) {
        h += '<div class="cp-card"><span class="cp-q">' + segHTML(c.it.q) + '</span>' + (c.it.mean ? '<span class="cp-mean">' + esc(c.it.mean) + '</span>' : '') + '</div>';
      });
      h += '</div></div><div class="cp-page"><div class="cp-title">' + esc(name) + '（裏・答え）</div><div class="cp-grid">';
      for (var r = 0; r < Math.ceil(page.length / COLS); r++) {
        for (var cidx = COLS - 1; cidx >= 0; cidx--) {
          var c2 = page[r * COLS + cidx];
          h += '<div class="cp-card back">' + (c2 ? '<span class="cp-a">' + esc(c2.it.a) + '</span><span class="cp-from">' + esc(noLabel(c2.from)) + '</span>' : '') + '</div>';
        }
      }
      h += '</div></div>';
    }
    return h + '</section>';
  }

  // ------------------------------------------------------------ 意味クイズ（4択）

  // 語句（意味がついているもの）から10問。まちがえた語は kokugo:v2:quizmiss:<レベル> に残し、次の回で先に出す
  var quiz = null;

  function phraseOf(it) {
    var q = it.q.map(function (g) { return g.t; }).join("");
    if (/（[\s　]*）/.test(q)) return q.replace(/（[\s　]*）/, it.a);
    if (/□/.test(q)) return it.a;
    return q;
  }

  function quizMiss(lv) { try { return JSON.parse(localStorage.getItem("kokugo:v2:quizmiss:" + lv.key)) || []; } catch (e) { return []; } }
  function saveQuizMiss(lv, m) { try { localStorage.setItem("kokugo:v2:quizmiss:" + lv.key, JSON.stringify(m)); } catch (e) { /* 保存できなくても続ける */ } }

  function newQuiz(lv) {
    var pool = [];
    cardDecks(lv).forEach(function (d) { d.cards.forEach(function (c) { if (c.it.mean) pool.push({ id: c.id, phrase: phraseOf(c.it), mean: c.it.mean, deck: d.name }); }); });
    if (pool.length < 4) return null;
    var miss = quizMiss(lv), first = pool.filter(function (x) { return miss.indexOf(x.id) >= 0; });
    var rest = shuffle(pool.filter(function (x) { return miss.indexOf(x.id) < 0; }));
    var qs = shuffle(first).concat(rest).slice(0, 10).map(function (x) {
      var others = shuffle(pool.filter(function (y) { return y.mean !== x.mean && y.deck === x.deck; }));
      if (others.length < 3) others = others.concat(shuffle(pool.filter(function (y) { return y.mean !== x.mean && y.deck !== x.deck; })));
      return { x: x, opts: shuffle([x.mean].concat(others.slice(0, 3).map(function (y) { return y.mean; }))), pick: null };
    });
    return { lv: lv.key, qs: qs, pos: 0, fromMiss: first.length };
  }

  function renderQuiz(lv) {
    if (!quiz || quiz.lv !== lv.key) quiz = newQuiz(lv);
    var h = '<section class="hero"><h1>意味クイズ（' + esc(lv.name) + '）</h1>' +
      '<p class="muted">ことばの意味を、4つの中から選ぼう。まちがえたことばは、次のクイズで先に出ます。</p></section>';
    if (!quiz) return h + '<p class="muted">意味つきのことばがまだありません。</p>';
    if (quiz.pos >= quiz.qs.length) {
      var ok = quiz.qs.filter(function (q) { return q.pick === q.x.mean; }).length;
      h += '<div class="panel"><h2>結果　' + ok + ' / ' + quiz.qs.length + '</h2><ul class="quiz-review">';
      quiz.qs.forEach(function (q) {
        var right = q.pick === q.x.mean;
        h += '<li class="' + (right ? "ok" : "ng") + '"><b>' + (right ? "○" : "×") + ' ' + esc(q.x.phrase) + '</b><span>' + esc(q.x.mean) + '</span></li>';
      });
      h += '</ul><div class="btn-row"><button class="btn primary" data-act="quiz-new">もう一度（新しい10問）</button></div></div>';
      return h + '<div class="pager"><a class="btn" href="#/cards/' + lv.key + '">← 暗記カードへ</a></div>';
    }
    var q = quiz.qs[quiz.pos], answered = q.pick !== null;
    h += '<div class="quiz-head muted small">' + (quiz.pos + 1) + ' / ' + quiz.qs.length + '問　' + esc(q.x.deck) + (quiz.pos < quiz.fromMiss ? '　<span class="tag-miss">前にまちがえた</span>' : '') + '</div>' +
      '<div class="quiz-phrase">' + esc(q.x.phrase) + '</div><div class="quiz-opts">';
    q.opts.forEach(function (o, i) {
      var cls = !answered ? "" : o === q.x.mean ? " right" : o === q.pick ? " wrong" : "";
      h += '<button class="quiz-opt' + cls + '" data-act="quiz-pick" data-i="' + i + '"' + (answered ? " disabled" : "") + '><b>' + "アイウエ"[i] + '</b>' + esc(o) + '</button>';
    });
    h += '</div>';
    if (answered) {
      h += '<p class="quiz-msg ' + (q.pick === q.x.mean ? "ok" : "ng") + '">' + (q.pick === q.x.mean ? "○ 正解！" : "× 正しい意味は「" + esc(q.x.mean) + "」") + '</p>' +
        '<div class="btn-row"><button class="btn primary" data-act="quiz-next">' + (quiz.pos + 1 < quiz.qs.length ? "次の問題 →" : "結果を見る") + '</button></div>';
    }
    return h + '<div class="pager"><a class="btn" href="#/cards/' + lv.key + '">← 暗記カードへ</a></div>';
  }

  function quizClick(el, r) {
    var lv = levelOf(r.level), act = el.dataset.act;
    if (act === "quiz-pick" && quiz) {
      var q = quiz.qs[quiz.pos];
      if (q.pick !== null) return true;
      q.pick = q.opts[+el.dataset.i];
      var miss = quizMiss(lv), i = miss.indexOf(q.x.id);
      if (q.pick === q.x.mean) { if (i >= 0) miss.splice(i, 1); } else if (i < 0) miss.push(q.x.id);
      saveQuizMiss(lv, miss.slice(-200));
      render(); return true;
    }
    if (act === "quiz-next" && quiz) {
      quiz.pos++;
      if (quiz.pos >= quiz.qs.length) {
        markStudied();
        logGrade({ lv: lv.key, no: 0, k: "クイズ", ok: quiz.qs.filter(function (x) { return x.pick === x.x.mean; }).length, n: quiz.qs.length });
      }
      render(); return true;
    }
    if (act === "quiz-new") { quiz = newQuiz(lv); render(); return true; }
    return false;
  }

  function cardOpt() {
    try { return JSON.parse(localStorage.getItem("kokugo:v2:cardopt")) || {}; } catch (e) { return {}; }
  }

  view.addEventListener("change", function (e) {
    var t = e.target;
    if (!t.dataset || t.dataset.act !== "cardopt") return;
    var o = cardOpt();
    o[t.dataset.f] = t.value;
    try { localStorage.setItem("kokugo:v2:cardopt", JSON.stringify(o)); } catch (err) { /* 保存できなくても続ける */ }
    cardState.key = null;   // 順番を作り直す
    render();
  });

  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  // 暗記カードの連続正解記録：kokugo:v2:cardstreak:<レベル> に { "<分野のキー>": { name, cur, best, d } } で保存。
  // 「覚えた」で1つふえ、「もう一度」で0にもどる。最高記録（3枚以上）を更新したら知らせる
  function streakAll(lv) { try { return JSON.parse(localStorage.getItem("kokugo:v2:cardstreak:" + lv.key)) || {}; } catch (e) { return {}; } }
  function streakBump(lv, ok) {
    var k = cardState.key; if (!k) return;
    var suf = k.split("/")[1], name = suf === "miss" ? "今日のまちがい" : suf === "nigate" ? "にがてカード" : (cardDecks(lv)[+suf] || {}).name;
    if (!name) return;
    var all = streakAll(lv), x = all[k] || (all[k] = { name: name, cur: 0, best: 0, d: "" });
    x.name = name;
    if (ok) {
      if (!x.cur) x.from = x.best;
      x.cur++;
      if (x.cur > x.best) { x.best = x.cur; x.d = ymd(new Date()); }
      if (x.cur >= 3 && x.cur === Math.max((x.from || 0) + 1, 3)) setTimeout(function () { toast("🏅 連続正解の最高記録を更新！ " + x.cur + "枚"); }, 0);
    } else x.cur = 0;
    try { localStorage.setItem("kokugo:v2:cardstreak:" + lv.key, JSON.stringify(all)); } catch (e) { /* 続ける */ }
  }
  function streakLine(lv) {
    var x = streakAll(lv)[cardState.key];
    if (!x || (!x.cur && !x.best)) return '';
    return '<p class="small cs-line">🔥 連続○ <b>' + x.cur + '</b>枚　<span class="muted">この分野の最高 ' + x.best + '枚' + (x.d ? '（' + esc(x.d.slice(5).replace("-", "/")) + '）' : '') + '</span></p>';
  }

  // 暗記カードの「今日の10枚」達成カレンダー：カードで「覚えた」「もう一度」をおした数を日ごとに
  // kokugo:v2:cardday に { "YYYY-MM-DD": 枚数 } で数え（全レベル合計）、10枚以上の日に印をつけた月のカレンダーを出す
  var cdOff = 0;
  function cardDays() { try { return JSON.parse(localStorage.getItem("kokugo:v2:cardday")) || {}; } catch (e) { return {}; } }
  function cardDayAdd() {
    var m = cardDays(), t = ymd(new Date()), before = m[t] || 0;
    m[t] = before + 1;
    try { localStorage.setItem("kokugo:v2:cardday", JSON.stringify(m)); } catch (e) { /* 続ける */ }
    if (before === 9) setTimeout(function () { toast("🎯 今日の10枚 達成！ カレンダーに印がつきました"); }, 0);
  }
  function cardDayCal() {
    var m = cardDays(), now = new Date(), base = new Date(now.getFullYear(), now.getMonth() + cdOff, 1), y = base.getFullYear(), mo = base.getMonth();
    var first = new Date(y, mo, 1).getDay(), nDays = new Date(y, mo + 1, 0).getDate(), today = ymd(now), hit = 0, cells = "";
    for (var i = 0; i < first; i++) cells += '<span class="cdc-c off"></span>';
    for (var dd = 1; dd <= nDays; dd++) {
      var k = ymd(new Date(y, mo, dd)), n = m[k] || 0, ok = n >= 10;
      if (ok) hit++;
      cells += '<span class="cdc-c' + (ok ? ' ok' : n ? ' some' : '') + (k === today ? ' today' : '') + '" title="' + (mo + 1) + '/' + dd + '　' + n + '枚"><small>' + dd + '</small>' + (ok ? '<b>🎯</b>' : n ? '<i>' + n + '</i>' : '') + '</span>';
    }
    var tn = m[today] || 0;
    return '<section class="panel cdc-box"><div class="cdc-head"><h3>🎯 「今日の10枚」達成カレンダー</h3>' +
      '<span class="cdc-nav"><button class="btn small" data-act="cd-prev" aria-label="前の月">◀</button><b>' + y + '年' + (mo + 1) + '月</b><button class="btn small" data-act="cd-next" aria-label="次の月"' + (cdOff >= 0 ? ' disabled' : '') + '>▶</button></span></div>' +
      '<div class="cdc-grid">' + "日月火水木金土".split("").map(function (w) { return '<span class="cdc-w">' + w + '</span>'; }).join("") + cells + '</div>' +
      '<p class="small">' + (cdOff === 0 ? '今日は <b>' + tn + '</b>枚' + (tn >= 10 ? '（達成！）' : '（あと' + (10 - tn) + '枚で達成）') + '　' : '') + 'この月の達成：<b>' + hit + '</b>日</p>' +
      '<p class="muted small">カードで「覚えた」「もう一度」をおした枚数を数えています（全レベルの合計）。</p></section>';
  }

  function cardsClick(el, r) {
    var lv = levelOf(r.level), act = el.dataset.act;
    if (cardTestClick(el, lv)) return true;
    if (act === "ngt-print") {
      document.body.classList.add("printing-ngt");
      window.print();
      setTimeout(function () { document.body.classList.remove("printing-ngt"); }, 500);
      return true;
    }
    if (act === "cards-print") {
      document.body.classList.add("printing-cards");
      window.print();
      document.body.classList.remove("printing-cards");
      return true;
    }
    if (act === "rc-flip") { rcFlip[el.dataset.id] = 1; var y0 = window.scrollY; render(); window.scrollTo(0, y0); return true; }
    if (act === "rc-ok" || act === "rc-ng") {
      var rc = rcLoad(lv); rc[el.dataset.id] = { d: ymd(new Date()), ok: act === "rc-ok" ? 1 : 0 }; rcSave(lv, rc);
      if (act === "rc-ng") { var kn = loadKnown(lv); delete kn[el.dataset.id]; saveKnown(lv, kn); var ms2 = loadMiss(lv); ms2[el.dataset.id] = (ms2[el.dataset.id] || 0) + 1; saveMiss(lv, ms2); }
      var y1 = window.scrollY; render(); window.scrollTo(0, y1); return true;
    }
    if (act === "card-say") { sayWord(el.dataset.t); return true; }
    if (act === "card-flip") { cardState.flipped = !cardState.flipped; render(); return true; }
    if (act === "cd-prev" || act === "cd-next") { cdOff += act === "cd-prev" ? -1 : 1; if (cdOff > 0) cdOff = 0; var cy = window.scrollY; render(); window.scrollTo(0, cy); return true; }
    if ((act === "card-again" || act === "card-known") && el.dataset.id) cardDayAdd();
    if (act === "card-again" && el.dataset.id) streakBump(lv, false);
    if (act === "card-again" && el.dataset.id) { var ms = loadMiss(lv); ms[el.dataset.id] = (ms[el.dataset.id] || 0) + 1; saveMiss(lv, ms); addMissDay(lv, el.dataset.id); }
    if (act === "card-again") { cardState.pos = (cardState.pos + 1) % Math.max(1, cardState.order.length); cardState.flipped = false; render(); return true; }
    if (act === "card-known") {
      var k = loadKnown(lv); k[el.dataset.id] = ymd(new Date()); saveKnown(lv, k);
      streakBump(lv, true);
      cardState.flipped = false; render(); return true;
    }
    if (act === "cards-reset") {
      var decks = cardDecks(lv), k2 = loadKnown(lv);
      var deck = decks[+el.dataset.cat] || todayDeck(lv, decks, k2);
      deck.cards.forEach(function (c) { delete k2[c.id]; });
      saveKnown(lv, k2); cardState.key = null; render(); return true;
    }
    return false;
  }

  // ------------------------------------------------------------ 今日の小さなゴール

  // その日にやることを自分で1〜3つ選ぶ。kokugo:v2:daygoal に { d: 日付, g: [ゴールのキー], hana: 花丸を出したか }
  var DAY_GOALS = [
    { k: "kanji", label: "漢字テスト1回", ok: function (t) { return t.log.some(function (x) { return x.k === "漢字"; }); } },
    { k: "goku", label: "語句テスト1回", ok: function (t) { return t.log.some(function (x) { return x.k === "語句"; }); } },
    { k: "chobun", label: "長文1問", ok: function (t) { return t.log.some(function (x) { return x.k === "長文"; }); } },
    { k: "naoshi", label: "まちがい直し", ok: function (t) { return t.log.some(function (x) { return x.k === "直し"; }); } },
    { k: "practice", label: "練習メニュー1つ", ok: function (t) { return t.pm > 0 || t.log.some(function (x) { return x.k === "クイズ"; }); } },
    { k: "min15", label: "15分学習", ok: function (t) { return t.sec >= 900; } }
  ];
  function dayGoalGet() {
    var g = null; try { g = JSON.parse(localStorage.getItem("kokugo:v2:daygoal")); } catch (e) { g = null; }
    return g && g.d === ymd(new Date()) ? g : { d: ymd(new Date()), g: [], hana: false };
  }
  function dayGoalSet(g) { try { localStorage.setItem("kokugo:v2:daygoal", JSON.stringify(g)); } catch (e) { /* 続ける */ } }
  function dayGoalHTML(todayLog) {
    var g = dayGoalGet(), today = ymd(new Date()), pm = pmDays()[today] || {}, npm = 0;
    Object.keys(pm).forEach(function (k) { npm += pm[k]; });
    var t = { log: todayLog, pm: npm, sec: studyTimes()[today] || 0 };
    var chosen = DAY_GOALS.filter(function (x) { return g.g.indexOf(x.k) >= 0; });
    var done = chosen.filter(function (x) { return x.ok(t); }).length, all = chosen.length && done === chosen.length;
    if (all && !g.hana) { g.hana = true; dayGoalSet(g); setTimeout(function () { toast("💮 今日のゴールをたっせい！ よくがんばりました"); }, 400); }
    var h = '<section class="day-goal' + (all ? ' all' : '') + '" aria-label="今日のゴール"><div class="dg-head"><b>' + (all ? '💮 ' : '🎯 ') + '今日のゴール</b><span class="muted small">' +
      (chosen.length ? done + ' / ' + chosen.length + ' できた' : '小さなゴールを1〜3つ選ぼう') + '</span></div><div class="dg-chips">';
    DAY_GOALS.forEach(function (x) {
      var on = g.g.indexOf(x.k) >= 0, ok = on && x.ok(t);
      h += '<button class="dg-chip' + (on ? ' on' : '') + (ok ? ' ok' : '') + '" data-act="dg-toggle" data-k="' + x.k + '" aria-pressed="' + on + '">' + (ok ? '✓ ' : '') + esc(x.label) + '</button>';
    });
    return h + '</div></section>';
  }

  // ------------------------------------------------------------ 今日のメニュー

  function renderTodayMenu(lv) {
    var today = ymd(new Date()), log;
    try { log = JSON.parse(localStorage.getItem("kokugo:v2:log")) || []; } catch (e) { log = []; }
    var todayLog = log.filter(function (x) { return x.d === today; });
    var rows = [];
    // 1. 授業：まだ終わっていない最初の回
    var next = null;
    lv.lessons.forEach(function (L) { if (!next && !dayDone(L)) next = L; });
    var lessonDone = todayLog.some(function (x) { return x.lv === lv.key && x.no; });
    if (next) rows.push({ done: lessonDone, html: '<a href="' + path(next, resumeStep(next, load(next))) + '">' + noLabel(next) + '「' + esc(next.passage.title) + '」を進める</a>' });
    // 2. 今日の10枚
    var decks = cardDecks(lv), known = loadKnown(lv), td = todayDeck(lv, decks, known);
    var tdLeft = td.cards.filter(function (c) { return !known[c.id]; }).length;
    if (td.cards.length) rows.push({ done: !tdLeft, html: '<a href="#/cards/' + lv.key + '/today">暗記カード 今日の10枚</a>' + (tdLeft ? '（のこり' + tdLeft + '枚）' : '') });
    // 3. まちがい直し
    var M = mistakes(lv), R = loadReview(lv);
    var left = M.items.filter(function (x) { return !R.done[x.id]; }).length + M.qs.length;
    if (left) rows.push({ done: false, html: '<a href="#/review/' + lv.key + '">まちがい直し</a>（のこり' + left + '問）' });
    // おすすめの1問（苦手な設問の種類から）
    var rec = recommendQ(lv);
    if (rec) {
      rows.push({ done: rec.doneToday, html: '<a href="' + path(rec.L, "q" + rec.Q.no) + '">おすすめの1問：' + noLabel(rec.L) + ' 問' + rec.Q.kanji + '</a>' +
        '<span class="muted small">（' + esc(rec.why) + '）</span>' });
    }
    // 練習メニューから1つ（苦手から選ぶ）
    var rp2 = recommendPractice(lv);
    if (rp2) rows.push({ done: rp2.doneToday, html: '<a href="' + rp2.href + '">練習：' + esc(rp2.name) + '</a><span class="muted small">（' + esc(rp2.why) + '）</span>' });
    // 長文の読み直し（解いてから3日後・7日後）
    rereadDue(lv).slice(0, 2).forEach(function (x) {
      rows.push({ done: x.doneToday, html: '<a href="' + path(x.L, "read") + '">' + noLabel(x.L) + '「' + esc(x.L.passage.title) + '」をもう一度読もう</a>' +
        '<span class="muted small">（解いてから' + x.days + '日）</span>' });
    });
    // 長文の解き直し予定（今日まで）
    var rdue = redoList().filter(function (x) { return x.due <= today; });
    if (rdue.length) rows.push({ done: false, html: '長文の解き直し（' + rdue.length + '問）：' + rdue.slice(0, 3).map(function (x) { return esc(x.L.levelName) + ' ' + esc(noLabel(x.L)) + ' 問' + esc(x.Q.kanji); }).join("、") + (rdue.length > 3 ? ' ほか' : '') });
    // 4. めあて
    var g = getGoal();
    if (g) {
      var pr = weekProgress(), need = [];
      GOAL_ITEMS.forEach(function (it) { if (pr[it.k] < g[it.k]) need.push(it.label + "あと" + (g[it.k] - pr[it.k]) + it.unit); });
      rows.push({ done: !need.length, html: '今週のめあて' + (need.length ? '：' + esc(need.join("・")) : '：たっせい！') });
    }
    if (!rows.length) return pmMemoHome() + dayGoalHTML(todayLog);
    var n = rows.filter(function (r) { return r.done; }).length;
    return '<section class="today-menu" aria-label="今日のメニュー"><div class="tm-head"><b>今日のメニュー</b><span class="muted small">' + n + ' / ' + rows.length + ' できた</span></div><ul>' +
      rows.map(function (r) { return '<li class="' + (r.done ? "done" : "") + '"><span class="tm-check" aria-hidden="true">' + (r.done ? "✓" : "") + '</span><span>' + r.html + '</span></li>'; }).join("") +
      '</ul><div class="btn-row tdl-btn"><button class="btn small" data-act="tdl-print">🖨 チェックリストを印刷</button></div>' + tdlSheet(rows) + '</section>' + pmMemoHome() + dayGoalHTML(todayLog);
  }
  view.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest('[data-act="tdl-print"]'); if (!b) return;
    var sh = b.closest(".today-menu").querySelector(".tdl-sheet"), root = document.createElement("div");
    root.id = "tdl-print-root"; root.innerHTML = sh.outerHTML; document.body.appendChild(root);
    document.body.classList.add("printing-tdl"); window.print();
    setTimeout(function () { document.body.classList.remove("printing-tdl"); if (root.parentNode) root.parentNode.removeChild(root); }, 500);
  });
  // 「今日やること」チェックリスト：今日のメニューを、チェックらんつきの1枚にして印刷する
  function tdlSheet(rows) {
    var d = new Date(), wd = "日月火水木金土".charAt(d.getDay()), name = curProfile().name;
    var txt = function (h) { var t = document.createElement("div"); t.innerHTML = h; return t.textContent; };
    return '<div class="tdl-sheet" aria-hidden="true"><h2>今日やること</h2><p class="tdl-date">' + (d.getMonth() + 1) + '月' + d.getDate() + '日（' + wd + '）' + (name ? '　' + esc(name) : '') + '</p><ol>' +
      rows.map(function (r) { return '<li><span class="tdl-box">' + (r.done ? '✓' : '') + '</span>' + esc(txt(r.html)) + '</li>'; }).join("") +
      '<li><span class="tdl-box"></span>（自分で決めたこと）<span class="tdl-line"></span></li></ol>' +
      '<div class="tdl-memo"><b>できたこと・気づいたこと</b><i></i><i></i><i></i></div><div class="tdl-sign">おうちの人のサイン<span></span></div></div>';
  }

  // ------------------------------------------------------------ ホームのお知らせ（2つ以上あるときは1つにたたむ）

  var noticesOpen = false;
  function homeNotices(lv) {
    var items = [
      { t: "先週のふり返り", h: renderLastWeek() },
      { t: "レベルのおすすめ", h: levelSuggest(lv) },
      { t: "記録の保存", h: backupBanner() }
    ].filter(function (x) { return x.h; });
    if (!items.length) return "";
    if (items.length === 1) return items[0].h;
    return '<details class="home-notices"' + (noticesOpen ? " open" : "") + '><summary>🔔 お知らせ（' + items.length + '件）<span class="muted small">　' +
      items.map(function (x) { return esc(x.t); }).join("・") + '</span></summary>' + items.map(function (x) { return x.h; }).join("") + '</details>';
  }
  document.addEventListener("toggle", function (e) {
    if (e.target && e.target.classList && e.target.classList.contains("home-notices")) noticesOpen = e.target.open;
  }, true);

  // ------------------------------------------------------------ レベルのおすすめ（基礎 ⇔ 発展）

  // この14日間の答え合わせから、基礎で長文・漢字とも85%以上なら発展を、発展で長文が40%未満なら基礎を、ひかえめにすすめる。
  // 「閉じる」を押した日から7日間は出さない（kokugo:v2:lvsuggest に日付）
  function levelSuggest(lv) {
    if (lv.key !== "kiso" && lv.key !== "hatten") return "";
    var closed = "";
    try { closed = localStorage.getItem("kokugo:v2:lvsuggest") || ""; } catch (e) { /* 続ける */ }
    if (closed && daysSince(closed) < 7) return "";
    var log;
    try { log = JSON.parse(localStorage.getItem("kokugo:v2:log")) || []; } catch (e) { log = []; }
    var from = new Date(); from.setDate(from.getDate() - 13);
    var f = ymd(from), c = { ok: 0, n: 0 }, k = { ok: 0, n: 0 }, lessons = {};
    log.forEach(function (x) {
      if (x.lv !== lv.key || x.d < f) return;
      if (x.k === "長文") { c.ok += x.ok; c.n += x.n; if (x.no) lessons[x.no] = 1; }
      if (x.k === "漢字") { k.ok += x.ok; k.n += x.n; }
    });
    var nl = Object.keys(lessons).length;
    if (nl < 3 || c.n < 9) return "";
    var cr = c.ok / c.n, kr = k.n ? k.ok / k.n : null, msg = "", to = null;
    if (lv.key === "kiso" && cr >= 0.85 && (kr === null || kr >= 0.85)) {
      to = "hatten"; msg = "この2週間、基礎の長文の正答率が " + Math.round(cr * 100) + "%" + (kr !== null ? "、漢字が " + Math.round(kr * 100) + "%" : "") + " です。発展にも挑戦してみませんか？（基礎の記録はそのまま残ります）";
    } else if (lv.key === "hatten" && cr < 0.4) {
      to = "kiso"; msg = "この2週間、発展の長文の正答率が " + Math.round(cr * 100) + "% です。基礎で「根拠をさがす→×を見つける」の手順をかためてから、また発展に戻るのもおすすめです。";
    }
    if (!to) return "";
    return '<div class="lv-suggest"><p>' + esc(msg) + '</p><div class="btn-row"><a class="btn small primary" href="#/level/' + to + '">' + esc(levelOf(to).name) + 'を開く</a>' +
      '<button class="btn small" data-act="lvsuggest-close">閉じる</button></div></div>';
  }

  // ------------------------------------------------------------ おすすめの1問

  // 答え合わせした設問を種類（心情・理由など）ごとに集計し、いちばん正答率の低い種類から、
  // まだ解いていない設問を1つ選ぶ（同じ日は同じ設問）。記録がなければ出さない
  function recommendQ(lv) {
    var stat = {}, cand = {};
    KIND_GROUPS.forEach(function (G, gi) { stat[gi] = { ok: 0, n: 0 }; cand[gi] = []; });
    function groupOf(kind) { var g = -1; KIND_GROUPS.forEach(function (G, gi) { if (G.kinds.indexOf(kind) >= 0) g = gi; }); return g; }
    var today = ymd(new Date()), solvedToday = null;
    lv.lessons.forEach(function (L) {
      var st = load(L);
      L.passage.questions.forEach(function (Q) {
        var g = groupOf(Q.kind); if (g < 0) return;
        var q = st.q[Q.no];
        if (q && q.graded) { stat[g].n++; if (q.pick === Q.answer) stat[g].ok++; }
        else cand[g].push({ L: L, Q: Q });
      });
    });
    var best = null;
    Object.keys(stat).forEach(function (g) {
      var x = stat[g];
      if (x.n < 2 || !cand[g].length) return;
      var r = x.ok / x.n;
      if (best === null || r < best.r) best = { g: +g, r: r, n: x.n };
    });
    if (best === null) return null;
    // 日付で決まる1問（同じ日は同じ）
    var seed = 0, t = today + lv.key;
    for (var i = 0; i < t.length; i++) seed = (seed * 31 + t.charCodeAt(i)) >>> 0;
    var list = cand[best.g], pick = list[seed % list.length];
    // 今日すでに解いたか（kokugo:v2:rec に今日の分を覚えておく）
    var memo = {};
    try { memo = JSON.parse(localStorage.getItem("kokugo:v2:rec")) || {}; } catch (e) { memo = {}; }
    var mk = today + ":" + lv.key;
    if (memo.k === mk && memo.lv === lv.key) {
      var L2 = lessonOf(lv.key, memo.no), Q2 = L2 && L2.passage.questions.filter(function (q) { return q.no === memo.q; })[0];
      if (L2 && Q2) { pick = { L: L2, Q: Q2 }; var s2 = load(L2).q[Q2.no]; solvedToday = !!(s2 && s2.graded); }
    } else {
      try { localStorage.setItem("kokugo:v2:rec", JSON.stringify({ k: mk, lv: lv.key, no: pick.L.no, q: pick.Q.no })); } catch (e) { /* 続ける */ }
    }
    return { L: pick.L, Q: pick.Q, doneToday: !!solvedToday,
      why: KIND_GROUPS[best.g].name + "の設問が苦手・正答率" + Math.round(best.r * 100) + "%" };
  }

  // ------------------------------------------------------------ 今日のおすすめ練習

  // 設問の種類ごとの正答率（3問以上）がいちばん低い種類に合う練習を1つすすめる。
  // 70%以上ならすすめない種類とし、次に×の種類（ひっかかった選択肢が3回以上）、語句テストの正答率を見る。記録がなければ出さない
  var KIND_PRACTICE = {
    "理由": ["reason", "🔎 理由の文さがし"], "心情": ["feel", "💗 心情の文さがし"], "内容説明": ["rephrase", "✏ 傍線部の言いかえ練習"],
    "筆者の考え": ["para", "📍 筆者の考えの段落さがし"]
  };
  function recommendPractice(lv) {
    var stat = {};
    KIND_GROUPS.forEach(function (G, gi) { stat[gi] = { ok: 0, n: 0 }; });
    lv.lessons.forEach(function (L) {
      var st = load(L);
      L.passage.questions.forEach(function (Q) {
        var q = st.q[Q.no];
        if (!q || !q.graded) return;
        KIND_GROUPS.forEach(function (G, gi) { if (G.kinds.indexOf(Q.kind) >= 0) { stat[gi].n++; if (q.pick === Q.answer) stat[gi].ok++; } });
      });
    });
    var worst = null;
    Object.keys(stat).forEach(function (g) {
      var x = stat[g]; if (x.n < 3) return;
      var r = x.ok / x.n;
      if (r < 0.7 && (worst === null || r < worst.r)) worst = { g: +g, r: r };
    });
    var page = null, name = "", why = "";
    if (worst) {
      var G = KIND_GROUPS[worst.g], pr = KIND_PRACTICE[G.name];
      if (pr) { page = pr[0]; name = pr[1]; } else { page = "kinddrill"; name = "設問の種類別ドリル（" + G.name + "）"; }
      why = G.name + "の設問の正答率 " + Math.round(worst.r * 100) + "%";
    } else {
      var T = typeStats(lv), tot = 0;
      Object.keys(T.fell).forEach(function (k) { tot += T.fell[k]; });
      if (tot >= 3) { page = "typedrill"; name = "×の種類ドリル"; why = "ひっかかった×の選択肢が " + tot + " 回"; }
      else {
        var log = [];
        try { log = JSON.parse(localStorage.getItem("kokugo:v2:log")) || []; } catch (e) { log = []; }
        var from = new Date(); from.setDate(from.getDate() - 14);
        var ok = 0, n = 0;
        log.forEach(function (x) { if (x.k === "語句" && x.lv === lv.key && x.d >= ymd(from)) { ok += x.ok; n += x.n; } });
        if (n >= 10 && ok / n < 0.7) { page = "quiz"; name = "意味クイズ"; why = "この2週間の語句の正答率 " + Math.round(ok / n * 100) + "%"; }
      }
    }
    if (!page) return null;
    var href = page === "kinddrill" && worst ? "#/kinddrill/" + lv.key + "/" + worst.g : "#/" + page + "/" + lv.key;
    return { page: page, href: href, name: name, why: why, doneToday: pmLast()[page] === ymd(new Date()) };
  }

  // ------------------------------------------------------------ 長文の読み直しのお知らせ

  // 長文を最初に答え合わせした日から3日後・7日後に「もう一度読もう」を出す。
  // 読んだ記録は kokugo:v2:reread に { "<レベル>:<回>": { r3: 日付, r7: 日付 } } で保存
  function rereadAll() { try { return JSON.parse(localStorage.getItem("kokugo:v2:reread")) || {}; } catch (e) { return {}; } }
  function firstChobunDates(lvKey) {
    var log, first = {};
    try { log = JSON.parse(localStorage.getItem("kokugo:v2:log")) || []; } catch (e) { log = []; }
    log.forEach(function (x) { if (x.k === "長文" && x.lv === lvKey && x.no && (!first[x.no] || x.d < first[x.no])) first[x.no] = x.d; });
    return first;
  }
  function daysSince(d) { return Math.round((new Date(ymd(new Date()) + "T00:00:00") - new Date(d + "T00:00:00")) / 86400000); }

  function rereadDue(lv) {
    var first = firstChobunDates(lv.key), R = rereadAll(), today = ymd(new Date()), out = [];
    Object.keys(first).forEach(function (no) {
      var L = lessonOf(lv.key, +no), r = R[lv.key + ":" + no] || {}, n = daysSince(first[no]);
      if (!L) return;
      var stage = n >= 7 ? "r7" : n >= 3 ? "r3" : null;
      if (!stage) return;
      if (r[stage] && r[stage] !== today) return;   // もう読んだ
      if (stage === "r3" && n >= 7) return;
      out.push({ L: L, days: stage === "r7" ? 7 : 3, doneToday: r[stage] === today, n: n });
    });
    // 7日後を先に、同じなら古い順
    out.sort(function (a, b) { return b.days - a.days || b.n - a.n; });
    return out;
  }

  function markReread(L) {
    var first = firstChobunDates(L.level)[L.no];
    if (!first) return;
    var n = daysSince(first), stage = n >= 7 ? "r7" : n >= 3 ? "r3" : null;
    if (!stage) return;
    var R = rereadAll(), k = L.level + ":" + L.no, r = R[k] = R[k] || {};
    if (r[stage]) return;
    r[stage] = ymd(new Date());
    if (stage === "r7" && !r.r3) r.r3 = r.r7;
    try { localStorage.setItem("kokugo:v2:reread", JSON.stringify(R)); } catch (e) { /* 続ける */ }
  }

  // ------------------------------------------------------------ 学習のめあて（1週間）

  // めあては kokugo:v2:goal に { days, tests, chobun } で保存。週は月曜〜日曜
  var GOAL_ITEMS = [
    { k: "days", label: "学習する日", unit: "日", choices: [3, 4, 5, 6, 7] },
    { k: "tests", label: "漢字・語句テスト", unit: "回", choices: [2, 4, 6, 8, 10] },
    { k: "chobun", label: "長文の設問", unit: "問", choices: [3, 6, 9, 12, 15] }
  ];
  var goalEditing = false;

  function getGoal() { try { return JSON.parse(localStorage.getItem("kokugo:v2:goal")); } catch (e) { return null; } }

  function weekRange() {
    var t = new Date(), mon = new Date(t); mon.setDate(t.getDate() - ((t.getDay() + 6) % 7));
    var sun = new Date(mon); sun.setDate(mon.getDate() + 6);
    return { from: ymd(mon), to: ymd(sun), mon: mon, sun: sun };
  }

  function weekProgress() {
    var w = weekRange(), days = studyDays(), log;
    try { log = JSON.parse(localStorage.getItem("kokugo:v2:log")) || []; } catch (e) { log = []; }
    var inWeek = log.filter(function (x) { return x.d >= w.from && x.d <= w.to; });
    return {
      days: Object.keys(days).filter(function (d) { return d >= w.from && d <= w.to; }).length,
      tests: inWeek.filter(function (x) { return x.k === "漢字" || x.k === "語句"; }).length,
      chobun: inWeek.filter(function (x) { return x.k === "長文"; }).length
    };
  }

  function renderGoal() {
    var g = getGoal(), w = weekRange();
    if (!g || goalEditing) {
      if (!g && !goalEditing) {
        return '<div class="goal-box goal-empty"><span>今週のめあてを決めよう（例：5日学習・長文9問）</span><button class="btn small" data-act="goal-edit">めあてを決める</button></div>';
      }
      var cur = g || { days: 5, tests: 4, chobun: 9 };
      return '<section class="goal-box"><b>今週のめあて</b><div class="goal-form">' + GOAL_ITEMS.map(function (it) {
        return '<label>' + it.label + ' <select data-goal="' + it.k + '">' + it.choices.map(function (c) {
          return '<option value="' + c + '"' + (cur[it.k] === c ? " selected" : "") + '>' + c + it.unit + '</option>';
        }).join("") + '</select></label>';
      }).join("") + '</div><div class="btn-row"><button class="btn primary small" data-act="goal-save">決める</button>' +
        (g ? '<button class="btn small" data-act="goal-cancel">やめる</button><button class="btn small" data-act="goal-clear">めあてを消す</button>' : '<button class="btn small" data-act="goal-cancel">やめる</button>') + '</div></section>';
    }
    var pr = weekProgress(), all = true;
    var h = '<section class="goal-box"><div class="goal-head"><b>今週のめあて</b><span class="muted small">' + (w.mon.getMonth() + 1) + '/' + w.mon.getDate() + '〜' + (w.sun.getMonth() + 1) + '/' + w.sun.getDate() + '</span>' +
      '<button class="btn small" data-act="goal-edit">変える</button></div>';
    GOAL_ITEMS.forEach(function (it) {
      var v = pr[it.k], t = g[it.k], ok = v >= t;
      if (!ok) all = false;
      h += '<div class="goal-row' + (ok ? " ok" : "") + '"><span>' + it.label + '</span><span class="goal-bar"><i style="width:' + Math.min(100, Math.round(v / t * 100)) + '%"></i></span>' +
        '<span class="goal-num">' + v + ' / ' + t + it.unit + (ok ? ' ✓' : '') + '</span></div>';
    });
    if (all) h += '<p class="goal-done">今週のめあてを全部たっせいしました！</p>';
    return h + '</section>';
  }

  function goalClick(el) {
    var act = el.dataset.act;
    if (act === "goal-edit") { goalEditing = true; render(); return true; }
    if (act === "goal-cancel") { goalEditing = false; render(); return true; }
    if (act === "goal-clear") { try { localStorage.removeItem("kokugo:v2:goal"); } catch (e) { /* 続ける */ } goalEditing = false; render(); return true; }
    if (act === "goal-save") {
      var g = {};
      GOAL_ITEMS.forEach(function (it) { g[it.k] = +view.querySelector('[data-goal="' + it.k + '"]').value; });
      try { localStorage.setItem("kokugo:v2:goal", JSON.stringify(g)); } catch (e) { /* 続ける */ }
      goalEditing = false; render(); toast("今週のめあてを決めました"); return true;
    }
    return false;
  }

  // 学習時間の今週の目標：kokugo:v2:timegoal に { min: 分 }。今週（月〜日）の学習時間（kokugo:v2:studytime の秒）を合計してバーで出す
  var TG_CHOICES = [60, 90, 120, 180, 240, 300, 420];
  var tgEditing = false;
  function tgGet() { try { return JSON.parse(localStorage.getItem("kokugo:v2:timegoal")); } catch (e) { return null; } }
  function renderTimeGoal() {
    var g = tgGet();
    var hm = function (m) { return m >= 60 ? Math.floor(m / 60) + "時間" + (m % 60 ? m % 60 + "分" : "") : m + "分"; };
    if (!g || tgEditing) {
      if (!g && !tgEditing) return '<div class="goal-box goal-empty tg-box"><span>今週の学習時間の目標を決めよう（例：2時間）</span><button class="btn small" data-act="tg-edit">目標を決める</button></div>';
      return '<section class="goal-box tg-box"><b>今週の学習時間の目標</b><div class="goal-form"><label>1週間で <select data-tg>' + TG_CHOICES.map(function (c) {
        return '<option value="' + c + '"' + ((g ? g.min : 120) === c ? " selected" : "") + '>' + hm(c) + '</option>';
      }).join("") + '</select></label></div><div class="btn-row"><button class="btn primary small" data-act="tg-save">決める</button><button class="btn small" data-act="tg-cancel">やめる</button>' +
        (g ? '<button class="btn small" data-act="tg-clear">目標を消す</button>' : '') + '</div></section>';
    }
    var w = weekRange(), times = studyTimes(), sec = 0;
    Object.keys(times).forEach(function (d) { if (d >= w.from && d <= w.to) sec += times[d]; });
    var min = Math.floor(sec / 60), ok = min >= g.min, left = Math.max(0, g.min - min);
    var today = new Date(), daysLeft = 7 - ((today.getDay() + 6) % 7);   // 今日をふくめた残りの日数
    return '<section class="goal-box tg-box"><div class="goal-head"><b>今週の学習時間</b><span class="muted small">目標 ' + hm(g.min) + '</span><button class="btn small" data-act="tg-edit">変える</button></div>' +
      '<div class="goal-row' + (ok ? " ok" : "") + '"><span>学習時間</span><span class="goal-bar"><i style="width:' + Math.min(100, Math.round(min / g.min * 100)) + '%"></i></span><span class="goal-num">' + hm(min) + (ok ? ' ✓' : '') + '</span></div>' +
      (ok ? '<p class="goal-done">今週の目標時間をたっせいしました！</p>' : '<p class="small muted tg-left">あと ' + hm(left) + '。今日から1日 ' + hm(Math.ceil(left / daysLeft)) + ' ずつで間に合います。</p>') + '</section>';
  }
  function tgClick(el) {
    var act = el.dataset.act;
    if (act === "tg-edit") tgEditing = true;
    else if (act === "tg-cancel") tgEditing = false;
    else if (act === "tg-clear") { try { localStorage.removeItem("kokugo:v2:timegoal"); } catch (e) { /* 続ける */ } tgEditing = false; }
    else if (act === "tg-save") {
      var sel = view.querySelector("select[data-tg]");
      try { localStorage.setItem("kokugo:v2:timegoal", JSON.stringify({ min: sel ? +sel.value : 120 })); } catch (e) { /* 続ける */ }
      tgEditing = false; toast("今週の学習時間の目標を決めました");
    } else return false;
    var y = window.scrollY; render(); window.scrollTo(0, y);
    return true;
  }

  // ------------------------------------------------------------ ごほうびバッジ

  // これまでの記録から毎回計算する（バッジ用の記録は「見たことがある」一覧だけ）
  function longestStreak(days) {
    var ks = Object.keys(days).sort(), best = 0, run = 0, prev = null;
    ks.forEach(function (k) {
      var d = new Date(k);
      run = prev && (d - prev) === 86400000 ? run + 1 : 1;
      best = Math.max(best, run);
      prev = d;
    });
    return best;
  }

  function badgeList() {
    var days = studyDays(), nDays = Object.keys(days).length, best = longestStreak(days);
    var fixed = 0, cards = 0, chobunFull = false, kanjiFull = false, winterDone = false, winterMax = 0, cur = streak(days);
    D.levels.forEach(function (lv) {
      var R = loadReview(lv), K = loadKnown(lv);
      fixed += Object.keys(R.done || {}).length;
      cards += Object.keys(K).length;
      var finished = 0;
      lv.lessons.forEach(function (L) {
        var st = load(L), qs = L.passage.questions;
        var all = qs.every(function (Q) { var x = st.q[Q.no]; return x && x.graded; });
        if (all) finished++;
        if (all && qs.every(function (Q) { return st.q[Q.no].pick === Q.answer; })) chobunFull = true;
        if (st.kanji.graded && testScore(L, st, "kanji") === testItems(L.kanji).length) kanjiFull = true;
      });
      if (lv.unit && finished >= lv.lessons.length) winterDone = true;
      if (lv.unit) winterMax = Math.max(winterMax, finished);
    });
    return [
      { id: "first", icon: "🌱", name: "はじめの一歩", desc: "はじめて答え合わせをした", ok: nDays >= 1, cur: nDays, goal: 1, unit: "日" },
      { id: "streak3", icon: "🔥", name: "3日れんぞく", desc: "3日続けて学習した", ok: best >= 3, cur: cur, goal: 3, unit: "日" },
      { id: "streak7", icon: "🏅", name: "7日れんぞく", desc: "7日続けて学習した", ok: best >= 7, cur: cur, goal: 7, unit: "日" },
      { id: "days10", icon: "📅", name: "学習10日", desc: "学習した日が10日になった", ok: nDays >= 10, cur: nDays, goal: 10, unit: "日" },
      { id: "kanji", icon: "✏️", name: "漢字満点", desc: "漢字テストで満点をとった", ok: kanjiFull, hint: "漢字テストで満点をとろう" },
      { id: "chobun", icon: "📖", name: "長文全問正解", desc: "1回分の長文を全問正解した", ok: chobunFull, hint: "1回分の長文を全問正解しよう" },
      { id: "fix10", icon: "🔧", name: "克服10問", desc: "まちがい直しで10問を克服した", ok: fixed >= 10, cur: fixed, goal: 10, unit: "問" },
      { id: "cards100", icon: "🃏", name: "カード100枚", desc: "暗記カードを100枚覚えた", ok: cards >= 100, cur: cards, goal: 100, unit: "枚" },
      { id: "winter", icon: "⛄", name: "冬休み完走", desc: "冬休みコースの20日分の長文を全部解いた", ok: winterDone, cur: winterMax, goal: 20, unit: "日分" }
    ];
  }

  function badgeDates() { try { return JSON.parse(localStorage.getItem("kokugo:v2:badgedates")) || {}; } catch (e) { return {}; } }

  // ------------------------------------------------------------ 先週のふり返り（月曜日にホームに出す）

  function lastWeekSummary() {
    var w = weekRange(), from = new Date(w.mon), to = new Date(w.mon);
    from.setDate(from.getDate() - 7); to.setDate(to.getDate() - 1);
    var f = ymd(from), t = ymd(to), log;
    try { log = JSON.parse(localStorage.getItem("kokugo:v2:log")) || []; } catch (e) { log = []; }
    var week = log.filter(function (x) { return x.d >= f && x.d <= t; });
    var days = Object.keys(studyDays()).filter(function (d) { return d >= f && d <= t; }).length;
    var by = {};
    week.forEach(function (x) { var b = by[x.k] = by[x.k] || { ok: 0, n: 0 }; b.ok += x.ok; b.n += x.n; });
    var bd = badgeDates(), list = badgeList();
    var badges = list.filter(function (b) { return bd[b.id] && bd[b.id] >= f && bd[b.id] <= t; });
    var lessons = {};
    week.forEach(function (x) { if (x.no) lessons[x.lv + ":" + x.no] = 1; });
    return { from: from, to: to, f: f, days: days, tests: week.length, by: by, badges: badges, lessons: Object.keys(lessons).length };
  }

  function renderLastWeek() {
    if (new Date().getDay() !== 1) return "";   // 月曜日だけ
    var S = lastWeekSummary(), closed = "";
    try { closed = localStorage.getItem("kokugo:v2:lastweekclosed") || ""; } catch (e) { /* 続ける */ }
    if (closed === S.f || (!S.days && !S.tests)) return "";
    var md = function (d) { return (d.getMonth() + 1) + "/" + d.getDate(); };
    var parts = [];
    ["漢字", "語句", "長文"].forEach(function (k) {
      if (S.by[k] && S.by[k].n) parts.push(k + ' <b>' + Math.round(S.by[k].ok / S.by[k].n * 100) + '%</b>');
    });
    var msg = S.days >= 5 ? "よくがんばりました！ 今週もこの調子で。" : S.days >= 3 ? "いいペースです。今週はもう1日ふやしてみよう。" : "今週は学習する日を少しふやしてみよう。";
    return '<section class="lastweek" aria-label="先週のふり返り"><div class="lw-head"><b>先週のふり返り（' + md(S.from) + '〜' + md(S.to) + '）</b>' +
      '<button class="btn small" data-act="lastweek-close" data-f="' + S.f + '" aria-label="先週のふり返りを閉じる">閉じる</button></div>' +
      '<p class="lw-nums"><span>学習した日 <b>' + S.days + '</b>/7日</span><span>答え合わせ <b>' + S.tests + '</b>回</span>' +
      (S.lessons ? '<span>取り組んだ回 <b>' + S.lessons + '</b></span>' : '') + '</p>' +
      (parts.length ? '<p class="lw-nums"><span>正答率</span>' + parts.map(function (x) { return '<span>' + x + '</span>'; }).join("") + '</p>' : '') +
      (S.badges.length ? '<p class="lw-badges">もらったバッジ：' + S.badges.map(function (b) { return '<span>' + b.icon + esc(b.name) + '</span>'; }).join("") + '</p>' : '') +
      '<p class="muted small">' + msg + '</p></section>';
  }

  function renderBadges() {
    var list = badgeList(), got = list.filter(function (b) { return b.ok; });
    var seen;
    try { seen = JSON.parse(localStorage.getItem("kokugo:v2:badges")) || []; } catch (e) { seen = []; }
    var fresh = got.filter(function (b) { return seen.indexOf(b.id) < 0; });
    if (fresh.length) {
      try { localStorage.setItem("kokugo:v2:badges", JSON.stringify(got.map(function (b) { return b.id; }))); } catch (e) { /* 保存できなくても続ける */ }
      var bd = badgeDates();
      fresh.forEach(function (b) { if (!bd[b.id]) bd[b.id] = ymd(new Date()); });
      try { localStorage.setItem("kokugo:v2:badgedates", JSON.stringify(bd)); } catch (e) { /* 保存できなくても続ける */ }
      setTimeout(function () { toast("新しいバッジ：" + fresh.map(function (b) { return b.icon + b.name; }).join("、")); }, 300);
    }
    // 次の目標：まだもらっていないバッジのうち、いちばん近いもの（数で進み具合がわかるもの）
    var next = list.filter(function (b) { return !b.ok && b.goal; }).sort(function (a, b) { return b.cur / b.goal - a.cur / a.goal; })[0];
    var nextHTML = next ? '<p class="small next-badge">次のバッジ：' + next.icon + ' <b>' + esc(next.name) + '</b> まで、あと <b>' + (next.goal - next.cur) + next.unit + '</b>' +
      '<span class="nb-bar" aria-hidden="true"><i style="width:' + Math.round(next.cur / next.goal * 100) + '%"></i></span></p>' : '';
    if (!got.length) return nextHTML ? '<section class="badges-box" aria-label="ごほうびバッジ">' + nextHTML + '</section>' : "";
    return '<section class="badges-box" aria-label="ごほうびバッジ"><b>バッジ ' + got.length + ' / ' + list.length + '</b>' + nextHTML + '<div class="badge-row">' +
      list.map(function (b) {
        return '<span class="bdg' + (b.ok ? " got" : "") + (fresh.indexOf(b) >= 0 ? " new" : "") + '" title="' + esc(b.name + "：" + b.desc + (b.ok ? "" : "（まだ）")) + '">' +
          '<i aria-hidden="true">' + (b.ok ? b.icon : "🔒") + '</i><small>' + esc(b.name) + '</small></span>';
      }).join("") + '</div></section>';
  }

  // ------------------------------------------------------------ つづきから

  // 学習の「つづき」リマインダー：学習の画面を開くたびに、その画面と日付を kokugo:v2:lastpage に { h: ハッシュ, d: 日付, t: 画面の見出し } で残す。
  // ホームでは、前回の学習から日があいたときに、前回の画面へのリンクと経過日数を出す（3日以上あいたら、ひとことはげます）
  function lastPageSave() {
    if (STUDY_PAGES.indexOf(route().page) < 0) return;
    var hd = view.querySelector("h1, h2"), t = hd ? hd.textContent.trim().slice(0, 40) : "";
    try { localStorage.setItem("kokugo:v2:lastpage", JSON.stringify({ h: location.hash, d: ymd(new Date()), t: t })); } catch (e) { /* 続ける */ }
  }
  function awayBanner() {
    var lp = null; try { lp = JSON.parse(localStorage.getItem("kokugo:v2:lastpage")); } catch (e) { lp = null; }
    var today = ymd(new Date()), days = studyDays(), past = Object.keys(days).filter(function (d) { return d < today; }).sort();
    var lastD = past.length ? past[past.length - 1] : null;
    if (lp && lp.d && lp.d < today && (!lastD || lp.d > lastD)) lastD = lp.d;
    if (!lastD || days[today] || (lp && lp.d === today)) return "";
    var p2 = lastD.split("-").map(Number), gap = Math.round((new Date(today.replace(/-/g, "/")) - new Date(p2[0], p2[1] - 1, p2[2])) / 86400000);
    if (gap < 2) return "";
    var msg = gap >= 7 ? "ひさしぶり！ 前の続きでなくても大丈夫。まずは暗記カードを5枚だけめくってみよう。" :
      gap >= 3 ? gap + "日ぶりだね。少しあいても、今日また始めれば大丈夫。まずは5分だけやってみよう。" : "おかえりなさい。きょうも少しずつ進めよう。";
    var link = lp && lp.h && lp.d === lastD ? '<a class="btn small primary" href="' + esc(lp.h) + '">前回の画面へ' + (lp.t ? '：' + esc(lp.t) : '') + '</a>' : '';
    return '<section class="away' + (gap >= 3 ? ' long' : '') + '" aria-label="前回の学習"><p><b>前回の学習は ' + gap + '日前（' + p2[1] + '/' + p2[2] + '）</b><br><span class="small">' + esc(msg) + '</span></p>' + (link ? '<div class="btn-row">' + link + '</div>' : '') + '</section>';
  }

  function resumeBanner() {
    var last;
    try { last = JSON.parse(localStorage.getItem("kokugo:v2:last")); } catch (e) { last = null; }
    if (!last) return "";
    var L = lessonOf(last.level, last.no);
    if (!L) return "";
    var st = load(L), list = steps(L), label = "", step = last.step;
    if (step === "result" || isDone(st, step)) step = resumeStep(L, st);
    list.forEach(function (x) { if (x.key === step) label = x.label; });
    var allDone = step === "result";
    return '<a class="resume" href="' + path(L, step) + '"><span class="lv-chip">' + esc(L.levelName) + '</span>' +
      '<b>' + (allDone ? '前回の結果を見る' : 'つづきから') + '</b><span>' + noLabel(L) + '　' + esc(L.passage.kind) + '「' + esc(L.passage.title) + '」' +
      (label && !allDone ? '・' + esc(label) : '') + '</span><i>→</i></a>';
  }

  // ------------------------------------------------------------ クラスの記録をまとめて見る（先生用）

  // 読みこんだファイルは、この画面を開いている間だけメモリに置く（保存も送信もしない）
  var classFiles = [];

  function studentSummary(lv, data) {
    function get(L) {
      try { var st = JSON.parse(data[key(L)]); return st && st.kanji ? st : null; } catch (e) { return null; }
    }
    var rows = [], tk = 0, nk = 0, tg = 0, ng = 0, tc = 0, nc = 0, fell = {};
    lv.lessons.forEach(function (L) {
      var st = get(L), cell = null;
      if (st) {
        var k = st.kanji.graded ? testScore(L, st, "kanji") : null, g = st.goku.graded ? testScore(L, st, "goku") : null, ok = 0, done = 0;
        L.passage.questions.forEach(function (Q) {
          var q = st.q[Q.no];
          if (!q || !q.graded) return;
          done++;
          if (q.pick === Q.answer) ok++;
          Q.choices.forEach(function (c) { if (!c.ok && q.pick === c.kana) fell[c.type] = (fell[c.type] || 0) + 1; });
        });
        if (k !== null) { tk += k; nk += testItems(L.kanji).length; }
        if (g !== null) { tg += g; ng += testItems(L.goku).length; }
        tc += ok; nc += done;
        if (k !== null || g !== null || done) cell = { k: k, g: g, ok: ok, done: done };
      }
      rows.push(cell);
    });
    var worst = Object.keys(fell).sort(function (a, b) { return fell[b] - fell[a]; })[0];
    return { cells: rows, k: nk ? tk / nk : null, g: ng ? tg / ng : null, c: nc ? tc / nc : null,
      n: rows.filter(Boolean).length, worst: worst ? worst + "（" + fell[worst] + "回）" : "―", fell: fell };
  }

  function pct(v) { return v === null ? "―" : Math.round(v * 100) + "%"; }

  // 言いかえ練習の記録（kokugo:v2:rephrase）から、このレベルの分を取り出す
  function rpRecords(lv, data) {
    var rec = {}, out = [];
    try { rec = JSON.parse(data["kokugo:v2:rephrase"] || "{}") || {}; } catch (e) { rec = {}; }
    lv.lessons.forEach(function (L) {
      L.passage.questions.forEach(function (Q) {
        var r = rec[key(L) + "|" + Q.no];
        if (r && r.s) out.push({ L: L, Q: Q, t: r.t || "", s: r.s, d: r.d || "" });
      });
    });
    return out;
  }
  function rpCount(list) {
    var c = { "○": 0, "△": 0, "×": 0 };
    list.forEach(function (x) { if (c[x.s] !== undefined) c[x.s]++; });
    return c;
  }
  function classRephrase(lv) {
    var rows = classFiles.map(function (f) { return { name: f.name, c: rpCount(rpRecords(lv, f.data)) }; });
    if (!rows.some(function (x) { return x.c["○"] + x.c["△"] + x.c["×"]; })) return "";
    var h = '<section class="panel record"><h2>傍線部の言いかえ練習</h2><p class="muted small">生徒が自分の言いかえを正解の選択肢とくらべて、○（同じ）・△（半分）・×（ちがう）をつけた数です。生徒名を押すと、書いた文が見られます。</p>' +
      '<div class="table-wrap"><table class="dl-table rp-class"><thead><tr><th>生徒</th><th>○</th><th>△</th><th>×</th><th>○の割合</th></tr></thead><tbody>';
    rows.forEach(function (x) {
      var n = x.c["○"] + x.c["△"] + x.c["×"];
      h += '<tr><td><button class="linkbtn" data-act="class-student" data-name="' + esc(x.name) + '">' + esc(x.name) + '</button></td><td>' + x.c["○"] + '</td><td>' + x.c["△"] + '</td><td>' + x.c["×"] + '</td><td>' + (n ? Math.round(x.c["○"] / n * 100) + "%" : "―") + '</td></tr>';
    });
    return h + '</tbody></table></div></section>';
  }
  // 練習の記録（理由の文さがし・反対語クイズ・根拠さがしタイムアタック）を、生徒の記録ファイルから読む
  function practiceRec(lv, data) {
    function get(k) { try { return JSON.parse(data[k] || "null"); } catch (e) { return null; } }
    var pre = lv.key === "kiso" ? "kokugo:v2:lesson:" : "kokugo:v2:" + lv.key + ":";
    var ra = get("kokugo:v2:reason") || {}, ok = 0, n = 0;
    Object.keys(ra).forEach(function (k) { if (k.indexOf(pre) === 0) { n++; if (ra[k]) ok++; } });
    var fe = get("kokugo:v2:feel") || {}, fok = 0, fn = 0;
    Object.keys(fe).forEach(function (k) { if (k.indexOf(pre) === 0) { fn++; if (fe[k]) fok++; } });
    var ovb = get("kokugo:v2:over") || {};
    var pa = get("kokugo:v2:pairs") || {}, ev = get("kokugo:v2:evgame") || {};
    var pp = get("kokugo:v2:para") || {}, pok = 0, pn = 0;
    Object.keys(pp).forEach(function (k) { if (k.indexOf(pre) === 0 && k.indexOf("|") < 0 && /:\d+$/.test(k)) { pn++; if (pp[k]) pok++; } });
    return { rok: ok, rn: n, pairs: pa[lv.key] === undefined ? null : pa[lv.key], ev: ev[lv.key] || null, pok: pok, pn: pn, fok: fok, fn: fn, over: ovb[lv.key] === undefined ? null : ovb[lv.key] };
  }
  function classPractice(lv) {
    var rows = classFiles.map(function (f) { return { name: f.name, r: practiceRec(lv, f.data) }; });
    if (!rows.some(function (x) { return x.r.rn || x.r.fn || x.r.pn || x.r.pairs !== null || x.r.over !== null || x.r.ev; })) return "";
    var h = '<section class="panel record"><h2>練習の記録</h2><p class="muted small">理由の文さがし・心情の文さがし（文をすべて選べた設問の数）・言いすぎさがし（10問中のベスト）・段落さがし（筆者の考えの段落を正しく選べた長文の数）・反対語・類義語クイズ（10問中のベスト）・根拠さがしタイムアタック（5問のベストタイム）。― はまだ。</p>' +
      '<div class="table-wrap"><table class="dl-table pr-class"><thead><tr><th>生徒</th><th>理由の文さがし</th><th>心情の文さがし</th><th>言いすぎさがし</th><th>段落さがし</th><th>反対語・類義語</th><th>根拠さがし</th></tr></thead><tbody>';
    rows.forEach(function (x) {
      h += '<tr><td><button class="linkbtn" data-act="class-student" data-name="' + esc(x.name) + '">' + esc(x.name) + '</button></td>' +
        '<td>' + (x.r.rn ? x.r.rok + ' / ' + x.r.rn + '問' : '―') + '</td><td>' + (x.r.fn ? x.r.fok + ' / ' + x.r.fn + '問' : '―') + '</td><td>' + (x.r.over !== null ? x.r.over + ' / 10' : '―') + '</td><td>' + (x.r.pn ? x.r.pok + ' / ' + x.r.pn + '回' : '―') + '</td><td>' + (x.r.pairs !== null ? x.r.pairs + ' / 10' : '―') + '</td><td>' + (x.r.ev ? x.r.ev + '秒' : '―') + '</td></tr>';
    });
    return h + '</tbody></table></div></section>';
  }
  function studentPractice(lv, f) {
    var r = practiceRec(lv, f.data);
    if (!r.rn && !r.fn && !r.pn && r.pairs === null && r.over === null && !r.ev) return "";
    return '<h3>練習の記録</h3><div class="scores">' +
      '<div>理由の文さがし<b>' + (r.rn ? r.rok + '/' + r.rn : '―') + '</b>' + (r.rn ? '問' : '') + '</div>' +
      '<div>心情の文さがし<b>' + (r.fn ? r.fok + '/' + r.fn : '―') + '</b>' + (r.fn ? '問' : '') + '</div>' +
      '<div>言いすぎさがし<b>' + (r.over !== null ? r.over : '―') + '</b>' + (r.over !== null ? '/10' : '') + '</div>' +
      '<div>段落さがし<b>' + (r.pn ? r.pok + '/' + r.pn : '―') + '</b>' + (r.pn ? '回' : '') + '</div>' +
      '<div>反対語・類義語<b>' + (r.pairs !== null ? r.pairs : '―') + '</b>' + (r.pairs !== null ? '/10' : '') + '</div>' +
      '<div>根拠さがし<b>' + (r.ev ? r.ev : '―') + '</b>' + (r.ev ? '秒' : '') + '</div></div>';
  }

  function studentRephrase(lv, f) {
    var list = rpRecords(lv, f.data);
    if (!list.length) return "";
    var c = rpCount(list), unit = lv.unit || "回";
    list.sort(function (a, b) { return a.d < b.d ? 1 : a.d > b.d ? -1 : 0; });
    var h = '<h3>傍線部の言いかえ練習（○' + c["○"] + '　△' + c["△"] + '　×' + c["×"] + '）</h3><ul class="sd-rp">';
    list.slice(0, 10).forEach(function (x) {
      var okc = x.Q.choices.filter(function (ch) { return ch.ok; })[0];
      h += '<li><b>' + esc(x.s) + '</b>　第' + x.L.no + unit + ' 問' + x.Q.kanji + '「' + esc(rpUnder(x.Q)) + '」<br>' +
        '<span class="small">書いた文：' + (x.t.trim() ? esc(x.t) : '<span class="muted">（空らん）</span>') + '</span><br>' +
        '<span class="small muted">正解：' + esc(okc.parts.join("")) + '</span></li>';
    });
    return h + '</ul>' + (list.length > 10 ? '<p class="muted small">新しい10件を表示しています（全' + list.length + '件）。</p>' : '');
  }

  function renderClass(lv) {
    var h = '<section class="hero"><h1>クラスの記録（' + esc(lv.name) + '）</h1>' +
      '<p class="muted">生徒が先生・保護者ページの「記録をファイルに保存」で作ったファイル（.json）を、まとめて選んでください。' +
      'ファイルはこの画面の中だけで読み、どこにも送りません。画面を閉じると消えます。</p></section>' +
      '<div class="btn-row" style="margin-bottom:14px"><label class="btn primary file-btn">記録ファイルを選ぶ（何人分でも）' +
      '<input type="file" accept=".json,application/json" multiple data-act="class-files" hidden></label>' +
      (classFiles.length ? '<button class="btn" data-act="class-clear">読みこんだファイルを消す</button>' : '') + '</div>' +
      '<details class="class-code"><summary>文字で受け取った記録を貼りつける</summary>' +
      '<p class="muted small">生徒が「記録を文字にしてコピー」で送ってきた文字（KOKUGO… で始まる）を、1人1行で貼りつけてください。名前は生徒が入れたものを使います。</p>' +
      '<textarea class="rec-code" data-rc="class" rows="4" aria-label="記録の文字を貼りつける（1人1行）"></textarea>' +
      '<div class="btn-row"><button class="btn" data-act="class-code">貼りつけた記録を読みこむ</button></div></details>';
    if (!classFiles.length) return h + '<div class="pager"><a class="btn" href="#/teachers/' + lv.key + '">← 先生・保護者の方へ</a></div>';
    var detailF = classDetail && classFiles.filter(function (f) { return f.name === classDetail; })[0];
    if (detailF) return h + renderStudentDetail(lv, detailF);
    var sums = classFiles.map(function (f) { return { name: f.name, s: studentSummary(lv, f.data) }; });
    sortSums(sums);
    h += '<section class="panel record"><h2>まとめ（' + sums.length + '人）</h2><div class="table-wrap"><table class="dl-table"><thead><tr>' +
      sortTh("name", "生徒（ファイル名）") + sortTh("n", "取り組んだ" + (lv.unit || "回")) + sortTh("k", "漢字") + sortTh("g", "語句") + sortTh("c", "長文") + '<th>いちばん多い×</th></tr></thead><tbody>';
    sums.forEach(function (x) {
      h += '<tr><td><button class="linkbtn" data-act="class-student" data-name="' + esc(x.name) + '">' + esc(x.name) + '</button></td><td>' + x.s.n + '</td><td>' + pct(x.s.k) + '</td><td>' + pct(x.s.g) + '</td><td>' + pct(x.s.c) + '</td><td>' +
        (x.s.worst !== "―" ? esc(x.s.worst.charAt(0) + " " + TYPE[x.s.worst.charAt(0)].name + x.s.worst.slice(1)) : "―") + '</td></tr>';
    });
    h += '</tbody></table></div></section>';
    // 回ごと：長文の正解数／答え合わせ数
    var used = [];
    lv.lessons.forEach(function (L, i) { if (sums.some(function (x) { return x.s.cells[i]; })) used.push(i); });
    h += '<section class="panel record"><h2>' + (lv.unit || "回") + 'ごとの点数</h2><p class="muted small">各らんは「漢字／語句／長文の正解数」。― は未実施。</p>' +
      '<div class="table-wrap"><table class="dl-table class-grid"><thead><tr><th>生徒</th>' +
      used.map(function (i) { return '<th>' + lv.lessons[i].no + '</th>'; }).join("") + '</tr></thead><tbody>';
    function cellTxt(c) { return c ? (c.k === null ? "―" : c.k) + "／" + (c.g === null ? "―" : c.g) + "／" + (c.done ? c.ok + "/" + c.done : "―") : ""; }
    sums.forEach(function (x) {
      h += '<tr><td>' + esc(x.name) + '</td>' + used.map(function (i) { return '<td>' + cellTxt(x.s.cells[i]) + '</td>'; }).join("") + '</tr>';
    });
    h += '</tbody></table></div>';
    // 印刷用：横に入りきるよう、10回ずつの表に分ける（画面では表示しない）
    h += '<div class="class-grid-print" aria-hidden="true">';
    for (var gi = 0; gi < used.length; gi += 10) {
      var part = used.slice(gi, gi + 10);
      h += '<table class="dl-table class-grid"><thead><tr><th>生徒</th>' + part.map(function (i) { return '<th>第' + lv.lessons[i].no + (lv.unit || "回") + '</th>'; }).join("") + '</tr></thead><tbody>' +
        sums.map(function (x) { return '<tr><td>' + esc(x.name) + '</td>' + part.map(function (i) { return '<td>' + cellTxt(x.s.cells[i]) + '</td>'; }).join("") + '</tr>'; }).join("") + '</tbody></table>';
    }
    h += '</div></section>';
    h += classProgress(lv, sums);
    h += classGrowth(lv, sums);
    h += classRedo(lv);
    h += classRephrase(lv);
    h += classPractice(lv);
    h += classLessonChart(lv);
    h += classQuestionStats(lv);
    h += classTypeDist(lv, sums);
    h += classGanbari(lv);
    h += classWeekSheet(lv);
    h += classHours();
    return h + '<div class="btn-row"><button class="btn" data-act="print">この画面を印刷する</button>' +
      '<button class="btn" data-act="class-csv">CSVで保存（表計算ソフト用）</button></div>' +
      '<div class="pager"><a class="btn" href="#/teachers/' + lv.key + '">← 先生・保護者の方へ</a></div>';
  }

  // 伸びた生徒：取り組んだ回を前半・後半に分け、漢字・語句・長文を合わせた正答率が上がった生徒を名前つきで出す
  function classGrowth(lv, sums) {
    var unit = lv.unit || "回", up = [], few = [], flat = 0;
    function rate(list) {
      var ok = 0, n = 0, part = { k: [0, 0], g: [0, 0], c: [0, 0] };
      list.forEach(function (x) {
        var L = x.L, c = x.c;
        if (c.k !== null) { var nk = testItems(L.kanji).length; ok += c.k; n += nk; part.k[0] += c.k; part.k[1] += nk; }
        if (c.g !== null) { var ng = testItems(L.goku).length; ok += c.g; n += ng; part.g[0] += c.g; part.g[1] += ng; }
        ok += c.ok; n += c.done; part.c[0] += c.ok; part.c[1] += c.done;
      });
      return { r: n ? ok / n : null, part: part };
    }
    sums.forEach(function (x) {
      var done = [];
      x.s.cells.forEach(function (c, i) { if (c) done.push({ L: lv.lessons[i], c: c }); });
      if (done.length < 4) { few.push(x.name); return; }
      var m = Math.floor(done.length / 2), a = rate(done.slice(0, m)), b = rate(done.slice(m));
      if (a.r === null || b.r === null) { few.push(x.name); return; }
      var d = Math.round((b.r - a.r) * 100);
      if (d < 5) { flat++; return; }
      var best = null, bd = -1, nm = { k: "漢字", g: "語句", c: "長文" };
      ["k", "g", "c"].forEach(function (k) {
        var p = a.part[k], q = b.part[k];
        if (!p[1] || !q[1]) return;
        var dd = q[0] / q[1] - p[0] / p[1];
        if (dd > bd) { bd = dd; best = k; }
      });
      up.push({ name: x.name, a: a.r, b: b.r, d: d, n: done.length, from: done[0].L.no, fe: done[m - 1].L.no, mid: done[m].L.no, to: done[done.length - 1].L.no,
        best: best && bd > 0 ? nm[best] + "（+" + Math.round(bd * 100) + "）" : "―" });
    });
    up.sort(function (p, q) { return q.d - p.d || (p.name < q.name ? -1 : 1); });
    var h = '<section class="panel record cgw-box"><h2>伸びた生徒（' + esc(lv.name) + '）</h2>' +
      '<p class="muted small">生徒ごとに、取り組んだ' + unit + 'を前半と後半に分けて、漢字・語句・長文を合わせた正答率をくらべました。後半が5ポイント以上上がった生徒をのせています。ほめる声かけに使えます。</p>';
    if (!up.length) h += '<p class="muted">いまのところ、前半より5ポイント以上上がった生徒はいません。</p>';
    else h += '<div class="table-wrap"><table class="dl-table cgw-table"><thead><tr><th>生徒</th><th>前半</th><th>後半</th><th>伸び</th><th>いちばん伸びた分野</th></tr></thead><tbody>' +
      up.map(function (x) {
        return '<tr><td>' + esc(x.name) + '</td><td>' + pct(x.a) + '<br><span class="small muted">第' + x.from + '〜' + x.fe + '</span></td><td>' + pct(x.b) +
          '<br><span class="small muted">第' + x.mid + '〜' + x.to + '</span></td><td class="cgw-d">+' + x.d + '</td><td>' + x.best + '</td></tr>';
      }).join("") + '</tbody></table></div>';
    h += '<p class="small muted">のせた生徒 ' + up.length + '人・横ばいか下がった生徒 ' + flat + '人' +
      (few.length ? '・取り組んだ' + unit + 'が4つ未満でくらべられない生徒 ' + few.length + '人（' + few.map(esc).join("、") + '）' : '') + '。</p></section>';
    return h;
  }

  // クラスの解き直しまとめ：生徒ごとに、このレベルの解き直し予定の残り・予定日をすぎた数・終えた数（全レベル）を名前順に表にする
  function classRedo(lv) {
    var today = ymd(new Date()), any = false;
    var rows = classFiles.map(function (f) {
      var a; try { a = JSON.parse(f.data["kokugo:v2:redo"] || "null") || {}; } catch (e) { a = {}; }
      var left = 0, due = 0, late = 0, old = null;
      Object.keys(a).forEach(function (k) {
        if (k.split("|")[0] !== lv.key || !a[k] || !a[k].d) return;
        var d = redoDue({ d: a[k].d, s: a[k].s ? 1 : 0 });
        left++; if (d <= today) due++; if (d < today) { late++; if (!old || d < old) old = d; }
      });
      var done = +(f.data["kokugo:v2:redodone"] || 0) || 0;
      if (left || done) any = true;
      return { name: f.name, left: left, due: due, late: late, old: old, done: done };
    }).sort(function (a, b) { return a.name.localeCompare(b.name, "ja"); });
    var h = '<section class="panel record crd-box"><h2>長文の解き直し（' + esc(lv.name) + '）</h2>';
    if (!any) return h + '<p class="muted">読みこんだ記録に、解き直しの予定はまだありません（解き直し予定は2026年12月15日から記録しています）。</p></section>';
    var md = function (s) { var p = s.split("-"); return +p[1] + "/" + +p[2]; };
    h += '<p class="muted small">長文で×だった設問を、3日後と1週間後に解き直す予定の進み具合です。「すぎた」が多い生徒には声をかけてあげてください。</p>' +
      '<div class="table-wrap"><table class="dl-table crd-table"><thead><tr><th>生徒</th><th>のこり</th><th>今日まで</th><th>すぎた</th><th>終えた<br><small>全レベル</small></th></tr></thead><tbody>' +
      rows.map(function (x) {
        return '<tr><td>' + esc(x.name) + '</td><td>' + x.left + '</td><td>' + x.due + '</td><td' + (x.late ? ' class="crd-late"' : '') + '>' + x.late + (x.old ? '<br><small>' + md(x.old) + '〜</small>' : '') + '</td><td>' + x.done + '</td></tr>';
      }).join("") + '</tbody></table></div>';
    var tl = rows.reduce(function (n, x) { return n + x.late; }, 0), tn = rows.filter(function (x) { return x.late; }).length;
    return h + '<p class="small">' + (tl ? '予定日をすぎた設問があるのは <b>' + tn + '人</b>（合計 ' + tl + '問）です。' : '予定日をすぎた設問はありません。') + '</p></section>';
  }

  // がんばり表：生徒ごとの1週間（月〜日）の学習した日と学習時間を、名前順に表にする（順位はつけない）
  var gbWeek = 0;
  function classGanbari(lv) {
    var w = weekRange(), mon = new Date(w.mon); mon.setDate(mon.getDate() + gbWeek * 7);
    var ds = [], wd = ["月", "火", "水", "木", "金", "土", "日"];
    for (var i = 0; i < 7; i++) { var d = new Date(mon); d.setDate(mon.getDate() + i); ds.push(d); }
    function get(data, k) { try { return JSON.parse(data[k] || "null") || {}; } catch (e) { return {}; } }
    var rows = classFiles.map(function (f) {
      var days = get(f.data, DAYS_KEY), tm = get(f.data, "kokugo:v2:studytime"), n = 0, sec = 0;
      var cells = ds.map(function (d) { var k = ymd(d), on = !!days[k] || (tm[k] || 0) >= 60; if (on) n++; sec += tm[k] || 0; return { on: on, min: Math.round((tm[k] || 0) / 60) }; });
      return { name: f.name, cells: cells, n: n, min: Math.round(sec / 60) };
    }).sort(function (a, b) { return a.name.localeCompare(b.name, "ja"); });
    var range = (ds[0].getMonth() + 1) + "/" + ds[0].getDate() + "〜" + (ds[6].getMonth() + 1) + "/" + ds[6].getDate();
    var h = '<section class="panel record gb-box"><h2>がんばり表</h2><p class="muted small">生徒ごとに、1週間で学習した日（◎）と学習時間（分）を名前順にならべました。順位はつけていません。教室にはったり、ひとりずつ声をかけるときに使えます。</p>' +
      '<div class="btn-row gb-week"><button class="btn small" data-act="gb-week" data-d="-1">← 前の週</button><b>' + range + (gbWeek === 0 ? '（今週）' : '') + '</b>' +
      (gbWeek < 0 ? '<button class="btn small" data-act="gb-week" data-d="1">次の週 →</button>' : '') + '</div>' +
      '<div class="gb-sheet"><h3 class="gb-title">がんばり表（' + esc(lv.name) + '）　' + range + '</h3><div class="table-wrap"><table class="dl-table gb-table"><thead><tr><th>名前</th>' +
      ds.map(function (d, i) { return '<th>' + wd[i] + '<br><span class="small">' + (d.getMonth() + 1) + '/' + d.getDate() + '</span></th>'; }).join("") + '<th>日数</th><th>時間</th></tr></thead><tbody>' +
      rows.map(function (x) {
        return '<tr><td>' + esc(x.name) + '</td>' + x.cells.map(function (c) { return '<td class="gb-c' + (c.on ? ' on' : '') + '">' + (c.on ? '◎' : '') + (c.min ? '<span>' + c.min + '分</span>' : '') + '</td>'; }).join("") +
          '<td>' + x.n + '日</td><td>' + (x.min ? x.min + '分' : '―') + '</td></tr>';
      }).join("") + '</tbody></table></div><p class="small muted gb-note">◎＝その日に学習した記録がある日。時間は、画面で手を動かしていた時間の目安です。</p></div>' +
      '<div class="btn-row"><button class="btn" data-act="gb-print">がんばり表を印刷する</button></div></section>';
    return h;
  }

  // クラスの今週のようす：がんばり表と同じ週について、1人1行で学習日数・時間・答え合わせした問題数・正答率・進めた回をまとめ、A4で印刷する
  function classWeekSheet(lv) {
    var w = weekRange(), mon = new Date(w.mon); mon.setDate(mon.getDate() + gbWeek * 7);
    var ks = {}, ds = []; for (var i = 0; i < 7; i++) { var d = new Date(mon); d.setDate(mon.getDate() + i); ks[ymd(d)] = 1; ds.push(d); }
    function get(data, k, def) { try { return JSON.parse(data[k] || "null") || def; } catch (e) { return def; } }
    var rows = classFiles.map(function (f) {
      var days = get(f.data, DAYS_KEY, {}), tm = get(f.data, "kokugo:v2:studytime", {}), log = get(f.data, "kokugo:v2:log", []);
      var nd = 0, sec = 0, ok = 0, n = 0, les = {};
      Object.keys(ks).forEach(function (k) { if (days[k] || (tm[k] || 0) >= 60) nd++; sec += tm[k] || 0; });
      (Array.isArray(log) ? log : []).forEach(function (x) { if (!x || !ks[x.d] || !x.n) return; ok += x.ok || 0; n += x.n; if (x.lv === lv.key && x.no) les[x.no] = 1; });
      return { name: f.name, nd: nd, min: Math.round(sec / 60), ok: ok, n: n, les: Object.keys(les).map(Number).sort(function (a, b) { return a - b; }) };
    }).sort(function (a, b) { return a.name.localeCompare(b.name, "ja"); });
    var md = function (d) { return (d.getMonth() + 1) + "/" + d.getDate(); }, range = md(ds[0]) + "〜" + md(ds[6]), unit = lv.unit || "回";
    var tot = rows.reduce(function (a, x) { a.nd += x.nd; a.min += x.min; a.ok += x.ok; a.n += x.n; return a; }, { nd: 0, min: 0, ok: 0, n: 0 });
    var body = rows.map(function (x) {
      return '<tr><td>' + esc(x.name) + '</td><td>' + x.nd + '日</td><td>' + (x.min ? x.min + '分' : '―') + '</td><td>' + (x.n || '―') + '</td><td>' + (x.n ? Math.round(x.ok / x.n * 100) + '%' : '―') + '</td><td class="cws-les">' +
        (x.les.length ? x.les.map(function (no) { return no; }).join("・") : '―') + '</td><td class="cws-memo"></td></tr>';
    }).join("");
    var avg = rows.length ? '<tr class="cws-avg"><td>平均</td><td>' + (Math.round(tot.nd / rows.length * 10) / 10) + '日</td><td>' + Math.round(tot.min / rows.length) + '分</td><td>' + Math.round(tot.n / rows.length) + '</td><td>' + (tot.n ? Math.round(tot.ok / tot.n * 100) + '%' : '―') + '</td><td></td><td></td></tr>' : '';
    var table = '<table class="dl-table cws-table"><thead><tr><th>名前</th><th>学習日</th><th>時間</th><th>問題数</th><th>正答率</th><th>進めた' + unit + '（' + esc(lv.name) + '）</th><th>メモ</th></tr></thead><tbody>' + body + avg + '</tbody></table>';
    return '<section class="panel record cws-box"><h2>クラスの今週のようす（' + range + '）</h2><p class="muted small">がんばり表と同じ週について、1人1行にまとめました。「問題数・正答率」は、その週に答え合わせしたすべての問題（漢字・語句・長文・練習）です。週はがんばり表の「前の週／次の週」で変わります。</p>' +
      '<div class="table-wrap">' + table + '</div><div class="btn-row"><button class="btn" data-act="cws-print">この表をA4で印刷する</button></div>' +
      '<div class="cws-sheet" aria-hidden="true"><h2>クラスの今週のようす（' + esc(lv.name) + '・' + rows.length + '人）</h2><p class="cws-sub">' + range + '　作成日 ' + ymd(new Date()) + '</p>' + table + '</div></section>';
  }
  view.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest('[data-act="cws-print"]'); if (!b) return;
    var sh = b.closest(".cws-box").querySelector(".cws-sheet"), root = document.createElement("div");
    root.id = "cws-print-root"; root.innerHTML = sh.outerHTML; document.body.appendChild(root);
    document.body.classList.add("printing-cws"); window.print();
    setTimeout(function () { document.body.classList.remove("printing-cws"); if (root.parentNode) root.parentNode.removeChild(root); }, 500);
  });

  // クラスの時間帯まとめ：生徒の kokugo:v2:studyhour を合わせて、クラス全体の1時間ごとの学習時間を棒グラフにする
  function classHours() {
    var hr = {}, tot = 0, mx = 0, have = 0, zp = { "朝": 0, "昼": 0, "夕方": 0, "夜": 0 }, i;
    function zone(x) { return x >= 5 && x <= 11 ? "朝" : x >= 12 && x <= 16 ? "昼" : x >= 17 && x <= 19 ? "夕方" : "夜"; }
    classFiles.forEach(function (f) {
      var o; try { o = JSON.parse(f.data["kokugo:v2:studyhour"] || "null") || {}; } catch (e) { o = {}; }
      var mine = 0, best = -1, bv = 0;
      for (var j = 0; j < 24; j++) { var v = o[j] || 0; hr[j] = (hr[j] || 0) + v; mine += v; if (v > bv) { bv = v; best = j; } }
      if (mine >= 60) { have++; zp[zone(best)]++; }
    });
    for (i = 0; i < 24; i++) { tot += hr[i]; if (hr[i] > mx) mx = hr[i]; }
    var h = '<section class="panel record hc-box chc-box"><h2>クラスの学習する時間帯</h2>';
    if (tot < 60) return h + '<p class="muted">読みこんだ記録に、まだ時間帯の記録がありません（時間帯の記録は2026年12月15日から始めました）。</p></section>';
    var peak = 0; for (i = 1; i < 24; i++) if (hr[i] > hr[peak]) peak = i;
    var bars = "";
    for (i = 0; i < 24; i++) bars += '<div class="hc-col' + (hr[i] && hr[i] === mx ? ' top' : '') + '" title="' + i + '時台 ' + minutesLabel(hr[i]) + '"><i style="height:' + Math.round(hr[i] / mx * 100) + '%"></i><span>' + (i % 3 === 0 ? i : '') + '</span></div>';
    h += '<p class="small">時間帯の記録がある生徒 <b>' + have + '人</b>／' + classFiles.length + '人。クラス全体でいちばん多いのは <b>' + peak + '時台</b>（合計 ' + minutesLabel(hr[peak]) + '）です。</p>' +
      '<div class="hc-chart" role="img" aria-label="クラス全体の1時間ごとの学習時間の棒グラフ">' + bars + '</div><p class="small muted hc-axis">（時）</p>' +
      '<ul class="hc-zones">' + [["朝", "5〜11時"], ["昼", "12〜16時"], ["夕方", "17〜19時"], ["夜", "20〜4時"]].map(function (z) {
        return '<li><span>' + z[0] + '（' + z[1] + '）</span><b>' + zp[z[0]] + '人</b></li>';
      }).join("") + '</ul><p class="small muted">「人」は、その時間帯にいちばん多く学習している生徒の人数です。宿題を出す時間や声かけの時間を決めるときの目安にできます。</p></section>';
    return h;
  }

  // クラスの「×の種類」分布：生徒ごと・×の種類（A〜F）ごとに、選んでしまった回数を表にし、1枚で印刷できる
  function classTypeDist(lv, sums) {
    var codes = D.types.map(function (t) { return t.code; }), tot = {}, top = {}, any = false;
    codes.forEach(function (c) { tot[c] = 0; top[c] = 0; });
    sums.forEach(function (x) {
      var f = x.s.fell || {}, mx = 0;
      codes.forEach(function (c) { tot[c] += f[c] || 0; if ((f[c] || 0) > mx) mx = f[c]; if (f[c]) any = true; });
      if (mx) codes.forEach(function (c) { if ((f[c] || 0) === mx) top[c]++; });
    });
    var h = '<section class="panel record ctd-box"><h2>×の種類の分布（' + esc(lv.name) + '・' + sums.length + '人）</h2>';
    if (!any) return h + '<p class="muted">まだ×の選択肢を選んだ記録がありません。</p></section>';
    var max = Math.max.apply(null, codes.map(function (c) { return tot[c]; })) || 1;
    var worst = codes.slice().sort(function (a, b) { return tot[b] - tot[a]; })[0];
    h += '<div class="ctd-sheet"><h3 class="ctd-title">×の種類の分布（' + esc(lv.name) + '・' + sums.length + '人）　作成日 ' + ymd(new Date()) + '</h3>' +
      '<p class="small">クラス全体でいちばん多いのは <b>' + worst + ' ' + esc(TYPE[worst].name) + '</b>（' + tot[worst] + '回）です。</p>' +
      '<ul class="ctd-bars">' + codes.map(function (c) {
        return '<li><span class="ctd-k">' + c + ' ' + esc(TYPE[c].name.replace(/（.*）/, "")) + '</span><span class="ctd-bar"><i style="width:' + Math.round(tot[c] / max * 100) + '%"></i></span><span class="ctd-n">' + tot[c] + '回・' + top[c] + '人</span></li>';
      }).join("") + '</ul><p class="small muted">「人」は、その種類がいちばん多い生徒の人数（同じ数なら両方に数えます）。</p>' +
      '<div class="table-wrap"><table class="dl-table ctd-table"><thead><tr><th>生徒</th>' + codes.map(function (c) { return '<th>' + c + '</th>'; }).join("") + '<th>計</th></tr></thead><tbody>' +
      sums.map(function (x) {
        var f = x.s.fell || {}, n = 0, mx = 0;
        codes.forEach(function (c) { n += f[c] || 0; if ((f[c] || 0) > mx) mx = f[c]; });
        return '<tr><td>' + esc(x.name) + '</td>' + codes.map(function (c) { return '<td' + (mx && f[c] === mx ? ' class="ctd-max"' : '') + '>' + (f[c] || "") + '</td>'; }).join("") + '<td>' + n + '</td></tr>';
      }).join("") + '</tbody></table></div></div>' +
      '<div class="btn-row"><button class="btn" data-act="ctd-print">この分布を印刷する</button></div></section>';
    return h;
  }

  // クラスのまとめの並べかえ（見出しをタップ。同じ見出しをもう一度で逆順）
  var classSort = { col: "name", desc: false };
  function sortTh(col, label) {
    var on = classSort.col === col;
    return '<th><button class="linkbtn sort-th' + (on ? " on" : "") + '" data-act="class-sort" data-col="' + col + '" aria-label="' + esc(label) + 'で並べかえ">' + esc(label) + (on ? (classSort.desc ? " ▼" : " ▲") : "") + '</button></th>';
  }
  function sortSums(sums) {
    var c = classSort.col, d = classSort.desc ? -1 : 1;
    sums.sort(function (a, b) {
      if (c === "name") return (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) * d;
      var x = c === "n" ? a.s.n : a.s[c], y = c === "n" ? b.s.n : b.s[c];
      if (x === null && y === null) return 0;
      if (x === null) return 1; if (y === null) return -1;   // 記録なしは最後
      return (x - y) * d;
    });
  }

  // 生徒ごとの詳細（クラスの記録で名前をタップ）
  var classDetail = null;

  // 先生用：生徒ごとのコメント。先生の端末の kokugo:v2:classnote に { 生徒名: 文 } で保存（生徒の記録ファイルは変えない）
  function cnAll() { try { return JSON.parse(localStorage.getItem("kokugo:v2:classnote")) || {}; } catch (e) { return {}; } }
  function cnSave(name, t) {
    var a = cnAll();
    if (t) a[name] = t; else delete a[name];
    try { localStorage.setItem("kokugo:v2:classnote", JSON.stringify(a)); } catch (e) { /* 続ける */ }
  }
  view.addEventListener("input", function (e) {
    var t = e.target;
    if (!t.dataset || t.dataset.cnote === undefined) return;
    cnSave(t.dataset.cnote, t.value.trim());
    var pr = view.querySelector(".cnote-print"); if (pr) pr.textContent = t.value.trim() || "（コメントなし）";
  });

  function renderStudentDetail(lv, f) {
    var S = studentSummary(lv, f.data), unit = lv.unit || "回", fell = {}, days = {};
    try { days = JSON.parse(f.data["kokugo:v2:days"] || "{}"); } catch (e) { days = {}; }
    lv.lessons.forEach(function (L) {
      var st = null;
      try { st = JSON.parse(f.data[key(L)]); } catch (e) { st = null; }
      if (!st || !st.q) return;
      L.passage.questions.forEach(function (Q) {
        var q = st.q[Q.no];
        if (q && q.graded) Q.choices.forEach(function (c) { if (!c.ok && q.pick === c.kana) fell[c.type] = (fell[c.type] || 0) + 1; });
      });
    });
    var dk = Object.keys(days).sort(), last = dk[dk.length - 1] || "";
    var h = '<section class="panel record"><div class="btn-row"><button class="btn small" data-act="class-student" data-name="">← クラス全体へ</button></div>' +
      '<h2>' + esc(f.name) + ' さんの記録（' + esc(lv.name) + '）</h2>' +
      '<div class="scores"><div>取り組んだ' + unit + '<b>' + S.n + '</b>/ ' + lv.lessons.length + '</div><div>漢字<b>' + pct(S.k) + '</b></div><div>語句<b>' + pct(S.g) + '</b></div><div>長文<b>' + pct(S.c) + '</b></div>' +
      '<div>学習した日<b>' + dk.length + '</b>日' + (last ? '<br><span class="small">最後：' + esc(last) + '</span>' : '') + '</div></div>';
    var cn = cnAll()[f.name] || "";
    h += '<div class="cnote"><label class="small"><b>💬 先生のコメント</b>（この端末に保存。印刷にも入ります）<textarea data-cnote="' + esc(f.name) + '" rows="3" maxlength="400" placeholder="例：理由の問題で根拠の行を見つけるのが早くなった。次は言いすぎの×に注意。">' + esc(cn) + '</textarea></label>' +
      '<p class="cnote-print">' + esc(cn || "（コメントなし）") + '</p></div>';
    var types = Object.keys(fell).sort(function (a, b) { return fell[b] - fell[a]; });
    h += '<h3>選んでしまった×の種類</h3>' + (types.length ? '<ul class="sd-types">' + types.map(function (t) {
      return '<li><b>' + t + ' ' + esc(TYPE[t].name) + '</b>　' + fell[t] + '回<br><span class="muted small">' + esc(TYPE[t].hint) + '</span></li>';
    }).join("") + '</ul>' : '<p class="muted">長文でまちがえた選択肢はありません。</p>');
    h += studentRephrase(lv, f);
    h += studentPractice(lv, f);
    h += '<h3>' + unit + 'ごとの点数</h3><div class="table-wrap"><table class="dl-table"><thead><tr><th>' + unit + '</th><th>長文</th><th>漢字</th><th>語句</th><th>長文の正解</th></tr></thead><tbody>';
    lv.lessons.forEach(function (L, i) {
      var c = S.cells[i];
      if (!c) return;
      h += '<tr><td>第' + L.no + unit + '</td><td class="small">' + esc(L.passage.title) + '</td><td>' + (c.k === null ? "―" : c.k) + '</td><td>' + (c.g === null ? "―" : c.g) + '</td><td>' + (c.done ? c.ok + "/" + c.done : "―") + '</td></tr>';
    });
    return h + '</tbody></table></div><div class="btn-row"><button class="btn" data-act="print">この画面を印刷する</button>' +
      '<button class="btn primary" data-act="sr-print">1枚レポートを印刷する</button></div>' + studentReport(lv, f, S, fell, dk) + '</section>';
  }

  // 先生用：生徒1人分の1枚レポート（点数の推移の折れ線・苦手な×の種類・先生のコメント・保護者の確認らん）。印刷のときだけ表示
  function studentReport(lv, f, S, fell, dk) {
    var unit = lv.unit || "回", pts = [];
    lv.lessons.forEach(function (L, i) {
      var c = S.cells[i];
      if (!c) return;
      pts.push({ no: L.no, k: c.k === null ? null : c.k / testItems(L.kanji).length, g: c.g === null ? null : c.g / testItems(L.goku).length, c: c.done ? c.ok / c.done : null });
    });
    pts = pts.slice(-15);
    var W = 520, H = 150, pad = 26, n = Math.max(1, pts.length - 1);
    var X = function (i) { return pad + (W - pad * 2) * (pts.length === 1 ? 0.5 : i / n); }, Y = function (v) { return H - 18 - (H - 34) * v; };
    var line = function (k, dash) {
      var seg = [], out = "";
      pts.forEach(function (p2, i) { if (p2[k] !== null) seg.push(X(i).toFixed(1) + "," + Y(p2[k]).toFixed(1)); });
      if (seg.length > 1) out += '<polyline fill="none" stroke="#000" stroke-width="1.6"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') + ' points="' + seg.join(" ") + '"/>';
      seg.forEach(function (xy) { var a = xy.split(","); out += '<circle cx="' + a[0] + '" cy="' + a[1] + '" r="2.4" fill="#000"/>'; });
      return out;
    };
    var svg = '<svg class="sr-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="点数の推移">' +
      [0, 0.5, 1].map(function (v) { return '<line x1="' + pad + '" x2="' + (W - pad) + '" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="#999" stroke-width="0.5"/><text x="2" y="' + (Y(v) + 3) + '" font-size="9">' + v * 100 + '%</text>'; }).join("") +
      pts.map(function (p2, i) { return '<text x="' + X(i) + '" y="' + (H - 4) + '" font-size="9" text-anchor="middle">' + p2.no + '</text>'; }).join("") +
      line("c", "") + line("k", "5 3") + line("g", "1.5 2.5") + '</svg>';
    var types = Object.keys(fell).sort(function (a, b) { return fell[b] - fell[a]; }).slice(0, 3);
    var cn = cnAll()[f.name] || "";
    return '<div class="sr-sheet" aria-hidden="true"><h1>学習レポート　' + esc(f.name) + ' さん</h1>' +
      '<p class="sr-meta">' + esc(lv.name) + '　作成日 ' + ymd(new Date()) + '　国語演習</p>' +
      '<table class="sr-scores"><tr><th>取り組んだ' + unit + '</th><th>漢字</th><th>語句</th><th>長文</th><th>学習した日</th></tr><tr><td>' + S.n + ' / ' + lv.lessons.length + '</td><td>' + pct(S.k) + '</td><td>' + pct(S.g) + '</td><td>' + pct(S.c) + '</td><td>' + dk.length + '日</td></tr></table>' +
      '<h2>点数の推移（最近の' + pts.length + unit + '分）</h2>' + (pts.length ? svg + '<p class="sr-legend">━ 長文の正解率　╍ 漢字　┈ 語句（横の数字は' + unit + '）</p>' : '<p>記録がありません。</p>') +
      '<h2>気をつけたい×の種類</h2>' + (types.length ? '<ol class="sr-types">' + types.map(function (t) { return '<li><b>' + t + ' ' + esc(TYPE[t].name) + '</b>（' + fell[t] + '回）　' + esc(TYPE[t].hint) + '</li>'; }).join("") + '</ol>' : '<p>長文でまちがえた選択肢はありません。</p>') +
      '<h2>先生から</h2><div class="sr-box">' + esc(cn || "") + '</div>' +
      '<h2>おうちの方から</h2><div class="sr-box sr-blank"></div><p class="sr-sign">保護者確認　＿＿＿＿＿＿＿＿＿＿</p></div>';
  }

  // 回ごとの取り組み状況（生徒×回のマス。全部すんだ＝濃い色、一部＝うすい色）
  function classProgress(lv, sums) {
    var unit = lv.unit || "回";
    var h = '<section class="panel record"><h2>' + unit + 'ごとの取り組み状況</h2><p class="muted small"><span class="cp-key cp-full"></span>漢字・語句・長文がすべてすんだ　<span class="cp-key cp-part"></span>一部だけ　<span class="cp-key"></span>まだ。マスにふれると回と内容が出ます。</p><div class="table-wrap"><table class="cprog"><tbody>';
    sums.forEach(function (x) {
      var full = 0;
      h += '<tr><th>' + esc(x.name) + '</th><td><div class="cp-row">';
      lv.lessons.forEach(function (L, i) {
        var c = x.s.cells[i], st = "", tip = "第" + L.no + unit;
        if (c) {
          var all = c.k !== null && c.g !== null && c.done >= L.passage.questions.length;
          st = all ? " cp-full" : " cp-part";
          if (all) full++;
          tip += "：漢字" + (c.k === null ? "―" : c.k) + "・語句" + (c.g === null ? "―" : c.g) + "・長文" + (c.done ? c.ok + "/" + c.done : "―");
        }
        h += '<span class="cp-cell' + st + '" title="' + esc(tip) + '">' + (L.no % 5 === 0 ? L.no : "") + '</span>';
      });
      h += '</div></td><td class="cp-n">' + full + '/' + lv.lessons.length + '</td></tr>';
    });
    return h + '</tbody></table></div></section>';
  }

  // 設問ごとの正答率と、多く選ばれたまちがいの選択肢
  // 回ごとのクラス正答率グラフ：回を選ぶと、長文の問ごとのクラス正答率と、どの選択肢を何人が選んだかを棒グラフにする（印刷用）
  var clcNo = {};
  function classLessonChart(lv) {
    function stOf(f, L) { try { return JSON.parse(f.data[key(L)]); } catch (e) { return null; } }
    var withData = lv.lessons.filter(function (L) {
      return classFiles.some(function (f) { var st = stOf(f, L); return st && st.q && L.passage.questions.some(function (Q) { return st.q[Q.no] && st.q[Q.no].graded; }); });
    });
    var h = '<section class="panel record clc-box"><h2>' + (lv.unit || "回") + 'ごとのクラス正答率グラフ</h2>';
    if (!withData.length) return h + '<p class="muted">長文の設問の答え合わせの記録がまだありません。</p></section>';
    var no = clcNo[lv.key], L = withData.filter(function (x) { return x.no === no; })[0] || withData[withData.length - 1];
    var bars = L.passage.questions.map(function (Q) {
      var n = 0, ok = 0, picks = {};
      classFiles.forEach(function (f) { var st = stOf(f, L), q = st && st.q && st.q[Q.no]; if (!q || !q.graded || !q.pick) return; n++; if (q.pick === Q.answer) ok++; picks[q.pick] = (picks[q.pick] || 0) + 1; });
      var rate = n ? Math.round(ok / n * 100) : null;
      return '<div class="clc-q"><div class="clc-head"><b>問' + Q.kanji + '</b><span class="small">' + esc(Q.kind) + '・正解 ' + Q.answer + '</span><span class="clc-rate">' + (rate === null ? '―' : rate + '%') + '<small>' + (n ? '（' + ok + '/' + n + '人）' : '') + '</small></span></div>' +
        '<div class="clc-bar"><i style="width:' + (rate || 0) + '%"></i></div>' +
        '<ul class="clc-picks">' + Q.choices.map(function (c) {
          var k = picks[c.kana] || 0;
          return '<li class="' + (c.ok ? 'ok' : '') + '"><span>' + c.kana + (c.ok ? '○' : '') + '</span><i style="width:' + (n ? Math.round(k / n * 100) : 0) + '%"></i><b>' + k + '人</b>' + (!c.ok && k ? '<small>' + esc(c.type + ' ' + TYPE[c.type].name) + '</small>' : '') + '</li>';
        }).join("") + '</ul></div>';
    }).join("");
    return h + '<p class="muted small">回を選ぶと、長文の問ごとにクラスの正答率と、どの選択肢を何人が選んだかを表示します（' + classFiles.length + '人分の記録から）。</p>' +
      '<label class="small">' + (lv.unit || "回") + 'を選ぶ <select data-clc="' + lv.key + '">' + withData.map(function (x) {
        return '<option value="' + x.no + '"' + (x.no === L.no ? ' selected' : '') + '>' + esc(noLabel(x)) + '　' + esc(x.passage.title) + '</option>';
      }).join("") + '</select></label>' +
      '<div class="clc-sheet"><h3 class="clc-title">クラス正答率（' + esc(lv.name) + '・' + esc(noLabel(L)) + '「' + esc(L.passage.title) + '」・' + classFiles.length + '人）</h3>' + bars + '</div>' +
      '<div class="btn-row"><button class="btn" data-act="clc-print">このグラフを印刷する</button></div></section>';
  }
  // 読む速さの目安：kokugo:v2:speedgoal に { "<レベル>": 字/分 } で保存（空にすると消す）
  function speedGoal(lk) { try { var g = (JSON.parse(localStorage.getItem("kokugo:v2:speedgoal")) || {})[lk]; return g > 0 ? g : 0; } catch (e) { return 0; } }
  view.addEventListener("change", function (e) {
    var t = e.target;
    if (!t.dataset || !("prOn" in t.dataset)) return;
    try { if (t.checked) localStorage.setItem("kokugo:v2:preread", "1"); else localStorage.removeItem("kokugo:v2:preread"); } catch (e2) { /* 続ける */ }
    toast(t.checked ? "これから、本文の前に設問を見ます" : "設問を先に見る設定を外しました");
  });
  view.addEventListener("change", function (e) {
    var t = e.target;
    if (!t.dataset || !("kfHide" in t.dataset)) return;
    kfHide = t.checked; var y = window.scrollY; render(); window.scrollTo(0, y);
  });
  view.addEventListener("change", function (e) {
    var t = e.target;
    if (!t.dataset || !t.dataset.spg) return;
    var all = {}; try { all = JSON.parse(localStorage.getItem("kokugo:v2:speedgoal")) || {}; } catch (e2) { all = {}; }
    var v = Math.round(+t.value);
    if (v >= 100 && v <= 2000) all[t.dataset.spg] = v; else delete all[t.dataset.spg];
    try { localStorage.setItem("kokugo:v2:speedgoal", JSON.stringify(all)); } catch (e3) { /* 続ける */ }
    toast(all[t.dataset.spg] ? "目安を " + v + "字/分にしました" : "目安を消しました");
    var y = window.scrollY; render(); window.scrollTo(0, y);
  });
  view.addEventListener("change", function (e) {
    var t = e.target;
    if (!t.dataset || !t.dataset.clc) return;
    clcNo[t.dataset.clc] = +t.value; var y = window.scrollY; render(); window.scrollTo(0, y);
  });

  function classQuestionStats(lv) {
    var rows = [];
    lv.lessons.forEach(function (L) {
      L.passage.questions.forEach(function (Q) {
        var n = 0, ok = 0, picks = {}, who = [];
        classFiles.forEach(function (f) {
          var st = null;
          try { st = JSON.parse(f.data[key(L)]); } catch (e) { st = null; }
          var q = st && st.q && st.q[Q.no];
          if (!q || !q.graded || !q.pick) return;
          n++;
          if (q.pick === Q.answer) ok++; else { picks[q.pick] = (picks[q.pick] || 0) + 1; who.push(f.name); }
        });
        if (!n) return;
        picks[Q.answer] = ok;
        var worst = Object.keys(picks).filter(function (k) { return k !== Q.answer; }).sort(function (a, b) { return picks[b] - picks[a]; })[0];
        var wc = worst ? Q.choices.filter(function (c) { return c.kana === worst; })[0] : null;
        rows.push({ L: L, Q: Q, n: n, ok: ok, worst: worst, wn: worst ? picks[worst] : 0, wc: wc, who: who, picks: picks });
      });
    });
    var h = classQRank(rows) + '<section class="panel record"><h2>設問ごとの正答率</h2>';
    if (!rows.length) return h + '<p class="muted">長文の設問の答え合わせの記録がまだありません。</p></section>';
    h += '<p class="muted small">正答率の低い順。「多かったまちがい」は、いちばん多く選ばれた×の選択肢と、その×の種類です。授業でとり上げる設問を選ぶのに使えます。</p>' +
      '<div class="table-wrap"><table class="dl-table qstat"><thead><tr><th>回・問</th><th>種類</th><th>正答率</th><th>多かったまちがい</th></tr></thead><tbody>';
    var sheet = cqsSheet(lv, rows.slice());
    rows.sort(function (a, b) { return a.ok / a.n - b.ok / b.n || b.n - a.n; });
    rows.forEach(function (r) {
      var rate = Math.round(r.ok / r.n * 100);
      h += '<tr><td><a href="' + path(r.L, "q" + r.Q.no) + '">' + esc(noLabel(r.L)) + ' 問' + r.Q.kanji + '</a></td><td>' + esc(r.Q.kind) + '</td>' +
        '<td><span class="qs-bar"><i style="width:' + rate + '%"></i></span>' + rate + '%<span class="muted small">（' + r.ok + '/' + r.n + '）</span></td>' +
        '<td>' + (r.worst ? r.worst + '（' + r.wn + '人）' + (r.wc && r.wc.type ? ' ' + esc(r.wc.type + ' ' + TYPE[r.wc.type].name) : '') : '―') + '</td></tr>';
    });
    return h + '</tbody></table></div><div class="btn-row"><button class="btn" data-act="cqs-print">回ごと・設問ごとの正答率表を印刷する（A4）</button></div>' + sheet + '</section>';
  }
  // 印刷用：回の順に、設問ごとの正答率と、ア〜エそれぞれを選んだ人数をならべた表（A4）
  function cqsSheet(lv, rows) {
    var unit = lv.unit || "回", body = "", prev = null;
    rows.forEach(function (r) {
      var rate = Math.round(r.ok / r.n * 100), first = prev !== r.L.no; prev = r.L.no;
      body += '<tr' + (first ? ' class="cqs-first"' : '') + '><td>' + (first ? '第' + r.L.no + unit : '') + '</td><td>問' + esc(r.Q.kanji) + '</td><td class="cqs-k">' + esc(r.Q.kind) + '</td>' +
        ["ア", "イ", "ウ", "エ"].map(function (k) { var v = r.picks[k] || 0; return '<td class="' + (k === r.Q.answer ? 'cqs-ans' : '') + '">' + (v || '') + (k === r.Q.answer ? '◯' : '') + '</td>'; }).join("") +
        '<td class="' + (rate < 50 ? 'cqs-low' : '') + '"><b>' + rate + '%</b></td><td>' + r.n + '</td></tr>';
    });
    return '<div class="cqs-sheet" aria-hidden="true"><h2>設問ごとの正答率（' + esc(lv.name) + '・' + classFiles.length + '人）</h2><p class="cqs-sub">作成日 ' + ymd(new Date()) + '　◯＝正解の記号。数字はその記号を選んだ人数。正答率50%未満は太わく。</p>' +
      '<table class="cqs-table"><thead><tr><th>' + unit + '</th><th>問</th><th>種類</th><th>ア</th><th>イ</th><th>ウ</th><th>エ</th><th>正答率</th><th>人数</th></tr></thead><tbody>' + body + '</tbody></table></div>';
  }
  view.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest('[data-act="cqs-print"]'); if (!b) return;
    var sh = b.closest("section").querySelector(".cqs-sheet"), root = document.createElement("div");
    root.id = "cqs-print-root"; root.innerHTML = sh.outerHTML; document.body.appendChild(root);
    document.body.classList.add("printing-cqs"); window.print();
    setTimeout(function () { document.body.classList.remove("printing-cqs"); if (root.parentNode) root.parentNode.removeChild(root); }, 500);
  });

  // よくまちがえる設問ランキング：まちがえた人数の多い順に5問。多かった×の選択肢の×の区切りと解説、まちがえた生徒も出す
  function classQRank(rows) {
    var top = rows.filter(function (r) { return r.n - r.ok > 0; }).sort(function (a, b) {
      return (b.n - b.ok) - (a.n - a.ok) || a.ok / a.n - b.ok / b.n;
    }).slice(0, 5);
    if (!top.length) return "";
    var h = '<section class="panel record qrank"><h2>🏷 よくまちがえる設問ランキング</h2><p class="muted small">まちがえた人数の多い順に5問。授業の解説で取り上げる設問選びに使えます。</p><ol class="qrank-list">';
    top.forEach(function (r) {
      var c = r.wc, wrong = r.n - r.ok;
      h += '<li><p class="qrank-head"><a href="' + path(r.L, "q" + r.Q.no) + '"><b>' + esc(noLabel(r.L)) + ' 問' + r.Q.kanji + '</b></a>（' + esc(r.Q.kind) + '）「' + esc(r.L.passage.title) + '」　<b class="qrank-n">' + wrong + '人</b>がまちがい（' + r.n + '人中）</p>';
      if (c && !c.ok && c.parts && c.bad !== null && c.bad !== undefined) {
        h += '<p class="small">いちばん多かった答え：<b>' + c.kana + '</b>（' + r.wn + '人）　' + c.parts.map(function (pt, i) { return i === c.bad ? '<u class="qrank-bad">' + esc(pt) + '</u>' : esc(pt); }).join("") + '</p>' +
          '<p class="small muted">×の理由（' + c.type + ' ' + esc(TYPE[c.type].name.replace(/（.*）/, "")) + '）：' + esc(c.why) + '</p>';
      }
      h += '<p class="small muted">まちがえた生徒：' + r.who.map(esc).join("・") + '</p></li>';
    });
    return h + '</ol></section>';
  }

  // クラスの記録を CSV に（Excel で文字化けしないよう BOM つき UTF-8、改行は CRLF）
  function csvCell(v) {
    v = v === null || v === undefined ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;   // 数式として読まれないように
    return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }
  function pctNum(v) { return v === null ? "" : Math.round(v * 100); }

  function classCsv(lv) {
    var unit = lv.unit || "回", rows = [];
    var sums = classFiles.map(function (f) { return { name: f.name, s: studentSummary(lv, f.data) }; });
    rows.push(["クラスの記録（" + lv.name + "）", "作成日 " + ymd(new Date())]);
    rows.push([]);
    rows.push(["まとめ"]);
    rows.push(["生徒（ファイル名）", "取り組んだ" + unit, "漢字(%)", "語句(%)", "長文(%)", "いちばん多い×", "その回数", "先生のコメント"]);
    var cns = cnAll();
    sums.forEach(function (x) {
      var w = x.s.worst !== "―" ? x.s.worst.charAt(0) : "";
      var wn = w ? (x.s.worst.match(/（(\d+)回）/) || [])[1] : "";
      rows.push([x.name, x.s.n, pctNum(x.s.k), pctNum(x.s.g), pctNum(x.s.c), w ? w + " " + TYPE[w].name : "", wn || "", cns[x.name] || ""]);
    });
    var used = [];
    lv.lessons.forEach(function (L, i) { if (sums.some(function (x) { return x.s.cells[i]; })) used.push(i); });
    rows.push([]);
    rows.push([unit + "ごとの点数（空らんは未実施。長文は正解数と答え合わせした設問数）"]);
    var head = ["生徒"];
    used.forEach(function (i) {
      var L = lv.lessons[i], t = "第" + L.no + unit;
      head.push(t + " 漢字", t + " 語句", t + " 長文正解", t + " 長文設問数");
    });
    rows.push(head);
    sums.forEach(function (x) {
      var r = [x.name];
      used.forEach(function (i) {
        var c = x.s.cells[i];
        r.push(c && c.k !== null ? c.k : "", c && c.g !== null ? c.g : "", c && c.done ? c.ok : "", c && c.done ? c.done : "");
      });
      rows.push(r);
    });
    return "\ufeff" + rows.map(function (r) { return r.map(csvCell).join(","); }).join("\r\n") + "\r\n";
  }

  function downloadClassCsv(lv) {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([classCsv(lv)], { type: "text/csv;charset=utf-8" }));
    a.download = "kokugo-class-" + lv.key + "-" + ymd(new Date()) + ".csv";   // 日本語名はブラウザによって無視されるため英字
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    toast("CSVを保存しました（" + classFiles.length + "人分）");
  }

  view.addEventListener("change", function (e) {
    var t = e.target;
    if (!t.dataset || t.dataset.act !== "class-files" || !t.files) return;
    var files = Array.prototype.slice.call(t.files), left = files.length, bad = 0;
    files.forEach(function (file) {
      var fr = new FileReader();
      fr.onload = function () {
        var obj = null;
        try { obj = JSON.parse(fr.result); } catch (err) { obj = null; }
        if (obj && obj.app === "kokugo" && obj.data && typeof obj.data === "object") {
          var name = file.name.replace(/\.json$/i, "");
          classFiles = classFiles.filter(function (f) { return f.name !== name; });
          classFiles.push({ name: name, data: obj.data });
        } else {
          bad++;
        }
        if (--left === 0) {
          classFiles.sort(function (a, b) { return a.name < b.name ? -1 : 1; });
          render();
          toast(files.length - bad + "人分を読みこみました" + (bad ? "（" + bad + "件は記録ファイルではありません）" : ""));
        }
      };
      fr.readAsText(file);
    });
    t.value = "";
  });

  // ------------------------------------------------------------ 記録のバックアップのお知らせ

  // 学習の記録があり、最後にファイルへ保存してから14日以上たっていたら、保存をすすめる
  function backupBanner() {
    var days = studyDays(), first = Object.keys(days).sort()[0], last = "";
    try { last = localStorage.getItem("kokugo:v2:lastExport") || ""; } catch (e) { return ""; }
    if (!first) return "";
    var since = last || first;
    var n = Math.floor((new Date(ymd(new Date())) - new Date(since)) / 86400000);
    if (n < 14) return "";
    return '<a class="teacher-banner backup-banner" href="#/teachers/' + esc(lastLevel()) + '"><b>記録をファイルに保存しませんか？</b>' +
      '<span>' + (last ? '最後に保存してから' + n + '日たちました。' : 'まだ一度も保存していません。') +
      'ブラウザの記録は、消えてしまうことがあります。先生・保護者ページの「記録をファイルに保存」で残しておけます。</span></a>';
  }

  // ------------------------------------------------------------ 範囲を選んでまとめてダウンロード（ブラウザの中で ZIP を作る）

  function renderRangeDl(lv) {
    var u = lv.unit || "回", opts = lv.lessons.map(function (L) { return '<option value="' + L.no + '">第' + L.no + u + '</option>'; }).join("");
    return '<div class="range-dl"><b>範囲を選んでダウンロード</b>' +
      '<label><select data-rf="from">' + opts + '</select></label>〜' +
      '<label><select data-rf="to">' + opts.replace('value="' + Math.min(lv.lessons.length, 5) + '"', 'value="' + Math.min(lv.lessons.length, 5) + '" selected') + '</select></label>' +
      '<label><select data-rf="kind"><option value="student">生徒用</option><option value="full">解答つき</option><option value="chobun">長文読解だけ</option></select></label>' +
      '<button class="btn small" data-act="range-dl" data-level="' + lv.key + '">ZIPでダウンロード</button>' +
      '<span class="muted small range-msg"></span></div>';
  }

  // CRC32（ZIP に必要）
  var CRC_TABLE = (function () {
    var t = [], c;
    for (var n = 0; n < 256; n++) { c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(u8) { var c = 0xFFFFFFFF; for (var i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

  // 圧縮しない ZIP（PDF はすでに圧縮されているので十分）。ファイル名は UTF-8
  function makeZip(files) {
    var enc = new TextEncoder(), parts = [], central = [], offset = 0;
    function u16(v) { return [v & 255, (v >>> 8) & 255]; }
    function u32(v) { return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; }
    files.forEach(function (f) {
      var name = enc.encode(f.name), crc = crc32(f.data), size = f.data.length;
      var head = [].concat(u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(size), u32(size), u16(name.length), u16(0));
      parts.push(new Uint8Array(head), name, f.data);
      central.push(new Uint8Array([].concat(u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(size), u32(size),
        u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset))), name);
      offset += head.length + name.length + size;
    });
    var cSize = central.reduce(function (n, x) { return n + x.length; }, 0);
    var end = new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(cSize), u32(offset), u16(0)));
    return new Blob(parts.concat(central, [end]), { type: "application/zip" });
  }

  function rangeDownload(el) {
    var box = el.closest(".range-dl"), lv = levelOf(el.dataset.level), msg = box.querySelector(".range-msg");
    var a = +box.querySelector('[data-rf="from"]').value, b = +box.querySelector('[data-rf="to"]').value, kind = box.querySelector('[data-rf="kind"]').value;
    if (a > b) { var t = a; a = b; b = t; }
    var list = lv.lessons.filter(function (L) { return L.no >= a && L.no <= b; });
    if (location.protocol === "file:") { msg.textContent = "この機能は、公開したサイト（https）で使えます。"; return; }
    el.disabled = true;
    var done = 0, files = [];
    msg.textContent = "準備中… 0 / " + list.length;
    Promise.all(list.map(function (L) {
      // 長文読解だけ：その回の長文の問題・解説のPDF（pdf/<レベル>/chobun/<長文番号>.pdf）
      var url = kind === "chobun" ? "pdf/" + lv.key + "/chobun/" + L.passage.id + ".pdf" : L.pdf[kind];
      var name = kind === "chobun" ? "長文読解_" + lv.name + "_" + L.passage.id + "_" + L.passage.kind + "_" + L.passage.title + ".pdf" : L.download[kind];
      return fetch(url).then(function (r) { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(function (buf) {
        files.push({ no: L.no, name: name.replace(/[\\/:*?"<>|]/g, ""), data: new Uint8Array(buf) });
        msg.textContent = "準備中… " + (++done) + " / " + list.length;
      });
    })).then(function () {
      files.sort(function (x, y) { return x.no - y.no; });
      var link = document.createElement("a");
      link.href = URL.createObjectURL(makeZip(files));
      link.download = "kokugo-" + lv.key + "-" + a + "-" + b + "-" + kind + ".zip";
      document.body.appendChild(link); link.click();
      setTimeout(function () { URL.revokeObjectURL(link.href); link.remove(); }, 2000);
      msg.textContent = "第" + a + "〜" + b + (lv.unit || "回") + "（" + files.length + "ファイル）をダウンロードしました。";
    }).catch(function () {
      msg.textContent = "ダウンロードに失敗しました。通信を確かめて、もう一度ためしてください。";
    }).then(function () { el.disabled = false; });
  }

  // ------------------------------------------------------------ 記録の書き出し・読みこみ

  var PREFIX = "kokugo:";
  function isRecordKey(k) { return k && k.indexOf(PREFIX) === 0 && k.indexOf("kokugo:profile") !== 0 && k !== "kokugo:planopt"; }

  function exportRecords() {
    var data = {};
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && isRecordKey(k)) data[k] = localStorage.getItem(k);
      }
    } catch (e) { toast("この端末では記録を読み出せませんでした"); return; }
    var body = JSON.stringify({ app: "kokugo", version: 1, saved: new Date().toISOString(), data: data }, null, 1);
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([body], { type: "application/json" }));
    a.download = "kokugo-kiroku-" + ymd(new Date()) + ".json";   // 日本語名はブラウザによって無視されるため英字
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    try { localStorage.setItem("kokugo:v2:lastExport", ymd(new Date())); } catch (e) { /* 保存できなくても続ける */ }
    toast("記録を保存しました（" + Object.keys(data).length + "件）");
  }

  // ------------------------------------------------------------ 記録を文字にする（KOKUGO1: + deflate + base64url。圧縮できないブラウザは KOKUGO0: + base64url）

  function recordObj(name) {
    var data = {};
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && isRecordKey(k)) data[k] = localStorage.getItem(k);
    }
    var o = { app: "kokugo", version: 1, saved: new Date().toISOString(), data: data };
    if (name) o.name = name;
    return o;
  }

  function b64url(bytes) {
    var bin = "";
    for (var i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function unb64url(str) {
    var bin = atob(str.replace(/-/g, "+").replace(/_/g, "/"));
    var u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  }
  function streamBytes(bytes, stream) {
    return new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }

  function encodeRecord(obj) {
    var raw = new TextEncoder().encode(JSON.stringify(obj));
    if (typeof CompressionStream === "undefined") return Promise.resolve("KOKUGO0:" + b64url(raw));
    return streamBytes(raw, new CompressionStream("deflate-raw")).then(function (z) { return "KOKUGO1:" + b64url(z); });
  }

  function decodeRecord(text) {
    // メールで改行が入っても読めるように、改行だけは取りのぞく（空白や他の文字で終わり）
    var m = String(text || "").match(/KOKUGO([01]):([A-Za-z0-9_\-\r\n]+)/);
    if (!m) return Promise.reject(new Error("no code"));
    var bytes;
    try { bytes = unb64url(m[2].replace(/[\r\n]+/g, "")); } catch (e) { return Promise.reject(e); }
    var p = m[1] === "0" ? Promise.resolve(bytes)
      : typeof DecompressionStream === "undefined" ? Promise.reject(new Error("no deflate"))
      : streamBytes(bytes, new DecompressionStream("deflate-raw"));
    return p.then(function (u) {
      var obj = JSON.parse(new TextDecoder().decode(u));
      if (!obj || obj.app !== "kokugo" || !obj.data || typeof obj.data !== "object") throw new Error("not kokugo");
      return obj;
    });
  }

  function applyRecords(obj) {
    var keys = Object.keys(obj.data).filter(function (k) { return isRecordKey(k) && typeof obj.data[k] === "string"; });
    if (!window.confirm("記録（" + keys.length + "件・" + String(obj.saved || "").slice(0, 10) + " 保存" + (obj.name ? "・" + obj.name : "") + "）を読みこみます。この端末の今の記録は置きかわります。よろしいですか？")) return;
    try {
      var old = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && isRecordKey(k)) old.push(k);
      }
      old.forEach(function (k) { localStorage.removeItem(k); });
      keys.forEach(function (k) { localStorage.setItem(k, obj.data[k]); });
    } catch (e) { toast("読みこめませんでした（保存できる量をこえた可能性があります）"); return; }
    render();
    toast("記録を読みこみました（" + keys.length + "件）");
  }

  function codeClick(el) {
    var act = el.dataset.act;
    if (act === "code-make") {
      var name = (view.querySelector('[data-rc="name"]') || {}).value || "";
      var obj;
      try { obj = recordObj(name.trim()); } catch (e) { toast("この端末では記録を読み出せませんでした"); return true; }
      encodeRecord(obj).then(function (code) {
        var out = view.querySelector('[data-rc="out"]');
        if (out) { out.hidden = false; out.value = code; out.focus(); out.select(); }
        try { localStorage.setItem("kokugo:v2:lastExport", ymd(new Date())); } catch (e) { /* 続ける */ }
        var done = function () { toast("記録を文字にしてコピーしました（" + code.length + "文字）。メールなどに貼りつけて送れます"); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(done, function () { toast("文字を作りました。表示された文字を選んでコピーしてください"); });
        else toast("文字を作りました。表示された文字を選んでコピーしてください");
      });
      return true;
    }
    if (act === "code-load") {
      var t = (view.querySelector('[data-rc="in"]') || {}).value || "";
      decodeRecord(t).then(applyRecords, function () { toast("読みこめませんでした。「KOKUGO」で始まる文字を全部貼りつけてください"); });
      return true;
    }
    if (act === "class-code") {
      var lines = ((view.querySelector('[data-rc="class"]') || {}).value || "").split(/\n+/).filter(function (x) { return /KOKUGO[01]:/.test(x); });
      if (!lines.length) { toast("「KOKUGO」で始まる文字を貼りつけてください"); return true; }
      var bad = 0, n = 0;
      Promise.all(lines.map(function (line, i) {
        return decodeRecord(line).then(function (obj) {
          var nm = obj.name || ("生徒" + (classFiles.length + i + 1));
          classFiles = classFiles.filter(function (f) { return f.name !== nm; });
          classFiles.push({ name: nm, data: obj.data }); n++;
        }, function () { bad++; });
      })).then(function () {
        classFiles.sort(function (a, b) { return a.name < b.name ? -1 : 1; });
        render();
        toast(n + "人分を読みこみました" + (bad ? "（" + bad + "件は読みこめませんでした）" : ""));
      });
      return true;
    }
    return false;
  }

  function importRecords(file) {
    var fr = new FileReader();
    fr.onload = function () {
      var obj;
      try { obj = JSON.parse(fr.result); } catch (e) { obj = null; }
      if (!obj || obj.app !== "kokugo" || !obj.data || typeof obj.data !== "object") {
        toast("この国語演習の記録ファイルではないようです");
        return;
      }
      var keys = Object.keys(obj.data).filter(function (k) { return isRecordKey(k) && typeof obj.data[k] === "string"; });
      if (!window.confirm("記録ファイル（" + keys.length + "件・" + String(obj.saved || "").slice(0, 10) + " 保存）を読みこみます。この端末の今の記録は置きかわります。よろしいですか？")) return;
      try {
        var old = [];
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i);
          if (k && isRecordKey(k)) old.push(k);
        }
        old.forEach(function (k) { localStorage.removeItem(k); });
        keys.forEach(function (k) { localStorage.setItem(k, obj.data[k]); });
      } catch (e) { toast("読みこめませんでした（保存できる量をこえた可能性があります）"); return; }
      render();
      toast("記録を読みこみました（" + keys.length + "件）");
    };
    fr.readAsText(file);
  }

  view.addEventListener("change", function (e) {
    var t = e.target;
    if (t.dataset && t.dataset.act === "tts-rate") { tts.rate = +t.value; return; }
    if (t.dataset && t.dataset.act === "import" && t.files && t.files[0]) {
      importRecords(t.files[0]);
      t.value = "";
    }
  });

  // ------------------------------------------------------------ 操作

  function current() {
    var r = route();
    return r.page === "lesson" ? lessonOf(r.level, r.n) : null;
  }

  view.addEventListener("input", function (e) {
    var t = e.target, r0 = route();
    if (r0.page === "review" && t.dataset && t.dataset.act === "rans") {
      var lvR = levelOf(r0.level), R0 = loadReview(lvR);
      R0.ans[t.dataset.id] = t.value;
      saveReview(lvR, R0);
      return;
    }
    var L = current();
    if (!L || !t.dataset) return;
    var st = load(L);
    if (t.dataset.act === "ans") {
      st[t.dataset.kind].ans[+t.dataset.i] = t.value;
      save(L, st);
    } else if (t.dataset.act === "qf") {
      qState(st, t.dataset.no)[t.dataset.f] = t.value.replace(/[０-９]/g, function (d) { return String.fromCharCode(d.charCodeAt(0) - 0xFEE0); });
      save(L, st);
    }
  });

  view.addEventListener("change", function (e) {
    var t = e.target, L = current();
    if (!L || t.dataset.act !== "type") return;
    var st = load(L);
    qState(st, t.dataset.no).types[+t.dataset.ci] = t.value;
    save(L, st);
  });

  view.addEventListener("click", function (e) {
    var el = e.target.closest("[data-act]");
    if (el && /^goal-/.test(el.dataset.act) && goalClick(el)) return;
    if (el && el.dataset.act === "class-clear") { classFiles = []; classDetail = null; render(); return; }
    if (el && el.dataset.act === "class-sort") {
      var sc = el.dataset.col;
      classSort = classSort.col === sc ? { col: sc, desc: !classSort.desc } : { col: sc, desc: sc !== "name" };
      render(); return;
    }
    if (el && el.dataset.act === "class-student") { classDetail = el.dataset.name || null; render(); window.scrollTo(0, 0); return; }
    if (el && el.dataset.act === "lvsuggest-close") {
      try { localStorage.setItem("kokugo:v2:lvsuggest", ymd(new Date())); } catch (err) { /* 続ける */ }
      render(); return;
    }
    if (el && el.dataset.act === "lastweek-close") {
      try { localStorage.setItem("kokugo:v2:lastweekclosed", el.dataset.f); } catch (err) { /* 続ける */ }
      render(); return;
    }
    if (el && el.dataset.act === "class-csv") { var cr = route(); var clv = levelOf(cr.level); if (clv) downloadClassCsv(clv); return; }
    if (el && el.dataset.act === "showmean") {
      el.nextElementSibling.hidden = false;
      el.hidden = true;
      return;
    }
    if (el && el.dataset.act === "tts") {
      if (tts.on) ttsStop(); else ttsStart();
      el.textContent = tts.on ? "■ 読み上げを止める" : "▶ 本文を読み上げる";
      return;
    }
    if (el && el.dataset.act === "goline") { gotoLines(+el.dataset.s, +el.dataset.e); return; }
    if (el && el.dataset.act === "export") { exportRecords(); return; }
    if (el && /^(code-|class-code)/.test(el.dataset.act) && codeClick(el)) return;
    if (el && el.dataset.act === "range-dl") { rangeDownload(el); return; }
    if (el && el.dataset.act === "graph-print") {
      document.body.classList.add("printing-graphs");
      window.print();
      document.body.classList.remove("printing-graphs");
      return;
    }
    if (el && el.dataset.act === "chk-print") {
      var cb = view.querySelector(".chk-box"); if (cb) cb.open = true;
      document.body.classList.add("printing-chk");
      window.print();
      document.body.classList.remove("printing-chk");
      return;
    }
    if (el && el.dataset.act === "chk-fill") { chkFill = el.checked; var keepOpen = true; render(); var cb2 = view.querySelector(".chk-box"); if (cb2 && keepOpen) cb2.open = true; return; }
    if (el && el.dataset.act === "award-print") {
      var an = view.querySelector(".award-name"), anm = view.querySelector(".award-nm");
      if (an && anm) anm.textContent = an.value.trim() || "　　　　　　";
      document.body.classList.add("printing-award");
      window.print();
      document.body.classList.remove("printing-award");
      return;
    }
    if (el && el.dataset.act === "flow-start") {
      flowSet({ lv: el.dataset.lv, no: +el.dataset.no, i: 0, t0: Date.now(), rang: false });
      flowTick(); render();
      var fL = lessonOf(el.dataset.lv, +el.dataset.no); if (fL) location.hash = path(fL, flowStepKey(fL.plan[0].what));
      return;
    }
    if (el && el.dataset.act === "flow-stop") {
      flowSet(null); var fb = document.getElementById("flowbar"); if (fb) fb.remove(); document.body.classList.remove("has-flowbar"); render(); return;
    }
    if (el && el.dataset.act === "dg-toggle") {
      var dg = dayGoalGet(), dk = el.dataset.k, di = dg.g.indexOf(dk);
      if (di >= 0) dg.g.splice(di, 1);
      else if (dg.g.length >= 3) { toast("ゴールは3つまでにしよう"); return; }
      else dg.g.push(dk);
      dg.hana = false; dayGoalSet(dg); render(); return;
    }
    if (el && el.dataset.act === "char-print") {
      var cm = view.querySelector(".char-memo"); if (cm) cm.open = true;
      document.body.classList.add("printing-chars");
      window.print();
      document.body.classList.remove("printing-chars");
      return;
    }
    if (el && el.dataset.act === "how-print") {
      var hb = view.querySelector(".how-box"); if (hb) hb.open = true;
      document.body.classList.add("printing-how");
      window.print();
      document.body.classList.remove("printing-how");
      return;
    }
    if (el && el.dataset.act === "ol-q") {
      var olR = route(), olL = olR.page === "lesson" ? lessonOf(olR.level, olR.n) : null; if (olL) { olQ[key(olL)] = +el.dataset.i; render(); var ob = view.querySelector(".ol-box"); if (ob) ob.open = true; }
      return;
    }
    if (el && el.dataset.act === "ol-print") {
      var ob2 = view.querySelector(".ol-box"); if (ob2) ob2.open = true;
      document.body.classList.add("printing-ol");
      window.print();
      document.body.classList.remove("printing-ol");
      return;
    }
    if (el && el.dataset.act === "tl-copy") {
      var tt = el.dataset.text;
      var fb = function () { var ta = document.createElement("textarea"); ta.value = tt; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); } catch (e2) { /* 続ける */ } ta.remove(); toast("コピーしました"); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(tt).then(function () { toast("コピーしました"); }, fb); else fb();
      return;
    }
    if (el && el.dataset.act === "wq-next") { weekQShift++; render(); return; }
    if (el && el.dataset.act === "wq-print") {
      document.body.classList.add("printing-wq");
      window.print();
      document.body.classList.remove("printing-wq");
      return;
    }
    if (el && el.dataset.act === "ans-print") {
      document.body.classList.add("printing-ans");
      window.print();
      document.body.classList.remove("printing-ans");
      return;
    }
    if (el && el.dataset.act === "plan-print") {
      document.body.classList.add("printing-plan");
      window.print();
      document.body.classList.remove("printing-plan");
      return;
    }
    if (el && el.dataset.act === "mcard-print") {
      var mb = view.querySelector(".mcard-box"); if (mb) mb.open = true;
      document.body.classList.add("printing-card");
      window.print();
      document.body.classList.remove("printing-card");
      return;
    }
    if (el && el.dataset.act === "month-print") {
      document.body.classList.add("printing-month");
      window.print();
      document.body.classList.remove("printing-month");
      return;
    }
    if (el && el.dataset.act === "print") {
      // 学習の記録だけを印刷する（クラスの記録はA4横）
      var isClass = route().page === "class";
      document.body.classList.add("printing-record");
      if (isClass) document.body.classList.add("printing-class");
      window.print();
      document.body.classList.remove("printing-record", "printing-class");
      return;
    }
    var rr = route();
    if (el && rr.page === "words" && wordsClick(el)) return;
    if (el && rr.page === "bookmarks" && el.dataset.act === "bm-del") {
      var bl = allBookmarks(); bl.splice(+el.dataset.i, 1); saveBookmarks(bl); render(); return;
    }
    if (el && rr.page === "bookmarks" && el.dataset.act === "bm-open") {
      var bx = allBookmarks()[+el.dataset.i];
      if (bx) pendingJump = bx.line;
      return;   // リンクの移動はそのまま
    }
    if (el && rr.page === "cards" && cardsClick(el, rr)) return;
    if (el && rr.page === "quiz" && quizClick(el, rr)) return;
    if (el && rr.page === "drill" && drillClick(el, rr)) return;
    if (el && rr.page === "typedrill" && typeDrillClick(el, rr)) return;
    if (el && rr.page === "kinddrill" && kindDrillClick(el, rr)) return;
    if (el && rr.page === "write" && writeClick(el, rr)) return;
    if (el && rr.page === "profiles" && profileClick(el)) return;
    if (el && rr.page === "puzzle" && puzzleClick(el, rr)) return;
    if (el && rr.page === "conj" && conjClick(el, rr)) return;
    if (el && rr.page === "evgame" && evgClick(el, rr)) return;
    if (el && rr.page === "rephrase" && rpClick(el, rr)) return;
    if (el && (rr.page === "reason" || rr.page === "feel") && rsClick(el, rr)) return;
    if (el && rr.page === "pairs" && prClick(el, rr)) return;
    if (el && rr.page === "para" && paClick(el, rr)) return;
    if (el && rr.page === "teachers" && el.dataset.act === "goals-print") {
      var gd = document.querySelector(".goals-box details"); if (gd) gd.open = true;
      document.body.classList.add("printing-goals"); window.print(); document.body.classList.remove("printing-goals"); return;
    }
    if (el && rr.page === "teachers" && distClick(el, rr)) return;
    if (el && /^pmm-/.test(el.dataset.act || "") && pmMemoClick(el)) return;
    if (el && /^tg-/.test(el.dataset.act || "") && tgClick(el)) return;
    if (el && /^hl-/.test(el.dataset.act || "") && hlClick(el)) return;
    if (el && el.dataset.act === "seal-sign") {
      var sgs = sealSigns(), sd = el.dataset.d, sy = window.scrollY;
      if (sgs[sd]) delete sgs[sd]; else sgs[sd] = 1;
      try { localStorage.setItem("kokugo:v2:sealsign", JSON.stringify(sgs)); } catch (e) { /* 続ける */ }
      if (sgs[sd]) toast("✍ サインしました");
      render(); window.scrollTo(0, sy); return;
    }
    if (el && el.dataset.act === "seal-print") { document.body.classList.add("printing-seal"); window.print(); document.body.classList.remove("printing-seal"); return; }
    if (el && el.dataset.act === "clc-print") { document.body.classList.add("printing-clc"); window.print(); document.body.classList.remove("printing-clc"); return; }
    if (el && el.dataset.act === "wc-week") { wcWeek = Math.min(0, wcWeek + (+el.dataset.d)); var wcy = window.scrollY; render(); window.scrollTo(0, wcy); return; }
    if (el && el.dataset.act === "kf-print") { var kfd = view.querySelector(".kf-det"), kfo = kfd && kfd.open; if (kfd) kfd.open = true; document.body.classList.add("printing-kf"); window.print(); document.body.classList.remove("printing-kf"); if (kfd) kfd.open = kfo; return; }
    if (el && el.dataset.act === "mt-print") {
      var mtb = el.closest(".mt-box"), mth = mtb, mto = mtb && mtb.open;
      while (mth && mth.parentNode && mth.parentNode !== view) mth = mth.parentNode;
      if (mtb) { mtb.open = true; mtb.classList.add("mt-now"); } if (mth) mth.classList.add("mt-host");
      document.body.classList.add("printing-mt"); window.print(); document.body.classList.remove("printing-mt");
      if (mtb) { mtb.classList.remove("mt-now"); mtb.open = mto; } if (mth) mth.classList.remove("mt-host");
      return;
    }
    if (el && el.dataset.act === "wc-print") { document.body.classList.add("printing-wc"); window.print(); document.body.classList.remove("printing-wc"); return; }
    if (el && el.dataset.act === "ak-print") { var akd = view.querySelector(".ak-details"), ako = akd && akd.open; if (akd) akd.open = true; document.body.classList.add("printing-ak"); window.print(); document.body.classList.remove("printing-ak"); if (akd) akd.open = ako; return; }
    if (el && el.dataset.act === "rb-jump") { rbJump(el); return; }
    if (el && el.dataset.act === "prr-rate" && rr.page === "lesson") {
      var prrL = lessonOf(rr.level, rr.n); if (!prrL) return;
      var prr = preRates(), pk = key(prrL), py = window.scrollY;
      if (prr[pk] === el.dataset.r) delete prr[pk]; else prr[pk] = el.dataset.r;
      try { localStorage.setItem("kokugo:v2:premrate", JSON.stringify(prr)); } catch (e) { /* 続ける */ }
      render(); window.scrollTo(0, py); return;
    }
    if (el && /^pr-(save|skip)$/.test(el.dataset.act || "") && rr.page === "lesson") {
      var prL = lessonOf(rr.level, rr.n); if (!prL) return;
      if (el.dataset.act === "pr-skip") prSkip[key(prL)] = true;
      else {
        var prIn = view.querySelector(".pr-in"), prT = prIn ? prIn.value.trim() : "", pm = preMemos();
        if (!prT) { toast("どこに注意して読むか、ひとことメモしよう"); if (prIn) prIn.focus(); return; }
        pm[key(prL)] = { t: prT.slice(0, 60), d: ymd(new Date()) };
        try { localStorage.setItem("kokugo:v2:premem", JSON.stringify(pm)); } catch (e) { /* 続ける */ }
        toast("メモしました。本文で確かめながら読もう");
      }
      render(); return;
    }
    if (el && el.dataset.act === "rm-save" && rr.page === "lesson") { var rmL = lessonOf(rr.level, rr.n); if (rmL) { rmSave(rmL, +el.dataset.no); var ry = window.scrollY; render(); window.scrollTo(0, ry); } return; }
    if (el && /^(cal-diary|diary-)/.test(el.dataset.act || "") && diaryClick(el)) return;
    if (el && el.dataset.act === "dl-month") { dlMonth = el.dataset.m; var yy = window.scrollY; render(); window.scrollTo(0, yy); return; }
    if (el && el.dataset.act === "sr-print") {
      var srT = view.querySelector("textarea[data-cnote]"), srB = view.querySelector(".sr-sheet .sr-box");
      if (srT && srB) srB.textContent = srT.value;
      document.body.classList.add("printing-sr"); window.print(); document.body.classList.remove("printing-sr"); return; }
    if (el && el.dataset.act === "gb-week") { gbWeek = Math.min(0, gbWeek + (+el.dataset.d)); var gy = window.scrollY; render(); window.scrollTo(0, gy); return; }
    if (el && el.dataset.act === "gb-print") { document.body.classList.add("printing-gb"); window.print(); document.body.classList.remove("printing-gb"); return; }
    if (el && el.dataset.act === "ctd-print") { document.body.classList.add("printing-ctd"); window.print(); document.body.classList.remove("printing-ctd"); return; }
    if (el && el.dataset.act === "dl-print") { document.body.classList.add("printing-diary"); window.print(); document.body.classList.remove("printing-diary"); return; }
    if (el && rr.page === "oyako" && oyClick(el, rr)) return;
    if (el && rr.page === "revmemo" && rmlClick(el, rr)) return;
    if (el && rr.page === "exbook" && el.dataset.act === "exb-print") { render(); document.body.classList.add("printing-exb"); window.print(); document.body.classList.remove("printing-exb"); return; }
    if (el && rr.page === "trap" && trapClick(el, rr)) return;
    if (el && rr.page === "gyaku" && gyClick(el, rr)) return;
    if (el && rr.page === "saku" && skClick(el, rr)) return;
    if (el && rr.page === "pace" && paceClick(el, rr)) return;
    if (el && rr.page === "kcmp" && el.dataset.act === "kcmp-print") { document.body.classList.add("printing-kcmp"); window.print(); document.body.classList.remove("printing-kcmp"); return; }
    if (el && rr.page === "rewrite" && rwClick(el, rr)) return;
    if (el && rr.page === "titleq" && tqClick(el, rr)) return;
    if (el && rr.page === "split" && spClick(el, rr)) return;
    if (el && rr.page === "over" && ovClick(el, rr)) return;
    if (el && rr.page === "usage" && usageClick(el)) return;
    if (el && rr.page === "review") {
      var lvR = levelOf(rr.level), R = loadReview(lvR), M = mistakes(lvR);
      if (el.dataset.act === "rprint") {
        document.body.classList.add("printing-review");
        window.print();
        document.body.classList.remove("printing-review");
        return;
      }
      if (el.dataset.act === "rgrade") {
        markStudied();
        R.graded = R.graded || {};
        var ok = 0, n = 0;
        M.items.forEach(function (x) {
          if (R.done[x.id]) return;
          n++; R.graded[x.id] = true;
          if (isRight(x.it, R.ans[x.id])) ok++;
        });
        saveReview(lvR, R); render();
        logGrade({ lv: lvR.key, no: 0, k: "直し", ok: ok, n: n });
        toast(ok + " / " + n + " 問正解");
      } else if (el.dataset.act === "rclear") {
        M.items.forEach(function (x) {
          if (R.graded && R.graded[x.id]) {
            if (isRight(x.it, R.ans[x.id])) R.done[x.id] = true;
            delete R.graded[x.id];
          }
        });
        saveReview(lvR, R); render();
      }
      return;
    }
    var L = current();
    if (!el || !L) return;
    if (/^ondoku-/.test(el.dataset.act) && ondokuClick(el, L)) return;
    if (/^speed-/.test(el.dataset.act) && speedClick(el, L)) return;
    if (el.dataset.act === "furi-mood") { furiSave(L, "mood", el.dataset.v); render(); return; }
    if (el.dataset.act === "wa-sel") {
      var wi = view.querySelector('[data-wa="w"]');
      if (wordSel.w) { wi.value = wordSel.w; wi.dataset.line = wordSel.line || ""; } else toast("本文の言葉を指でなぞって選んでから押してください");
      return;
    }
    if (el.dataset.act === "wa-add") {
      var ww = view.querySelector('[data-wa="w"]'), wm = view.querySelector('[data-wa="mean"]');
      if (addWord(L, ww.value, wm.value, +ww.dataset.line || null)) { wordSel = { w: "", line: null }; render(); }
      return;
    }
    if (el.dataset.act === "bigprint") {
      document.body.classList.add("printing-big");
      window.print();
      document.body.classList.remove("printing-big");
      return;
    }
    if (el.dataset.act === "char-add") {
      var crows = loadChars(L);
      if (!crows.length) crows.push({ n: "", r: "主人公", a: "", b: "" });
      crows.push({ n: "", r: "", a: "", b: "" });
      saveChars(L, crows); render();
      var ni = view.querySelector('[data-char="' + (crows.length - 1) + '"][data-f="n"]'); if (ni) ni.focus();
      return;
    }
    if (el.dataset.act === "memo-check") {
      memoCheck = key(L);   // 書き直したあとにもう一度押すと、確かめ直す
      render();
      var sc = view.querySelector(".sum-check");
      if (sc) sc.scrollIntoView({ block: "nearest" });
      return;
    }
    if (el.dataset.act === "memo-print") {
      render();   // 入力した内容を印刷用の欄に反映するため描き直す
      document.body.classList.add("printing-memo");
      window.print();
      document.body.classList.remove("printing-memo");
      return;
    }
    var act = el.dataset.act, st = load(L), d = el.dataset, qs;
    var P = L.passage;

    if (act === "grade") {
      st[d.kind].graded = true;
      markStudied();
      logGrade({ lv: L.level, no: L.no, k: d.kind === "kanji" ? "漢字" : "語句", ok: testScore(L, st, d.kind), n: testItems(L[d.kind]).length });
      var tm = timers(), tk = timerId(L, d.kind);
      if (tm[tk] && tm[tk].start) { tm[tk] = { used: (Date.now() - tm[tk].start) / 1000 }; saveTimers(tm); }
      save(L, st);
      render();
      toast(testScore(L, st, d.kind) + " / " + testItems(L[d.kind]).length + " 点");
    } else if (act === "pickans") {
      st[d.kind].ans[+d.i] = d.v;
      save(L, st);
      el.parentNode.querySelectorAll("button").forEach(function (b) { b.classList.toggle("on", b === el); });
    } else if (act === "timer-start" || act === "timer-stop") {
      var tm2 = timers();
      if (act === "timer-start") tm2[timerId(L, d.kind)] = { start: Date.now() }; else delete tm2[timerId(L, d.kind)];
      saveTimers(tm2); render();
    } else if (act === "wr-start") {
      var wk = key(L) + "|" + d.kind, prev = wrongRetry[wk];
      // 2回目以降は、前回まちがえた問題の答えだけ消す
      var keepAns = {};
      if (prev && prev.graded) wrongItems(L, st, d.kind).forEach(function (x) { if (isRight(x.it, prev.ans[x.i])) keepAns[x.i] = prev.ans[x.i]; });
      wrongRetry[wk] = { on: true, ans: keepAns, graded: false };
      render();
      var first = view.querySelector('.wr-box input:not([disabled])'); if (first) first.focus();
    } else if (act === "wr-grade") {
      var wg = wrongRetry[key(L) + "|" + d.kind];
      if (wg) {
        view.querySelectorAll('.wr-box [data-act="wr-ans"]').forEach(function (inp) { wg.ans[+inp.dataset.i] = inp.value; });
        wg.graded = true;
        var wl = wrongItems(L, st, d.kind), wok = wl.filter(function (x) { return isRight(x.it, wg.ans[x.i]); }).length;
        markStudied();
        logGrade({ lv: L.level, no: 0, k: "直し", ok: wok, n: wl.length });
        render();
      }
    } else if (act === "say") {
      sayWord(d.t);
    } else if (act === "own-open") {
      var ownTa = view.querySelector('[data-own="' + d.no + '"]');
      if (ownTa && !ownTa.value.trim()) { toast("まず、自分のことばで答えを書いてみよう"); return; }
      saveOwn(L, +d.no, { t: ownTa ? ownTa.value.trim() : "", open: true });
      render();
    } else if (act === "part-hint") {
      var phid = key(L) + "|" + d.no;
      partHint[phid] = partHint[phid] === undefined ? 0 : partHint[phid] + 1;
      render();
    } else if (act === "ghint") {
      var hs = loadHints(L); hs[d.i] = 1;
      try { localStorage.setItem(hintKey(L), JSON.stringify(hs)); } catch (err) { /* 続ける */ }
      render();
      var inp = view.querySelector('[data-act="ans"][data-kind="goku"][data-i="' + d.i + '"]');
      if (inp) inp.focus();
    } else if (act === "retest") {
      delete wrongRetry[key(L) + "|" + d.kind];
      if (d.kind === "goku") { try { localStorage.removeItem(hintKey(L)); } catch (err) { /* 続ける */ } }
      var tm3 = timers(); delete tm3[timerId(L, d.kind)]; saveTimers(tm3);
      st[d.kind] = { ans: [], graded: false, over: {} };
      save(L, st); render();
    } else if (act === "over") {
      var o = st[d.kind].over;
      if (o[d.i]) delete o[d.i]; else o[d.i] = true;
      save(L, st); render();
    } else if (act === "line") {
      var r = route();
      if (r.step === "read") {
        if (window.getSelection && String(window.getSelection()).trim()) return;   // 言葉を選んでいるとき
        toggleBookmark(L, +d.no); el.classList.toggle("bm"); return;
      }
      if (r.step[0] !== "q") return;
      qs = qState(st, r.step.slice(1));
      if (qs.graded) return;
      var no = +d.no, i = qs.marks.indexOf(no);
      if (i >= 0) qs.marks.splice(i, 1); else qs.marks.push(no);
      save(L, st);
      el.classList.toggle("mark");
      var m = view.querySelector('[data-marks="' + r.step.slice(1) + '"]');
      if (m) m.textContent = marksText(qs.marks);
    } else if (act === "s1") {
      var Q = P.questions.filter(function (q) { return q.no === +d.no; })[0];
      qs = qState(st, d.no);
      var line = parseInt(qs.line, 10), lo = parseInt(qs.lo, 10), hi = parseInt(qs.hi, 10), n = P.lines.length;
      if (!(line >= Q.u[0] && line <= Q.u[1])) {
        qs.s1 = false; qs.s1msg = "傍線部" + CIRCLED[Q.no] + "の行番号をもう一度確かめよう。本文の上の数字は5行ごとです。";
      } else if (!((lo === Math.max(1, line - 10) && hi === Math.min(n, line + 10)) || (lo === Q.window[0] && hi === Q.window[1]))) {
        qs.s1 = false; qs.s1msg = "範囲は「傍線部の行 − 10」から「傍線部の行 + 10」まで。本文の最初（1行目）と最後（" + n + "行目）はこえないよ。";
      } else {
        qs.s1 = true;
      }
      save(L, st); render();
    } else if (act === "ev-check") {
      var hid = key(L) + "|" + d.no;
      hintLevel[hid] = Math.min(3, (hintLevel[hid] || 0) + (d.more || !hintLevel[hid] ? 1 : 0));
      render();
    } else if (act === "part") {
      qs = qState(st, d.no);
      var c = P.questions.filter(function (q) { return q.no === +d.no; })[0].choices[+d.ci];
      var pm = partMarks(qs, +d.ci, c.parts.length);
      pm[+d.pi] = (pm[+d.pi] + 1) % 3;
      qs.parts[+d.ci] = pm;
      save(L, st); render();
    } else if (act === "pick") {
      qState(st, d.no).pick = d.k;
      save(L, st); render();
    } else if (act === "ta-start" || act === "ta-stop") {
      var tall = taAll(), tprev = tall[key(L)] || {};
      if (act === "ta-start") tall[key(L)] = { start: Date.now(), limit: taLimit(L), best: tprev.best };
      else if (tprev.best) tall[key(L)] = { best: tprev.best }; else delete tall[key(L)];
      taSave(tall); render();
    } else if (act === "qgrade") {
      qs = qState(st, d.no);
      if (!qs.pick) return;
      qs.graded = true;
      qtimeStop(L, +d.no);
      taCheck(L, st);
      markStudied();
      var Qg = P.questions.filter(function (q) { return q.no === +d.no; })[0];
      logGrade({ lv: L.level, no: L.no, k: "長文", ok: qs.pick === Qg.answer ? 1 : 0, n: 1 });
      qkLogAdd(L, +d.no, qs.pick === Qg.answer);
      redoGraded(L, +d.no, qs.pick === Qg.answer);
      save(L, st); render();
      var Q2 = P.questions.filter(function (q) { return q.no === +d.no; })[0];
      toast(qs.pick === Q2.answer ? "正解！ 解説を読んで根拠を確かめよう" : "答えは " + Q2.answer + "。解説で×の部分を確かめよう");
    } else if (act === "qreset") {
      var oa = ownAll(); delete oa[key(L) + "|" + d.no]; try { localStorage.setItem("kokugo:v2:own", JSON.stringify(oa)); } catch (err) { /* 続ける */ }
      delete st.q[d.no];
      qtimeReset(L, d.no);
      save(L, st); render();
    } else if (act === "reset-chobun") {
      if (window.confirm(L.levelName + "　" + noLabel(L) + "の長文の答え・印・区切りを消して、問一から解き直しますか？（漢字・語句の結果はそのままです）")) {
        L.passage.questions.forEach(function (Q) { delete st.q[Q.no]; qtimeReset(L, Q.no); delete hintLevel[key(L) + "|" + Q.no]; });
        var tr = taAll(); if (tr[key(L)]) { tr[key(L)] = tr[key(L)].best ? { best: tr[key(L)].best } : undefined; if (!tr[key(L)]) delete tr[key(L)]; taSave(tr); }
        save(L, st);
        toast("長文をリセットしました。問一から解き直そう");
        location.hash = path(L, "q" + L.passage.questions[0].no);
      }
    } else if (act === "reset-lesson") {
      if (window.confirm(L.levelName + "　" + noLabel(L) + "の答えと結果をすべて消して、最初からやり直しますか？")) {
        save(L, blankState());
        location.hash = path(L, "cover");
      }
    }
  });

  // ------------------------------------------------------------ 長文の答えをキーで選ぶ（1〜4／ア〜エ）

  document.addEventListener("keydown", function (e) {
    var r = route();
    if ((r.page === "drill" || r.page === "kinddrill" || r.page === "usage") && /^[1-4]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      var db = view.querySelectorAll('[data-act="drill-pick"]:not([disabled]), [data-act="kd-pick"]:not([disabled]), [data-act="us-pick"]:not([disabled])')[+e.key - 1];
      if (db) { e.preventDefault(); db.click(); }
      return;
    }
    if (r.page === "quiz" && /^[1-4]$/.test(e.key)) {
      var qb = view.querySelectorAll('[data-act="quiz-pick"]:not([disabled])')[+e.key - 1];
      if (qb) { e.preventDefault(); qb.click(); }
      return;
    }
    if (r.page !== "lesson" || r.step[0] !== "q" || e.ctrlKey || e.metaKey || e.altKey) return;
    var t = e.target;
    if (t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return;   // 入力中は使わない
    var map = { "1": "ア", "2": "イ", "3": "ウ", "4": "エ", "ア": "ア", "イ": "イ", "ウ": "ウ", "エ": "エ" };
    var k = map[e.key];
    if (k) {
      var b = view.querySelector('[data-act="pick"][data-k="' + k + '"]:not([disabled])');
      if (b) { e.preventDefault(); b.click(); }
    } else if (e.key === "Enter") {
      var g = view.querySelector('[data-act="qgrade"]:not([disabled])');
      if (g && document.activeElement === document.body) { e.preventDefault(); g.click(); }
    }
  });

  // ------------------------------------------------------------ Enter で次の入力らんへ

  view.addEventListener("keydown", function (e) {
    var t = e.target;
    if ((e.key === "Enter" || e.key === " ") && t.matches && t.matches('[data-act="cal-diary"]')) { e.preventDefault(); diaryClick(t); return; }
    if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return;   // 日本語入力の確定の Enter は使わない
    if (!t.matches || !t.matches('input[data-act="ans"], input[data-act="rans"]')) return;
    e.preventDefault();
    var all = Array.prototype.slice.call(view.querySelectorAll('input[data-act="' + t.dataset.act + '"]:not([disabled])'));
    var i = all.indexOf(t);
    if (i >= 0 && i < all.length - 1) {
      all[i + 1].focus();
      all[i + 1].scrollIntoView({ block: "center", behavior: "smooth" });
    } else {
      var g = view.querySelector('[data-act="grade"], [data-act="rgrade"]');
      if (g) { g.focus(); g.scrollIntoView({ block: "center", behavior: "smooth" }); }
    }
  });

  // ------------------------------------------------------------ 文字の大きさ（小・中・大）

  var FS = [["s", "小"], ["m", "中"], ["l", "大"]];

  function applyFontSize(v) {
    var i = 1;
    FS.forEach(function (f, j) { if (f[0] === v) i = j; });
    document.documentElement.setAttribute("data-fs", FS[i][0]);
    var b = document.getElementById("fs-btn");
    if (b) b.querySelector("b").textContent = FS[i][1];
    return FS[i][0];
  }

  (function () {
    var v = "m";
    try { v = localStorage.getItem("kokugo:fontsize") || "m"; } catch (e) { /* 読めなくても「中」で続ける */ }
    applyFontSize(v);
    var b = document.getElementById("fs-btn");
    if (b) b.addEventListener("click", function () {
      var cur = document.documentElement.getAttribute("data-fs"), i = 0;
      FS.forEach(function (f, j) { if (f[0] === cur) i = j; });
      var next = applyFontSize(FS[(i + 1) % FS.length][0]);
      try { localStorage.setItem("kokugo:fontsize", next); } catch (e) { /* 保存できなくても続ける */ }
      toast("文字の大きさ：" + FS[(i + 1) % FS.length][1]);
    });
  })();

  window.addEventListener("hashchange", render);
  render();
})();
