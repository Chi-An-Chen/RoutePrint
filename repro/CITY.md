# 臺北市步行路網與向量底圖

Routeprint P0.2 將市界內的地點搜尋、底圖和步行網路放在自架主機上。編輯時瀏覽器只向自架站取用搜尋結果、選定範圍的向量圖層及路線。這份資料庫不含個人軌跡、API 金鑰、商用圖磚或 Geoapify 回應。

## 資料來源及授權

- [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)。原始圖資取自 [Geofabrik 臺灣萃取檔](https://download.geofabrik.de/asia/taiwan/index.html)。此專案的 OSM 衍生資料庫 `osm.sqlite` 依 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 提供。
- 臺北市政府民政局 [臺北市區界圖](https://data.gov.tw/dataset/121199)（臺北市區界圖_20220915，2026-12-31 擷取），供範圍裁切。本開放資料依[政府資料開放授權條款第 1 版](https://data.gov.tw/license)進行公眾釋出，使用者於遵守條款各項規定之前提下，得利用之。另見[區界與政府地點資料的版本和授權](CIVIC.md)。
- 公開服務時請保留網頁與海報上清晰的 OSM 顯名，印刷或不可點擊的作品保留 `https://www.openstreetmap.org/copyright`。依 ODbL 第 4.6 節，公開使用衍生資料庫或基於它產生的作品時，請向接收者提供對應的機器可讀衍生資料庫，或可完整重建該版本的變更資料與方法。建議一併保存當次輸入檔與版本記錄。未來的 latest 下載檔可能已更新。
- 使用外部路由服務時另須遵守對應服務的使用條款和署名要求。

## 建置與重建

通常從專案根目錄執行 `sh repro/build_data.sh` 即可完成下載、核對、建表及地點索引。更新快取可用 `sh repro/build_data.sh --refresh`。更新後重新啟動服務，讓記憶體中的路網與資料庫一致。

若已建立[行政區界](CIVIC.md)，也可使用 Python 3.11 以上、支援 R*Tree 的 SQLite、osmium 與 Shapely 單獨重建。以下範例指定了 2026-12-30 的 Geofabrik 快照，舊快照由來源網站依保留政策提供。此處只會替換成功建好的 `city/osm.sqlite` 和搜尋索引。

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install osmium==4.4.0 shapely==2.2.0
mkdir -p .cache
curl -fL https://download.geofabrik.de/asia/taiwan-261230.osm.pbf -o .cache/taiwan-261230.osm.pbf
.venv/bin/python repro/build_city.py .cache/taiwan-261230.osm.pbf city/districts.json city/osm.sqlite
.venv/bin/python -m host.city
```

## 轉換規則及限制

1. 讀取市界十二個行政區的聯集。搜尋結果限市內，路網與區域底圖向外保留約 1 公里緩衝，容許在邊界附近繞行。座標為 WGS84 的 `[經度, 緯度]`。資料表 `metadata` 有 OSM 快照時間和輸入檔雜湊。路網和搜尋索引的 `metadata` 也包含 OSM 署名與 ODbL 網址，搜尋索引另附政府資料的顯名聲明。
2. `roads` 含道路分類、街名和折線。主要幹道、快速道路等可供繪圖，即使不適合步行。道路邊緣保留相鄰節點，避免切斷圖面。建物、綠地及水域由 OSM 封閉路徑和多邊形關聯建立，裁切至緩衝範圍，切分大型或有孔洞的區塊，捨去約 4 平方公尺以下的碎片。每個 `areas` 圖形都是獨立的封閉外環。兩表有對應的 `roads_idx` 和 `areas_idx` 空間索引。
3. `pois` 收錄有名稱的地標、商家、公共設施、車站及街道。多邊形優先取邊界上已標記的主入口，否則採場館內部代表點。道路選取一段較長的同名路段中點。這些位置供搜尋使用，實際步行起訖會再貼到附近的步行網。名稱、門牌、出入口與通行資訊可能有缺漏。整數 ID 僅在當次建置內有效。
4. `graph` 只連結 OSM 原來相鄰且可步行的節點。線段視覺相交不代表兩條道路可互通。採步行方向及進出限制，排除私地、限制通行的邊、室內與地下通道、快速道路及匝道等。自行車道要有開放行人的標記，主要道路要有步行或人行道依據。以球面局部近似距離乘上道路權重供選路，偏好人行道和步行街，巷弄和樓梯成本略高。僅保留最大的弱連通分量。實際長度與估時由路由端另外計算。
5. 樓梯、天橋、門禁、施工、場館營業時間等會影響可達性。某些路段或鄰近行政區缺圖，孤立步道可能無法選用。本機路線僅供創作參考，未逐段實地查驗，不提供即時通行與無障礙保證。

## 此次快照

- 輸入 `taiwan-261230.osm.pbf` 共 340,738,146 bytes，OSM 時間戳記 `2026-12-30T21:21:26Z`。SHA-256 為 `bde62a91fd9b06f923fbe685f94fd9fd3e7fd358ebca78c7a35d9fc88b6f340e`。
- `districts.json` SHA-256 為 `ec4d5dce27f5b40d2211f09128753390d97c84e6c55e5cd57d0508139fb9b3b7`。
- 產出 70,919 筆道路、95,009 筆區塊（建築 86,129、綠地 7,949、水域 931），53,319 個地點和街道代表點，涵蓋十二區。路網有 266,255 個節點和 590,060 條有向邊。每個方向各計一條。
- 以 Python 3.12.16、osmium 4.4.0、Shapely 2.2.0 實測，兩次完整重建內容相同。`osm.sqlite` 共 94,347,264 bytes，SHA-256 為 `79d4d5f8adf9f1d2015e39f49fad7812001c259d66793ba7914bbc3dac785f1a`。SQLite 和空間函式庫版本若不同，位元結果可能改變。
- SQLite `integrity_check` 及兩個 `rtreecheck` 通過。逐段對照來源，全部步行邊的節點編號及座標都可在符合規則的原始 OSM 道路找到。抽查 13 組市內地點均可產生本機路線，包含臺北 101 至四四南村、西門站至南港展覽館站，以及臺北市立動物園至木柵站。這些測試確認資料結構和連通性，沒有驗證規劃結果是否最短。
