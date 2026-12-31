# Timeline 動畫的臺灣離線底圖

[臺灣向量資料庫](../src/timeline/data/taiwan.json)由 [Geofabrik 的臺灣萃取檔](https://download.geofabrik.de/asia/taiwan/index.html)轉換而來。資料來源為 [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，本衍生資料庫依 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 提供。檔案只含公開地理資料，重建過程不需要個人行程。

網頁和匯出的地圖請保留清晰可讀的 OpenStreetMap 署名。無法點擊連結時，附上完整網址 `https://www.openstreetmap.org/copyright`。公開提供使用這份衍生資料庫的作品時，按 ODbL 第 4.6 節向接收者提供對應版本的機器可讀資料或完整轉換方法。可直接附上此處的 `taiwan.json` 和授權說明，透過網際網路提供時應讓接收者免費取得。

## 涵蓋範圍和取捨

底圖涵蓋臺灣本島、澎湖、金門、馬祖、綠島、蘭嶼、小琉球等地，供動畫約 3 至 120 公里寬的畫面定位。主圖保留主要幹道、部分地方道路和軌道，省略大多數巷弄、匝道、步道與小型地物。山區或海邊可能只有少量地名。這份資料經過簡化，不能用於導航、判定通行權或推算軌跡所經的道路。

座標採 WGS84。每個整數除以 `scale`（100000）即為度數，依序為經度、緯度。每筆 `lines` 以類別代碼開頭，後接各點的絕對座標。代碼 6 至 9 的每一列是獨立的逆時針閉環。島嶼外框兼作海岸線，不另存代碼 0 的線條。

| 代碼 | 圖層 | 筆數 | 約略簡化容差 |
| --- | --- | ---: | ---: |
| 1 | 高速道路、快速幹道 | 150 | 12 m |
| 2 | 一、二級道路 | 5,189 | 16 m |
| 3 | 三級道路、選取的地方道路 | 16,101 | 22–25 m |
| 4 | 鐵路、捷運、輕軌等 | 313 | 11 m |
| 5 | 河川中心線 | 1,690 | 33 m |
| 6 | 水面 | 1,121 | 32 m |
| 7 | 公園、大片林地 | 2,458 | 17 m、160 m |
| 8 | 住宅、商業及工業用地 | 2,405 | 75 m |
| 9 | 陸地 | 185 | 15 m |

[轉換程式](build_atlas.py)合併同類別可相接的線段。地方道路選取有編號或符合名稱條件、合併後約 800 公尺以上的路段。面積門檻依圖層而異，公園約 1.4 公頃、林地約 150 公頃、水面約 5 公頃、住商工業地約 7 公頃。大型內環會切開，小於約 5 公頃的內環會填平。各層獨立簡化，邊緣可能略有錯位。

每筆 `places` 依序為等級、經度整數、緯度整數、中文名稱、英文名稱。等級 0 至 3 分別收錄 23 個城市、361 個鄉鎮區等地名、2,368 個聚落及街區、3,455 個車站和地標。標籤取自節點或多邊形內的代表點，優先取繁體中文，近距離同名地點只留一筆。共 6,207 筆，其中 4,840 筆另有英名。

## 重建及核對

一般使用可直接載入專案內的 JSON。重建時在專案根目錄執行下列指令。已有同一版 PBF 時可略過下載步驟並直接指定檔案。舊快照由 Geofabrik 依保留政策提供，改用最新萃取檔會改變地物和雜湊。

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install osmium==4.4.0 shapely==2.2.0
mkdir -p .cache
curl -fL https://download.geofabrik.de/asia/taiwan/taiwan-261230.osm.pbf -o .cache/taiwan-261230.osm.pbf
.venv/bin/python repro/build_atlas.py .cache/taiwan-261230.osm.pbf .cache/taiwan.json
shasum -a 256 .cache/taiwan-261230.osm.pbf .cache/taiwan.json
cmp .cache/taiwan.json src/timeline/data/taiwan.json
```

- 快照時間為 `2026-12-30T21:21:26Z`。原始檔共 340,738,146 bytes，SHA-256 為 `bde62a91fd9b06f923fbe685f94fd9fd3e7fd358ebca78c7a35d9fc88b6f340e`。
- 產出檔共 5,782,094 bytes，SHA-256 為 `201f1843521c9a505d83641a8cc7f346b154d2067f24975c2085c9035399355e`。本次使用 Python 3.12.16、osmium 4.4.0、Shapely 2.2.0 及 GEOS 3.14.1，從同一 PBF 完整重建兩次後逐位元組比對一致。不同版本的幾何函式庫可能影響輸出順序。
- 檢查全部 29,612 筆地物的座標，面圖形均閉合且有效。另以臺北車站、宜蘭、花蓮、臺東、池上、馬公、南竿等 17 處為中心抽查約 3 公里見方的範圍，每處均有陸地、道路及文字標籤。此檢查只涵蓋資料，畫面實際顯示的名稱取決於比例尺與排版。

## 地塊樣式

[街廓資料庫](../src/timeline/data/blocks.json)採用同一份 Geofabrik 臺灣快照，資料來源為 [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，衍生資料庫依 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 提供。

[街廓轉換程式](build_blocks.py)以幹道和部分具名或有編號的地方道路為邊界，在畫面上交叉的路段處切開，將所圍出的區域轉成多邊形。只取面積約 0.7 至 90 公頃且無內環的街廓，排除狹長分隔島等細碎形狀。相鄰街廓一起簡化，共用相同邊線。片區按面積由大到小排列，代碼 11 至 14 僅用於區分鄰近地塊的顏色。這些形狀不表示地籍、行政區界、土地用途或所有權。立體交叉處也不代表道路互通。

座標格式與臺灣底圖相同，惟街廓省略重複的末點，繪製時需將最後一點連回首點，地名則沿用臺灣底圖。圖層適合約 3 至 50 公里寬的城市畫面。山區、郊區及部分離島較少道路形成封閉街廓，例如綠島、蘭嶼的抽查範圍內沒有這類地塊，仍可顯示底圖的道路、林地與海岸。

以下指令使用上節的 Python 環境與 PBF。

```sh
.venv/bin/python repro/build_blocks.py .cache/taiwan-261230.osm.pbf .cache/blocks.json
cmp .cache/blocks.json src/timeline/data/blocks.json
```

本次產出 16,695 個街廓，逐一檢查幾何有效性及相鄰邊界。所有多邊形均有效且無重疊，36,853 段共用邊線兩側的街廓均分配到不同顏色。重新讀取 PBF 產出的檔案逐位元組一致。檔案共 2,475,175 bytes，SHA-256 為 `622eaa6ad87b691927abad54cd49949d8d1d2d4723f89f0ccdc86c5ed7e3c5d2`。

## 示範鐵道路形

[rail.json](../src/timeline/data/rail.json) 收錄四段公開鐵道的簡化取樣，共 174 個點，WGS84 順序為經度、緯度。各段的 `sources` 指向原始 OSM 關係與路段，`points` 保留取樣順序。資料為 © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，依 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 釋出。

[範例產生器](../src/timeline/mapSample.ts) 以此構造臺北、平溪、臺中及高雄的虛構旅程。所有日期、時間、停留均為展示用，沒有加入個人匯出檔或列車時刻表。使用說明下載的 OSM 資料包含 `taiwan`、`blocks`、`rail` 三部分。

本版 rail.json 的 SHA-256 為 `b96959c5759df8291c43edeb07d5c4dfe9dcdc210be837839981ee849b3719a1`。
