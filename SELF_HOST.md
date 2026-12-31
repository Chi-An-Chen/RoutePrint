# Routeprint P0.2 · 台北自架指南

每一台主機使用自己的圖資和設定。訪客打開網頁就能使用，不需要註冊，也沒有輸入服務金鑰的欄位。第一次使用建議先不填金鑰。預設首頁是暗色街網，點起點、終點或「繞一下」即可搜尋或直接在地圖上選點。

## 已經拿到含圖資的 ZIP

GitHub 的「Download ZIP」提供原始碼，請依下方「從 GitHub 取得原始碼」建置。下列步驟適用於另行打包、已經含有城市圖資和網頁的自架包。

1. 解壓縮，在有 `city/`、`dist/`、`host/` 的 Routeprint 目錄開啟終端機。
2. 使用含 SQLite R*Tree 的 Python 3.11 或更新版本，建議 3.12。macOS 可在終端機執行 `sh start.command`，其他環境可執行下列指令。這個版本不必安裝 Node、下載原始圖資或申請 Key。

```sh
python3 -m host.app
```

3. 開啟 [http://127.0.0.1:4174/](http://127.0.0.1:4174/)。若連接埠已被使用，先關閉舊的 Routeprint，或用 `python3 -m host.app --port 4175` 改用另一個連接埠。終端機按 Control+C 關閉服務。
4. 開啟 [服務狀態](http://127.0.0.1:4174/api/status) 可看到 `local` 或 `geoapify`。狀態表示已設定的來源，不會送出測試查詢，也無法判斷金鑰是否有效。每次成功算路後，海報編輯面板下方會顯示實際採用的路由來源。

直接雙擊 `dist/index.html` 只能使用內建的六地點離線範例。全市功能需啟動主機。換色、切換設計及匯出都在瀏覽器完成。

## 從 GitHub 取得原始碼

Git 收錄程式、文件、測試、街區示範與 Timeline 離線底圖。完整城市資料可用公開來源重建。準備 Git、curl、Python 3.12 含 venv 和 pip、Node.js 24 或以上及 npm，並預留約 2 GB 磁碟空間及足夠建圖記憶體。腳本初次約下載 470 MB 原始資料，另需安裝依賴。

```sh
git clone https://github.com/Chi-An-Chen/Routeprint-public.git
cd Routeprint-public
npm ci
npm run build
npm run data
npm start
```

`npm run data` 執行 `sh repro/build_data.sh`，自動建立 .venv、核對台灣 OSM 摘取檔、轉換臺北市政府資料，最後寫入 city/。更新資料時建議在獨立工作目錄執行 `sh repro/build_data.sh --refresh`。核對來源版本和署名，跑完測試再整套替換並重啟。使用 latest 取得的資料可能不同於本次快照。

## Geoapify 選配

1. 在 [Geoapify My Projects](https://myprojects.geoapify.com/) 建立帳號並按 **Create project**。在 **API keys** 取得自動建立的金鑰。若主機有固定出口 IP，可在控制台設定適用的伺服器限制。[官方入門](https://www.geoapify.com/get-started-with-maps-api/)
2. 在專案根目錄執行下列指令。已有 .env 時直接編輯原檔。

```sh
cp -n .env.example .env
chmod 600 .env
```

3. 用文字編輯器開啟 .env，在 `GEOAPIFY_API_KEY=` 右側貼上自己的金鑰，儲存並重新啟動主機。也可改用主機環境變數注入，環境變數優先。Key 不需要交給 Routeprint 作者或使用者。
4. 在正式版重新選一個地點。若路線下方出現 **Powered by Geoapify**，表示這次路線由 Geoapify 回傳。單純查看預設海報不會呼叫外部服務。

| 設定 | 預設 | 行為 |
|---|---|---|
| `ROUTING_PROVIDER` | `auto` | 沒有金鑰時完全使用自架路網，有金鑰時優先用 Geoapify。`local` 強制本機。`geoapify` 要求啟動時必須有金鑰。 |
| `GEOAPIFY_API_KEY` | 空白 | 只在伺服器使用。禁止使用 VITE_ 前綴、提交 Git 或放入分享壓縮檔。 |
| `GEOAPIFY_DAILY_LIMIT` | 2400 | 此主機每日最多預留的標準路由點數。0 完全停用外部呼叫。UTC 零點換日。 |

單一 Geoapify 帳號的免費專案共用每日 3,000 點，免費版上限每秒 5 次請求。查價日期 2026-12-31，實際以[官方方案](https://www.geoapify.com/pricing/)、[點數細節](https://www.geoapify.com/pricing-details/)及[服務條款](https://www.geoapify.com/terms-and-conditions/)為準。標準短程步行直達 1 點，加一個途經點另需 2 點。原路已在快取時只增加 2 點。搜尋、地圖、換色及下載不需要 Geoapify。額度只統計這一台主機的預留，無法追蹤同帳號其他專案的消耗。若要完全避免外部 API 費用請用 local。

自架端在發出請求前預留點數，失敗也保留計數。短期快取最多 128 組，命中時效 15 分鐘，僅保存在該程序的記憶體中。服務不可用、達預設額度或幾何不連續時，改用自架路網。若自架路網也失敗會保留原作品和提示改選位置。Geoapify 感謝連結與作品署名請保留。

## 主機、隱私與對外服務

- 個人試用的 Python 啟動器只聆聽本機。搜尋字詞、選點和視窗範圍會送到自架端。開啟 Geoapify 時只轉送規劃所需的座標及步行參數，不傳題字或搜尋字串。Google Maps 導航外連只在按下連結後開啟。
- `.run/usage.sqlite` 只記每日預留點數。內建服務停用存取日誌。公開站請一併檢查反向代理和平台的 URL 日誌，避免保存地址、選點及搜尋字串。
- 若要長期自架，可用 Docker Compose 或下列 Gunicorn 指令。已備好 city/ 後執行 `docker compose up --build`。Compose 將唯讀圖資掛載至容器，使用獨立用量儲存區，僅對 127.0.0.1:4174 開放。更換金鑰後執行 `docker compose up -d --force-recreate`。避免把展開環境變數的設定輸出或容器資訊公開。
- Gunicorn 適用於 Linux 或 macOS。從原始碼執行需先備好 dist/ 和 city/，在虛擬環境安裝 `gunicorn==27.0.1`。

```sh
gunicorn --no-control-socket --bind 127.0.0.1:4174 --workers 1 --threads 4 --timeout 120 host.app:application
```

- 如需公開給其他人使用，在同網域反向代理後端與前端。保留原始 Host，啟用 HTTPS、路由限速與必要的存取控制。公開站的訪客會消耗該站自己的額度。私用站建議在代理層限制訪問。保持一個路由工作程序以共用快取與頻率限制。不要把整個專案目錄當作靜態目錄對外提供。
- 公開前請閱讀 [政府資料與顯名](repro/CIVIC.md)、[OSM 路網與授權](repro/CITY.md)。搜尋索引為開放資料衍生資料，依 ODbL 1.0 提供，政府原資料依原授權顯名。自架站提供可下載的衍生資料與重建說明。更新圖資時同步更新顯名及版本。資料無即時施工、可達性或無障礙保證。若商用印刷，請另外核對各來源的署名規定。

## 接入其他供應商

路由入口為 `host/app.py` 的 App.route。新增服務可依 `host/providers.py` 的 Geoapify 介面，在伺服器接收兩至三個經緯度點並回傳 direct、legs、provider、gaps。座標以 [經度, 緯度] 排列，m 是公尺，s 是秒，p 是逐點折線，ticks 是轉折或路口的陣列索引。更換服務需同步更新選擇設定、前端來源標示、授權、額度和回歸測試。P0.2 內建 local 與 Geoapify。
