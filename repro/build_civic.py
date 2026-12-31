"""Build Taipei civic locations and district outlines. See CIVIC.md for licences."""
import argparse
from collections import Counter
import csv
import hashlib
import io
import json
import math
from pathlib import Path
import re
import sqlite3
import subprocess
import tempfile
import unicodedata
import zipfile

from pyproj import CRS, Transformer
import shapefile
from shapely import Polygon, MultiPolygon, Point, prepare, intersects_xy

ROOT = Path(__file__).resolve().parents[1]
SOURCES = {
    'districts.zip': 'https://data.taipei/api/dataset/1601ef3a-c253-4988-b047-943d9e786143/resource/d8b7eb29-136f-49fc-b14b-3489d3656122/download',
    'parks.json': 'https://parks.gov.taipei/parks/api/',
    'addresses.csv': 'https://data.taipei/api/frontstage/tpeod/dataset/resource.download?rid=ce76ca0c-7f94-4935-ab47-1d2a41ca2abb',
    'exits.csv': 'https://data.taipei/api/frontstage/tpeod/dataset/resource.download?rid=307a7f61-e302-4108-a817-877ccbfca7c1',
}
TM2 = Transformer.from_crs(3826, 4326, always_xy=True)


def download(cache, refresh):
    cache.mkdir(parents=True, exist_ok=True)
    for name, url in SOURCES.items():
        path = cache / name
        if refresh or not path.is_file():
            print('Download', name, flush=True)
            temp = path.with_suffix('.part')
            subprocess.run(['curl', '--fail', '--silent', '--show-error', '--location',
                            '--proto', '=https', '--retry', '2', '--max-time', '600',
                            '--output', str(temp), url], check=True)
            temp.replace(path)
        sha = hashlib.sha256()
        with path.open('rb') as f:
            for chunk in iter(lambda: f.read(1024 * 1024), b''):
                sha.update(chunk)
        print(name, sha.hexdigest(), flush=True)


def coordinates(x, y):
    return round(x, 7), round(y, 7)


def load_districts(path):
    with zipfile.ZipFile(path) as z:
        def read(suffix):
            return z.read(next(name for name in z.namelist() if name.endswith(suffix)))

        if CRS.from_wkt(read('.prj').decode()).to_epsg() != 3826:
            raise ValueError('Expected Taipei TWD97 / TM2 zone 121')
        reader = shapefile.Reader(
            shp=io.BytesIO(read('.shp')), dbf=io.BytesIO(read('.dbf')),
            shx=io.BytesIO(read('.shx')), encoding=read('.cpg').decode().strip())
        districts, codes, shapes = {}, {}, {}
        for feature in reader.iterShapeRecords():
            rec = feature.record
            name = rec['TNAME']
            codes[f'63000{rec["CPID"][-2:]}0'] = name
            geom = feature.shape.__geo_interface__
            polys = [geom['coordinates']] if geom['type'] == 'Polygon' else geom['coordinates']
            if any(len(p) != 1 for p in polys):
                raise ValueError(f'Unexpected interior rings in {name}')
            rings = [[coordinates(x, y) for x, y in TM2.itransform(poly[0])] for poly in polys]
            shape = MultiPolygon([Polygon(ring) for ring in rings])
            expected = tuple(float(rec[k]) for k in ('MIN_X', 'MIN_Y', 'MAX_X', 'MAX_Y'))
            if not shape.is_valid or max(abs(a - b) for a, b in zip(shape.bounds, expected)) > 0.001:
                raise ValueError(f'Invalid projection or geometry in {name}')
            prepare(shape)
            districts[name], shapes[name] = rings, shape
    if len(districts) != 12 or len(codes) != 12:
        raise ValueError('Expected all twelve districts')
    return districts, codes, shapes


def locate(x, y, shapes):
    return next((n for n, shape in shapes.items() if intersects_xy(shape, x, y)), None)


def normal(s):
    return unicodedata.normalize('NFKC', s).strip()


