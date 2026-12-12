import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';

// task.ts calls Task.init() at module scope which requires an ETL environment,
// so these must be set before the dynamic import below
process.env.ETL_API = process.env.ETL_API || 'http://localhost:5001';
process.env.ETL_LAYER = process.env.ETL_LAYER || '1';
process.env.ETL_TOKEN = process.env.ETL_TOKEN || 'etl.test-token';

const { assessGauge, buildFloodhubElement, FLOODHUB_ELEMENT_VERSION } = await import('../task.js');

const TZ = 'Pacific/Auckland';

// Live Flood Hub data for an EXTREME gauge, see forecast.test.ts
const fixture = JSON.parse(readFileSync(new URL('./fixtures/gauge-subhybas_5120838820.json', import.meta.url), 'utf8'));
const status = fixture.status;
const model = { ...fixture.thresholds, gaugeValueUnit: fixture.gaugeValueUnit };
const issuances = fixture.issuances;

// 10/12/2026 08:55 NZDT, 2.5 hours after the forecast was issued
const NOW = Date.parse('2026-12-09T19:55:30Z');

function elementFor(s = status, m: typeof model | undefined = model, iss = issuances) {
    return buildFloodhubElement(s, m, assessGauge(s, m, iss, TZ, NOW));
}

test('the element names its version and the gauge', () => {
    const { _attributes } = elementFor();
    assert.equal(_attributes.version, FLOODHUB_ELEMENT_VERSION);
    assert.equal(_attributes.gaugeId, 'subhybas_5120838820');
    assert.equal(_attributes.source, status.source);
    assert.equal(_attributes.qualityVerified, status.qualityVerified);
    assert.equal(_attributes.severity, 'EXTREME');
    assert.equal(_attributes.googleSeverity, 'EXTREME');
    assert.equal(_attributes.issued, status.issuedTime);
    assert.equal(_attributes.trend, status.forecastTrend);
});

test('the thresholds are the ones in the remarks, and the unit is the one the gauge reports', () => {
    const element = elementFor();
    assert.equal(element._attributes.unit, 'm³/s');
    assert.deepEqual(element.thresholds?._attributes, {
        aboveNormal: Math.round(model.warningLevel * 10) / 10,
        severe: Math.round(model.dangerLevel * 10) / 10,
        extreme: Math.round(model.extremeDangerLevel * 10) / 10
    });
});

test('a gauge with a water level has the unit of a level', () => {
    assert.equal(elementFor(status, { ...model, gaugeValueUnit: 'METERS' })._attributes.unit, 'm');
});

test('a gauge without an extreme threshold has none in the element', () => {
    const without = { ...model };
    delete without.extremeDangerLevel;
    assert.equal('extreme' in elementFor(status, without).thresholds!._attributes, false);
});

test('every period of the issuance is there, in time order, with the severity it reaches', () => {
    const periods = elementFor().period!;
    const assessment = assessGauge(status, model, issuances, TZ, NOW);
    assert.equal(periods.length, assessment.rows.length);
    assert.equal(periods.length, 8);
    const starts = periods.map(p => Date.parse(String(p._attributes.start)));
    assert.deepEqual(starts, [...starts].sort((a, b) => a - b));
    for (const [i, row] of assessment.rows.entries()) {
        assert.equal(periods[i]._attributes.value, Math.round(row.value * 10) / 10);
        assert.equal(periods[i]._attributes.end, row.forecastEndTime);
        if (row.severity) assert.equal(periods[i]._attributes.severity, row.severity);
        else assert.equal('severity' in periods[i]._attributes, false, 'a value below every threshold has no severity');
    }
});

test('a period that is over has no lead time or confidence, the others have the ones in the remarks', () => {
    const assessment = assessGauge(status, model, issuances, TZ, NOW);
    const periods = elementFor().period!;
    for (const [i, row] of assessment.rows.entries()) {
        if (row.phase === 'past') {
            assert.equal('lead' in periods[i]._attributes, false);
            assert.equal('confidence' in periods[i]._attributes, false);
        } else {
            assert.equal(periods[i]._attributes.lead, row.leadDays);
            assert.equal(periods[i]._attributes.confidence, row.leadLabel);
        }
    }
    assert.ok(assessment.rows.some(r => r.phase === 'past') && assessment.rows.some(r => r.phase === 'future'));
});

test('the level is the one the marker shows, with the one Flood Hub reports beside it', () => {
    const past = issuances[1].forecastRanges[0];
    const raised = {
        ...issuances[1],
        forecastRanges: issuances[1].forecastRanges.map((r: typeof past) => r === past ? { ...r, value: 900 } : { ...r, value: 700 })
    };
    const { _attributes } = elementFor(status, model, [raised]);
    assert.equal(_attributes.severity, 'ABOVE_NORMAL');
    assert.equal(_attributes.googleSeverity, 'EXTREME');
});

test('a gauge without a model has the element, without thresholds or periods', () => {
    const element = buildFloodhubElement(status, undefined, assessGauge(status, undefined, [], TZ, NOW));
    assert.equal(element._attributes.version, FLOODHUB_ELEMENT_VERSION);
    assert.equal(element.thresholds, undefined);
    assert.equal(element.period, undefined);
    assert.equal('unit' in element._attributes, false);
});

test('an inundation map is reported only when the status has one', () => {
    assert.equal(elementFor()._attributes.inundationMap, false);
    const withMap = { ...status, inundationMapSet: { inundationMaps: [{ mapType: 'X', inundationMapLevels: [] }] } };
    assert.equal(elementFor(withMap)._attributes.inundationMap, true);
});

test('the element is plain JSON of a size the CoT can carry', () => {
    const element = elementFor();
    assert.deepEqual(JSON.parse(JSON.stringify(element)), element);
    assert.ok(JSON.stringify(element).length < 4096, 'a gauge is a few hundred bytes');
});
