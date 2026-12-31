# Routeprint

**English** · [繁體中文](README.zh-TW.md)

*Turn places into keepsakes.*

Make a poster from a walk through Taipei. Replay a journey on a map or turn a month of travel into a circular print. Try both modes without an account or an API key.

| Try it in your browser | What you can do |
| --- | --- |
| [Make a walking poster](https://chi-an-chen.github.io/Routeprint-public/?lang=en) | Pick from six Taipei locations, compare a detour with the direct walk, and save a PNG. |
| [Replay a journey](https://chi-an-chen.github.io/Routeprint-public/timeline/?lang=en) | Follow four fictional rail trips or open your own Google Maps Timeline export. Save a frame or a 30-second recap. |
| [Make monthly prints](https://chi-an-chen.github.io/Routeprint-public/timeline/?lang=en#prints) | See where you stopped and how long you stayed, month by month. |

GitHub Pages serves the static apps. The poster uses precomputed routes. [Self-host the Taipei edition](#self-host-the-taipei-edition) to search the whole city, drop pins and calculate new walks.

## Taipei walking posters · P0.2

From Zhongshan Station to Shuanglian Station, the direct walk is about **591 m**. A detour to the entrance of Lane 41 on Chifeng Street brings it to **702 m**. The bold line traces your walk and the dashed line shows the direct route.

[![Routeprint’s Taipei poster editor with route, style and ink controls](docs/pages-poster.png)](https://chi-an-chen.github.io/Routeprint-public/?lang=en)

1. Choose **From** and **To** or swap them. Change **Via** to try another stop. Remove it with **×** to walk directly.
2. Choose a style. **Geometry** marks the start, stop and finish with a circle, triangle and square. **Contour** frames the neighborhood in a circle. **Rhythm** marks intersections with light ticks. On a phone, open the **Poster** tab.
3. Hold the poster or tap **Peek** to see nearby streets temporarily. To print street names, select **Full** under **Map detail** or enable **Road names** in **Edit layers**. Add a **Caption** and check the preview at actual size.
4. Download a **1080 × 1350 PNG**, copy it, or share the poster and a directions link. Clipboard and sharing options depend on your browser. **Open in Google Maps** sends the start, destination and optional stop to Google Maps, which calculates its own route. It may differ from the poster.

<details>
<summary>Map detail, ink and display preferences</summary>

![The same geometric walk with four levels of map detail](docs/backgrounds.png)

| Detail | What appears on paper |
| --- | --- |
| Bare | The route and its symbols, with place names hidden |
| Streets | Streets and the selected places |
| Blocks | Streets, places, buildings, parks and water |
| Full | Blocks plus road names where labels fit |

Each style remembers its layers for the session. For a line drawing, choose **Geometry → Bare** and turn off **Poster text**. Map credits stay visible. Bare simplifies turns and marks intersections with dots. Adding street or terrain layers restores the route’s geographic shape. Distance and time always come from the underlying route.

Pick Cobalt, Carbon, Vermilion or Forest, or use the pen swatch for a custom color. The picker accepts three- or six-digit hex values. Geometry and Contour switch to dark paper if the ink’s contrast against warm white drops below 3∶1. Rhythm uses the ink as the background and adjusts the lettering and line for contrast.

Use the toolbar to switch languages or change the default dark theme. The poster keeps its local Taipei lettering. The editor saves these preferences, custom ink and animation settings in your browser when available. Resetting restores Cobalt but keeps your custom swatch. Reloading clears the caption.

</details>

## Timeline · P0.3

Choose **Play sample** to follow four fictional journeys along real railway lines. With Reduce Motion enabled, **View sample** opens the final frame and you can start playback manually. To use your own records, export your Timeline from [iPhone or iPad](https://support.google.com/maps/answer/6258979?co=GENIE.Platform%3DiOS&hl=en) or [Android](https://support.google.com/maps/answer/6258979?co=GENIE.Platform%3DAndroid&hl=en), then choose or drop the JSON file. If a replacement file fails validation, the current work and date range stay in place.

[![The Timeline sample with a map of a railway journey in Taiwan](docs/pages-timeline.png)](https://chi-an-chen.github.io/Routeprint-public/timeline/?lang=en)

[30-second recap](docs/timeline-recap.png) · [Map playback](docs/timeline-map.png) · [Mobile preview](docs/timeline-mobile.png) · [Date picker](docs/timeline-dates.png) · [Monthly prints](docs/timeline.png)

### Replay the map

- **Chronological** follows recorded positions in order. The camera pulls back between regions. The light connects only nearby samples with reliable timing in the same movement or sampling window. Gaps stay open. The app does not match tracks to roads.
- **30s recap** picks up to six scenes based on dates, distance, geography and sample density. It plays them in order and holds the final overview for 2.5 seconds. Sparse records may yield a single scene.
- **Play** defaults to **All dates**. Select one day, the **Longest sampled track**, or a custom range. **Apply** includes both dates in the file’s local time. Previous and next move by month, recorded day or recap scene, depending on the mode.
- **Full** combines tinted historical satellite imagery with streets. **Outline** emphasizes coasts, rivers and main roads. **Blocks** colors adjacent street blocks in Taiwan. Labels describe nearby areas and cannot confirm a visit. Detail is coarser outside Taiwan.
- On phones, tap the date or map style below the artwork to change it. **Expand** opens a larger preview where you can scrub and zoom. Close it with the close button or Escape.

Preview at 0.5×, 1×, 1.5× or 2×. **Save frame** captures the current map. Video export uses the applied dates, selected map style and original playback speed. A recap targets 30 seconds. Browsers that record the canvas in real time may vary slightly.

### Read the monthly prints

Read clockwise from the top. Longer ticks mark days with more samples. Fine arcs connect dates to stops. Larger red rings mean longer stays. Blue dots mark positions. Short dark lines connect nearby samples from the same movement up to five minutes apart.

Switch between **Map** and **Prints** without importing again. Each month is north-up and scaled independently. Prints use the entire file, up to 15 months per page. Returning to the map restores the chosen range, recap mode and playback position. Append `#prints` to the Timeline URL to start with prints.

Save the current page as a PNG or export the silent animation as MP4 or WebM, depending on browser support. Keep the tab active during video export.

### What stays on your device

Opening the public site downloads the app and static assets from GitHub. A worker in your browser reads the selected Timeline file. Routeprint does not upload the file or save its records to site storage. The map uses coordinates rounded to four decimal places. **Clear** or leave the page to release the imported records. Files you downloaded remain on your device.

**Review exports before sharing.** Maps can reveal places, dates, times and travel patterns. Monthly prints hide place names, but their shapes can still give away locations. Keep personal exports outside this repository.

Timeline accepts arrays with `visit`, `activity` and `timelinePath` entries and some `semanticSegments` exports. Formats vary by device. Limits are 96 MiB and 600 months. Months with more than 4,000 points are sampled more sparsely and drawn without connecting strokes.

## Build the offline apps

Use Node.js 24 or later and npm. The first install needs an internet connection. Both apps include their fonts and sample data, and Timeline embeds its maps.

```sh
git clone https://github.com/Chi-An-Chen/Routeprint-public.git
cd Routeprint-public
npm ci
npm run build
npm run build:timeline
```

Open `dist/index.html` for the six-place poster or `dist/timeline/index.html` for Timeline. Each HTML file works on its own, offline. External links such as Google Maps still need a connection. If you only want Timeline, skip `npm run build`. When building both, build Timeline last because `npm run build` replaces `dist/`.

## Self-host the Taipei edition

[Self-hosting and Geoapify guide](SELF_HOST.md) · [Desktop editor](docs/desktop.png) · [Place search](docs/taipei-search.png) · [Map picker](docs/taipei-map.png) · [Mobile editor](docs/mobile.png)

To calculate new walks across Taipei’s 12 districts, install Python 3.12 with SQLite R*Tree, venv and pip, plus curl. Allow about 2 GB of disk space. From the cloned repository, run these commands. The first data build downloads about 470 MB from public sources.

```sh
npm ci
npm run build
npm run data
npm start
```

Open [Routeprint on localhost](http://127.0.0.1:4174/). For Docker, prepare `city/` with `npm run data` first, then run `docker compose up --build`. GitHub’s source ZIP omits the city databases. If you have a separate bundle with `city/`, `host/` and `dist/` already populated, run `python3 -m host.app`.

Search for addresses, landmarks and MRT exits, or pan and zoom the map, drop a pin and name it. Try Sun Yat-Sen Memorial Hall Station → Taipei City Hall → Taipei 101. Replacing a sample endpoint with a new place clears the default Chifeng Street detour. You can add it back.

The host receives search terms, map bounds and selected points. The default walking network runs locally without a key and estimates time at 4.5 km/h. With Geoapify enabled, the server sends coordinates and walking parameters to Geoapify for routing and estimates. Keep the key on the server. See the [hosting guide](SELF_HOST.md) for quotas, fallback behavior and deployment precautions.

The documented snapshot covers 255,363 addresses, 280 MRT exits, 809 parks and other public spaces, and 53,319 OSM landmarks and street locations. Sources can overlap. Coverage changes with each rebuild. Zoom in to see buildings and minor streets. Pins can miss entrances. Routes are illustrative. Verify access, closures, construction and step-free paths on site.

## Development and tests

After `npm ci`, start Vite with `npm run dev` and open the URL it prints. The development server proxies `/api` to `127.0.0.1:4174` when the separate Taipei service is running. To build and check the static GitHub Pages version, use `npm run build:pages` followed by `npm run smoke:pages`. See [publishing the static demo](PAGES.md) for the release steps.

```sh
npm test
python3 repro/check_routes.py src/data/routes.json
npm run build
npm run smoke
npm run build:timeline
npm run smoke:timeline
```

The tests cover 30 directed walks, 120 detour combinations, loops and backtracking, navigation links, Timeline parsing, dates, camera movement and recaps. The [route checks](repro/ROUTES.md) use Python 3.10 or later. With Shapely 2 they can also flag paths that cross buildings. With `city/` ready, run `npm run test:host`. Start `ROUTING_PROVIDER=local npm start` separately before `npm run smoke:city`.

Browser checks use a local Chrome installation and synthetic journeys. They exercise controls, layouts, exports, local preferences and reduced motion. To try WebKit, run `npx playwright-core install webkit`, then `ENGINE=webkit npm run smoke` or `ENGINE=webkit npm run smoke:timeline`. Physical iPhone testing is still useful. Set `CAPTURES=artifacts` to save screenshots or `TEST_MOVIE=1` to test Timeline video downloads.

<details>
<summary>Editor settings and background previews</summary>

[Street animation settings](docs/settings.png)

In **Settings**, adjust the glass backing and animated streets. Both stay outside the exported poster. Street animation starts at 68% intensity, 1× speed and 55% link opacity. Pausing freezes the scene. Zero intensity hides it. Zero link opacity leaves the streets and lights. Speed ranges from 0.25× to 2× in 0.25× steps. **Reset sliders** restores just those three values.

Lights follow street geometry. Links show proximity between simulated lights. The animation uses no live traffic or personal tracks. It pauses in hidden tabs, starts paused with Reduce Motion, and hides with increased contrast.

![Four animated backgrounds in dark and light themes](docs/scenes.png)

Run `npm run demo` or open `dist/demo/index.html` to compare Static, A Drift, B Walk, A+B Grid and C Tide. Use `?bg=ab&theme=light` or `?bg=ab&theme=dark` to compare the default Grid. Other `bg` values are `a`, `b`, `c` and `still`. Preview adjustments last for that session.

Drift takes inspiration from the foreground and background treatment of [NVIDIA Build](https://build.nvidia.com/). Walk follows Taipei streets. Grid combines street motion with the poster’s ink colors and paper texture. Tide draws on the moving lines of [a personal website](https://github.com/Chi-An-Chen/personal-website/blob/180ff845a011736667248d1dcea4c7846ebb0195/public/assets/opening-background.js).

</details>

<details>
<summary>Where the code lives</summary>

| Path | Purpose |
| --- | --- |
| `src/main.tsx`, `src/icons.tsx`, `src/style.css` | Editor, export, sharing and [interface design](DESIGN.md) |
| `src/trip.ts`, `src/detour.ts`, `src/print.ts`, `src/geometry.ts`, `src/layers.ts` | Route comparison, projection, lettering and poster styles |
| `src/CityPicker.tsx`, `src/CityMap.tsx`, `src/city.ts` | Search, map controls and the city API |
| `src/preferences.ts`, `src/i18n.ts`, `src/InkPicker.tsx`, `src/ink.ts` | Preferences, language, custom colors and contrast |
| `src/Motion.tsx`, `src/scenes.ts`, `src/streetTrails.ts`, `src/BackgroundDemo.tsx`, `src/grain.ts` | Animated streets, background studies and paper texture |
| `src/timeline/` | File parsing, dates, camera movement, labels, prints and video |
| `host/`, `repro/`, `src/data/`, `src/timeline/data/` | Taipei service, routing, data preparation and bundled maps |

</details>

## Licenses, data and credits

Routeprint’s original code is available under the [MIT License](LICENSE). Maps, imagery, fonts and other components have separate terms. Keep the applicable credits visible when sharing work. See [third-party notices](THIRD_PARTY.md) for sources, attribution and redistribution requirements.

- © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The derived databases use [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The Taipei sample uses the 2026-12-31 snapshot. Get [map.json](src/data/map.json) and [routes.json](src/data/routes.json) or use **Settings → About Routeprint → Data and licenses**. See the [street map](repro/MAP_DATA.md), [walking routes](repro/ROUTES.md), [city network](repro/CITY.md) and [Taiwan atlas](repro/ATLAS.md) build notes. Timeline’s **Help** also offers a copy of the derived map data.
- Taipei city and MRT records follow the [Open Government Data License](https://data.gov.tw/license). See [agency credits and versions](repro/CIVIC.md).
- Made with Natural Earth. The [world map](repro/WORLD.md) uses public domain data.
- EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 & 2017). The [2016 imagery](repro/SATELLITE.md) is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Routeprint crops and tints the imagery, blends its edges, and overlays streets and tracks.
- Manrope and IBM Plex Mono use the SIL Open Font License. Chinese text uses system fonts. Each standalone app includes font, React and build tool notices. See [locked dependencies](package-lock.json) for versions.

Design references include the road hierarchy in [MapToPoster](https://github.com/originalankur/maptoposter), the symbols and negative space in [Mini Metro+](https://apps.apple.com/tw/app/mini-metro/id1550663539) and the concentric corners in [Apple’s design system](https://developer.apple.com/videos/play/wwdc2025/356/).
