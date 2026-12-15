// =========================================================
// 自習プリント生成ページ本体
// 「地方・地域を選ぶ → プリントが自動で組み立てられる」しくみです。
// 見た目のテンプレート文言を変えたいときは、renderWorksheetHTML() を見てください。
// =========================================================

// ---------- 小さな便利関数（app.js と同じもの） ----------
function randInt(n) {
  return Math.floor(Math.random() * n);
}
function randomItem(arr) {
  return arr[randInt(arr.length)];
}
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function sampleN(arr, n) {
  return shuffle(arr).slice(0, n);
}

// 都道府県名・国名の「県庁所在地／首都と同じ名前か」を調べるための下ごしらえ
function stripAreaSuffix(name) {
  return name.replace(/(都|道|府|県)$/, "");
}
function stripCitySuffix(name) {
  return name.replace(/(市|区)$/, "");
}

// 県名と県庁所在地（国名と首都）がほぼ同じ文字だと、逆読み・組み合わせ系の問題で
// 答えが文章にそのまま出てしまうため、そうした項目は対象からはずす。
// 完全一致だけでなく、首都名が国名をそのまま含む場合（メキシコ→メキシコシティ等）も対象。
function isNameCapitalObvious(item) {
  return (
    stripAreaSuffix(item.name) === stripCitySuffix(item.capital) ||
    item.capital.includes(item.name) ||
    item.name.includes(item.capital)
  );
}
// 候補が1つもなくなっても、答えが露骨になる項目まで戻して無理に使わない
function nonObviousItems(pool) {
  return pool.filter((it) => !isNameCapitalObvious(it));
}

// ○×問題で「まちがった方」を見せるときも、同じ地方・地域からの方が
// 単純な遠い県名・国名の入れ替えより、まぎらわしく・実践的になる
// 同じ地方・地域に候補があれば必ずそこから選ぶ（100%）。
// 候補がまったくない（北海道など）ときだけ全国・全世界から選ぶ。
function pickMaruBatsuDonor(pool, exclude) {
  const sameRegion = pool.filter((x) => x.id !== exclude.id && x.region === exclude.region);
  if (sameRegion.length) return randomItem(sameRegion);
  return randomItem(pool.filter((x) => x.id !== exclude.id));
}

// 「★まず知っていること」で見せる、県・国の名前を軽い感じにする
// （北海道はそのまま。それ以外は「〜県／都／府」を省く）
function warmupName(kindDef, it) {
  if (kindDef.mapMode !== "japan") return it.name;
  if (it.name === "北海道") return it.name;
  return stripAreaSuffix(it.name);
}

// 4〜6個くらいに絞って、聞いたことがあるか○をつけてもらう名前を選ぶ
// 県・国を自分で選んだとき（isCustomArea）は、選んだ名前をそのまま出すと白地図の答えに
// なってしまうため、選んでいない県・国の中から出す。
function pickWarmupNames(kindDef, items, isCustomArea) {
  if (isCustomArea) {
    const chosen = new Set(items.map((it) => it.id));
    const others = kindDef.pool.filter((it) => !chosen.has(it.id));
    if (others.length) return sampleN(others, Math.min(5, others.length)).map((it) => warmupName(kindDef, it));
  }
  const source = items.length > 6 ? sampleN(items, 5) : items;
  return source.map((it) => warmupName(kindDef, it));
}

// ---------- 選択範囲の設定 ----------
// kind ごとに、使うデータやラベルをまとめておく
const WORKSHEET_KIND = {
  jp: {
    pool: JAPAN_PREFECTURES,
    regions: JAPAN_REGIONS,
    featurePool: JP_FEATURE_POOL,
    regionFeatures: JP_REGION_FEATURES,
    regionAvoid: JP_REGION_AVOID,
    regionView: JAPAN_REGION_VIEW,
    fullViewKey: "全国",
    areaWord: "地方",
    unitWord: "都道府県",
    itemWord: "都道府県",
    capitalWord: "都道府県庁所在地",
    mapMode: "japan",
  },
  world: {
    pool: WORLD_COUNTRIES,
    regions: WORLD_REGIONS,
    featurePool: WORLD_FEATURE_POOL,
    regionFeatures: WORLD_REGION_FEATURES,
    regionAvoid: WORLD_REGION_AVOID,
    regionView: WORLD_REGION_VIEW,
    fullViewKey: "全世界",
    areaWord: "地域",
    unitWord: "か国",
    itemWord: "国",
    capitalWord: "首都",
    mapMode: "world",
  },
};

// ---------- 特徴を選ぼうコーナー ----------
function buildFeatureSection(kindDef, items) {
  // 選ばれた項目がどの地方・地域に属しているかを集めて、正解タグの候補にする
  const coveredRegions = Array.from(new Set(items.map((it) => it.region)));
  let trueTagsFull = [];
  const avoidTags = [];
  coveredRegions.forEach((r) => {
    (kindDef.regionFeatures[r] || []).forEach((tag) => {
      if (!trueTagsFull.includes(tag)) trueTagsFull.push(tag);
    });
    ((kindDef.regionAvoid && kindDef.regionAvoid[r]) || []).forEach((tag) => {
      if (!avoidTags.includes(tag)) avoidTags.push(tag);
    });
  });
  if (trueTagsFull.length === 0) trueTagsFull = sampleN(kindDef.featurePool, 3); // 保険
  const trueTags = sampleN(trueTagsFull, Math.min(3, trueTagsFull.length));

  // 複数の地方・地域をまたぐ選択のとき、選ばれなかった「本当は当てはまるタグ」や、
  // 「正解ではないがその地方にも実は当てはまる」タグ（avoidTags）が
  // まぎらわしい不正解として出てしまわないよう、候補から完全に除外する。
  // 3地域以上を選ぶと安全な候補が5個に届かないことがあるが、そのときは
  // 無理に5個そろえようとせず、安全な候補が少ないなら少ないままにする
  // （数をそろえるより、まぎらわしくない・正解が一意であることを優先する）。
  let decoyPool = kindDef.featurePool.filter((t) => !trueTagsFull.includes(t) && !avoidTags.includes(t));
  if (decoyPool.length === 0) {
    // 安全な候補が本当に1つもないときだけ、最後の手段として avoidTags を許す
    decoyPool = kindDef.featurePool.filter((t) => !trueTagsFull.includes(t));
  }
  const decoys = sampleN(decoyPool, Math.min(5, decoyPool.length));
  const options = shuffle([...trueTags, ...decoys]);
  const letters = "ABCDEFGH";
  const labeled = options.map((label, i) => ({ letter: letters[i], label }));
  const correctLetters = labeled.filter((o) => trueTags.includes(o.label)).map((o) => o.letter);

  return { labeled, trueTags, correctLetters };
}

// ---------- ○×問題（3段階） ----------
// 長さnの「true/false の割り当てパターン」を作る。
// 半分ずつになるように決めてからシャッフルするので、運まかせで偏ることがない。
function balancedBooleans(n) {
  const trueCount = Math.round(n / 2);
  const arr = [];
  for (let i = 0; i < n; i++) arr.push(i < trueCount);
  return shuffle(arr);
}

function buildTrueFalseSet(kindDef, items, allPool) {
  const questions = [];

  // やさしい：地方・地域の所属　と　県庁所在地／首都　を、重複なく組み合わせて出す
  const easyCombos = [];
  items.forEach((item) => {
    easyCombos.push({ item, type: "region" });
    easyCombos.push({ item, type: "capital" });
  });
  const chosenCombos = sampleN(easyCombos, Math.min(6, easyCombos.length));
  const easyAnswers = balancedBooleans(chosenCombos.length);
  chosenCombos.forEach(({ item, type }, i) => {
    const isTrue = easyAnswers[i];
    if (type === "region") {
      const shownRegion = isTrue ? item.region : randomItem(kindDef.regions.filter((r) => r !== item.region));
      questions.push({
        level: "やさしい",
        statement: `${item.name}は${shownRegion}${kindDef.areaWord === "地方" ? "地方" : ""}にある`,
        isTrue,
        explanation: `${item.name}は${item.region}${kindDef.areaWord === "地方" ? "地方" : ""}`,
      });
    } else {
      const shownCapital = isTrue ? item.capital : pickMaruBatsuDonor(allPool, item).capital;
      questions.push({
        level: "やさしい",
        statement: `${item.name}の${kindDef.capitalWord}は「${shownCapital}」である`,
        isTrue,
        explanation: `${item.name}の${kindDef.capitalWord}は${item.capital}`,
      });
    }
  });

  // 少し考える：県庁所在地／首都の「逆読み」（○○市が県庁所在地なのはどこ？）
  // 県名と県庁所在地がほぼ同じ県・国は、文章に答えがそのまま出てしまうので使わない。
  const reversePool = nonObviousItems(items);
  const reverseCount = Math.min(2, reversePool.length);
  const reverseItems = sampleN(reversePool, reverseCount);
  const reverseAnswers = balancedBooleans(reverseCount);
  reverseItems.forEach((item, i) => {
    const isTrue = reverseAnswers[i];
    const shownName = isTrue ? item.name : pickMaruBatsuDonor(allPool, item).name;
    questions.push({
      level: "少し考える",
      statement: `${kindDef.capitalWord}が${item.capital}なのは${shownName}である`,
      isTrue,
      explanation: `${kindDef.capitalWord}が${item.capital}なのは${item.name}`,
    });
  });

  if (items.length >= 2) {
    const [a, b] = sampleN(items, 2);
    const wantTrue = Math.random() < 0.5;
    let partner = b;
    if (!wantTrue) {
      const outside = allPool.filter((x) => x.region !== a.region);
      if (outside.length) partner = randomItem(outside);
    }
    questions.push({
      level: "少し考える",
      statement: `${a.name}と${partner.name}は同じ${kindDef.areaWord}にある`,
      isTrue: partner.region === a.region,
      explanation: `${a.name}は${a.region}、${partner.name}は${partner.region}`,
    });
  }

  return questions;
}

