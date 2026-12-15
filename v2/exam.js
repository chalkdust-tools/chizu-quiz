// =========================================================
// 高校入試型の問題づくり（Ver.2で追加）
//
// クイズ（index.html）と自習プリント（print.html）の両方から使います。
// 使うデータ：data/japan-data.js, data/world-data.js, data/exam-data.js
//
// 1つの問題パターン＝1つの gen〜 関数です。どの関数も
//   ・出題範囲（scope）に入る県・国だけを「主役（答え）」にする
//   ・作れないときは null を返す（無理に別の範囲から作らない）
//   ・正答が1つだけになるよう、作ったあとで自動チェックする
// というルールで作っています。
//
// scope = {
//   categories: ["jpMap", ...],     // 出題範囲のチェック
//   jpRegions: [], worldRegions: [], // 地方・地域の絞り込み（空＝すべて）
//   jpItemIds: null, worldItemIds: null, // 県・国を個別に選んだとき（null＝指定なし）
// }
// =========================================================

const EXAM_LETTERS = ["ア", "イ", "ウ", "エ", "オ"];
const MAP_LETTERS = ["A", "B", "C", "D"];

// ---------- 小さな便利関数（app.js / print.js と名前がぶつからないよう ex をつける） ----------
function exRandInt(n) {
  return Math.floor(Math.random() * n);
}
function exPick(arr) {
  return arr[exRandInt(arr.length)];
}
function exShuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = exRandInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function exSample(arr, n) {
  return exShuffle(arr).slice(0, n);
}
function exStripArea(name) {
  return name.replace(/(都|道|府|県)$/, "");
}
function exStripCity(name) {
  return name.replace(/(市|区)$/, "");
}
function fmtNum(n) {
  return n.toLocaleString("ja-JP");
}
function fmtDec1(n) {
  return n.toLocaleString("ja-JP", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

// ---------- 出題範囲の扱い ----------
function scopeHas(scope, cats) {
  return cats.some((c) => scope.categories.includes(c));
}
function jpInScope(scope) {
  return JAPAN_PREFECTURES.filter(
    (p) =>
      (!scope.jpRegions || scope.jpRegions.length === 0 || scope.jpRegions.includes(p.region)) &&
      (!scope.jpItemIds || scope.jpItemIds.includes(p.id))
  );
}
function worldInScope(scope) {
  return WORLD_COUNTRIES.filter(
    (c) =>
      (!scope.worldRegions || scope.worldRegions.length === 0 || scope.worldRegions.includes(c.region)) &&
      (!scope.worldItemIds || scope.worldItemIds.includes(c.id))
  );
}

// 出題範囲がその種類（日本／世界）で地方・地域1つだけか。
// 1つだけなら「○○地方にある」は全員に当てはまり、ヒントや正誤の文として意味がない（自明）ため使わない。
function singleRegionScope(kind, scope) {
  const regs = kind === "jp" ? scope.jpRegions : scope.worldRegions;
  if (regs && regs.length === 1) return true;
  const list = inScopeList(kind, scope);
  return list.length > 0 && new Set(list.map((e) => e.region)).size === 1;
}

// 「県名・国名が文の中に出てしまう特色」は、ヒント問題では答えがばれるので使わない
function revealsName(entity, fact, kind) {
  const core = kind === "jp" ? exStripArea(entity.name) : entity.name;
  return fact.s.includes(core);
}
function factsOf(kind, entity, opts) {
  const table = kind === "jp" ? JP_PREF_FACTS : WORLD_COUNTRY_FACTS;
  const list = table[entity.id] || [];
  if (opts && opts.hideName) return list.filter((f) => !revealsName(entity, f, kind));
  return list;
}
function hasFacts(kind, entity) {
  return factsOf(kind, entity).length > 0;
}

// 種類ごとの言葉（日本／世界でちがう部分）
function wordsFor(kind) {
  return kind === "jp"
    ? { unit: "都道府県", capital: "都道府県庁所在地", capitalShort: "県庁所在地", region: "地方", sub: "県", mapMode: "japan" }
    : { unit: "国", capital: "首都", capitalShort: "首都", region: "地域", sub: "国", mapMode: "world" };
}
function regionLabel(kind, region) {
  return kind === "jp" ? `${region}地方` : region;
}
function capitalObvious(kind, e) {
  if (kind === "jp") return exStripArea(e.name) === exStripCity(e.capital);
  return e.name === e.capital || e.capital.includes(e.name) || e.name.includes(e.capital);
}
function poolAll(kind) {
  return kind === "jp" ? JAPAN_PREFECTURES : WORLD_COUNTRIES;
}
function inScopeList(kind, scope) {
  return kind === "jp" ? jpInScope(scope) : worldInScope(scope);
}
function regionsList(kind) {
  return kind === "jp" ? JAPAN_REGIONS : WORLD_REGIONS;
}
// 世界地理の入試型では日本・北朝鮮・台湾は扱わない（特色データもない）
function factPool(kind, scope) {
  return inScopeList(kind, scope).filter((e) => hasFacts(kind, e));
}
// 誤りの選択肢を作るための「借りてくる相手」。同じ地方・地域を優先する
function donorsFor(kind, target, n, exclude) {
  const ex = new Set([target.id, ...(exclude || [])]);
  const all = poolAll(kind).filter((e) => !ex.has(e.id) && hasFacts(kind, e));
  const same = all.filter((e) => e.region === target.region);
  const other = all.filter((e) => e.region !== target.region);
  return [...exSample(same, Math.min(n, same.length)), ...exSample(other, Math.max(0, n - same.length))].slice(0, n);
}

// ---------- 問題オブジェクトの組み立て ----------
// choices: [{ text, correct }]（並べかえ済みのものを渡す）。ア〜エの記号をつける。
function finishExamQuestion(base, choices) {
  const correctCount = choices.filter((c) => c.correct).length;
  const texts = choices.map((c) => c.text);
  if (correctCount !== 1 || new Set(texts).size !== texts.length) return null; // 正答が1つ・重複なしを保証
  const lettered = choices.map((c, i) => ({
    letter: base.choiceLetters ? base.choiceLetters[i] : EXAM_LETTERS[i],
    text: c.text,
    correct: c.correct,
  }));
  const correctIdx = lettered.findIndex((c) => c.correct);
  const q = Object.assign(
    {
      exam: true,
      category: null,
      mapMode: null,
      mapHighlight: null,
      mapClickable: false,
      targetId: null,
      flagPrompt: null,
      isFlagChoices: false,
      itemIds: [], // 「まちがえた問題だけ復習」の記録には使わない（基礎問題用の仕組みのため）
    },
    base
  );
  q.examChoices = lettered;
  // クイズ画面のボタン用（既存の renderChoices がそのまま使える形）
  q.choices = lettered.map((c) => ({ label: `${c.letter}　${c.text}`, correct: c.correct }));
  q.answerLetter = lettered[correctIdx].letter;
  q.answerText = `${lettered[correctIdx].letter}（${lettered[correctIdx].text}）`;
  return q;
}

// =========================================================
// A．組み合わせ選択
// =========================================================
function genCombo(kind, scope) {
  const w = wordsFor(kind);
  const useCapital = scope.categories.includes(kind === "jp" ? "jpCapital" : "worldCapital");
  const pool = factPool(kind, scope);
  if (pool.length === 0) return null;
  // 真ん中の列：県庁所在地（首都）。それがなければ地方・地域。ただし範囲が1つの地方・地域だけなら、
  // 全員が同じ地方・地域で自明なので、真ん中の列は使わず「名前 ― 特色」の組み合わせにする
  const noMid = !useCapital && singleRegionScope(kind, scope);
  const midLabel = useCapital ? w.capitalShort : w.region;
  const midOf = (e) => (useCapital ? e.capital : regionLabel(kind, e.region));

  const multi = pool.length >= 4;
  const target = exPick(pool);
  const subjects = multi ? [target, ...exSample(pool.filter((e) => e.id !== target.id), 3)] : [target, target, target, target];
  const rows = [];
  const notes = [];
  const usedText = new Set();
  for (let i = 0; i < subjects.length; i++) {
    const e = subjects[i];
    let made = null;
    for (let tries = 0; tries < 12 && !made; tries++) {
      const fact = exPick(factsOf(kind, e));
      let mid = midOf(e);
      let feat = fact.s;
      let note = "";
      if (i > 0) {
        // 1か所だけまちがえる（県庁所在地・首都／地方・地域　または　特色）
        if (!noMid && Math.random() < 0.5) {
          if (useCapital) {
            const donor = exPick(donorsFor(kind, e, 4));
            if (!donor || donor.capital === e.capital) continue;
            mid = donor.capital;
            note = `${e.name}の${w.capitalShort}は${e.capital}`;
          } else {
            mid = regionLabel(kind, exPick(regionsList(kind).filter((r) => r !== e.region)));
            note = `${e.name}は${regionLabel(kind, e.region)}`;
          }
        } else {
          const donor = exPick(donorsFor(kind, e, 4));
          if (!donor) continue;
          feat = exPick(factsOf(kind, donor)).s;
          note = `「${feat}」のは${donor.name}`;
        }
      }
      const text = noMid ? `${e.name} ― ${feat}` : `${e.name} ― ${mid} ― ${feat}`;
      const single = noMid ? feat : `${mid} ― ${feat}`;
      const show = multi ? text : single;
      if (usedText.has(show)) continue;
      usedText.add(show);
      made = { text, single, correct: i === 0 };
      if (note) notes.push(note);
    }
    if (!made) return null;
    rows.push(made);
  }
  if (rows.length !== 4) return null;
  const choices = exShuffle(rows).map((r) => ({ text: multi ? r.text : r.single, correct: r.correct }));
  const prompt = noMid
    ? multi
      ? `次のア〜エは、${w.unit}名とその${w.sub}の特色を組み合わせたものである。組み合わせとして正しいものを、ア〜エから一つ選びなさい。`
      : `${target.name}の特色として正しいものを、次のア〜エから一つ選びなさい。`
    : multi
    ? `次のア〜エは、${w.unit}名・${midLabel}・その${w.sub}の特色を組み合わせたものである。組み合わせとして正しいものを、ア〜エから一つ選びなさい。`
    : `${target.name}の${midLabel}と特色の組み合わせとして正しいものを、次のア〜エから一つ選びなさい。`;
  const right = rows[0];
  const explanation = `正しいのは「${multi ? right.text : right.single}」。ほかの選択肢は、${notes.join("、")}。`;
  return finishExamQuestion(
    { kind, pattern: "A", patternName: "組み合わせ選択", prompt, explanation, key: `A:${kind}:${target.id}`, subjects: Array.from(new Set(subjects.map((s) => s.id))) },
    choices
  );
}

// =========================================================
// B．正誤判定
// =========================================================
// ある県・国について「正しい文」「誤った文」を1つずつ作れる関数
function statementPair(kind, e, scope) {
  const w = wordsFor(kind);
  const capOn = scope.categories.includes(kind === "jp" ? "jpCapital" : "worldCapital");
  const kinds = ["feature", "feature"];
  if (!singleRegionScope(kind, scope)) kinds.push("region"); // 範囲が1地方・地域だけなら自明なので使わない
  if (capOn) kinds.push("capital");
  if (kind === "jp") kinds.push("sea");
  const k = exPick(kinds);
  const name = e.name;
  if (k === "feature") {
    const own = exPick(factsOf(kind, e));
    const donor = donorsFor(kind, e, 1)[0];
    if (!donor) return null;
    const fake = exPick(factsOf(kind, donor));
    return {
      t: `${name}は、${own.s}。`,
      f: `${name}は、${fake.s}。`,
      fix: `「${fake.s}」のは${donor.name}`,
    };
  }
  if (k === "region") {
    const other = exPick(regionsList(kind).filter((r) => r !== e.region));
    return {
      t: `${name}は、${regionLabel(kind, e.region)}にある。`,
      f: `${name}は、${regionLabel(kind, other)}にある。`,
      fix: `${name}は${regionLabel(kind, e.region)}`,
    };
  }
  if (k === "capital") {
    const donor = donorsFor(kind, e, 1)[0];
    if (!donor || donor.capital === e.capital) return null;
    return {
      t: `${name}の${w.capitalShort}は、${e.capital}である。`,
      f: `${name}の${w.capitalShort}は、${donor.capital}である。`,
      fix: `${name}の${w.capitalShort}は${e.capital}`,
    };
  }
  // sea（日本のみ）
  const landlocked = JP_LANDLOCKED.includes(e.id);
  return landlocked
    ? { t: `${name}は、海に面していない。`, f: `${name}は、海に面している。`, fix: `${name}は海に面していない県` }
    : { t: `${name}は、海に面している。`, f: `${name}は、海に面していない。`, fix: `${name}は海に面している` };
}

function genTrueFalse(kind, scope) {
  const pool = factPool(kind, scope);
  if (pool.length === 0) return null;
  const askWrong = Math.random() < 0.35; // 「誤っているもの」を選ぶ形も時々出す
  const multi = pool.length >= 2;
  const base = exSample(pool, Math.min(4, pool.length));
  const subjects = [0, 1, 2, 3].map((i) => base[i % base.length]);
  const items = [];
  for (let i = 0; i < 4; i++) {
    const e = subjects[i];
    let pair = null;
    for (let tries = 0; tries < 6 && !pair; tries++) {
      const p = statementPair(kind, e, scope);
      if (p && !items.some((it) => it.pair.t === p.t || it.pair.f === p.f || it.pair.t === p.f || it.pair.f === p.t)) pair = p;
    }
    if (!pair) return null;
    items.push({ e, pair });
  }
  const oddIndex = 0; // 先頭を「1つだけ違う文」にしてから並べかえる
  const choices = items.map((it, i) => {
    const isOdd = i === oddIndex;
    // 正しいものを選ぶ問題：odd だけ正しい文。誤りを選ぶ問題：odd だけ誤った文。
    const useTrue = askWrong ? !isOdd : isOdd;
    return { text: useTrue ? it.pair.t : it.pair.f, correct: isOdd, it, useTrue };
  });
  const shuffled = exShuffle(choices);
  const w = wordsFor(kind);
  const about = multi ? `${w.unit}について述べた文` : `${subjects[0].name}について述べた文`;
  const prompt = `${about}として${askWrong ? "誤っている" : "正しい"}ものを、次のア〜エから一つ選びなさい。`;
  const wrongFixes = choices.filter((c) => !c.useTrue).map((c) => c.it.pair.fix);
  const explanation = askWrong
    ? `誤っているのは「${choices[0].text}」。正しくは、${wrongFixes.join("、")}。`
    : `正しいのは「${choices[0].text}」。ほかの文は誤り（${wrongFixes.join("、")}）。`;
  return finishExamQuestion(
    {
      kind,
      pattern: "B",
      patternName: "正誤判定",
      prompt,
      explanation,
      key: `B:${kind}:${Array.from(new Set(subjects.map((s) => s.id))).sort().join(",")}`,
      subjects: Array.from(new Set(subjects.map((s) => s.id))),
    },
    shuffled.map((c) => ({ text: c.text, correct: c.correct }))
  );
}

// =========================================================
// C．複数ヒントによる地域特定
// =========================================================
function genHints(kind, scope) {
  const w = wordsFor(kind);
  const capOn = scope.categories.includes(kind === "jp" ? "jpCapital" : "worldCapital");
  const pool = factPool(kind, scope).filter((e) => factsOf(kind, e, { hideName: true }).length > 0);
  if (pool.length === 0) return null;
  const target = exPick(pool);
  // 選択肢：同じ地方・地域の県・国を優先
  const decoys = donorsFor(kind, target, 3);
  if (decoys.length !== 3) return null;
  const all = [target, ...decoys];
  const hints = [];
  // 「○○地方にある」は、選択肢の中にほかの地方・地域のものがあるときだけ使う。
  // 4つとも同じ地方・地域なら、このヒントでは何も絞れず自明なだけなので入れない。
  if (decoys.some((d) => d.region !== target.region) && !singleRegionScope(kind, scope)) {
    hints.push({ text: `${regionLabel(kind, target.region)}にある。`, test: (e) => e.region === target.region });
  }
  const feats = exShuffle(factsOf(kind, target, { hideName: true }));
  feats.slice(0, 2).forEach((f) => {
    // 特色の文は、その県・国だけに当てはまるように作ってある（data/exam-data.js 参照）
    hints.push({ text: `${f.s}。`, test: (e) => factsOf(kind, e).some((g) => g.t === f.t) });
  });
  if (hints.length < 3 && kind === "jp") {
    const landlocked = JP_LANDLOCKED.includes(target.id);
    const seaHint = { text: landlocked ? "海に面していない。" : "海に面している。", test: (e) => JP_LANDLOCKED.includes(e.id) === landlocked };
    if (!all.every((e) => seaHint.test(e))) hints.push(seaHint);
  }
  if (hints.length < 3 && capOn && !capitalObvious(kind, target)) {
    hints.push({ text: `${w.capitalShort}は${target.capital}である。`, test: (e) => e.capital === target.capital });
  }
  if (hints.length < 2) return null;
  // どのヒントも、選択肢のうち少なくとも1つを外すこと（全員に当てはまる自明なヒントを残さない）
  if (hints.some((h) => all.every((e) => h.test(e)))) return null;
  // 自動チェック：すべてのヒントに当てはまるのは正解だけ
  const matches = all.filter((e) => hints.every((h) => h.test(e)));
  if (matches.length !== 1 || matches[0].id !== target.id) return null;
  const shown = hints.slice(0, 3);
  const range = shown.length === 3 ? "ヒント①〜③" : "ヒント①・②";
  const prompt = `次の${range}のすべてにあてはまる${w.unit}を、ア〜エから一つ選びなさい。`;
  const material = {
    type: "cards",
    cards: shown.map((h, i) => ({ label: ["ヒント①", "ヒント②", "ヒント③"][i], text: h.text })),
  };
  // 誤りの選択肢ごとに、合わないヒントの番号を書く（同じ理由のものはまとめる）
  const nums = ["①", "②", "③"];
  const groups = {};
  decoys.forEach((d) => {
    const ng = shown.map((h, i) => (h.test(d) ? null : nums[i])).filter(Boolean).join("・");
    (groups[ng] = groups[ng] || []).push(d.name);
  });
  const explanation = `答えは${target.name}。${Object.entries(groups)
    .map(([ng, names]) => `${names.join("・")}はヒント${ng}に合わない`)
    .join("。")}。`;
  return finishExamQuestion(
    { kind, pattern: "C", patternName: "複数ヒントによる地域特定", prompt, material, explanation, key: `C:${kind}:${target.id}`, subjects: [target.id] },
    exShuffle(all).map((e) => ({ text: e.name, correct: e.id === target.id }))
  );
}

// =========================================================
// D．地図と文章の対応
// =========================================================
const WORLD_MAP_LABEL_EXCLUDE = ["sg", "ru"]; // シンガポールは小さすぎ、ロシアは大きすぎて地域の拡大図に収まらないため、記号をつけない

// （地図と文章の対応は、下の genMapMatchCore で作る）

// =========================================================
// E・F・G．気候資料（気象庁の平年値）
// =========================================================
const MONTHS = ["1月", "2月", "3月", "4月", "5月", "6月", "7月", "8月", "9月", "10月", "11月", "12月"];

function climateInScope(scope) {
  const prefs = new Set(jpInScope(scope).map((p) => p.id));
  return JP_CLIMATE_NORMALS.filter((c) => prefs.has(c.pref));
}
function maxMonth(arr) {
  let m = 0;
  arr.forEach((v, i) => {
    if (v > arr[m]) m = i;
  });
  return m;
}
function minMonth(arr) {
  let m = 0;
  arr.forEach((v, i) => {
    if (v < arr[m]) m = i;
  });
  return m;
}
function prefName(id) {
  const p = JAPAN_PREFECTURES.find((x) => x.id === id);
  return p ? p.name : "";
}
function climateMaterial(c, named) {
  return {
    type: "climate",
    title: named ? `${c.city}の雨温図` : "ある都市の雨温図",
    temp: c.temp,
    prec: c.prec,
    annualTemp: c.annualTemp,
    annualPrec: c.annualPrec,
    source: STAT_SOURCES.jma,
  };
}

// G-1．雨温図から都市を特定する
function genClimateIdentify(scope) {
  const pool = climateInScope(scope).filter((c) => c.type);
  if (pool.length === 0) return null;
  const target = exPick(pool);
  const otherTypes = exShuffle(Object.keys(JP_CLIMATE_TYPES).filter((t) => t !== target.type)).slice(0, 3);
  const decoys = otherTypes.map((t) => exPick(JP_CLIMATE_NORMALS.filter((c) => c.type === t)));
  if (decoys.length < 3) return null;
  const all = exShuffle([target, ...decoys]);
  const t = JP_CLIMATE_TYPES[target.type];
  const explanation = `答えは${target.city}（${prefName(target.pref)}）。${t.name}で、${t.key}。（年平均気温${target.annualTemp}℃、年降水量${fmtDec1(target.annualPrec)}mm）`;
  return finishExamQuestion(
    {
      kind: "jp",
      pattern: "G",
      patternName: "気候資料（雨温図）の読み取り",
      prompt: "次の雨温図は、ア〜エのどの都市のものか。一つ選びなさい。",
      material: climateMaterial(target, false),
      explanation,
      key: `G1:${target.id}`,
      subjects: ["clim:" + target.id],
    },
    all.map((c) => ({ text: c.city, correct: c.id === target.id }))
  );
}

// G-2．雨温図の都市が属する気候区分の特色を選ぶ
function genClimateType(scope) {
  const pool = climateInScope(scope).filter((c) => c.type);
  if (pool.length === 0) return null;
  const target = exPick(pool);
  const types = [target.type, ...exShuffle(Object.keys(JP_CLIMATE_TYPES).filter((t) => t !== target.type)).slice(0, 3)];
  const explanation = `${target.city}は${JP_CLIMATE_TYPES[target.type].name}。雨温図で「${JP_CLIMATE_TYPES[target.type].key}」という特色を確かめよう。`;
  return finishExamQuestion(
    {
      kind: "jp",
      pattern: "G",
      patternName: "気候資料（雨温図）の読み取り",
      prompt: `次の雨温図は${target.city}のものである。この都市の気候の特色として最も適切なものを、ア〜エから一つ選びなさい。`,
      material: climateMaterial(target, true),
      explanation,
      key: `G2:${target.id}`,
      subjects: ["clim:" + target.id],
    },
    exShuffle(types).map((t) => ({ text: `${JP_CLIMATE_TYPES[t].name}：${JP_CLIMATE_TYPES[t].key}`, correct: t === target.type }))
  );
}

// 文の候補から「正しい文1つ＋誤った文3つ」（または逆）を選んで問題にする共通部品
function pickStatements(cands, askWrong) {
  // 「2つ以上の数値を比べる文」（topic が multi で始まる）を、答えになる文として優先する
  const multiFirst = (list) => [...list.filter((c) => c.topic.startsWith("multi")), ...list.filter((c) => !c.topic.startsWith("multi"))];
  const preferMulti = Math.random() < 0.65;
  let trues = exShuffle(cands.filter((c) => c.truth));
  let falses = exShuffle(cands.filter((c) => !c.truth));
  if (preferMulti) {
    if (askWrong) falses = multiFirst(falses);
    else trues = multiFirst(trues);
  }
  // 同じ話題（topic）の文が2つ入らないようにする
  const pickDistinct = (list, n, usedTopics) => {
    const out = [];
    for (const c of list) {
      if (out.length >= n) break;
      if (usedTopics.has(c.topic)) continue;
      usedTopics.add(c.topic);
      out.push(c);
    }
    return out;
  };
  const used = new Set();
  const odd = pickDistinct(askWrong ? falses : trues, 1, used);
  const rest = pickDistinct(askWrong ? trues : falses, 3, used);
  if (odd.length !== 1 || rest.length !== 3) return null;
  return { odd: odd[0], rest };
}
function statementQuestion(base, cands) {
  const askWrong = Math.random() < 0.3;
  const sel = pickStatements(cands, askWrong);
  if (!sel) return null;
  const choices = exShuffle([sel.odd, ...sel.rest]).map((c) => ({ text: c.text, correct: c === sel.odd }));
  const why = [sel.odd, ...sel.rest].filter((c) => !c.truth).map((c) => c.why).filter(Boolean);
  base.prompt = base.prompt.replace("{正誤}", askWrong ? "誤っている" : "正しい");
  base.explanation = `${askWrong ? "誤っている" : "正しい"}のは「${sel.odd.text}」。${why.length ? `誤りの文について：${why.join("。")}。` : ""}`;
  return finishExamQuestion(base, choices);
}

// 2つの数値をあわせて比べる文（A は B より ○○が高く、△△も多い 等）を、正しい形と誤った形で作る
// relA/relB：それぞれの項目で a が b より大きいか。同じ値（引き分け）のときは使わない。
function twoValueCands(aName, bName, topicKey, items) {
  // items: [{ big: "高く", small: "低く", diff: aの値-bの値, why: "…" }, …（2つ）]
  if (items.some((it) => it.diff === 0)) return [];
  const word = (it, big) => (big ? it.big : it.small);
  const truthRel = items.map((it) => it.diff > 0);
  // 例：「新潟は、仙台より1月の平均気温が高く、年降水量も多い。」
  //     「新潟は、仙台より1月の平均気温が高く、年降水量は少ない。」（向きがちがうときは「は」）
  const build = (rels, truth) => ({
    topic: `multi:${topicKey}`,
    truth,
    text: `${aName}は、${bName}より${items[0].label}が${word(items[0], rels[0])}、${items[1].label}${rels[0] === rels[1] ? "も" : "は"}${word(items[1], rels[1])}。`,
    why: items.map((it) => it.why).join("、"),
  });
  const out = [build(truthRel, true)];
  const flipOne = exRandInt(2);
  const falseRel = truthRel.map((r, i) => (i === flipOne ? !r : r));
  out.push(build(falseRel, false));
  return out;
}

// F．1都市のグラフを読み取る
function genClimateRead(scope) {
  const pool = climateInScope(scope);
  if (pool.length === 0) return null;
  const c = exPick(pool);
  const mx = maxMonth(c.prec);
  const mn = minMonth(c.temp);
  const cands = [];
  // 最も降水量の多い月
  cands.push({ topic: "maxprec", truth: true, text: `降水量が最も多い月は${MONTHS[mx]}である。` });
  const wrongM = exPick([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].filter((m) => c.prec[m] < c.prec[mx] - 5));
  cands.push({ topic: "maxprec", truth: false, text: `降水量が最も多い月は${MONTHS[wrongM]}である。`, why: `最も多いのは${MONTHS[mx]}（${c.prec[mx]}mm）` });
  // 0℃を下回る月
  const below0 = c.temp.filter((v) => v < 0).length;
  cands.push({
    topic: "below0",
    truth: below0 > 0,
    text: "月平均気温が0℃を下回る月がある。",
    why: below0 > 0 ? "" : `最も低い${MONTHS[mn]}でも${c.temp[mn].toFixed(1)}℃`,
  });
  // 年降水量 2000mm
  cands.push({
    topic: "annual",
    truth: c.annualPrec > 2000,
    text: "年降水量は2000mmをこえている。",
    why: `年降水量は${fmtDec1(c.annualPrec)}mm`,
  });
  cands.push({
    topic: "annual1200",
    truth: c.annualPrec < 1200,
    text: "年降水量は1200mm未満である。",
    why: `年降水量は${fmtDec1(c.annualPrec)}mm`,
  });
  // 8月と1月の気温差
  const diff = Math.round((c.temp[7] - c.temp[0]) * 10) / 10;
  cands.push({
    topic: "range",
    truth: diff >= 20,
    text: "8月と1月の月平均気温の差は20℃以上である。",
    why: `差は${diff}℃（8月${c.temp[7].toFixed(1)}℃、1月${c.temp[0].toFixed(1)}℃）`,
  });
  // 冬と夏の降水量
  cands.push({
    topic: "winter",
    truth: c.prec[0] > c.prec[6],
    text: "1月の降水量は、7月の降水量より多い。",
    why: `1月は${c.prec[0]}mm、7月は${c.prec[6]}mm`,
  });
  // 1月の気温 10℃以上
  cands.push({
    topic: "warmjan",
    truth: c.temp[0] >= 10,
    text: "1月の月平均気温は10℃以上である。",
    why: `1月は${c.temp[0].toFixed(1)}℃`,
  });
  // 真偽が「当たり前」に決まる文（真の文を誤りとして扱う等）がないよう、why を補う
  cands.forEach((x) => {
    if (!x.truth && !x.why) x.why = "グラフの値を確かめよう";
  });
  return statementQuestion(
    {
      kind: "jp",
      pattern: "F",
      patternName: "グラフの読み取り",
      prompt: `次のグラフは${c.city}（${prefName(c.pref)}）の雨温図である。グラフから読み取れることとして{正誤}ものを、ア〜エから一つ選びなさい。`,
      material: climateMaterial(c, true),
      key: `F:${c.id}`,
      subjects: ["clim:" + c.id],
    },
    cands
  );
}

// E．統計表（複数都市）を読み取る
function genClimateTable(scope) {
  const pool = climateInScope(scope);
  if (pool.length < 2) return null;
  const cities = exSample(pool, Math.min(4, pool.length));
  if (cities.length < 2) return null;
  const headers = ["都市", "1月の平均気温（℃）", "8月の平均気温（℃）", "年降水量（mm）", "降水量の最も多い月"];
  const rows = cities.map((c) => [c.city, c.temp[0].toFixed(1), c.temp[7].toFixed(1), fmtDec1(c.annualPrec), MONTHS[maxMonth(c.prec)]]);
  const byJan = cities.slice().sort((a, b) => a.temp[0] - b.temp[0]);
  const byPrec = cities.slice().sort((a, b) => b.annualPrec - a.annualPrec);
  const cands = [];
  const coldest = byJan[0];
  const wettest = byPrec[0];
  if (byJan.length < 2 || byJan[0].temp[0] !== byJan[1].temp[0]) {
    cities.forEach((c) =>
      cands.push({
        topic: "coldest",
        truth: c.id === coldest.id,
        text: `1月の平均気温が最も低いのは${c.city}である。`,
        why: `最も低いのは${coldest.city}（${coldest.temp[0].toFixed(1)}℃）`,
      })
    );
  }
  cities.forEach((c) =>
    cands.push({
      topic: "wettest",
      truth: c.id === wettest.id,
      text: `年降水量が最も多いのは${c.city}である。`,
      why: `最も多いのは${wettest.city}（${fmtDec1(wettest.annualPrec)}mm）`,
    })
  );
  // 2都市の比較
  const [a, b] = exSample(cities, 2);
  if (a.annualPrec !== b.annualPrec) {
    cands.push({
      topic: "compare",
      truth: a.annualPrec > b.annualPrec,
      text: `${a.city}の年降水量は、${b.city}より多い。`,
      why: `${a.city}は${fmtDec1(a.annualPrec)}mm、${b.city}は${fmtDec1(b.annualPrec)}mm`,
    });
  }
  // 2つの項目をあわせて比べる（1月の気温と年降水量）
  const [p1, p2] = exSample(cities, 2);
  twoValueCands(p1.city, p2.city, `${p1.id}:${p2.id}`, [
    { label: "1月の平均気温", big: "高く", small: "低く", diff: Math.round((p1.temp[0] - p2.temp[0]) * 10), why: `1月は${p1.city}${p1.temp[0].toFixed(1)}℃・${p2.city}${p2.temp[0].toFixed(1)}℃` },
    { label: "年降水量", big: "多い", small: "少ない", diff: Math.round((p1.annualPrec - p2.annualPrec) * 10), why: `年降水量は${p1.city}${fmtDec1(p1.annualPrec)}mm・${p2.city}${fmtDec1(p2.annualPrec)}mm` },
  ]).forEach((c) => cands.push(c));
  // 最大のものどうしが同じ都市か（2つの列を同時に見る）
  const hottestAug = cities.slice().sort((a, b) => b.temp[7] - a.temp[7]);
  if (hottestAug[0].temp[7] !== hottestAug[1].temp[7]) {
    cands.push({
      topic: "multi:wethot",
      truth: hottestAug[0].id === wettest.id,
      text: "年降水量が最も多い都市は、8月の平均気温も最も高い。",
      why: `年降水量が最も多いのは${wettest.city}、8月の平均気温が最も高いのは${hottestAug[0].city}`,
    });
  }
  // 差を計算する
  const [d1, d2] = exSample(cities, 2);
  const diffP = Math.abs(d1.annualPrec - d2.annualPrec);
  if (Math.abs(diffP - 1000) > 30) {
    cands.push({
      topic: "multi:diff",
      truth: diffP >= 1000,
      text: `${d1.city}と${d2.city}の年降水量の差は、1000mm以上である。`,
      why: `差は${fmtDec1(Math.round(diffP * 10) / 10)}mm`,
    });
  }
  // 8月の気温 28℃以上の都市数
  const hot = cities.filter((c) => c.temp[7] >= 28).length;
  const claim = exPick([hot, hot === 0 ? 1 : hot - 1, hot + 1].filter((x) => x >= 0 && x <= cities.length));
  cands.push({
    topic: "hotcount",
    truth: claim === hot,
    text: claim === 0 ? "表の中に、8月の平均気温が28℃以上の都市はない。" : `8月の平均気温が28℃以上の都市は、表の中に${claim}つある。`,
    why: `28℃以上は${hot}つ`,
  });
  // 0℃未満の都市の有無
  const below = cities.filter((c) => c.temp[0] < 0);
  cands.push({
    topic: "below0",
    truth: below.length > 0,
    text: "表の中には、1月の平均気温が0℃を下回る都市がある。",
    why: "0℃を下回る都市はない",
  });
  return statementQuestion(
    {
      kind: "jp",
      pattern: "E",
      patternName: "統計表の読み取り",
      prompt: `次の表は、${cities.map((c) => c.city).join("・")}の気温と降水量をまとめたものである。表から読み取れることとして{正誤}ものを、ア〜エから一つ選びなさい。`,
      material: { type: "table", headers, rows, source: STAT_SOURCES.jma },
      key: `E:jp:${cities.map((c) => c.id).sort().join(",")}`,
      subjects: cities.map((c) => "clim:" + c.id),
    },
    cands
  );
}

// =========================================================
// E・F．世界の面積・人口（総務省統計局『世界の統計2025』）
// =========================================================
function statsInScope(scope) {
  return worldInScope(scope).filter((c) => WORLD_STATS[c.id]);
}
function man(pop) {
  // 千人 → 万人（四捨五入）
  return Math.round(pop / 10);
}
function areaMan(area) {
  // km² → 万km²（小数第1位）
  return Math.round(area / 1000) / 10;
}
function density(id) {
  const s = WORLD_STATS[id];
  return Math.round((s.pop * 1000) / s.area);
}

function worldStatCands(list) {
  const cands = [];
  const byArea = list.slice().sort((a, b) => WORLD_STATS[b.id].area - WORLD_STATS[a.id].area);
  const byPop = list.slice().sort((a, b) => WORLD_STATS[b.id].pop - WORLD_STATS[a.id].pop);
  const byDen = list.slice().sort((a, b) => density(b.id) - density(a.id));
  list.forEach((c) => {
    cands.push({
      topic: "area",
      truth: c.id === byArea[0].id,
      text: `面積が最も大きいのは${c.name}である。`,
      why: `面積が最も大きいのは${byArea[0].name}`,
    });
    cands.push({
      topic: "pop",
      truth: c.id === byPop[0].id,
      text: `人口が最も多いのは${c.name}である。`,
      why: `人口が最も多いのは${byPop[0].name}`,
    });
    cands.push({
      topic: "den",
      truth: c.id === byDen[0].id,
      text: `人口密度が最も高いのは${c.name}である。`,
      why: `人口密度が最も高いのは${byDen[0].name}`,
    });
  });
  const [a, b] = exSample(list, 2);
  const pa = WORLD_STATS[a.id].pop;
  const pb = WORLD_STATS[b.id].pop;
  if (pa !== pb) {
    cands.push({
      topic: "twice",
      truth: pa >= pb * 2,
      text: `${a.name}の人口は、${b.name}の人口の2倍以上である。`,
      why: `${a.name}は約${fmtNum(man(pa))}万人、${b.name}は約${fmtNum(man(pb))}万人`,
    });
  }
  // 2つの項目をあわせて比べる（面積と人口）
  const [m1, m2] = exSample(list, 2);
  twoValueCands(m1.name, m2.name, `${m1.id}:${m2.id}`, [
    { label: "面積", big: "大きく", small: "小さく", diff: WORLD_STATS[m1.id].area - WORLD_STATS[m2.id].area, why: `面積は${m1.name}約${areaMan(WORLD_STATS[m1.id].area)}万km²・${m2.name}約${areaMan(WORLD_STATS[m2.id].area)}万km²` },
    { label: "人口", big: "多い", small: "少ない", diff: WORLD_STATS[m1.id].pop - WORLD_STATS[m2.id].pop, why: `人口は${m1.name}約${fmtNum(man(WORLD_STATS[m1.id].pop))}万人・${m2.name}約${fmtNum(man(WORLD_STATS[m2.id].pop))}万人` },
  ]).forEach((c) => cands.push(c));
  cands.push({
    topic: "multi:areapop",
    truth: byArea[0].id === byPop[0].id,
    text: "面積が最も大きい国は、人口も最も多い。",
    why: `面積が最も大きいのは${byArea[0].name}、人口が最も多いのは${byPop[0].name}`,
  });
  const lowDen = byDen[byDen.length - 1];
  if (byDen.length < 2 || density(byDen[byDen.length - 2].id) !== density(lowDen.id)) {
    cands.push({
      topic: "multi:lowden",
      truth: lowDen.id === byArea[0].id,
      text: "人口密度が最も低い国は、面積が最も大きい国である。",
      why: `人口密度が最も低いのは${lowDen.name}、面積が最も大きいのは${byArea[0].name}`,
    });
  }
  const over1oku = list.filter((c) => WORLD_STATS[c.id].pop > 100000).length;
  const claim = exPick([over1oku, over1oku + 1, Math.max(0, over1oku - 1)].filter((x) => x <= list.length));
  cands.push({
    topic: "oku",
    truth: claim === over1oku,
    text: `人口が1億人をこえる国は、${claim}か国である。`,
    why: `1億人をこえるのは${over1oku}か国`,
  });
  return cands;
}

function genWorldStatsTable(scope) {
  const pool = statsInScope(scope);
  if (pool.length < 3) return null;
  const list = exSample(pool, Math.min(4, pool.length));
  const headers = ["国", "面積（万km²）", "人口（万人）", "人口密度（人/km²）"];
  const rows = list.map((c) => [c.name, areaMan(WORLD_STATS[c.id].area).toFixed(1), fmtNum(man(WORLD_STATS[c.id].pop)), fmtNum(density(c.id))]);
  return statementQuestion(
    {
      kind: "world",
      pattern: "E",
      patternName: "統計表の読み取り",
      prompt: `次の表は、${list.map((c) => c.name).join("・")}の面積と人口をまとめたものである。表から読み取れることとして{正誤}ものを、ア〜エから一つ選びなさい。`,
      material: {
        type: "table",
        headers,
        rows,
        source: `${STAT_SOURCES.sekai}より作成。面積・人口は四捨五入、人口密度は表の数値から計算。`,
      },
      key: `E:world:${list.map((c) => c.id).sort().join(",")}`,
      subjects: list.map((c) => "stat:" + c.id),
    },
    worldStatCands(list)
  );
}

function genWorldStatsGraph(scope) {
  const pool = statsInScope(scope);
  if (pool.length < 3) return null;
  const list = exSample(pool, Math.min(5, pool.length));
  const bars = list
    .slice()
    .sort((a, b) => WORLD_STATS[b.id].pop - WORLD_STATS[a.id].pop)
    .map((c) => ({ label: c.name, value: man(WORLD_STATS[c.id].pop) }));
  // グラフでは面積を示していないので、人口についての文だけを使う
  const cands = worldStatCands(list).filter((c) => c.topic === "pop" || c.topic === "twice" || c.topic === "oku");
  const byPop = list.slice().sort((a, b) => WORLD_STATS[a.id].pop - WORLD_STATS[b.id].pop);
  list.forEach((c) =>
    cands.push({
      topic: "popmin",
      truth: c.id === byPop[0].id,
      text: `人口が最も少ないのは${c.name}である。`,
      why: `最も少ないのは${byPop[0].name}`,
    })
  );
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const [a, b] = Math.random() < 0.5 ? [list[i], list[j]] : [list[j], list[i]];
      cands.push({
        topic: `cmp:${a.id}:${b.id}`,
        truth: WORLD_STATS[a.id].pop > WORLD_STATS[b.id].pop,
        text: `${a.name}の人口は、${b.name}の人口より多い。`,
        why: `${a.name}は約${fmtNum(man(WORLD_STATS[a.id].pop))}万人、${b.name}は約${fmtNum(man(WORLD_STATS[b.id].pop))}万人`,
      });
    }
  }
  return statementQuestion(
    {
      kind: "world",
      pattern: "F",
      patternName: "グラフの読み取り",
      prompt: `次のグラフは、いくつかの国の人口を表したものである。グラフから読み取れることとして{正誤}ものを、ア〜エから一つ選びなさい。`,
      material: { type: "bars", title: "国別の人口（2023年）", unit: "万人", bars, source: `${STAT_SOURCES.sekai}より作成（万人未満は四捨五入）。` },
      key: `F:world:${list.map((c) => c.id).sort().join(",")}`,
      subjects: list.map((c) => "stat:" + c.id),
    },
    cands
  );
}

