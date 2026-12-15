// =========================================================
// 用語記述型（J）の問題づくりと採点（Ver.2 r4で追加）
//
// クイズ（index.html）と自習プリント（print.html）の両方から使います。
// 使うデータ：data/japan-data.js, data/world-data.js, data/exam-data.js, data/term-data.js
// exam.js の部品（出題範囲・特色・統計・地図の描画）をそのまま使います。
//
// 出題する8つの形
//   J1 地図を見て地名を書く            J5 気候に関する用語を書く
//   J2 説明文から都道府県名・国名を書く  J6 統計表から国名・都市名を書く
//   J3 地形の名称を書く（山脈・河川など） J7 文章中の空欄に用語を書く
//   J4 農業・工業・人口などの用語を書く  J8 首都・県庁所在地を選択肢なしで書く
//
// 採点：normalizeAnswer で表記をそろえてから、正答・別解の一覧と完全一致で比べる。
//   ・漢字とひらがな（読みをデータに持っている語）
//   ・全角と半角、空白の有無、中黒（・）やピリオドの有無
//   ・カタカナとひらがな
//   ・一般的な別表記（data/term-data.js の alts）
//   ・「県」「府」「都」「市」の省略（都道府県名・県庁所在地・都市名の問題だけ）
//   部分一致は使わないので、別の用語は正解にならない。
// =========================================================