// 考える：2つの県・国の県庁所在地／首都を同時に問う「組み合わせ確認」の問題。
// 出題する2つ（a・b）は必ず選んだ範囲内から選ぶ（範囲外の県・国を主役にしない）。
// 県名と県庁所在地がほぼ同じ県・国は見た目だけで分かってしまうため主役からはずす。
// ×にするときの「借りてくる県庁所在地／首都」は、値だけを差し替える演出であり
// 範囲外の県・国名を問題文の主役として出すわけではないため、まぎらわしさを優先して
// 全国／全世界プールから選ぶ（できれば同じ地方・地域を優先する）。
function buildHardQuestion(kindDef, items, allPool) {
  const candidates = items.filter((it) => !isNameCapitalObvious(it));
  if (candidates.length < 2) {
    return {
      level: "考える",
      statement: `${kindDef.areaWord}や${kindDef.itemWord}によって、人口・地形・産業などの特徴はちがう`,
      isTrue: true,
      explanation: `どの${kindDef.itemWord}にもそれぞれちがう特徴がある`,
    };
  }
  const [a, b] = sampleN(candidates, 2);
  const isTrue = Math.random() < 0.5;
  let shownA = a.capital;
  let shownB = b.capital;
  if (!isTrue) {
    const corruptA = Math.random() < 0.5;
    const target = corruptA ? a : b;
    const donorPool = allPool.filter((x) => x.id !== a.id && x.id !== b.id);
    const donor = pickMaruBatsuDonor(donorPool, target);
    if (corruptA) shownA = donor.capital;
    else shownB = donor.capital;
  }
  return {
    level: "考える",
    statement: `${a.name}の${kindDef.capitalWord}は${shownA}、${b.name}の${kindDef.capitalWord}は${shownB}である`,
    isTrue,
    explanation: `${a.name}の${kindDef.capitalWord}は${a.capital}、${b.name}の${kindDef.capitalWord}は${b.capital}`,
  };
}

// ---------- 白地図（対象だけを塗った地図） ----------
let printJapanMapRoot = null;
let printWorldMapRoot = null;

// getBBox()で正しく座標を計算するには、SVGが実際に文書に挿入されている必要があるため、
// 画面には見えない場所に置いておく専用のコンテナを1つ用意する
let hiddenMapHolder = null;
function getHiddenMapHolder() {
  if (!hiddenMapHolder) {
    hiddenMapHolder = document.createElement("div");
    hiddenMapHolder.style.position = "absolute";
    hiddenMapHolder.style.width = "0";
    hiddenMapHolder.style.height = "0";
    hiddenMapHolder.style.overflow = "hidden";
    document.body.appendChild(hiddenMapHolder);
  }
  return hiddenMapHolder;
}

// SVGデータが読み込めているか（中身が空でないか）を確かめてから使う
function ensurePrintMap(mapMode) {
  if (mapMode === "japan") {
    if (printJapanMapRoot === null && typeof JAPAN_MAP_SVG === "string" && JAPAN_MAP_SVG.length > 0) {
      const wrap = document.createElement("div");
      wrap.innerHTML = JAPAN_MAP_SVG;
      const svg = wrap.firstElementChild;
      if (svg && svg.querySelector("path")) {
        getHiddenMapHolder().appendChild(svg);
        printJapanMapRoot = svg;
      }
    }
    return printJapanMapRoot;
  }
  if (printWorldMapRoot === null && typeof WORLD_MAP_SVG === "string" && WORLD_MAP_SVG.length > 0) {
    const wrap = document.createElement("div");
    wrap.innerHTML = WORLD_MAP_SVG;
    const svg = wrap.firstElementChild;
    if (svg && svg.querySelector("path")) {
      getHiddenMapHolder().appendChild(svg);
      printWorldMapRoot = svg;
    }
  }
  return printWorldMapRoot;
}

// 選んだ項目だけから、地図の表示範囲（viewBox）をその場で計算する
// （プリセットの地方・地域名に当てはまらない、県・国をまたいだ独自選択のとき用）
function computeDynamicViewBox(svg, ids, pad, fallback) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  ids.forEach((id) => {
    const el = svg.querySelector('[id="' + id + '"]');
    if (!el) return;
    const b = el.getBBox();
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  });
  if (!isFinite(minX)) return fallback;
  const w = maxX - minX;
  const h = maxY - minY;
  const padX = w * pad;
  const padY = h * pad;
  return [minX - padX, minY - padY, w + padX * 2, h + padY * 2];
}

function pickPrintViewBox(kindDef, svg, items, coveredRegions, forceFullView) {
  const full = kindDef.regionView[kindDef.fullViewKey];
  if (forceFullView || items.length === kindDef.pool.length) return full; // 「全国／全世界」
  if (coveredRegions.length === 1) return kindDef.regionView[coveredRegions[0]] || full;
  // 複数の地方・地域をまたぐ選択のときは、選んだ項目だけからその場で拡大範囲を計算する。
  // ただし、選んだ地方・地域が離れすぎていて全体表示とほぼ変わらない大きさになる
  // ときは、無理に拡大せず全体表示にする（region-view-data.js と同じ考え方）。
  const box = computeDynamicViewBox(svg, items.map((it) => it.id), 0.3, full);
  const boxArea = box[2] * box[3];
  const fullArea = full[2] * full[3];
  if (boxArea / fullArea > REGION_UNION_MAX_AREA_RATIO) return full;
  return box;
}

// 白地図の上に、答えの書き込み欄と対応する番号（1,2,3…）を表示する
// 位置の計算は「文書に挿入済み」の root から行う（クローン直後の svg では
// getBBox() がまだ正しい値を返さないため）
// 小さい国が集まっている地域（ヨーロッパ・中米など）で番号どうしが重なって
// 読めなくならないよう、近すぎる番号は少しずつ押し広げて離す。
// 国の中心から大きく離れた番号には、どの国の番号か分かるように細い線と点を付ける。
function spreadMapLabels(pts, minDist, bounds) {
  for (let iter = 0; iter < 400; iter++) {
    let moved = false;
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        let dx = pts[j].x - pts[i].x;
        let dy = pts[j].y - pts[i].y;
        let d = Math.hypot(dx, dy);
        if (d >= minDist) continue;
        moved = true;
        if (d < 1e-6) {
          const angle = (j - i) * 2.4; // まったく同じ位置のときは、番号ごとに別の向きへ逃がす
          dx = Math.cos(angle);
          dy = Math.sin(angle);
          d = 1;
        }
        const push = (minDist - d) / 2 + 0.01;
        const ux = dx / d;
        const uy = dy / d;
        pts[i].x -= ux * push;
        pts[i].y -= uy * push;
        pts[j].x += ux * push;
        pts[j].y += uy * push;
      }
    }
    pts.forEach((p) => {
      p.x = Math.min(bounds.maxX, Math.max(bounds.minX, p.x));
      p.y = Math.min(bounds.maxY, Math.max(bounds.minY, p.y));
    });
    if (!moved) break;
  }
}

// 番号を置く基準の位置を、その国・県の「陸地の中で、ふちから一番遠い点」にする。
// （外接する四角の中心だと、島が遠くにある国（ポルトガルなど）では海の上に、
// 　細長く曲がった国（ノルウェーなど）では隣の国の上に番号が乗ってしまうため）
// 地図の座標で計算するので、表示範囲（viewBox）が変わっても同じ結果を使い回せる。
const labelAnchorCache = new Map();

