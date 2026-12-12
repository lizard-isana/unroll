# Authoring with Unroll

Unroll を使ってコンテンツを制作する人と AI のためのガイドです。ブラウザで見ている場面を共有し、対応するコードをたどり、変更した結果を同じ場面で確かめる方法を紹介します。何を伝え、どう見せるかは制作者が決めます。

このガイドで紹介する進め方やコードの構成は、Unroll を介した共同制作を進めやすくするための例です。作品の目的や制作環境に合わせて、役立つ部分を取り入れられます。

## 1. 制作に使う資料

| 知りたいこと | 参照先 |
| --- | --- |
| Unroll の読み込み方と最小構成 | [README.md](README.md) |
| 属性、CSS 変数、JavaScript API、イベントの仕様 | [API リファレンス](docs/api.md) |
| 動くコードの例 | [examples/](examples/)・[基本デモのスタンドアロン版](examples/basic-standalone.html) |
| 配布用ライブラリ | [unroll.js](dist/unroll.js)・[unroll-hud.js（任意の操作用 HUD）](dist/unroll-hud.js) |

Unroll の挙動や公開 API の詳細は、使用する配布版に対応した API リファレンスで確認できます。Unroll 本体の開発手順は [AGENT.md](AGENT.md) にあります。

## 2. 共通の用語

Unroll は、スクロール位置をタイムライン上の進行位置に変換する Web Components ライブラリです。`unroll-view` の直下に並べた Section と Transition が、ソースの順にタイムラインを構成します。

| 用語 | 意味 |
| --- | --- |
| Section | `unroll-section`。文章、図、操作要素などの HTML を表示する区間 |
| Transition | `unroll-transition`。Section 間の切り替えの区間。末尾に置くとループ自動再生の折り返しに使う。省略すると境界で瞬時に切り替わる |
| Duration | Section や Transition の長さ。`duration="1"` は `unroll-view` の表示領域の高さ一つ分のスクロール距離に相当する |
| Progress | 進行位置を表す 0〜1 の値。`view.progress` は全体、各 Section や Transition の `progress` はその区間内の進行率 |

