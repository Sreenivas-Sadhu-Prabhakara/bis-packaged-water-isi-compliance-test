"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../assets/register.js");
const S = require("../assets/standard.js");

/* ---------------------------------------------------------------------------------------
   EVERY parameter name, limit, unit and frequency below is INVENTED FOR THE TESTS. None of it
   is an IS 14543 or IS 13428 value, and the shipped tool carries none (see the guard tests at
   the bottom). What is tested here is the arithmetic, the status machine and the refusals —
   which is all this engine is allowed to do.
   --------------------------------------------------------------------------------------- */

const TODAY = "2026-12-15"; // a Tuesday

function param(over) {
  return Object.assign(S.emptyParam(), {
    id: "p1", name: "Test parameter A", category: "chemical", unit: "units/l",
    limitKind: "max", limitHigh: "0.01",
    clause: "X.Y", standardCode: "IS 14543", edition: "operator's copy",
    limitConfirmed: true, freqN: "7", freqUnit: "days",
    freqSource: "operator's copy", freqConfirmed: true
  }, over || {});
}

let seq = 0;
function entry(over) {
  seq++;
  return Object.assign({
    id: "t" + seq, seq: seq, paramId: "p1",
    sampledOn: "2026-12-01", testedOn: "2026-12-01", recordedAt: "2026-12-01T10:00:00Z",
    lab: "Lab", reportRef: "R-1", resultKind: "value", resultValue: "0.005",
    note: "", supersedes: null
  }, over || {});
}

function data(over) {
  const d = S.emptyData();
  d.standardRef = { code: "IS 14543", edition: "operator's copy", note: "", confirmed: true };
  d.licence = {
    number: "CM/L-TEST", standardCode: "IS 14543", grantedOn: "2026-01-01", expiresOn: "2027-06-30",
    validitySource: "licence document", validityConfirmed: true,
    feeMinor: 5000000, feePaidOn: "2026-01-05", feeCoversUntil: "2027-06-30",
    feeSource: "BIS demand note", feeConfirmed: true
  };
  return Object.assign(d, over || {});
}

/* ======================= exact decimal comparison ======================= */

test("decimals are compared as digits, never as floats", () => {
  assert.equal(R.cmpDec(R.parseDec("0.3"), R.parseDec("0.1")), 1);
  assert.equal(R.cmpDec(R.parseDec("0.30"), R.parseDec("0.3")), 0);
  assert.equal(R.cmpDec(R.parseDec("0.0001"), R.parseDec("0.001")), -1);
  assert.equal(R.cmpDec(R.parseDec("10"), R.parseDec("9.999")), 1);
  assert.equal(R.cmpDec(R.parseDec("1,000"), R.parseDec("1000")), 0);
  // 0.1 + 0.2 !== 0.3 in binary floats; the engine never adds, it compares strings.
  assert.equal(R.cmpDec(R.parseDec("0.07"), R.parseDec("0.07")), 0);
});

test("a result that is not a plain number is rejected, not coerced", () => {
  assert.equal(R.parseDec("abc").ok, false);
  assert.match(R.parseDec("abc").error, /not a plain decimal/);
  assert.equal(R.parseDec("").empty, true);
  assert.equal(R.parseDec("-1").ok, false);
  assert.equal(R.parseDec("<0.001").lt, true);
  assert.equal(R.parseDec(">5").gt, true);
});

/* ======================= date arithmetic ======================= */

test("months are calendar months and clamp to the month end", () => {
  assert.equal(R.addMonths("2026-01-31", 1), "2026-02-28");
  assert.equal(R.addMonths("2028-01-31", 1), "2028-02-29"); // leap year
  assert.equal(R.addMonths("2026-12-15", 1), "2027-01-15");
  assert.equal(R.addMonths("2026-03-31", -1), "2026-02-28");
  assert.equal(R.addFreq("2026-12-15", 1, "years"), "2027-12-15");
  assert.equal(R.addFreq("2026-12-15", 2, "weeks"), "2026-12-29");
  assert.equal(R.addFreq("2026-12-15", 10, "days"), "2026-12-25");
  assert.equal(R.addFreq("2026-12-15", 0, "days"), null);
  assert.equal(R.addFreq("2026-12-15", 3, "fortnights"), null);
  assert.equal(R.addFreq("not-a-date", 3, "days"), null);
});

