import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
// task.ts calls Task.init() at module scope which requires an ETL environment,
// so these must be set before the dynamic import below
process.env.ETL_API = process.env.ETL_API || 'http://localhost:5001';
process.env.ETL_LAYER = process.env.ETL_LAYER || '1';
process.env.ETL_TOKEN = process.env.ETL_TOKEN || 'etl.test-token';
const { default: Task, assessGauge, buildTieredForecasts, leadTimeTier, polygonStale, GAUGE_COT_TYPE } = await import('../task.js');
const { CoTParser } = await import('@tak-ps/node-cot');

const TZ = 'Pacific/Auckland';

// Live Flood Hub data for an EXTREME gauge (subhybas_5120838820), captured 2026-12-10 NZDT. The
// matching issuance has 8 daily periods, 00:00 UTC aligned, the first of which had ended at issue time
const fixture = JSON.parse(readFileSync(new URL('./fixtures/gauge-subhybas_5120838820.json', import.meta.url), 'utf8'));
const status = fixture.status;
const model = { ...fixture.thresholds, gaugeValueUnit: fixture.gaugeValueUnit };
const issuances = fixture.issuances;
// 10/12/2026 08:55 NZDT, 2.5 hours after the forecast was issued
const NOW = Date.parse('2026-12-09T19:55:30Z');

async function remarksFor(
    s: typeof status, m: typeof model | undefined, iss: typeof issuances, now: number = NOW
) {
    const task = await Task.init();
    const assessment = assessGauge(s, m, iss, TZ, now);
    // buildGaugeRemarks is private; the tests exercise it directly
    const remarks: string = (task as unknown as { buildGaugeRemarks: (...a: unknown[]) => string })
        .buildGaugeRemarks(s, m, assessment, false, TZ, now);
    return { assessment, remarks, lines: remarks.split('\n') };
}

test('forecast periods are marked past, current or future against now', () => {
    const rows = buildTieredForecasts(issuances[1], model, TZ, NOW);
    assert.equal(rows.length, 8);
    assert.deepEqual(rows.map(r => r.phase), ['past', 'current', 'future', 'future', 'future', 'future', 'future', 'future']);
});

test('severity stays as reported by Flood Hub when it holds for what is still ahead', () => {
    const { severity, googleSeverity, peak } = assessGauge(status, model, issuances, TZ, NOW);
    assert.equal(severity, 'EXTREME');
    assert.equal(googleSeverity, 'EXTREME');
    assert.equal(peak?.forecastStartTime, '2026-12-12T00:00:00Z');
    assert.equal(peak?.value.toFixed(1), '940.4');
});

test('severity is lowered when only a forecast period that has ended supports it', () => {
    const past = issuances[1].forecastRanges[0];
    const raised = {
        ...issuances[1],
        forecastRanges: issuances[1].forecastRanges.map((r: typeof past) =>
            r === past ? { ...r, value: 900 } : { ...r, value: 700 }
        )
    };
    const { severity, googleSeverity, peak } = assessGauge(status, model, [raised], TZ, NOW);
    assert.equal(googleSeverity, 'EXTREME');
    assert.equal(severity, 'ABOVE_NORMAL', 'the highest value ahead, 700, is below the Severe threshold of 739.6');
    assert.equal(peak?.value, 700);
});

test('severity is not lowered using a forecast issuance the status was not derived from', () => {
    const lowered = {
        ...issuances[1],
        issuedTime: '2026-12-09T17:30:00Z',
        forecastRanges: issuances[1].forecastRanges.map((r: { value: number }) => ({ ...r, value: 100 }))
    };
    const { severity } = assessGauge(status, model, [lowered], TZ, NOW);
    assert.equal(severity, 'EXTREME');
});

test('severity is not raised above what Flood Hub reports', () => {
    const { severity } = assessGauge({ ...status, severity: 'ABOVE_NORMAL' }, model, issuances, TZ, NOW);
    assert.equal(severity, 'ABOVE_NORMAL');
});