function findLabelAnchor(el, id) {
  if (labelAnchorCache.has(id)) return labelAnchorCache.get(id);
  const b = el.getBBox();
  const center = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  let anchor = center;
  try {
    const N = 48;
    const step = Math.max(b.width, b.height) / N;
    const cols = Math.ceil(b.width / step) + 1;
    const rows = Math.ceil(b.height / step) + 1;
    const depth = [];
    for (let r = 0; r < rows; r++) {
      depth.push([]);
      for (let c = 0; c < cols; c++) {
        const inside = el.isPointInFill(new DOMPoint(b.x + c * step, b.y + r * step));
        depth[r].push(inside ? Infinity : 0);
      }
    }
    // 「一番近い陸地の外」までの距離を、上下左右への2回の走査で求める
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (depth[r][c] === 0) continue;
        const up = r > 0 ? depth[r - 1][c] : 0;
        const left = c > 0 ? depth[r][c - 1] : 0;
        depth[r][c] = Math.min(depth[r][c], up + 1, left + 1);
      }
    }
    let best = 0;
    let bestDist = Infinity;
    for (let r = rows - 1; r >= 0; r--) {
      for (let c = cols - 1; c >= 0; c--) {
        if (depth[r][c] === 0) continue;
        const down = r < rows - 1 ? depth[r + 1][c] : 0;
        const right = c < cols - 1 ? depth[r][c + 1] : 0;
        depth[r][c] = Math.min(depth[r][c], down + 1, right + 1);
        const x = b.x + c * step;
        const y = b.y + r * step;
        const dist = Math.hypot(x - center.x, y - center.y);
        if (depth[r][c] > best || (depth[r][c] === best && dist < bestDist)) {
          best = depth[r][c];
          bestDist = dist;
          anchor = { x, y };
        }
      }
    }
  } catch (e) {
    // isPointInFill が使えない環境では、これまでどおり四角の中心を使う
  }
  labelAnchorCache.set(id, anchor);
  return anchor;
}

function addMapNumbers(root, targetSvg, items, viewBox) {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const size = Math.max(viewBox[2], viewBox[3]);
  // 番号の大きさは、小国が集まる地域（東南アジアのインドシナ半島など）でも
  // 数字どうしの間に余白ができるよう、やや小さめにしている
  const fontSize = size * 0.036;
  const pts = [];
  items.forEach((it, i) => {
    const el = root.querySelector('[id="' + it.id + '"]');
    if (!el) return;
    const { x: cx, y: cy } = findLabelAnchor(el, it.id);
    pts.push({ n: i + 1, cx, cy, x: cx, y: cy });
  });

  const margin = fontSize * 0.6;
  spreadMapLabels(pts, fontSize * 1.6, {
    minX: viewBox[0] + margin,
    minY: viewBox[1] + margin,
    maxX: viewBox[0] + viewBox[2] - margin,
    maxY: viewBox[1] + viewBox[3] - margin,
  });

  // 線と点を先に描いて、番号の文字がその上に重なるようにする
  pts.forEach((p) => {
    if (Math.hypot(p.x - p.cx, p.y - p.cy) <= fontSize * 0.45) return;
    const line = document.createElementNS(SVG_NS, "line");
    line.setAttribute("x1", p.cx);
    line.setAttribute("y1", p.cy);
    line.setAttribute("x2", p.x);
    line.setAttribute("y2", p.y);
    line.setAttribute("stroke", "#111827");
    line.setAttribute("stroke-width", fontSize * 0.07);
    line.setAttribute("class", "map-leader");
    targetSvg.appendChild(line);
    const dot = document.createElementNS(SVG_NS, "circle");
    dot.setAttribute("cx", p.cx);
    dot.setAttribute("cy", p.cy);
    dot.setAttribute("r", fontSize * 0.12);
    dot.setAttribute("fill", "#111827");
    dot.setAttribute("class", "map-leader");
    targetSvg.appendChild(dot);
  });
  pts.forEach((p) => {
    const text = document.createElementNS(SVG_NS, "text");
    text.setAttribute("x", p.x);
    text.setAttribute("y", p.y);
    text.setAttribute("class", "map-number");
    text.setAttribute("font-size", fontSize);
    text.textContent = String(p.n);
    targetSvg.appendChild(text);
  });
}

function renderBlankMap(container, kindDef, items, coveredRegions, forceFullView) {
  const root = ensurePrintMap(kindDef.mapMode);
  container.innerHTML = "";
  if (!root) {
    const msg = document.createElement("p");
    msg.className = "map-error";
    msg.textContent = "地図を読み込めませんでした。ページを再読み込みしてください。";
    container.appendChild(msg);
    return;
  }
  const svg = root.cloneNode(true);
  const ids = new Set(items.map((it) => it.id));
  svg.querySelectorAll("path").forEach((p) => {
    p.classList.remove("highlight");
    if (ids.has(p.id)) p.classList.add("target");
  });
  const viewBox = pickPrintViewBox(kindDef, root, items, coveredRegions, forceFullView);
  svg.setAttribute("viewBox", viewBox.join(" "));
  addMapNumbers(root, svg, items, viewBox);
  container.appendChild(svg);
}

// ---------- 国旗クイズ（世界のみ） ----------
// 都道府県には国旗にあたるものがないため、日本地理のプリントには出さない。
const FLAG_QUIZ_MAX = 6; // 紙面がごちゃごちゃしすぎないよう、多いときは何個かに絞る

function buildFlagQuizSection(kindDef, items) {
  if (kindDef.mapMode !== "world") return null;
  const quizItems = items.length > FLAG_QUIZ_MAX ? sampleN(items, FLAG_QUIZ_MAX) : items;
  return { items: quizItems };
}

// ①白地図②国旗クイズ（世界のみ）③特徴④○×⑤振り返り、のように、
// 日本地理・世界地理で章の数が変わっても番号がズレないよう、その場で計算する
const SECTION_CIRCLED_NUMBERS = ["①", "②", "③", "④", "⑤", "⑥"];

function computeSectionNumbers(hasFlagQuiz) {
  const order = ["map", hasFlagQuiz ? "flags" : null, "features", "tf", "reflect"].filter(Boolean);
  const numbers = {};
  order.forEach((key, i) => {
    numbers[key] = SECTION_CIRCLED_NUMBERS[i];
  });
  return numbers;
}

// 選んだ項目が、いくつかの地方・地域を「まるごと」選んだ結果と一致するかどうか
// （一致すれば見出しに地方・地域名を、そうでなければ個別の県・国名を使う）
function isFullRegionUnion(kindDef, items, coveredRegions) {
  const wholeRegionCount = coveredRegions.reduce(
    (sum, r) => sum + kindDef.pool.filter((it) => it.region === r).length,
    0
  );
  return items.length === wholeRegionCount;
}

// ---------- プリント全体を組み立てる ----------
function buildWorksheet(kindKey, items, forceFullView) {
  const kindDef = WORKSHEET_KIND[kindKey];
  const coveredRegions = Array.from(new Set(items.map((it) => it.region)));
  // 「地方・地域をまるごと選んだか」を、地方・地域が1つだけかどうかより先に判定する。
  // （先に coveredRegions.length===1 を見てしまうと、同じ地方の一部だけを
  // 　個別選択した場合でも地方名になってしまっていたため）
  const areaName =
    forceFullView || items.length === kindDef.pool.length
      ? kindDef.fullViewKey
      : isFullRegionUnion(kindDef, items, coveredRegions)
      ? coveredRegions.join("・")
      : `選んだ${kindDef.itemWord}`; // 県・国名を並べると、白地図の答えが問題文に出てしまうため

  const feature = buildFeatureSection(kindDef, items);
  const flagQuiz = buildFlagQuizSection(kindDef, items);
  const easyMedium = buildTrueFalseSet(kindDef, items, kindDef.pool);
  const hard = buildHardQuestion(kindDef, items, kindDef.pool);
  const allQuestions = [...easyMedium, hard];

  return { kindKey, kindDef, items, coveredRegions, areaName, feature, flagQuiz, allQuestions, forceFullView: !!forceFullView };
}

