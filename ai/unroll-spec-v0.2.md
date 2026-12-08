# Unroll — 設計仕様書 v0.2

Status: Draft / MVP implementation specification  
対象: Codex による初期実装  
プロジェクト名: Unroll  
本文の MUST は実装要件、SHOULD は推奨、対象外は今回実装しないものとする。

v0.2: プロジェクト名・タグ名を確定し、セクション内の宣言的な出現・消失エフェクトを追加。セクション間でも方向付きスライド、拡縮、ぼかしを利用できる。

## 1. 目的と基本方針

HTML / CSS / JavaScript で記述されたコンテンツを、スクロール位置に応じて表示・進行させる、小規模なライブラリ Unroll を実装する。プレゼンテーションは主な用途の一つだが、用途を限定しない。

- Web Components（Custom Elements、Shadow DOM、slot）を使用する。
- コンテンツをセクションに分割し、各セクションに表示領域の高さを単位としたスクロール距離を割り当てる。
- セクション間のトランジションにも独立したスクロール距離を割り当てられる。
- スクロール位置から各要素の正規化された進行状態 `progress`（0〜1）を求める。
- 前進・後退・任意位置への移動を同じ状態計算で扱う。
- コンテンツの表現には標準の HTML / CSS / JS を使用する。独自のアニメーション記述言語、描画エンジン、UI フレームワークは導入しない。
- スクロールそのものはブラウザのネイティブ機能を使用する。ホイールやタッチ操作を独自実装しない。
- ライブラリは進行位置とセクション間の表示制御を担当する。セクション内部には任意指定の簡単な標準出現・消失エフェクトを提供するが、それ以外の表現はコンテンツ制作者に委ねる。

依存ライブラリのない JavaScript ES Modules を基本とする。開発・テスト用依存は許容する。

## 2. マークアップ

### 2.1 最小構成

```html
<script type="module" src="./src/index.js"></script>

<unroll-view>
  <unroll-section>
    <h1>Earth and Moon</h1>
  </unroll-section>

  <unroll-section duration="3">
    <h2>Orbit of the Moon</h2>
    <canvas id="orbit"></canvas>
  </unroll-section>
</unroll-view>
```

`unroll-view` はプレゼンテーションのルート。`unroll-section` は直接の子要素として配置する。通常の HTML 要素はセクション内部に置く。

### 2.2 トランジションを含む構成

```html
<unroll-view id="deck">
  <unroll-section id="intro" duration="1">
    <h1>Earth and Moon</h1>
  </unroll-section>

  <unroll-transition type="fade" duration="0.5"></unroll-transition>

  <unroll-section id="orbit-scene" duration="3">
    <h2>Orbit of the Moon</h2>
    <canvas id="orbit"></canvas>
  </unroll-section>

  <unroll-transition type="slide" duration="1"></unroll-transition>

  <unroll-section id="outro" duration="1">
    <h2>Conclusion</h2>
  </unroll-section>
</unroll-view>
```

トランジションは前後のセクションの間に置く独立した要素で、独自の表示コンテンツを持たない。直前と直後のセクションを表示対象とする。

### 2.3 コンポーネントと属性

| 要素 | 属性 | 型・既定値 | 意味 |
| --- | --- | --- | --- |
| `unroll-view` | `data-progress` | 有限の数値文字列、任意 | 指定中は全体進行率を属性から与える。省略時はスクロール位置を使う |
| `unroll-section` | `duration` | 有限の正数、既定値 `1` | セクションが消費するスクロール距離 |
| `unroll-transition` | `duration` | 有限の非負数、既定値 `1` | トランジションが消費するスクロール距離 |
| `unroll-transition` | `type` | `fade` / `slide` / `slide-up` / `slide-down` / `slide-left` / `slide-right` / `scale-in` / `scale-out` / `blur`、既定値 `fade` | トランジションの方式 |

`duration` は単位を持たない数値文字列（小数可）。`3vh`、`3px`、`NaN`、空文字列などは不正とする。省略時のみ既定値を使う。セクションの `duration=0` は不可。トランジションの `duration=0` は瞬時切り替えとして扱う。

トランジションの省略は瞬時切り替えを意味し、暗黙のスクロール距離は追加しない。

ルートには少なくとも一つのセクションが必要。先頭・末尾のトランジション、連続するトランジション、未知の直接の子要素、未知のトランジション型、プレゼンテーションの入れ子は不正。空白・コメントは無視する。初期化時に検証し、エラー内容をコンソールに明示して初期化を中止する。部分的に有効なタイムラインへ勝手に修正しない。

### 2.4 セクション内の要素エフェクト

```html
<unroll-view>
  <unroll-section duration="3">
    <h1>Earth and Moon</h1>

    <p data-unroll-keyframe="0.2">
      地球には一つの衛星がある。
    </p>

    <img src="moon.png" alt="月"
         data-unroll-keyframe="0.4"
         data-unroll-transition="slide-up"
         data-unroll-duration="0.15">

    <p data-unroll-keyframe="0 0.5"
       data-unroll-duration="0 0.2">
      最初から表示され、0.5 から消え、0.7 で完全に消える。
    </p>
  </unroll-section>
</unroll-view>
```

通常の HTML 要素に `data-unroll-*` 属性を追加するだけで利用できる。要素エフェクトは任意であり、これらの指定のない要素には何もしない。詳細は 5.3〜5.7 に定義する。セクション間の `unroll-transition` とは異なり、タイムラインに新しい区間を追加しない。

## 3. スクロール空間と進行状態

### 3.1 単位

表示領域の実際の高さを `H` CSS px とする。1 duration unit = H CSS px（公称値）。画面の物理解像度や devicePixelRatio には依存しない。

`duration="1"` のセクションは一画面分のスクロール距離を消費する。演出のない場合、通常のプレゼンテーションの一ページに相当する。ただし MVP ではスクロールスナップを行わず、ページ送り操作そのものを模倣しない。

表示領域はスクロール中も一定の位置・サイズを保つ。`duration` は表示要素の高さではなく、進行のために確保する距離を示す。

### 3.2 タイムライン

DOM 順にセクションとトランジションを並べ、それぞれに開始位置 `start`、終了位置 `end` を割り当てる。

```text
start[i] = sum(duration[0..i-1])
end[i]   = start[i] + duration[i]
D        = sum(duration)
```

上記 2.2 の例：