test('severity falls back to Flood Hub without a model or forecast', () => {
    assert.equal(assessGauge(status, undefined, issuances, TZ, NOW).severity, 'EXTREME');
    const noForecast = assessGauge(status, model, [], TZ, NOW);
    assert.equal(noForecast.severity, 'EXTREME');
    assert.equal(noForecast.rows.length, 0);
    assert.equal(noForecast.staleEnd, status.forecastTimeRange.end);
});

test('stale is the end of the last forecast period and is never in the past', () => {
    const { staleEnd } = assessGauge(status, model, issuances, TZ, NOW);
    assert.equal(staleEnd, '2026-12-16T00:00:00Z');
    assert.equal(polygonStale(staleEnd, NOW), '2026-12-16T00:00:00.000Z');
    // All periods over: the status end time (also over) is replaced by a 24 h fallback
    const later = Date.parse('2027-01-01T00:00:00Z');
    const over = assessGauge({ ...status, forecastTimeRange: { start: '2026-12-12T00:00:00Z', end: '2026-12-13T00:00:00Z' } }, model, issuances, TZ, later);
    assert.equal(over.severity, 'EXTREME', 'with nothing left ahead there is no basis to change it');
    assert.equal(Date.parse(polygonStale(over.staleEnd, later)), later + 24 * 3600000);
});

test('remarks give local time before UTC', async () => {
    const { lines } = await remarksFor(status, model, issuances);
    const local = lines.findIndex(l => l.startsWith('Time (Local):'));
    const utc = lines.findIndex(l => l.startsWith('Time (UTC):'));
    assert.ok(local > 0 && utc === local + 1, 'local line comes first, UTC right after');
    assert.match(lines[local], /^Time \(Local\): 10\/12\/2026, 06:30 NZDT \(\d+ (minutes?|hours?|days?) ago\)$/);
    assert.equal(lines[utc], 'Time (UTC): 2026-12-09T17:30:42.012908Z');
});

test('remarks forecast rows name the local start time and zone, and mark past and now', async () => {
    const { lines } = await remarksFor(status, model, issuances);
    const rows = lines.filter(l => /^ {2}\w{3} \d\d\/\d\d \d\d:\d\d NZDT /.test(l));
    assert.equal(rows.length, 8);
    assert.equal(rows[0], '  Tue 08/12 13:00 NZDT (past): 739.2 ← ABOVE NORMAL');
    assert.equal(rows[1], '  Wed 09/12 13:00 NZDT (+0d, High): 809.6 ← SEVERE');
    // One line shows where now falls, between the period in progress and the next one
    const idx = lines.indexOf(rows[1]);
    assert.equal(lines[idx + 1], '    ◄── now: Thu 10/12 08:55 NZDT ──►');
    assert.equal(lines[idx + 2], '  Thu 10/12 13:00 NZDT (+0d, High): 938.7 ← EXTREME');
    assert.equal(lines.filter(l => l.includes('now:')).length, 1);
    assert.equal(rows[4], '  Sat 12/12 13:00 NZDT (+2d, High): 940.4 ← EXTREME');
    assert.equal(rows[5], '  Sun 13/12 13:00 NZDT (+3d, Medium): 857.6 ← SEVERE');
    assert.ok(!lines.some(l => /^ {2}\d{4}-\d\d-\d\d local/.test(l)), 'no bare local dates');
});

test('remarks name thresholds after the severity they trigger', async () => {
    const { lines } = await remarksFor(status, model, issuances);
    assert.ok(lines.includes('  Above normal: 612.6'));
    assert.ok(lines.includes('  Severe: 739.6'));
    assert.ok(lines.includes('  Extreme: 882.4'));
    assert.ok(!lines.some(l => /^ {2}(Warning|Danger):/.test(l)), 'Google threshold names are not shown');
});

