// =========================================================
// 試作：入試型の追加（exam.js のあとに読み込む）
//
// E-2．地図と統計表の照合（既存の E「統計表」の変形）
//   地図の地点（A〜D）と、条件に合う表の行（ア〜エ）を別々に答える。
//   ・日本：地方をモデルにした「架空の」略地図と表（数値も架空）
//   ・世界：実在の国の地図と、総務省統計局『世界の統計2025』の数値
//   表の行には地名を書かない。表で条件に合う行を見つけ、その行の手がかり（位置・首都）を
//   地図と照らし合わせないと、地図の記号は答えられない。
//
// I-2．前後の変化の説明（既存の I「短文記述」の変形）
//   架空の町の前後の略図・表から、「何を変えたか」と「何がどう変わったか」を答える。
//   ・選択問題として出すとき：(1)(2)をそれぞれ選ぶ
//   ・記述として出すとき：表記の完全一致では採点せず、採点のポイント2つと解答例で自己採点
//
// どちらも data/exam-scenario-data.js を使う。
// =========================================================

const PART2_LETTERS = ["カ", "キ", "ク", "ケ"];

function exRandIn(lo, hi, step, dec) {
  const s = step || 1;
  const n = Math.floor((hi - lo) / s);
  const v = lo + exRandInt(n + 1) * s;
  return dec ? Math.round(v * 10 ** dec) / 10 ** dec : v;
}
function exRandFloat(lo, hi, dec) {
  const v = lo + Math.random() * (hi - lo);
  const p = 10 ** (dec || 0);
  return Math.round(v * p) / p;
}
function fmtVal(v, dec) {
  return dec ? v.toLocaleString("ja-JP", { minimumFractionDigits: dec, maximumFractionDigits: dec }) : fmtNum(v);
}

// 2つに分けて答える問題の組み立て。parts の各 choices は [{letter, text, correct}]（letterOnly＝記号だけ）
function finishTwoPart(base, parts) {
  for (const p of parts) {
    const n = p.choices.filter((c) => c.correct).length;
    const texts = p.choices.map((c) => c.text);
    if (n !== 1 || new Set(texts).size !== texts.length) return null;
  }
  const q = Object.assign(
    {
      exam: true,
      twoPart: true,
      category: null,
      mapMode: null,
      mapHighlight: null,
      mapClickable: false,
      targetId: null,
      flagPrompt: null,
      isFlagChoices: false,
      itemIds: [],
      examChoices: [],
    },
    base
  );
  q.parts = parts;
  const ans = parts.map((p) => p.choices.find((c) => c.correct).letter);
  q.answerLetter = parts.map((p, i) => `(${i + 1}) ${ans[i]}`).join("　");
  q.answerText = parts.map((p, i) => `(${i + 1}) ${ans[i]}${p.letterOnly ? "" : "（" + p.choices.find((c) => c.correct).text + "）"}`).join("　");
  return q;
}

// =========================================================
// E-2（日本）：架空の略地図と表
// =========================================================
const FICT_CATS = ["coastA", "coastB", "basin", "mountain"];
function fictCatName(cat, cfg) {
  const dirA = cfg.orient === "ew" ? "西側" : "北側";
  const dirB = cfg.orient === "ew" ? "東側" : "南側";
  return { coastA: `${dirA}の海岸（${cfg.seaA}側）`, coastB: `${dirB}の海岸（${cfg.seaB}側）`, basin: "内陸の盆地", mountain: "山間部" }[cat];
}
function fictRegionsInScope(scope) {
  const regs = new Set(jpInScope(scope).map((p) => p.region));
  return Object.keys(FICT_MAP_REGIONS).filter((r) => regs.has(r));
}
function fictTopicValues(topic, cfg) {
  const vals = {};
  FICT_CATS.forEach((cat) => {
    const [lo, hi] = topic.range[cat];
    const sh = topic.temp ? cfg.tempShift : 0;
    vals[cat] = exRandFloat(lo + sh, hi + sh, topic.dec);
  });
  return vals;
}