```text
   Section A   Fade     Section B       Slide     Section C
  ├──────────┼──────┼─────────────────┼─────────┼──────────┤
  0          1     1.5               4.5       5.5        6.5
                        position →
```

タイムライン全体の長さ `D = 6.5`。最後のセクションも一画面分の進行距離を持つ。

### 3.3 スクロール位置との対応

スクロール領域の高さは原則 `H * (D + 1)` とし、公称の進行距離 `H * D` を確保する。余分な一画面は表示領域そのものに必要であり、タイムラインの区間ではない。

スクロール入力では、現在のレイアウトで実際に到達できる最下端の `scrollTop` を `maxTop` とする。高さと `maxTop` が正のとき、手動スクロール、シーク、自動再生はすべて実位置を読み、同じ式で公開状態を求める。整数の `scrollHeight - clientHeight` は小数の実測終端とずれることがある。

```js
const clamp01 = x => Math.max(0, Math.min(1, x));
const progress = clamp01(scrollTop / maxTop);
const position = progress * D;
```

`position` は duration unit、`progress` はプレゼンテーション全体の正規化位置。両端では厳密に 0 と 1 を返す。固定のピクセル許容幅で到達可能な中間位置を端点に丸めない。計測のための一時移動は公開状態や Unroll のイベントに反映しない。計測手順の例は [実装メモ](IMPLEMENTATION.md) を参照。

`data-progress` がある間は、その値から全体進行率を求め、`position = progress * D` として同じタイムラインを評価する。デッキの進行用スクロール領域を畳み、属性値をスクロールによるピクセル丸めを経ずに反映する。

各正の長さを持つ区間の進行状態は次式で求める。

```js
localProgress = clamp01((position - start) / duration);
```

長さ 0 のトランジションには除算を行わず、境界より前を 0、境界以降を 1 とする。長さ 0 の区間は現在区間の候補にしない。

### 3.4 境界条件

- 区間の所属判定は原則 `[start, end)`。境界では後続の正の長さを持つ区間に所属する。
- 全体終端では `position = D` とし、最後のセクションを現在区間とする。そのセクションの `progress` は厳密に 1 とする。
- 過去のセクションの `progress` は 1、未来のセクションは 0。表示されていない場合も同じ。
- トランジション中、前のセクションは `progress=1`、次のセクションは `progress=0` に保持する。
- スクロールの向きや直前の状態を使って progress を計算しない。
- ジャンプで中間区間を飛び越えた場合も、到達位置の状態を直接計算する。通過イベントを疑似的に再生しない。

### 3.5 表示状態

| 現在区間 | 表示するセクション | active |
| --- | --- | --- |
| Section A | A のみ | A のみ true |
| Transition A → B | A と B | 全セクション false、トランジションのみ true |
| Section B | B のみ | B のみ true |

`active` は現在区間への所属、`visible` は表示対象として選択されていることを示す。トランジション開始時、opacity が 0 の後続セクションも `visible=true` とする。`visible` は画素単位の実際の可視性を表すものではない。

## 4. 表示実装

以下は推奨する参照実装の構造。公開 API と振る舞いが同等であれば、内部実装は変更してよい。

```text
unroll-view (scroll container)
  #shadow-root
    .track                 height: H * (D + 1)
      .stage               position: sticky; top: 0; height: H
        <slot>             セクションを同一画面に重ねる
  light DOM
    unroll-section
    unroll-transition      表示しない
    unroll-section
```

- 計測に成功して操作可能なルートは既定で `display: block; height: 100dvh; overflow-y: auto; overflow-x: hidden;`。外部 CSS によるルートの高さ・幅の指定を許容する。計測待ちや検証の失敗時は、セクションを通常の文書の流れに並べる。水平スクロールは対象外。
- `.track` と `.stage` の高さは実測した `clientHeight` に基づいて設定する。`.stage` は表示領域に固定し、コンテンツをクリップする。
- すべてのセクションを同じ表示領域に重ねる。セクションごとに Shadow DOM と slot を持ち、内部の表示ラッパーとライブラリが操作する外側のレイヤーを分離する。
- トランジション用の opacity / transform / transform-origin / filter / z-index は外側のレイヤーに適用し、セクション内部の CSS やアニメーションと合成する。
- 各セクションの表示レイヤーは既定で、通常表示でもトランジション中でも独立した重ね合わせコンテキストとする。セクション内の要素に指定した `z-index` の重なりと `mix-blend-mode` の背景との合成は、そのセクション内で行う。負の `z-index` を持つ内容もセクション自身の背景より手前に描く。セクションの `--unroll-isolation`（既定 `isolate`）に `auto` を指定すると、内部レイヤーに `isolation: auto` を適用する。トランジションの `opacity`、`z-index`、`transform`、`filter` による重ね合わせは CSS の規則に従う。
- 制作者はセクション内部を通常の HTML / CSS でレイアウトする。セクションは表示領域と同じサイズを占める。コンテンツが領域を超える場合のレイアウト・縮小・内部スクロールは制作者の責務。
- 非表示セクションの DOM は破棄しない。`visibility: hidden` 等で表示を抑え、`inert` を利用して操作・フォーカス・アクセシビリティツリーへの参加を抑制する。トランジション中は両セクションを `inert` にする。必要に応じてフォーカスをルートへ退避する。フォーカスを強制移動させるのは非表示・inert 化される要素内にある場合に限る。
- 重ねて配置した各セクションの外枠はポインターの対象から外し、表示中かつ active なセクションの内容を操作可能にする。
- セクションの既定背景は不透明とし、ルートの CSS カスタムプロパティ `--unroll-background`（既定 `#fff`）を使用する。制作者はセクション内部で任意の背景・デザインを指定できる。
- ルートをキーボードでフォーカス可能にする（制作者指定の tabindex は尊重）。ネイティブなキー操作・スクロールバーを妨げない。独自のページ送りキー操作は実装しない。
- `ResizeObserver` でルートのサイズを監視する。サイズ変更時は全体 `progress` を維持してスクロール位置を再設定する。
- 表示領域の高さが 0、またはスクロール入力で実スクロール範囲が 0 の間は 6.1 の計測待ちとする。同じ接続中に計測不能になった場合は直前の有効な全体 `progress` を内部に保持し、計測可能になったときに復元する。再接続時には現在の進行入力を採用する。

## 5. セクション間トランジションと要素エフェクト

トランジションは時間ベースの CSS transition ではなく、区間内の `progress` によって表示を直接決める。