test('remarks keep the lead time tier names apart from threshold and severity names', async () => {
    const { remarks } = await remarksFor(status, model, issuances);
    assert.ok(!/Warning|Watch|Outlook/.test(remarks));
    assert.match(remarks, /Peak: 940\.4 m³\/s in the 24 h from Sat 12\/12 13:00 NZDT \(\+2d, High confidence\)/);
});

test('remarks say when severity differs from the Flood Hub status', async () => {
    const lowered = { ...issuances[1], forecastRanges: issuances[1].forecastRanges.map((r: { value: number }, i: number) => ({ ...r, value: i === 0 ? 900 : 700 })) };
    const { lines, assessment } = await remarksFor(status, model, [lowered]);
    assert.equal(assessment.severity, 'ABOVE_NORMAL');
    assert.ok(lines.includes('Severity: ABOVE NORMAL'));
    assert.ok(lines.includes('Flood Hub status: EXTREME (set by a forecast period that has already ended)'));
});

test('a gauge without an extreme threshold has no Extreme line and tops out at Severe', async () => {
    const noExtreme = { warningLevel: 612.6, dangerLevel: 739.6, gaugeValueUnit: 'CUBIC_METERS_PER_SECOND' };
    const { lines, assessment } = await remarksFor({ ...status, severity: 'SEVERE' }, noExtreme, issuances);
    assert.ok(!lines.some(l => l.includes('Extreme:')));
    assert.ok(lines.includes('  Severe: 739.6'));
    assert.equal(assessment.peak?.severity, 'SEVERE');
    assert.equal(assessment.severity, 'SEVERE');
});

test('remarks place a now line between periods when none is in progress', async () => {
    // Dropping the 9 Dec 00:00 UTC period, which holds now, leaves now in a gap between two periods
    const trimmed = { ...issuances[1], forecastRanges: issuances[1].forecastRanges.filter((r: { forecastStartTime: string }) => r.forecastStartTime !== '2026-12-09T00:00:00Z') };
    const { lines } = await remarksFor(status, model, [trimmed]);
    const nowIdx = lines.findIndex(l => l.startsWith('    ◄── now: '));
    assert.ok(nowIdx > 0);
    assert.match(lines[nowIdx - 1], /\(past\)/);
    assert.match(lines[nowIdx + 1], /^ {2}Thu 10\/12 13:00 NZDT \(\+0d, High\)/);
});

test('lead time counts local calendar days from the issue date', () => {
    // Issued 10/12 06:30 NZDT. 00:00 UTC on the 11th is 13:00 on the 11th, one local day later
    assert.deepEqual(leadTimeTier('2026-12-09T17:30:42Z', '2026-12-11T00:00:00Z', TZ), { days: 1, label: 'High' });
    assert.deepEqual(leadTimeTier('2026-12-09T17:30:42Z', '2026-12-10T00:00:00Z', TZ), { days: 0, label: 'High' });
    assert.deepEqual(leadTimeTier('2026-12-09T17:30:42Z', '2026-12-13T00:00:00Z', TZ), { days: 3, label: 'Medium' });
    assert.deepEqual(leadTimeTier('2026-12-09T17:30:42Z', '2026-12-16T00:00:00Z', TZ), { days: 6, label: 'Low' });
    assert.equal(leadTimeTier('2026-12-09T17:30:42Z', '2026-12-01T00:00:00Z', TZ).days, 0, 'never negative');
});

test('gauge points use the 20 digit symbol code as their type', async () => {
    assert.equal(GAUGE_COT_TYPE, '13034000001702020000');
    const cot = await CoTParser.from_geojson({
        id: 'floodhub-g',
        type: 'Feature',
        properties: { callsign: 'Flood Gauge', type: GAUGE_COT_TYPE },
        geometry: { type: 'Point', coordinates: [170, -45] }
    } as never);
    assert.equal(cot.raw.event.detail.__milicon?._attributes?.id, GAUGE_COT_TYPE);
    assert.ok(cot.raw.event._attributes.type.startsWith('a-'), 'still a valid atom CoT type');
});