function genFictMapTable(scope) {
  if (!scopeHas(scope, ["jpMap", "jpRegion"])) return null;
  // 県を個別に選んだプリント（地方まるごとではない）では、架空の地域の問題は出さない
  if (scope.jpItemIds) return null;
  const regs = fictRegionsInScope(scope);
  if (regs.length === 0) return null;
  const region = exPick(regs);
  const cfg = FICT_MAP_REGIONS[region];
  const topics = FICT_MAP_TOPICS.filter((t) => !t.snowOnly || cfg.snowy);
  const [tA, tB] = exSample(topics, 2);
  const vA = fictTopicValues(tA, cfg);
  const vB = fictTopicValues(tB, cfg);
  // 表の行（ア〜エ）と地図の記号（A〜D）は、別々にならべかえる
  const rowCats = exShuffle(FICT_CATS);
  const mapCats = exShuffle(FICT_CATS);
  const rowOf = (cat) => EXAM_LETTERS[rowCats.indexOf(cat)];
  const mapOf = (cat) => MAP_LETTERS[mapCats.indexOf(cat)];
  const distinct = (v) => new Set(FICT_CATS.map((c) => v[c])).size === 4;
  if (!distinct(vA) || !distinct(vB)) return null;

  // 条件を1つ決める（答えの行が1つに決まるものだけ）
  const conds = [];
  const sortBy = (v, desc) => FICT_CATS.slice().sort((a, b) => (desc ? v[b] - v[a] : v[a] - v[b]));
  const gapOK = (v, order, topic) => Math.abs(v[order[0]] - v[order[1]]) >= (topic.dec ? 0.5 : Math.max(2, Math.abs(v[order[0]]) * 0.06));
  [
    [tA, vA],
    [tB, vB],
  ].forEach(([t, v]) => {
    const hi = sortBy(v, true);
    if (gapOK(v, hi, t)) conds.push({ text: `${t.label.replace(/（.*）$/, "")}が最も${t.more}地点`, cat: hi[0], why: `${t.label.replace(/（.*）$/, "")}が最も${t.more}のは${rowOf(hi[0])}` });
    const lo = sortBy(v, false);
    if (gapOK(v, lo, t)) conds.push({ text: `${t.label.replace(/（.*）$/, "")}が最も${t.less}地点`, cat: lo[0], why: `${t.label.replace(/（.*）$/, "")}が最も${t.less}のは${rowOf(lo[0])}` });
  });
  // 海に面した2地点のうち、どちらが多いか（表の「位置」の列を読む必要がある）
  [
    [tA, vA],
    [tB, vB],
  ].forEach(([t, v]) => {
    if (Math.abs(v.coastA - v.coastB) >= (t.dec ? 0.5 : 2)) {
      const win = v.coastA > v.coastB ? "coastA" : "coastB";
      conds.push({
        text: `海に面した2つの地点のうち、${t.label.replace(/（.*）$/, "")}が${t.more}方の地点`,
        cat: win,
        why: `海に面しているのは${rowOf("coastA")}と${rowOf("coastB")}で、${t.label.replace(/（.*）$/, "")}が${t.more}のは${rowOf(win)}`,
      });
    }
  });
  // 2つの条件を組み合わせる（Aがしきい値以上の地点のうち、Bが最も多い／少ない）
  const thrPool = sortBy(vA, true);
  const thrIdx = 1 + exRandInt(2); // 上位2〜3地点がしきい値以上
  let thrVal = vA[thrPool[thrIdx]];
  // しきい値は、答えの組み合わせが変わらない範囲で切りのよい数にする
  const nextVal = vA[thrPool[thrIdx + 1]];
  for (const st of tA.dec ? [1, 0.5] : [1000, 500, 100, 50, 10, 5]) {
    const nice = Math.floor(thrVal / st) * st;
    if (nice > nextVal && nice <= thrVal) {
      thrVal = Math.round(nice * 10) / 10;
      break;
    }
  }
  const above = thrPool.slice(0, thrIdx + 1);
  const thrText = fmtVal(thrVal, tA.dec);
  const unitA = (tA.label.match(/（(.*)）$/) || [])[1] || "";
  const pickBy = Math.random() < 0.5;
  const sub = above.slice().sort((a, b) => (pickBy ? vB[b] - vB[a] : vB[a] - vB[b]));
  if (above.length >= 2 && vA[thrPool[thrIdx + 1]] < thrVal && vB[sub[0]] !== vB[sub[1]]) {
    const bName = tB.label.replace(/（.*）$/, "");
    conds.push({
      text: `${tA.label.replace(/（.*）$/, "")}が${thrText}${unitA}以上の地点のうち、${bName}が最も${pickBy ? tB.more : tB.less}地点`,
      cat: sub[0],
      why: `${thrText}${unitA}以上は${above.map(rowOf).join("・")}で、そのうち${bName}が最も${pickBy ? tB.more : tB.less}のは${rowOf(sub[0])}`,
      combo: true,
    });
  }
  if (conds.length === 0) return null;
  // 2つの条件の組み合わせを、少し優先する
  const cond = exPick(conds.filter((c) => c.combo).length && Math.random() < 0.4 ? conds.filter((c) => c.combo) : conds);

  const headers = ["", "地点の位置", tA.label, tB.label];
  const rows = rowCats.map((cat, i) => [EXAM_LETTERS[i], fictCatName(cat, cfg), fmtVal(vA[cat], tA.dec), fmtVal(vB[cat], tB.dec)]);
  const ansRow = rowOf(cond.cat);
  const ansMap = mapOf(cond.cat);
  const material = {
    type: "mapTable",
    map: { type: "fictMap", orient: cfg.orient, seaA: cfg.seaA, seaB: cfg.seaB, points: mapCats.map((cat, i) => ({ letter: MAP_LETTERS[i], cat })), title: `${region}地方をモデルにした架空の地域の略地図` },
    table: { type: "table", headers, rows, title: "地点ア〜エの統計（架空）" },
    source: "架空の資料（実際の地域・数値ではありません）",
  };
  const explanation = `表で「${cond.text}」にあてはまるのは${ansRow}（${cond.why}）。${ansRow}の位置は「${fictCatName(cond.cat, cfg)}」なので、地図でその位置にある地点は${ansMap}。※地図・数値は架空のものです。`;
  return finishTwoPart(
    {
      kind: "jp",
      pattern: "E",
      patternName: "地図と統計表の照合",
      prompt: `次の略地図と表は、${region}地方をモデルにした架空の地域の4つの地点についてまとめたものである。${cond.text}を、(1)略地図中のA〜Dから、(2)表中のア〜エから、それぞれ一つずつ選びなさい。（地図・数値は架空）`,
      material,
      explanation,
      key: `E2:jp:${region}:${tA.id}:${tB.id}:${cond.cat}`,
      subjects: [`fict:map:${tA.id}`, `fict:map:${tB.id}`],
      topicId: `fictMap:${[tA.id, tB.id].sort().join("+")}`,
      materialId: `fictMap:${region}`,
    },
    [
      { label: "略地図中の記号", short: "地図", letterOnly: true, choices: MAP_LETTERS.map((l, i) => ({ letter: l, text: l, correct: mapCats[i] === cond.cat })) },
      { label: "表中の記号", short: "表", letterOnly: true, choices: EXAM_LETTERS.slice(0, 4).map((l, i) => ({ letter: l, text: l, correct: rowCats[i] === cond.cat })) },
    ]
  );
}