### 5.1 fade

前のセクションを下層、次のセクションを上層に重ねる。`p` はトランジションの progress。

```text
outgoing: opacity = 1, transform = none
incoming: opacity = p, transform = none
```

既定の不透明な背景を使う場合、これで通常のクロスフェードとなる。透明背景等に変更した場合の合成結果は制作者の責務とする。`p=0` では前のセクション、`p=1` では次のセクションの表示に一致する。

### 5.2 slide

前のセクションが上へ移動し、次のセクションが下から入る。

```text
outgoing: translateY(-100 * p %)
incoming: translateY(100 * (1 - p) %)
opacity: 1 (both)
```

### 5.2.1 方向付きスライド、拡縮、ぼかし

前のセクションをその場に表示し、次のセクションの表示レイヤーに §5.5 の効果を `q=p` で適用して手前に重ねる。方向付きのスライドでは、初期変位を縦方向はレイヤーの高さ、横方向は幅の 100% とする。拡縮はレイヤーの中央が基準。ぼかしは次のレイヤーだけに適用する。表示領域からはみ出した描画はステージでクリップする。

すべてのトランジションを線形とする。スクロールを戻せば逆方向に進み、途中位置へのシークでも同じ表示になる。描画は区間の進行率から直接計算する。

前後のセクションには §3 の進行率、可視性、操作可否の規則を適用する。区間を出ると、非表示要素を含めてライブラリ管理下の opacity / transform / transform-origin / filter / z-index を正規状態に戻す。

カスタムトランジション登録 API、イージング、複数効果の合成は MVP 対象外。ただし内部のトランジション計算を分離し、後から追加しやすい構造とする。

### 5.3 要素エフェクトの属性と単位

標準エフェクトはセクション内の要素の出現（enter）と任意の消失（exit）だけを扱う。独立したタイマーや通過イベントを持たず、所属するセクションの `progress` から毎回表示状態を求める。

| 属性 | 値 | 省略時 | 意味 |
| --- | --- | --- | --- |
| `data-unroll-keyframe` | `start` または `start end` | 管理対象外 | 出現開始位置、任意の消失開始位置 |
| `data-unroll-transition` | エフェクト名 1 個または 2 個 | `fade` | 出現・消失に使うエフェクト |
| `data-unroll-duration` | 数値 1 個または 2 個 | `0.1` | 出現・消失に要する進行量 |

- いずれも空白区切り。前後の空白は無視する。コンマ区切りは不可。
- `keyframe` は有限の 0〜1 の数値。`duration` も有限の 0〜1 の数値。空文字列、単位付き数値、NaN、Infinity、負数は不正。
- `keyframe` の第 1 値は出現開始位置、第 2 値は消失開始位置。第 2 値を省略した場合は消失しない。
- `transition` と `duration` の値が 1 個の場合、消失指定があればその値を出現・消失の双方に使う。2 個の場合は出現・消失それぞれの値とする。消失指定がない場合に 2 個の値を指定するのは不正。
- `keyframe` 属性が存在しない要素は管理対象外とし、他の二つの属性だけがあってもエフェクトを適用しない。省略時の `fade` / `0.1` は管理対象要素にのみ適用する。
- `data-unroll-duration` の単位はセクション内の正規化進行量。セクション自体の `duration`（表示領域の高さを単位とするスクロール距離）とは異なる。セクション duration が 3 で要素 duration が 0.2 なら、要素のエフェクト区間は 0.6 画面分に相当する。セクションの duration を変更しても相対タイミングを維持する。
- `duration=0` は指定された keyframe における瞬時切り替え。`transition=none` もエフェクトを伴わない瞬時切り替えとし、実効 duration を 0 とする。

標準エフェクトの対象は、セクションの light DOM に含まれる `data-unroll-keyframe` 付きの HTML 要素とする。SVG 内部の要素・他のコンポーネントの Shadow DOM 内部への自動適用は MVP の対象外。SVG 全体や Canvas は HTML のラッパーに指定して演出できる。入れ子の対象要素は個別に計算し、祖先と子の描画効果はブラウザの通常の合成に従う。

### 5.4 区間の検証と表示状態

出現開始を `a`、出現 duration を `da`、消失開始を `b`（任意）、消失 duration を `db` とする。以下の duration は `none` を 0 とした実効値。

```text
0 <= a <= 1
0 <= da <= 1
 a + da <= 1

消失が指定されている場合:
0 <= b <= 1
0 <= db <= 1
 a + da <= b
 b + db <= 1
```

出現と消失の区間を重複させない。接する場合は許容する。不正な値、未知のエフェクト名、範囲外の区間は初期化時にエラーとし、ルートの `ready` を reject する。浮動小数点演算による微小誤差（例: `0.1 + 0.2`）は許容し、実質的に等しい境界を正規化する。任意の区間を勝手に短縮・並べ替えしない。

```js
const clamp01 = x => Math.max(0, Math.min(1, x));
const ramp = (p, start, duration) =>
  duration === 0
    ? (p >= start ? 1 : 0)
    : clamp01((p - start) / duration);

const enter = ramp(p, a, da);
const exit = b === undefined ? 1 : 1 - ramp(p, b, db);
const effectProgress = Math.min(enter, exit);
```

`p` は所属セクションの `progress`。上記は状態計算の参照式。実装では数学的な境界が浮動小数点誤差で 0 / 1 からずれないよう処理する。`effectProgress=0` は完全非表示、`1` は完全表示。進行方向に依存しない。

- `p < a` は非表示。
- `a <= p < a + da` は出現エフェクトを適用する（`da=0` ならこの区間は存在しない）。
- 出現完了後、消失開始までは通常の表示状態とする。
- 消失指定がある場合、`p >= b` では消失エフェクトを適用する。同じエフェクトを逆向きに評価し、消失完了後は非表示。
- 消失開始が出現完了と一致する場合は消失側を優先する。両方が瞬時で同時に指定されている場合は非表示となる。
- 出現と消失で異なるエフェクト名が指定されていても、同じ `effectProgress` を使える。出現側のエフェクトを消失開始前、消失側を消失開始以降に選択する。完全表示時の効果はどちらも同じ中立状態となるようにする。
- イージングは MVP では線形。方向別の処理、時間ベースの CSS transition、独自のタイマーは使用しない。