// =========================================================
// パターン一覧
// anyOf: どの出題範囲チェックが入っていれば出してよいか
// =========================================================
const EXAM_PATTERNS = [
  { id: "jpCombo", kind: "jp", code: "A", anyOf: ["jpMap", "jpCapital", "jpRegion"], fn: (s) => genCombo("jp", s) },
  { id: "jpTF", kind: "jp", code: "B", anyOf: ["jpMap", "jpCapital", "jpRegion"], fn: (s) => genTrueFalse("jp", s) },
  { id: "jpHint", kind: "jp", code: "C", anyOf: ["jpMap", "jpCapital", "jpRegion"], fn: (s) => genHints("jp", s) },
  { id: "jpMapMatch", kind: "jp", code: "D", anyOf: ["jpMap"], fn: (s) => mapMatchFix(genMapMatchSafe("jp", s)) },
  { id: "jpClimTable", kind: "jp", code: "E", anyOf: ["jpMap", "jpRegion"], fn: genClimateTable },
  { id: "jpClimRead", kind: "jp", code: "F", anyOf: ["jpMap", "jpRegion"], fn: genClimateRead },
  { id: "jpClimId", kind: "jp", code: "G", anyOf: ["jpMap", "jpRegion"], fn: genClimateIdentify },
  { id: "jpClimType", kind: "jp", code: "G", anyOf: ["jpMap", "jpRegion"], fn: genClimateType },
  { id: "wdCombo", kind: "world", code: "A", anyOf: ["worldMap", "worldCapital", "worldFlag"], fn: (s) => genCombo("world", s) },
  { id: "wdTF", kind: "world", code: "B", anyOf: ["worldMap", "worldCapital", "worldFlag"], fn: (s) => genTrueFalse("world", s) },
  { id: "wdHint", kind: "world", code: "C", anyOf: ["worldMap", "worldCapital", "worldFlag"], fn: (s) => genHints("world", s) },
  { id: "wdMapMatch", kind: "world", code: "D", anyOf: ["worldMap"], fn: (s) => mapMatchFix(genMapMatchSafe("world", s)) },
  { id: "wdStatTable", kind: "world", code: "E", anyOf: ["worldMap"], fn: genWorldStatsTable },
  { id: "wdStatGraph", kind: "world", code: "F", anyOf: ["worldMap"], fn: genWorldStatsGraph },
];

