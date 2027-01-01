// Original QQQ paper ORB (pre-#58): Yahoo 5-minute closes, midpoint stop.
// No network.
var assert = require("assert");
var fs = require("fs");
var path = require("path");
var qqqYahoo = require("../utils/qqqYahooSignals");
var orbUtil = require("../utils/orb");
var exitlogic = require("../utils/exitlogic");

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

var HIGH = 707.69;
var LOW = 706.21;
var MID = (HIGH + LOW) / 2;

test("5-minute close above OR high is a call breakout only after the 0.05% buffer", function() {
  var longBuf = HIGH * (1 + qqqYahoo.BREAKOUT_BUFFER_PCT / 100);
  assert.strictEqual(qqqYahoo.BREAKOUT_BUFFER_PCT, 0.05);
  assert.strictEqual(qqqYahoo.pickSignalEvent(HIGH + 0.01, HIGH, LOW, null), null);
  assert.strictEqual(qqqYahoo.pickSignalEvent(longBuf, HIGH, LOW, null), null);
  assert.strictEqual(qqqYahoo.pickSignalEvent(longBuf + 0.0001, HIGH, LOW, null), "breakout_long");
  assert.strictEqual(qqqYahoo.pickSignalEvent(HIGH, HIGH, LOW, null), null);
  assert.strictEqual(qqqYahoo.pickSignalEvent(HIGH - 0.01, HIGH, LOW, null), null);
});

test("5-minute close below OR low is a put breakout only after the 0.05% buffer", function() {
  var shortBuf = LOW * (1 - qqqYahoo.BREAKOUT_BUFFER_PCT / 100);
  assert.strictEqual(qqqYahoo.pickSignalEvent(LOW - 0.01, HIGH, LOW, null), null);
  assert.strictEqual(qqqYahoo.pickSignalEvent(shortBuf, HIGH, LOW, null), null);
  assert.strictEqual(qqqYahoo.pickSignalEvent(shortBuf - 0.0001, HIGH, LOW, null), "breakout_short");
  assert.strictEqual(qqqYahoo.pickSignalEvent(LOW, HIGH, LOW, null), null);
  assert.strictEqual(qqqYahoo.pickSignalEvent(LOW + 0.01, HIGH, LOW, null), null);
});

test("a close inside the buffer does not block a later close that clears it", function() {
  var longBuf = HIGH * (1 + qqqYahoo.BREAKOUT_BUFFER_PCT / 100);
  assert.strictEqual(qqqYahoo.pickSignalEvent(HIGH + 0.01, HIGH, LOW, null), null);
  assert.strictEqual(qqqYahoo.pickSignalEvent(longBuf + 0.01, HIGH, LOW, null), "breakout_long");
  var shortBuf = LOW * (1 - qqqYahoo.BREAKOUT_BUFFER_PCT / 100);
  assert.strictEqual(qqqYahoo.pickSignalEvent(LOW - 0.01, HIGH, LOW, null), null);
  assert.strictEqual(qqqYahoo.pickSignalEvent(shortBuf - 0.01, HIGH, LOW, null), "breakout_short");
});

test("in a call, a 5-minute close below the OR midpoint stops the long", function() {
  assert.strictEqual(qqqYahoo.pickSignalEvent(MID - 0.01, HIGH, LOW, "call"), "stop_long");
  assert.strictEqual(qqqYahoo.pickSignalEvent(MID, HIGH, LOW, "call"), null);
});

test("in a put, a 5-minute close above the OR midpoint stops the short", function() {
  assert.strictEqual(qqqYahoo.pickSignalEvent(MID + 0.01, HIGH, LOW, "put"), "stop_short");
  assert.strictEqual(qqqYahoo.pickSignalEvent(MID, HIGH, LOW, "put"), null);
});

test("flat book stays flat while the 5-minute close is inside the range", function() {
  assert.strictEqual(qqqYahoo.pickSignalEvent((HIGH + LOW) / 2, HIGH, LOW, null), null);
});

