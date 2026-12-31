# 台北散步路線資料

© OpenStreetMap contributors · [資料說明](https://www.openstreetmap.org/copyright) · [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)

路線採用與底圖相同的 OSM 快照（2026-12-31 02:14:16 UTC）。本例的地點、路線與衍生地理資料庫按 ODbL 1.0 提供。以下為資料版本、變更與重建說明，對外展示或分發地圖、路線時請保留署名。

## 地點

| 地點 | 集合位置 | OSM 依據 |
|---|---|---|
| 中山站 | 4 號出口地面 | [節點 3111004284](https://www.openstreetmap.org/node/3111004284) |
| 雙連站 | 1 號出口地面 | [節點 3221770918](https://www.openstreetmap.org/node/3221770918) |
| 赤峰街 | 41 巷口 | [節點 662161284](https://www.openstreetmap.org/node/662161284) |
| 光點台北 | 中山北路二段側人行道 | 依[場館](https://www.openstreetmap.org/node/9375696094)位置，在[步道 461272339](https://www.openstreetmap.org/way/461272339)路段上插入街邊集合點 |
| 台北當代藝術館 | 長安西路北側人行道 | 依[館舍](https://www.openstreetmap.org/way/217690234)中段，在[步道 1012478863](https://www.openstreetmap.org/way/1012478863)路段上插入街邊集合點 |
| 寧夏夜市 | 南京西路端 | [節點 3992167444](https://www.openstreetmap.org/node/3992167444)，近[市場南側](https://www.openstreetmap.org/way/396410905) |

集合位置以街邊為準，兩個場館前的插點係估計位置。地址與街區參考可見[臺北旅遊網的心中山線形公園](https://www.travel.taipei/zh-tw/attraction/details/1588)、[光點台北](https://travel.taipei/zh-tw/attraction/details/36)、[寧夏夜市](https://www.travel.taipei/en/attraction/details/1689)及[當代藝術館交通資訊](https://www.mocataipei.org.tw/index.php/tw/Visit/%E4%BA%A4%E9%80%9A%E8%B3%87%E8%A8%8A)。

## 重建

使用 Python 3.10 以上。先依 MAP_DATA.md 取得相同快照的 taipei.json 與 map.json，再到本目錄執行下列指令。

```sh
python3 routes.py taipei.json routes.json
python3 check_routes.py routes.json
```

若電腦另有 Shapely 2 與 GEOS 3.10 以上，可以執行 `python3 check_routes.py routes.json map.json` 進一步驗證路段與圖面。程式只讀取指定的本機輸入檔案，不需要位置服務或 API 金鑰。檢查時勿啟用 Python 的最佳化模式，以保留驗證條件。

## 路線規則

1. 依共用 OSM 節點建立步行路網，採地面步道、步行街、樓梯、住宅巷弄、生活街道等。排除私人、禁行、地下、室內路段與未標為巷弄的服務車道。步行方向以 oneway:foot 設定為準。五條 OSM 邊線與此版本底圖建物輪廓重疊，列入 routes.py 的 AVOID 清單以避開。這是圖面處理，並非現場封路訊息。
2. 用 Dijkstra 找最低加權距離的路徑。一般步道與步行街係數 1，生活街道 1.04，住宅巷道 1.10，服務巷弄 1.15，樓梯 1.30。優先走步道，未宣稱最短、最快、無障礙或即時可通行。
3. 以原始座標的球面距離逐段加總。路線 `m` 是未加權公尺，`s` 是時速 4.5 公里估計秒數，各自由全精度距離四捨五入。未含等燈、站內移動、天候及停留。折線 `p` 以 [經度,緯度] 保存六位小數。刻度 `ticks` 為內部路口、步道分岔或標示穿越處的零起算點序，可按版面減少。
4. 六地點共有 30 個有方向的起訖組合。加一個不同的途經點可組成 120 個組合，銜接時共用該點並加總兩段估值。以中山站到雙連站為例，沿公園步道 591 公尺、472 秒，經赤峰街 41 巷口則 702 公尺、561 秒，相差 111 公尺、89 秒。

本版路線逐段查對 3,930 段圖上道路與 7,167 個建物輪廓，未發現離開路網或穿越這批建物的線段。此為幾何檢查，未在現場實走。更換 OSM 版本需檢查節點、場館插點、避開清單和是否新增施工限制，並重新執行驗證。

本版 routes.json 對原始快照及重取快照的輸出完全相同，SHA-256 為 `664056f8216fa3695b5df83b1c58c1adc12351b432f13ab64aca220895794d75`。