// ---------- 画面への描画 ----------
function renderWorksheet(sheet) {
  const { kindDef, items, coveredRegions, areaName, feature, flagQuiz, allQuestions, forceFullView } = sheet;
  const nums = computeSectionNumbers(!!flagQuiz);

  document.getElementById("sheet-title").textContent = `${areaName}　学習プリント`;
  document.getElementById("answer-title").textContent = `${areaName}　学習プリント（解答編）　なまえ（　　　　　　　　）`;
  const isCustomArea = areaName === `選んだ${kindDef.itemWord}`;
  document.getElementById("sheet-goal").textContent = isCustomArea
    ? `【目標】${areaName}の位置と特徴を理解する`
    : kindDef.mapMode === "japan"
    ? `【目標】${areaName}の地域構成・特徴を理解する`
    : `【目標】${areaName}の国・地域の位置と特徴を理解する`;

  document.getElementById("sheet-warmup-area").textContent = areaName;
  const namesEl = document.getElementById("sheet-warmup-names");
  namesEl.innerHTML = "";
  pickWarmupNames(kindDef, items, isCustomArea).forEach((name) => {
    const span = document.createElement("span");
    span.className = "chip-box";
    span.textContent = name;
    namesEl.appendChild(span);
  });

  document.getElementById("sheet-map-heading").textContent = `${nums.map} 白地図（10分）`;
  renderBlankMap(document.getElementById("sheet-map"), kindDef, items, coveredRegions, forceFullView);

  const listEl = document.getElementById("sheet-map-list");
  listEl.innerHTML = "";
  items.forEach((it, i) => {
    const li = document.createElement("li");
    li.textContent = `${i + 1}. ${"　".repeat(10)}`;
    listEl.appendChild(li);
  });
  document.getElementById("sheet-map-instruction").textContent =
    kindDef.mapMode === "japan"
      ? `【やること】地図の番号と同じ数字の欄に、${kindDef.unitWord}の名前を書く（予想でOK）`
      : `【やること】地図の番号と同じ数字の欄に、国の名前を書く（予想でOK）`;

  const flagSectionEl = document.getElementById("sheet-flag-section");
  if (flagQuiz) {
    flagSectionEl.classList.remove("hidden");
    document.getElementById("sheet-flag-heading").textContent = `${nums.flags} 国旗クイズ（5分）`;
    document.getElementById("sheet-flag-instruction").textContent = "【やること】国旗を見て、国の名前を書く（予想でOK）";
    const flagsEl = document.getElementById("sheet-flags");
    flagsEl.innerHTML = "";
    flagQuiz.items.forEach((it, i) => {
      const box = document.createElement("div");
      box.className = "flag-quiz-item";
      const img = document.createElement("img");
      img.src = `assets/flags/${it.id}.svg`;
      img.alt = `${it.name}の国旗`;
      img.className = "flag-quiz-img";
      img.onerror = () => {
        img.onerror = null;
        const fallback = document.createElement("span");
        fallback.className = "flag-fallback";
        fallback.textContent = "国旗画像を表示できません";
        img.replaceWith(fallback);
      };
      const label = document.createElement("div");
      label.className = "flag-quiz-blank";
      label.textContent = `${i + 1}. ${"　".repeat(8)}`;
      box.appendChild(img);
      box.appendChild(label);
      flagsEl.appendChild(box);
    });
  } else {
    flagSectionEl.classList.add("hidden");
  }

  document.getElementById("sheet-feature-heading").textContent = `${nums.features} 特徴を選ぼう（5分）`;
  const featEl = document.getElementById("sheet-features");
  featEl.innerHTML = "";
  feature.labeled.forEach((o) => {
    const span = document.createElement("span");
    span.className = "feat-chip";
    span.textContent = `${o.letter} ${o.label}`;
    featEl.appendChild(span);
  });
  document.getElementById("sheet-feature-instruction").textContent =
    `→　${areaName}に特に当てはまるものを3つ選ぼう（　　）（　　）（　　）`;

  document.getElementById("sheet-tf-heading").textContent = `${nums.tf} ○×問題（10分）`;
  document.getElementById("sheet-reflect-heading").textContent = `${nums.reflect} 振り返り`;

  const qList = document.getElementById("sheet-questions");
  qList.innerHTML = "";
  let levelShown = "";
  allQuestions.forEach((q, i) => {
    if (q.level !== levelShown) {
      levelShown = q.level;
      const h = document.createElement("div");
      h.className = "level-heading";
      h.textContent = `＜${q.level}問題＞`;
      qList.appendChild(h);
    }
    const p = document.createElement("div");
    p.className = "q-line";
    p.textContent = `${i + 1}　${q.statement}（　　）`;
    qList.appendChild(p);
  });

  // 解答
  const mapAnswer = document.getElementById("answer-map");
  mapAnswer.textContent = `地図：${items.map((it) => it.name).join("・")}`;

  const flagAnswerEl = document.getElementById("answer-flags");
  if (flagQuiz) {
    flagAnswerEl.textContent = `国旗：${flagQuiz.items.map((it, i) => `${i + 1}.${it.name}`).join("　")}`;
  } else {
    flagAnswerEl.textContent = "";
  }

  const featAnswer = document.getElementById("answer-features");
  featAnswer.textContent = `特徴：${feature.correctLetters.join("・")}（${feature.trueTags.join("・")}）`;

  const qAnswer = document.getElementById("answer-questions");
  qAnswer.innerHTML = "";
  allQuestions.forEach((q, i) => {
    const span = document.createElement("span");
    span.className = "answer-item";
    span.textContent = q.isTrue ? `${i + 1}〇` : `${i + 1}×→${q.explanation}`;
    qAnswer.appendChild(span);
  });

  document.getElementById("sheet-map-criteria").textContent =
    `${nums.map}地図：${items.length}${kindDef.unitWord}を地図に配置しようとしていれば○（だいたいでOK）`;

  const flagCriteriaEl = document.getElementById("sheet-flag-criteria");
  if (flagQuiz) {
    const fn = flagQuiz.items.length;
    const flagHigh = Math.max(1, Math.ceil(fn * 0.6));
    flagCriteriaEl.textContent = `${nums.flags}国旗：${fn}問中${flagHigh}問以上正解していれば○（予想でも近い形が分かればOK）`;
  } else {
    flagCriteriaEl.textContent = "";
  }

  document.getElementById("sheet-feature-criteria").textContent =
    `${nums.features}特徴：3つ選べていれば○（解答例と違っても、理由が説明できればOK）`;

  const total = allQuestions.length;
  const highLine = Math.max(1, Math.ceil(total * 0.8));
  const midLine = Math.max(1, Math.ceil(total * 0.5));
  document.getElementById("sheet-tf-criteria").textContent =
    `${nums.tf}○×：${total}問中${highLine}問以上正解していれば○、${midLine}〜${highLine - 1}問△、それ以下×`;

  document.getElementById("sheet-reflect-criteria").textContent = `${nums.reflect}振り返り：何か書いていれば○`;

  document.getElementById("screen-select").classList.add("hidden");
  document.getElementById("screen-sheet").classList.remove("hidden");
}

// ---------- 選択画面のロジック ----------
function getItemsByRegion(kindKey, region) {
  return WORKSHEET_KIND[kindKey].pool.filter((it) => it.region === region);
}
function getItemsByIds(kindKey, ids) {
  const idSet = new Set(ids);
  return WORKSHEET_KIND[kindKey].pool.filter((it) => idSet.has(it.id));
}

let lastExamRecord = null; // 試作：直前のプリントの入試型問題の〈型・題材・資料〉
let lastSelection = null; // { kindKey, items, forceFullView, format, examCount } を覚えておいて「作り直す」で使う
const OVERVIEW_SAMPLE_SIZE = 10; // 「日本全国／世界全体」で一度に書き込む数（全部だと多すぎるため）

function generateFor(kindKey, items, forceFullView, format, examCount, answerMode) {
  if (items.length === 0) return;
  format = format || getPrintFormat();
  examCount = examCount || getExamCount();
  answerMode = answerMode || getPrintAnswerMode();
  const scope = examScopeForPrint(kindKey, items, forceFullView);
  // 基礎のプリント（白地図など）を先に組み立てる。用語記述の答えが、基礎の部分の文字（○×の文など）に
  // 出ていないかを調べるため
  const sheet = buildWorksheet(kindKey, items, forceFullView);
  // 試作：同じ範囲・同じ形式・同じ問題数で作り直したときは、直前のプリントと型・題材を変える
  const selKey = JSON.stringify([kindKey, items.map((it) => it.id).sort(), !!forceFullView, format, examCount, answerMode]);
  const prev = lastExamRecord && lastExamRecord.selKey === selKey ? lastExamRecord : null;
  const plan = buildPrintPlan(scope, format, examCount, answerMode, sheet, prev);
  if (plan && plan.kind === "exam") {
    const exQs = plan.questions.filter((q) => !q.term);
    lastExamRecord = { selKey, sigs: exQs.map(examSigOf), topics: exQs.map(examTopicOf), types: exQs.map((q) => q.patternId), termKeys: plan.questions.filter((q) => q.term).map((q) => q.key), round: prev ? prev.round + 1 : 1 };
    lastExamRecord.questions = exQs; // 検品用（ブラウザの開発ツールから見られる）
  }
  if (plan && plan.questions.length === 0) {
    // 勝手に別の範囲から作らず、案内だけ出す
    showSelectMessage(
      kindKey,
      format === "basic"
        ? "選んだ範囲では、用語記述の問題を作れません。地方・地域を増やすか、解答形式を「選択問題のみ」にしてください。"
        : "選んだ範囲では、高校入試型の問題を作れません。地方・地域を増やすか、「基礎確認型」を選んでください。"
    );
    return;
  }
  showSelectMessage(kindKey, "");
  lastSelection = { kindKey, items, forceFullView: !!forceFullView, format, examCount, answerMode };
  renderWorksheet(sheet);
  renderExamPart(sheet, format, plan, answerMode);
}

