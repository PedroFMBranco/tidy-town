# Contributing

Thanks for helping. This is a small project with one maintainer, so focused changes are the easiest to review.

## Reporting a bug

Open an issue with your browser, your device and what you expected to see. If it is about a place, press **Copy link** and paste the link: it reopens the same square. A link to your own street shows where you live, so pick another place if you can.

If a building is missing or wrong, the fix belongs in [OpenStreetMap](https://www.openstreetmap.org/fixthemap). It reaches this page with a later Overture release.

## Pull requests

1. For anything bigger than a small fix, open an issue first so we can agree on the approach.
2. Run the app with `python3 -m http.server -d docs`. There is nothing to install or build.
3. Keep the pull request to one change. Try it on a wide window and on a phone-sized one.
4. If you change `docs/tiles.js` or `docs/buildings.js`, try Porto (many buildings cross a tile edge) and a place with no buildings, such as `#0,-30,size`.
5. If you change the rows, try Óbidos (one very long shape) and `#47.924,-122.272,size` (one very large building).
6. The movement is written twice: `between()` in `docs/shapes.js` and the shader in `docs/draw.js`. Keep them the same.
7. Write each commit subject as `type(scope): summary`, for example `fix: keep the count after a resize`.

By contributing, you agree that your work is released under this repository's license (MIT, see [LICENSE](LICENSE)).