// 地図と文章の対応（D）：作れないときや計算できない環境では null を返す
function genMapMatchSafe(kind, scope) {
  try {
    return genMapMatchCore(kind, scope);
  } catch (e) {
    return null;
  }
}
function mapMatchFix(q) {
  if (!q) return null;
  // 地図問題の選択肢は記号そのもの（A・B・C…）。ボタンにも「A」とだけ出す
  q.choices = q.examChoices.map((c) => ({ label: c.letter, correct: c.correct }));
  q.answerText = q.answerLetter;
  return q;
}
function genMapMatchCore(kind, scope) {
  const w = wordsFor(kind);
  const pool = factPool(kind, scope).filter((e) => kind === "jp" || !WORLD_MAP_LABEL_EXCLUDE.includes(e.id));
  if (pool.length < 3) return null;
  const n = Math.min(4, pool.length);
  const target = exPick(pool);
  // 記号をつける県・国は、できるだけ同じ地方・地域の中から選ぶ（地図を拡大して見やすくするため）。
  // 同じ地方・地域に2つ以上そろわないときだけ、範囲内のほかの地方・地域から補う。
  const sameRegion = pool.filter((e) => e.id !== target.id && e.region === target.region);
  const others = pool.filter((e) => e.id !== target.id && e.region !== target.region);
  const rest = exSample(sameRegion, Math.min(n - 1, sameRegion.length));
  if (rest.length < 2) rest.push(...exSample(others, 2 - rest.length));
  if (rest.length < 2) return null;
  const placed = exShuffle([target, ...rest]);
  const labels = placed.map((e, i) => ({ letter: MAP_LETTERS[i], id: e.id, name: e.name }));
  const facts = exShuffle(factsOf(kind, target)).slice(0, 2);
  const desc = facts.map((f) => f.s).join("。また、") + "。";
  const letters = labels.map((l) => l.letter);
  const prompt = `次の【説明】にあてはまる${w.unit}を、地図中の${letters[0]}〜${letters[letters.length - 1]}から一つ選びなさい。`;
  const material = { type: "map", mapMode: w.mapMode, labels: labels.map((l) => ({ letter: l.letter, id: l.id })), note: `【説明】${desc}` };
  const explanation = `答えは${labels.find((l) => l.id === target.id).letter}（${target.name}）。地図中の${labels.map((l) => `${l.letter}は${l.name}`).join("、")}。`;
  return finishExamQuestion(
    {
      kind,
      pattern: "D",
      patternName: "地図と文章の対応",
      prompt,
      material,
      explanation,
      key: `D:${kind}:${target.id}`,
      subjects: [target.id],
      choiceLetters: letters,
    },
    labels.map((l) => ({ text: `${l.letter}`, correct: l.id === target.id }))
  );
}

