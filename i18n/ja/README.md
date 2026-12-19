<div align="center">

<img src="../../assets/logo.svg" alt="" width="96" height="96">

# Explore-Compile-Replay

**エージェントがアプリを一度だけ探索します。その操作は標準的なテストになり、CI でモデルなしで繰り返し実行されます。**

[![CI](https://github.com/pierridotite/explore-compile-replay/actions/workflows/ci.yml/badge.svg)](https://github.com/pierridotite/explore-compile-replay/actions/workflows/ci.yml)
[![Stars](https://img.shields.io/github/stars/pierridotite/explore-compile-replay?style=flat&label=stars&color=1f883d)](https://github.com/pierridotite/explore-compile-replay/stargazers)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-1f883d)](../../LICENSE)
[![Last commit](https://img.shields.io/github/last-commit/pierridotite/explore-compile-replay?color=1f883d)](https://github.com/pierridotite/explore-compile-replay/commits/main)
[![Paper](https://img.shields.io/badge/paper-10.5281%2Fzenodo.24565285-18181B)](https://doi.org/10.5281/zenodo.24565285)
[![Software DOI](https://img.shields.io/badge/software-10.5281%2Fzenodo.24565052-1f883d)](https://doi.org/10.5281/zenodo.24565052)

**[クイックスタート](#quick-start)** · **[ドキュメント](docs/command.md)** · **[論文と仕様](#paper-and-specification)** · **[コントリビュート](../../CONTRIBUTING.md)** · **[変更履歴](../../CHANGELOG.md)**

<sub>[English](../../README.md) · [简体中文](../zh-CN/README.md) · 日本語 · [Español](../es/README.md) · [Português](../pt-BR/README.md) · [Tiếng Việt](../vi/README.md) · [Türkçe](../tr/README.md)</sub>

<sub>ECR を基盤とするエージェントテスターのシリーズ： [mobile-agent-testers](https://github.com/pierridotite/mobile-agent-testers) · [web-agent-testers](https://github.com/pierridotite/web-agent-testers) · **Explore-Compile-Replay** · [ホームページ](https://pierridotite.github.io/explore-compile-replay/)</sub>

<a href="https://www.linkedin.com/in/pierre-raffalli/"><picture><source media="(prefers-color-scheme: dark)" srcset="../../assets/linkedin-follow-dark.svg"><img src="../../assets/linkedin-follow-light.svg" alt="Follow Pierre Raffalli on LinkedIn" width="160" height="54"></picture></a>
<a href="#paper"><picture><source media="(prefers-color-scheme: dark)" srcset="../../assets/paper-dark.svg"><img src="../../assets/paper-light.svg" alt="Read about the paper" width="160" height="54"></picture></a>

</div>

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="../../assets/how-it-works-dark.svg"><img src="../../assets/how-it-works-light.svg" alt="Explore once with an agent. The trace is compiled to a test file that runs without ECR and is replayed in CI with no model. When the app changes, a bounded repair proposes a patch, which is compiled again." width="900"></picture></p>

AI エージェントは、誰もテストしようと思わなかった箇所を見つけるのが得意です。一方で遅く、実行のたびにお金がかかり、同じ経路を二度たどることがないため、CI には向きません。Explore-Compile-Replay（ECR）は前者を残し、後者を取り除きます。エージェントは一度だけ動き、その経路は誰でも読めて、レビューでき、実行できる普通のテストファイルとして残ります。

<a name="paper"></a>

## 論文

**Explore, Compile, Replay: Turning Persona-Driven Agent Explorations into Deterministic Tests.** Pierre Raffalli, 2026. プレプリント、8 ページ：[PDF](../../paper/ecr-paper.pdf) · [DOI 10.5281/zenodo.24565285](https://doi.org/10.5281/zenodo.24565285) · [評価プロトコル](../../paper/protocol.md) · [結果ファイル](../../paper/results/)。

実際のオープンソースアプリ LocalSend で計測しました。注入した回帰がグリーンで終わったことは一度もなく、文言の変更で壊れた 26 本のトレースのうち 25 本で 1 ステップだけの修復が受け入れられ、チェックはすべてそのままでした。2 ステップの変更が必要な場合は拒否されます：[結果と限界](#results-on-localsend)。

引用するには：

```bibtex
@misc{raffalli2026ecr,
  title     = {Explore, Compile, Replay: Turning Persona-Driven Agent Explorations into Deterministic Tests},
  author    = {Raffalli, Pierre},
  year      = {2026},
  publisher = {Zenodo},
  doi       = {10.5281/zenodo.24565285},
  url       = {https://doi.org/10.5281/zenodo.24565285},
  note      = {Preprint}
}
```

<a name="quick-start"></a>

## クイックスタート

Node 22.18 以降と pnpm が必要です。npm にはまだ何も公開していないので、クローンから実行します。

```sh
git clone https://github.com/pierridotite/explore-compile-replay && cd explore-compile-replay
pnpm install
pnpm check     # types, tests and the conformance report

export ECR_PARAM_ITEM_TITLE="Buy bread" ECR_PARAM_PRIVATE_NOTE="Door code 4821"
pnpm ecr replay packages/adapter-fixture/examples/anna-first-item.trace.json \
  --adapter packages/adapter-fixture/src/index.ts
# pass  anna-first-item (node-test, 80 ms)
```

これはメモリ上の ToDo リスト（リファレンスシステム）に対して、記録済みのトレースを再生します。すべてのコマンド：[docs/command.md](docs/command.md)。

## 仕組み

1. **Explore（探索）。** エージェントがペルソナを演じ、システムを一度使います。各操作と各チェックは型付きのトレースに記録されます。
2. **Compile（コンパイル）。** トレースは標準的なテストファイルになります。モバイルアプリの場合、現在は [Maestro](https://maestro.dev) のフローです。ECR なしで実行できます。
3. **Replay（再生）。** ファイルは CI で実行されます。モデルもトークンも使わず、毎回同じ判定になります。

アプリが変わってあるステップが壊れると、あなたのエージェントがそのステップの新しい操作を提案し、範囲の決まった**修復（repair）**がそれを受け入れるか拒否します。修復はステップが対象を見つける方法を変えられますが、テストが検証する内容は決して変えられません。エージェントが見つけたバグも残ります。バグが直るまで失敗し続けるテストにコンパイルされます。

<details>
<summary>トレースの 1 ステップと、そのコンパイル結果</summary>

```json
{
  "id": "s8",
  "action": { "kind": "tapOn", "target": { "text": "Save" } },
  "checkpoints": [
    { "id": "item-listed", "check": { "kind": "visible", "target": { "text": { "param": "ITEM_TITLE" } } } }
  ]
}
```

```yaml
# Step s8
- tapOn:
    text: "Save"
# Oracle item-listed
- assertVisible:
    text: "${ITEM_TITLE}"
```

タップは画面上の位置ではなく、ボタンの名前で保存されます。入力したテキストは名前で保存され、値は決して保存されません。例の全体：[トレース](../../packages/adapter-maestro/examples/anna-first-item-mobile.trace.json)と[フロー](../../packages/adapter-maestro/examples/anna-first-item-mobile.flow.yaml)。

</details>

<details>
<summary>再生の 4 つの結果</summary>

| 結果 | 意味 |
|---|---|
| `pass` | すべてのチェックが成り立つ |
| `bug` | 再生がトレースに記録されたバグで止まり、それ以外では止まらない |
| `fixed` | バグとして記録されたチェックが今は成り立つ。それはガードになる |
| `FAIL` | それ以外すべて：あるステップが対象を見つけられなくなった、または成り立っていたチェックが成り立たなくなった |

</details>

<a name="paper-and-specification"></a>

## 論文と仕様

ECR は一つのツールではなく、誰でも実装できる標準を目指しています。

- **仕様。** [トレース形式](../../spec/schema.ts)（[JSON Schema](../../spec/trace.schema.json) としても公開）、[アダプター契約](../../spec/contract.ts)、そして [7 つの法則](../../spec/laws.md)：決定性、忠実性、追跡可能性、モデルなし、状態、安全な修復、秘密なし。いずれもドラフトで、まだ変わる可能性があります。
- **適合性キット。** アダプターを法則ごとに検証します。これに通るアダプターは、誰が書いたものでも適合しています。書き方：[docs/adapter.md](docs/adapter.md)。
- **論文。** このパターン、契約、そして実際のアプリ [LocalSend](https://github.com/localsend/localsend) での評価を記述します：[PDF](../../paper/ecr-paper.pdf)、8 ページ。[評価プロトコル](../../paper/protocol.md)は最初の本計測より前に公開され、すべての数値は[結果ファイル](../../paper/results/)から来ています。プレプリントは Zenodo で公開しています：[10.5281/zenodo.24565285](https://doi.org/10.5281/zenodo.24565285)。
- **引用。** [CITATION.cff](../../CITATION.cff)、またはリポジトリページの "Cite this repository"。ECR を使うプロジェクト向けのバッジもあります: [ECR の引用](#citing-ecr)。

<details>
<summary>7 つの法則の要約</summary>

| | 法則 | 要約 |
|---|---|---|
| L1 | 決定性 | 同じトレースは同じバイト列にコンパイルされる。同じファイルは同じ判定を返す |
| L2 | 忠実性 | ファイルはトレースの操作とチェックを同じ順序で実行する |
| L3 | 追跡可能性 | トレースの各ステップはファイル内の別々の範囲に対応する |
| L4 | モデルなし | コンパイルと再生はモデルを呼び出さない |
| L5 | 状態 | アダプターが状態を保存できる場合、復元した状態は同一として観測される |
| L6 | 安全な修復 | パッチは失敗したステップの中にとどまり、チェックを削除も弱めもしない |
| L7 | 秘密なし | トレースにもファイルにも秘密の値は含まれない |

</details>

<a name="results-on-localsend"></a>

## LocalSend での結果

[論文](../../paper/ecr-paper.pdf)の評価は [LocalSend](https://github.com/localsend/localsend) v1.19.0 で行いました。ソースからビルドしたオープンソースのファイル共有アプリで、Android エミュレーター上で動かしています。エージェント（`claude-sonnet-5-5`）が 20 回探索し、AI アシスタントが事前に決めたルールに従ってチェックを書きました。残ったトレースは計画の 10 本より少ない 7 本で、チェックは 62 個です。[評価プロトコル](../../paper/protocol.md)は最初の本計測より前に公開されており、以下の数値はすべて[結果ファイル](../../paper/results/)から来ています。

| | 結果 |
|---|---|
| モデルなし | どの再生もモデルを呼びませんでした。各トレースの最後の再生はネットワークを遮断して実行し、合格しました |
| 同じ結果 | 変更していないアプリで、140 回の再生のうち 137 回がトレースの記録どおりの結果になりました。6 本は 20 回中 20 回、1 本は 17 回です |
| エージェントの再実行 | 再実行したエージェントは 35 回中 30 回でトレースのゴールに到達し、自分自身の経路が最後まで再生できたのは 20 回中 12 回でした |
| コスト | 再生はモデルを呼ばず、エージェントの実行は中央値 0.20 ドルかかります。すべての修復を含めると、残したトレースがエージェントの再実行より安くなるのは価格では 8 回目から、時間では 76 回目からです。再生は 52〜101 秒、エージェントの実行は 121.5 秒かかります |
| 回帰 | 5 個の振る舞いの変更のうち、グリーンで終わったものはありません。注入した変更は全部で 5 種類 25 個です |
| 修復 | 文言の変更で壊れた 26 本のトレースのうち 25 本で、エージェントが提案した 1 ステップだけの修復が受け入れられ、チェックはすべてそのままでした。この 25 個は作者ではなく AI アシスタントが判定し、すべて正しいとされました。失敗したチェックは決して修復されません |

<details>
<summary>変更の種類ごとの結果と、ECR に不利な点</summary>

各種類 5 個の変更を 1 つずつ適用し、7 本のトレースをそれぞれ 3 回再生しました。検出：あるトレースが 3 回の再生すべてで失敗すること。

| 変更 | 検出 | 修復 |
|---|---|---|
| D1、文言を変える | 5 個中 5 個 | 26 本中 25 本。5 個の変更のうち 4 個はすべてのトレースで修復 |
| D2、識別子の名前を変える | 対象外：7 本のトレースにある 54 回のタップはすべてテキストを対象にしています | |
| D3、対象が移動する | 5 個中 2 個：テキストで見つける対象は移動しても見つかります | 8 本中 0 本：7 本は 2 ステップの変更が必要、1 本はチェックで停止 |
| D4、先にダイアログが出る | 5 個中 5 個、ほとんどはチェックの失敗として。失敗したチェックは修復されません | 34 本中 0 本、想定どおり：1 ステップの修復ではステップを追加できません。102 回の試行のうち 90 回は、エージェント自身が 1 ステップでは足りないと答えました |
| D5、対象が 1、5、15 秒遅れて出る | 5 個中 0 個：105 回の再生のうち 102 回が合格。ただし 5 秒の遅れで、1 本のトレースが 3 回中 2 回チェックで失敗しました | 修復の依頼なし |
| D6、チェックされる状態に到達しない | 5 個中 5 個 | 102 回の試行で提案をすべて拒否：誤ってグリーンになったものはなし |

ECR に不利な点：1 本のトレースが安定せず、20 回中 3 回、戻るボタンの直後のチェックで失敗します。原因はわかっていません。修復は 1 ステップしか変えないため、文言と構造の変更 10 個のうち、すべてのトレースで修復できたのは 4 個だけでした。AI アシスタントが自由に編集した場合、同じ 68 本の壊れたトレースはコンパイル済みフローの 2〜4 行を変える必要があり、その後は不安定な 1 本を除いてすべて 3 回中 3 回合格しました。自由な編集は上限が拒否する変更にも届きますが、何を変えるかを守る仕組みはありません。受け入れられた 25 個の修復のうち 5 個では、タップの取りこぼしを検出できるチェックがありませんでした。そのため、受け入れた修復はすべて後から判定します。変更はプロジェクトの内部で AI アシスタントが書いたもので、1 つのアプリ、1 つのプラットフォーム、1 つのモデルでは、ほかの場合についてはほとんど言えません。

</details>

<a name="where-it-stands"></a>

**別のアプリで ECR を再生しましたか？** [証拠を見せてください](https://github.com/pierridotite/explore-compile-replay/issues/new?template=proof.yml)：アプリ、`ecr validate` を通るトレース 1 本、モデルなしで再生が通った公開の実行。公開アプリでの証拠は、作者名と実行へのリンクとともにここに載せます。失敗した再生も歓迎です：ECR がどこで壊れるかを教えてくれます。

## 現状

- **今動くもの：** `ecr` コマンド（`validate`、`compile`、`replay`、`repair`、`diff`、`conformance`）、リファレンスアダプター、そして Maestro フローにコンパイルするモバイルアダプター。LocalSend で Android エミュレーター上で計測済み：モデルなしの再生と、`ecr repair` がデバイス上で確認した修復。
- **リリース済み：** 2026 年 11 月 26 日に、バージョン 0.1.0（[10.5281/zenodo.24565053](https://doi.org/10.5281/zenodo.24565053)）と論文のプレプリント（[10.5281/zenodo.24565285](https://doi.org/10.5281/zenodo.24565285)）。どちらも Zenodo にあります。
- **0.1.0 以降：** 法則 L6 がリファレンスアダプターで通るようになり、最初の MCP サーバーでエージェントがリファレンスアダプターを探索して有効なトレースを受け取れるようになり、サンプルのトレースを Python で検証できるようになりました。いずれも最初の外部コントリビューター [Sahinord](https://github.com/Sahinord) による 9 件の pull request です。詳細：[CHANGELOG.md](../../CHANGELOG.md)。
- **未着手：** iOS、npm パッケージ。

部分ごとの状況：[docs/status.md](docs/status.md)。

## 生まれた経緯

ECR は [mobile-agent-testers](https://github.com/pierridotite/mobile-agent-testers) を一般化したものです。mobile-agent-testers は GitHub のランナー上で AI テスター 1 人につき 1 台のスマートフォンを割り当てるプロジェクトで、ECR のトレースを書く最初のプロジェクトでもあります。アイデアの形は [Remotion](https://www.remotion.dev) から来ています。そこでは動画がコードであり、AI が一度書けば、レンダリングのたびにモデルなしで同じ動画が得られます。ECR では、エージェントが一度探索し、再生がレンダリングにあたります。

<details>
<summary>ECR は最初だとは主張しません：先行するツール</summary>

エージェントの操作を保存または再生するツールはすでにいくつかあり、それぞれ自分のシステム向けです：[Stagehand](https://github.com/browserbase/stagehand)、[Skyvern](https://github.com/Skyvern-AI/skyvern)、[workflow-use](https://github.com/browser-use/workflow-use)、[Midscene](https://github.com/web-infra-dev/midscene)、[Arbigent](https://github.com/takahirom/arbigent)、[muscle-mem](https://github.com/pig-dot-dev/muscle-mem)、[autocompile](https://github.com/mirkokiefer/autocompile)。このプロジェクトが加えるのは、このパターンの名前と、それを文書化した契約です。システムをまたいで使え、ツールなしで動くファイルにコンパイルし、テストが検証する内容を守り、適合性キットで検証できる契約です。

</details>

<a name="build-with-ecr"></a>

## ECR で作る

ECR はパターンであり、モバイル用のツールではありません。エージェントが使えるシステムなら、どれでも一度探索して、そのあとモデルなしで再生できます。以下は、ECR の上に作れるプロジェクトのアイデアです。どれかをきちんと実装した最初のリポジトリをここに掲載します。新しいアイデアは誰でも提案できます。掲載したプロジェクトは、ここと次のバージョンのリリースノートで、作者とともに名前を挙げてクレジットします。

**ECR で作られたもの：**

- [mobile-agent-testers](https://github.com/pierridotite/mobile-agent-testers)、作者 [pierridotite](https://github.com/pierridotite)。モバイルアプリ向けで、ECR のトレースを書く最初のプロジェクトです。論文ではこのプロジェクトのエージェントが LocalSend を探索し、そこから残した 7 本のトレースはモデルなしで再生できます：[結果](#results-on-localsend)。
- [web-agent-testers](https://github.com/pierridotite/web-agent-testers)、作者 [pierridotite](https://github.com/pierridotite) と [AntoninR-cmd](https://github.com/AntoninR-cmd)。Web サイト向けで、ペルソナを演じるエージェントがデスクトップとスマートフォンのブラウザでサイトを使い、各経路はモデルなしで CI で再生される Playwright のテストにコンパイルされます。[Excalidraw](https://github.com/pierridotite/web-agent-testers/blob/main/docs/runs/excalidraw.md) では 6 つの経路がモデルなしで 120 回中 120 回再生され、テスターはスマートフォンのフランス語版に英語のまま残った 2 つの表示を見つけました。[excalidraw/excalidraw#13112](https://github.com/excalidraw/excalidraw/pull/13112) で修正を提案しています。[reveal.js](https://github.com/pierridotite/web-agent-testers/blob/main/docs/runs/reveal.md) では 10 の経路が 200 回中 200 回再生され、テスターはスマートフォンでスライドへのリンクが最初のスライドを開くことを見つけました。[hakimel/reveal.js#3986](https://github.com/hakimel/reveal.js/pull/3986) で修正を提案しています。

<details>
<summary>作れるもののアイデア</summary>

- **自分のアプリのセキュリティテスト。** エージェントが、アプリのテスト用コピーでアクセス制御の欠陥を探します。あるアカウントが別のアカウントのデータを見られる、有料の画面が支払いなしで開く、といったものです。見つかった欠陥はそれぞれテストにコンパイルされ、修正されるまで赤のままで、修正後は再発を防ぎます。対象は、自分が所有するシステムか、テストの許可を得たシステムだけです。
- **Web アプリ。** ブラウザー用のアダプター。エージェントがサイトを探索し、トレースは Playwright のテストにコンパイルされます。
- **アクセシビリティ。** エージェントがスクリーンリーダーで、またはキーボードだけでアプリを使います。ラベルのないボタンやフォーカストラップなど、先に進めなかったステップはそれぞれテストになります。
- **コマンドラインツール。** エージェントがヘルプからツールの使い方を覚え、トレースは終了コードと出力を検証するシェルのテストにコンパイルされます。
- **API。** エージェントが OpenAPI ファイルをもとに REST API を探索し、トレースはコントラクトテストにコンパイルされます。
- **ゲーム。** エージェントが固定シードでレベルをプレイし、トレースは入力の再生にコンパイルされます。変更のたびに、そのレベルがまだクリアできるかを確かめます。
- **入門ガイド。** エージェントが新しいマシンで README の手順をたどり、トレースは CI のジョブになります。ガイドがコードと合わなくなると、このジョブが失敗します。
- **業務アプリ。** エージェントがサンドボックスで CRM や ERP のバックオフィスの流れをたどり（たとえばレコードを作成して承認を得る）、トレースはそのプラットフォーム自身のテストにコンパイルされます。

</details>

<details>
<summary>リポジトリが掲載される条件と、アイデアの提案方法</summary>

リポジトリは次の条件を満たすと掲載されます。

- 公開されていて、オープンソースのライセンスであること。
- トレースが `ecr validate` に通り、独自のアダプターがある場合はそれが `ecr conformance` に通ること。
- コンパイルされたテストが CI でモデルなしで動き、それを示す成功した実行があること。
- README が[バッジかボタン](#citing-ecr)で ECR を引用していること。
- セキュリティをテストする場合は、ユーザーが所有するシステムか、テストの許可を得たシステムだけを対象とし、他人のシステムへの攻撃を公開しないこと。

掲載を希望するときは、リポジトリへのリンク、トレースを 1 つ、成功した実行を添えて [Built with ECR](https://github.com/pierridotite/explore-compile-replay/issues/new?template=built-with-ecr.yml) の issue を開いてください。リポジトリは届いた順に掲載します。リストにないアイデアを提案するときは、[Idea to build with ECR](https://github.com/pierridotite/explore-compile-replay/issues/new?template=idea.yml) の issue を開いてください。

</details>

<a name="citing-ecr"></a>

## ECR の引用

あなたのプロジェクトで ECR を使っているなら、このバッジを README に追加して示してください。バッジはこのリポジトリにリンクしていて、次のチームはそこからこのパターンを見つけます。

[![tested with Explore-Compile-Replay](https://img.shields.io/badge/tested%20with-Explore--Compile--Replay-18181B)](https://github.com/pierridotite/explore-compile-replay)

```md
[![tested with Explore-Compile-Replay](https://img.shields.io/badge/tested%20with-Explore--Compile--Replay-18181B)](https://github.com/pierridotite/explore-compile-replay)
```

または、ページのライトテーマとダークテーマに合わせて表示が変わるこのボタン:

<a href="https://github.com/pierridotite/explore-compile-replay"><picture><source media="(prefers-color-scheme: dark)" srcset="../../assets/tested-with-ecr-dark.svg"><img src="../../assets/tested-with-ecr-light.svg" alt="Tested with Explore-Compile-Replay" width="320" height="54"></picture></a>

```html
<a href="https://github.com/pierridotite/explore-compile-replay"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/pierridotite/explore-compile-replay/main/assets/tested-with-ecr-dark.svg"><img src="https://raw.githubusercontent.com/pierridotite/explore-compile-replay/main/assets/tested-with-ecr-light.svg" alt="Tested with Explore-Compile-Replay" width="320" height="54"></picture></a>
```

論文では、[上の BibTeX](#paper) で論文を引用してください。ソフトウェア自体を引用する場合は、GitHub の "Cite this repository" ボタンが [CITATION.cff](../../CITATION.cff) から参照情報を出します。各バージョンは Zenodo にアーカイブされ、それぞれ DOI を持ちます。[10.5281/zenodo.24565052](https://doi.org/10.5281/zenodo.24565052) は常に最新版を指します。

コードそのものについては Apache-2.0 ライセンスが定めています。ECR のコードのコピー、フォーク、パッケージは、変更の有無にかかわらず、[LICENSE](../../LICENSE) と [NOTICE](../../NOTICE) の 2 つのファイルを残さなければなりません。NOTICE には ECR の名前とこのリポジトリへのリンクが書かれています。

## スターの推移

<a href="https://star-history.com/#pierridotite/explore-compile-replay&Date"><picture><source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=pierridotite/explore-compile-replay&type=Date&theme=dark"><img src="https://api.star-history.com/svg?repos=pierridotite/explore-compile-replay&type=Date" alt="Star History Chart"></picture></a>

## コントリビュート

今いちばん議論したいのは契約です：[issue を開いて](https://github.com/pierridotite/explore-compile-replay/issues/new)、あなたのシステムに合わない点を教えてください。コードを書くなら、[CONTRIBUTING.md](../../CONTRIBUTING.md) に、空いている Web アダプター、MCP の続きの作業、手始めに向いた小さなタスクがあります。[MCP サーバーの最初の版](../../packages/mcp/README.md)は stdio で参照アダプターを探索します。

<a href="https://github.com/pierridotite/explore-compile-replay/graphs/contributors"><img src="https://contrib.rocks/image?repo=pierridotite/explore-compile-replay" alt="Contributors" /></a>

作者 Pierre Raffalli · [LinkedIn](https://www.linkedin.com/in/pierre-raffalli/) · [GitHub](https://github.com/pierridotite) · [Apache-2.0 ライセンス](../../LICENSE)
