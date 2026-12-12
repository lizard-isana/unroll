# Unroll 初回公開に向けた修正プラン

2026-11-29。対象は [v0.2 プロジェクトレビュー](REVIEW-2026-11-29.md) で確認した挙動と、GitHub で第三者が使える形にするための配布・文書整備。初回は GitHub のソース、タグ付きの配布用 `unroll.js`、単体 HTML のデモを入口とする案。修正中心なら `v0.2.1` を候補にし、公開 API の追加も入れる場合は `v0.3.0` を検討する。

## 進め方

| 順番 | 作業 | 完了の目安 |
| --- | --- | --- |
| 1 | 公開するファイルと履歴を確定する。実装修正と並行して進める | コードのライセンスと各素材の扱いが決まり、公開候補のリポジトリに含まれる履歴と現行ファイルを確認済み |
| 2 | 操作と本文の表示を直す | 既存の再生・シーク・イベント順のテストと、クリック判定・初期化失敗・長文の回帰確認が通る |
| 3 | 新規利用者の導入手順と配布検証を整える | 新規クローンで CI が通り、配布ファイルを使った最小例と単体デモが README の手順だけで動く |
| 4 | 公開候補を確認する | 公開対象とリリース内容が一致し、検証範囲・制限・変更点を README とリリースノートから追える |

2026-11-29 時点で、手順 2 の修正と手順 3 の文書・CI 定義を作成済み。公開用サンプルだけを含む一時コピーで新規インストール、生成物の一致、3 ブラウザのテスト、README の通常 script と ESM の最小例を確認した。コードには MIT ライセンスを採用した。GitHub 上での CI 実行と公開設定は最終確認に残る。 [作業履歴](WORKLOG.md)

README、API、サンプルの追加レビューと GitHub Pages の構成案は[公開前のドキュメント・サンプルレビュー](DOCS_EXAMPLES_REVIEW.md)に記録した。

Pages のトップには単体 HTML の機能紹介を使う。右上の GitHub リボンからリポジトリに進み、README を起点に導入手順、API、サンプル、リリースを参照する。README と API からは公開作例と編集元の HTML の両方を参照できる。

## 1. 公開するファイルと履歴