// その問題の中で使われた「特色の知識」（data/exam-data.js の t）を集める。
// 同じプリントの中で、同じ知識がくり返し出ないようにするために使う。
let examFactIndex = null;
function factTagsIn(q) {
  if (!examFactIndex) {
    examFactIndex = [];
    [JP_PREF_FACTS, WORLD_COUNTRY_FACTS].forEach((table) =>
      Object.values(table).forEach((list) => list.forEach((f) => examFactIndex.push(f)))
    );
  }
  const texts = [q.prompt || ""];
  (q.examChoices || []).forEach((c) => texts.push(c.text));
  (q.parts || []).forEach((p) => p.choices.forEach((c) => texts.push(c.text)));
  if (q.material) {
    if (q.material.cards) q.material.cards.forEach((c) => texts.push(c.text));
    if (q.material.note) texts.push(q.material.note);
  }
  const all = texts.join("\n");
  return examFactIndex.filter((f) => all.includes(f.s)).map((f) => f.t);
}

function examPatternsFor(scope) {
  return EXAM_PATTERNS.filter((p) => scopeHas(scope, p.anyOf));
}

// この出題範囲で実際に作れるパターンだけを返す（何回か試して確かめる）
function examPossiblePatterns(scope) {
  return examPatternsFor(scope).filter((p) => {
    for (let i = 0; i < 25; i++) if (p.fn(scope)) return true;
    return false;
  });
}