function getPrintAnswerMode() {
  const el = document.querySelector('input[name="print-answer"]:checked');
  return el ? el.value : "mixed";
}

// 基礎の部分のうち、生徒に見える文字（ウォームアップの県・国名、特徴の選択肢、○×の文）
function basicVisibleText(sheet, includeFeatTf) {
  const parts = [sheet.items.map((it) => it.name).join(" ")];
  if (includeFeatTf) {
    parts.push(sheet.feature.labeled.map((o) => o.label).join(" "));
    parts.push(sheet.allQuestions.map((q) => q.statement).join(" "));
  }
  return parts.join("\n");
}

const TERM_SHARE_PRINT = 0.3; // 選択＋用語記述では、およそ3割を用語記述にする
const BASIC_TERM_COUNT = { mixed: 5, term: 10 }; // 基礎確認型のプリントに入れる用語記述の数

// プリントに入れる問題の一覧を決める（null＝基礎のプリントだけ）
function buildPrintPlan(scope, format, examCount, answerMode, sheet, prev) {
  if (format === "basic") {
    if (answerMode === "choice") return null;
    const n = BASIC_TERM_COUNT[answerMode];
    const exposed = basicVisibleText(sheet, answerMode !== "term");
    const terms = buildTermList(scope, "basic", n, exposed, []);
    return { questions: terms, requested: n, writeNote: "", kind: "terms" };
  }
  const n = format === "mix" ? Math.max(2, Math.round(examCount / 2)) : examCount;
  // 理由を説明する短文記述（I）は「選んだ問題数が6問以上」のときに入れる。
  // Ver.2.2：「選択問題のみ」では記述を入れない（記述を強制しない）
  const wantWrite = examCount >= EXAM_WRITE_MIN && answerMode !== "choice";
  // 採点する問題（選択・用語記述）の数のうち、およそ3割を用語記述にする（理由の記述は数に入れない）
  const scoredN = n - (wantWrite ? 1 : 0);
  const termN =
    answerMode === "term" ? scoredN : answerMode === "mixed" ? Math.max(1, Math.floor(scoredN * TERM_SHARE_PRINT + 0.4)) : 0;
  const choiceN = Math.max(0, scoredN - termN);
  // 「選択問題のみ」では、前後の変化を記述では出さない（選択問題として出す）
  if (typeof examAllowChangeWrite !== "undefined") examAllowChangeWrite = answerMode !== "choice";
  const exam = prev ? buildExamSetVaried(scope, choiceN + (wantWrite ? 1 : 0), wantWrite, prev) : buildExamSet(scope, choiceN + (wantWrite ? 1 : 0), wantWrite);
  const write = exam.questions.filter((q) => q.write);
  // 理由の記述が作れなかったとき：「用語記述のみ」ではその枠に選択問題を入れない。
  // それ以外では、これまでどおり選択問題で埋める（問題数を減らさない）
  const choiceLimit = choiceN + (wantWrite && write.length === 0 && answerMode !== "term" ? 1 : 0);
  const choice = exam.questions.filter((q) => !q.write).slice(0, choiceLimit);
  // 混合型は基礎の部分も同じプリントに載るので、その文字も「見えている文字」に入れる
  const exposed = [format === "mix" ? basicVisibleText(sheet, true) : "", ...exam.questions.map((q) => visibleTextOf(q))].join("\n");
  let terms = termN ? buildTermList(scope, format === "mix" ? "mix" : "exam", termN, exposed, exam.questions, prev ? prev.termKeys : null) : [];
  // 作り直しで、直前と重ならない用語記述が足りないときだけ、重なりを認めて数をそろえる
  if (prev && terms.length < termN) terms = buildTermList(scope, format === "mix" ? "mix" : "exam", termN, exposed, exam.questions);
  // 用語記述は選択問題のあいだに散らして入れ、理由を書く短文記述は最後に置く
  const merged = [];
  const total = choice.length + terms.length;
  let ci = 0;
  let ti = 0;
  for (let i = 0; i < total; i++) {
    const wantTerm = ti < terms.length && (ci >= choice.length || ((i + 1) * terms.length) / total > ti + 0.5);
    merged.push(wantTerm ? terms[ti++] : choice[ci++]);
  }
  merged.push(...write);
  return { questions: merged, requested: n, writeNote: exam.writeNote, kind: "exam", varyNote: exam.varyNote || "", varyReport: exam.varyReport || null };
}

// 用語記述を n 問集める。
//   ・同じ問題・同じ主役はくり返さない
//   ・答えが、ほかの問題（選択肢・問題文・資料）や基礎の部分に出ているものは使わない（ヒントになるため）
//   ・あとから入れる問題の文に、それまでの用語記述の答えが出ないようにする
function buildTermList(scope, pool, n, exposedText, others, avoidKeys) {
  const possible = termPossiblePatterns(scope, pool);
  const list = [];
  const used = new Set(avoidKeys || []);
  const subjects = new Set();
  others.forEach((q) => (q.subjects || []).forEach((x) => subjects.add(x)));
  const counts = {};
  let exposed = exposedText || "";
  for (let i = 0; i < n && possible.length; i++) {
    let q = null;
    for (let t = 0; t < 8 && !q; t++) {
      const cand = generateTermQuestion(scope, pool, possible, used, subjects, exposed, counts);
      if (!cand || used.has(cand.key)) continue;
      const mine = normalizeAnswer(visibleTextOf(cand));
      if (list.some((p) => p.acceptKeys.some((k) => k.length >= 2 && mine.includes(k)))) continue;
      q = cand;
    }
    if (!q) break;
    used.add(q.key);
    (q.subjects || []).forEach((x) => subjects.add(x));
    counts[q.patternId] = (counts[q.patternId] || 0) + 1;
    exposed += "\n" + visibleTextOf(q);
    list.push(q);
  }
  return list;
}

// =========================================================
// Ver.2：高校入試型の問題をプリントに入れる
// =========================================================
function getPrintFormat() {
  const el = document.querySelector('input[name="print-format"]:checked');
  return el ? el.value : "basic";
}
function getExamCount() {
  const el = document.getElementById("exam-count");
  return el ? Number(el.value) || 6 : 6;
}

// プリントの範囲 → 入試型問題の出題範囲
// ・「日本全国／世界全体」：全国・全世界から
// ・地方・地域をまるごと選んだ：その地方・地域から
// ・県・国を個別に選んだ：選んだ県・国だけを主役にする
function examScopeForPrint(kindKey, items, forceFullView) {
  const kindDef = WORKSHEET_KIND[kindKey];
  const coveredRegions = Array.from(new Set(items.map((it) => it.region)));
  const whole = forceFullView || items.length === kindDef.pool.length;
  const fullRegions = !whole && isFullRegionUnion(kindDef, items, coveredRegions);
  const ids = whole || fullRegions ? null : items.map((it) => it.id);
  const regions = whole ? [] : coveredRegions;
  return kindKey === "jp"
    ? { categories: ["jpMap", "jpCapital", "jpRegion"], jpRegions: regions, worldRegions: [], jpItemIds: ids, worldItemIds: null }
    : { categories: ["worldMap", "worldCapital", "worldFlag"], jpRegions: [], worldRegions: regions, jpItemIds: null, worldItemIds: ids };
}

// 指定した数だけ、形式がかたよらないように問題を集める。
// 6問以上のときは、作れる範囲なら短文記述を1問入れる（最後の問題）。
const EXAM_WRITE_MIN = 6; // この問題数以上を選ぶと、記述問題を1問入れる

