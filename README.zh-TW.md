# Routeprint

Turn places into keepsakes.

把一段散步印成海報，或將 Google 地圖時間軸變成地圖動畫與月印。免帳號，提供繁體中文與英文，預設暗色。可在本機直接使用兩個單檔網頁，或另行架設台北市搜尋與步行路網。

[English](README.md) · **繁體中文**

**線上試玩**　[製作散步海報](https://chi-an-chen.github.io/Routeprint-public/?lang=zh-TW) · [回放旅程](https://chi-an-chen.github.io/Routeprint-public/timeline/?lang=zh-TW) · [查看月印](https://chi-an-chen.github.io/Routeprint-public/timeline/?lang=zh-TW#prints)

GitHub Pages 的散步海報提供六個台北示範地點和預先計算的路線。Timeline 的地圖與月印共用內建範例，也可以選取自己的時間軸 JSON。台北市全域搜尋、地圖選點與即時計算步行路線需使用[自架版](SELF_HOST.md)。

開啟公開站時，瀏覽器會向 GitHub 下載網頁和靜態資源。Timeline 載入後在瀏覽器內解析選取的檔案，不會上傳行程。若希望離線使用，請依下方步驟在本機建置並直接開啟 HTML。

總回顧以 30 秒為目標，使用即時錄製的瀏覽器可能有些微片長差異。公開版另有[建置及發布說明](PAGES.md)。使用 `npm run build:pages` 產生靜態網站，再執行 `npm run smoke:pages` 測試。

## 快速開始

使用 Node.js 24 以上及 npm。第一次安裝相依套件需要網路。下列兩個離線版本都不需要 API 金鑰。

```sh
git clone https://github.com/Chi-An-Chen/Routeprint-public.git
cd Routeprint-public
npm ci
npm run build
npm run build:timeline
```

| 想做的事 | 從哪裡開始 |
| --- | --- |
| 試走中山、雙連、赤峰街 | 用瀏覽器開啟 `dist/index.html`，選擇走法和墨色，下載海報 |
| 回看旅程或製作 30 秒影片 | 開啟 `dist/timeline/index.html`，試播範例或選擇自己的 JSON |
| 在台北市內搜尋、地圖選點並規劃步行路線 | 依[自架指南](SELF_HOST.md)建置市區資料，預設使用本機路網 |

單獨執行 `npm run build` 會更新整個 `dist/`，請最後再執行 `npm run build:timeline`。個人匯出檔請留在專案目錄外。

## 台北散步海報 · P0.2

從中山站到雙連站，沿線形公園走一趟，或繞進赤峰街 41 巷口。粗線描出選定的走法，虛線留下原路。可選擇幾何留白、圓形城市圖，或帶街口刻度的反白海報。

![台北散步海報的編輯畫面](docs/desktop.png)

## Timeline 地圖與月印試映版 · P0.3

[地圖回放](docs/timeline-map.png) · [日期區間和 30 秒總回顧](docs/timeline-recap.png) · [手機版](docs/timeline-mobile.png) · [日期面板](docs/timeline-dates.png) · [月印](docs/timeline.png) · [iPhone / iPad 匯出說明](https://support.google.com/maps/answer/6258979?co=GENIE.Platform%3DiOS&hl=zh-Hant) · [Android 匯出說明](https://support.google.com/maps/answer/6258979?co=GENIE.Platform%3DAndroid&hl=zh-Hant)

![以四段虛構鐵道旅程試播 30 秒回顧](docs/timeline-recap.png)

Timeline 是獨立的離線試映頁。只需要這一頁時，執行 `npm ci` 和 `npm run build:timeline`，以瀏覽器開啟 `dist/timeline/index.html`。整個網頁可以單檔攜帶，所需圖資已內嵌。

- 選取或拖入 Google 地圖時間軸匯出的 JSON，直接播放無聲動畫。按「播放範例」可使用公開鐵道路形與虛構行程，兩種視角共用同一份紀錄。啟用「減少動態效果」時會顯示「查看範例」並先開啟末幀，可手動播放。新檔驗證失敗時保留原作品與播放範圍。
- 預設為地圖回放，網址尾端加上 `#prints` 可直接開啟月印。匯入一次後可在兩種視角之間切換，兩者以月份對應進度，片長各自計算。若只看單日，切換到月印會回到該日所屬的月份。
- **依序播放**按時間呈現定位，在連續取樣的近景跟隨光點。跨區時鏡頭拉遠，平移後再靠近下一站。前後鍵一般跳月，單日模式跳至前後有定位的日期。
- **30 秒總回顧**從選定的時間範圍依時間分布、取樣密度、距離和地理差異挑選最多六段，按時間排序。最後拉遠顯示整段期間的定位，保留 2.5 秒的靜態全覽。前後鍵可跳到另一個精選片段。點位稀少時可能只有一段。
- **播放範圍**預設「全部紀錄」。選「自訂日期區間」可輸入開始日期和結束日期，依原檔當地日期包含首尾兩天，按「套用」才會改變播放與匯出內容。也可選單日或「最長連續軌跡日」，後者依連續取樣點數挑選。月印仍使用整份檔案。切回地圖會恢復原先的區間、回顧選擇與播放位置。
- **手機預覽**在作品下方顯示日期和底圖摘要。點日期選擇範圍，點底圖名稱切換圖層。面板浮在操作區上，套用後收起。右上角的斜箭頭可放大觀看、拖曳進度或再放大看細節。按關閉鍵或 Escape 可返回。
- 播放模式右側可調整 0.5×、1×、1.5×、2× 預覽速度。倍速不改變匯出片長，總回顧維持 30 秒。儲存畫面取得當前畫格，儲存影片使用當下的底圖與已套用的播放範圍。
- **完整**顯示調色的歷史衛星合成影像與向量路網。**輪廓**以海岸、河川和主幹道為主。**地塊**用道路圍成的臺灣街廓分色，色彩只用於區別相鄰區塊。支援播放中或暫停時切換。地名以鄰近地區為參考，無法辨識實際造訪的店家。海外圖資較粗略。
- 光點僅在短時間、移動距離合理且時間次序明確的相鄰取樣之間線性內插。一般紀錄須在同一段移動內，純路徑檔則須在同一個取樣時間窗。缺口不補畫，未比對道路。僅鏡頭跨區移動，光點會淡出再出現。全期片長依行程而定，密集月份會加速略過，單日回看可慢看細節。
- **月印**每月由正上方起順時針讀日期，刻度長度反映紀錄密度。細弧從日期指向停留點，朱紅圈隨停留時間變大。藍點是位置，深藍短線只連接同一段移動中時間相隔五分鐘以內且無明顯跳點的相鄰樣本。沒有足夠紀錄時留白。
- 月印每月獨立取景，北向上。每 15 個月一頁，可跳月、拖曳進度、儲存本頁 PNG，以及依瀏覽器支援匯出整段 MP4 或 WebM。影片匯出期間請留在該分頁。
- 支援頂層陣列中的 `visit`、`activity` 與 `timelinePath`，另可辨識部分 `semanticSegments` 結構。上限為 96 MiB、600 個月份，單月超過 4,000 個落點會抽樣並取消短線。不同裝置與匯出版本可能有差異。
- 選檔後以專用 Worker 在瀏覽器解析，傳回每月相對位置、時間分布及地圖繪圖所需的四位小數經緯度，僅保留於當前工作階段。頁面禁止網路連線，不把紀錄寫入網站儲存空間。清除或離開頁面會釋放匯入內容，已下載的檔案由使用者保管。地圖影片和截圖會顯示地名、地點形狀、日期及部分時刻。月印隱藏地名，仍可能透露行蹤。請先檢查畫面再分享。
- `npm test` 涵蓋解析、日期篩選、鏡頭、分章與總回顧。安裝 Chrome 後可執行 `npm run smoke:timeline` 測試本機 HTML。設定 `ENGINE=webkit` 可改用已安裝的 Playwright WebKit，設定 `TEST_MOVIE=1` 可加測影片下載。測試只使用合成資料。

地圖內嵌資料與重建說明見 [OSM 臺灣路網和街廓](repro/ATLAS.md)、[Natural Earth 全球底圖](repro/WORLD.md) 與 [EOxCloudless 衛星影像](repro/SATELLITE.md)。© OpenStreetMap contributors，ODbL 1.0。EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 & 2017)，[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。請保留作品署名。

## 台北市自架版

**[自架指南與 Geoapify 選配設定](SELF_HOST.md)**

第一次可直接用台北市開放資料和自架 OSM 路網，免 API 金鑰。每個架站者自行決定是否啟用 Geoapify，訪客無需帳號。從原始碼執行需安裝 Node.js 24 以上、npm、Python 3.12 和 curl。

```sh
npm ci
npm run build
npm run data
npm start
```

[在本機開啟 Routeprint](http://127.0.0.1:4174/)。若已下載含圖資的版本，解壓縮後可直接在該目錄執行 `python3 -m host.app`。Docker 版先準備 city/ 再執行 `docker compose up --build`。

## 試玩

- 在起點、終點或「繞一下」搜尋台北市十二區的地標、捷運出口或門牌。例如「國父紀念館站」經「臺北市政府」到「台北101」。中英別名依資料收錄情況提供。
- 點搜尋結果右側的定位圖示可在地圖查看，或切到「地圖選點」自由拖曳、縮放、點選、自訂地名。街道代表點和部分地址未必是實際入口。首次用新地點替換範例的起終點時會移除預設的赤峰街，之後可自行加回。
- [搜尋畫面](docs/taipei-search.png) · [地圖選點畫面](docs/taipei-map.png) · [手機版](docs/mobile.png)
- 內建六個精選地點仍可直接使用。站名旁的切換鍵可交換起訖。
- 點「繞一下」換途經地點，按右邊的叉改走原路。預設中山站經赤峰街到雙連站約 702 公尺，直接走約 591 公尺。
- 按住海報或切換「暫看街道」查看周邊路名。「加題字」可留一句自己的話。
- 海報外緣是薄玻璃底板。按右上角「設定 → 海報玻璃底板」可切換有框和無框，分享及下載都只包含紙面。
- 「幾何」是預設構圖，用圓、三角、方形對應起點、途經、終點。「輪廓」保留紙色與圓形街區圖。「節奏」在反白路徑上留下真實路口的刻度。三種構圖都可選四款墨色，手機從「海報樣式」切換。
- 點放大預覽可切到原尺寸。下載取得 1080 × 1350 PNG，「背景細節」選入的路名會印進作品，臨時的「暫看街道」不會。分享與剪貼簿功能取決於瀏覽器權限，另可下載與複製導航網址。
- 「Google Maps 重新規劃」只傳選取的起訖和可選的途經點。Google Maps 自行算路，開啟後的動線可能不同。

## 語言、明暗與自訂墨色

- 首次開啟為繁體中文、暗色街網、鈷藍墨色。用頂欄 EN／繁中和月亮／太陽切換介面。海報的台北地名與紙色獨立，不會隨介面改變。
- 保留鈷藍、炭黑、朱紅、深綠四種預設。最後一顆筆形色票可開啟系統選色器，或鍵入 3／6 位 HEX 色碼。有效輸入立即試色，還原鍵恢復自訂色槽的初始值。
- 「幾何」和「輪廓」會保留自訂主線色。暖白紙面與主線對比低於 3∶1 時改配深紙，並在色盤提示。「節奏」以自訂色為底，文字和路線自選對比色。
- 語言、自訂色碼、正式版的介面明暗與街網偏好會儲存在瀏覽器本機，儲存受限時只維持本次使用。重設散步範例會重新選中鈷藍，不會刪除自訂色。

## 正式版街網設定

右上角的齒輪可開啟「設定」。拖動滑桿即可看見變化，關閉面板後繼續編輯。街網動畫和海報的「背景細節」彼此獨立，匯出只保留紙面上的內容。

[查看街網設定畫面](docs/settings.png)

| 控制 | 預設 | 效果 |
|---|---|---|
| 街網動畫 | 開啟 | 關閉時保留靜止的街道、光點和連線。再次開啟會接著播放。 |
| 強度 | 68% | 0～100%。調到 0% 隱藏街網並停止動畫，保留工作區底色。 |
| 速度 | 1× | 0.25～2 倍，每次調整 0.25 倍。 |
| 連線濃度 | 55% | 0～100%。調到 0% 隱藏光點間的細線，保留道路和光點。 |

「還原預設值」只還原三項滑桿。已儲存的亮色或暗色選擇會在下次開啟時沿用。系統啟用「減少動態效果」時，開頁自動暫停，使用者仍可手動播放。系統要求較高對比時隱藏街網。

## 其他背景試映

![四款試映背景的明暗比較](docs/scenes.png)

正式版預設使用 A+B 街網。可另用 `npm run demo` 啟動試映版，或開啟建置後的 `dist/demo/index.html`。試映預設開啟 A+B 街網。網址可加上 `?bg=ab&theme=light` 或 `?bg=ab&theme=dark` 直接比對。bg 也接受 a、b、c 或 still。

同一張海報可切換原版和四種動畫。右側按鈕可暫停、調整強度與 0.25～2 倍速度。A+B 多一支「連線濃度」滑桿，預設 55%，調到 0% 可單看光點沿街前進。暫停時仍可比較不同連線強度。這些設定只保留到本次試映結束。

| 試映 | 畫面 | 設計參考 |
|---|---|---|
| A 星網 | 外側節點緩慢移動，鄰近點連成淡線，中央收斂 | [NVIDIA Build](https://build.nvidia.com/) 的前後景分工 |
| B 街脈 | 依離線台北路網描出街廓，微光沿道路前進 | 本專案自有步行路徑和 OSM 道路圖層 |
| A+B 街網 | 亮版用暖紙、鉛灰與鈷藍，暗版用炭黑與墨藍。少量朱紅光點沿街轉彎 | 海報的線色、途經點與紙紋，搭配實際街道幾何 |
| C 墨流 | 上下兩束細線隨相位緩慢起伏 | [個人網站](https://github.com/Chi-An-Chen/personal-website/blob/180ff845a011736667248d1dcea4c7846ebb0195/public/assets/opening-background.js) 的線帶律動 |

A+B 的光點沿台北 OSM 折線移動。明滅的連線表示兩個光點彼此靠近，沒有導航意義。光點為視覺模擬，沒有使用即時車流或個人軌跡。背景無滑鼠追蹤，不會寫入海報。切換到其他分頁時停止繪製，開啟減少動態偏好時預設暫停。動畫只用本機 Canvas，沒有額外資料請求。

## 背景細節

![幾何海報的四種背景細節](docs/backgrounds.png)

| 選項 | 會印在背景上的資料 |
|---|---|
| 留白 | 不鋪底圖，也隱去路徑旁的地名 |
| 路網 | 街道、選取的地點名稱 |
| 街區 | 路網加建築、綠地和水域 |
| 完整 | 街區加上通過避讓檢查的街道名稱 |

「調整圖層」可個別開關上述五類及海報文字。想只留線與形，選「幾何 → 留白」，再關閉「海報文字」。印刷品仍會保留 OSM 署名。構圖各自記住本頁的選擇，切換背景預設不會重設文字開關。

幾何留白版以簡化筆畫表達散步路線，沿途的小圓點採樣自街口。放回街道、路名、建築或綠地水域時，採用原始路網投影。圖形只是視覺示意，時間和里程永遠取自原始路網。

## 前端開發及離線範例

建議 Node.js 24 或更新版本及 npm。已驗證 Node.js 26。從乾淨的工作目錄安裝後執行。

```sh
npm ci
npm run dev
```

依終端機印出的本機網址開啟。開發環境將 /api 轉送到 127.0.0.1:4174，需另行啟動自架端。單獨建置前端會將程式、字型及兩份範例資料打包成單一 HTML。

```sh
npm run build
```

用瀏覽器直接開啟 `dist/index.html`，或另開 `dist/demo/index.html` 試映動畫。直接開啟檔案時，只啟用六地點離線範例，可離線選路、換色、預覽及輸出。全市功能需從自架版網址開啟。外部導航和資料來源連結需連網。個人題字只留在這一頁，重新整理就會清除。

## 驗證

自架版已備妥 city/ 時執行 `npm run test:host`。另啟動 `ROUTING_PROVIDER=local npm start` 後，用 `npm run smoke:city` 測試實際搜尋、選點與輸出。測試程序會先確認使用本機路由。

```sh
npm test
python3 repro/check_routes.py src/data/routes.json
npm run build
npm run smoke
```

- 單元測試涵蓋 16 個封閉面與折返案例、30 條有向步行路線與 120 個單一途經點組合、導航參數和估時邊界。
- Python 3.10 以上可以另驗路網。需要驗證建物和道路交集時，依[路線說明](repro/ROUTES.md)準備 Shapely 2。
- 瀏覽器測試以本機安裝的 Google Chrome 為預設。要在 macOS 用 WebKit 測試可另執行以下指令。首次安裝測試瀏覽器需要網路。設定 `CAPTURES=artifacts` 可另存檢查畫面。

```sh
npx playwright-core install webkit
ENGINE=webkit npm run smoke
```

測試直接開啟建置出的檔案，檢查起訖互換、加減途經、題字、街道圖層、原尺寸預覽、PNG 解碼後的像素、外連與六種版寬的圓心。另驗證中英文、深淺介面、自訂色碼、玻璃底板、街網偏好保存、零強度、減少動態、四個試映和暫停。WebKit 的測試結果不能取代 iPhone 真機測試。

## 專案結構

| 位置 | 職責 |
|---|---|
| `host/`、`repro/` | 自架 API、地址索引、步行路網、外部路由介接、資料重建 |
| `src/CityPicker.tsx`、`src/CityMap.tsx`、`src/city.ts` | 搜尋、地圖互動及實際路線資料接入 |
| `src/main.tsx`、`src/icons.tsx` | 操作、選點、預覽、匯出與分享 |
| `src/style.css`、[DESIGN.md](DESIGN.md) | 玻璃控制層、版面、圓角和無障礙偏好 |
| `src/preferences.ts`、`src/i18n.ts`、`src/appearance.css` | 外觀偏好及中英文介面 |
| `src/InkPicker.tsx`、`src/ink.ts` | 自訂墨色及對比計算 |
| `src/Motion.tsx`、`src/motionSettings.ts`、`src/motion.css` | 街網控制、數值驗證、播放及暫停 |
| `src/scenes.ts`、`src/streetTrails.ts`、`src/BackgroundDemo.tsx` | 工作區繪製、實際街道折線串接及獨立試映工具 |
| `src/grain.ts` | 工作區與成品共用的固定紙紋 |
| `src/trip.ts`、`src/detour.ts` | 組合步行路線、估時、規劃連結及保守的封閉面判斷 |
| `src/print.ts`、`src/layers.ts`、`src/geometry.ts` | 地理投影、圖層、文字避讓、幾何簡化與三款海報 |
| `src/timeline/` | 本機檔案解析、鏡頭和地名避讓、月印、日期選擇及影片匯出 |
| `src/data/`、`src/timeline/data/`、`repro/` | 可離線使用的地理資料和重建工具 |

## 授權、資料與限制

原創程式碼以 [MIT](LICENSE) 授權，可修改、重用和自架。下載或再散布地圖資料、字型與應用程式時，請一併參閱[第三方授權和來源](THIRD_PARTY.md)，並保留對應署名。資料庫及影像各有個別條款。

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，2026-12-31 台北街區快照。衍生地理資料庫依 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 提供。可從程式內的「設定 → 關於 Routeprint → 資料與授權」取得同版衍生資料，或使用 [map.json](src/data/map.json)、[routes.json](src/data/routes.json)。重建方式見[街區圖資](repro/MAP_DATA.md)及[步行路線](repro/ROUTES.md)。請保留署名。

台北市全域版資料來源與處理見 [OSM 地理資料](repro/CITY.md)和[政府開放資料](repro/CIVIC.md)。共 255,363 個門牌位置、280 個捷運出口、809 個公園等位置及 53,319 筆 OSM 地標和街道代表點，同一地點可能有多個來源。資料為快照，店家收錄未必完整。底圖按視窗範圍讀取，遠景省略建物與部分次要巷弄。離線的六地點範例則使用預先計算的路線。

自架路網依鄰近可步行邊及通行權重規劃，按時速 4.5 公里估算，距道路過遠時請改選地圖上的入口。Geoapify 啟用時採其步行幾何、里程與估時。兩種路由的選路可能不同。所有路線均供創作參考，沒有即時施工、門禁、臨時封路或無障礙資訊，未逐段實地查驗。

介面與拉丁字樣使用 Manrope、IBM Plex Mono（SIL OFL）。中文使用系統字型，不同裝置的字形會有差異。字型與 React 授權隨成品收錄。依賴與版本見 [package-lock.json](package-lock.json)。

設計參考 [MapToPoster](https://github.com/originalankur/maptoposter) 的道路層級、[Mini Metro+](https://apps.apple.com/tw/app/mini-metro/id1550663539) 的符號辨識與留白、[Apple 設計系統](https://developer.apple.com/videos/play/wwdc2025/356/)的同心原則。使用獨立的台北資料處理與繪圖程式。