- **コードは MIT で配布する。** 本体、文書とコードのサンプルに適用する。`unroll.js` と単体 HTML にはビルド時に `LICENSE` の全文を埋め込む。ESM としてソースをコピーして配布するときは `LICENSE` を同梱する。 [LICENSE](../LICENSE)
- **公開するサンプルを揃える。** 初回は README に列挙した基本・用途別の作例と機能ツアーを配布する。
- **公開方法を決める。** 公開対象のファイルを集めた新しい Git 履歴から公開する。 [GitHub の公開設定](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/managing-repository-settings/setting-repository-visibility) · [GitHub の履歴に関する説明](https://docs.github.com/en/repositories/working-with-files/managing-files/deleting-files-in-a-repository)
- **公開候補そのものを確認する。** コミット、ブランチ、タグと、既存 GitHub リポジトリを使う場合は Issues・PR・Actions ログなど公開される範囲を確認する。制作資料へのリンク、内部メモ、個人情報や認証情報、素材のライセンス表記を点検する。 [GitHub の公開設定](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/managing-repository-settings/setting-repository-visibility)

## 2. 公開前に直す動作

| 項目 | 実装方針 | 受入条件 |
| --- | --- | --- |
| 非表示セクションがクリックを遮る | 重なったセクションのホストと表示レイヤーのポインター判定を本体で制御する。既存の `inert`、フォーカス移動、重ね合わせの処理を活かす | 先頭・中間・最後の章で実座標からボタンを押せる。フェードとスライドの途中では前後の内容を操作できず、逆シークで戻った章は再び操作できる。Tab と Enter、既存の画素テストも通過する |
| 初期化失敗で本文が消える | 初期化前の文書表示と、計測に成功した後の固定ステージ表示を切り替える。失敗時は既存の `ready` の拒否を維持し、本文を通常の縦並びで表示する | JavaScript 無効時と不正な属性で `ready` が拒否された後に、全章の本文とリンクを読んで操作できる。修正後の再接続、非表示コンテナからの復帰、複数デッキの既存テストが通る |
| 長文と動きの軽減 | 固定ステージ内の本文を独立して読める CSS・フォーカス設定と、`prefers-reduced-motion` を使う例を公開デモに載せる。本文・リンクは章の演出中も読める構成を基本にする | 幅 320 CSS px、短い横長画面、200% 拡大で本文の末尾にキーボードとポインターで到達できる。動きの軽減を有効にした場合も同じ情報と操作にアクセスできる |

本体の修正は、最初に再現ケースをブラウザテストへ入れ、Chromium・Firefox・WebKit で修正前の失敗と修正後の成功を確認する。公開動作を変えた箇所は MVP 仕様の §9、API リファレンス、決定記録に反映する。数値シーク、属性入力、再生、通知順は既存テストで継続確認する。 [MVP 仕様](unroll-spec-v0.2.md) · [API リファレンス](../docs/api.md) · [決定記録](DECISIONS.md)

## 3. 配布と検証

- **タグ付きで配布する。** 初回の GitHub Release の添付物は `unroll.js`、`basic-standalone.html`、`tour.html` の 3 点を基本とする。ブラウザ用 ESM は同じタグの `src/` と `LICENSE` から利用できるようにする。
- **生成物を一度の手順で更新・照合する。** `dist/unroll.js`、基本デモの単体 HTML、機能ツアーに埋め込んだ本体を再生成して差分を検出する。 [ビルド定義](../package.json) · [単体 HTML の生成](../scripts/build-standalone.js)
- **Pages の公開範囲を確認する。** `npm run build:pages` で `examples/tour.html` を `build/pages/index.html` として生成し、`LICENSE` を添える。公開対象の作例と共通 CSS を `build/pages/sample/` に、配布用 JavaScript を `build/pages/dist/` にコピーする。`npm run test:pages` は `/` と `/unroll/` で機能紹介、公開作例と相互リンクを確認する。初回は公開先の Settings → Pages で Source を GitHub Actions に設定し、既定ブランチで `GitHub Pages` を手動実行する。 [生成スクリプト](../scripts/build-pages.js) · [ワークフロー](../.github/workflows/pages.yml)
- **CI を追加する。** 新規クローンで `npm ci`、単体テスト、Playwright の Chromium・Firefox・WebKit、生成物の差分確認を実行する。開発時の Node は実測済みの 24 系を基準候補とする。README に、開発用 Node とライブラリ利用時のブラウザ要件を記載する。
- **README を新規利用者の導線にする。** 配布版と素の HTML だけの最小例、ブラウザ用 ESM の読み込み、動くデモ、API、ライセンスへのリンクを冒頭から辿れるようにする。独立スクロールと外部入力の切り替え、静的マークアップ、固定ステージの高さ、本文の収め方と動きの軽減を利用上の条件として案内する。 [現行 README](../README.md)
- **ブラウザ実機で範囲を確認する。** iPhone の Safari でタッチ、縦横回転、アドレスバー伸縮、再生への操作割り込み、位置の復帰、最下端を確認する。キーボードと利用可能なスクリーンリーダーで、本体と公開デモの章移動・操作・本文を確認する。README の対応表には検証したバージョンと条件を記録し、iOS の実機検証が公開時点で未完了なら、その旨を記載する。

## 4. 公開候補の最終確認

- [ ] 公開候補を新規クローンし、CI と成果物の内容を確認する。通常の `<script>` で読み込む最小例、`file://` で開く単体 HTML、HTTP 経由で ESM を読み込む最小例を試す。
- [ ] ライブラリ、サンプル、素材の利用条件を明記し、公開範囲に入るファイル・履歴・GitHub 上の記録を確認する。
- [ ] README のリンク、使い方、対応範囲、既知の制約を確認し、タグ・リリースノート・添付する配布物が同じ版を指すことを確認する。公開候補のコミット ID と確認結果を作業履歴に残す。

## 初回公開後の候補

1. **セクションを指定するシーク。** セクション要素と必要なら章内位置を渡す API を設計する。スクロール座標で対象区間に到達できない場合の結果、`data-progress` 入力時の扱い、`ready` と通知順を定義し、機能ツアーで検証する。
2. **外部進行と文書表示の作例。** [スライダーの作例](../examples/external-progress.html)に続いて、ページスクロールとの連携も検討する。作品の長文利用が増えたら、全章を連続して読める表示の API を検討する。
3. **npm 配布。** 初回は既存の `private: true` を保つ案。npm 配布に進む場合はパッケージ名またはスコープ、`exports`、同梱する `files`、バージョンを決め、`npm pack --dry-run` と空の利用側プロジェクトで検証する。 [npm のパッケージ設定](https://docs.npmjs.com/cli/v11/configuring-npm/package-json/)
4. **長いデッキの性能。** 代表的な章数・画像数でフレーム時間と読み込みを計測し、DOM 更新や画像読み込みの改善を決める。