// 1問つくる。usedKeys にある問題（同じ形式・同じ主役）はなるべく避ける。
// patternCounts を渡すと、出題数の少ないパターンを優先する（形式の偏りを防ぐ）。
// avoidSubjects を渡すと、同じ県・国・都市を主役にした問題が近くに並ばないようにする。
// 雨温図・気候の表（"clim:" で始まるもの）だけは必ず避ける：同じ都市の雨温図が
// 別の問題で名前つきで出ると、「どの都市の雨温図か」を問う問題の答えがわかってしまうため。
function generateExamQuestion(scope, usedKeys, patternCounts, possible, avoidSubjects, accept) {
  const pats = possible || examPossiblePatterns(scope);
  if (pats.length === 0) return null;
  for (let attempt = 0; attempt < 80; attempt++) {
    let pat;
    if (patternCounts) {
      const min = Math.min(...pats.map((p) => patternCounts[p.id] || 0));
      pat = exPick(pats.filter((p) => (patternCounts[p.id] || 0) === min || attempt > 30));
    } else {
      pat = exPick(pats);
    }
    const q = pat.fn(scope);
    if (!q) continue;
    if (usedKeys && usedKeys.has(q.key) && attempt < 60) continue;
    if (avoidSubjects && q.subjects) {
      const hit = q.subjects.filter((x) => avoidSubjects.has(x));
      if (hit.some((x) => x.startsWith("clim:") || x.startsWith("change:"))) continue; // 試作：同じ架空の町の題材も必ず避ける
      if (hit.length && attempt < 50) continue;
    }
    q.facts = factTagsIn(q);
    q.patternId = pat.id; // 試作：作り直しの判定（〈型・題材・資料〉）で使うため、先に入れる
    if (accept && attempt < 55 && !accept(q)) continue;
    q.category = pat.anyOf.find((c) => scope.categories.includes(c)) || pat.anyOf[0];
    return q;
  }
  return null;
}

