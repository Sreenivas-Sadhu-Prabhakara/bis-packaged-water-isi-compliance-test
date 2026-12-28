/* bis-packaged-water-isi-compliance-test — the engine.
 *
 * Pure functions only: no DOM, no storage, no network. Everything the tool asserts about a
 * parameter is computed here from (a) the parameter set the operator loaded from their own copy of
 * the standard and (b) the append-only test register. This file holds NO parameter, NO limit and
 * NO frequency of its own — see assets/standard.js for why.
 *
 * Arithmetic rules:
 *   - dates are ISO yyyy-mm-dd strings compared and advanced in UTC, so no timezone can move a
 *     due date by a day;
 *   - results and limits are compared as exact decimal strings (digit by digit), never as floats,
 *     because 0.1 + 0.2 is not 0.3 and a limit is a legal boundary;
 *   - the marking fee is integer paise.
 *
 * Loaded as a browser global (window.WaterRegister) and as a CommonJS module for node --test.
 */
(function (root, STD) {
  "use strict";

  /* ============================== dates ============================== */

  var DAY_MS = 86400000;

  function isISO(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ""))) return false;
    var p = String(s).split("-");
    var y = +p[0], m = +p[1], d = +p[2];
    if (m < 1 || m > 12 || d < 1) return false;
    return d <= daysInMonth(y, m);
  }

  function daysInMonth(y, m) {
    return [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28,
      31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  }

  function pad(n, w) { var s = String(n); while (s.length < w) s = "0" + s; return s; }
  function iso(y, m, d) { return pad(y, 4) + "-" + pad(m, 2) + "-" + pad(d, 2); }
  function utc(s) { var p = s.split("-"); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }

  function addDays(s, n) {
    var t = new Date(utc(s) + n * DAY_MS);
    return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
  }

  /* Calendar months: 31 Jan + 1 month = 28/29 Feb, not 2/3 March. */
  function addMonths(s, n) {
    var p = s.split("-"), y = +p[0], m = +p[1], d = +p[2];
    var total = y * 12 + (m - 1) + n;
    var ny = Math.floor(total / 12), nm = (total % 12 + 12) % 12 + 1;
    return iso(ny, nm, Math.min(d, daysInMonth(ny, nm)));
  }

  function addFreq(s, n, unit) {
    if (!isISO(s) || !(n > 0)) return null;
    if (unit === "days") return addDays(s, n);
    if (unit === "weeks") return addDays(s, n * 7);
    if (unit === "months") return addMonths(s, n);
    if (unit === "years") return addMonths(s, n * 12);
    return null;
  }

  function daysBetween(a, b) { return Math.round((utc(b) - utc(a)) / DAY_MS); }

  var WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  function weekdayName(s) { return WEEKDAYS[new Date(utc(s)).getUTCDay()]; }
  function isWeekend(s) { var d = new Date(utc(s)).getUTCDay(); return d === 0 || d === 6; }

  /* ============================== exact decimals ============================== */

  /* "<0.001" is how a lab reports a result below its limit of quantification. It is kept as a
     bound, never silently turned into a number, because "<0.05" against a maximum of 0.01 proves
     nothing and must not read as a pass. */
  function parseDec(s) {
    var t = String(s == null ? "" : s).trim().replace(/,/g, "");
    if (!t) return { ok: false, empty: true, error: "no value" };
    var lt = false, gt = false;
    if (t.charAt(0) === "<") { lt = true; t = t.slice(1).trim(); }
    else if (t.charAt(0) === ">") { gt = true; t = t.slice(1).trim(); }
    var m = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(t);
    if (!m) return { ok: false, error: "“" + String(s).trim() + "” is not a plain decimal number" };
    if (m[1] === "-") return { ok: false, error: "“" + String(s).trim() + "” is negative" };
    return {
      ok: true, lt: lt, gt: gt,
      int: m[2].replace(/^0+(?=\d)/, ""),
      frac: (m[3] || "").replace(/0+$/, ""),
      text: String(s).trim()
    };
  }

  /* -1 / 0 / 1 comparing two parsed decimals exactly. Bounds (< >) are ignored here; the caller
     decides what a bound can and cannot prove. */
  function cmpDec(a, b) {
    if (a.int.length !== b.int.length) return a.int.length < b.int.length ? -1 : 1;
    if (a.int !== b.int) return a.int < b.int ? -1 : 1;
    var w = Math.max(a.frac.length, b.frac.length);
    var fa = a.frac + new Array(w - a.frac.length + 1).join("0");
    var fb = b.frac + new Array(w - b.frac.length + 1).join("0");
    if (fa === fb) return 0;
    return fa < fb ? -1 : 1;
  }

  /* ============================== money (paise) ============================== */

  function parseMinor(s, dp) {
    var t = String(s == null ? "" : s).trim().replace(/[₹,\s]/g, "");
    if (!t) return { empty: true, minor: null };
    var m = /^(\d+)(?:\.(\d*))?$/.exec(t);
    if (!m) return { error: "“" + String(s).trim() + "” is not a number" };
    var frac = m[2] || "";
    if (frac.length > dp) return { error: "more than " + dp + " decimal places" };
    while (frac.length < dp) frac += "0";
    return { minor: parseInt(m[1] + frac, 10) };
  }

  function groupIndian(digits) {
    if (digits.length <= 3) return digits;
    var head = digits.slice(0, -3), tail = digits.slice(-3), out = "";
    while (head.length > 2) { out = "," + head.slice(-2) + out; head = head.slice(0, -2); }
    return head + out + "," + tail;
  }

  function formatMinor(minor, dp) {
    if (minor === null || minor === undefined) return "";
    var s = String(minor);
    while (s.length <= dp) s = "0" + s;
    var whole = dp ? s.slice(0, -dp) : s;
    return groupIndian(whole) + (dp ? "." + s.slice(-dp) : "");
  }

  /* ============================== CSV (the one import/export shape) ============================== */

  function splitCsvLine(line) {
    var out = [], cur = "", q = false;
    for (var i = 0; i < line.length; i++) {
      var c = line.charAt(i);
      if (q) {
        if (c === '"') { if (line.charAt(i + 1) === '"') { cur += '"'; i++; } else q = false; }
        else cur += c;
      } else if (c === '"') q = true;
      else if (c === ",") { out.push(cur); cur = ""; }
      else cur += c;
    }
    out.push(cur);
    return out.map(function (s) { return s.trim(); });
  }

  function csvCell(s) {
    s = String(s == null ? "" : s);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function slug(s, taken) {
    var base = String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "param";
    var id = base, n = 2;
    while (taken[id]) { id = base + "-" + n; n++; }
    taken[id] = true;
    return id;
  }

  var KIND_IDS = { max: 1, min: 1, range: 1, absent: 1 };
  var CAT_IDS = { chemical: 1, microbiological: 1, other: 1 };
  var UNIT_IDS = { days: 1, weeks: 1, months: 1, years: 1 };

  /* Parses the operator's parameter file. Every rejected row is reported by line number — a row
     this tool cannot read is never skipped quietly, because a dropped row is a parameter that
     would then read as "never tested" at best and vanish at worst. */
  function parseParamCsv(text, existingIds) {
    var lines = String(text || "").split(/\r\n|\r|\n/);
    var keys = STD.CSV_COLUMNS.map(function (c) { return c.key; });
    var taken = {}, i;
    for (i = 0; i < (existingIds || []).length; i++) taken[existingIds[i]] = true;

    var header = null, params = [], errors = [], notes = [], seen = 0;
    for (i = 0; i < lines.length; i++) {
      var raw = lines[i];
      if (!raw.trim() || raw.trim().charAt(0) === "#") continue;
      var cells = splitCsvLine(raw);
      if (!header) {
        header = cells.map(function (c) { return c.toLowerCase(); });
        var missing = keys.filter(function (k) { return header.indexOf(k) === -1; });
        if (missing.length) {
          return { params: [], errors: ["The header row is missing: " + missing.join(", ") +
            ". Download the blank template and fill it in."], header: false };
        }
        continue;
      }
      seen++;
      var get = function (k) { var x = header.indexOf(k); return x === -1 ? "" : (cells[x] || ""); };
      var name = get("parameter");
      if (!name) { errors.push("Line " + (i + 1) + ": no parameter name — row rejected."); continue; }

      var cat = get("category").toLowerCase();
      if (!CAT_IDS[cat]) {
        errors.push("Line " + (i + 1) + " (" + name + "): category “" + get("category") +
          "” is not chemical, microbiological or other — row rejected.");
        continue;
      }
      var kind = get("limit_kind").toLowerCase();
      if (!KIND_IDS[kind]) {
        errors.push("Line " + (i + 1) + " (" + name + "): limit_kind “" + get("limit_kind") +
          "” is not max, min, range or absent — row rejected.");
        continue;
      }
      var fu = get("frequency_unit").toLowerCase();
      if (fu && !UNIT_IDS[fu]) {
        errors.push("Line " + (i + 1) + " (" + name + "): frequency_unit “" + get("frequency_unit") +
          "” is not days, weeks, months or years — row rejected.");
        continue;
      }
      var fn = get("frequency_number").trim();
      if (fn && !/^\d+$/.test(fn)) {
        errors.push("Line " + (i + 1) + " (" + name + "): frequency_number “" + fn +
          "” is not a whole number — row rejected.");
        continue;
      }

      var p = STD.emptyParam();
      p.id = slug(name, taken);
      p.name = name;
      p.category = cat;
      p.unit = get("unit");
      p.limitKind = kind;
      p.limitLow = get("limit_low");
      p.limitHigh = get("limit_high");
      p.absenceBasis = get("absence_basis");
      p.clause = get("clause");
      p.standardCode = get("standard");
      var fixedCode = STD.legacyFix(p.standardCode);
      if (fixedCode) {
        notes.push("Line " + (i + 1) + " (" + name + "): standard “" + p.standardCode + "” read as " +
          fixedCode + " — packaged natural mineral water is IS 13428, not IS 14544.");
        p.standardCode = fixedCode;
      }
      p.edition = get("edition");
      p.freqN = fn;
      p.freqUnit = fn && fu ? fu : (fu && fn ? fu : "");
      p.freqSource = get("frequency_source");
      /* Loaded, never confirmed: the operator ticks each row against their own copy. */
      p.limitConfirmed = false;
      p.freqConfirmed = false;
      params.push(p);
    }

    if (!header) errors.push("No header row found. Download the blank template and fill it in.");
    else if (!seen) errors.push("The file has a header row but no parameter rows.");
    return { params: params, errors: errors, notes: notes, header: !!header };
  }

  function paramsToCsv(params) {
    var keys = STD.CSV_COLUMNS.map(function (c) { return c.key; });
    var map = function (p) {
      return {
        parameter: p.name, category: p.category, unit: p.unit, limit_kind: p.limitKind,
        limit_low: p.limitLow, limit_high: p.limitHigh, absence_basis: p.absenceBasis,
        clause: p.clause, standard: p.standardCode, edition: p.edition,
        frequency_number: p.freqN, frequency_unit: p.freqUnit, frequency_source: p.freqSource
      };
    };
    var out = keys.join(",") + "\n";
    for (var i = 0; i < params.length; i++) {
      var r = map(params[i]);
      out += keys.map(function (k) { return csvCell(r[k]); }).join(",") + "\n";
    }
    return out;
  }

  /* ============================== reading a limit and a result ============================== */

  function withUnit(v, unit) { return unit ? v + " " + unit : v; }

  /* The limit this tool will compare a result against, in words. If the operator has not loaded
     the figure the limit needs, this fails — it never falls back to a default, because there is no
     safe default for a limit on drinking water. */
  function limitText(p) {
    var lo = parseDec(p.limitLow), hi = parseDec(p.limitHigh);
    if (p.limitKind === "max") {
      if (!hi.ok) return { ok: false, text: "(no upper limit loaded)", error: "no upper limit loaded for “" + p.name + "”" + (hi.empty ? "" : ": " + hi.error) };
      return { ok: true, text: "not more than " + withUnit(hi.text, p.unit) };
    }
    if (p.limitKind === "min") {
      if (!lo.ok) return { ok: false, text: "(no lower limit loaded)", error: "no lower limit loaded for “" + p.name + "”" + (lo.empty ? "" : ": " + lo.error) };
      return { ok: true, text: "not less than " + withUnit(lo.text, p.unit) };
    }
    if (p.limitKind === "range") {
      if (!lo.ok || !hi.ok) return { ok: false, text: "(incomplete range loaded)", error: "the range for “" + p.name + "” needs both a lower and an upper figure" };
      if (cmpDec(lo, hi) > 0) return { ok: false, text: "(invalid range)", error: "the range for “" + p.name + "” has its lower figure above its upper figure" };
      return { ok: true, text: withUnit(lo.text + " to " + hi.text, p.unit) + ", inclusive" };
    }
    if (p.limitKind === "absent") {
      if (!String(p.absenceBasis || "").trim()) return { ok: false, text: "(no sample volume loaded)", error: "“" + p.name + "” is set to absence but no sample volume was loaded" };
      return { ok: true, text: "shall be absent in " + String(p.absenceBasis).trim() };
    }
    return { ok: false, text: "(unknown limit kind)", error: "“" + p.name + "” has an unknown limit kind" };
  }

  function resultText(p, t) {
    if (!t) return "no test recorded";
    if (t.resultKind === "absent") return "absent" + (p && p.absenceBasis ? " in " + p.absenceBasis : "");
    if (t.resultKind === "present") return "PRESENT / detected";
    return withUnit(String(t.resultValue || "").trim(), p ? p.unit : "");
  }

  /* "pass" | "fail" | "unknown" — a bound such as "<0.05" can prove a pass, prove a fail, or prove
     nothing at all; "nothing at all" is never rounded towards a pass. */
  function atMost(r, hi) {
    var c = cmpDec(r, hi);
    if (r.lt) return c <= 0 ? "pass" : "unknown";
    if (r.gt) return c >= 0 ? "fail" : "unknown";
    return c <= 0 ? "pass" : "fail";
  }
  function atLeast(r, lo) {
    var c = cmpDec(r, lo);
    if (r.lt) return c <= 0 ? "fail" : "unknown";
    if (r.gt) return c >= 0 ? "pass" : "unknown";
    return c >= 0 ? "pass" : "fail";
  }

  /* Judges ONE result against ONE loaded limit. A result outside the limit is a failure whatever
     the confirmation state of that limit: that direction is never unsafe. */
  function judge(p, t) {
    var lt = limitText(p);
    if (!lt.ok) return { state: "error", reason: "Cannot judge this result: " + lt.error + ".", limit: lt.text };

    if (t.resultKind === "absent" || t.resultKind === "present") {
      if (p.limitKind !== "absent") {
        return { state: "error", limit: lt.text, reason: "The result was recorded as " + t.resultKind +
          " but the limit loaded for this parameter is a number. Record a measured value, or correct the limit." };
      }
      if (t.resultKind === "present") return { state: "fail", limit: lt.text, reason: "Detected where the loaded limit requires absence." };
      return { state: "pass", limit: lt.text, reason: "Absent, as the loaded limit requires." };
    }

    if (p.limitKind === "absent") {
      return { state: "error", limit: lt.text, reason: "A measured value was recorded but the limit " +
        "loaded for this parameter is stated as absence in a sample volume. Record Absent or Present, or correct the limit." };
    }

    var r = parseDec(t.resultValue);
    if (!r.ok) return { state: "error", limit: lt.text, reason: "The result " + (r.empty ? "is blank" : r.error) + ", so it cannot be compared with the limit." };

    var lo = parseDec(p.limitLow), hi = parseDec(p.limitHigh), a, b;
    if (p.limitKind === "max") a = atMost(r, hi);
    else if (p.limitKind === "min") a = atLeast(r, lo);
    else { a = atMost(r, hi); b = atLeast(r, lo); a = (a === "fail" || b === "fail") ? "fail" : (a === "unknown" || b === "unknown") ? "unknown" : "pass"; }

    if (a === "fail") return { state: "fail", limit: lt.text, reason: "Outside the limit loaded for this parameter." };
    if (a === "unknown") {
      return { state: "error", limit: lt.text, reason: "The lab reported a bound (" + r.text +
        ") that does not settle the question against this limit. Ask the lab for a result quantified below the limit." };
    }
    return { state: "pass", limit: lt.text, reason: "Within the limit loaded for this parameter." };
  }

  /* ============================== the append-only register ============================== */

  /* Entries are never edited or deleted. A correction is a later entry naming the one it replaces,
     so the effective result for a parameter is derived by replaying the register, never stored. */
  function history(tests) {
    var superseded = {}, byParam = {}, i;
    for (i = 0; i < tests.length; i++) {
      if (tests[i].supersedes) superseded[tests[i].supersedes] = true;
    }
    var sup = [];
    for (i = 0; i < tests.length; i++) {
      var t = tests[i];
      if (superseded[t.id]) { sup.push(t.id); continue; }
      (byParam[t.paramId] = byParam[t.paramId] || []).push(t);
    }
    Object.keys(byParam).forEach(function (k) {
      byParam[k].sort(function (x, y) {
        var a = String(x.testedOn || ""), b = String(y.testedOn || "");
        return a === b ? (x.seq - y.seq) : (a < b ? -1 : 1);
      });
    });
    return { byParam: byParam, superseded: sup, supersededMap: superseded };
  }

  /* ============================== licence and marking fee ============================== */

  /* Does a BIS licence have to be valid on this day? Before RULES.bisVoluntary.from: yes, for every
     bottler. From it: only for a bottler that prints the ISI mark. Unanswered with a licence number
     entered reads as yes (the file was built that way before the question existed) and says so;
     unanswered with no licence is a blocker the operator settles with one answer. */
  function licenceApplies(lic, dayISO) {
    var R = STD.RULES.bisVoluntary;
    if (String(dayISO) < R.from) return { applies: true, note: R.before };
    if (lic.usesIsiMark === true) return { applies: true, note: "You print the ISI mark, so the BIS licence must be valid. " + R.text };
    if (lic.usesIsiMark === false) return { applies: false, note: R.text };
    if (String(lic.number || "").trim()) {
      return { applies: true, assumed: true, note: "You have not said whether you print the ISI mark; because a licence number is entered, " +
        "this file treats it as yes and checks the licence. " + R.text + " Answer the question to settle it." };
    }
    return { applies: null, note: R.text };
  }

  function licenceStatus(lic, todayISO, leadDays) {
    var ap = licenceApplies(lic, todayISO);
    if (ap.applies !== true) {
      var notNeeded = ap.applies === false;
      return {
        number: lic.number, standardCode: lic.standardCode, grantedOn: lic.grantedOn, expiresOn: lic.expiresOn,
        validitySource: lic.validitySource, validityConfirmed: !!lic.validityConfirmed, feeConfirmed: !!lic.feeConfirmed, feeSource: lic.feeSource,
        applies: ap.applies, applicabilityNote: ap.note,
        state: notNeeded ? "not_required" : "unanswered",
        verdict: notNeeded ? "Not required: you do not print the ISI mark. " + ap.note
          : "Say whether you print the ISI mark. " + ap.note,
        daysText: "", feeText: notNeeded ? "not required" : "not entered",
        feeState: notNeeded ? "not_required" : "missing", feeVerdict: "",
        blockers: notNeeded ? [] : ["Say whether you print the ISI mark: since 17 October 2024 a BIS licence is needed only if you do."]
      };
    }
    var out = {
      applies: true, applicabilityNote: ap.note, assumed: !!ap.assumed,
      number: lic.number, standardCode: lic.standardCode,
      grantedOn: lic.grantedOn, expiresOn: lic.expiresOn,
      validitySource: lic.validitySource, validityConfirmed: !!lic.validityConfirmed,
      state: "missing", verdict: "", daysText: "",
      feeText: "not entered", feeState: "missing", feeVerdict: "", feeConfirmed: !!lic.feeConfirmed,
      feeSource: lic.feeSource, blockers: []
    };

    if (!String(lic.number || "").trim()) {
      out.verdict = "No BIS licence number entered. The ISI mark on the bottle rests on that licence; this tool cannot see it.";
      out.blockers.push("No BIS licence number entered.");
    } else if (!isISO(lic.expiresOn)) {
      out.state = "no_expiry";
      out.verdict = "Licence " + lic.number + " has no expiry date entered, so its validity cannot be checked. Enter the expiry date from the licence document itself.";
      out.blockers.push("The licence has no expiry date entered, so its validity is unknown — not valid.");
    } else {
      var d = daysBetween(todayISO, lic.expiresOn);
      if (d < 0) {
        out.state = "expired";
        out.daysText = "expired " + (-d) + " day" + (-d === 1 ? "" : "s") + " ago";
        out.verdict = "Licence " + lic.number + " EXPIRED on " + lic.expiresOn + " (" + out.daysText + "). Tests being current does not keep the mark alive.";
        out.blockers.push("The BIS licence expired on " + lic.expiresOn + ".");
      } else if (d <= leadDays) {
        out.state = "expiring";
        out.daysText = d === 0 ? "expires today" : "expires in " + d + " day" + (d === 1 ? "" : "s");
        out.verdict = "Licence " + lic.number + " " + out.daysText + " (" + lic.expiresOn + ").";
        out.blockers.push("The BIS licence " + out.daysText + " (" + lic.expiresOn + ").");
      } else {
        out.state = "valid";
        out.daysText = "expires in " + d + " days";
        out.verdict = "Licence " + lic.number + " runs to " + lic.expiresOn + " (" + out.daysText + ").";
      }
      if (!out.validityConfirmed) {
        out.blockers.push("The licence validity period is entered but not confirmed against the licence document. It is a parameter in this tool, not a figure this tool knows.");
      }
    }

    if (lic.feeMinor === null || lic.feeMinor === undefined) {
      out.feeVerdict = "No marking fee recorded. The marking fee and the period it covers are not figures this tool knows — enter them from your own BIS demand or receipt.";
      out.blockers.push("No BIS marking fee recorded.");
    } else {
      out.feeText = "₹ " + formatMinor(lic.feeMinor, 2) +
        (lic.feePaidOn ? " paid on " + lic.feePaidOn : " (no payment date)") +
        (isISO(lic.feeCoversUntil) ? ", recorded as covering until " + lic.feeCoversUntil : ", no cover-until date entered");
      if (!isISO(lic.feeCoversUntil)) {
        out.feeState = "no_cover";
        out.feeVerdict = "The period this marking fee covers is not entered, so marking-fee validity cannot be checked.";
        out.blockers.push("The period the marking fee covers is not entered — marking-fee validity unknown.");
      } else {
        var f = daysBetween(todayISO, lic.feeCoversUntil);
        if (f < 0) {
          out.feeState = "expired";
          out.feeVerdict = "Marking-fee cover LAPSED on " + lic.feeCoversUntil + " (" + (-f) + " day" + (-f === 1 ? "" : "s") + " ago).";
          out.blockers.push("Marking-fee cover lapsed on " + lic.feeCoversUntil + ".");
        } else if (f <= leadDays) {
          out.feeState = "expiring";
          out.feeVerdict = "Marking-fee cover ends " + (f === 0 ? "today" : "in " + f + " day" + (f === 1 ? "" : "s")) + " (" + lic.feeCoversUntil + ").";
          out.blockers.push("Marking-fee cover ends " + (f === 0 ? "today" : "in " + f + " days") + " (" + lic.feeCoversUntil + ").");
        } else {
          out.feeState = "valid";
          out.feeVerdict = "Marking-fee cover runs to " + lic.feeCoversUntil + " (" + f + " days).";
        }
      }
      if (!out.feeConfirmed) {
        out.blockers.push("The marking fee and the period it covers are entered but not confirmed against your BIS demand or receipt.");
      }
    }
    return out;
  }

  /* ============================== the assessment ============================== */

  function sourceOf(p) {
    var bits = [];
    if (p.standardCode) bits.push(p.standardCode);
    if (p.edition) bits.push("ed. " + p.edition);
    if (p.clause) bits.push("clause " + p.clause);
    return bits.length ? bits.join(", ") : "(no source recorded)";
  }

  function assess(data, todayISO) {
    var lead = Math.max(0, parseInt(data.alerts && data.alerts.leadDays, 10) || 0);
    var esc = Math.max(0, parseInt(data.alerts && data.alerts.escalateAfterDays, 10) || 0);
    var hist = history(data.tests || []);

    if (!isISO(todayISO)) {
      return { loaded: false, reason: "bad date", superseded: hist.superseded, rows: [], counts: null,
        licence: null, inspectorReady: false,
        blockers: ["Today's date could not be read, so nothing was assessed."] };
    }

    if (!(data.params || []).length) {
      return {
        loaded: false, reason: "no standard loaded", superseded: hist.superseded, rows: [],
        counts: null, licence: null, inspectorReady: false,
        blockers: ["No standard loaded. This tool ships no parameter list and no limit of its own, " +
          "so it has assessed nothing. Load the mandated parameters, their permissible limits and " +
          "their test frequencies from your own copy of IS 14543 (packaged drinking water) or IS 13428 " +
          "(packaged natural mineral water), or the FSS standard and the FSSAI Scheme of Testing."]
      };
    }

    var rows = [], counts = { total: 0 }, i;
    for (i = 0; i < STD.STATUSES.length; i++) counts[STD.STATUSES[i].id] = 0;
    var unconfirmedLimits = 0, unconfirmedFreq = 0, missingLimits = 0, dateMuddle = 0;

    for (i = 0; i < data.params.length; i++) {
      var p = data.params[i];
      var h = hist.byParam[p.id] || [];
      var last = h.length ? h[h.length - 1] : null;
      var prev = h.length > 1 ? h[h.length - 2] : null;
      var lt = limitText(p);
      var j = last ? judge(p, last) : null;
      var freqN = parseInt(p.freqN, 10);
      var freqOk = freqN > 0 && !!p.freqUnit;
      var due = (last && freqOk && isISO(last.testedOn)) ? addFreq(last.testedOn, freqN, p.freqUnit) : null;
      var flags = [], status, daysText = "", alert = "ok", daysLeft = null, daysElapsed = null;

      if (!lt.ok) missingLimits++;
      if (!p.limitConfirmed) unconfirmedLimits++;
      if (freqOk && !p.freqConfirmed) unconfirmedFreq++;

      if (j && j.state === "fail") {
        status = "failed";
        alert = "act-now";
      } else if (j && j.state === "error") {
        status = "error";
        alert = "act-now";
      } else if (!last) {
        status = "never_tested";
        alert = "act-now";
        if (!freqOk) flags.push("No test frequency is set for this parameter either, so no due date can be computed.");
        if (!lt.ok) flags.push("No limit is loaded for this parameter, so a result could not be judged even once one is recorded.");
      } else if (!freqOk) {
        status = "no_frequency";
        alert = "set-frequency";
        flags.push("The last test passed, but with no frequency set this tool cannot say whether another is due. It is not reported as up to date.");
      } else if (!isISO(last.testedOn)) {
        status = "error";
        alert = "act-now";
        flags.push("The test date on the latest entry is not a valid date, so no due date could be computed.");
      } else {
        daysLeft = daysBetween(todayISO, due);
        if (daysLeft > 0) {
          status = "passed";
          daysText = "due in " + daysLeft + " day" + (daysLeft === 1 ? "" : "s");
          alert = daysLeft <= lead ? "due-soon" : "ok";
        } else {
          status = "overdue";
          daysElapsed = -daysLeft;
          daysLeft = null;
          daysText = daysElapsed === 0 ? "due today" : "overdue by " + daysElapsed + " day" + (daysElapsed === 1 ? "" : "s");
          alert = daysElapsed > esc ? "escalated" : "overdue";
        }
      }

      if (due && isWeekend(due)) {
        flags.push("The due date " + due + " falls on a " + weekdayName(due) +
          " — your lab may be closed. This tool does not move the date; agree any shift with the officer who inspects you.");
      }
      if (last && prev && freqOk && isISO(prev.testedOn) && isISO(last.testedOn)) {
        var wasDue = addFreq(prev.testedOn, freqN, p.freqUnit);
        if (last.testedOn < wasDue) {
          flags.push("Tested early: performed on " + last.testedOn + ", " +
            daysBetween(last.testedOn, wasDue) + " day(s) before it was due on " + wasDue +
            ". The next due date is counted from the test actually performed, so the schedule moves earlier, never later.");
        }
      }
      if (last && last.supersedes) {
        flags.push("This result is a correction: it supersedes an earlier register entry, which is kept.");
      }
      if (last && isISO(last.sampledOn) && isISO(last.testedOn) && last.sampledOn > last.testedOn) {
        flags.push("The sample date on this entry (" + last.sampledOn + ") is AFTER the test date (" +
          last.testedOn + "). One of the two is wrong — record a correcting entry.");
        dateMuddle++;
      }

      var statusDef = STD.STATUSES.filter(function (s) { return s.id === status; })[0];
      var src = sourceOf(p);
      var rtext = resultText(p, last);
      var verdict;
      if (status === "never_tested") {
        verdict = p.name + ": NEVER TESTED. There is no result to compare with " + lt.text +
          " (" + src + "). No test recorded is not a pass — it is unknown.";
      } else if (status === "no_frequency") {
        verdict = p.name + ": result " + rtext + " was within " + lt.text + " (" + src +
          ") on " + last.testedOn + ", but no test frequency is set, so this tool cannot compute a due date and does not treat this parameter as up to date.";
      } else if (status === "overdue") {
        verdict = p.name + ": last result " + rtext + " was within " + lt.text + " (" + src +
          ") on " + last.testedOn + ", and the next test is " + daysText + " (due " + due + ").";
      } else if (status === "passed") {
        verdict = p.name + ": result " + rtext + " on " + last.testedOn + " is within " + lt.text +
          " (" + src + "). Next test " + daysText + " (due " + due + ").";
      } else if (status === "failed") {
        verdict = p.name + ": result " + rtext + " on " + last.testedOn + " is OUTSIDE " + lt.text +
          " (" + src + "). " + j.reason;
      } else {
        verdict = p.name + ": cannot be assessed. " + ((j && j.reason) || (lt.ok ? "" : lt.error + ".")) +
          " Compared against: " + lt.text + " (" + src + ").";
      }
      verdict += p.limitConfirmed
        ? " That limit is marked confirmed against your copy of the standard."
        : " That limit is UNCONFIRMED — loaded but not yet checked against your copy of the standard.";

      rows.push({
        id: p.id, name: p.name, category: p.category, status: status,
        statusLabel: statusDef ? statusDef.label : status, tone: statusDef ? statusDef.tone : "warn",
        verdict: verdict, resultText: rtext, limitText: lt.text, limitOk: lt.ok,
        limitSource: src, limitConfirmed: !!p.limitConfirmed,
        freqText: freqOk ? "every " + freqN + " " + p.freqUnit : "no frequency set",
        freqSource: p.freqSource || "", freqConfirmed: freqOk ? !!p.freqConfirmed : false,
        lastTestedOn: last ? last.testedOn : "", sampledOn: last ? last.sampledOn : "",
        dueOn: due || "", daysText: daysText, daysLeft: daysLeft, daysElapsed: daysElapsed,
        alert: alert, flags: flags,
        lab: last ? last.lab : "", reportRef: last ? last.reportRef : "",
        lastEntry: last ? last.seq : null
      });
      counts[status]++;
      counts.total++;
    }

    var lic = licenceStatus(data.licence || STD.emptyData().licence, todayISO, lead);
    var blockers = [];

    if (!data.standardRef.confirmed) {
      blockers.push("The standard this parameter set was read from (" +
        (data.standardRef.code || "not named") + (data.standardRef.edition ? " " + data.standardRef.edition : "") +
        ") has not been confirmed as the edition in force.");
    }
    if (counts.never_tested) {
      blockers.push(counts.never_tested + " of " + counts.total + " mandated parameter(s) have NEVER been tested. " +
        "This file cannot be presented as inspector-ready while any mandated parameter is untested.");
    }
    if (counts.failed) blockers.push(counts.failed + " parameter(s) FAILED their loaded limit. Water from this batch is not shown as compliant by this tool.");
    if (counts.overdue) blockers.push(counts.overdue + " parameter(s) are overdue for retest.");
    if (counts.error) blockers.push(counts.error + " parameter(s) could not be assessed at all (unreadable result, missing limit, or a bound the lab's report does not settle).");
    if (counts.no_frequency) blockers.push(counts.no_frequency + " parameter(s) have no test frequency set, so no due date exists for them.");
    if (missingLimits) blockers.push(missingLimits + " parameter(s) have no usable limit loaded.");
    if (unconfirmedLimits) blockers.push(unconfirmedLimits + " limit(s) are loaded but not confirmed against your own copy of the standard.");
    if (unconfirmedFreq) blockers.push(unconfirmedFreq + " test frequency/frequencies are entered but not confirmed. A frequency is a parameter in this tool, not a figure this tool knows.");
    if (dateMuddle) blockers.push(dateMuddle + " entry/entries have a sample date after the test date.");
    var legacy = STD.legacyStandardRefs(data);
    if (legacy.length) {
      blockers.push("Your saved data still names IS 14544 (" + legacy.join("; ") + "). Packaged natural mineral water is " +
        "IS 13428: press “Correct to IS 13428” under section 1 so this file does not name the wrong standard.");
    }
    blockers = blockers.concat(lic.blockers);

    return {
      loaded: true, rows: rows, counts: counts, licence: lic, rules: STD.rulesOn(todayISO),
      superseded: hist.superseded, blockers: blockers,
      inspectorReady: blockers.length === 0,
      unconfirmedLimits: unconfirmedLimits, unconfirmedFreq: unconfirmedFreq,
      missingLimits: missingLimits
    };
  }

  var api = {
    isISO: isISO, daysInMonth: daysInMonth, addDays: addDays, addMonths: addMonths,
    addFreq: addFreq, daysBetween: daysBetween, isWeekend: isWeekend, weekdayName: weekdayName,
    parseDec: parseDec, cmpDec: cmpDec, parseMinor: parseMinor, formatMinor: formatMinor,
    groupIndian: groupIndian, splitCsvLine: splitCsvLine, csvCell: csvCell, slug: slug,
    parseParamCsv: parseParamCsv, paramsToCsv: paramsToCsv,
    limitText: limitText, resultText: resultText, judge: judge,
    history: history, licenceApplies: licenceApplies, licenceStatus: licenceStatus, assess: assess
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.WaterRegister = api;
})(typeof self !== "undefined" ? self : this,
   (typeof module === "object" && module.exports) ? require("./standard.js")
     : (typeof self !== "undefined" ? self : this).WaterStandard);
