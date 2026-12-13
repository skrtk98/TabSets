# Chrome ウェブストアへの提出

Chrome ウェブストアのデベロッパー ダッシュボードに入力する内容と、提出の手順をまとめます。
画像は `store/images/` にあります。
ダッシュボードの項目名は英語の公式ドキュメントをもとに書いています。日本語の表示名は、実際の画面に合わせて読み替えてください。

## 提出の手順

1. [デベロッパー ダッシュボード](https://chrome.google.com/webstore/devconsole) に Google アカウントでログインし、デベロッパーとして登録します（初回のみ。1 回だけの登録料がかかります）。
   公開や更新の前に、その Google アカウントで 2 段階認証を有効にしておきます。
2. 「新しいアイテム」から、[Releases](https://github.com/skrtk98/TabSets/releases) の `tab-sets-<版>.zip` をアップロードします。
3. 下の「ストアの掲載情報」「プライバシーへの取り組み」「配布」を入力します。
4. 「審査のため送信」を押します。審査が終わると公開されます。

## ストアの掲載情報

拡張機能の名前と概要は、zip の中の `_locales/<言語>/messages.json` から自動で入ります（既定は日本語）。
ダッシュボードで言語を追加すると、言語ごとに説明とスクリーンショットを入力できます。
プロモーション タイルは言語ごとには設定できないため、日本語版を 1 枚だけ登録します。

| 項目 | 内容 |
| --- | --- |
| カテゴリ | Functionality & UI（公式の説明で、タブ管理の拡張機能の例に挙がっているカテゴリ） |
| 言語 | 日本語（既定）、英語 |
| ストアアイコン | `store/images/store-icon-128.png`（128×128） |
| スクリーンショット | 日本語: `screenshot-1-ja.jpg`、`screenshot-2-ja.jpg`／英語: `screenshot-1-en.jpg`、`screenshot-2-en.jpg`（1280×800） |
| 小さいプロモーション タイル | `promo-small-440x280.jpg`（440×280。任意だが、ないとストアの一覧で後ろに表示される） |
| 公式 URL | なし |
| ホームページ URL | https://github.com/skrtk98/TabSets |
| サポート URL | https://github.com/skrtk98/TabSets/issues |

### 説明（日本語）

```text
ウィンドウのタブとタブグループをまとめて、名前を付けて保存します。保存したセットは、いつでも新しいウィンドウで開き直せます。

「仕事」「旅行の計画」「論文を読む」のように作業ごとにタブを保存しておけば、使わないあいだはウィンドウを閉じてメモリーを空け、必要になったら元の状態で再開できます。

■ できること
・保存: 「このウィンドウ」または「すべてのウィンドウ」のタブを、名前を付けて保存します。
・保存して閉じる: 保存してから、そのウィンドウを閉じます。
・開く: 保存したセットを新しいウィンドウで開きます。複数のウィンドウを保存したセットは、同じ数のウィンドウで開きます。すでに開いているセットは、そのウィンドウを前に出します。
・上書き: 保存したセットを、今の状態で上書きします。上書きするまで、保存した内容は変わりません。
・名前の変更、削除、中身（グループとタブ）の確認

■ 元どおりに戻すもの
・タブの URL と並び順、固定（ピン留め）
・タブグループの名前・色・開閉
・アクティブなタブ
・ウィンドウの大きさと位置（通常表示のウィンドウ。最大化していたウィンドウは最大化して開きます）

■ プライバシー
保存したタブの情報は、このブラウザーの中にだけ保存し、外部へは送りません。シークレットウィンドウでは動作しません。

■ ご注意
・ページの中身（フォームへの入力やスクロール位置）と、「戻る」「進む」の履歴は保存しません。ページは保存した URL から読み込み直します。
・保存したセットは、ほかの端末とは同期しません。
・ページが一時的に作る URL（blob: など）のタブは保存しません。「保存して閉じる」でも、そのタブは閉じずに残します。
・画面は日本語のみです。

ソースコード: https://github.com/skrtk98/TabSets
```

### 説明（英語）

```text
Save the tabs and tab groups of your windows under a name, and reopen them later in new windows.

Keep a set for each task, such as "Work", "Trip planning", or "Reading papers". Close the windows to free memory while you don't need them, and pick up where you left off when you do.

FEATURES
- Save: save the tabs of this window, or of all windows, under a name.
- Save and close: save, then close the window.
- Open: reopen a saved set in a new window. A set saved from several windows reopens as several windows. If the set is already open, its window comes to the front instead.
- Overwrite: replace a saved set with the current state. A saved set never changes until you overwrite it.
- Rename, delete, and check what a set contains (groups and tabs).

WHAT COMES BACK
- Tab URLs, their order, and pinned tabs
- Tab group names, colors, and collapsed state
- The active tab
- Window size and position (for normal windows; maximized windows reopen maximized)

PRIVACY
Saved tabs stay in this browser and are never sent anywhere. The extension does not run in incognito windows.

NOTES
- Page contents (form input, scroll position) and back/forward history are not saved. Pages reload from their saved URLs.
- Saved sets do not sync to other devices.
- Tabs with temporary URLs created by a page (such as blob:) are not saved. "Save and close" leaves those tabs open.
- The user interface is in Japanese only.

Source code: https://github.com/skrtk98/TabSets
```

## プライバシーへの取り組み

### 単一用途の説明

```text
ウィンドウのタブとタブグループを名前を付けて保存し、あとから新しいウィンドウで開き直す。
```

英語で入力する場合:

```text
Save the tabs and tab groups of a window under a name, and reopen them later in a new window.
```

### 権限が必要な理由

| 権限 | 理由（日本語） | 理由（英語） |
| --- | --- | --- |
| `tabs` | 保存するタブの URL・タイトル・並び順を読み取り、保存したセットを開き直すときにタブを作るため。 | To read the URL, title, and order of the tabs being saved, and to create tabs when a saved set is reopened. |
| `tabGroups` | タブグループの名前・色・開閉を読み取り、開き直すときにグループを元どおりに作るため。 | To read tab group names, colors, and collapsed state, and to recreate the groups when a set is reopened. |
| `storage` | 保存したセットを、利用者のブラウザーの中（chrome.storage.local）に保存するため。 | To keep saved sets in the user's browser (chrome.storage.local). |
| `unlimitedStorage` | タブの多いセットをたくさん保存しても、保存容量の上限に達しないようにするため。 | So that saving many sets with many tabs does not hit the storage quota. |

### リモートコード

「いいえ、リモートコードを使用していません」を選びます。拡張機能のコードはすべて zip に含まれています。

### データの使用

収集するユーザーデータの種類として、次を選びます。

- **ウェブ履歴**（Web history）: 保存するタブの URL とタイトル

保存した情報はブラウザーの外へ送りません。端末の中だけに保存する場合に申告が必須かどうかは、公式の資料では決まっていません。
ただし公式の User Data FAQ は、端末の中だけで処理・保存する場合もデータの扱いを開示するよう求めているため、安全側で申告します。

その下の、次の趣旨の 3 つの宣言にはすべてチェックを入れます（文言はダッシュボードの表示を確認してください）。

- 承認されている用途以外で、ユーザーデータを第三者に販売、転送しない
- 拡張機能の単一用途と関係のない目的で、ユーザーデータを使用、転送しない
- 信用力の判断や融資の目的で、ユーザーデータを使用、転送しない

### プライバシー ポリシーの URL

```text
https://github.com/skrtk98/TabSets/blob/main/PRIVACY.md
```

## 配布

| 項目 | 内容 |
| --- | --- |
| 料金 | 無料 |
| 公開設定 | 公開 |
| 地域 | すべての地域 |

## 画像の作り直し

スクリーンショットとプロモーション タイルは、拡張機能を読み込んだ Chromium で撮影した画面に、見出しを重ねて作りました。
画面が変わったら撮り直してください。ストアアイコンは `npm run icons` で作る `icons/icon128.png` と同じものです。