Unroll のタイムラインは Section で始まります。末尾に Transition を置くと、ループ自動再生中に最後の Section から最初の Section への切り替えに使えます。各区間の `duration` は全体の中でその区間に割り当てる長さを決めます。要素エフェクトの `data-unroll-duration` は Section 内の進行量です。例えば、Section の `duration="2"` の中で `data-unroll-duration="0.1"` を指定すると、効果に使うスクロール距離は 0.2 画面分に相当します。 [マークアップと属性の詳細](docs/api.md#マークアップ)

切り替え中は `view.current` が Transition を指し、その Transition 自身の進行率が変わります。負の `keyframe` で切り替えを前倒しすると、前の Section の進行率も `1` まで進み続けます。次の Section の進行率は切り替えが終わるまで `0` です。 [クロスフェードを試す](https://lizard-isana.github.io/unroll/sample/crossfade.html) · [HTML ソース](examples/crossfade.html) · [セクション間トランジション](docs/api.md#セクション間トランジション)

## 3. 進行座標を使って共同編集する

Section や Transition の `id` と区間内の進行率を組み合わせると、ブラウザで見ている場面をソース上の位置と結び付けられます。調整を頼むときは、対象の要素やその位置で期待する表示を添えると、相手も変更箇所をたどりやすくなります。`id` は区間を追加したり並べ替えたりした後も場所を指す目印になり、全体の進行率はその版で場面に戻るための補助になります。

### 修正依頼から動作確認までの例

以下を HTML ファイルとして保存し、[配布用の unroll.js](dist/unroll.js) を同じディレクトリに置いて開きます。最初の Section では段落がフェードインし、次の Section では区間内の進行率に合わせてバーが伸びます。

```html
<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>構造の説明</title>
  <style>
    body { margin: 0; }

    .progress-bar {
      height: 0.5rem;
      background: steelblue;
      transform: scaleX(var(--progress, 0));
      transform-origin: left;
    }
  </style>
  <script defer src="./unroll.js"></script>
</head>
<body>
  <unroll-view id="structure" aria-label="構造の説明">
    <unroll-section id="overview" duration="2">
      <h1>全体の構造</h1>
      <p id="first-part"
         data-unroll-keyframe="0.2"
         data-unroll-duration="0.1"
         data-unroll-transition="fade">
        最初の要素を示します。
      </p>
    </unroll-section>
    <unroll-transition id="to-detail" type="fade" duration="0.3"></unroll-transition>
    <unroll-section id="detail" duration="2">
      <h2>詳細</h2>
      <div class="progress-bar" aria-hidden="true"></div>
    </unroll-section>
  </unroll-view>
</body>
</html>
```

1. **依頼する。** 「`#overview` の区間内進行率 `0.35` から、`#first-part` の段落をフェードインさせたい。」
2. **変更箇所を伝える。** 「段落の `data-unroll-keyframe` を `0.2` から `0.35` に変更しました。フェードに使う進行量は `0.1` なので、`0.45` で表示が完了します。」
3. **同じ場面を確かめる。** 区間内の `0.34` で非表示、`0.40` でフェード途中、`0.46` で表示済みになることを確認します。逆順に戻ったときも、同じ位置の表示を確かめます。確認した位置と結果を変更報告に添えます。

### 指定した場面に戻る

章に移動するには `view.seekSection(section)` に Section 要素を渡します。特定の進行位置を確認するには `seek()` に全体の進行率を渡します。区間内の進行率から換算するには、「区間の開始位置 + 区間の `duration` × 区間内の進行率」を全体の `view.duration` で割ります。Section の開始位置は、それ以前の区間の `duration` の合計から、前倒しした長さを引いた位置です。上の例で先頭の `#overview` の `0.40` を確認するには、ブラウザの開発者コンソールで次を実行します。

```js
const view = document.querySelector('#structure');
await view.ready;
const section = view.querySelector('#overview');
view.pause();
view.seek((section.duration * 0.40) / view.duration);
console.log(view.current?.id, view.current?.progress, view.progress);
```

スクロール入力ではシーク先が到達可能なスクロール座標に丸められます。境界付近の表示を確かめるときは、`view.current` と実際に到達した進行率を読み直します。値を直接指定して確認したい場合は、全体の進行率を `data-progress` で与える方法もあります。 [シークの仕様](docs/api.md#ルートの-javascript-api)・[外部入力の作例](examples/external-progress.html)

### HUD を確認に使う

上の作例に HUD を追加するには、配布用の `unroll-hud.js` も HTML と同じディレクトリに置きます。`<head>` で `unroll.js` の直後に追加で読み込み、`<body>` では `unroll-view` の手前に操作欄を置きます。`for` には対象のビューの `id` を指定します。

```html
<!-- <head> の unroll.js の読み込み直後 -->
<script defer src="./unroll-hud.js"></script>

<!-- <body> の unroll-view の手前 -->
<unroll-hud for="structure"></unroll-hud>
```

HUD では現在の区間と区間内・全体の進行率を見ながら、シーク、章移動、再生、一時停止ができます。ビューと操作欄を一画面に収める配置は HUD の作例を参照してください。 [標準 HUD を試す](https://lizard-isana.github.io/unroll/sample/playback.html) · [HTML ソース](examples/playback.html) · [HUD の API](docs/api.md#unroll-hud)

末尾の Transition を確認するときは、最後の章へ移動し、HUD のループをオンにして再生します。手動スクロールと停止中のシークは最後の章で終わります。 [機能ツアーを試す](https://lizard-isana.github.io/unroll/) · [HTML ソース](examples/tour.html)

ID 付きの座標コピーが必要なら、公開 API で取得した区間の `id` と進行率を使い、作品とは別に確認用の操作欄を追加できます。

## 4. 進行率と表示をつなぐ例

作品の構造は HTML の Section と Transition をたどると分かります。個別に指示したり確認したりしたい場面には、参照しやすい `id` を付けておくと便利です。文章や図を静かに見せる場面、段階的に組み立てる図、現象と同期するグラフなど、表現に応じて HTML、CSS、SVG、Canvas、JavaScript を組み合わせられます。

- **要素の出現・消失**は、`data-unroll-keyframe` などの属性で対象要素にタイミングを添えられます。前後の Transition にも Section が表示される範囲で演出を置けます。出現と消失の区間が重なる場合や、演出が Section の表示区間を越える場合は初期化エラーになります。 [要素エフェクト](docs/api.md#要素エフェクト)
- **CSS での連続変化**には、上のバーのように `--progress` を使えます。Section 内の要素はその Section の値を継承します。組み込みエフェクトと独自 CSS が同じプロパティを操作する場合は、外側と内側の要素に分けると、どちらが表示を変えているか追いやすくなります。 [CSS 変数](docs/api.md#css-変数)
- **JavaScript での描画や計算**では、対象区間の `progresschange` を購読できます。以下の例では `ready` を待ち、その時点の `progress` で最初の表示を描画します。 [区間とイベント](docs/api.md#区間とイベント)

章の終端を過ぎても独自のアニメーションを続けたい場合は、ビューの `progresschange` から、画面単位の `detail.position` を使えます。クロスフェード作例の太陽は先頭の章で動くので、`detail.position / section.duration` を CSS 変数に渡します。途中の章なら、割り算の前にその章の開始位置を引きます。 [作例を試す](https://lizard-isana.github.io/unroll/sample/crossfade.html) · [HTML ソース](examples/crossfade.html)

例えば `#detail` の中で独自に描画する場合は、次の処理を `<script type="module">` 内で実行します。

```js
await customElements.whenDefined('unroll-view');
const view = document.querySelector('#structure');
const section = view.querySelector('#detail');
await view.ready;

function render(progress) {
  // 0〜1 の progress に対応する図やグラフを描画する。
}

section.addEventListener('progresschange', ({ detail }) => {
  render(detail.progress);
});
render(section.progress);
```

タイムラインに連動する表示は、現在の進行率から直接計算すると、逆方向のスクロールやシーク、自動再生でも同じ場面を再現しやすくなります。選択済みの項目や本文内のスクロール位置などで表示が変わる場合は、場面を共有するときにその状態も添えると再現しやすくなります。

## 5. 編集箇所を見つけやすくする構成例

Section 固有の文章、図の参照、演出のタイミングは、対応する Section の近くにあると一緒に読めます。共用する図形は SVG の `symbol` / `use` などで参照できます。スタイル、作品固有の描画・操作、確認用 UI、Unroll の配布コードは、役割ごとにまとまりを作ると変更箇所を探しやすくなります。ファイルの分割や配置は配布形態に合わせて選べます。

### 単体 HTML の配置例

例えば、`unroll-view` を `<body>` の前半に置くと、Section・Transition の並びと演出のタイミングを続けて読めます。共用の SVG 定義や長い埋め込みデータ、Unroll の配布コードは、参照や実行の順序を保てる範囲で、本文より後ろにまとめられます。ブロックが長い場合は、先頭の短い HTML コメントも編集箇所を探す目印になります。

基本デモのスタンドアロン版では、初期表示に使う CSS を `<head>` に置き、本文の後ろに Unroll 本体を埋め込んでいます。作品側のスクリプトも後ろにまとめる構成なら、依存関係に沿って並べると実行の順序を追いやすくなります。 [基本デモのスタンドアロン版](examples/basic-standalone.html)

機能ツアーでは、編集するスクリプトを配布コードより先に読めるように配置し、`customElements.whenDefined()` で要素の登録を、`ready` でビューの準備を待ってから、それぞれに依存する処理を実行しています。 [機能ツアーのソース](examples/tour.html)

## 6. 配布と動作確認の例

単体 HTML で渡したい作品では、Unroll の配布コードを埋め込み、必要な CSS、JavaScript、画像などを同梱する方法があります。外部依存がある作品では接続先や必要な条件を添え、同じ環境を再現したい場合は使用する版をリリースやコミットで示しておくと、受け取った人も動作を確認しやすくなります。 [Unroll のリリース](https://github.com/lizard-isana/unroll/releases)

Unroll を再配布する場合は、MIT ライセンスに従い、著作権表示と許諾文を保持します。 [MIT ライセンス](LICENSE)

動作確認は、変更した箇所や作品の使われ方に合わせて選べます。例えば、次のような確認ができます。

- マークアップや属性を変更したら、`ready` が解決するか、初期化時にエラーが出ないかを見る。
- 演出を変えたら、変更した位置の前後をスクロールやシークでたどる。切り替えや終点の演出なら、区間の境界も見てみる。
- 動作を保ったまま構成を整理するときは、代表的な場面をいくつか選び、変更前後で同じ区間の同じ進行位置に戻って、表示や操作の結果を比べる。
- 読みやすさや操作を確認したいときは、想定する画面サイズやキーボード操作、動きの軽減設定で試す。 [長文と動きの軽減の作例](examples/reading.html)
- 自動再生や外部入力を使う作品なら、その操作でも期待した場面が表示されるかを試す。オフラインで使う作品なら、ネットワークを切った状態で開いてみる。

確認した環境や操作、実際に見えた表示を添えると、受け取った相手も同じ条件で試せます。まだ試していない条件も分かるようにしておくと、続きを引き継ぎやすくなります。