セクション間トランジション中、前のセクションの要素エフェクトは `p=1`、次のセクションは `p=0` の状態を維持する。前後のセクションへのシーク、途中位置へのジャンプ、自動再生も同じ評価式を使う。

### 5.5 組み込みエフェクト

以下の表は要素エフェクトの一覧。`q` は `effectProgress`。消失時も同じ関数を `q=1→0` で評価する。セクション間の `fade`、方向付きスライド、拡縮、ぼかしは、次のセクションの出現に同じ補間を使う。スライドの初期変位は §5.2.1 に従う。瞬時のセクション切り替えにはトランジションの省略または `duration=0` を使う。

| 名前 | `q=0` 側 | `q=1` 側 | 補間 |
| --- | --- | --- | --- |
| `none` | 非表示 | 通常表示 | 瞬時 |
| `fade` | opacity 0 | opacity 1 | opacity = q |
| `slide-up` | 下へ 40 CSS px、opacity 0 | 移動なし、opacity 1 | translateY(40 × (1-q) px) + fade |
| `slide-down` | 上へ 40 CSS px、opacity 0 | 移動なし、opacity 1 | translateY(-40 × (1-q) px) + fade |
| `slide-left` | 右へ 40 CSS px、opacity 0 | 移動なし、opacity 1 | translateX(40 × (1-q) px) + fade |
| `slide-right` | 左へ 40 CSS px、opacity 0 | 移動なし、opacity 1 | translateX(-40 × (1-q) px) + fade |
| `scale-in` | scale 0.8、opacity 0 | scale 1、opacity 1 | scale(0.8 + 0.2q) + fade |
| `scale-out` | scale 1.2、opacity 0 | scale 1、opacity 1 | scale(1.2 - 0.2q) + fade |
| `blur` | blur 8 CSS px、opacity 0 | blur 0、opacity 1 | blur(8 × (1-q) px) + fade |

scale の基準点は要素の中央。エフェクト名は出現方向を基準とする（例: `slide-up` の消失は下へ戻る）。変位量、scale、blur の数値は初期実装の固定値とする。可変パラメータ、任意のキーフレーム列、複数エフェクトの合成、カスタムエフェクト登録は対象外。

### 5.6 DOM 反映・CSS との責務分離

- 要素エフェクトを管理する処理はコアのセクション進行状態を利用する小さなモジュールとして実装する。独自のスクロール監視、rAF、タイムラインを持たない。
- レイアウトを維持したまま表示を変える。`display: none` によるリフローを標準動作にしない。完全非表示時は `visibility: hidden` と `inert` を用い、不可視の要素が操作・フォーカスの対象にならないようにする。既存の `inert` 指定を勝手に解除しない。フォーカス退避は第 4 節に準じる。
- 標準エフェクトが使用する `opacity`、`transform`、`transform-origin`、`filter`（使用するもののみ）と `visibility` は管理対象要素上でライブラリが制御する。制作者は同じ要素上で競合する指定を行わない。独自の見た目や変形を併用する場合は、外側の HTML ラッパーにエフェクトを付け、内側で任意の CSS / JS を使う。祖先・子の通常の CSS 合成は妨げない。
- 完全表示状態ではエフェクトの変形・透明度・フィルターの寄与を中立に戻す。出現・消失で異なる種類のエフェクトを切り替える場合、前の効果の管理スタイルを残さない。管理対象外のスタイル・DOM を変更しない。
- Web Animations API を利用する場合、アニメーションを pause し `currentTime` を `q` に対応させる。再生時間に依存してはならない。CSS カスタムプロパティや直接のスタイル更新で同等に実装してもよい。実装手段は限定しない。
- 全区間の progress、表示状態、要素エフェクトを反映してから `progresschange` を通知する。イベントの追加や要素単位の公開 JS API は MVP では不要。
- 初期化時に対象要素と属性を読み取ってキャッシュする。対象要素・属性の動的な追加、削除、変更の自動検出は対象外。通常の非管理コンテンツの更新は可能。管理対象要素を破棄・再生成するコンテンツは MVP の保証外。
- ルートの切断時には、ライブラリが適用した要素エフェクトのスタイル・アニメーション・操作抑止を解放し、初期化前の状態に戻す。再接続時に重複登録しない。

### 5.7 記述例

```html
<!-- 0.2 から出現、0.3 で完全表示、以後表示 -->
<p data-unroll-keyframe="0.2">A</p>

<!-- 0.2〜0.3 で出現、0.7〜0.8 で消失 -->
<p data-unroll-keyframe="0.2 0.7"
   data-unroll-transition="fade"
   data-unroll-duration="0.1">B</p>

<!-- 出現と消失で異なるエフェクト・進行量 -->
<p data-unroll-keyframe="0.2 0.7"
   data-unroll-transition="slide-up fade"
   data-unroll-duration="0.1 0.05">C</p>

<!-- 最初から表示、0.5 から消失、0.7 で完全に非表示 -->
<p data-unroll-keyframe="0 0.5"
   data-unroll-duration="0 0.2">D</p>

<!-- 0.4 で瞬時に表示、0.8 で瞬時に非表示 -->
<p data-unroll-keyframe="0.4 0.8"
   data-unroll-duration="0">E</p>

<!-- Unroll はこの要素を管理しない -->
<p>F</p>
```

独自の CSS / JS 演出と組み合わせる場合も、それぞれの進行位置は所属セクションの `progress` を使用する。

## 6. 公開 API

すべての `progress` は 0〜1 の無次元値。読み取り専用の状態と、明示的な操作メソッドを分離する。

### 6.1 UnrollViewElement

| API | 型 | 意味 |
| --- | --- | --- |
| `ready` | `Promise<void>` (read-only) | 現在のルートが計測と状態反映を終え、操作可能になったときに resolve |
| `duration` | number (read-only) | タイムライン全体の長さ D |
| `position` | number (read-only) | 現在の duration unit 上の位置 |
| `progress` | number (read-only) | 全体進行状態 |
| `current` | Element / null (read-only) | 現在のセクションまたはトランジション |
| `playing` | boolean (read-only) | 自動再生中か |
| `playbackRate` | number (read/write) | 自動再生速度。有限の正数、既定値 1 |
| `loop` | boolean (read/write) | 自動再生をループするか。既定値 false |
| `seek(progress)` | void | 正規化された全体位置に移動し、状態を反映する |
| `play()` | void | 現在位置から自動再生する |
| `pause()` | void | 現在位置で自動再生を停止する |