test("only a fully closed 5-minute bar is used", function() {
  var now = 1000000;
  var chart = {
    chart: {
      result: [{
        timestamp: [now - 600, now - 300, now - 60],
        indicators: { quote: [{ close: [706, 707, 708], high: [710, 711, 712], low: [700, 701, 702] }] },
        meta: { currentTradingPeriod: { regular: { start: now - 10000 } } }
      }]
    }
  };
  var bar = qqqYahoo.getLatestClosedBar(chart, now);
  assert.strictEqual(bar.ts, now - 300);
  assert.strictEqual(bar.close, 707);
});

test("QQQ opening range reuses a same-day 5-minute cache and recaptures yahoo-1m", function() {
  var today = "12/29/2026";
  assert.strictEqual(orbUtil.canReuseCachedOrb("QQQ", {
    set: true, date: today, high: 500, low: 499, source: "yahoo"
  }, today), true);
  assert.strictEqual(orbUtil.canReuseCachedOrb("QQQ", {
    set: true, date: today, high: 500, low: 499, source: "yahoo-1m"
  }, today), false);
  assert.strictEqual(orbUtil.canReuseCachedOrb("SPY", {
    set: true, date: today, high: 500, low: 499, source: "yahoo-1m"
  }, today), true);
});

test("QQQ paper wiring is the original 5-minute ORB path, not Best Win Rate", function() {
  var root = path.join(__dirname, "..");
  var signals = fs.readFileSync(path.join(root, "utils/qqqYahooSignals.js"), "utf8");
  var alert = fs.readFileSync(path.join(root, "routes/alert.js"), "utf8");
  var discord = fs.readFileSync(path.join(root, "utils/discord.js"), "utf8");
  var orb = fs.readFileSync(path.join(root, "utils/orb.js"), "utf8");
  assert.ok(signals.indexOf('yahoo.getChart(TICKER, "5m", "1d")') > 0);
  assert.ok(signals.indexOf("handleAlert") > 0);
  assert.ok(signals.indexOf("stop_long") > 0);
  assert.ok(signals.indexOf("BREAKOUT_BUFFER_PCT = 0.05") > 0);
  assert.ok(signals.indexOf("h * (1 + BREAKOUT_BUFFER_PCT / 100)") > 0);
  assert.ok(signals.indexOf("l * (1 - BREAKOUT_BUFFER_PCT / 100)") > 0);
  assert.ok(signals.indexOf("if (!event) return null;") > 0);
  assert.strictEqual(signals.indexOf("QQQ_BWR"), -1);
  assert.strictEqual(signals.indexOf("qqqBestWinRate"), -1);
  assert.strictEqual(fs.existsSync(path.join(root, "utils/qqqBestWinRate.js")), false);
  assert.strictEqual(alert.indexOf("skipPaper"), -1);
  assert.strictEqual(alert.indexOf("Best Win Rate owns QQQ paper"), -1);
  assert.strictEqual(alert.indexOf("paper webhook stop ignored"), -1);
  assert.ok(alert.indexOf('await notify("onStop"') > 0);
  assert.ok(alert.indexOf("channelIds: [\"spy0dte\"]") > 0);
  assert.strictEqual(discord.indexOf("Best Win Rate"), -1);
  assert.strictEqual(discord.indexOf("holdExceeded"), -1);
  assert.strictEqual(discord.indexOf("bwrEm"), -1);
  assert.ok(discord.indexOf("Watching for **5m bar close** breakout") > 0);
  assert.strictEqual(orb.indexOf("fetchQqqOpeningRange"), -1);
  assert.ok(orb.indexOf('yahoo.getChart(ticker, ORB_INTERVAL, "1d")') > 0);
  assert.strictEqual(exitlogic.INITIAL_STOP_PCT, -15);
  assert.strictEqual(exitlogic.ENTRY_CUTOFF_MIN_ET, 15 * 60 + 55);
});

console.log("qqqYahooSignals");
console.log(passed + " passed");
if (process.exitCode) process.exit(process.exitCode);
