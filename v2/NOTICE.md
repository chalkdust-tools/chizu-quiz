# 使用素材とライセンスについて

このアプリは、以下のオープンソース素材を利用しています。
公開・配布する際は、この表記を残してください。

## 地図データ（日本地図・世界地図）

- 素材名: [svg-maps](https://github.com/VictorCazanave/svg-maps)
- 作者: Victor Cazanave
- ライセンス: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)（表示のみ・改変・商用利用OK。作者表示が必要）
- 使用箇所: `data/japan-map.js`, `data/world-map.js`
  （元のSVGデータを、アプリ内で読み込みやすい形に加工して埋め込んでいます）

## 国旗データ

- 素材名: [flag-icons](https://github.com/lipis/flag-icons)
- 作者: Panayiotis Lipiridis
- ライセンス: MIT License（詳細は `assets/flags/LICENSE.txt` を参照）
- 使用箇所: `assets/flags/` フォルダ内のSVGファイル一式

## このアプリ自体について

上記の地図データ・国旗データ以外のコード（HTML/CSS/JavaScript、問題データ、
自習プリントの仕組みなど）は、このプロジェクトの作者が作成したものです。

## 統計データ（Ver.2 の高校入試型問題で使用）

架空の数値は使っていません。資料の下と、プリントの解答ページに出典を表示しています。

- 気象庁「平年値（統計期間1991〜2020年）」
  - 2021年3月24日 報道発表資料の付録（https://www.jma.go.jp/jma/press/2103/24a/3_huroku.pdf）
  - 使用：札幌・仙台・東京・新潟・金沢・長野・名古屋・大阪・高松・高知・福岡・鹿児島・那覇の月平均気温（℃）と月降水量（mm）
  - 確認：月の値の合計・平均が、公表されている年の値と一致することを確認済み
  - 使用箇所：`data/exam-data.js` の `JP_CLIMATE_NORMALS`
- 総務省統計局『世界の統計2025』2-4表「人口・面積」（原資料：国連 Demographic Yearbook、World Population Prospects 2024）
  - https://www.stat.go.jp/data/sekai/pdf/2025al.pdf
  - 使用：50か国の面積（km²）と推計人口（2023年、千人）
  - 表示：面積は万km²（小数第1位）、人口は万人に四捨五入。人口密度は表の数値から計算
  - 使用箇所：`data/exam-data.js` の `WORLD_STATS`
  - 政府統計の出典を明記した利用（政府標準利用規約に準拠）

## 高校入試の研究資料

問題の形式は、ChalkDust「47都道府県社会科入試プロファイル（山形県・第2回精密調査）」の出題パターン（P-G01〜G06）と、
「社会科 基礎ドリル」の入試スタイル大問（地理 SG1〜SG5）の形式を参考にしたオリジナルです。実際の入試問題は転載していません。