test("day counting and weekends", () => {
  assert.equal(R.daysBetween("2026-12-15", "2026-12-25"), 10);
  assert.equal(R.daysBetween("2026-12-25", "2026-12-15"), -10);
  assert.equal(R.daysBetween("2026-02-28", "2026-03-01"), 1);
  assert.equal(R.daysBetween("2028-02-28", "2028-03-01"), 2); // leap day counted
  assert.equal(R.weekdayName("2026-12-15"), "Tuesday");
  assert.equal(R.isWeekend("2026-12-19"), true);  // Saturday
  assert.equal(R.isWeekend("2026-12-20"), true);  // Sunday
  assert.equal(R.isWeekend("2026-12-18"), false);
  assert.equal(R.isISO("2026-02-30"), false);
  assert.equal(R.isISO("2026-13-01"), false);
  assert.equal(R.isISO("15-12-2026"), false);
});

/* ======================= judging one result ======================= */

test("a result outside the limit fails even when the limit is unconfirmed", () => {
  const p = param({ limitConfirmed: false });
  const j = R.judge(p, entry({ resultValue: "0.02" }));
  assert.equal(j.state, "fail");
  const a = R.assess(data({ params: [p], tests: [entry({ resultValue: "0.02" })] }), TODAY);
  assert.equal(a.rows[0].status, "failed");
  assert.match(a.rows[0].verdict, /OUTSIDE/);
  assert.match(a.rows[0].verdict, /UNCONFIRMED/);
});

test("min, range and absence limits", () => {
  assert.equal(R.judge(param({ limitKind: "min", limitLow: "6.5" }), entry({ resultValue: "6.5" })).state, "pass");
  assert.equal(R.judge(param({ limitKind: "min", limitLow: "6.5" }), entry({ resultValue: "6.4" })).state, "fail");
  const rng = param({ limitKind: "range", limitLow: "6.5", limitHigh: "8.5" });
  assert.equal(R.judge(rng, entry({ resultValue: "7" })).state, "pass");
  assert.equal(R.judge(rng, entry({ resultValue: "8.6" })).state, "fail");
  assert.equal(R.judge(rng, entry({ resultValue: "6.4" })).state, "fail");
  assert.equal(R.judge(param({ limitKind: "range", limitLow: "9", limitHigh: "1" }), entry()).state, "error");

  const abs = param({ limitKind: "absent", absenceBasis: "the sample volume in my copy" });
  assert.equal(R.judge(abs, entry({ resultKind: "absent" })).state, "pass");
  assert.equal(R.judge(abs, entry({ resultKind: "present" })).state, "fail");
  // shape mismatches are errors, never passes
  assert.equal(R.judge(abs, entry({ resultKind: "value", resultValue: "0" })).state, "error");
  assert.equal(R.judge(param(), entry({ resultKind: "absent" })).state, "error");
});

test("a lab bound only passes when it settles the question", () => {
  const p = param({ limitHigh: "0.01" });
  assert.equal(R.judge(p, entry({ resultValue: "<0.001" })).state, "pass");
  const u = R.judge(p, entry({ resultValue: "<0.05" }));
  assert.equal(u.state, "error");               // below 0.05 says nothing about 0.01
  assert.match(u.reason, /does not settle/);
  assert.equal(R.judge(p, entry({ resultValue: ">0.02" })).state, "fail");
  const lo = param({ limitKind: "min", limitLow: "6.5" });
  assert.equal(R.judge(lo, entry({ resultValue: "<6.5" })).state, "fail");
  assert.equal(R.judge(lo, entry({ resultValue: "<9" })).state, "error");
});

test("no limit loaded is an error, never a pass", () => {
  const j = R.judge(param({ limitHigh: "" }), entry());
  assert.equal(j.state, "error");
  assert.match(j.reason, /no upper limit loaded/);
  assert.equal(R.limitText(param({ limitKind: "absent", absenceBasis: "" })).ok, false);
});

/* ======================= the five date scenarios ======================= */

test("an overdue test reads overdue with days elapsed, never days left", () => {
  const a = R.assess(data({ params: [param()], tests: [entry({ testedOn: "2026-11-01", sampledOn: "2026-11-01" })] }), TODAY);
  const r = a.rows[0];
  assert.equal(r.status, "overdue");
  assert.equal(r.dueOn, "2026-11-08");
  assert.equal(r.daysElapsed, 37);
  assert.equal(r.daysLeft, null);
  assert.equal(r.daysText, "overdue by 37 days");
  assert.doesNotMatch(r.daysText, /left/);
  assert.equal(r.alert, "escalated"); // beyond the operator's own escalation window
  assert.equal(a.counts.overdue, 1);
  assert.equal(a.counts.passed, 0);
  assert.equal(a.inspectorReady, false);
});