def addresses(path, codes, shapes, stats):
    # The address file has no .prj. Verify the inferred CRS at three independent
    # landmarks and across all districts before publishing a new snapshot.
    controls = {
        '市府路1號': (121.564, 25.038),
        '信義路五段7號': (121.565, 25.033),
        '至善路二段221號': (121.549, 25.101),
    }
    seen = set()
    with path.open(encoding='utf-8-sig', newline='') as f:
        rows = csv.reader(f)
        fields = next(rows)
        if fields[4:] != ['街路段', '地區', '巷', '弄', '號', '橫座標', '縱座標']:
            raise ValueError('Unrecognised address columns')
        for row in rows:
            stats['address_rows'] += 1
            district = codes[row[1]]
            road, area, lane, alley, number, x, y = row[4:]
            # Keep sub-numbers preceding 號, and e.g. 12號之3, but no apartments.
            match = re.match(r'^[^號]+號(?:之\d+)?', normal(number))
            if not (match and (road or area) and x and y):
                stats['address_skipped'] += 1
                continue
            # Some office registrations wrap the actual street in parentheses.
            street = normal(road + area + lane + alley).rsplit('(', 1)[-1]
            name = ''.join((street + match[0]).split())
            key = (district, name)
            if key in seen:
                continue
            lon, lat = coordinates(*TM2.transform(float(x), float(y), errcheck=True))
            if not intersects_xy(shapes[district], lon, lat):
                if not locate(lon, lat, shapes):
                    stats['address_outside_rows'] += 1
                    continue
                # Do not treat a point well outside its own district as a match.
                if shapes[district].distance(Point(lon, lat)) > 0.001:
                    stats['address_mismatch_rows'] += 1
                    continue
                stats['address_border'] += 1
            seen.add(key)
            if name in controls and math.dist((lon, lat), controls[name]) <= 0.003:
                del controls[name]
            yield name, '', '門牌', lon, lat, '', district, 'address'
    if controls or len(seen) < 100_000:
        raise ValueError(f'Verify address projection or source. Missing controls: {list(controls)}')


# Local labels for searching by romanised names. The official CSV is Chinese.
STATIONS = {
    '松山機場': 'Songshan Airport', '中山國中': 'Zhongshan Junior High School',
    '忠孝復興': 'Zhongxiao Fuxing', '大安': 'Daan', '科技大樓': 'Technology Building',
    '六張犁': 'Liuzhangli', '麟光': 'Linguang', '辛亥': 'Xinhai', '萬芳醫院': 'Wanfang Hospital',
    '萬芳社區': 'Wanfang Community', '木柵': 'Muzha', '動物園': 'Taipei Zoo',
    '大直': 'Dazhi', '劍南路': 'Jiannan Road', '西湖': 'Xihu', '港墘': 'Gangqian',
    '文德': 'Wende', '內湖': 'Neihu', '大湖公園': 'Dahu Park', '葫洲': 'Huzhou',
    '東湖': 'Donghu', '南港軟體園區': 'Nangang Software Park',
    '南港展覽館': 'Taipei Nangang Exhibition Center', '景美': 'Jingmei',
    '萬隆': 'Wanlong', '公館': 'Gongguan', '台電大樓': 'Taipower Building',
    '古亭': 'Guting', '中正紀念堂': 'Chiang Kai-Shek Memorial Hall',
    '小南門': 'Xiaonanmen', '台大醫院': 'NTU Hospital', '台北車': 'Taipei Main Station',
    '雙連': 'Shuanglian', '民權西路': 'Minquan West Road', '圓山': 'Yuanshan',
    '劍潭': 'Jiantan', '士林': 'Shilin', '芝山': 'Zhishan', '明德': 'Mingde',
    '石牌': 'Shipai', '唭哩岸': 'Qilian', '奇岩': 'Qiyan', '北投': 'Beitou',
    '新北投': 'Xinbeitou', '復興崗': 'Fuxinggang', '忠義': 'Zhongyi', '關渡': 'Guandu',
    '龍山寺': 'Longshan Temple', '善導寺': 'Shandao Temple', '忠孝新生': 'Zhongxiao Xinsheng',
    '忠孝敦化': 'Zhongxiao Dunhua', '國父紀念館': 'Sun Yat-Sen Memorial Hall',
    '市政府': 'Taipei City Hall', '永春': 'Yongchun', '後山埤': 'Houshanpi',
    '昆陽': 'Kunyang', '南港': 'Nangang', '廣慈/奉天宮': 'Guangci/Fengtian Temple',
    '象山': 'Xiangshan', '台北101/世貿': 'Taipei 101/World Trade Center',
    '信義安和': 'Xinyi Anhe', '大安森林公園': 'Daan Park', '大橋頭': 'Daqiaotou',
    '中山國小': 'Zhongshan Elementary School', '行天宮': 'Xingtian Temple',
    '東門': 'Dongmen', '南京復興': 'Nanjing Fuxing', '中山': 'Zhongshan', '西門': 'Ximen',
    '松江南京': 'Songjiang Nanjing', '北門': 'Beimen', '台北小巨蛋': 'Taipei Arena',
    '南京三民': 'Nanjing Sanmin', '松山': 'Songshan',
}


