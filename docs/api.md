# Unroll API

配布用の `unroll.js` を通常の `<script>` で読み込むか、ブラウザで `src/index.js` を ES Module として読み込むと、`unroll-view`、`unroll-section`、`unroll-transition` が登録されます。

ES Module では `UnrollViewElement`、`UnrollSectionElement`、`UnrollTransitionElement` を名前付きでインポートできます。通常の `<script>` で配布版を読み込んだ場合は、登録後に `customElements.get('unroll-view')` などで対応するクラスを取得できます。

## マークアップ

| 要素 | 属性 | 値 |
| --- | --- | --- |
| `unroll-view` | `data-progress` | 任意。指定中は全体進行率を属性から与える |
| `unroll-section` | `duration` | 単位を付けない有限の正数。既定値 1 |
| `unroll-transition` | `duration` | 単位を付けない有限の非負数。既定値 1、0 は瞬時 |
| `unroll-transition` | `keyframe` | 前のセクション終了からの開始オフセット。画面単位の有限の非正数。既定値 0 |
| `unroll-transition` | `type` | `fade`（既定）、`slide`、`slide-up`、`slide-down`、`slide-left`、`slide-right`、`scale-in`、`scale-out`、`blur` |

`unroll-view` の直下には `unroll-section` と `unroll-transition` を並べます。先頭にはセクションを置きます。セクション間のトランジションは二つのセクションの間に、ループの折り返しは末尾に置きます。隣接するセクションは境界で瞬時に切り替わります。本文や操作要素はセクション内に置きます。直下の空白とコメントは無視され、`unroll-view` の入れ子は検証エラーになります。