test("a due date on today is overdue, with zero days elapsed and no 'days left'", () => {
  const a = R.assess(data({ params: [param()], tests: [entry({ testedOn: "2026-12-08" })] }), TODAY);
  assert.equal(a.rows[0].dueOn, TODAY);
  assert.equal(a.rows[0].status, "overdue");
  assert.equal(a.rows[0].daysText, "due today");
  assert.equal(a.rows[0].daysLeft, null);
});

test("a due date landing on a weekend is flagged but not moved", () => {
  const a = R.assess(data({ params: [param()], tests: [entry({ testedOn: "2026-12-12" })] }), TODAY);
  const r = a.rows[0];
  assert.equal(r.dueOn, "2026-12-19");
  assert.equal(R.weekdayName(r.dueOn), "Saturday");
  assert.equal(r.status, "passed");
  assert.equal(r.daysText, "due in 4 days");
  assert.ok(r.flags.some((f) => /Saturday/.test(f) && /does not move the date/.test(f)));
});

test("a parameter with no frequency set reads 'no frequency set', never up to date", () => {
  const p = param({ freqN: "", freqUnit: "", freqConfirmed: false });
  const a = R.assess(data({ params: [p], tests: [entry()] }), TODAY);
  const r = a.rows[0];
  assert.equal(r.status, "no_frequency");
  assert.equal(r.freqText, "no frequency set");
  assert.equal(r.dueOn, "");
  assert.equal(r.daysText, "");
  assert.doesNotMatch(r.verdict, /\bcurrent\b/i);
  assert.equal(a.counts.no_frequency, 1);
  assert.equal(a.counts.passed, 0);
  assert.equal(a.inspectorReady, false);
  assert.ok(a.blockers.some((b) => /no test frequency set/.test(b)));
});

test("a test performed early is flagged and the schedule moves earlier, never later", () => {
  const p = param({ freqN: "1", freqUnit: "months" });
  const first = entry({ testedOn: "2026-10-01", sampledOn: "2026-10-01" });
  const second = entry({ testedOn: "2026-10-20", sampledOn: "2026-10-20" });
  const a = R.assess(data({ params: [p], tests: [first, second] }), TODAY);
  const r = a.rows[0];
  assert.equal(r.lastTestedOn, "2026-10-20");
  assert.equal(r.dueOn, "2026-11-20");           // counted from the test actually performed
  assert.ok(r.flags.some((f) => /Tested early/.test(f) && /12 day/.test(f)));
  assert.equal(r.status, "overdue");
});

test("a licence can expire while every test is current", () => {
  const d = data({ params: [param()], tests: [entry({ testedOn: "2026-12-12" })] });
  d.licence.expiresOn = "2026-11-30";
  const a = R.assess(d, TODAY);
  assert.equal(a.rows[0].status, "passed");
  assert.equal(a.counts.passed, 1);
  assert.equal(a.licence.state, "expired");
  assert.match(a.licence.verdict, /EXPIRED on 2026-11-30/);
  assert.match(a.licence.daysText, /expired 15 days ago/);
  assert.equal(a.inspectorReady, false);
  assert.ok(a.blockers.some((b) => /licence expired on 2026-11-30/i.test(b)));
});

test("licence and marking fee states", () => {
  const lead = 14;
  const base = data().licence;
  assert.equal(R.licenceStatus(Object.assign({}, base, { expiresOn: "2026-12-20" }), TODAY, lead).state, "expiring");
  assert.equal(R.licenceStatus(Object.assign({}, base, { expiresOn: "2026-12-15" }), TODAY, lead).daysText, "expires today");
  assert.equal(R.licenceStatus(Object.assign({}, base, { expiresOn: "" }), TODAY, lead).state, "no_expiry");
  assert.equal(R.licenceStatus(Object.assign({}, base, { number: "", usesIsiMark: true }), TODAY, lead).state, "missing");
  assert.equal(R.licenceStatus(Object.assign({}, base, { number: "" }), TODAY, lead).state, "unanswered");
  // an unconfirmed validity blocks even when the dates look fine
  const un = R.licenceStatus(Object.assign({}, base, { validityConfirmed: false }), TODAY, lead);
  assert.equal(un.state, "valid");
  assert.ok(un.blockers.some((b) => /validity period is entered but not confirmed/.test(b)));
  // marking fee
  const fee = R.licenceStatus(Object.assign({}, base, { feeCoversUntil: "2026-12-01" }), TODAY, lead);
  assert.equal(fee.feeState, "expired");
  assert.match(fee.feeVerdict, /LAPSED on 2026-12-01/);
  const nofee = R.licenceStatus(Object.assign({}, base, { feeMinor: null }), TODAY, lead);
  assert.equal(nofee.feeState, "missing");
  assert.equal(nofee.feeText, "not entered");
  assert.ok(nofee.blockers.some((b) => /No BIS marking fee recorded/.test(b)));
  assert.match(R.licenceStatus(base, TODAY, lead).feeText, /₹ 50,000\.00/); // integer paise
});