// ---------- 表記をそろえる ----------
function normalizeAnswer(s) {
  let t = String(s || "").normalize("NFKC");
  t = t.replace(/[\s　]/g, "");
  t = t.replace(/[・･.．、。,，「」『』"'”“’‘]/g, "");
  t = t.toLowerCase();
  // カタカナ → ひらがな（長音「ー」はそのまま）
  t = t.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  return t;
}
// 「季節風（モンスーン）」のようにかっこつきで答えたときは、かっこの外と中も別々に見る
function answerCandidates(input) {
  const raw = String(input || "").normalize("NFKC");
  const out = [raw];
  const m = raw.match(/^(.*?)[(（](.*?)[)）](.*)$/);
  if (m) {
    out.push(m[1] + m[3]);
    out.push(m[2]);
  }
  return out.map(normalizeAnswer).filter((x) => x.length > 0);
}
function gradeTermAnswer(q, input) {
  const keys = new Set(q.acceptKeys);
  return answerCandidates(input).some((c) => keys.has(c));
}

// ---------- 正答・別解の一覧を作る ----------
function stripPrefSuffix(name) {
  return name === "北海道" ? name : name.replace(/(都|府|県)$/, "");
}
function stripPrefYomi(y) {
  return y === "ほっかいどう" ? y : y.replace(/(けん|ふ|と)$/, "");
}
function prefAccepts(p) {
  const y = JP_PREF_YOMI[p.id];
  return { show: [p.name], also: [stripPrefSuffix(p.name), y, stripPrefYomi(y)] };
}
function capitalAccepts(p) {
  const y = JP_CAPITAL_YOMI[p.id];
  const base = p.capital.replace(/(市|区)$/, "");
  const ybase = y.replace(/(し|く)$/, "");
  return { show: [p.capital, ...(JP_CAPITAL_ALTS[p.id] || [])], also: [base, y, ybase] };
}
function countryAccepts(c) {
  return { show: [c.name, ...(WORLD_NAME_ALTS[c.id] || [])], also: [] };
}
function worldCapitalAccepts(c) {
  return { show: [c.capital, ...(WORLD_CAPITAL_ALTS[c.id] || [])], also: [] };
}
function cityAccepts(city) {
  // 気候データの都市（すべて都道府県庁所在地か東京）。「市」をつけても正解
  const pref = JAPAN_PREFECTURES.find((p) => p.id === city.pref);
  const y = city.id === "tokyo" ? "とうきょう" : JP_CAPITAL_YOMI[city.pref].replace(/し$/, "");
  const also = [y];
  if (city.id !== "tokyo") also.push(city.city + "市", y + "し");
  else also.push("東京都", "とうきょうと");
  return { show: [city.city], also, prefName: pref ? pref.name : "" };
}
function termAccepts(t) {
  return { show: [t.term, ...(t.alts || [])], also: [t.yomi] };
}

// ---------- 用語記述の問題オブジェクト ----------
// texts：問題文・資料の文（答えがふくまれていないかを調べる対象）
// allowInMaterial：統計表の問題のように、答えが資料の中にあるのが当然の形では true
function finishTermQuestion(base, acc, opts) {
  const accepts = Array.from(new Set([...acc.show, ...acc.also].filter(Boolean)));
  const keys = Array.from(new Set(accepts.map(normalizeAnswer)));
  const q = Object.assign(
    {
      exam: true,
      term: true,
      pattern: "J",
      patternName: "用語記述",
      category: null,
      mapMode: null,
      mapHighlight: null,
      mapClickable: false,
      flagPrompt: null,
      isFlagChoices: false,
      itemIds: [], // 「まちがえた問題だけ復習」の記録には使わない
      choices: [],
      examChoices: [],
    },
    base
  );
  q.answer = acc.show[0];
  q.answerText = acc.show[0];
  q.altAnswers = acc.show.slice(1); // 教師用解答に「別解」として出す表記
  q.acceptKeys = keys;
  // 自動チェック：問題文や資料に、答え（2文字以上の表記）が出ていないこと
  const texts = [q.prompt, ...(termMaterialTexts(q.material) || [])];
  if (!(opts && opts.allowInMaterial)) {
    const hay = normalizeAnswer(texts.join("\n"));
    if (keys.some((k) => k.length >= 2 && hay.includes(k))) return null;
  } else {
    const hay = normalizeAnswer(q.prompt);
    if (keys.some((k) => k.length >= 2 && hay.includes(k))) return null;
  }
  return q;
}
function termMaterialTexts(m) {
  if (!m) return [];
  const out = [];
  if (m.cards) m.cards.forEach((c) => out.push(c.text));
  if (m.note) out.push(m.note);
  if (m.rows) m.rows.forEach((r) => out.push(r.join(" ")));
  if (m.title) out.push(m.title);
  if (typeof extMaterialTexts === "function") out.push(...extMaterialTexts(m));
  return out;
}
// その問題を解くときに目に入る文字（ほかの記述問題の答えのヒントになっていないかを調べる）
function visibleTextOf(q) {
  const parts = [q.prompt || ""];
  (q.examChoices || []).forEach((c) => parts.push(c.text));
  (q.choices || []).forEach((c) => parts.push(c.label || ""));
  (q.parts || []).forEach((p) => p.choices.forEach((c) => parts.push(c.text)));
  if (q.flagPrompt) parts.push("");
  parts.push(...termMaterialTexts(q.material));
  if (q.mapHighlight && !q.term) {
    // 基礎問題の地図（色つき）は文字ではないので対象外
  }
  return parts.join("\n");
}

// =========================================================
// J1 地図を見て地名を書く
// =========================================================
function genTermMapName(kind, scope) {
  const pool = inScopeList(kind, scope).filter((e) => kind === "jp" || !["sg", "ru"].includes(e.id));
  if (pool.length === 0) return null;
  const e = exPick(pool);
  const w = wordsFor(kind);
  const acc = kind === "jp" ? prefAccepts(e) : countryAccepts(e);
  return finishTermQuestion(
    {
      kind,
      sub: "地図を見て地名を書く",
      prompt: `地図中のAの${w.unit}名を書きなさい。`,
      material: { type: "map", mapMode: w.mapMode, labels: [{ letter: "A", id: e.id }] },
      explanation: `Aは${e.name}（${regionLabel(kind, e.region)}）。`,
      key: `J1:${kind}:${e.id}`,
      subjects: [e.id],
    },
    acc
  );
}

// =========================================================
// J2 説明文から都道府県名・国名を書く
// =========================================================
function genTermDescName(kind, scope) {
  const pool = factPool(kind, scope).filter((e) => factsOf(kind, e, { hideName: true }).length > 0);
  if (pool.length === 0) return null;
  const e = exPick(pool);
  const w = wordsFor(kind);
  const facts = exShuffle(factsOf(kind, e, { hideName: true })).slice(0, 2);
  const lines = facts.map((f) => `・${f.s}。`);
  // 特色が1つしかないときは、地方・地域を書きそえる（特色の文はその県・国だけに当てはまるので、1つでも答えは決まる）
  if (facts.length === 1) lines.unshift(`・${regionLabel(kind, e.region)}にある。`);
  const acc = kind === "jp" ? prefAccepts(e) : countryAccepts(e);
  return finishTermQuestion(
    {
      kind,
      sub: "説明文から地名を書く",
      prompt: `次の説明にあてはまる${w.unit}名を書きなさい。`,
      material: { type: "cards", cards: [{ label: "説明", text: lines.join("\n") }] },
      explanation: `${e.name}。${facts.map((f) => f.s).join("。")}。`,
      key: `J2:${kind}:${e.id}`,
      subjects: [e.id],
    },
    acc
  );
}

// =========================================================
// J3・J4・J5 用語を書く（data/term-data.js）
// =========================================================
const TERM_SUB = {
  地形: "地形の名称を書く",
  気候: "気候に関する用語を書く",
  "農業・漁業": "産業に関する用語を書く",
  "工業・資源・エネルギー": "産業に関する用語を書く",
  "人口・都市": "人口・都市に関する用語を書く",
  "交通・地図・地域調査": "地図・交通に関する用語を書く",
  世界の国と人々: "世界の人々に関する用語を書く",
};
function termsInScope(scope) {
  const jpOn = scope.categories.some((c) => c === "jpMap" || c === "jpRegion");
  const wdOn = scope.categories.includes("worldMap");
  return TERMS.filter((t) => {
    if (t.area === "jp" && !jpOn) return false;
    if (t.area === "world" && !wdOn) return false;
    const regs = t.area === "jp" ? scope.jpRegions : scope.worldRegions;
    if (!regs || regs.length === 0) return true; // 全国・全世界なら一般用語もふくめて出す
    return t.regions.some((r) => regs.includes(r)); // 地方・地域を選んだときは、その地方・地域の用語だけ
  });
}
function genTermDef(scope, cats) {
  const pool = termsInScope(scope).filter((t) => cats.includes(t.cat));
  if (pool.length === 0) return null;
  const t = exPick(pool);
  return finishTermQuestion(
    {
      kind: t.area,
      sub: TERM_SUB[t.cat],
      prompt: `${t.def}書きなさい。`,
      explanation: t.note || t.def.replace(/を何というか.*$/, "").replace(/(を)?まとめて何というか.*$/, "") + "。",
      key: `J3:${t.term}`,
      subjects: ["term:" + t.term],
      termCat: t.cat,
    },
    termAccepts(t)
  );
}

// =========================================================
// J6 統計表から国名・都市名を書く（資料は exam.js と同じ出典つき統計）
// =========================================================
function genTermStatName(kind, scope) {
  if (kind === "world") {
    const pool = statsInScope(scope);
    if (pool.length < 3) return null;
    const list = exSample(pool, Math.min(4, pool.length));
    const asks = [
      { label: "人口密度が最も高い", f: (id) => density(id), desc: true },
      { label: "人口が最も多い", f: (id) => WORLD_STATS[id].pop, desc: true },
      { label: "面積が最も小さい", f: (id) => WORLD_STATS[id].area, desc: false },
    ];
    const a = exPick(asks);
    const sorted = list.slice().sort((x, y) => (a.desc ? a.f(y.id) - a.f(x.id) : a.f(x.id) - a.f(y.id)));
    if (a.f(sorted[0].id) === a.f(sorted[1].id)) return null;
    const ans = sorted[0];
    const headers = ["国", "面積（万km²）", "人口（万人）", "人口密度（人/km²）"];
    const rows = list.map((c) => [c.name, areaMan(WORLD_STATS[c.id].area).toFixed(1), fmtNum(man(WORLD_STATS[c.id].pop)), fmtNum(density(c.id))]);
    return finishTermQuestion(
      {
        kind,
        sub: "統計表から国名を書く",
        prompt: `次の表の国のうち、${a.label}国はどこか。国名を書きなさい。`,
        material: { type: "table", headers, rows, source: `${STAT_SOURCES.sekai}より作成。面積・人口は四捨五入、人口密度は表の数値から計算。` },
        explanation: `表を比べると、${a.label}のは${ans.name}。`,
        key: `J6:world:${a.label}:${list.map((c) => c.id).sort().join(",")}`,
        subjects: list.map((c) => "stat:" + c.id),
      },
      countryAccepts(ans),
      { allowInMaterial: true }
    );
  }
  const pool = climateInScope(scope);
  if (pool.length < 2) return null;
  const cities = exSample(pool, Math.min(4, pool.length));
  const asks = [
    { label: "年降水量が最も多い", f: (c) => c.annualPrec },
    { label: "1月の平均気温が最も低い", f: (c) => -c.temp[0] },
    { label: "8月の平均気温が最も高い", f: (c) => c.temp[7] },
  ];
  const a = exPick(asks);
  const sorted = cities.slice().sort((x, y) => a.f(y) - a.f(x));
  if (a.f(sorted[0]) === a.f(sorted[1])) return null;
  const ans = sorted[0];
  const headers = ["都市", "1月の平均気温（℃）", "8月の平均気温（℃）", "年降水量（mm）"];
  const rows = cities.map((c) => [c.city, c.temp[0].toFixed(1), c.temp[7].toFixed(1), fmtDec1(c.annualPrec)]);
  return finishTermQuestion(
    {
      kind,
      sub: "統計表から都市名を書く",
      prompt: `次の表の都市のうち、${a.label}都市はどこか。都市名を書きなさい。`,
      material: { type: "table", headers, rows, source: STAT_SOURCES.jma },
      explanation: `表を比べると、${a.label}のは${ans.city}。`,
      key: `J6:jp:${a.label}:${cities.map((c) => c.id).sort().join(",")}`,
      subjects: cities.map((c) => "clim:" + c.id),
    },
    cityAccepts(ans),
    { allowInMaterial: true }
  );
}

// =========================================================
// J7 文章中の空欄に用語を書く
// =========================================================
function genTermBlank(scope) {
  const pool = termsInScope(scope).filter((t) => t.blank);
  if (pool.length === 0) return null;
  const t = exPick(pool);
  return finishTermQuestion(
    {
      kind: t.area,
      sub: "空欄に用語を書く",
      prompt: "次の文の（　　）にあてはまる語句を書きなさい。",
      material: { type: "cards", cards: [{ label: "文", text: t.blank }] },
      explanation: t.note || t.def.replace(/を何というか.*$/, "") + "。",
      key: `J7:${t.term}`,
      subjects: ["term:" + t.term],
    },
    termAccepts(t)
  );
}

// =========================================================
// J8 首都・県庁所在地を選択肢なしで書く
// =========================================================
// インドネシアは首都移転中、南アフリカは首都が3つあるため、選択肢なしでは出さない
const WORLD_CAPITAL_TERM_EXCLUDE = ["id", "za", "sg"];
// 「北海道の道庁所在地」「京都府の府庁所在地」のように、その都道府県に合った言い方にする
function capWord(kind, e) {
  if (kind !== "jp") return "首都";
  const last = e.name.slice(-1);
  return { 都: "都庁所在地", 道: "道庁所在地", 府: "府庁所在地" }[last] || "県庁所在地";
}
function genTermCapital(kind, scope) {
  const pool = inScopeList(kind, scope).filter(
    (e) => !capitalObvious(kind, e) && (kind === "jp" || !WORLD_CAPITAL_TERM_EXCLUDE.includes(e.id))
  );
  if (pool.length === 0) return null;
  const e = exPick(pool);
  const w = wordsFor(kind);
  const acc = kind === "jp" ? capitalAccepts(e) : worldCapitalAccepts(e);
  return finishTermQuestion(
    {
      kind,
      sub: kind === "jp" ? "県庁所在地を書く" : "首都を書く",
      prompt: `${e.name}の${capWord(kind, e)}を書きなさい。`,
      explanation: `${e.name}の${capWord(kind, e)}は${e.capital}。`,
      key: `J8:${kind}:${e.id}`,
      subjects: [e.id],
    },
    acc
  );
}

// =========================================================
// パターン一覧
//   use: どの出題形式で使うか（basic＝基礎確認型、exam＝高校入試型）。混合型は両方。
//   anyOf: どの出題範囲チェックが入っていれば出してよいか
// =========================================================
const TERM_PATTERNS = [
  { id: "jpTermMap", sub: "J1", kind: "jp", use: ["basic"], anyOf: ["jpMap"], fn: (s) => genTermMapName("jp", s) },
  { id: "wdTermMap", sub: "J1", kind: "world", use: ["basic"], anyOf: ["worldMap"], fn: (s) => genTermMapName("world", s) },
  { id: "jpTermDesc", sub: "J2", kind: "jp", use: ["basic", "exam"], anyOf: ["jpMap", "jpCapital", "jpRegion"], fn: (s) => genTermDescName("jp", s) },
  { id: "wdTermDesc", sub: "J2", kind: "world", use: ["basic", "exam"], anyOf: ["worldMap", "worldCapital", "worldFlag"], fn: (s) => genTermDescName("world", s) },
  { id: "termLand", sub: "J3", kind: "any", use: ["basic", "exam"], anyOf: ["jpMap", "jpRegion", "worldMap"], fn: (s) => genTermDef(s, ["地形"]) },
  {
    id: "termIndustry", sub: "J4", kind: "any", use: ["basic", "exam"], anyOf: ["jpMap", "jpRegion", "worldMap"],
    fn: (s) => genTermDef(s, ["農業・漁業", "工業・資源・エネルギー", "人口・都市", "交通・地図・地域調査", "世界の国と人々"]),
  },
  { id: "termClimate", sub: "J5", kind: "any", use: ["basic", "exam"], anyOf: ["jpMap", "jpRegion", "worldMap"], fn: (s) => genTermDef(s, ["気候"]) },
  { id: "jpTermStat", sub: "J6", kind: "jp", use: ["exam"], anyOf: ["jpMap", "jpRegion"], fn: (s) => genTermStatName("jp", s) },
  { id: "wdTermStat", sub: "J6", kind: "world", use: ["exam"], anyOf: ["worldMap"], fn: (s) => genTermStatName("world", s) },
  { id: "termBlank", sub: "J7", kind: "any", use: ["exam"], anyOf: ["jpMap", "jpRegion", "worldMap"], fn: genTermBlank },
  { id: "jpTermCap", sub: "J8", kind: "jp", use: ["basic"], anyOf: ["jpCapital"], fn: (s) => genTermCapital("jp", s) },
  { id: "wdTermCap", sub: "J8", kind: "world", use: ["basic"], anyOf: ["worldCapital"], fn: (s) => genTermCapital("world", s) },
];

// format: "basic" / "exam" / "mix"
function termPatternsFor(scope, format) {
  return TERM_PATTERNS.filter(
    (p) => p.anyOf.some((c) => scope.categories.includes(c)) && (format === "mix" || p.use.includes(format))
  );
}
function termPossiblePatterns(scope, format) {
  return termPatternsFor(scope, format).filter((p) => {
    for (let i = 0; i < 25; i++) if (p.fn(scope)) return true;
    return false;
  });
}

// 1問つくる。
//   usedKeys：同じ問題をくり返さない
//   avoidSubjects：同じ県・国・用語を主役にしない（できるだけ）
//   exposedText：ほかの問題で目に入る文字。答えがそこに出ていたら使わない（ヒントになるため。必ず守る）
function generateTermQuestion(scope, format, possible, usedKeys, avoidSubjects, exposedText, counts) {
  const pats = possible || termPossiblePatterns(scope, format);
  if (pats.length === 0) return null;
  const hay = exposedText ? normalizeAnswer(exposedText) : "";
  for (let attempt = 0; attempt < 80; attempt++) {
    let pat;
    if (counts) {
      const min = Math.min(...pats.map((p) => counts[p.id] || 0));
      pat = exPick(pats.filter((p) => (counts[p.id] || 0) === min || attempt > 30));
    } else pat = exPick(pats);
    const q = pat.fn(scope);
    if (!q) continue;
    if (usedKeys && usedKeys.has(q.key) && attempt < 70) continue;
    if (avoidSubjects && (q.subjects || []).some((x) => avoidSubjects.has(x)) && attempt < 50) continue;
    if (hay && q.acceptKeys.some((k) => k.length >= 2 && hay.includes(k))) continue;
    q.patternId = pat.id;
    q.category = pat.anyOf.find((c) => scope.categories.includes(c)) || pat.anyOf[0];
    q.facts = [];
    return q;
  }
  return null;
}