区間の構造、`duration`、`keyframe`、`type`、要素エフェクトの指定は、接続後の初期化時に読み取ります。初期化後にこれらを変更した場合は、ビューを切断して再接続すると再検証されます。`data-progress` は実行中にも更新できます。 [属性から進行を指定する](#属性から進行を指定する)

### 表示とレイアウト

通常の進行入力は `unroll-view` 内の縦スクロールです。操作可能なルートの既定の高さは `100dvh` で、寸法は外部 CSS で指定できます。セクションの背景色は `--unroll-background`（既定 `#fff`）で指定できます。

計測が済むまで、およびマークアップ検証に失敗した場合、セクションは通常の文書の流れに並びます。`ready` が解決した後は、表示中かつ active なセクションの内容にポインター操作が届きます。トランジション中は前後のセクションが操作対象から外れます。セクションの内容が表示領域を超える場合は、ビューの高さを調整したり、本文の内部スクロールを設けたりできます。 [長文の作例を試す](https://lizard-isana.github.io/unroll/sample/reading.html) · [HTML ソース](../examples/reading.html)

既定では、セクション内の要素の `z-index` と `mix-blend-mode` は、そのセクションを範囲として描画します。負の `z-index` の要素はセクション自身の背景より手前に描かれます。セクションの表示レイヤーに適用する `isolation` は、`--unroll-isolation` で変更できます。値は `isolate`（既定）または `auto` です。

```css
unroll-section.shared-stacking {
  --unroll-isolation: auto;
}
```

`auto` の場合も、トランジションで使う `opacity`、`z-index`、`transform`、`filter` は CSS の規則に従って重ね合わせコンテキストを作ります。

### セクション間トランジション

| `type` | 表示 |
| --- | --- |
| `fade` | 前の画面に重ねて次の画面がフェードインする |
| `slide` | 二画面が一緒に上へ移動し、次の画面が下から入る |
| `slide-up` / `slide-down` / `slide-left` / `slide-right` | 次の画面が下／上／右／左から、表示領域の高さまたは幅の 100% を移動しながらフェードインする |
| `scale-in` / `scale-out` | 次の画面が中央を基準に 80%／120% から等倍へ変化しながらフェードインする |
| `blur` | 次の画面のぼかしが 8px から 0 へ変化しながらフェードインする |

`fade` と方向付きの `slide-*`、`scale-*`、`blur` では、前の画面がその場に残り、次の画面が手前に重なります。瞬時に切り替えるには `duration="0"` を指定するか、`unroll-transition` を省略します。 [切り替えを試す](https://lizard-isana.github.io/unroll/sample/transitions.html) · [HTML ソース](../examples/transitions.html)

#### セクションの進行とクロスフェード

`type="fade" keyframe="-0.2" duration="0.4"` と前後に長さ 1 の章を置くと、位置 0.8 から 1.2 までフェードし、全体の `duration` は 2.2 です。前の章の `progress` と `--progress` は位置 1 まで進み、フェードの後半は 1 に留まります。`keyframe="-0.5" duration="0.5"` なら、前の章の進行とフェードが同じ位置で終わります。

フェード中、次の章の公開 `progress` と `--progress` は 0 です。要素単位で早く出現させるには、負の `data-unroll-keyframe` を使います。`unroll-transition` の `keyframe` は画面単位、要素のキーフレームは所属する章の長さに対する割合です。

前倒し幅はトランジションの `duration` 以下で、前のセクションの `duration` より小さくしてください。範囲外の指定では `ready` が `RangeError` で拒否されます。 [クロスフェードを試す](https://lizard-isana.github.io/unroll/sample/crossfade.html) · [HTML ソース](../examples/crossfade.html)

### ループの折り返し

セクションが二つ以上あるデッキでは、末尾の `unroll-transition` で最後のセクションから最初のセクションへ切り替えられます。`type`、`keyframe`、`duration` はセクション間と同じ指定です。

```html
<unroll-view>
  <unroll-section>最初の場面</unroll-section>
  <unroll-section>最後の場面</unroll-section>
  <unroll-transition type="fade" keyframe="-0.5" duration="0.5"></unroll-transition>
</unroll-view>
```

HUD でループをオンにして再生するか、`await deck.ready` の後に `deck.loop = true` を設定して `deck.play()` を呼ぶと、末尾のトランジションを通って先頭へ戻ります。末尾のトランジションを省略するか `duration="0"` を指定すると、先頭へ瞬時に戻ります。手動スクロール、停止中の `seek(1)`、`data-progress="1"` では最後のセクションの終端を表示します。

ループ自動再生中の全体の `duration` には、末尾のトランジションのうち最後の章と重ならない分が加わります。例えば `keyframe="-0.2" duration="0.5"` なら 0.3 画面分、上の例では 0 画面分です。再生の開始・停止やループの切り替えでは、画面単位の `position` を基準にスクロール位置を合わせます。折り返し中に一時停止すると最後の章の表示に戻り、最後の章の終端より先へ進んでいた場合は終端に戻ります。末尾の指定は初期化時に検証します。 [ケプラーの作例を試す](https://lizard-isana.github.io/unroll/sample/kepler.html) · [HTML ソース](../examples/kepler.html)

### 要素エフェクト

組み込みの要素エフェクトはセクション内の HTML 要素に適用されます。インライン SVG 全体に出現・消失を付ける場合は、SVG を囲む HTML 要素に属性を指定できます。

| 属性 | 値 |
| --- | --- |
| `data-unroll-keyframe` | 出現開始と任意の消失開始。0 は章の開始、1 は終了。前後のトランジションで章が表示される範囲まで指定できる |
| `data-unroll-transition` | `none`、`fade`（既定）、`slide-up`、`slide-down`、`slide-left`、`slide-right`、`scale-in`、`scale-out`、`blur` |
| `data-unroll-duration` | セクション内の進行量で指定。各値は 0〜1、既定値 0.1 |

値は空白区切りです。消失も指定する場合、効果名・duration の一値指定は出現と消失で共用し、二値指定は個別に適用します。出現と消失の区間が重なる場合や、開始・終了が章の表示区間を越える場合は初期化エラーになります。duration 0 と `none` は瞬時に切り替わります。属性を省略した要素は管理対象外です。

たとえば、長さ 2 の章に入るトランジションが 1 画面分あり、出るトランジションが章の終了後に 0.5 画面分続く場合、章内座標では `-0.5〜1.25` を使えます。0 より前や 1 より後まで伸びるエフェクトは、その範囲でも章内座標で描画します。公開 `progress` と `--progress` は 0〜1 です。

最初から表示して章の終了後に消すには、たとえば `data-unroll-keyframe="0 1.125" data-unroll-duration="0 0.25"` と指定します。この要素を置く章は、終端後も章の長さの 0.375 倍以上表示される必要があります。 [章をまたぐ演出を試す](https://lizard-isana.github.io/unroll/sample/crossfade.html) · [HTML ソース](../examples/crossfade.html)

末尾にトランジションがある場合は、その表示範囲を使って最初と最後のセクションの要素エフェクトも検証します。ループ自動再生の折り返しでは、最初のセクションの負のキーフレームと、最後のセクションの 1 より後のキーフレームを描画できます。

## ルートの JavaScript API

| メンバー | 動作 |
| --- | --- |
| `ready` | 計測と初期表示の反映が済むと解決する `Promise<void>`。構造、区間や要素エフェクトの属性に検証エラーがある場合は拒否 |
| `duration` / `position` | 全体の長さ / 現在位置。いずれも表示領域の高さを 1 とする座標 |
| `progress` | 全体進行状態。先頭は 0、最下端は厳密に 1 |
| `current` | 現在のセクションまたはトランジション。計測待ちや検証失敗時は `null` |
| `seek(progress)` | 有限の数値を 0〜1 にクランプして即時シーク。スクロール入力では実位置を同期反映し、属性入力では `data-progress` を更新 |
| `seekSection(section)` | このビューの `unroll-section` が単独で active になる区間へ即時シーク。属性入力では `data-progress` を更新 |
| `playing` | 自動再生中なら true |
| `play()` / `pause()` | 再生・停止。停止中に終端から再生すると先頭に戻る |
| `playbackRate` | 正の有限数。既定値 1（表示領域一画面分 / 秒） |
| `loop` | 自動再生を折り返す。末尾にトランジションがあれば折り返し時に使う。既定値 false |

例えば長さ 1 のセクション、長さ 0.5 のトランジション、長さ 2 のセクションを並べると、全体の `duration` は 3.5 です。`position` が 1.75 なら、全体の `progress` は 0.5、最後のセクション内の `progress` は 0.125 です。

スクロール入力の `seek()` は、ブラウザで到達可能なスクロール座標に丸められます。章の境界を直接指定すると前の区間に着地する場合があります。章移動には `seekSection(section)` を使います。対象がこのビューのセクションでなければ `TypeError` を投げます。区間が短く到達可能な位置を選べない場合は、位置を保って `RangeError` を投げます。属性入力はスクロール座標の丸めを経由しません。

`ready` は接続前から取得でき、同じ待機中は同一の Promise を返します。文書の解析中に接続したルートは `DOMContentLoaded` まで待ちます。表示領域の高さが 0 の間は両方の入力方式で、実スクロール範囲が 0 の間はスクロール入力で待機します。利用可能になった後に切断、または計測不能を検出すると新しい Promise を返すため、再接続後は `await deck.ready` と現在のプロパティを読み直します。不正なマークアップを修正した場合は、切断・再接続で再検証します。

待機中や検証失敗時の `seek()`、`seekSection()`、`play()` は `InvalidStateError` を投げます。利用可能な状態で `seek()` に有限の数値以外を渡すと `TypeError`。 `playbackRate` に数値以外を設定すると `TypeError`、非有限または 0 以下なら `RangeError` です。

### 属性から進行を指定する

`<unroll-view data-progress="0.4">` はタイムライン全体の 40% を表示します。属性指定中はデッキ内の進行用スクロール領域が畳まれ、`deck.setAttribute('data-progress', '0.65')` や `seek(0.65)` で表示を同期更新できます。有限の数値は 0〜1 にクランプします。

空文字や不正値では直前の有効な進行率を保ちます。スクロール入力から空文字や不正値で切り替えた場合も、直前のスクロールに対応する進行率を引き継ぎます。保持する位置がない場合は 0 から始まります。

再生中に属性を付けると `pause` が発火します。属性指定中は `play()` が `InvalidStateError` を投げます。属性を外すと、最後の進行率に対応する実スクロール位置から操作できます。

外部入力の作例では、スライダーで属性を設定し、チェックを外すとデッキ内のスクロールに戻ります。 [ブラウザで試す](https://lizard-isana.github.io/unroll/sample/external-progress.html) · [HTML ソース](../examples/external-progress.html)

## CSS 変数

| 変数 | 動作 |
| --- | --- |
| `--progress` | ルートと各区間が自身の進行率を公開する。セクション内の要素は最も近いセクションの値を継承する |
| `--unroll-background` | セクションの背景色。既定は `#fff` |
| `--unroll-isolation` | セクションの表示レイヤーの `isolation`。既定は `isolate` |

## 区間とイベント

セクションとトランジションは `duration`、`progress`、`active` を持ちます。セクションには表示対象を示す `visible` もあります。トランジション中はその区間だけが active となり、前後のセクションが visible になります。ルートと各区間は CSS の `--progress` で自身の進行位置を公開します。

折り返し中の `current` は末尾のトランジションです。ループ自動再生中に `seek(1)` すると、全体の `progress` は 1、`current` は最初の章、その章の `progress` は 0 になります。再生が進むと先頭のスクロール位置へ折り返します。

`progresschange` はバブリングせず、Shadow DOM の境界を越えません。全公開値・CSS・表示を更新してから、変化のあった区間を DOM 順に、最後にルートを通知します。通知中の `seek()`、`seekSection()`、`play()`、`pause()`、`data-progress` や `loop` の変更による表示更新はその通知の後に呼び出し順で適用します。途中の呼び出しが例外を投げても後続の呼び出しは適用され、最初の例外が元の呼び出し元に投げられます。

| 発火元 | イベント | 内容 |
| --- | --- | --- |
| セクション | `progresschange` | `detail = { progress, active, visible }` |
| トランジション | `progresschange` | `detail = { progress, active }` |
| ルート | `progresschange` | `detail = { position, progress, duration, current }` |
| ルート | `play` / `pause` | 再生状態が変わったとき |
| ルート | `ended` | 非ループ再生が終端で終了したとき。終端の公開状態を反映し、`pause` の後に通知 |

非ループ再生中の `seek(1)` は同期的に終端を表示します。次の再生フレームでも再生中で終端にいれば、そのフレームで終了を通知します。

## unroll-hud

`unroll-hud.js` を通常の `<script>` で読み込むか、`src/hud.js` を ES Module として読み込むと、任意の操作用要素 `unroll-hud` が登録されます。ES Module では `UnrollHudElement` を名前付きでインポートでき、通常の `<script>` で配布版を読み込んだ場合は登録後に `customElements.get('unroll-hud')` でクラスを取得できます。

属性 `for` に、同じ文書または同じ Shadow Root 内の `unroll-view` の一意な ID を指定します。ビューの準備ができると操作を始められます。`data-progress` 指定中は、準備済みのビューのシーク、章移動、進捗表示を使えます。

標準の HUD は再生・一時停止とループをアイコンで示し、ドットで章を移動します。章名のツールチップと読み上げ名には、`data-title`、`aria-label`、最初の見出しの順で利用できる名前を使います。進捗は `Section 1` のような章番号付きの表示と `Total` に分け、0〜1 の値を小数第2位まで表示します。章間では `Transition 1→2` のように前後の章番号を示します。ツールチップで元の値と遷移の種類を確認できます。

標準の操作名とツールチップには `Play`、`Pause`、`Speed` などの短い英語を使います。章名を取得できない場合は `Chapter 1` のように表示します。

### 見た目と配置

標準のバーは HUD 自身の幅に合わせて配置を切り替えます。幅が狭いときはシークバーを隠し、再生・速度・ループの操作欄を小さくします。章選択のドットは中央に揃い、狭い場合は独立した行に並びます。

標準のバーは、`--unroll-hud-background`（既定は透明）、`--unroll-hud-color`（既定は継承）、`--unroll-hud-accent`（既定はグレーの `#757575`）、`--unroll-hud-gap` で調整できます。`::part()` で指定できる部品名は `toolbar`、`play`、`seek-field`、`seek`、`readouts`、`progress`、`section-progress`、`chapters`、`chapter`、`transport`、`rate`、`loop` です。HUD 自身の `--unroll-hud-progress` は、対象ビューの全体進行率を 0〜1 で表します。

ビューと HUD を同じ親 `.unroll-player` に入れ、親に確定した高さを与えると、HUD の実際の高さを Grid の `auto` 行に任せられます。以下の例ではページの余白を省いて画面全体を使い、HUD を隠すか外すとビューが親の高さを使います。

```css
body { margin: 0; }
.unroll-player { height: 100dvh; }
.unroll-player > unroll-view { height: 100%; box-sizing: border-box; }
.unroll-player:has(> unroll-hud:defined:not([hidden])) {
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto;
}
```

### 操作欄の差し替え

`slot="controls"` を指定した子要素を渡すと、標準のバーを差し替えられます。操作に使う要素に以下の `data-unroll-control` を付けます。ボタンの内容や配置はページ側で指定します。

| 値 | 要素と動作 |
| --- | --- |
| `play` | `button`。再生と一時停止を切り替え、再生中は `data-playing` が付きます。読み上げ名は `data-play-label` / `data-pause-label` で指定できます |
| `seek` | `input type="range"`。範囲は `min="0" max="1"`。中間位置にシークできるように、例えば `step="0.001"` を指定 |
| `progress` | `output`。全体の進捗値（0〜1） |
| `section-progress` | `output`。現在の章またはトランジションの進捗値（0〜1） |
| `rate` | `select`。選択肢の値に正の数値を指定 |
| `loop` | チェックボックス、または `aria-pressed` が反映される `button` |

外部 JavaScript が速度やループを直接変更した場合、表示は次に HUD がビューの状態を読み直したときに同期します。標準の操作欄と、差し替えた操作欄をそれぞれ試せます。 [標準 HUD を試す](https://lizard-isana.github.io/unroll/sample/playback.html) · [標準 HUD の HTML ソース](../examples/playback.html) · [機能ツアーを試す](https://lizard-isana.github.io/unroll/) · [機能ツアーの HTML ソース](../examples/tour.html)

本体の境界の定義と受入条件は [MVP 仕様書](../ai/unroll-spec-v0.2.md) を参照してください。