/* ======================= money ======================= */

test("the marking fee is integer paise, parsed exactly", () => {
  assert.equal(R.parseMinor("50,000", 2).minor, 5000000);
  assert.equal(R.parseMinor("₹ 8.07", 2).minor, 807);   // 8.07*100 = 806.999… in floats
  assert.equal(R.parseMinor("0.10", 2).minor, 10);
  assert.equal(R.parseMinor("", 2).empty, true);
  assert.match(R.parseMinor("1.234", 2).error, /more than 2 decimal places/);
  assert.match(R.parseMinor("abc", 2).error, /not a number/);
  assert.equal(R.formatMinor(5000000, 2), "50,000.00");
  assert.equal(R.formatMinor(7, 2), "0.07");
  assert.equal(R.groupIndian("12300000"), "1,23,00,000");
});

/* ======================= never tested / no standard ======================= */

test("with no parameter set loaded the tool assesses nothing", () => {
  const a = R.assess(S.emptyData(), TODAY);
  assert.equal(a.loaded, false);
  assert.equal(a.reason, "no standard loaded");
  assert.equal(a.inspectorReady, false);
  assert.equal(a.rows.length, 0);
  assert.equal(a.counts, null);
  assert.match(a.blockers[0], /No standard loaded/);
  const f = S.complianceFile(S.emptyData(), a, TODAY);
  assert.equal(f.status, "NO STANDARD LOADED — nothing assessed");
  assert.equal(f.inspector_ready, false);
  assert.match(S.complianceText(f), /NO STANDARD LOADED/);
});

test("never-tested is its own counted category and is not a pass", () => {
  const ps = [param({ id: "a", name: "A" }), param({ id: "b", name: "B" }), param({ id: "c", name: "C" })];
  const a = R.assess(data({ params: ps, tests: [entry({ paramId: "a", testedOn: "2026-12-12" })] }), TODAY);
  assert.equal(a.counts.passed, 1);
  assert.equal(a.counts.never_tested, 2);
  assert.equal(a.counts.total, 3);
  const nt = a.rows.filter((r) => r.status === "never_tested");
  assert.equal(nt.length, 2);
  assert.match(nt[0].verdict, /NEVER TESTED/);
  assert.match(nt[0].verdict, /not a pass/);
  assert.equal(nt[0].resultText, "no test recorded");
  assert.equal(nt[0].alert, "act-now");
  assert.equal(a.inspectorReady, false);
  assert.ok(a.blockers.some((b) => /2 of 3 mandated parameter\(s\) have NEVER been tested/.test(b)));
  assert.ok(a.blockers.some((b) => /cannot be presented as inspector-ready/.test(b)));
});

test("an untested parameter blocks inspector-ready even when everything else passes", () => {
  const ok = data({ params: [param({ id: "a", name: "A" })], tests: [entry({ paramId: "a", testedOn: "2026-12-12" })] });
  assert.equal(R.assess(ok, TODAY).inspectorReady, true);
  ok.params.push(param({ id: "z", name: "Z" }));
  assert.equal(R.assess(ok, TODAY).inspectorReady, false);
});

test("unconfirmed limits and frequencies structurally block the verdict", () => {
  const d = data({ params: [param({ limitConfirmed: false })], tests: [entry({ testedOn: "2026-12-12" })] });
  const a = R.assess(d, TODAY);
  assert.equal(a.rows[0].status, "passed");          // the result itself is within the limit
  assert.equal(a.inspectorReady, false);             // but the limit is not confirmed
  assert.ok(a.blockers.some((b) => /not confirmed against your own copy/.test(b)));
  d.params[0].limitConfirmed = true;
  d.params[0].freqConfirmed = false;
  assert.ok(R.assess(d, TODAY).blockers.some((b) => /frequency.*not confirmed/.test(b)));
  d.params[0].freqConfirmed = true;
  d.standardRef.confirmed = false;
  assert.ok(R.assess(d, TODAY).blockers.some((b) => /not been confirmed as the edition in force/.test(b)));
});