// =========================================================
// E-2（世界）：実在の国の地図と統計表（『世界の統計2025』）
// 表には国名を書かず、首都を書く。条件に合う行を表で見つけ、その首都の国を地図で探す。
// =========================================================
function genWorldMapTable(scope) {
  if (!scope.categories.includes("worldMap")) return null;
  const pool = statsInScope(scope).filter((c) => !WORLD_MAP_LABEL_EXCLUDE.includes(c.id) && c.capital);
  if (pool.length < 3) return null;
  // 地図を見やすくするため、できるだけ同じ地域の国を選ぶ
  const target0 = exPick(pool);
  const same = pool.filter((c) => c.region === target0.region && c.id !== target0.id);
  const others = pool.filter((c) => c.region !== target0.region);
  const list = [target0, ...exSample(same, Math.min(3, same.length))];
  if (list.length < 3) list.push(...exSample(others, 3 - list.length));
  if (list.length < 3) return null;
  const n = list.length;
  const S = (c) => WORLD_STATS[c.id];
  const metrics = [
    { key: "pop", name: "人口", more: "多い", less: "少ない", v: (c) => S(c).pop },
    { key: "area", name: "面積", more: "大きい", less: "小さい", v: (c) => S(c).area },
    { key: "den", name: "人口密度", more: "高い", less: "低い", v: (c) => density(c.id) },
  ];
  const conds = [];
  metrics.forEach((m) => {
    const sorted = list.slice().sort((a, b) => m.v(b) - m.v(a));
    if (m.v(sorted[0]) !== m.v(sorted[1])) conds.push({ text: `${m.name}が最も${m.more}国`, c: sorted[0] });
    if (m.v(sorted[n - 1]) !== m.v(sorted[n - 2])) conds.push({ text: `${m.name}が最も${m.less}国`, c: sorted[n - 1] });
  });
  // 2つの項目を組み合わせる：人口が上位2か国のうち、面積が小さい方
  const byPop = list.slice().sort((a, b) => S(b).pop - S(a).pop);
  if (S(byPop[1]).pop !== S(byPop[2] || byPop[1]).pop && S(byPop[0]).area !== S(byPop[1]).area) {
    const win = S(byPop[0]).area < S(byPop[1]).area ? byPop[0] : byPop[1];
    conds.push({ text: "人口が多い上位2か国のうち、面積が小さい方の国", c: win, combo: true });
  }
  if (conds.length === 0) return null;
  const cond = exPick(conds);
  const rowOrder = exShuffle(list);
  const mapOrder = exShuffle(list);
  const headers = ["", "首都", "面積（万km²）", "人口（万人）", "人口密度（人/km²）"];
  const rows = rowOrder.map((c, i) => [EXAM_LETTERS[i], c.capital, areaMan(S(c).area).toFixed(1), fmtNum(man(S(c).pop)), fmtNum(density(c.id))]);
  const ansRow = EXAM_LETTERS[rowOrder.indexOf(cond.c)];
  const ansMap = MAP_LETTERS[mapOrder.indexOf(cond.c)];
  const material = {
    type: "mapTable",
    map: { type: "map", mapMode: "world", labels: mapOrder.map((c, i) => ({ letter: MAP_LETTERS[i], id: c.id })) },
    table: { type: "table", headers, rows, title: "" },
    source: `${STAT_SOURCES.sekai}より作成。面積・人口は四捨五入、人口密度は表の数値から計算。`,
  };
  const explanation = `表で「${cond.text}」にあてはまるのは${ansRow}（首都：${cond.c.capital}）。${cond.c.capital}が首都の国は${cond.c.name}で、地図中の${ansMap}。（地図中の${mapOrder
    .map((c, i) => `${MAP_LETTERS[i]}は${c.name}`)
    .join("、")}）`;
  const letters = MAP_LETTERS.slice(0, n);
  return finishTwoPart(
    {
      kind: "world",
      pattern: "E",
      patternName: "地図と統計表の照合",
      prompt: `次の地図中の${letters[0]}〜${letters[n - 1]}は、表中のア〜${EXAM_LETTERS[n - 1]}のいずれかの国である。${cond.text}の位置を(1)地図中の${letters[0]}〜${letters[n - 1]}から、その国の統計を(2)表中のア〜${EXAM_LETTERS[n - 1]}から、それぞれ一つずつ選びなさい。`,
      material,
      explanation,
      key: `E2:world:${list.map((c) => c.id).sort().join(",")}:${cond.text}`,
      subjects: list.map((c) => "stat:" + c.id),
      topicId: `wdMap:${cond.c.id}`,
      materialId: `wdMap:${list.map((c) => c.id).sort().join(",")}`,
    },
    [
      { label: "地図中の記号", short: "地図", letterOnly: true, choices: letters.map((l, i) => ({ letter: l, text: l, correct: mapOrder[i] === cond.c })) },
      { label: "表中の記号", short: "表", letterOnly: true, choices: EXAM_LETTERS.slice(0, n).map((l, i) => ({ letter: l, text: l, correct: rowOrder[i] === cond.c })) },
    ]
  );
}