// 1枚のプリントで、同じ知識・似た問題が重なりすぎないように問題を集める。
//   ・同じ問題（同じ形式・同じ主役）はくり返さない
//   ・同じ都市の雨温図・気候の表は1枚に1回だけ（答えがわかってしまうため。必ず守る）
//   ・同じ「特色の知識」（例：ねぶた祭）は1枚に1回だけ（できるだけ守る）
//   ・同じ形式（A〜G）が続けて出ないようにし、1つの形式に偏らないようにする（できるだけ守る）
// 条件をすべて満たす問題が見つからないときは、上の「できるだけ」の条件からゆるめる。
function buildExamSet(scope, n, wantWrite, avoidPrev, possibleCache) {
  const prevSigs = new Set(avoidPrev ? avoidPrev.sigs : []);
  const prevTopics = new Set(avoidPrev ? avoidPrev.topics : []);
  // 直前のプリントで使った型の残り（多重集合）。最初の何問かは、直前に使っていない型を優先する
  const prevTypeLeft = {};
  (avoidPrev ? avoidPrev.types : []).forEach((t) => (prevTypeLeft[t] = (prevTypeLeft[t] || 0) + 1));
  const typeTarget = avoidPrev ? examVaryTargets(n).type : 0;
  let freshTypes = 0;
  const possible = possibleCache || examPossiblePatterns(scope);
  const questions = [];
  const used = new Set();
  const counts = {};
  const subjects = new Set(); // このプリントですでに主役になった県・国・都市
  const facts = new Set(); // このプリントですでに使った特色の知識
  const factCount = {};
  const codeCount = {};
  // 記述問題は先に決めておく（ほかの問題と同じ都市・国にならないように）
  let write = null;
  let writeNote = "";
  if (wantWrite) {
    write = genWrite(scope);
    // 作り直しのときは、直前と同じ記述問題をなるべく避ける
    for (let i = 0; i < 12 && write && avoidPrev && (prevSigs.has(examSigOf(write)) || prevTopics.has(examTopicOf(write))); i++) write = genWrite(scope) || write;
    if (write && avoidPrev && prevSigs.has(examSigOf(write))) write.unavoidableRepeat = true; // ほかに作れる記述がない
    if (write && avoidPrev && prevTypeLeft[write.patternId] > 0) prevTypeLeft[write.patternId]--;
    else if (write && avoidPrev) freshTypes++;
    if (write) write.subjects.forEach((x) => subjects.add(x));
    else writeNote = "記述問題は、選んだ範囲では作れる資料がないため入っていません。";
  }
  const choiceN = write ? n - 1 : n;
  const codes = Array.from(new Set(possible.map((p) => p.code)));
  const codeCap = Math.max(1, Math.ceil(choiceN / Math.max(1, codes.length)));
  for (let i = 0; i < choiceN && possible.length; i++) {
    const prevCode = questions.length ? questions[questions.length - 1].pattern : null;
    let q = null;
    // 段階1：すべての条件
    // 段階2：1つの形式に偏らない条件（上限）をゆるめる
    // 段階3：同じ知識を2回目まで認める（3回目は認めない）
    // 段階4：同じ形式が続くことも認める
    // それでも作れなければ、その問題数で止めて案内を出す
    // 作り直しのとき：段階0〜1は直前と同じ題材を、段階0〜3は直前と同じ〈型・題材・資料〉を使わない。
    // 段階4（最後）だけ、直前と同じものも認める（問題数を減らさないため）
    for (let tier = 0; tier < (avoidPrev ? 5 : 4) && !q; tier++) {
      const accept = (c) => {
        const f = c.facts || [];
        if (avoidPrev) {
          if (tier < 2 && prevTopics.has(examTopicOf(c))) return false;
          if (tier < 4 && c.patternId && prevSigs.has(examSigOf(c))) return false;
          if (tier === 0 && freshTypes < typeTarget && (prevTypeLeft[c.patternId] || 0) > 0 && possible.some((p) => !(prevTypeLeft[p.id] > 0))) return false;
        }
        if (tier >= 4) return !(c.subjects || []).some((x) => (x.startsWith("clim:") || x.startsWith("change:")) && subjects.has(x));
        if (tier < 2 && f.some((t) => facts.has(t))) return false;
        if (f.some((t) => (factCount[t] || 0) >= 2)) return false;
        if (tier < 3 && c.pattern === prevCode) return false;
        if (tier < 1 && (codeCount[c.pattern] || 0) >= codeCap) return false;
        return true;
      };
      for (let t = 0; t < (tier === 0 ? 10 : 4) && !q; t++) {
        const cand = generateExamQuestion(scope, used, counts, possible, subjects, accept);
        if (cand && avoidPrev && tier < 4 && prevSigs.has(examSigOf(cand))) continue;
        if (!cand || used.has(cand.key)) continue;
        if ((cand.subjects || []).some((x) => (x.startsWith("clim:") || x.startsWith("change:")) && subjects.has(x))) continue;
        if (!accept(cand)) continue;
        q = cand;
      }
    }
    if (!q) break; // 同じ問題をくり返さない（作れる数が足りないときは、ある分だけ）
    used.add(q.key);
    if (avoidPrev) {
      if (prevTypeLeft[q.patternId] > 0) prevTypeLeft[q.patternId]--;
      else freshTypes++;
    }
    (q.subjects || []).forEach((x) => subjects.add(x));
    (q.facts || []).forEach((x) => {
      facts.add(x);
      factCount[x] = (factCount[x] || 0) + 1;
    });
    counts[q.patternId] = (counts[q.patternId] || 0) + 1;
    codeCount[q.pattern] = (codeCount[q.pattern] || 0) + 1;
    questions.push(q);
  }
  // 記述は最後に置く
  if (write) questions.push(write);
  return { questions, possible, writeNote };
}

// 試作：作り直し用。何回か組み立てて、直前のプリントと「型の組み合わせ」と「題材」の両方が
// 十分に変わったものを選ぶ。地域・問題数は変えない。足りないときは、何が足りないかを返す。
//   目安（調査メモの受け入れ条件）：6問なら、型を2問分以上・題材を4問分以上変え、同じ〈型・題材・資料〉は出さない
function examVaryTargets(n) {
  return { type: n >= 4 ? 2 : 1, topic: Math.max(1, Math.ceil((n * 2) / 3)) };
}
function multisetOverlap(a, b) {
  const m = {};
  a.forEach((x) => (m[x] = (m[x] || 0) + 1));
  let k = 0;
  b.forEach((x) => {
    if (m[x] > 0) {
      m[x]--;
      k++;
    }
  });
  return k;
}
function examVaryReport(prev, qs) {
  const types = qs.map((q) => q.patternId);
  const topics = new Set(prev.topics);
  const sigs = new Set(prev.sigs);
  return {
    n: qs.length,
    typeChanged: qs.length - multisetOverlap(prev.types, types),
    topicChanged: qs.filter((q) => !topics.has(examTopicOf(q))).length,
    sameSig: qs.filter((q) => sigs.has(examSigOf(q)) && !q.unavoidableRepeat).length,
    sameNames: qs.filter((q) => sigs.has(examSigOf(q)) && !q.unavoidableRepeat).map((q) => q.patternName),
    writeRepeat: qs.some((q) => q.unavoidableRepeat),
  };
}
function buildExamSetVaried(scope, n, wantWrite, prev) {
  const tg = examVaryTargets(n);
  let best = null;
  let bestScore = -Infinity;
  const possible = examPossiblePatterns(scope);
  const started = Date.now();
  for (let attempt = 0; attempt < 30; attempt++) {
    if (attempt >= 6 && Date.now() - started > 1500) break; // 時間がかかりすぎるときは、それまでで一番よいものを使う
    const set = buildExamSet(scope, n, wantWrite, prev, possible);
    const r = examVaryReport(prev, set.questions);
    const ok = r.sameSig === 0 && r.typeChanged >= Math.min(tg.type, r.n) && r.topicChanged >= Math.min(tg.topic, r.n);
    const score = (ok ? 1000 : 0) + r.n * 100 - r.sameSig * 50 + Math.min(r.typeChanged, tg.type) * 10 + Math.min(r.topicChanged, tg.topic) * 10 + r.typeChanged + r.topicChanged;
    if (score > bestScore) {
      best = Object.assign(set, { varyReport: r });
      bestScore = score;
    }
    if (ok && r.n >= Math.min(n, prev.sigs.length)) break;
  }
  const r = best.varyReport;
  const lacks = [];
  if (r.typeChanged < Math.min(tg.type, r.n)) lacks.push(`問題の型を変えられたのは${r.typeChanged}問分（目安${tg.type}問分）。この範囲で使える入試型の型は${best.possible.length}種類です`);
  if (r.topicChanged < Math.min(tg.topic, r.n)) lacks.push(`題材を変えられたのは${r.topicChanged}問分（目安${tg.topic}問分）。前回と重ならない題材が足りません`);
  if (r.sameSig > 0) lacks.push(`前回と同じ〈型・題材・資料〉の問題が${r.sameSig}問あります（${Array.from(new Set(r.sameNames)).join("・")}。この範囲では、ほかに使える資料が足りないため）`);
  const notes = [];
  if (lacks.length) notes.push(`前回のプリントから十分に変えられませんでした（地域・問題数は変えていません）：${lacks.join("。")}。`);
  if (r.writeRepeat) notes.push("最後の記述問題は、この範囲で使える資料が1つしかないため、前回と同じ資料です。");
  best.varyNote = notes.join(" ");
  return best;
}