/* ======================= the append-only register ======================= */

test("a correction is a later entry; the superseded one is kept and marked", () => {
  const wrong = entry({ id: "w", seq: 1, resultValue: "0.02" });
  const fix = entry({ id: "f", seq: 2, resultValue: "0.005", supersedes: "w", testedOn: "2026-12-12" });
  const d = data({ params: [param()], tests: [wrong, fix] });
  const a = R.assess(d, TODAY);
  assert.deepEqual(a.superseded, ["w"]);
  assert.equal(a.rows[0].status, "passed");          // the correction, not the original, is effective
  assert.ok(a.rows[0].flags.some((f) => /correction/.test(f)));
  const file = S.complianceFile(d, a, TODAY);
  assert.equal(file.register.length, 2);             // nothing is deleted
  assert.equal(file.register[0].superseded, true);
  assert.equal(file.register[1].supersedes_entry, "w");
  assert.match(S.complianceText(file), /SUPERSEDED/);
});

test("the effective result is the latest by test date, not by entry order", () => {
  const late = entry({ id: "x", seq: 1, testedOn: "2026-12-12", resultValue: "0.005" });
  const earlier = entry({ id: "y", seq: 2, testedOn: "2026-11-01", resultValue: "0.02" });
  const a = R.assess(data({ params: [param()], tests: [late, earlier] }), TODAY);
  assert.equal(a.rows[0].lastTestedOn, "2026-12-12");
  assert.equal(a.rows[0].status, "passed");
});

test("a sample date after the test date is surfaced, not ignored", () => {
  const a = R.assess(data({
    params: [param()], tests: [entry({ sampledOn: "2026-12-14", testedOn: "2026-12-12" })]
  }), TODAY);
  assert.ok(a.rows[0].flags.some((f) => /AFTER the test date/.test(f)));
  assert.ok(a.blockers.some((b) => /sample date after the test date/.test(b)));
  assert.equal(a.inspectorReady, false);
});

test("an unreadable test date cannot silently become a due date", () => {
  const a = R.assess(data({ params: [param()], tests: [entry({ testedOn: "12/12/2026" })] }), TODAY);
  assert.equal(a.rows[0].status, "error");
  assert.equal(a.rows[0].dueOn, "");
  assert.equal(a.counts.error, 1);
});

/* ======================= every verdict names its rule (trap 10) ======================= */

test("every verdict names the parameter, result, limit, source and confirmation state", () => {
  const ps = [
    param({ id: "a", name: "A" }),
    param({ id: "b", name: "B" }),
    param({ id: "c", name: "C", freqN: "", freqUnit: "" }),
    param({ id: "d", name: "D", limitConfirmed: false }),
    param({ id: "e", name: "E" })
  ];
  const tests = [
    entry({ paramId: "a", testedOn: "2026-12-12" }),                        // passed
    entry({ paramId: "b", testedOn: "2026-11-01" }),                        // overdue
    entry({ paramId: "c", testedOn: "2026-12-12" }),                        // no frequency
    entry({ paramId: "d", testedOn: "2026-12-12", resultValue: "0.9" })     // failed
                                                                            // e: never tested
  ];
  const a = R.assess(data({ params: ps, tests: tests }), TODAY);
  assert.equal(a.rows.length, 5);
  a.rows.forEach((r) => {
    assert.ok(r.verdict.indexOf(r.name) === 0, "verdict names the parameter: " + r.verdict);
    assert.ok(r.verdict.indexOf(r.limitText) !== -1, "verdict names the limit: " + r.verdict);
    assert.ok(r.verdict.indexOf(r.limitSource) !== -1, "verdict names the source: " + r.verdict);
    assert.match(r.verdict, /confirmed|UNCONFIRMED/);
    assert.ok(r.limitSource.indexOf("IS 14543") !== -1);
  });
  assert.match(a.rows[3].verdict, /UNCONFIRMED/);
  assert.match(a.rows[0].verdict, /marked confirmed/);
});

/* ======================= the operator's parameter file ======================= */

