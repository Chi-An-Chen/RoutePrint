# Routeprint 台北街區圖資

**© OpenStreetMap contributors** · [原始資料與署名](https://www.openstreetmap.org/copyright) · [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)

本例的 OpenStreetMap 街區資料及其衍生地理資料庫依 ODbL 1.0 提供。使用 [Overpass API](https://overpass-api.de/) 取得原始節點與道路，不包含任何圖磚或個人行程。公開顯示圖面時請保留 OpenStreetMap 署名及版權連結，輸出無法點擊的圖片時印上 `https://www.openstreetmap.org/copyright`。

## 重新取得與轉換

在包含 `prepare_map.py` 的目錄使用 Python 3.9 以上與 curl。可重新取得 2026-12-31 02:14:16 UTC 的歷史資料並轉換。

```sh
python3 prepare_map.py taipei.json map.json --fetch snapshot
```

已有原始檔時省略 `--fetch snapshot`。使用 `--fetch latest` 會下載當時的最新資料，需改用新的輸入檔名。請只在重建資料時下載，日常預覽與匯出不需要向 Overpass 發出請求。若更新版本，步行路線也應以相同資料版本重算。

## 圖層範圍與處理

- WGS84 經度 121.506–121.534、緯度 25.044–25.066。Overpass 查詢字串及擷取的全部條件位於 `prepare_map.py` 的 `fetch`。原始內容有 72,671 個節點與 15,458 條 way。
- `roads` 包含 3,930 段。每段的 `k` 是道路分類、`n` 是中文優先的道路名稱或空字串、`p` 是依序排列的座標。保留地上橋梁、地面步道與路口，排除地下層、室內廊道、一般隧道、禁止通行與私人車道等。此圖層供繪圖，不能當成步行許可或通行狀況的證明。
- `buildings` 含 7,167 個建物輪廓，`parks` 含 477 塊公園、庭園與綠地，`water` 含 14 塊水面。只繪製具有對應標記的封閉 way，忽略面積小於約 4 平方公尺的小區塊。未自多重多邊形關係重建內環或補齊圖資。
- 各圖層裁至上述矩形，使用 `[經度,緯度]` 陣列，保留六位小數，去除相鄰重複點。面圖層保留首尾閉合，統一繞行方向。圖面不反映更新後的道路工程或臨時封閉。

## 版本檢核

歷史重抓的 Overpass 回應可能有不同的伺服器時間欄位。此次重抓比對所有 `elements` 完全相同。原始與歷史重抓兩種輸入經上述轉換，所得 `map.json` 的 SHA-256 均為 `43b413bd31c788f2e136312ebc1f5fec558f6d7969aeb1f70a684e0b2e29437c`。