// =========================================================
// 資料の描画（クイズ画面・プリントで共通）
// =========================================================
const SVG_NS_EX = "http://www.w3.org/2000/svg";
function svgEl(tag, attrs, text) {
  const el = document.createElementNS(SVG_NS_EX, tag);
  Object.entries(attrs || {}).forEach(([k, v]) => el.setAttribute(k, v));
  if (text !== undefined) el.textContent = text;
  return el;
}

function renderExamMaterial(container, material) {
  container.innerHTML = "";
  if (!material) {
    container.classList.add("hidden");
    return;
  }
  container.classList.remove("hidden");
  const box = document.createElement("div");
  box.className = "exam-material exam-material-" + material.type;
  if (material.type === "table") box.appendChild(buildTable(material));
  if (material.type === "cards") box.appendChild(buildCards(material));
  if (material.type === "climate") box.appendChild(buildClimateChart(material));
  if (material.type === "bars") box.appendChild(buildBarChart(material));
  // 試作：地図と統計表の照合・前後の変化（exam-ext.js）
  if (typeof renderExtraMaterial === "function") renderExtraMaterial(box, material);
  if (material.type === "map") {
    const svg = buildLabeledMap(material);
    if (svg) box.appendChild(svg);
    else {
      const p = document.createElement("p");
      p.className = "map-error";
      p.textContent = "地図を読み込めませんでした。";
      box.appendChild(p);
    }
    if (material.note) {
      const n = document.createElement("p");
      n.className = "exam-note";
      n.textContent = material.note;
      box.appendChild(n);
    }
  }
  if (material.source) {
    const s = document.createElement("p");
    s.className = "exam-source";
    s.textContent = `（資料）${material.source}`;
    box.appendChild(s);
  }
  container.appendChild(box);
}

function buildTable(m) {
  const t = document.createElement("table");
  t.className = "exam-table";
  const tr = document.createElement("tr");
  m.headers.forEach((h) => {
    const th = document.createElement("th");
    th.textContent = h;
    tr.appendChild(th);
  });
  t.appendChild(tr);
  m.rows.forEach((r) => {
    const row = document.createElement("tr");
    r.forEach((v, i) => {
      const td = document.createElement(i === 0 ? "th" : "td");
      td.textContent = v;
      row.appendChild(td);
    });
    t.appendChild(row);
  });
  return t;
}

function buildCards(m) {
  const wrap = document.createElement("div");
  wrap.className = "exam-cards";
  m.cards.forEach((c) => {
    const d = document.createElement("div");
    d.className = "exam-card";
    const b = document.createElement("b");
    b.textContent = c.label;
    d.appendChild(b);
    d.appendChild(document.createTextNode(c.text));
    wrap.appendChild(d);
  });
  return wrap;
}