test("the blank template is a header row and nothing else", () => {
  const csv = S.blankCsv();
  assert.equal(csv.trim().split("\n").length, 1);
  assert.equal(csv.trim(), S.CSV_COLUMNS.map((c) => c.key).join(","));
  assert.equal(R.parseParamCsv(csv, []).params.length, 0);
  assert.ok(R.parseParamCsv(csv, []).errors.some((e) => /no parameter rows/.test(e)));
});

test("rows this tool cannot read are rejected loudly, by line number", () => {
  const head = S.blankCsv().trim();
  const txt = [
    head,
    "Good one,chemical,units/l,max,,0.01,,X.Y,IS 14543,2016,7,days,my copy",
    "Bad cat,sludge,units/l,max,,0.01,,,,,,,",
    "Bad kind,chemical,units/l,below,,0.01,,,,,,,",
    "Bad unit,chemical,units/l,max,,0.01,,,,,3,fortnights,",
    "Bad num,chemical,units/l,max,,0.01,,,,,many,days,",
    ",chemical,units/l,max,,0.01,,,,,,,"
  ].join("\n");
  const out = R.parseParamCsv(txt, []);
  assert.equal(out.params.length, 1);
  assert.equal(out.errors.length, 5);
  assert.ok(out.errors.some((e) => /Line 3 \(Bad cat\).*not chemical/.test(e)));
  assert.ok(out.errors.some((e) => /Line 4 \(Bad kind\).*not max, min, range or absent/.test(e)));
  assert.ok(out.errors.some((e) => /Line 5 \(Bad unit\).*not days, weeks, months or years/.test(e)));
  assert.ok(out.errors.some((e) => /Line 6 \(Bad num\).*not a whole number/.test(e)));
  assert.ok(out.errors.some((e) => /Line 7: no parameter name/.test(e)));
  assert.equal(out.params[0].name, "Good one");
  assert.equal(out.params[0].id, "good-one");
  assert.equal(out.params[0].limitHigh, "0.01");
  assert.equal(out.params[0].standardCode, "IS 14543");
});

test("imported rows arrive unconfirmed, whatever the file says", () => {
  const txt = S.blankCsv().trim() + "\nA,chemical,u,max,,1,,c,IS 13428,2013,1,months,src";
  const out = R.parseParamCsv(txt, []);
  assert.equal(out.params[0].limitConfirmed, false);
  assert.equal(out.params[0].freqConfirmed, false);
});

test("a CSV that still says IS 14544 loads as IS 13428 and says so", () => {
  const txt = S.blankCsv().trim() + "\nA,chemical,u,max,,1,,c,IS 14544,2013,1,months,src";
  const out = R.parseParamCsv(txt, []);
  assert.equal(out.errors.length, 0);
  assert.equal(out.params[0].standardCode, "IS 13428");
  assert.ok(out.notes.some((n) => /Line 2 \(A\).*IS 14544.*IS 13428/.test(n)));
});

test("saved data naming IS 14544 is named, then corrected only on request", () => {
  const d = data({ params: [param({ standardCode: "IS 14544" })] });
  d.standardRef.code = "IS 14544";
  const refs = S.legacyStandardRefs(d);
  assert.deepEqual(refs, ["the standard you are working from", "parameter Test parameter A"]);
  assert.equal(d.params[0].standardCode, "IS 14544"); // naming changes nothing
  S.fixLegacyStandard(d);
  assert.equal(d.standardRef.code, "IS 13428");
  assert.equal(d.params[0].standardCode, "IS 13428");
  assert.equal(d.licence.standardCode, "IS 14543");
  assert.deepEqual(S.legacyStandardRefs(d), []);
});

test("IS 14544 typed another way is still found, and a file naming it is not inspector-ready", () => {
  for (const typed of ["IS:14544", "is14544", " IS - 14544 ", "IS 14544:2004"]) {
    assert.ok(S.legacyFix(typed), typed);
  }
  assert.equal(S.legacyFix("IS 14544:2004"), "IS 13428:2004");
  assert.equal(S.legacyFix("IS 145440"), null);
  assert.equal(S.legacyFix("IS 14543"), null);
  const csv = S.blankCsv().trim() + "\nA,chemical,u,max,,1,,c,IS:14544,2013,1,months,src";
  assert.equal(R.parseParamCsv(csv, []).params[0].standardCode, "IS 13428");
  // review 29 Dec 2026: an old register still naming IS 14544 exported "Inspector-ready: yes"
  const d = data({ params: [param({ standardCode: "IS:14544" })], tests: [entry({ testedOn: "2026-12-12" })] });
  let a = R.assess(d, TODAY);
  assert.equal(a.inspectorReady, false);
  assert.ok(a.blockers.some((b) => /still names IS 14544 \(parameter Test parameter A\)/.test(b)));
  S.fixLegacyStandard(d);
  a = R.assess(d, TODAY);
  assert.equal(a.inspectorReady, true);
});