function examChoiceCols(q) {
  const maxLen = Math.max(...q.examChoices.map((c) => c.text.length));
  if (maxLen <= 7) return "cols4";
  if (maxLen <= 16) return "cols2";
  return "";
}

// 章の番号を、表示する章だけで1から振り直す（基礎・入試・用語記述の組み合わせが変わっても番号がずれない）
function renumberSections(sheet, show) {
  const order = [];
  if (show.basic) {
    order.push("map");
    if (sheet.flagQuiz) order.push("flags");
    if (show.featTf) order.push("features", "tf");
  }
  if (show.list) order.push("list");
  order.push("reflect");
  const num = {};
  order.forEach((k, i) => (num[k] = SECTION_CIRCLED_NUMBERS[i]));
  if (num.map) document.getElementById("sheet-map-heading").textContent = `${num.map} 白地図（10分）`;
  if (num.flags) document.getElementById("sheet-flag-heading").textContent = `${num.flags} 国旗クイズ（5分）`;
  if (num.features) document.getElementById("sheet-feature-heading").textContent = `${num.features} 特徴を選ぼう（5分）`;
  if (num.tf) document.getElementById("sheet-tf-heading").textContent = `${num.tf} ○×問題（10分）`;
  document.getElementById("sheet-reflect-heading").textContent = `${num.reflect} 振り返り`;
  // 評価チェックシートの番号も合わせる（表示しない章の行は消す）
  const fix = (id, key) => {
    const el = document.getElementById(id);
    if (!el || !el.textContent) return;
    el.textContent = num[key] ? el.textContent.replace(/^[①②③④⑤⑥⑦⑧]/, num[key]) : "";
  };
  fix("sheet-map-criteria", "map");
  fix("sheet-flag-criteria", "flags");
  fix("sheet-feature-criteria", "features");
  fix("sheet-tf-criteria", "tf");
  document.getElementById("sheet-reflect-criteria").textContent = `${num.reflect}振り返り：何か書いていれば○`;
  return num;
}

function renderExamPart(sheet, format, plan, answerMode) {
  const basicPart = document.getElementById("basic-part");
  const basicAns = document.getElementById("basic-answer-part");
  const examPart = document.getElementById("exam-part");
  const examAns = document.getElementById("exam-answer-part");
  const notice = document.getElementById("sheet-exam-notice");
  const examCriteria = document.getElementById("sheet-exam-criteria");
  notice.textContent = "";
  examCriteria.textContent = "";

  const showBasic = format !== "exam";
  // 基礎確認型の「用語記述のみ」では、選択式の「特徴を選ぼう」「○×問題」をはずす
  const showFeatTf = showBasic && !(format === "basic" && answerMode === "term");
  basicPart.classList.toggle("hidden", !showBasic);
  basicAns.classList.toggle("hidden", !showBasic);
  document.getElementById("basic-features-block").classList.toggle("hidden", !showFeatTf);
  document.getElementById("basic-tf-block").classList.toggle("hidden", !showFeatTf);
  ["answer-features", "answer-questions"].forEach((id) => document.getElementById(id).classList.toggle("hidden", !showFeatTf));

  const hasList = !!(plan && plan.questions.length);
  examPart.classList.toggle("hidden", !hasList);
  examAns.classList.toggle("hidden", !hasList);
  const num = renumberSections(sheet, { basic: showBasic, featTf: showFeatTf, list: hasList });
  if (!hasList) return;

  const qs = plan.questions;
  const isTermsOnly = plan.kind === "terms";
  const listNum = num.list;
  const minutes = Math.max(5, Math.round(qs.reduce((t, q) => t + (q.term ? 2 : q.write ? 5 : 3.5), 0)));
  const listName = isTermsOnly ? "用語を書こう" : "入試チャレンジ";
  document.getElementById("exam-heading").textContent = `${listNum} ${listName}（${minutes}分）`;
  document.getElementById("exam-instruction").textContent = isTermsOnly
    ? "【やること】地名や用語を、選択肢を見ずに書く。漢字がわからないときは、ひらがなで書いてもよい。"
    : `【やること】地図・表・グラフをよく見て答える。${[
        qs.some((q) => !q.term && !q.write) ? "選択問題は記号を選ぶ。" : "",
        qs.some((q) => q.term) ? "用語記述は語句を書く。" : "",
        qs.some((q) => q.write) ? "記述は、資料の数値や指定された語句を使って書こう。" : "",
      ].join("")}`; // Ver.2.2：その回のプリントにある問題の形式だけを案内する

  if (format === "exam") {
    const area = sheet.areaName;
    document.getElementById("sheet-title").textContent = `${area}　入試チャレンジプリント`;
    document.getElementById("answer-title").textContent = `${area}　入試チャレンジプリント（解答・解説）　なまえ（　　　　　　　　）`;
    document.getElementById("sheet-goal").textContent = "【目標】地図・表・グラフから必要な情報を読み取り、知識と組み合わせて答える";
  }

  // 問題（選択・用語記述・短文記述が混ざっても、問番号は上から通しで振る）
  const box = document.getElementById("exam-questions");
  box.innerHTML = "";
  qs.forEach((q, i) => {
    const wrap = document.createElement("div");
    wrap.className = "exam-sheet-q";
    const head = document.createElement("p");
    head.className = "q-head";
    const numEl = document.createElement("span");
    numEl.className = "q-num";
    numEl.textContent = `問${i + 1}`;
    head.appendChild(numEl);
    head.appendChild(document.createTextNode(q.prompt));
    wrap.appendChild(head);
    const mat = document.createElement("div");
    renderExamMaterial(mat, q.material);
    wrap.appendChild(mat);
    if (q.term) {
      // 用語記述の解答欄：長い用語（約15文字）でも書ける幅にする
      const ans = document.createElement("p");
      ans.className = "term-answer-box";
      ans.appendChild(document.createTextNode("答え"));
      const blank = document.createElement("span");
      blank.className = "term-blank";
      ans.appendChild(blank);
      wrap.appendChild(ans);
    } else if (q.write) {
      if (q.answerBoxLabel) {
        const b2 = document.createElement("p");
        b2.className = "exam-answer-box";
        b2.textContent = q.answerBoxLabel;
        wrap.appendChild(b2);
      }
      const lines = document.createElement("div");
      lines.className = "exam-write-lines";
      wrap.appendChild(lines);
    } else if (q.twoPart) {
      // 試作：(1)(2)に分けて答える問題
      q.parts.forEach((p, pi) => {
        if (p.letterOnly) return;
        const lab = document.createElement("p");
        lab.className = "exam-part-label";
        lab.textContent = `(${pi + 1}) ${p.label}`;
        wrap.appendChild(lab);
        const ul = document.createElement("ul");
        ul.className = "exam-sheet-choices" + (pi ? " part2" : "");
        p.choices.forEach((c) => {
          const li = document.createElement("li");
          li.textContent = `${c.letter}　${c.text}`;
          ul.appendChild(li);
        });
        wrap.appendChild(ul);
      });
      const ans = document.createElement("p");
      ans.className = "exam-answer-box exam-parts-answer";
      ans.textContent = q.parts.map((p, pi) => `(${pi + 1}) ${p.letterOnly ? p.label.replace("中の記号", "") : p.label}（　　　）`).join("　");
      wrap.appendChild(ans);
    } else {
      if (q.pattern !== "D") {
        const ul = document.createElement("ul");
        ul.className = "exam-sheet-choices " + examChoiceCols(q);
        q.examChoices.forEach((c) => {
          const li = document.createElement("li");
          li.textContent = `${c.letter}　${c.text}`;
          ul.appendChild(li);
        });
        wrap.appendChild(ul);
      }
      const ans = document.createElement("p");
      ans.className = "exam-answer-box";
      ans.textContent = "答え（　　　　）";
      wrap.appendChild(ans);
    }
    box.appendChild(wrap);
  });

  // 解答・解説（問題と同じ順・同じ番号）
  document.getElementById("exam-answer-heading").textContent = `■ ${listNum} ${listName}の解答・解説`;
  const ansBox = document.getElementById("exam-answers");
  ansBox.innerHTML = "";
  const table = document.createElement("table");
  table.className = "exam-answer-table";
  const hr = document.createElement("tr");
  ["問", "答え", "形式", "解説"].forEach((h) => {
    const th = document.createElement("th");
    th.textContent = h;
    hr.appendChild(th);
  });
  table.appendChild(hr);
  qs.forEach((q, i) => {
    const tr = document.createElement("tr");
    let cells;
    if (q.term) {
      const alt = q.altAnswers && q.altAnswers.length ? `【別解】${q.altAnswers.join("、")}。` : "";
      cells = [`問${i + 1}`, q.answer, `用語記述（${q.sub}）`, `${alt}【解説】${q.explanation}（ひらがなで書いても正解）`];
    } else if (q.write) {
      cells = [`問${i + 1}`, "（記述）", q.patternName, `${q.explanation}【${q.selfCheck ? "解答例" : "模範解答"}】${q.model}【採点のポイント】${q.point}`];
    } else {
      cells = [`問${i + 1}`, q.answerLetter, q.patternName, q.explanation];
    }
    cells.forEach((v, j) => {
      const td = document.createElement(j === 0 ? "th" : "td");
      td.textContent = v;
      tr.appendChild(td);
    });
    table.appendChild(tr);
  });
  ansBox.appendChild(table);

  // 出典（使った資料だけ）
  const sources = Array.from(new Set(qs.map((q) => q.material && q.material.source).filter(Boolean)));
  document.getElementById("exam-sources").textContent = sources.length
    ? `資料の出典：${sources.map((x) => x.replace(/より作成.*$/, "")).filter((v, k, a) => a.indexOf(v) === k).join("／")}`
    : "";

  const choiceCount = qs.filter((q) => !q.write && !q.term).length;
  const termCount = qs.filter((q) => q.term).length;
  const scored = choiceCount + termCount;
  const high = Math.max(1, Math.ceil(scored * 0.7));
  const mid = Math.max(1, Math.ceil(scored * 0.4));
  const breakdown = [choiceCount ? `選択${choiceCount}問` : "", termCount ? `用語記述${termCount}問` : ""].filter(Boolean).join("・");
  examCriteria.textContent =
    `${listNum}${listName}：${breakdown}の合計${scored}問中${high}問以上正解で○、${mid}〜${Math.max(mid, high - 1)}問で△、それ以下×` +
    (qs.some((q) => q.write) ? "（記述は採点のポイントで自己採点）" : "");

  const notes = [];
  const counted = isTermsOnly ? termCount : qs.length;
  if (plan.requested && counted < plan.requested) {
    notes.push(`※選んだ範囲で作れる問題は${counted}問でした（同じ問題や、ほかの問題のヒントになる問題をさけるため）。範囲を広げると増やせます。`);
  }
  if (plan.writeNote) notes.push(`※${plan.writeNote}`);
  if (plan.varyNote) notes.push(`※${plan.varyNote}`);
  notice.textContent = notes.join(" ");
}

