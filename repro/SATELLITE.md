# 完整底圖的衛星影像

EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 & 2017)

本專案的「完整」使用 [EOxCloudless 2016](https://cloudless.eox.at/license-non-commercial) 底圖，適用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。瀏覽器以 WGS84 取景，套用低飽和墨藍調色，疊加向量道路、地名和個人軌跡。合成影像為歷史資料，與定位日期無關。不可據此判斷當下的地貌、建物或通行狀態。請在輸出作品中保留署名，另見 [EOX 官方常見問題](https://cloudless.eox.at/documentation/faq)。

下表列出 `src/timeline/data/` 供應用程式內嵌的公開 WMS 影像。範圍固定，不取得使用者行程的任何資訊。瀏覽器執行時不呼叫 WMS。各影像以全球、東亞、臺灣、北臺灣順序繪製，較高解析度覆蓋前一層。程式會在高解析度圖幅的邊緣漸變混合，依臺灣海岸線降低海面亮度落差。來源景片和解析度仍有差異。離線版可以直接用專案內的檔案建置。

| 應用程式素材 | WGS84 西、南、東、北 | 像素 |
| --- | --- | --- |
| World.jpg | -180,-90,180,90 | 2048 × 1024 |
| Asia.jpg | 100,10,160,60 | 3072 × 2560 |
| Island.jpg | 119,21.5,122.5,25.5 | 3584 × 4096 |
| North.jpg | 120,24,122,25.5 | 4096 × 3072 |

若需要重建，在以下固定的 WMS 1.1.1 位址後接表中的 `&BBOX=西,南,東,北&WIDTH=寬&HEIGHT=高`，逐次請求並檢查回應為對應大小的 JPEG。依服務公平使用規範限制頻率。其他年份的授權可能不同，請勿直接替換年度圖層。

```text
https://tiles.maps.eox.at/wms?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=s2cloudless&STYLES=&SRS=EPSG:4326&FORMAT=image/jpeg
```

本版以 SHA-256 核對過以下檔案。

```text
795750577af8b98ee9f20a38592033dc5d9cee3800f3e5e550d4d2f55ffa3155  src/timeline/data/Asia.jpg
50d23538c7feb59ef3a03fafa06d865985ee6706249f05515572ef0188cc3e31  src/timeline/data/Island.jpg
dac608312c7aa39d367d6b3e9fc3ef024fed55b3eb882a156a56b54a1b55cbe7  src/timeline/data/North.jpg
5a11b4b097043f84a6e0f9155b89045102445894f9cde8a690553fb52479bc02  src/timeline/data/World.jpg
```