// 雨温図：降水量は棒（右目盛り）、気温は折れ線（左目盛り）。白黒印刷でも読めるよう、
// 棒は灰色、折れ線は黒の実線＋点にしている。目盛りはすべての都市で共通。
function buildClimateChart(m) {
  const W = 370, H = 270, L = 46, R = 64, T = 30, B = 54;
  const pw = W - L - R, ph = H - T - B;
  const tMin = -10, tMax = 30, pMax = 600;
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "exam-chart", role: "img", "aria-label": m.title });
  svg.appendChild(svgEl("text", { x: W / 2, y: 14, "text-anchor": "middle", class: "chart-title" }, m.title));
  const yT = (v) => T + ph - ((v - tMin) / (tMax - tMin)) * ph;
  const yP = (v) => T + ph - (v / pMax) * ph;
  // 目盛り線
  for (let v = tMin; v <= tMax; v += 10) {
    svg.appendChild(svgEl("line", { x1: L, x2: L + pw, y1: yT(v), y2: yT(v), class: v === 0 ? "grid zero" : "grid" }));
    svg.appendChild(svgEl("text", { x: L - 5, y: yT(v) + 4, "text-anchor": "end", class: "tick" }, String(v)));
    const pv = ((v - tMin) / (tMax - tMin)) * pMax;
    svg.appendChild(svgEl("text", { x: L + pw + 5, y: yT(v) + 4, "text-anchor": "start", class: "tick" }, String(Math.round(pv))));
  }
  svg.appendChild(svgEl("text", { x: L - 5, y: T - 8, "text-anchor": "end", class: "unit" }, "気温(℃)"));
  svg.appendChild(svgEl("text", { x: L + pw + 5, y: T - 8, "text-anchor": "start", class: "unit" }, "降水量(mm)"));
  const bw = pw / 12;
  m.prec.forEach((v, i) => {
    const y = yP(Math.min(v, pMax));
    svg.appendChild(svgEl("rect", { x: L + i * bw + bw * 0.18, y, width: bw * 0.64, height: T + ph - y, class: "bar" }));
  });
  const pts = m.temp.map((v, i) => `${L + i * bw + bw / 2},${yT(v)}`).join(" ");
  svg.appendChild(svgEl("polyline", { points: pts, class: "line" }));
  m.temp.forEach((v, i) => svg.appendChild(svgEl("circle", { cx: L + i * bw + bw / 2, cy: yT(v), r: 2.6, class: "dot" })));
  for (let i = 0; i < 12; i++) {
    svg.appendChild(svgEl("text", { x: L + i * bw + bw / 2, y: T + ph + 14, "text-anchor": "middle", class: "tick" }, String(i + 1)));
  }
  svg.appendChild(svgEl("text", { x: L + pw + 6, y: T + ph + 14, "text-anchor": "start", class: "unit" }, "（月）"));
  svg.appendChild(
    svgEl(
      "text",
      { x: L + pw / 2, y: H - 10, "text-anchor": "middle", class: "unit" },
      `年平均気温 ${Number(m.annualTemp).toFixed(1)}℃　年降水量 ${fmtDec1(m.annualPrec)}mm`
    )
  );
  svg.appendChild(svgEl("rect", { x: L, y: T, width: pw, height: ph, class: "frame" }));
  return svg;
}

function buildBarChart(m) {
  const rowH = 30, L = 120, R = 70, T = 30;
  const W = 380;
  const H = T + m.bars.length * rowH + 16;
  const max = Math.max(...m.bars.map((b) => b.value));
  const pw = W - L - R;
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "exam-chart", role: "img", "aria-label": m.title });
  svg.appendChild(svgEl("text", { x: W / 2, y: 16, "text-anchor": "middle", class: "chart-title" }, `${m.title}（単位：${m.unit}）`));
  m.bars.forEach((b, i) => {
    const y = T + i * rowH;
    svg.appendChild(svgEl("text", { x: L - 8, y: y + 17, "text-anchor": "end", class: "tick big" }, b.label));
    const w = Math.max(2, (b.value / max) * pw);
    svg.appendChild(svgEl("rect", { x: L, y: y + 4, width: w, height: rowH - 10, class: "bar" }));
    svg.appendChild(svgEl("text", { x: L + w + 5, y: y + 17, "text-anchor": "start", class: "tick" }, fmtNum(b.value)));
  });
  svg.appendChild(svgEl("line", { x1: L, x2: L, y1: T, y2: T + m.bars.length * rowH, class: "axis" }));
  return svg;
}

// ---------- 地図に A・B・C… の記号をつける ----------
// 座標の計算（getBBox / isPointInFill）は、文書に入っているSVGでないと正しく動かないため、
// 画面に見えない入れ物に地図を1枚ずつ置いておき、そこで計算する。
const examMapRoots = {};
function examMapRoot(mapMode) {
  if (examMapRoots[mapMode]) return examMapRoots[mapMode];
  const src = mapMode === "japan" ? (typeof JAPAN_MAP_SVG === "string" ? JAPAN_MAP_SVG : "") : typeof WORLD_MAP_SVG === "string" ? WORLD_MAP_SVG : "";
  if (!src) return null;
  let holder = document.getElementById("exam-hidden-maps");
  if (!holder) {
    holder = document.createElement("div");
    holder.id = "exam-hidden-maps";
    holder.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;left:-9999px;top:0;";
    document.body.appendChild(holder);
  }
  const wrap = document.createElement("div");
  wrap.innerHTML = src;
  const svg = wrap.firstElementChild;
  if (!svg || !svg.querySelector("path")) return null;
  holder.appendChild(svg);
  examMapRoots[mapMode] = svg;
  return svg;
}

const examAnchorCache = {};
function examAnchor(root, id) {
  const key = id;
  if (examAnchorCache[key]) return examAnchorCache[key];
  const el = root.querySelector('[id="' + id + '"]');
  if (!el) return null;
  const b = el.getBBox();
  const center = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  let best = center;
  try {
    if (!el.isPointInFill(new DOMPoint(center.x, center.y))) {
      // 中心が陸地の外（海や隣の国）なら、陸地の中で中心に一番近い点を探す
      let bestD = Infinity;
      const N = 30;
      for (let r = 0; r <= N; r++) {
        for (let c = 0; c <= N; c++) {
          const x = b.x + (b.width * c) / N;
          const y = b.y + (b.height * r) / N;
          if (!el.isPointInFill(new DOMPoint(x, y))) continue;
          const d = Math.hypot(x - center.x, y - center.y);
          if (d < bestD) {
            bestD = d;
            best = { x, y };
          }
        }
      }
    }
  } catch (e) {
    /* isPointInFill が使えない環境では四角の中心を使う */
  }
  const res = { x: best.x, y: best.y, box: b };
  examAnchorCache[key] = res;
  return res;
}