// 「日本全国／世界全体」：全部を書き込み対象にすると多すぎるので、
// 地図は全体表示のまま、書き込む県・国だけをランダムに10個ほど選ぶ
function generateOverview(kindKey) {
  const pool = WORKSHEET_KIND[kindKey].pool;
  const items = sampleN(pool, Math.min(OVERVIEW_SAMPLE_SIZE, pool.length));
  generateFor(kindKey, items, true);
}

// 地方・地域のボタンは複数選べるトグル式にして（東北＋関東、のように）、
// 「選んだ地方でプリントを作る」ボタンでまとめて生成する
function getCheckedRegions(kindKey) {
  const wrap = document.getElementById(kindKey === "jp" ? "jp-region-buttons" : "world-region-buttons");
  return Array.from(wrap.querySelectorAll(".region-btn.checked")).map((btn) => btn.dataset.region);
}

function buildRegionButtons(kindKey) {
  const wrap = document.getElementById(kindKey === "jp" ? "jp-region-buttons" : "world-region-buttons");
  wrap.innerHTML = "";

  WORKSHEET_KIND[kindKey].regions.forEach((region) => {
    const btn = document.createElement("button");
    btn.className = "region-btn";
    btn.textContent = region;
    btn.dataset.region = region;
    btn.type = "button";
    btn.setAttribute("aria-pressed", "false");
    btn.addEventListener("click", () => {
      btn.classList.toggle("checked");
      btn.setAttribute("aria-pressed", btn.classList.contains("checked") ? "true" : "false");
    });
    wrap.appendChild(btn);
  });
}

function generateForRegions(kindKey) {
  const regions = getCheckedRegions(kindKey);
  if (regions.length === 0) {
    showSelectMessage(kindKey, "地方・地域を1つ以上選んでください");
    return;
  }
  showSelectMessage(kindKey, "");
  const items = WORKSHEET_KIND[kindKey].pool.filter((it) => regions.includes(it.region));
  generateFor(kindKey, items);
}

function showSelectMessage(kindKey, msg) {
  const id = kindKey === "jp" ? "jp-select-message" : "world-select-message";
  const el = document.getElementById(id);
  if (el) el.textContent = msg;
}

function buildCustomCheckboxes(kindKey) {
  const wrap = document.getElementById(kindKey === "jp" ? "jp-custom-list" : "world-custom-list");
  wrap.innerHTML = "";
  WORKSHEET_KIND[kindKey].pool.forEach((it) => {
    const label = document.createElement("label");
    label.className = "custom-item";
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.value = it.id;
    label.appendChild(cb);
    label.appendChild(document.createTextNode(it.name));
    wrap.appendChild(label);
  });
}

function getCheckedIds(kindKey) {
  const wrap = document.getElementById(kindKey === "jp" ? "jp-custom-list" : "world-custom-list");
  return Array.from(wrap.querySelectorAll("input:checked")).map((cb) => cb.value);
}

function initTabs() {
  const jpTabBtn = document.getElementById("tab-jp-btn");
  const worldTabBtn = document.getElementById("tab-world-btn");
  const jpPanel = document.getElementById("tab-jp-panel");
  const worldPanel = document.getElementById("tab-world-panel");

  jpTabBtn.addEventListener("click", () => {
    jpTabBtn.classList.add("active");
    worldTabBtn.classList.remove("active");
    jpPanel.classList.remove("hidden");
    worldPanel.classList.add("hidden");
  });
  worldTabBtn.addEventListener("click", () => {
    worldTabBtn.classList.add("active");
    jpTabBtn.classList.remove("active");
    worldPanel.classList.remove("hidden");
    jpPanel.classList.add("hidden");
  });
}

// 問題編・解答編・両方、を選んで印刷する
// （印刷ダイアログが閉じたあとに afterprint で必ず元の表示に戻す）
function printSheet(mode) {
  const paper = document.getElementById("sheet-paper");
  paper.classList.remove("print-questions-only", "print-answers-only");
  if (mode === "questions") paper.classList.add("print-questions-only");
  if (mode === "answers") paper.classList.add("print-answers-only");

  const cleanup = () => {
    paper.classList.remove("print-questions-only", "print-answers-only");
    window.removeEventListener("afterprint", cleanup);
  };
  window.addEventListener("afterprint", cleanup);

  window.print();
}

function init() {
  initTabs();
  buildRegionButtons("jp");
  buildRegionButtons("world");
  buildCustomCheckboxes("jp");
  buildCustomCheckboxes("world");

  document.getElementById("jp-region-all-btn").addEventListener("click", () => generateOverview("jp"));
  document.getElementById("world-region-all-btn").addEventListener("click", () => generateOverview("world"));
  document.getElementById("jp-region-generate-btn").addEventListener("click", () => generateForRegions("jp"));
  document.getElementById("world-region-generate-btn").addEventListener("click", () => generateForRegions("world"));

  document.getElementById("jp-custom-btn").addEventListener("click", () => {
    const ids = getCheckedIds("jp");
    if (ids.length === 0) {
      showSelectMessage("jp", "都道府県を1つ以上選んでください");
      return;
    }
    showSelectMessage("jp", "");
    generateFor("jp", getItemsByIds("jp", ids));
  });
  document.getElementById("world-custom-btn").addEventListener("click", () => {
    const ids = getCheckedIds("world");
    if (ids.length === 0) {
      showSelectMessage("world", "国を1つ以上選んでください");
      return;
    }
    showSelectMessage("world", "");
    generateFor("world", getItemsByIds("world", ids));
  });

  document.getElementById("btn-print").addEventListener("click", () => printSheet("all"));
  document.getElementById("btn-print-questions").addEventListener("click", () => printSheet("questions"));
  document.getElementById("btn-print-answers").addEventListener("click", () => printSheet("answers"));
  document.getElementById("btn-remake").addEventListener("click", () => {
    if (lastSelection)
      generateFor(lastSelection.kindKey, lastSelection.items, lastSelection.forceFullView, lastSelection.format, lastSelection.examCount, lastSelection.answerMode);
  });
  document.getElementById("btn-back-select").addEventListener("click", () => {
    document.getElementById("screen-sheet").classList.add("hidden");
    document.getElementById("screen-select").classList.remove("hidden");
  });
}

document.addEventListener("DOMContentLoaded", init);
