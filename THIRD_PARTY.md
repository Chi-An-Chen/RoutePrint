# Routeprint 的授權與資料來源

[MIT 授權](LICENSE)適用於 Routeprint 的原創程式碼。散布原始碼或包含程式的網頁時，請保留著作權與授權聲明。各圖資、影像和第三方元件依各自條款提供。下列地圖來源也適用於使用相關圖層的範例截圖。

## 地理資料

- © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)。街區、路線、鐵道路形、臺灣向量底圖及街廓等衍生資料庫依 [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 釋出。見 [OSMF 署名指引](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines)。對外分享地圖或影片時請保留可讀的來源署名。公開使用衍生資料庫產生的作品時，也請提供對應版本的機器可讀資料或完整轉換方法。
- [台北街區與預先計算的路線](src/data/README.md)、[臺灣向量圖、街廓與鐵道路形](src/timeline/data/README.md)均隨程式提供。離線海報在「設定 → 關於 Routeprint → 資料與授權」、Timeline 在「使用說明」提供同版 OSM 衍生資料下載，下載內容不包含使用者行程。
- 自架版從公開來源重建[臺北市 OSM 路網與地標](repro/CITY.md)。主機提供 `/api/osm.sqlite`、`/api/search.sqlite` 和 `/api/sources`。重新建置後請保留對應資料及來源。
- 市府及捷運開放資料依[政府資料開放授權條款第 1 版](https://data.gov.tw/license)釋出。原提供機關、釋出名稱、版本與顯名聲明見[臺北市地點與行政區界](repro/CIVIC.md)。這些原始資料與城市資料庫未打包進本 Git 儲存庫。
- Made with [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/)。[全球向量底圖](repro/WORLD.md)採用公有領域資料。
- EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 & 2017). 使用 [2016 年版本](https://cloudless.eox.at/license-non-commercial)的四幅固定範圍影像，適用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。程式會裁切、調色、柔化接縫，並疊加向量圖層與行程。這些影像是應用程式底圖素材。請保留來源與修改說明，並參閱 [EOX FAQ](https://cloudless.eox.at/documentation/faq) 對獨立散布原始圖磚資料集的限制。其他年度的條款可能不同。詳見[影像版本和範圍](repro/SATELLITE.md)。

## 程式與字型

- React、React DOM、Scheduler 採 MIT，© Meta Platforms, Inc. and affiliates。建置時使用 Vite 與 Rolldown。相應程式與執行期輔助程式的授權文字和版本見建置產物的授權面板與 [package-lock.json](package-lock.json)。
- Manrope，Copyright 2018 The Manrope Project Authors。IBM Plex Mono，Copyright © 2017 IBM Corp.，保留字型名稱 Plex。兩者依 [SIL Open Font License 1.1](https://openfontlicense.org/open-font-license-official-text/) 提供，字型及聲明隨單檔網頁內嵌。中文由裝置的系統字型顯示。
- 套件管理器安裝的開發、測試和資料處理工具保有各自授權。自架版可選用 [Geoapify](https://www.geoapify.com/terms-and-conditions/) 路由服務，由架站者提供自己的金鑰。若使用其路線，請保留畫面和作品中的署名。Google Maps 連結會開啟外部服務重新規劃路線。

## 個人資料

範例採公開鐵道路形與虛構日期、時間及停留紀錄。匯入的時間軸由瀏覽器在本機處理。使用者保有自己的資料，請勿把真實行程、帶有位置資訊的截圖、影片或服務金鑰提交至儲存庫。