function buildLabeledMap(m) {
  const root = examMapRoot(m.mapMode);
  if (!root) return null;
  const anchors = m.labels.map((l) => ({ l, a: examAnchor(root, l.id) })).filter((x) => x.a);
  if (anchors.length !== m.labels.length) return null;
  // 表示範囲：記号をつけた県・国の地方・地域に合わせる。
  // 地方・地域ごとの見やすい範囲は data/region-view-data.js に調整済みなので、それを使う。
  const isJp = m.mapMode === "japan";
  const pool = isJp ? JAPAN_PREFECTURES : WORLD_COUNTRIES;
  const regions = Array.from(new Set(m.labels.map((l) => (pool.find((e) => e.id === l.id) || {}).region).filter(Boolean)));
  const table = isJp ? (typeof JAPAN_REGION_VIEW !== "undefined" ? JAPAN_REGION_VIEW : null) : typeof WORLD_REGION_VIEW !== "undefined" ? WORLD_REGION_VIEW : null;
  const fullKey = isJp ? "全国" : "全世界";
  // 記号をつけた県・国だけが入る四角（余白つき）
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  anchors.forEach(({ a }) => {
    minX = Math.min(minX, a.box.x);
    minY = Math.min(minY, a.box.y);
    maxX = Math.max(maxX, a.box.x + a.box.width);
    maxY = Math.max(maxY, a.box.y + a.box.height);
  });
  const full = (root.getAttribute("viewBox") || "0 0 1000 600").split(/\s+/).map(Number);
  let dw = maxX - minX, dh = maxY - minY;
  const minW = full[2] * (isJp ? 0.2 : 0.16);
  if (dw < minW) { minX -= (minW - dw) / 2; dw = minW; }
  if (dh < minW * 0.8) { minY -= (minW * 0.8 - dh) / 2; dh = minW * 0.8; }
  const dyn = [minX - dw * 0.3, minY - dh * 0.3, dw * 1.6, dh * 1.6];
  let vb = dyn;
  if (table && typeof unionRegionViewBox === "function") {
    const regionVb = unionRegionViewBox(table, fullKey, regions);
    // 地方・地域の範囲が、記号のある場所よりずっと広い（九州・沖縄で沖縄に記号がない等）ときは、
    // 記号のある場所に寄せて拡大する
    vb = dyn[2] * dyn[3] < regionVb[2] * regionVb[3] * 0.45 ? dyn : regionVb;
  }
  const svg = root.cloneNode(true);
  svg.removeAttribute("id");
  svg.setAttribute("class", "exam-map");
  svg.setAttribute("viewBox", vb.join(" "));
  // 表示する枠の縦横比を viewBox と同じにする（枠の方が横長だと、まわりの国まで見えて地図が小さくなるため）
  const scale = 1000 / Math.max(vb[2], vb[3]);
  svg.setAttribute("width", Math.round(vb[2] * scale));
  svg.setAttribute("height", Math.round(vb[3] * scale));
  svg.querySelectorAll("path").forEach((p) => p.classList.remove("highlight", "correct", "wrong", "reveal-correct", "target"));
  const fs = Math.max(vb[2], vb[3]) * 0.062;
  // 記号どうしが近すぎるとき（ヨーロッパの小さな国など）は少しずつ押し広げ、
  // もとの位置とのあいだに細い線を引いて、どの県・国の記号か分かるようにする
  const pts = anchors.map(({ l, a }) => ({ l, cx: a.x, cy: a.y, x: a.x, y: a.y }));
  const minD = fs * 1.25;
  const margin = fs * 0.7;
  for (let iter = 0; iter < 300; iter++) {
    let moved = false;
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        let dx = pts[j].x - pts[i].x, dy = pts[j].y - pts[i].y;
        let d = Math.hypot(dx, dy);
        if (d >= minD) continue;
        moved = true;
        if (d < 1e-6) { dx = Math.cos(i + j); dy = Math.sin(i + j); d = 1; }
        const push = (minD - d) / 2 + 0.01;
        pts[i].x -= (dx / d) * push; pts[i].y -= (dy / d) * push;
        pts[j].x += (dx / d) * push; pts[j].y += (dy / d) * push;
      }
    }
    pts.forEach((p) => {
      p.x = Math.min(vb[0] + vb[2] - margin, Math.max(vb[0] + margin, p.x));
      p.y = Math.min(vb[1] + vb[3] - margin, Math.max(vb[1] + margin, p.y));
    });
    if (!moved) break;
  }
  pts.forEach((p) => {
    const path = svg.querySelector('[id="' + p.l.id + '"]');
    if (path) path.classList.add("exam-target");
    if (Math.hypot(p.x - p.cx, p.y - p.cy) > fs * 0.45) {
      svg.appendChild(svgEl("line", { x1: p.cx, y1: p.cy, x2: p.x, y2: p.y, class: "exam-leader", "stroke-width": fs * 0.06 }));
      svg.appendChild(svgEl("circle", { cx: p.cx, cy: p.cy, r: fs * 0.1, class: "exam-leader-dot" }));
    }
  });
  pts.forEach((p) => {
    svg.appendChild(svgEl("text", { x: p.x, y: p.y, "font-size": fs, class: "exam-map-letter", "text-anchor": "middle", "dominant-baseline": "central" }, p.l.letter));
  });
  return svg;
}

// =========================================================
// I．短文記述（自習プリントだけで使う。ブラウザでの自動採点はしない）
// 雨温図を見て、気候の特色の理由を書く。模範解答と採点のポイントをつける。
// =========================================================
const CLIMATE_WRITE = {
  japansea: {
    ask: "この都市で冬（11〜1月ごろ）の降水量が多くなるのはなぜか。「季節風」「山地」という語句を使って、簡潔に書きなさい。",
    model: "北西の季節風が日本海の上で水分をふくみ、山地にぶつかって雪を降らせるから。",
    point: "「季節風が（日本海で）水分をふくむ」ことと「山地にぶつかって雪（雨）を降らせる」ことが書けていれば正解。どちらか一方なら部分点。",
  },
  setouchi: {
    ask: "この都市で一年を通して降水量が少ないのはなぜか。「季節風」「山地」という語句を使って、簡潔に書きなさい。",
    model: "夏と冬の季節風が、どちらも山地にさえぎられるから。",
    point: "「季節風」が「山地にさえぎられる」ことが書けていれば正解。中国山地・四国山地などの名前はなくてもよい。",
  },
  inland: {
    ask: "この都市で一年を通して降水量が少なく、冬の寒さがきびしいのはなぜか。「海」「山」という語句を使って、簡潔に書きなさい。",
    model: "海から遠く、まわりを山に囲まれているため、季節風の影響を受けにくいから。",
    point: "「海から遠い」ことと「山に囲まれている」ことが書けていれば正解。",
  },
  pacific: {
    ask: "この都市で冬（12〜2月ごろ）の降水量が少ないのはなぜか。「季節風」「山地」という語句を使って、簡潔に書きなさい。",
    model: "冬の北西の季節風が山地をこえて、乾いた風になって吹いてくるから。",
    point: "「季節風が山地をこえる」ことと「乾いた風になる」ことが書けていれば正解。どちらか一方なら部分点。",
  },
  hokkaido: {
    ask: "この都市で6〜7月の降水量が少ないのはなぜか。「梅雨」という語句を使って、簡潔に書きなさい。",
    model: "梅雨の影響をほとんど受けないから。",
    point: "「梅雨の影響が小さい（ない）」ことが書けていれば正解。",
  },
  nansei: {
    ask: "この都市で一年中気温が高いのはなぜか。「緯度」という語句を使って、簡潔に書きなさい。",
    model: "緯度が低い（赤道に近い）ところにあるから。",
    point: "「緯度が低い」ことが書けていれば正解。「暖流（黒潮）の影響」を加えてもよい。",
  },
};
function genClimateWrite(scope) {
  const pool = climateInScope(scope).filter((c) => CLIMATE_WRITE[c.type]);
  if (pool.length === 0) return null;
  const c = exPick(pool);
  const w = CLIMATE_WRITE[c.type];
  return {
    exam: true,
    write: true,
    kind: "jp",
    pattern: "I",
    patternName: "短文記述",
    patternId: "jpClimWrite",
    prompt: `次のグラフは${c.city}（${prefName(c.pref)}）の雨温図である。${w.ask}`,
    material: climateMaterial(c, true),
    model: w.model,
    point: w.point,
    explanation: `${c.city}は${JP_CLIMATE_TYPES[c.type].name}。`,
    key: `I:${c.id}`,
    subjects: ["clim:" + c.id],
  };
}
// 世界：統計表を読んで、人口密度が最も高い国を答え、その理由を書く
function genWorldStatsWrite(scope) {
  const pool = statsInScope(scope);
  if (pool.length < 3) return null;
  const list = exSample(pool, Math.min(4, pool.length));
  const byDen = list.slice().sort((a, b) => density(b.id) - density(a.id));
  if (density(byDen[0].id) === density(byDen[1].id)) return null;
  const top = byDen[0];
  const headers = ["国", "面積（万km²）", "人口（万人）"];
  const rows = list.map((c) => [c.name, areaMan(WORLD_STATS[c.id].area).toFixed(1), fmtNum(man(WORLD_STATS[c.id].pop))]);
  return {
    exam: true,
    write: true,
    kind: "world",
    pattern: "I",
    patternName: "短文記述",
    patternId: "wdStatWrite",
    answerBoxLabel: "国名（　　　　　　　　）　理由：",
    prompt:
      "次の表の国のうち、人口密度（1km²あたりの人口）が最も高い国はどこか。国名を書き、そう判断した理由を「面積」「人口」という語句を使って、簡潔に書きなさい。",
    material: { type: "table", headers, rows, source: `${STAT_SOURCES.sekai}より作成。面積・人口は四捨五入。` },
    model: `${top.name}。面積のわりに人口が多い（人口÷面積の値が最も大きい）から。`,
    point: `国名が「${top.name}」であること。理由は「人口を面積で割った値が最も大きい」趣旨が書けていれば正解（参考：${byDen
      .map((c) => `${c.name}約${fmtNum(density(c.id))}人/km²`)
      .join("、")}）。`,
    explanation: "人口密度は「人口÷面積」で求める。",
    key: `I:world:${list.map((c) => c.id).sort().join(",")}`,
    subjects: list.map((c) => "stat:" + c.id),
  };
}

// 記述問題を作る（日本は雨温図、世界は統計表）。作れないときは null
function genWrite(scope) {
  const jpOk = scope.categories.some((x) => x === "jpMap" || x === "jpRegion");
  const wdOk = scope.categories.includes("worldMap");
  const gens = [];
  if (jpOk) gens.push(() => genClimateWrite(scope));
  if (wdOk) gens.push(() => genWorldStatsWrite(scope));
  for (const g of exShuffle(gens)) {
    for (let i = 0; i < 10; i++) {
      const q = g();
      if (q) return q;
    }
  }
  return null;
}
function examWritePossible(scope) {
  return !!genWrite(scope);
}
