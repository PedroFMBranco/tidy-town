# Tidy town

Pick any square kilometre on Earth. Every mapped building in it lifts off the map, turns to sit square and lands in rows, biggest first.

**[Open the app](https://tidy-town.coldlabs.app/)**

![Barcelona on the map and then in rows](images/barcelona.png)

The idea is [Armelle Caron's](https://www.armellecaron.fr/works/les-villes-rangees/). In her prints *Les villes rangées*, the blocks of a city are taken off the map and put in rows. This does it with buildings, for any place, and shows the move.

## What you can do

- **Pick a place.** Search 237,000 towns by name, use your location, type a latitude and longitude, or move the map under the square and press **Tidy this square**.
- **Sort it.** By size, by shape (square to long and thin) or by direction (the way each building faces on the map).
- **Read it.** Point at a building, or tap it, to see its name, its size and what the map says it is.
- **Keep it.** Save a 3200 x 4000 PNG, or copy a link that opens the same square in the same order.

![The app in three sizes](images/app.png)

## How it works

There is no server. The page is static files, and the browser does the rest.

1. Buildings come from [Overture Maps](https://overturemaps.org/), which joins OpenStreetMap with other sources. Overture publishes them as one large [PMTiles](https://docs.protomaps.com/pmtiles/) file. The page works out which tiles touch the square and reads only those, 0.2 to 3 MB in the places tried.
2. A building on the edge of a tile is cut in two. Every building has an id, so the page joins the pieces, and follows long ones into the next tiles.
3. Each building is turned so that its smallest surrounding rectangle lies flat, and placed in rows. One very long shape, such as an aqueduct, would shrink a whole town, so shapes like that are drawn smaller and the page says so.
4. WebGL draws them. The shapes are cut into triangles once and the graphics card moves them.

| File | What it does |
|---|---|
| `docs/tiles.js` | reads tiles out of the PMTiles file and decodes them |
| `docs/buildings.js` | finds the newest release, collects and joins the buildings |
| `docs/shapes.js` | measures, sorts and places them |
| `docs/draw.js` | draws them, with WebGL or a 2D canvas |
| `docs/poster.js` | draws the PNG |
| `docs/places.js` | the town search |
| `docs/app.js` | the page |

## Run it

```bash
python3 -m http.server -d docs
```

There is nothing to build or install.

## How close the numbers are

The same squares, counted from OpenStreetMap directly (Overpass API, 16 and 17 December 2026) and from Overture's tiles (release 2026-12-16.0). A building counts when any part of it is inside the square.

| Place | OpenStreetMap | Overture | Same building in both | Median area, OSM and Overture |
|---|---|---|---|---|
| Barcelona | 1,183 | 1,187 | 1,158 | 409 and 408 m² |
| Paris | 1,365 | 1,373 | 1,365 | 257 and 257 m² |
| Venice | 1,509 | 1,522 | 1,509 | 208 and 206 m² |
| Tokyo | 4,966 | 5,054 | 4,964 | 58 and 58 m² |
| Porto | 2,772 | 2,785 | 2,759 | 108 and 108 m² |
| Marrakech | 3,462 | 4,623 | 3,457 | 47 and 42 m² |

Most of the extra ones are buildings traced from aerial pictures by Microsoft. Marrakech shows why that matters: OpenStreetMap has gaps there.

## Limits

- It shows what is mapped. In some places that is every shed, in others it is little. The page says how many shapes were traced by software.
- A building is whatever the map calls one. The largest "building" in the Barcelona example is a whole city block, drawn as one shape.
- The tiles round positions to about half a metre, so areas are shown as "about".
- The rows are scaled to fit the screen. You can compare buildings within a place, not between places.

## Scripts

`scripts/cities.mjs` saves the example places, `scripts/places.py` builds the town list from GeoNames, and `scripts/record.mjs` records `scripts/video.html` as an mp4.

## Privacy

The town search runs inside the page: the first two letters fetch a list of names from this site, and the rest never leaves your browser. Your browser asks OpenFreeMap for the map, and overturemaps.org and Overture's public files on Amazon S3 for the buildings, so both can see the area and your IP address. A location from your device is rounded to about 100 m first. On the live site, Cloudflare Web Analytics counts visits. It gets your IP address, the kind of browser and how fast the page loaded, but not the place you picked. No cookies and no storage.

## Credit and licences

The code is [MIT](LICENSE). If you share a picture, keep its credit line or put the credit next to it.

| What | Source | Licence |
|---|---|---|
| Buildings | © OpenStreetMap contributors, Overture Maps Foundation and [its sources](https://docs.overturemaps.org/attribution/#buildings), which include Esri Community Maps, Microsoft, Google and Shi et al. | [ODbL](https://opendatacommons.org/licenses/odbl/1-0/) |
| Example places in `docs/data/cities` | Extracts of the same data | ODbL |
| Map | [OpenFreeMap](https://openfreemap.org/), © OpenMapTiles, data from OpenStreetMap | ODbL |
| Town names in `docs/data/places` | [GeoNames](https://www.geonames.org/) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Map library | [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js), in `docs/vendor` | BSD-3-Clause |
| Triangles | [earcut](https://github.com/mapbox/earcut), in `docs/vendor` | ISC |

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).
