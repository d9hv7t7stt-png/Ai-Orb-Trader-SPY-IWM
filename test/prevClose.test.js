// Prior-close (refPrice) parsing from Yahoo 1d/5d charts. No network.
var assert = require("assert");
var yahoo = require("../utils/yahoo");
var expectedMove = require("../utils/expectedMove");
var grokContent = require("../utils/grokContent");

var passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log("  ok  " + name);
  } catch (e) {
    console.error("  FAIL  " + name + " — " + e.message);
    process.exitCode = 1;
  }
}

function chart(opts) {
  return {
    chart: {
      result: [{
        meta: {
          chartPreviousClose: opts.chartPreviousClose,
          regularMarketPrice: opts.regularMarketPrice
        },
        timestamp: opts.timestamp || [],
        indicators: {
          quote: [{
            open: opts.open || [],
            high: opts.high || [],
            low: opts.low || [],
            close: opts.close
          }]
        }
      }]
    }
  };
}

// Yahoo 5d window on 2026-12-31: Christmas week skipped 12-25, chartPreviousClose
// is the 12-23 close (before the window), not the 12-30 session close.
var DEC31 = {
  SPY: chart({
    chartPreviousClose: 734.44,
    regularMarketPrice: 723.41,
    timestamp: [1798122600, 1798468200, 1798554600, 1798641000, 1798727400],
    open: [736.62, 736.55, 737.67, 736.42, 728.30],
    high: [740.47, 739.12, 738.67, 736.98, 729.18],
    low: [736.27, 734.78, 734.55, 726.93, 718.71],
    close: [740.23, 738.58, 736.27, 729.61, 723.41]
  }),
  IWM: chart({
    chartPreviousClose: 266.77,
    regularMarketPrice: 259.94,
    open: [267.55, 267.23, 266.83, 266.71, 261.70],
    high: [268.88, 268.25, 267.69, 266.84, 262.24],
    low: [266.73, 266.60, 265.70, 261.50, 258.08],
    close: [268.07, 267.21, 266.58, 262.45, 259.94]
  }),
  QQQ: chart({
    chartPreviousClose: 677.26,
    regularMarketPrice: 662.52,
    open: [679.05, 676.19, 676.47, 676.37, 668.32],
    high: [683.49, 679.38, 679.33, 677.92, 669.53],
    low: [678.54, 672.19, 673.30, 665.42, 656.97],
    close: [680.84, 678.67, 674.72, 669.63, 662.52]
  }),
  SPX: chart({
    chartPreviousClose: 7378.44,
    regularMarketPrice: 7265.61,
    open: [7420.00, 7410.00, 7400.00, 7380.00, 7314.37],
    high: [7440.00, 7430.00, 7410.00, 7390.00, 7322.60],
    low: [7410.00, 7400.00, 7380.00, 7320.00, 7217.92],
    close: [7430.93, 7418.97, 7393.40, 7331.44, 7265.61]
  })
};

var EXPECTED_PREV = { SPY: 729.61, IWM: 262.45, QQQ: 669.63, SPX: 7331.44 };
var STALE_META = { SPY: 734.44, IWM: 266.77, QQQ: 677.26, SPX: 7378.44 };

console.log("prior close / parseLatestBar");

test("5d chartPreviousClose is the stale window-start close, not prior session", function() {
  Object.keys(DEC31).forEach(function(t) {
    var bar = yahoo.parseLatestBar(DEC31[t]);
    assert.ok(bar, t + " bar");
    assert.strictEqual(Number(bar.prevClose.toFixed(2)), EXPECTED_PREV[t], t + " prevClose");
    assert.notStrictEqual(Number(bar.prevClose.toFixed(2)), STALE_META[t], t + " must ignore chartPreviousClose");
    assert.strictEqual(Number(bar.close.toFixed(2)), Number(DEC31[t].chart.result[0].indicators.quote[0].close.slice(-1)[0].toFixed(2)));
  });
});

test("OHLC still comes from the latest completed daily bar", function() {
  var bar = yahoo.parseLatestBar(DEC31.SPY);
  assert.strictEqual(bar.open, 728.30);
  assert.strictEqual(bar.high, 729.18);
  assert.strictEqual(bar.low, 718.71);
  assert.strictEqual(bar.close, 723.41);
});