`seek()` は有限の数値を受け取り、0〜1 にクランプする。不正な型・非有限値は `TypeError`。`playbackRate` の不正な設定は `RangeError`（型が数値でない場合は `TypeError`）。`seek()` は自動再生中でも再生状態を維持し、移動先を次の再生の起点にする。

`ready` は初回接続前から取得できる。同じ待機中に getter を何度読んでも同一の Promise を返す。初回・再接続とも、構造と属性の検証、表示領域の計測、公開プロパティ・CSS・表示・要素エフェクトの反映を終えてから resolve する。スクロール入力では実スクロール範囲も計測する。

| 状態の変化 | `ready` の扱い |
| --- | --- |
| 接続前、文書の解析中、表示領域の高さが 0、またはスクロール入力で実スクロール範囲が 0 | pending のまま待つ。待機中に切断・再接続しても同じ Promise を引き継ぐ |
| 操作可能な状態で通常のリサイズ | 進行位置を復元し、解決済みの Promise を維持する |
| 操作可能なルートを切断、または計測不能になったことを検出 | 再生を停止し、新しい pending の Promise を返す。以前の Promise は解決済みのまま |
| 接続時の構造、区間の属性、または要素エフェクトの属性が不正 | 表示可能になるのを待たず、原因を示して reject する。切断時に次の待機用の Promise を用意し、再接続時に再検証する |

待機中・検証失敗時の `seek()` と `play()` は `InvalidStateError`（DOMException）を投げる。この間のルートの公開値は `duration=0, position=0, progress=0, current=null, playing=false` とする。`pause()` はどの状態でも安全に呼べ、停止中は何もしない。復帰後の再生には明示的な `play()` を要する。

#### 属性による進行制御

- `data-progress` の有無で入力を切り替える。属性の有限な数値は 0〜1 にクランプする。空文字や数値でない値は直前の有効位置を保ち、初回から不正なら 0 を使う。
- 再生中に属性を追加すると `playing=false` にし、進行状態を反映してから `pause` を通知する。属性指定中の `seek(progress)` はクランプした値を属性に書き込む。`play()` は `InvalidStateError` を投げる。
- 属性を外すと、直前の有効位置に対応する実スクロール位置から通常操作に戻る。スクロール位置の量子化は 3.3 に従う。入力の切り替え時も自動再生の開始には明示的な `play()` を要する。
- 表示可能なルートでは属性の変更を同期反映する。通知中の変更は、現在の通知の後に API 呼び出しと同じキューで処理する。進行状態が変わった場合に `progresschange` を通知する。

### 6.2 UnrollSectionElement / UnrollTransitionElement

| API | 型 | 意味 |
| --- | --- | --- |
| `duration` | number (read-only) | 定義された区間の長さ |
| `progress` | number (read-only) | 区間内の正規化進行位置 |
| `active` | boolean (read-only) | 現在区間か |
| `visible` | boolean (read-only、section のみ) | 表示対象か |

未初期化時は `progress=0, active=false, visible=false`。属性 `duration` は初期化時に読み取る。MVP は静的な構造を前提とし、初期化後のセクション追加・削除・並べ替え、duration / type の変更に対する動的再構築をサポートしない。コンテンツ内部の変更は可能。ただし標準要素エフェクトの動的な再構築は対象外（5.6）。

### 6.3 CSS インターフェース

ルートと各区間のホスト要素に、各自の進行位置を数値のカスタムプロパティとして設定する。

```css
unroll-view { --progress: 0; }
unroll-section { --progress: 0; }
unroll-transition { --progress: 0; }
```

実際の値はライブラリが更新する。子コンテンツは CSS の継承によって利用できる。`--progress` はライブラリ予約名とし、コンテンツ側から書き換えない。

```html
<unroll-section duration="3">
  <div class="earth">Earth</div>
  <p class="caption">The Earth rotates.</p>
</unroll-section>
```

```css
.earth {
  transform: rotate(calc(var(--progress) * 1turn));
}

.caption {
  opacity: clamp(0, calc(var(--progress) * 4 - 2), 1);
}
```

### 6.4 イベント

| 発火元 | イベント | 条件 | `detail` |
| --- | --- | --- | --- |
| Section | `progresschange` | progress / active / visible のいずれかが変化 | `{ progress, active, visible }` |
| Transition | `progresschange` | progress / active のいずれかが変化 | `{ progress, active }` |
| Presentation | `progresschange` | position / progress / current のいずれかが変化 | `{ position, progress, duration, current }` |
| Presentation | `play` | playing が false → true | なし |
| Presentation | `pause` | playing が true → false | なし |
| Presentation | `ended` | 非ループ自動再生が終端に到達 | なし |

`progresschange` は `CustomEvent`、非バブリング・非 composed・非 cancelable。その他は通常の `Event`（非バブリング・非 cancelable）。DOM のネイティブ scroll イベントとは別物。

一回の状態更新では、先に全区間・ルートの公開プロパティ、CSS 変数、表示状態および標準要素エフェクトを更新し、その後に変更のあった区間の `progresschange` を DOM 順で、最後にルートの `progresschange` を発火する。イベントハンドラは一貫した状態を観測できること。初期状態は `ready` 解決後に読み取れるため、初期化時のイベント購読に依存しない。初期化でも変更条件に従って発火してよい。

同一状態の重複イベントは発火しない。イベントハンドラからの `seek()` などによる再入は現在の通知処理後にキュー処理し、状態更新中の再帰呼び出しを避ける。`play()` と `pause()` も同じキューに呼び出し順で入り、再生中かどうかはキュー処理時に判定する。同じ通知中に `play()`、`pause()` の順で呼ぶと停止で終わる。キューの呼び出しが例外を投げても後続の呼び出しを同じ更新内で処理し、最初の例外を元の呼び出し元に投げる。

```js
await customElements.whenDefined('unroll-view');
const deck = document.querySelector('#deck');
await deck.ready;
const section = document.querySelector('#orbit-scene');

function render(progress) {
  // 任意の SVG / Canvas / Three.js 等の描画
}

section.addEventListener('progresschange', e => {
  render(e.detail.progress);
});
render(section.progress);
```

演出は可能な限り progress から直接状態を算出する。セクション独自のタイマー、乱数、物理シミュレーション等はライブラリが巻き戻すことはできない。その場合のシーク・逆方向の整合性はコンテンツ側の責務。

### 6.5 任意の再生コントロール