// =========================================================
// I-2．前後の変化の説明（架空の町）
// =========================================================
function changeScenariosInScope(scope) {
  if (!scopeHas(scope, ["jpMap", "jpRegion"])) return [];
  if (scope.jpItemIds) return [];
  const regs = new Set(jpInScope(scope).map((p) => p.region));
  if (regs.size === 0) return [];
  return CHANGE_SCENARIOS.filter((s) => s.regions.length === 0 || s.regions.some((r) => regs.has(r))).map((s) => ({
    s,
    regions: (s.regions.length ? s.regions : Array.from(regs)).filter((r) => regs.has(r)),
  }));
}
function fillNums(text, nums) {
  return text.replace(/\{(\w+)\}/g, (m, k) => (nums[k] !== undefined ? fmtNum(nums[k]) : m));
}

function buildChangeBase(scope) {
  const pool = changeScenariosInScope(scope);
  if (pool.length === 0) return null;
  const { s, regions } = exPick(pool);
  const region = exPick(regions);
  const nums = {};
  Object.entries(s.nums).forEach(([k, [lo, hi, st]]) => (nums[k] = exRandIn(lo, hi, st)));
  if (nums.t1 !== undefined && nums.t2 !== undefined) {
    if (nums.t1 <= nums.t2) return null;
    nums.d12 = nums.t1 - nums.t2;
  }
  const f = (t) => fillNums(t, nums);
  const material = {
    type: "beforeAfter",
    card: `【資料1】${s.card}`,
    before: s.before,
    after: s.after,
    beforeLabel: "【資料2】取組の前",
    afterLabel: "【資料3】取組の後",
    table: { type: "table", title: `【資料4】${s.table.title}`, headers: ["", "取組の前", "取組の後"], rows: s.table.rows.map((r) => r.map(f)) },
    source: "架空の資料（実際の地域・数値ではありません）",
  };
  return { s, region, nums, f, material };
}