test("the file says it is not the FSSAI scheme's own record forms", () => {
  const d = data({ params: [param()], tests: [entry({ testedOn: "2026-12-12" })] });
  const txt = S.complianceText(S.complianceFile(d, R.assess(d, TODAY), TODAY));
  assert.match(txt, /Neither BIS nor FSSAI prescribes this file/);
  assert.match(txt, /Forms 1 to 6/);
  assert.doesNotMatch(txt, /certification officer/);
});

/* ======================= BIS licence: mandatory before 17 Oct 2024, by choice from then ======================= */

test("the BIS licence binds every bottler up to 16 Oct 2024 and only ISI-mark users from 17 Oct 2024", () => {
  const noIsi = Object.assign({}, data().licence, { usesIsiMark: false, number: "" });
  assert.equal(R.licenceApplies(noIsi, "2024-10-16").applies, true);
  assert.equal(R.licenceApplies(noIsi, "2024-10-17").applies, false);
  const last = R.licenceStatus(noIsi, "2024-10-16", 14);
  assert.ok(last.blockers.some((b) => /No BIS licence number/.test(b)));
  const first = R.licenceStatus(noIsi, "2024-10-17", 14);
  assert.equal(first.state, "not_required");
  assert.deepEqual(first.blockers, []);
  assert.match(first.verdict, /do not print the ISI mark/);
});

test("a bottler without the ISI mark can have an inspector-ready file with no licence", () => {
  const d = data({ params: [param()], tests: [entry({ testedOn: "2026-12-12" })] });
  d.licence = Object.assign(S.emptyData().licence, { usesIsiMark: false });
  const a = R.assess(d, TODAY);
  assert.deepEqual(a.blockers, []);
  assert.equal(a.inspectorReady, true);
  assert.match(S.complianceText(S.complianceFile(d, a, TODAY)), /not required: ISI mark not used/);
});

test("an ISI-mark user still needs a valid licence; an unanswered question with no licence blocks", () => {
  const yes = Object.assign(S.emptyData().licence, { usesIsiMark: true });
  assert.ok(R.licenceStatus(yes, TODAY, 14).blockers.some((b) => /No BIS licence number/.test(b)));
  const unanswered = R.licenceStatus(S.emptyData().licence, TODAY, 14);
  assert.equal(unanswered.state, "unanswered");
  assert.ok(unanswered.blockers.some((b) => /Say whether you print the ISI mark/.test(b)));
  // a saved file from before the question existed, with a licence entered: checked as before, and told
  const saved = R.licenceStatus(data().licence, TODAY, 14);
  assert.equal(saved.state, "valid");
  assert.equal(saved.assumed, true);
  assert.match(saved.applicabilityNote, /have not said whether you print the ISI mark/);
});

test("the FSSAI Scheme of Testing is stated from 1 Jan 2026, not before", () => {
  assert.ok(!S.rulesOn("2025-12-31").some((r) => r.id === "fssaiScheme"));
  const on = S.rulesOn("2026-01-01");
  assert.ok(on.some((r) => r.id === "fssaiScheme" && r.checklist.some((c) => /Microbiological tests: once a month/.test(c))));
  assert.ok(on.every((r) => /fssai\.gov\.in/.test(r.source)));
  assert.equal(S.rulesOn("2024-10-16")[0].id, "bisMandatory");
  assert.equal(S.rulesOn("2024-10-17")[0].id, "bisVoluntary");
  const d = data({ params: [param()], tests: [entry({ testedOn: "2026-12-12" })] });
  const txt = S.complianceText(S.complianceFile(d, R.assess(d, TODAY), TODAY));
  assert.match(txt, /RULES APPLIED ON 2026-12-15/);
  assert.match(txt, /Scheme of Testing/);
});

test("a file without the expected header is refused, not guessed at", () => {
  const out = R.parseParamCsv("name,limit\nA,0.01", []);
  assert.equal(out.params.length, 0);
  assert.match(out.errors[0], /header row is missing/);
  assert.equal(R.parseParamCsv("", []).params.length, 0);
  assert.match(R.parseParamCsv("", []).errors[0], /No header row/);
});