def exits(path, shapes, stats):
    try:
        contents = path.read_text(encoding='utf-8-sig')
    except UnicodeDecodeError:
        contents = path.read_text(encoding='cp950')
    for rec in csv.DictReader(io.StringIO(contents)):
        lon, lat = coordinates(float(rec['經度']), float(rec['緯度']))
        district = locate(lon, lat, shapes)
        if not district:
            stats['exits_outside'] += 1
            continue
        original = normal(rec['出入口名稱'])
        number = normal(rec['出入口編號'])
        if number == '0':
            number = ''
        station = original.removesuffix(number).removesuffix('出口')
        short = station.removesuffix('站')
        label = number + ('號' if number.isdecimal() else '') + '出口'
        aliases = [original, '捷運' + station, short + label]
        if number:
            aliases += [f'{station}{number}出口', f'{short}出口{number}', f'{short}{number}出口']
        en = STATIONS.get(short.replace('臺', '台'))
        english = f'{en} Exit {number}'.strip() if en else ''
        yield station + label, english, '捷運出口', lon, lat, ' '.join(aliases), district, 'mrt'


def parks(path, shapes, stats):
    with path.open(encoding='utf-8-sig') as f:
        records = json.load(f)
    for rec in records:
        name, district = normal(rec['pm_name']), normal(rec['pm_regions'])
        lon, lat = coordinates(float(rec['pm_Longitude']), float(rec['pm_Latitude']))
        if abs(lat) > 90 and locate(lat, lon, shapes) == district:
            lon, lat = lat, lon
            stats['park_swapped'] += 1
        if not locate(lon, lat, shapes) or district not in shapes or (
                shapes[district].distance(Point(lon, lat)) > 0.001):
            stats['park_skipped'] += 1
            continue
        yield name, (rec.get('pm_name_eng') or '').strip(), '公園', lon, lat, '', district, 'park'


def build(cache, output):
    districts, codes, shapes = load_districts(cache / 'districts.zip')
    stats = Counter()
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output) as scratch:
        db = Path(scratch) / 'civic.sqlite'
        boundaries = Path(scratch) / 'districts.json'
        boundaries.write_text(json.dumps(districts, ensure_ascii=False, separators=(',', ':')),
                              encoding='utf-8')
        con = sqlite3.connect(db)
        try:
            with con:
                con.execute('''CREATE TABLE places (
                    id INTEGER PRIMARY KEY, name TEXT, en TEXT, kind TEXT, lon REAL,
                    lat REAL, aliases TEXT, district TEXT, source TEXT)''')
                for source, rows in [
                    ('mrt', exits(cache / 'exits.csv', shapes, stats)),
                    ('park', parks(cache / 'parks.json', shapes, stats)),
                    ('address', addresses(cache / 'addresses.csv', codes, shapes, stats)),
                ]:
                    count = con.executemany(
                        'INSERT INTO places VALUES (NULL,?,?,?,?,?,?,?,?)', rows).rowcount
                    if count < {'mrt': 150, 'park': 500, 'address': 100_000}[source]:
                        raise ValueError(f'Suspiciously small {source} dataset ({count})')
                    stats[source] = count
        finally:
            con.close()
        db.replace(output / 'civic.sqlite')
        boundaries.replace(output / 'districts.json')
    print(dict(stats))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, default=ROOT / '.cache' / 'civic')
    parser.add_argument('--out', type=Path, default=ROOT / 'city')
    parser.add_argument('--refresh', action='store_true')
    args = parser.parse_args()
    download(args.cache, args.refresh)
    build(args.cache, args.out)