// 選択問題として：(1)何を変えたか（ア〜エ）、(2)何がどう変わったか（カ〜ケ）
function genChangeChoice(scope) {
  const b = buildChangeBase(scope);
  if (!b) return null;
  const { s, region, f, material } = b;
  const otherActions = exSample(CHANGE_SCENARIOS.filter((x) => x.id !== s.id).map((x) => x.action), 3);
  const acts = exShuffle([{ text: s.action, correct: true }, ...otherActions.map((t) => ({ text: t, correct: false }))]);
  const effs = exShuffle([{ text: f(s.effect), correct: true }, ...s.wrongEffects.map((t) => ({ text: t, correct: false }))]);
  return finishTwoPart(
    {
      kind: "jp",
      pattern: "I",
      patternName: "前後の変化の読み取り",
      prompt: `資料1〜4は、${region}地方の架空の町の取組についてまとめたものである。(1)この町が何を変えたかを、ア〜エから、(2)その結果、何がどう変わったかを、カ〜ケから、それぞれ一つずつ選びなさい。（資料は架空）`,
      material,
      explanation: `(1)資料2と資料3をくらべると、「${s.action}」ことがわかる。(2)資料4から「${f(s.effect)}」ことが読み取れる。${s.notJudge.replace("ので採点しない", "")}`,
      key: `I2:${s.id}`,
      subjects: [`change:${s.id}`],
      topicId: `change:${s.id}`,
      materialId: `change:${s.id}`,
      changeId: s.id,
    },
    [
      { label: "何を変えたか", short: "(1)", choices: acts.map((c, i) => Object.assign({ letter: EXAM_LETTERS[i] }, c)) },
      { label: "何がどう変わったか", short: "(2)", choices: effs.map((c, i) => Object.assign({ letter: PART2_LETTERS[i] }, c)) },
    ]
  );
}

// 記述として：採点のポイント2つと解答例をつける（自動では採点しない）
function genChangeWrite(scope) {
  const b = buildChangeBase(scope);
  if (!b) return null;
  const { s, region, f, material } = b;
  return {
    exam: true,
    write: true,
    selfCheck: true,
    kind: "jp",
    pattern: "I",
    patternName: "前後の変化の説明（記述）",
    patternId: "jpChangeWrite",
    prompt: `資料1〜4は、${region}地方の架空の町の取組についてまとめたものである。この町が何を変えたかと、その結果、何がどう変わったかを、資料4の数値を使って簡潔に書きなさい。（資料は架空）`,
    material,
    model: `${s.action}ことで、${f(s.effect)}。`,
    points: [f(s.point1), f(s.point2)],
    point: `①${f(s.point1)}　②${f(s.point2)}　の2つが書けていれば正解、どちらか一方なら部分点。言い回しはちがってよい。${s.notJudge}`,
    explanation: `資料2と資料3で変わったところを見つけ、資料4で数値の変化を確かめる。`,
    key: `I2w:${s.id}`,
    subjects: [`change:${s.id}`],
    topicId: `change:${s.id}`,
    materialId: `change:${s.id}`,
    changeId: s.id,
  };
}

// 「選択問題のみ」以外では、記述の枠に前後の変化の記述も入れられるようにする（exam.js の genWrite を拡張）
let examAllowChangeWrite = true;
const genWriteBase = genWrite;
genWrite = function (scope) {
  const gens = [() => genWriteBase(scope)];
  if (examAllowChangeWrite && changeScenariosInScope(scope).length) gens.push(() => genChangeWrite(scope));
  for (const g of exShuffle(gens)) {
    for (let i = 0; i < 6; i++) {
      const q = g();
      if (q) return q;
    }
  }
  return null;
};

// パターン一覧に追加（既存の型の変形として、形式記号は E・I のまま）
EXAM_PATTERNS.push(
  { id: "jpMapTable", kind: "jp", code: "E", anyOf: ["jpMap", "jpRegion"], fn: genFictMapTable },
  { id: "wdMapTable", kind: "world", code: "E", anyOf: ["worldMap"], fn: genWorldMapTable },
  { id: "jpChange", kind: "jp", code: "I", anyOf: ["jpMap", "jpRegion"], fn: genChangeChoice }
);