test("quoted commas survive a round trip and ids stay unique", () => {
  const txt = S.blankCsv().trim() + '\n"A, with comma",chemical,u,max,,1,,c,IS 14543,2016,1,months,src\nA with comma,chemical,u,max,,2,,c,IS 14543,2016,1,months,src';
  const out = R.parseParamCsv(txt, ["a-with-comma"]);
  assert.equal(out.params[0].name, "A, with comma");
  assert.equal(out.params[0].id, "a-with-comma-2");
  assert.equal(out.params[1].id, "a-with-comma-3");
  const round = R.parseParamCsv(R.paramsToCsv(out.params), []);
  assert.equal(round.params.length, 2);
  assert.equal(round.params[0].name, "A, with comma");
  assert.equal(round.params[0].limitHigh, "1");
});

/* ======================= the compliance file ======================= */

test("the compliance file counts every category and carries the layout disclaimer", () => {
  const ps = [param({ id: "a", name: "A" }), param({ id: "z", name: "Z" })];
  const d = data({ params: ps, tests: [entry({ paramId: "a", testedOn: "2026-12-12" })] });
  const a = R.assess(d, TODAY);
  const f = S.complianceFile(d, a, TODAY);
  assert.equal(f.layout, "openmsme-water-compliance-file-v1");
  assert.match(f.layout_disclaimer, /THIS TOOL'S OWN WORKING LAYOUT/);
  assert.match(f.layout_disclaimer, /Neither BIS nor FSSAI prescribes/);
  assert.equal(f.inspector_ready, false);
  assert.match(f.status, /DRAFT/);
  assert.equal(f.counts.never_tested, 1);
  assert.equal(f.counts.passed, 1);
  assert.equal(f.parameters.length, 2);
  assert.equal(f.parameters[1].status, "never_tested");
  assert.equal(f.parameters[0].limit_confirmed, true);
  const txt = S.complianceText(f);
  assert.match(txt, /Inspector-ready   : NO/);
  assert.match(txt, /Never tested/);
  assert.match(txt, /WHY THIS FILE IS NOT INSPECTOR-READY/);
  assert.match(txt, /limit source   : IS 14543, ed\. operator's copy, clause X\.Y \[confirmed\]/);
  assert.match(txt, /certify anything/);
});

test("a fully tested, fully confirmed file can be marked inspector-ready", () => {
  const d = data({ params: [param()], tests: [entry({ testedOn: "2026-12-12" })] });
  const a = R.assess(d, TODAY);
  assert.equal(a.blockers.length, 0);
  assert.equal(a.inspectorReady, true);
  const f = S.complianceFile(d, a, TODAY);
  assert.equal(f.inspector_ready, true);
  assert.match(S.complianceText(f), /Inspector-ready   : yes/);
});

/* ======================= what the tool must NOT ship (guards) ======================= */

test("the shipped data file carries no parameter, no limit and no frequency", () => {
  const d = S.emptyData();
  assert.deepEqual(d.params, []);
  assert.deepEqual(d.tests, []);
  assert.equal(d.standardRef.code, "");
  assert.equal(d.standardRef.confirmed, false);
  assert.equal(d.licence.feeMinor, null);
  assert.equal(d.licence.validityConfirmed, false);
  assert.equal(d.licence.feeConfirmed, false);
  const p = S.emptyParam();
  assert.equal(p.limitLow, "");
  assert.equal(p.limitHigh, "");
  assert.equal(p.absenceBasis, "");
  assert.equal(p.freqN, "");
  assert.equal(p.freqUnit, "");
  assert.equal(p.limitConfirmed, false);
  assert.equal(p.freqConfirmed, false);
});

test("the standards are named by number only, mineral water as IS 13428", () => {
  assert.deepEqual(S.STANDARDS.map((s) => s.code), ["IS 14543", "IS 13428", "FSS 2.10.8", "FSS 2.10.7"]);
  assert.match(S.STANDARDS[1].what, /mineral water/);
  const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "assets", "standard.js"), "utf8");
  // No parameter table can hide in the data file: no row-shaped numbers with units.
  assert.equal(/\d+(\.\d+)?\s*(mg\/l|mg\/L|ug\/l|µg\/l|cfu|CFU|MPN|NTU|ppm)/.test(src), false);
  assert.equal(/colifor|E\.?\s?coli|arsenic|fluoride|pseudomonas|cadmium|mercury/i.test(src), false);
});
