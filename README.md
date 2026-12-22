# Karin Cam

Google MeetとChrome版Slackのカメラ映像を、顔と手の動きに追従するVRMアバターに差し替えるChrome拡張です。仮想カメラなどのアプリは要りません。

- 顔の向き・位置・まばたき・口・笑顔と、両手の指に追従
- 口は顔の検出を優先し、声の大きさで補う
- 3秒以上顔が見えないと、アバターがふんわり消える
- 背景は7種類。時間帯で変わる「自動」もある
- 差し替え中は実写を会議に送らない。読み込み中や失敗時は単色の画面になる
- カメラ映像と音声の処理は、すべて端末の中で行う

VRChatアバター「[カリン](https://komado.booth.pm/)」（作者: こまど）用に作りました。**カリンのデータは再配布禁止のため、このリポジトリには含まれていません。** 使うには各自で購入してください。なくても、サンプルアバターで動きます。非公式のツールで、作者とは関係ありません。

## インストール

必要なもの: Chrome 119以降、Node.js 22以降（ビルドするMacだけ）

```bash
git clone https://github.com/tsuji-riya/karin-cam.git
cd karin-cam
npm ci
npm run setup
npm run build
```

`npm run setup` は、顔と手の検出モデルとサンプルアバターを配布元からダウンロードします。

1. Chromeで `chrome://extensions` を開く
2. 右上の「デベロッパーモード」をオンにする
3. 「パッケージ化されていない拡張機能を読み込む」で、できた `dist` フォルダを選ぶ
4. 開いているMeetやSlackのタブを再読み込みする

読み込んだ後は `dist` を移動したり消したりしないでください。

### カリンを使う

購入した「カリン」のフォルダ（`Karin_v1.11`）を指定して変換し、ビルドし直します。[ffmpeg](https://ffmpeg.org/)が必要です。

```bash
node tools/karin-to-vrm.mjs ~/Downloads/Karin_v1.11
npm run build
```

`chrome://extensions` でKarin Camの更新ボタン（↻）を押し、MeetやSlackのタブを再読み込みすると反映されます。

### 別のMacで使う

ビルド済みの `dist` フォルダをコピーし、上の1〜4と同じ手順で読み込みます。コピー先にNode.jsは要りません。カリン入りの `dist` を他の人に渡したり公開したりすると、再配布になります。

会社のMacでは、自作の拡張を使ってよいか先に確認してください。

## 使い方

- 会議には、いつもどおりChromeから参加します。Slackのハドルは、アプリ版ではなく[Chrome版](https://app.slack.com/)から参加してください。アプリ版では素のカメラ映像になります。
- 背景は、ツールバーのKarin Camのアイコンから選びます。
- 会議の前に、プレビューでアバターが映っていることを確かめてください。**拡張がオフのときや、MeetやSlackの仕様が変わったときは、素のカメラ映像が映ることがあります。**
- アバターが消えている間も、マイクは切れません。

Slackハドルでの動作は未確認です。

## 開発

```bash
npm test
```

## 使っているもの

- [three.js](https://github.com/mrdoob/three.js)、[three-vrm](https://github.com/pixiv/three-vrm)（サンプルアバター: © 2022 pixiv Inc.）
- [MediaPipe](https://github.com/google-ai-edge/mediapipe)（顔と手の検出）