// =========================================================
// 「つくりなおす」用：問題の〈型・題材・資料〉
// =========================================================
function examTopicOf(q) {
  if (q.topicId) return q.topicId;
  return (q.subjects || []).slice().sort().join(",") || q.key;
}
function examMaterialOf(q) {
  if (q.materialId) return q.materialId;
  const m = q.material;
  if (!m) return "none";
  return m.type + ":" + (q.key || "");
}
function examSigOf(q) {
  return `${q.patternId}|${examTopicOf(q)}|${examMaterialOf(q)}`;
}

// =========================================================
// 資料の描画（exam.js の renderExamMaterial から呼ぶ）
// =========================================================
function renderExtraMaterial(box, m) {
  if (m.type === "mapTable") {
    const wrap = document.createElement("div");
    wrap.className = "exam-maptable";
    const mapBox = document.createElement("div");
    mapBox.className = "exam-maptable-map";
    const svg = m.map.type === "fictMap" ? buildFictMap(m.map) : buildLabeledMap(m.map);
    if (svg) mapBox.appendChild(svg);
    else {
      const p = document.createElement("p");
      p.className = "map-error";
      p.textContent = "地図を読み込めませんでした。";
      mapBox.appendChild(p);
    }
    if (m.map.title) {
      const c = document.createElement("p");
      c.className = "exam-caption";
      c.textContent = m.map.title;
      mapBox.appendChild(c);
    }
    wrap.appendChild(mapBox);
    const tBox = document.createElement("div");
    tBox.className = "exam-maptable-table";
    if (m.table.title) {
      const c = document.createElement("p");
      c.className = "exam-caption";
      c.textContent = m.table.title;
      tBox.appendChild(c);
    }
    tBox.appendChild(buildTable(m.table));
    wrap.appendChild(tBox);
    box.appendChild(wrap);
    return true;
  }
  if (m.type === "beforeAfter") {
    const card = document.createElement("div");
    card.className = "exam-card";
    card.textContent = m.card;
    box.appendChild(card);
    const pair = document.createElement("div");
    pair.className = "exam-pair";
    [
      [m.beforeLabel, m.before],
      [m.afterLabel, m.after],
    ].forEach(([label, spec]) => {
      const fig = document.createElement("div");
      fig.className = "exam-pair-item";
      const c = document.createElement("p");
      c.className = "exam-caption";
      c.textContent = label;
      fig.appendChild(c);
      fig.appendChild(buildScheme(spec));
      pair.appendChild(fig);
    });
    box.appendChild(pair);
    const c = document.createElement("p");
    c.className = "exam-caption";
    c.textContent = m.table.title;
    box.appendChild(c);
    box.appendChild(buildTable(m.table));
    return true;
  }
  return false;
}