test("holiday gap uses the previous trading day's close", function() {
  // Fri 12-24, then Mon 12-28 after Christmas — no 12-25/12-26/12-27 bars.
  var j = chart({
    chartPreviousClose: 734.44,
    close: [740.23, 738.58],
    open: [736.62, 736.55],
    high: [740.47, 739.12],
    low: [736.27, 734.78]
  });
  var bar = yahoo.parseLatestBar(j);
  assert.strictEqual(bar.close, 738.58);
  assert.strictEqual(bar.prevClose, 740.23);
});

test("null close in the middle is skipped when walking back", function() {
  var j = chart({
    chartPreviousClose: 90,
    close: [100, null, 102],
    open: [99, null, 101],
    high: [101, null, 103],
    low: [98, null, 100]
  });
  var bar = yahoo.parseLatestBar(j);
  assert.strictEqual(bar.close, 102);
  assert.strictEqual(bar.prevClose, 100);
});

test("trailing empty placeholders fall back to the last real session", function() {
  var j = chart({
    chartPreviousClose: 90,
    close: [100, 101, null],
    open: [99, 100, null],
    high: [101, 102, null],
    low: [98, 99, null]
  });
  var bar = yahoo.parseLatestBar(j);
  assert.strictEqual(bar.close, 101);
  assert.strictEqual(bar.prevClose, 100);
});

test("in-progress session with null close still uses today's high/low and yesterday's close", function() {
  var j = chart({
    chartPreviousClose: 734.44,
    regularMarketPrice: 723.41,
    close: [740.23, 738.58, 736.27, 729.61, null],
    open: [736.62, 736.55, 737.67, 736.42, 728.30],
    high: [740.47, 739.12, 738.67, 736.98, 729.18],
    low: [736.27, 734.78, 734.55, 726.93, 718.71]
  });
  var bar = yahoo.parseLatestBar(j);
  assert.strictEqual(bar.high, 729.18);
  assert.strictEqual(bar.low, 718.71);
  assert.strictEqual(bar.close, 723.41);
  assert.strictEqual(bar.prevClose, 729.61);
});

test("single-bar window does not invent a prior close from chartPreviousClose", function() {
  var j = chart({
    chartPreviousClose: 729.61,
    close: [723.41],
    open: [728.30],
    high: [729.18],
    low: [718.71]
  });
  var bar = yahoo.parseLatestBar(j);
  assert.strictEqual(bar.close, 723.41);
  assert.strictEqual(bar.prevClose, null);
});

test("all-null closes return null", function() {
  var j = chart({ chartPreviousClose: 90, close: [null, null], open: [], high: [], low: [] });
  assert.strictEqual(yahoo.parseLatestBar(j), null);
});

console.log("expected-move hits use prior close");

test("detectHits measures from the corrected prior close, not the stale meta close", function() {
  var horizons = [{
    horizon: "This week",
    moveDollars: 5,
    shortLabel: "Fri Jan 2"
  }];
  // SPY 12-31: high 729.18, low 718.71. True prior close 729.61 → lower band 724.61, low hits.
  // Stale 734.44 → lower band 729.44, which the high never needed; the reported hit level is wrong.
  var right = expectedMove.detectHits(horizons, 729.61, 729.18, 718.71);
  var stale = expectedMove.detectHits(horizons, 734.44, 729.18, 718.71);
  assert.strictEqual(right.length, 1);
  assert.strictEqual(right[0].side, "lower");
  assert.strictEqual(Number(right[0].level.toFixed(2)), 724.61);
  assert.strictEqual(stale.length, 1);
  assert.strictEqual(Number(stale[0].level.toFixed(2)), 729.44);
  assert.notStrictEqual(right[0].level, stale[0].level);
});

test("Grok index payload still exposes refPrice without changing shape", function() {
  var block = grokContent.serializeIndexExpectedMoves({
    sessionLabel: "Friday, Jan 2, 2027",
    computedAt: "2026-12-31T21:00:00.000Z",
    tickers: [{
      ticker: "SPY",
      price: 723.41,
      refPrice: 729.61,
      sessions: [{
        horizon: "Next session",
        expiry: "2027-01-02",
        moveDollars: 5.23,
        movePct: 0.72,
        upper: 728.64,
        lower: 718.18
      }]
    }]
  });
  assert.deepStrictEqual(Object.keys(block).sort(), ["computedAt", "indexes", "sessionLabel"]);
  assert.deepStrictEqual(
    Object.keys(block.indexes[0]).sort(),
    ["displayTicker", "nextSession", "price", "proxySource", "refPrice", "ticker"]
  );
  assert.strictEqual(block.indexes[0].refPrice, 729.61);
});

if (!process.exitCode) {
  console.log("\n" + passed + " prior-close tests passed");
}
