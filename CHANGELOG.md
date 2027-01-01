# CHANGELOG
## v1.3.1
- Update `@tak-ps/node-cot` to 14.69.0 and `@tak-ps/etl` to 11.6.0. Flood icons keep their `uid:path.png` form, so the CoT icon path is unchanged
- Update `tsx` to 4.23.18 and `typescript-eslint` to 8.79.0, raise the ranges in `package.json` to match, and refresh the lockfile so `minimatch` resolves to 11.0.31. `npm audit` and `npm audit --production` report 0 vulnerabilities. `typescript` stays on 6.0.3, as `typescript-eslint` still requires below 6.1.0 (7.1.2 is available)
- Use Node.js 26 in the Dockerfile base image (`public.ecr.aws/lambda/nodejs:26`) and in the lint and deploy workflows, as in the other ETLs
- Update the licence notice in the README
- Update `@tak-ps/node-cot` to 14.72.0 and the other dependencies within their ranges. `npm audit` reports 0 vulnerabilities
## v1.3.0
- Add the forecast to each gauge point as a structured `<floodhub version="1">` detail element, next to the remarks. It holds the gauge (ID, source, quality, level, the level Flood Hub reports, trend, unit, issue time, whether an inundation map exists), the three thresholds and one `period` per forecast period (start and end in UTC, value, the level it reaches, and for a period that is not over its lead time in days and confidence). It is meant for the Flood tab of the CloudTAK plugin [cloudtak-plugin-floodhub](https://github.com/TAK-NZ/cloudtak-plugin-floodhub), which draws the chart, and the remarks stay as they are for ATAK and iTAK. ATAK ignores a detail element it does not know. The element is submitted as `properties.extensions.floodhub`, which needs a CloudTAK that carries it (the TAK-NZ fork, `floodhub` in `EXTENSION_ELEMENTS`). A fork build that does not list `floodhub` drops the element, and the markers are as they were. The element is about 1.3 KB per gauge
- A period that is over has no lead time or confidence in the element, as its row in the remarks has none. The lead time of a period that began before the forecast was issued would otherwise read as "+0d, High"
- The element is described in the README of the plugin. Raise `FLOODHUB_ELEMENT_VERSION` when an attribute changes meaning or goes away, and the plugin then says it cannot read the element instead of showing something wrong
- Add tests for the element (`test/element.test.ts`), using the fixture captured from the live API
- Update dependencies: `@tak-ps/node-cot` 14.65.0 and `eslint` 10.17.0, and raise the ranges in `package.json` to match. `npm audit` reports 0 vulnerabilities. `typescript` stays on 6.0.3, as `typescript-eslint` still requires below 6.1.0 (7.0.2 is available)
## v1.2.1
- Submit features with the `default` Output schema, so CloudTAK styles them with the layer's Mappings instead of the legacy Styles. Without a `schema`, `@tak-ps/etl` posts to the legacy `/layer/<id>/cot` endpoint, which only applies the layer's Styles and ignores its Mappings. The task publishes a single unnamed Output schema, which `@tak-ps/etl` exposes as `default`
- **Action required:** a layer that styled this ETL with the legacy Styles needs equivalent Mappings (schema `default`, destination `CoreFeature`) before it upgrades. Features without a matching Mapping are still delivered as CoT, but unstyled. The legacy Styles queries on `leadTimeTier` also stopped matching in v1.2.0, which renamed the tiers (`Outlook` and `Watch` are now `Low` and `Medium`)
- Add tests that the submission carries the schema and that the task publishes it (`test/schema.test.ts`)

## v1.2.0
- Gauge remarks show local time before UTC (`Time (Local)`, then `Time (UTC)`). This also applies to the flash flood and significant event remarks
- Forecast rows now give the local time they start, with the day and zone (`Thu 10/12 13:00 NZDT`), instead of a bare date marked `local`. Google's forecast periods are 24 hours long and start at 00:00 UTC, so in New Zealand a "day" starts at 12:00 or 13:00 local time, which the old date hid. The remarks say that each value covers the 24 hours from the time shown
- Forecast periods that have already ended stay in the table, tagged `(past)`. A line `◄── now: <local time> ──►` follows the period in progress (or sits between periods, or at the end, when none is in progress)
- Rename the lead-time confidence tiers from Warning / Watch / Outlook to High / Medium / Low confidence. "Warning" was also Google's name for the lowest gauge threshold, and read like a flood warning level. The callsign tag is now `[High confidence]`, and the `leadTimeTier` metadata value changes accordingly
- Count lead time in local calendar days after the issue date, and describe the peak in the confidence line: `Peak: 940.4 m³/s in the 24 h from Sat 12/12 13:00 NZDT (+2d, High confidence)` replaces `Confidence: Warning (+2d lead time)`. Measured against the live API, `forecastTimeRange.start` is the period holding the peak, which is what the old "lead time" was measuring
- Name the thresholds after the severity they trigger: `Above normal`, `Severe` and `Extreme`, instead of Google's `Warning`, `Danger` and `Extreme`. Google does not document how thresholds and severities relate. Checked against the live API for 130 elevated and 200 unelevated NZ gauges, `warningLevel` / `dangerLevel` / `extremeDangerLevel` map to ABOVE_NORMAL / SEVERE / EXTREME in every case
- Never show a severity that only a finished forecast period supports. Measured against the live API, Google's severity is the highest value across every period of the issuance, including ones that have ended (it is not derived from `forecastTimeRange`). Google's severity is kept, but when it is higher than the highest value still ahead, and the forecast table comes from the issuance the status was derived from, the marker (colour, callsign, `HIDE_NORMAL`) uses the lower value and the remarks add `Flood Hub status: <severity>`. Nothing changed for any of the 130 elevated NZ gauges when this was checked, because the ended period was never the peak
- Gauge markers now expire at the end of the last forecast period that has not ended, and never in the past. Before, `stale` was the end of Google's `forecastTimeRange`, which could already be over
- Treat `extremeDangerLevel` as optional, as Google documents it ("not always present"). A gauge without it no longer breaks the remarks (`.toFixed` on undefined) or its cached model, never reaches EXTREME and has no Extreme threshold line. No NZ gauge lacked it when checked
- Add a `googleSeverity` field to the gauge metadata and the output schema
- Gauge points use the 20 digit symbol code `13034000001702020000` as their type, instead of `a-f-X-i-m-f`. CloudTAK converts it to the CoT type and keeps the code as the marker's `milicon`. Polygons and their icon points keep `a-f-X-i-m-f`, which the hidden polygon marker relies on
- Add tests for the forecast period phases, the severity rule, the remarks format and the lead time (`test/forecast.test.ts`, using a fixture captured from the live API)
- Update dependencies: `@tak-ps/etl` 11.4.1, `@tak-ps/node-cot` 14.63.0, `eslint` 10.16.0 and `typescript-eslint` 8.75.0, and raise the ranges in `package.json` to match. `npm audit` reports 0 vulnerabilities. `typescript` stays on 6.0.3, as `typescript-eslint` still requires below 6.1.0 (7.0.2 is available)
## v1.1.3
- Update `@tak-ps/etl` to `^11.4.0`. CloudTAK v14 requires ETLs to be on ETL-Base v11 or higher. v11 publishes Output schemas as named schemas, so this task needed no change for that, and the release also works with CloudTAK v13
- Update the other dependencies within their existing ranges, which clears the `npm audit --production` findings that the deploy workflow checks
## v1.1.2

- Flood polygons (inundation, basin, flash flood and significant event) now expire. CloudTAK (`@tak-ps/node-cot` >= 14.58.0) converts a Polygon with a marker `type` (`a-f-X-i-m-f`) into a marker CoT with a `<shape><polyline>`, so ATAK removes the polygon together with the marker at `stale`. A `u-d-f` drawing never expires in ATAK. This already happens on CloudTAK >= 14.58.0; this release handles its side effects
- Polygons now set `stale`. None did, so node-cot's 20 second default applied, and the polygons would now vanish almost immediately instead of persisting as drawings. Inundation and basin polygons use the gauge forecast end, flash flood polygons use the forecast issue time plus the forecast period, and significant event polygons use the minimum end time. A missing or past end time falls back to 24 hours from the run
- The polygon marker is invisible (`marker-color` with `marker-opacity: 0`, written as `<color argb>` with alpha 0), otherwise ATAK draws an unknown-type "?" on it. It must not carry an `icon`: a valid `usericon` makes ATAK move the marker to another map group, which deletes the polygon it owns
- Flash flood and significant event polygons get a separate `<id>-center` icon point (flood icon in the polygon colour, with the same remarks and metadata), because their marker is no longer tappable and they have no gauge point to select. Inundation and basin polygons rely on their gauge point
- Add tests for the stale rules, centroid, icon point and the conversion of the polygon marker through `CoTParser.from_geojson` (adds `@tak-ps/node-cot` as a devDependency)
- `npm audit` reports 0 vulnerabilities

## v1.1.1

- Prepare for Google Flood Hub's semi-distributed riverine model (expected late November 2026), which renames gauges from `hybas_<id>` to `subhybas_<id>`, may move gauges between low and high confidence, and only provides data for the new gauges from the launch date. The ETL treats gauge IDs as opaque, so it follows the rename without configuration, but the CoT UIDs (`floodhub-<gaugeId>`) change with it
- Refresh the gauge cache early when more than 25% of the current flood status gauges have no cached model, at most once an hour. Thresholds are cached per gauge ID, so after the rename the Thresholds and Forecast sections of the remarks would otherwise be empty for up to `GAUGE_REFRESH_HOURS` (24 h by default). Behaviour is unchanged while the gauge IDs match the cache
- Document the model change in the README and make the `gaugeId` output schema description mention both ID formats
- Update dependencies within their ranges: `@tak-ps/etl` 10.26.0, `eslint` 10.14.0 and `typescript-eslint` 8.72.1, and raise the ranges in `package.json` to match. `npm audit` reports 0 vulnerabilities (17 before: 3 high in `undici`, fixed by the update, and 14 moderate caused by `minimatch` in the lint toolchain, GHSA-g3hv-75wg-m249, fixed by the override below)
- Replace the `fast-xml-parser` override with a `minimatch` override (`^11.0.1`), the first patched version. `eslint`, `typescript-eslint` and `@tak-ps/etl` depend on `minimatch` 10.x or earlier 11.x, so the override can go once they require a patched release. `fast-xml-parser` is no longer in the dependency tree
- Not updated: `@tak-ps/etl` 11.0.0, which changes the published output schema format and is meant for CloudTAK v14, and `typescript` 7.0.2, which `typescript-eslint` does not support yet (it requires below 6.1.0)

## v1.1.0

- Add a `capabilities.json` manifest so CloudTAK can read the task's requirements from the image (TAK-NZ/CloudTAK#165). It declares a single required permission, `feature:submit` (the only CloudTAK API the task uses is `submit()`), 1024 MB memory / 120 s timeout, and a default `rate(2 minutes)` schedule. It is validated against `StaticCapabilitiesSchema` from `@tak-ps/etl`, and a test guards it in CI
- Build and push the image with `docker buildx` in the demo and production deploy jobs, embedding `capabilities.json` as the `com.cloudtak.capabilities` OCI annotation, with `docker/setup-buildx-action@v3` providing the `docker-container` builder the annotation needs. The annotation was checked locally against a throwaway registry; it has not been checked in the demo environment
- Deliberately NOT adopting the `cloudtak-etl` CLI from `@tak-ps/etl` for the build and push: its `bin/build.ts` hardcodes the destination ECR repository as `tak-vpc-<Environment>-cloudtak-tasks`, which does not match the `<stackname>-etltasks` repository used by TAK.NZ base-infra. The existing lookup of the repository through the `EcrEtlTasksRepoArn` CloudFormation export is kept unchanged
- Add a basic test suite (`npm test`, `node:test` run through `tsx`) covering the task's static config, input and output schemas and the manifest; the `lint` script now also covers `test/`
- Use `Task.init()` for the local and Lambda entry points. No change in Lambda behaviour, `ETL_TOKEN` is always provided there
- Require Node 24 (`engines` `>= 24`), and use Node 24 in the deploy workflow, matching the Lambda base image and lint workflow
- Update dependencies within their existing ranges: `@tak-ps/etl` 10.22.2, `eslint` 10.12.0, `typescript-eslint` 8.71.1 and `tsx` 4.23.15. `npm audit` now reports 0 vulnerabilities (7 before). `typescript` stays on 6.0.3 as `typescript-eslint` still limits supported versions to below 6.1.0
- Add a `.dockerignore` so `.git`, `.github`, `node_modules`, `dist`, `test`, `docs`, `.agents`, `.env*` and markdown files are kept out of the image build context. `capabilities.json`, `task.ts`, `package*.json` and `tsconfig.json` stay in the context
- Make `EphemeralState` a type alias instead of an interface so it satisfies the `Record<string, unknown>` parameter of `setEphemeral()` in `@tak-ps/etl` 10.22. Type-only change, no runtime difference
- Update GitHub Actions to releases that run on Node.js 24, clearing the Node.js 20 deprecation warnings: `actions/checkout` v7, `actions/setup-node` v7, `aws-actions/configure-aws-credentials` v6 and `docker/setup-buildx-action` v4. `aws-actions/amazon-ecr-login` v2 already runs on Node.js 24. Not yet run in CI on these versions
- Pin the workflow runners to `ubuntu-24.04` instead of `ubuntu-latest`, so the `ubuntu-latest` migration to Ubuntu 26 (starting October 19, 2026) does not change the build environment unannounced

## v1.0.8

- Fix gauge features mixing data from two different forecast issuances. `floodStatus` and `queryGaugeForecasts` advance independently, so pairing the status severity with whichever forecast issuance was newest could render an EXTREME headline above a forecast table whose peak sat below the warning threshold — after Google had revised that day's forecast downward. The forecast issuance is now selected by nearest `issuedTime` to the status, so severity, confidence tier and the forecast table all describe the same forecast run
- Add a note in remarks when the forecast table comes from a different issuance than the severity, for the small number of cases where the API does not return the exact issuance the status was derived from (3 of 215 elevated NZ gauges when measured)
- Fix `Thresholds`/`Forecast` remarks always labelling values as `m³/s`, regardless of the gauge model's actual `gaugeValueUnit`. Some gauges (e.g. those using agency-set water levels in India/Bangladesh/Brazil) report in meters, not discharge — the unit label is now derived from the API response

## v1.0.6

- Expose forecast confidence tiering in metadata: `leadTimeDays` and `leadTimeTier` (Warning/Watch/Outlook) are now available on gauge and basin features, and added to the output schema
- Show the headline severity's confidence tier in remarks (`Confidence: Watch (+4d lead time)`) and tag it in the gauge callsign (e.g. `[Watch]`)
- **Breaking:** simplify confidence handling to rely solely on lead-time tiering, which directly reflects Google's published model-skill data. Removes the multi-issuance confirmation mechanism added in v1.0.4/v1.0.5 — the `MIN_CONFIRMING_ISSUANCES` and `INCLUDE_PRELIMINARY_EVENTS` environment variables, the `confirmed` and `preliminary` metadata/schema fields, and the `(preliminary)` callsign/remarks labels and reduced polygon opacity. It duplicated what lead-time tiering already conveys, and had the least forecast history to work with at exactly the short lead times where alerts matter most
- Forecast fetching now retains only the latest issuance per gauge rather than all issuances in a 7-day window, reducing per-run memory use

## v1.0.5

- Add `INCLUDE_PRELIMINARY_EVENTS` environment variable (default `true`) to optionally suppress gauges/basin polygons whose elevated severity is still preliminary (not yet confirmed across `MIN_CONFIRMING_ISSUANCES` forecast issuances)
- Add `preliminary` field to the output schema and gauge/basin metadata, alongside the existing `confirmed` field
- Expand the `INCLUDE_SIGNIFICANT_EVENTS` description to explain what a significant event is and what the flag controls
- Checked all dependencies against latest available versions; already up to date (`typescript` remains pinned at 6.0.3 pending `typescript-eslint` TypeScript 7 support)

## v1.0.4

- Forecast confidence tiering: classify forecast days into Warning (0-2d), Watch (3-5d), and Outlook (6+d) lead-time tiers reflecting decreasing forecast skill at longer horizons
- Confirm elevated severity by checking agreement across multiple daily forecast issuances instead of a single forecast run, reducing false alerts from volatile long-lead-time spikes ("crying wolf")
- Mark unconfirmed/preliminary severity distinctly in callsign, remarks, and polygon fill opacity
- Render lower-confidence (non-quality-verified) gauges with reduced marker opacity to visually distinguish them on the map
- Cross-reference gauges already covered by a Significant Flood Event in remarks/callsign
- Surface predicted change bounds (`forecastChange.valueChange`) in remarks when available
- Normalize all surfaced timestamps: `metadata` now exposes separate `*UTC` (raw ISO 8601) and `*Local` (human-formatted, DST-aware) fields
- Add configurable `TIMEZONE` environment variable (IANA name, default `Pacific/Auckland`) for local time display in remarks/metadata, replacing the previous hardcoded NZ timezone
- Update dependencies to latest compatible versions

## v1.0.0

- Initial release
- River gauge monitoring with colour-coded severity icons
- 8-day forecast details for elevated gauges
- Flash flood event polygons
- Significant event polygons
- Gauge discovery with ephemeral caching
- Inundation map support (when available)
- Configurable region, quality filter, and forecast threshold
