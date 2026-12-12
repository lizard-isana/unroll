# Unroll
スクロールを、タイムラインに。

Unroll は、スクロールに合わせて HTML コンテンツの表示を変えるライブラリです。デッキ内のスクロールで進めたり、`data-progress` 属性でページのスクロールやスライダーなど外部の入力に連動させたりできます。
外部依存なし、ビルドツール不要で、ライブラリを読み込むだけで動作します。

- [機能紹介](https://lizard-isana.github.io/unroll/) 
- [導入方法](#導入方法)
- [最小構成](#最小構成) 
- [API リファレンス](docs/api.md) 
- [サンプル](#サンプル) 
- [Releases](https://github.com/lizard-isana/unroll/releases)


## 導入方法

基本デモのスタンドアロン版は、Unroll 本体を内蔵した HTML ファイルです。ブラウザでそのまま試せます。保存して手元で開くこともできます。 [ブラウザで試す](https://lizard-isana.github.io/unroll/sample/basic-standalone.html) · [HTML ソース](examples/basic-standalone.html)

### コンテンツ制作ガイド

Unroll を使ってコンテンツを制作する場合は、
[AUTHORING.md](AUTHORING.md) を参照してください。

人と AI が共通の概念を使って制作し、
互いに編集可能なコンテンツを作るためのガイドです。

### 最小構成

[dist/unroll.js](dist/unroll.js) を `unroll.js` として次の HTML と同じフォルダーに置き、ブラウザで開きます。下にスクロールすると次の画面がフェードで現れ、上に戻ると逆向きに切り替わります。

```html
<!doctype html>
<html lang="ja">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>スクロールで画面を切り替える</title>
<script defer src="./unroll.js"></script>

<unroll-view aria-label="画面切り替えのデモ">
  <unroll-section>
    <h1>最初の画面</h1>
    <p>下にスクロールすると、次の画面が現れます。</p>
  </unroll-section>
  <unroll-transition type="fade" duration="0.5"></unroll-transition>
  <unroll-section>
    <h2>次の画面</h2>
    <p>上にスクロールすると、最初の画面に戻ります。</p>
  </unroll-section>
</unroll-view>
</html>
```

### ES Module で読み込む

HTTP で配信する場合は、リポジトリの `src/` を配置し、最小構成の `<script>` を次の行に置き換えられます。読み込むと Unroll のタグが使えるようになります。

```html
<script type="module" src="./src/index.js"></script>
```

## 基本構造とタグ

`unroll-view` の直下に画面と切り替えを並べると、その順番がタイムラインになります。

| タグ | 役割 |
| --- | --- |
| `<unroll-view>` | タイムライン全体を包むスクロール領域 |
| `<unroll-section>` | 見出しや本文など、1 画面に表示する HTML |
| `<unroll-transition>` | 章間の切り替え。末尾に置くとループ自動再生の折り返しに使う。効果は `type` で指定 |

セクションとトランジションの `duration="1"` は、`unroll-view` 一画面分のスクロール距離です。最小構成では、最初の画面が `1`、フェードが `0.5`、次の画面が `1` の計 `2.5` 画面分になります。トランジションを省略した箇所では、境界で瞬時に切り替わります。 [タグと属性の詳細](docs/api.md#マークアップ)

## エフェクト

エフェクトは、セクション間の画面切り替えと、セクション内の要素の出現・消失に使えます。方向付きのスライド、拡大・縮小、ぼかしにはフェードが伴います。

| エフェクト | 使える対象 | 出現時の動き |
| --- | --- | --- |
| `fade`（既定） | 両方 | 透明な状態から徐々に現れる |
| `slide-up` | 両方 | 下から上へ移動する |
| `slide-down` | 両方 | 上から下へ移動する |
| `slide-left` | 両方 | 右から左へ移動する |
| `slide-right` | 両方 | 左から右へ移動する |
| `scale-in` | 両方 | 80% の大きさから等倍へ拡大する |
| `scale-out` | 両方 | 120% の大きさから等倍へ縮小する |
| `blur` | 両方 | ぼかしが徐々に取れる |
| `slide` | セクション間 | 二画面が一緒に上へ移動し、次の画面が下から入る |
| `none` | セクション内の要素 | 瞬時に表示を切り替える |

### セクション間に適用する

二つの `<unroll-section>` の間に `<unroll-transition>` を置き、`type` に効果名、`duration` に画面単位のスクロール距離を指定します。

```html
<unroll-view>
  <unroll-section>最初の画面</unroll-section>
  <unroll-transition type="slide-up" duration="0.5"></unroll-transition>
  <unroll-section>次の画面</unroll-section>
</unroll-view>
```

この例では、次の画面が下から一画面分移動しながら、前の画面に重なって現れます。切り替えに使うスクロール距離は半画面分です。瞬時に切り替えるには、`duration="0"` を指定するか、`<unroll-transition>` を省略します。 [ブラウザで試す](https://lizard-isana.github.io/unroll/sample/transitions.html) · [HTML ソース](examples/transitions.html) · [API の詳細](docs/api.md#セクション間トランジション)

### 章内の動きをクロスフェードに重ねる

`unroll-transition` の負の `keyframe` は、前の章の終端から何画面分早く切り替えを始めるかを指定します。`keyframe="-0.2" duration="0.4"` ならフェードの前半 0.2 画面分だけ、前の章の `--progress` も進みます。章内の動きをフェードの最後まで続けるには、`keyframe="-0.5" duration="0.5"` のように、前倒し幅とフェードの長さを揃えます。

次の章の要素をフェード中に出し始めるには、要素側に負の `data-unroll-keyframe` を指定します。こちらの単位は章の長さに対する割合です。 [クロスフェードを試す](https://lizard-isana.github.io/unroll/sample/crossfade.html) · [HTML ソース](examples/crossfade.html)

### 自動再生のループにフェードを付ける

最後の章の後に `<unroll-transition>` を置き、HUD のループをオンにして再生します。JavaScript では、`ready` の後に `deck.loop = true` を設定して `deck.play()` を呼びます。手動スクロールと停止中のシークでは、最後の章が終点です。 [ケプラーの作例を試す](https://lizard-isana.github.io/unroll/sample/kepler.html) · [HTML ソース](examples/kepler.html) · [折り返しの指定方法](docs/api.md#ループの折り返し)

### セクション内の要素に適用する

段落や図などの HTML 要素に、効果名を `data-unroll-transition`、開始位置を `data-unroll-keyframe` で指定します。次の段落は、セクション内の進行が `0.2` に達すると 40px 下から現れ始めます。

```html
<p data-unroll-keyframe="0.2" data-unroll-transition="slide-up">
  スクロールに合わせて現れる段落です。
</p>
```

消失も指定するときは、`data-unroll-keyframe` に二つ目の位置を追加します。 [キーフレームの指定方法](#キーフレーム) · [要素エフェクトを試す](https://lizard-isana.github.io/unroll/sample/effects.html) · [HTML ソース](examples/effects.html)

## キーフレーム

`data-unroll-keyframe` は、セクションの開始を `0`、終了を `1` とする座標です。1 個目の値は出現の開始、2 個目は消失の開始です。前後のトランジションで章が表示されている範囲では、`0` より前や `1` より後にも演出を置けます。

```html
<p data-unroll-keyframe="0.2 0.75"
   data-unroll-transition="slide-up fade"
   data-unroll-duration="0.1 0.2">
  スクロールに合わせて現れ、あとで消える段落です。
</p>
```

この例では `0.2` から `0.3` までの間に下から現れ、`0.75` から `0.95` までの間にフェードで消えます。`data-unroll-duration` の値はセクション内の相対量です。例えばセクションの `duration` が `2` なら、出現の `0.1` には `0.2` 画面分のスクロールを使います。 [キーフレームと区間の詳細](docs/api.md#要素エフェクト)

## CSS

セクション内の要素は、セクション自身の進行率を CSS 変数 `--progress` として継承します。セクションに `<div class="progress-bar" aria-hidden="true"></div>` を置くと、次の CSS でスクロールに合わせてバーを左から伸ばせます。

```css
.progress-bar {
  height: 0.5rem;
  background: steelblue;
  transform: scaleX(var(--progress, 0));
  transform-origin: left;
}
```

CSS と組み込みエフェクトの両方で同じプロパティを使う場合は、外側の要素にエフェクト、内側の要素に独自の CSS を指定します。インラインの語句を移動・拡縮する場合は、`inline-block` などの変形可能なボックスを使います。 [CSS 変数の詳細](docs/api.md#css-変数)

## JavaScript

`ready` で初期化と計測を待ってから、イベントの購読や操作を行います。次の例は導入時のライブラリ読み込みに加えて、`<script type="module">` 内で実行します。

```js
await customElements.whenDefined('unroll-view');
const deck = document.querySelector('unroll-view');
await deck.ready;

deck.addEventListener('progresschange', ({ detail }) => {
  console.log(detail.progress);
});

deck.seek(0.25);
deck.playbackRate = 0.5;
deck.play();
```

`progresschange` は進行状態が変わると通知されます。`seek()` は全体の進行率を `0`〜`1` で受け取り、`seekSection(section)` はセクション要素で移動先を指定します。自動再生は `play()` / `pause()` で操作できます。

外部のスライダーなどから進行を制御するときは、`deck.setAttribute('data-progress', '0.4')` のように属性を更新します。属性を外すと、同じ場面からデッキ内のスクロールに戻れます。 [属性入力の API](docs/api.md#属性から進行を指定する)

## 再生コントロール

画面に再生コントロールを表示するには、`unroll.js` に加えて配布用の `unroll-hud.js` を HTML と同じフォルダーに置いて読み込みます。`for` には対象の `unroll-view` の ID を指定します。 [配布用 unroll-hud.js](dist/unroll-hud.js)

```html
<script src="unroll.js" defer></script>
<script src="unroll-hud.js" defer></script>
<unroll-view id="presentation">
  <unroll-section>最初の画面</unroll-section>
  <unroll-section>次の画面</unroll-section>
</unroll-view>
<unroll-hud for="presentation"></unroll-hud>
```

この例では、既定の高さが `100dvh` のビューの下に HUD が並びます。一画面に収める場合は、ビューと HUD を同じ親に置き、Grid で高さを配分できます。 [ビューと HUD の配置例](docs/api.md#見た目と配置)

標準の HUD で再生、一時停止、シーク、章移動、速度、ループを操作できます。現在の区間と全体の進捗を 0〜1 で表示し、幅が狭いときはシークバーを隠します。ページの CSS で見た目や配置を変えられます。 [HUD の API](docs/api.md#unroll-hud)

## サンプル

作例名をクリックすると、GitHub Pages で実際に操作できます。手元で試す場合は、リポジトリのフォルダー構成のままソースの HTML を開きます。

| ブラウザで試す | ソース | 試せること |
| --- | --- | --- |
| [基本](https://lizard-isana.github.io/unroll/sample/basic.html) | [basic.html](examples/basic.html) | 二つの画面をスクロールで切り替える |
| [基本の単体版](https://lizard-isana.github.io/unroll/sample/basic-standalone.html) | [basic-standalone.html](examples/basic-standalone.html) | ファイル1枚で基本の作例を動かす |
| [章の切り替え](https://lizard-isana.github.io/unroll/sample/transitions.html) | [transitions.html](examples/transitions.html) | フェード、縦スライド、横からの重ね合わせ、ぼかし |
| [クロスフェード](https://lizard-isana.github.io/unroll/sample/crossfade.html) | [crossfade.html](examples/crossfade.html) | 章内の動きとフェード、次の章の要素の出現を重ねる |
| [要素の出現と消失](https://lizard-isana.github.io/unroll/sample/effects.html) | [effects.html](examples/effects.html) | 章内のキーフレーム、要素への適用 |
| [シークと自動再生](https://lizard-isana.github.io/unroll/sample/playback.html) | [playback.html](examples/playback.html) | 再生・一時停止、進行位置、速度、ループ |
| [外部入力](https://lizard-isana.github.io/unroll/sample/external-progress.html) | [external-progress.html](examples/external-progress.html) | `data-progress` をスライダーから更新し、デッキ内のスクロールに戻す |
| [長文と動きの軽減](https://lizard-isana.github.io/unroll/sample/reading.html) | [reading.html](examples/reading.html) | 本文だけのスクロールと `prefers-reduced-motion` |
| [ケプラーの法則](https://lizard-isana.github.io/unroll/sample/kepler.html) | [kepler.html](examples/kepler.html) | 切り替え中も動く図と、自動ループ再生で表紙へ戻るフェード |
| [機能ツアー](https://lizard-isana.github.io/unroll/) | [tour.html](examples/tour.html) | タイムライン図、クロスフェード、自動再生の折り返し |

初期化に失敗した場合は、セクションが文書の順序で表示されます。表示開始後は各セクションがデッキの高さに収まり、あふれた内容はクリップされます。長い本文にはキーボードでもスクロールできる領域を用意します。

## 開発と動作確認

開発と CI は Node.js 24 系を基準にします。`build:standalone` は配布用 JavaScript、基本デモの単体 HTML、機能ツアーに埋め込まれた本体と HUD を更新します。

```sh
npm ci
npm test
npm run build:pages
npx playwright install chromium firefox webkit
npm run test:browser
npm run test:pages
```

`npm run build:pages` は、機能紹介を `build/pages/index.html` として生成します。

ブラウザの自動テストには Playwright の Chromium・Firefox・WebKit を使います。iOS Safari 実機でのタッチ操作、画面回転、アドレスバーの伸縮は今後の検証項目です。 [検証課題](ai/BACKLOG.md)

公開属性、Promise の寿命、イベント順の詳細は [API リファレンス](docs/api.md) を参照してください。開発の入口は [AGENT.md](AGENT.md) です。

## ライセンスと再配布

Unroll 本体、HUD、ドキュメント、このリポジトリで制作したサンプルの HTML・CSS・JavaScript は MIT ライセンスです。商用利用や改変、再配布ができます。複製物やコードの実質的な部分を配布する場合は、著作権表示と許諾文を同梱してください。配布用 JavaScript と基本デモ・機能ツアーの単体 HTML には、Unroll のライセンス全文が含まれています。 [LICENSE](LICENSE)

機能ツアーのリボンには、Simon Whitaker の `github-fork-ribbon-css` 0.2.3 を使用しています。 [リボンのソース](https://github.com/simonwhitaker/github-fork-ribbon-css) · [リボンの MIT ライセンス](https://github.com/simonwhitaker/github-fork-ribbon-css/blob/gh-pages/LICENSE)