`unroll-hud.js` は `<unroll-hud for="…">` を登録する。対象ビューと状態をやり取りするために、6.1 と 6.4 の公開 API を使う。標準 UI は再生、一時停止、位置指定、章移動、速度、ループを備える。進捗は現在の章またはトランジションと全体について 0〜1 を小数第2位まで表示する。背景の既定値は透明とし、アクセントはグレーとする。テーマは CSS 変数と `::part()` で調整でき、`controls` スロットで操作欄を差し替えられる。属性、部品名、バインドする要素は [API リファレンス](../docs/api.md#unroll-hud) に記す。

## 7. 自動再生

手動スクロールと自動再生は、同じネイティブなスクロール位置を操作する。自動再生専用の独立した描画経路を設けない。

MVP の基準速度は暫定的に 1 duration unit / 秒（`playbackRate=1`）。`playbackRate=0.5` なら半速、`2` なら倍速。これはスクロール距離の速度であり、各セクション固有の再生時間ではない。

```js
const deck = document.querySelector('#deck');
await deck.ready;
deck.playbackRate = 0.25;
deck.play();
// deck.pause();
// deck.seek(0.5);
```

- `requestAnimationFrame` の経過時間に基づいて再生位置を進める。スクロール位置への代入は smooth scroll を使用しない。
- 内部にサブピクセル精度の再生位置を保持し、丸められた scrollTop を毎フレーム加算の起点にしない（低速時の停止や累積誤差を防ぐ）。描画状態は実スクロール位置から求める。
- 自動再生中の手動入力（wheel、タッチ操作、スクロールバー操作、ネイティブスクロールキー等）では自動再生を一時停止し、入力自体はキャンセルしない。自動再生自身の scroll イベントを手動入力と誤認しない。外部からの `seek()` は手動入力とみなさない。
- `play()` / `pause()` は冪等。停止状態で終端から `play()` すると先頭に戻って再生する。
- 非ループ時の終端到達は `progress=1` を反映した後、`playing=false`、`pause`、`ended` の順で通知する。ループ時は終端を越えた分を先頭へ折り返す。手動シークや手動スクロールだけでは `ended` を発火しない。
- 非ループ再生中の `seek(1)` は通常のシークと同じ更新で終端を表示し、再生状態を維持する。次の再生フレームでも再生中かつ終端にいれば、そのフレームで終了処理を行う。
- タブの非表示中は再生進行を停止し、表示復帰時に経過時間の基準をリセットする。`playing` は維持してよい。
- 自動再生は明示的な `play()` の呼び出しによってのみ開始する。自動開始はしない。

任意の再生 UI は 6.5 を参照。セクションごとの秒数指定（`playback-time` 等）、ナレーション同期、動画書き出しは対象外。

## 8. 実装上の責務分離

以下のディレクトリ構成は提案。小規模であればファイルの統合も許容する。

```text
unroll/
├── AGENT.md                     # プロジェクトの入口
├── ai/                          # 決定記録・実装メモ・課題・作業履歴
├── unroll-spec-v0.2.md          # 本仕様
├── src/
│   ├── index.js                 # custom element の登録・公開入口
│   ├── presentation.js          # DOM、状態反映、スクロール管理
│   ├── section.js               # section component
│   ├── transition.js            # transition component / 表示計算
│   ├── effects.js               # 要素エフェクトの評価・反映
│   ├── effect-styles.js         # セクション間と要素に共通する効果の補間
│   ├── timeline.js              # DOM 非依存の区間・進行計算
│   └── playback.js              # rAF を使った再生制御（必要なら）
├── docs/
│   └── api.md                   # 公開 API・属性・イベント
├── examples/
│   ├── basic.html
│   ├── transitions.html
│   ├── effects.html
│   └── playback.html
├── tests/
│   ├── timeline.test.js
│   ├── effects.test.js
│   └── browser/
├── package.json
└── README.md
```

- タイムラインの構築・位置から状態への変換、要素エフェクトの区間検証・進行量計算は DOM に依存しない純粋関数として切り出す。
- 状態計算と DOM への反映を分離する。単一の状態更新経路を使用する。
- 一つのルートにつき一つのスクロール監視機構を設ける。各セクションで独立した scroll listener / rAF を持たない。
- ネイティブ scroll の更新は passive listener と rAF 等で必要に応じて集約する。`seek()` は通常の呼び出しでは同期的に位置と公開状態を反映する（イベント通知中の再入のみキュー処理）。後続の scroll イベントで二重通知しない。
- レイアウト計測は初期化・リサイズ時に行い、通常の進行更新時はキャッシュした区間情報を利用する。
- 切断時に listener、observer、rAF 等を解除し、自動再生を停止する。再接続時は現位置から状態を再計測し、重複登録しない。
- 初期化は custom elements の upgrade 順序と HTML の解析順に依存しないよう配慮する。文書の解析中に接続したルートは、子要素がそろう `DOMContentLoaded` まで検証と計測を待つ。ES module、`defer`、`<head>` の通常の script のいずれで読み込んでも、解析済みの静的マークアップで初期化する。登録は同一モジュールを複数回参照しても重複定義しない。
- 同一ページの複数ルートは互いに独立して動作する。グローバルな可変進行状態を持たない。

## 9. 適合性テスト・受入条件

内部クラスや Shadow DOM の構造ではなく、原則として公開 API と表示結果を検証する。純粋関数のテストは Node.js 標準の `node:test` 等、実ブラウザのテストは Playwright 等を用いる。

### 9.1 数値・境界のテスト

2.2 のタイムライン（D=6.5）に対して次の結果を検証する。A/B/C はセクション、T1/T2 はトランジション。

| position | current | A.progress | B.progress | C.progress | current.progress | visible sections |
| ---: | --- | ---: | ---: | ---: | ---: | --- |
| 0 | A | 0 | 0 | 0 | 0 | A |
| 0.5 | A | 0.5 | 0 | 0 | 0.5 | A |
| 1 | T1 | 1 | 0 | 0 | 0 | A, B |
| 1.25 | T1 | 1 | 0 | 0 | 0.5 | A, B |
| 1.5 | B | 1 | 0 | 0 | 0 | B |
| 3 | B | 1 | 0.5 | 0 | 0.5 | B |
| 4.5 | T2 | 1 | 1 | 0 | 0 | B, C |
| 5 | T2 | 1 | 1 | 0 | 0.5 | B, C |
| 5.5 | C | 1 | 1 | 0 | 0 | C |
| 6.5 | C | 1 | 1 | 1 | 1 | C |

この表は理想的なタイムライン座標に対する厳密な期待値。実ブラウザの位置計測ではスクロール位置の量子化に由来する誤差を許容する（目安: 実スクロール範囲上で 1 CSS px 相当、両端は厳密）。境界の所属テストは純粋関数に対して厳密に行い、ブラウザでは境界の両側および実際に到達可能な座標を検証する。

追加条件：単一セクション、duration 省略、小数 duration、トランジションなし、duration=0 のトランジション、範囲外の seek、不正マークアップ・属性、初期計測不能時に NaN が発生しないこと。

### 9.2 ブラウザでの受入条件

- ネイティブスクロールで開始から終端まで移動でき、表示領域が画面内に固定される。
- CSS カスタムプロパティと JS API が同じ progress を返す。
- 同じ位置へ前進、後退、直接シークした際に、状態・組み込みトランジションの見た目が一致する。
- トランジション中の前後セクションの progress と要素エフェクトは各端点の状態に固定され、両セクションは操作不可。前後移動・区間スキップで古い transform、opacity、filter、レイヤー順が残らない。
- 方向付きスライドの途中で、次のセクションが高さまたは幅に応じて正しい方向へ移動し、前のセクションの手前でフェードインする。拡縮とぼかしも次のセクションにだけ適用し、中間値と終了時のリセットを確認する。
- 既定では、前のセクションに正負の `z-index` を持つ要素があっても、フェード中央で前後の色が合成される。通常表示では、負の `z-index` を持つ内容がセクション自身の背景の上に描かれる。前のセクションに `--unroll-isolation: auto` を指定すると、そのセクションの重ね合わせを変更できる。
- 非表示セクションの DOM と状態は保持され、非表示・inert 中のコンテンツにフォーカスが入らない。
- 先頭・中間・最後のセクションのボタンに実座標のクリックが届く。フェード・スライド中は前後の内容を操作できず、逆方向に戻ったセクションは改めてポインターとキーボードで操作できる。
- 不正なマークアップで `ready` が拒否された場合、本文が通常の縦並びで読め、リンクも操作できる。長文の作例では JavaScript が無効でも同じ本文とリンクにアクセスできる。
- `seek(0)` / `seek(1)` で全体 progress が厳密に 0 / 1。終端セクションの progress も 1 に到達する。
- リサイズ前後で、スクロール丸めの許容誤差内で同じ全体進行状態を保つ。
- イベント発火順、重複抑止、一貫した公開状態、再入時の安全性を検証する。
- play / pause / rate / loop / 終端 / 手動入力による一時停止を検証する。低速再生でも停止しない。同じ通知中の `play()` と `pause()` は呼び出し順で処理される。
- 配布ファイルを `<head>` の通常の script（`defer` なし）で読み込んでも、後続のマークアップのルートが初期化される。
- ルートの切断・再接続、複数ルートで監視や再生が重複しない。
- 小数の高さと小数の duration で、手動の最下端・`seek(1)`・自動再生の終端が一致し、`keyframe="1" duration="0"` の要素が表示される。短いスクロール範囲の到達可能な中間位置ではこの要素は非表示。
- 中間位置でリサイズすると計測中の終端が公開値・イベントに現れず、`ready` は同一。非ループ再生中の `seek(1)` ではシーク中に終了通知がなく、終端のままなら次の再生フレームで `pause`、`ended` が一度ずつ発火する。
- 非表示の親に接続した有効なルートは、表示すると接続前に取得した Promise が解決し、直後にシークできる。初回計測前に切断・再接続しても待機者に同じ結果が届く。不正な構造は親が非表示のまま reject し、修正して再接続すれば改めて初期化できる。
- 操作可能なルートを非表示の親へ再接続すると、新しい `ready` は計測まで pending。待機中の公開値と操作は 6.1 に従い、旧接続の処理で解決しない。同じ接続中の高さ 0 からの復帰では元の進行位置を、再接続ではその場の実位置を採用し、いずれも自動再開しない。
- `data-progress` でスクロール範囲が 0 でも表示・遷移・エフェクトを評価できる。属性の追加・変更・削除、不正値、通知中の更新順、親ページのスクロール、計測待ちからの復帰を確認する。
- Chromium、Firefox、WebKit でテストする（実機の iOS Safari / タッチ操作は別途確認し、未確認の場合は README に明記）。

### 9.3 要素エフェクトの適合性テスト

以下の数値テストは理想的な section progress に対して行い、ブラウザのスクロール量子化と区別する。

**ケース A: `keyframe="0.2 0.7"`, `duration="0.1"`, `transition="fade"`**

| Section progress | Effect progress |
| ---: | ---: |
| 0 | 0 |
| 0.2 | 0 |
| 0.25 | 0.5 |
| 0.3 | 1 |
| 0.5 | 1 |
| 0.7 | 1 |
| 0.75 | 0.5 |
| 0.8 | 0 |
| 1 | 0 |

**ケース B: `keyframe="0 0.5"`, `duration="0 0.2"`, `transition` 省略**

| Section progress | Effect progress | 表示 |
| ---: | ---: | --- |
| 0 | 1 | 最初から完全表示 |
| 0.25 | 1 | 完全表示 |
| 0.5 | 1 | 消失開始 |
| 0.55 | 0.75 | 消失中 |
| 0.6 | 0.5 | 消失中 |
| 0.65 | 0.25 | 消失中 |
| 0.7 | 0 | 消失完了 |
| 1 | 0 | 非表示 |

追加の純粋関数テスト:

- `keyframe="0.2"`、他の属性省略: fade、duration 0.1、0.3 以降完全表示。
- `keyframe="0.4 0.8" duration="0"`: 0.4 を含む位置で表示、0.8 を含む位置で非表示。
- `keyframe="1" duration="0"`: セクション終端でのみ完全表示。
- `keyframe="0.2 0.7" transition="slide-up fade" duration="0.1 0.05"`: 0.25 で slide-up 進行量 0.5、0.725 で fade 進行量 0.5、0.75 で非表示。
- `keyframe="0.2 0.8" transition="none"`: 0.2 と 0.8 で瞬時切り替え。
- 接する区間（`keyframe="0.2 0.3" duration="0.1 0.2"`）、同時瞬時切り替え（`keyframe="0.5 0.5" duration="0"`）を検証する。
- 属性の空白処理、1 値の共用、2 値の独立評価、keyframe 属性なし（管理しない）を検証する。
- 不正例: `keyframe=""`、`keyframe="-0.1"`、`keyframe="0.9" duration="0.2"`、`keyframe="0.2 0.25" duration="0.1"`、`keyframe="0.7 0.2"`、`keyframe="0.2" duration="0.1 0.2"`、3 値指定、未知のエフェクト、非有限数値。初期化のエラーも確認する。

ブラウザでの追加受入条件:

- 全組み込みエフェクトについて開始・中間・完了のスタイルを検証する。完全表示時は全エフェクトが中立状態になる。
- 手動の前進・後退、直接シーク、自動再生で同じ section progress の表示が一致する。履歴に依存しない。
- セクション間トランジション中は前後セクションの endpoint に対応する要素エフェクト状態が保持される。途中シークでも古い変形・フィルター等が残らない。
- 出現・消失で異なる種類を指定したとき、前の効果のスタイルが残らない。CSS のレイアウトや管理対象外の要素に影響しない。
- 非表示要素が操作・フォーカスの対象にならない。既存の inert を不意に解除しない。表示・非表示の切り替えでも要素のレイアウト上の位置・サイズを保持する。
- `progresschange` ハンドラから参照した公開状態と標準エフェクトの反映状態が一致する。
- 切断・再接続、複数ルートでエフェクトの重複登録やスタイル残留がないことを確認する。

### 9.4 HUD の受入条件

- 同じページにある複数の HUD を各ビューに接続して操作できる。`for` の変更や、同じ ID のビューへの差し替えで購読先が切り替わる。
- 通常のスクロール入力では、再生、一時停止、シーク、章移動、速度、ループを操作できる。外部進行入力中は、進捗の表示、シーク、章移動を使える。進捗ラベルは現在の章番号を示し、トランジション中は遷移前後の章番号を示す。区間内進捗と全体進捗は 0〜1 で表示する。
- 標準の操作欄を使う再生例と、差し替えた操作欄を使う機能ツアーが、Chromium、Firefox、WebKit の `file://` で動作する。狭い画面でも操作欄と本文が重ならない。
- 標準 HUD では現在の章とトランジションの表示を切り替えても、同じ HUD 幅なら章選択のドットの位置を保つ。
- HUD の幅が狭い場合はシークバーを隠し、章移動と再生の操作を使える。

## 10. MVP の対象外

標準の出現・消失属性を超える独自の演出 DSL、任意のキーフレーム列、エフェクト合成・カスタム登録、動的エフェクト再構築、キーフレームエディタ、オーサリング GUI、AI 連携機能、動画・音声出力、外部データ連携、フレームワーク専用アダプタ、独自スクロールエンジン、スナップ、キーボードページ送り、カスタムトランジション API、セクション固有の再生時間、動的タイムライン再構築。追加要件を見越した汎用フレームワーク化は行わない。

## 11. Codex への実装指示

1. まずタイムラインの純粋関数と数値テストを作る。
2. Web Components で固定表示領域・ネイティブスクロール・section progress を実装する。
3. fade / slide と逆方向・シークのテストを追加する。
4. 標準要素エフェクトの属性解析・検証・純粋関数・表示反映を実装し、9.3 のテストを追加する。
5. 自動再生と公開 API を実装する。
6. ブラウザテスト、4 種類のサンプル、README と API ドキュメントを整備する。

README には最小の HTML、duration と progress の意味、CSS / JS からの利用例、セクション間トランジション、要素エフェクトの属性・単位・出現／消失の記述例・CSS 競合に関する注意、自動再生、テスト実行方法、制限事項を記載する。サンプルはライブラリの配布コードと HTML / CSS / JS だけで実行できるようにする。

テストは実装後に実行し、実行結果・未検証事項を報告する。仕様と実装の差異は黙って解消せず記録すること。公開仕様に変更が必要な場合は、理由と代替案を提示する。必要以上に機能や依存関係を追加しない。

## 12. 暫定的に決めた仕様（レビュー対象）

対話で明示的に合意したのは、Unroll という名称、Web Components、画面単位の duration、progress による進行、独立したトランジションと可逆性、自動再生、小さな実装、要素の data 属性による出現・消失、1 値／2 値の記法、duration=0 による瞬時切り替えという方向性。本書では実装を開始できるよう、以下を暫定的に具体化した。

- `duration` をセクションの高さではなく消費スクロール距離とする。末尾にも全距離を割り当てる。
- ルートを独立スクロールコンテナにする。スナップなし、縦スクロールのみ。
- トランジション省略は瞬時切り替え。組み込みは線形フェード、二画面が動く縦スライド、方向付きスライド、拡縮、ぼかし。
- `active` と `visible` を区別し、トランジション中の両セクションは操作不可。
- `seek()` は全体正規化位置を受け取り、速度 1 は一画面分 / 秒。
- 公開イベント名と区間境界は上記の通り。レビューで合意した実スクロールの終端、再生の終了順、計測・再接続時の `ready` の契約は 3.3、6.1、7 および[決定記録](DECISIONS.md)に記す。
- 初期実装では静的マークアップに限定し、個別の再生時間指定やカスタムトランジション登録は後回しにする。

v0.2 で追加・具体化した暫定仕様:

- タグ名は `unroll-view` / `unroll-section` / `unroll-transition`、公開クラス名も Unroll に合わせる。背景 CSS 変数は `--unroll-background`。進行状態の `--progress` と既存イベント名は変更しない。
- 標準要素エフェクトは属性指定された HTML 要素に限定する。`keyframe` なしは管理対象外、既定エフェクトは fade、既定 duration は 0.1。要素 duration はセクション progress に対する相対量。
- 出現・消失の区間重複および範囲外指定は初期化エラー。接する区間は許容し、同時の瞬時切り替えは消失を優先する。
- エフェクト名の一覧、変位量・拡縮率・blur 値、線形補間、`none` の瞬時切り替え、非表示時のレイアウト・操作抑止、CSS のプロパティ所有範囲は 5.3〜5.6 の通り。
- 初期化後の要素エフェクト属性・対象要素の動的再構築、SVG 内部や Shadow DOM 内部への自動適用、追加キーフレーム・イージング設定は後回しとする。

MVP の実装とブラウザ検証の状況は[作業履歴](WORKLOG.md)に記録する。
