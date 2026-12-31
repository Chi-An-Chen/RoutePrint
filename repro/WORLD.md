# Timeline 全球底圖

[Made with Natural Earth](https://www.naturalearthdata.com/)。依[官方使用條款](https://www.naturalearthdata.com/about/terms-of-use/)，Natural Earth 向量資料屬公有領域，可修改、散布、列印及商用，署名為自願。此說明只涵蓋 `src/timeline/data/world.json` 的底圖，不涵蓋臺灣專用圖層或使用者提供的行程。

## 重建

在專案根目錄執行。需有 Python 3.12 與 curl 7.83 以上。第一次執行會從 Natural Earth 官方 S3 下載約 37 MB 的公開 ZIP 檔，逐檔檢查 SHA-256。保留快取即可離線重建。腳本不讀取個人資料，網頁也不需連線至 Natural Earth。

```sh
cache="$(mktemp -d)"
python3.12 -m venv "$cache/venv"
"$cache/venv/bin/python" -m pip install pyshp==3.2.1 shapely==2.2.0
"$cache/venv/bin/python" repro/build_world.py "$cache/ne"
shasum -a 256 src/timeline/data/world.json
```

在 Python 3.12.16、GEOS 3.14.1 下重建兩次，結果一致。共 16,677 筆幾何、5,745 個標籤，3,810,413 位元組，SHA-256 為 `bf6b28c05ff3eca9866593f2d9593061c844369e1e13b8a146264fb14b35c45f`。若上游 ZIP 更新，腳本會停止。請先確認來源、欄位與圖面差異，再更新腳本的檔案雜湊。

## 來源和範圍

全數採用 Natural Earth 1:10,000,000 向量圖層，版本依每個 ZIP 中的 VERSION.txt 記錄。

| 圖層 | 版本 | 轉換方式 |
| --- | --- | --- |
| [Land](https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-land/) | 5.1.1 | 陸地填色與海岸線由同一輪廓產生。東經 107–150 度、北緯 18–48 度內保留較多頂點，其他地區省略部分小島。 |
| [Lakes](https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-lakes/) | 5.0.0 | 主要湖泊、水庫與東亞湖泊。裏海取自陸地圖層內環。 |
| [Admin 0 land boundaries](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-0-boundary-lines/) | 5.1.0 | 合併同筆首尾相接的線段，排除海域指示線。沿用來源的概略界線，含部分爭議邊界。 |
| [Admin 0 countries](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-0-countries/) | 5.1.1 | 取地區標籤位置，香港、澳門保留城市標籤。 |
| [Populated places](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-populated-places/) | 5.1.2 | 用製圖層級、首都與人口估計排列城市。優先取繁體中文欄位，缺少時回退至英文，部分地名採常用簡稱。 |
| [Roads](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/roads/) 與 [Railroads](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/railroads/) | 5.0.0 與 4.1.0 | 取東經 73–150 度、北緯 18–54 度的部分幹道與鐵路。日本、韓國一帶保留更多支線。省略渡輪。 |

臺灣本島及附近離島由另一份底圖補上，單獨使用此檔會留下空白。座標為 WGS84 經度、緯度，讀取時將整數除以 `scale`。第 9 類陸地只填色，實際海岸另用第 0 類描線，避免將大陸切片的接縫畫成海岸。

本圖用於回顧移動區域。製圖比例與簡化處理會造成道路偏移、缺漏與街區細節不足。第 3 類道路包含來源未註明等級的道路。圖層無法判定實際走過哪條路、搭乘的班次或目前通行狀態。