// 架空の略地図：海・山地・盆地と、地点 A〜D
function buildFictMap(m) {
  const ew = m.orient === "ew";
  const W = 320, H = 230;
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H + 22}`, class: "exam-scheme exam-fictmap", role: "img", "aria-label": m.title || "架空の略地図" });
  // 位置（ew：西＝A側の海、東＝B側の海、ns：北＝A側、南＝B側）
  const L = ew
    ? { seaA: [0, 0, 55, H], seaB: [265, 0, 55, H], land: [55, 0, 210, H], seaALabel: [27, 115], seaBLabel: [293, 115], vertical: true, spine: { x: 148, y0: 18, y1: 212, step: 24 }, basin: [212, 78, 30, 22], pts: { coastA: [68, 150], coastB: [252, 168], basin: [212, 78], mountain: [148, 128] } }
    : { seaA: [0, 0, W, 45], seaB: [0, 185, W, 45], land: [0, 45, W, 140], seaALabel: [160, 26], seaBLabel: [160, 211], vertical: false, spine: { y: 112, x0: 22, x1: 300, step: 28 }, basin: [238, 150, 36, 18], pts: { coastA: [82, 54], coastB: [140, 176], basin: [238, 150], mountain: [180, 112] } };
  svg.appendChild(svgEl("rect", { x: L.seaA[0], y: L.seaA[1], width: L.seaA[2], height: L.seaA[3], class: "sch-sea" }));
  svg.appendChild(svgEl("rect", { x: L.seaB[0], y: L.seaB[1], width: L.seaB[2], height: L.seaB[3], class: "sch-sea" }));
  svg.appendChild(svgEl("rect", { x: L.land[0], y: L.land[1], width: L.land[2], height: L.land[3], class: "sch-land" }));
  const seaText = (p, t) => {
    if (ew) svg.appendChild(svgEl("text", { x: p[0], y: p[1], class: "sch-sea-label", "text-anchor": "middle", "writing-mode": "tb" }, t));
    else svg.appendChild(svgEl("text", { x: p[0], y: p[1], class: "sch-sea-label", "text-anchor": "middle" }, t));
  };
  seaText(L.seaALabel, m.seaA);
  seaText(L.seaBLabel, m.seaB);
  // 山地（▲を並べる）
  if (L.vertical) {
    for (let y = L.spine.y0; y <= L.spine.y1; y += L.spine.step) {
      [-12, 12].forEach((dx) => svg.appendChild(svgEl("polygon", { points: `${L.spine.x + dx - 8},${y + 7} ${L.spine.x + dx},${y - 7} ${L.spine.x + dx + 8},${y + 7}`, class: "sch-mount" })));
    }
  } else {
    for (let x = L.spine.x0; x <= L.spine.x1; x += L.spine.step) {
      [-10, 10].forEach((dy) => svg.appendChild(svgEl("polygon", { points: `${x - 8},${L.spine.y + dy + 7} ${x},${L.spine.y + dy - 7} ${x + 8},${L.spine.y + dy + 7}`, class: "sch-mount" })));
    }
  }
  // 盆地（まわりを山に囲まれた平地）
  const [bx, by, brx, bry] = L.basin;
  for (let a = 0; a < 360; a += 40) {
    const r = (a * Math.PI) / 180;
    const x = bx + Math.cos(r) * (brx + 12), y = by + Math.sin(r) * (bry + 11);
    svg.appendChild(svgEl("polygon", { points: `${x - 6},${y + 5} ${x},${y - 6} ${x + 6},${y + 5}`, class: "sch-mount small" }));
  }
  svg.appendChild(svgEl("ellipse", { cx: bx, cy: by, rx: brx, ry: bry, class: "sch-basin" }));
  // 地点
  m.points.forEach((p) => {
    const [x, y] = L.pts[p.cat];
    svg.appendChild(svgEl("circle", { cx: x, cy: y, r: 4.5, class: "sch-point" }));
    svg.appendChild(svgEl("text", { x: x + 8, y: y - 6, class: "sch-letter" }, p.letter));
  });
  // 凡例
  const ly = H + 16; // 凡例は地図の下の外側に置く（海の名前と重ならないように）
  svg.appendChild(svgEl("rect", { x: 0, y: H, width: W, height: 22, class: "sch-legend-bg" }));
  svg.appendChild(svgEl("polygon", { points: `10,${ly} 16,${ly - 10} 22,${ly}`, class: "sch-mount" }));
  svg.appendChild(svgEl("text", { x: 26, y: ly - 1, class: "sch-legend" }, "山地"));
  svg.appendChild(svgEl("ellipse", { cx: 66, cy: ly - 5, rx: 9, ry: 5, class: "sch-basin" }));
  svg.appendChild(svgEl("text", { x: 78, y: ly - 1, class: "sch-legend" }, "盆地"));
  svg.appendChild(svgEl("circle", { cx: 116, cy: ly - 5, r: 3.5, class: "sch-point" }));
  svg.appendChild(svgEl("text", { x: 124, y: ly - 1, class: "sch-legend" }, "地点"));
  svg.appendChild(svgEl("text", { x: W - 6, y: ly - 1, class: "sch-legend", "text-anchor": "end" }, "（架空）"));
  return svg;
}

// 前後の略図（すべて架空）
function buildScheme(sp) {
  const W = 300, H = 170;
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "exam-scheme", role: "img" });
  svg.appendChild(svgEl("rect", { x: 0, y: 0, width: W, height: H, class: "sch-land" }));
  (sp.seas || []).forEach((r) => svg.appendChild(svgEl("rect", { x: r.x, y: r.y, width: r.w, height: r.h, class: "sch-sea" })));
  (sp.lands || []).forEach((r) => {
    svg.appendChild(svgEl("rect", { x: r.x, y: r.y, width: r.w, height: r.h, class: "sch-land" }));
    if (r.label) svg.appendChild(svgEl("text", { x: r.x + r.w / 2, y: r.y + r.h - 8, class: "sch-area-label", "text-anchor": "middle" }, r.label));
  });
  (sp.areas || []).forEach((r) => {
    svg.appendChild(svgEl("rect", { x: r.x, y: r.y, width: r.w, height: r.h, class: "sch-town" }));
    svg.appendChild(svgEl("text", { x: r.x + r.w / 2, y: r.y + 14, class: "sch-area-label", "text-anchor": "middle" }, r.label));
  });
  (sp.blocks || []).forEach((r) => {
    svg.appendChild(svgEl("rect", { x: r.x, y: r.y, width: r.w, height: r.h, class: "sch-block sch-" + r.kind }));
    const words = r.label.length > 6 && r.w < 80 ? [r.label.replace(/（.*/, ""), (r.label.match(/（.*）/) || [""])[0]] : [r.label];
    words.forEach((wd, i) => svg.appendChild(svgEl("text", { x: r.x + r.w / 2, y: r.y + r.h / 2 + i * 14 - (words.length - 1) * 7 + 4, class: "sch-block-label", "text-anchor": "middle" }, wd)));
  });
  if (sp.grid) {
    const g = sp.grid, x0 = 10, y0 = 10, w = 280, h = 140, gap = 4;
    const cw = (w - gap * (g.cols - 1)) / g.cols, ch = (h - gap * (g.rows - 1)) / g.rows;
    for (let r = 0; r < g.rows; r++)
      for (let c = 0; c < g.cols; c++) svg.appendChild(svgEl("rect", { x: x0 + c * (cw + gap), y: y0 + r * (ch + gap), width: cw, height: ch, class: "sch-field" }));
    svg.appendChild(svgEl("text", { x: W / 2, y: H - 5, class: "sch-legend", "text-anchor": "middle" }, `□＝${g.label}（田1枚）`));
  }
  (sp.mountains || []).forEach((mt) => {
    svg.appendChild(svgEl("polygon", { points: `${mt.x - mt.w / 2},${mt.y + 40} ${mt.x},${mt.y - 55} ${mt.x + mt.w / 2},${mt.y + 40}`, class: "sch-mount big" }));
    svg.appendChild(svgEl("text", { x: mt.x, y: mt.y + 30, class: "sch-area-label", "text-anchor": "middle" }, "山地"));
  });
  (sp.lines || []).forEach((ln) => {
    const pts = ln.pts.map((p) => p.join(",")).join(" ");
    svg.appendChild(svgEl("polyline", { points: pts, class: "sch-line sch-" + ln.kind }));
    if (ln.kind === "rail") svg.appendChild(svgEl("polyline", { points: pts, class: "sch-rail-inner" }));
    if (ln.label) {
      const mid = Math.floor((ln.pts.length - 1) / 2);
      const a = ln.pts[mid], b = ln.pts[mid + 1] || a;
      const x = ln.lx !== undefined ? ln.lx : (a[0] + b[0]) / 2, y = ln.ly !== undefined ? ln.ly + 7 : (a[1] + b[1]) / 2;
      svg.appendChild(svgEl("text", { x, y: y - 7, class: "sch-line-label" + (ln.kind === "new" ? " new" : ""), "text-anchor": "middle" }, ln.label));
    }
  });
  (sp.nodes || []).forEach((nd) => {
    if (nd.kind === "station") svg.appendChild(svgEl("rect", { x: nd.x - 6, y: nd.y - 6, width: 12, height: 12, class: "sch-node" }));
    else if (nd.kind === "pier" || nd.kind === "newpier") svg.appendChild(svgEl("rect", { x: nd.x - 5, y: nd.y - 14, width: 10, height: 28, class: "sch-node" + (nd.kind === "newpier" ? " new" : "") }));
    else svg.appendChild(svgEl("circle", { cx: nd.x, cy: nd.y, r: 6, class: "sch-node" }));
    // ラベルの位置：岸壁と下のほうの点は右に、右はしの点は右寄せ、左はしの点は左寄せで、枠からはみ出さないようにする
    const side = nd.kind === "pier" || nd.kind === "newpier" || nd.y > 140;
    let tx = side ? nd.x + 10 : nd.x;
    let anchor = side ? "start" : "middle";
    if (!side && nd.x > 230) { tx = nd.x + 8; anchor = "end"; }
    if (!side && nd.x < 60) { tx = nd.x - 8; anchor = "start"; }
    svg.appendChild(svgEl("text", { x: tx, y: side ? nd.y + 4 : nd.y + 20, class: "sch-node-label", "text-anchor": anchor }, nd.label));
  });
  return svg;
}

// 問題の中に見えている文字（用語記述のヒント検査に使う）
function extMaterialTexts(m) {
  const out = [];
  if (!m) return out;
  if (m.type === "mapTable") {
    if (m.map && m.map.title) out.push(m.map.title);
    (m.table.rows || []).forEach((r) => out.push(r.join(" ")));
    out.push((m.table.headers || []).join(" "));
  }
  if (m.type === "beforeAfter") {
    out.push(m.card);
    [m.before, m.after].forEach((sp) => {
      ["lands", "areas", "blocks", "nodes", "lines"].forEach((k) => (sp[k] || []).forEach((e) => e.label && out.push(e.label)));
    });
    (m.table.rows || []).forEach((r) => out.push(r.join(" ")));
    out.push(m.table.title || "");
  }
  return out;
}
