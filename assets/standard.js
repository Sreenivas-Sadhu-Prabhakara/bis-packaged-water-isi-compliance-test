/* bis-packaged-water-isi-compliance-test — THE DATA FILE, and the ONLY copy of the file layout.
 *
 * This is drinking water. A wrong permissible limit here would let contaminated water pass as
 * compliant, so this file ships NO parameter list, NO limit value, NO clause number and NO test
 * frequency — not one, not even as an example, because an example gets copied.
 *
 * Two real standards are named here and nowhere else:
 *   IS 14543 — packaged drinking water
 *   IS 14544 — packaged natural mineral water
 * Which parameters they mandate, what the permissible limits are, which clause each sits in and
 * how often each must be tested are table values in those standards. They have been amended. The
 * bottler loads them from THEIR OWN COPY, and every row carries the standard and edition it was
 * read from, shown in the UI beside the verdict it produced.
 *
 * With no parameter set loaded the tool reports "no standard loaded" and assesses nothing. It never
 * reports "all clear" from an empty register: a parameter with no test is its own counted category.
 *
 * FILE_LAYOUT + complianceFile() + complianceText() below are THIS TOOL'S OWN working layout of a
 * compliance file. BIS does not prescribe it and this tool does not claim it does. It lives here,
 * in exactly one place, so that when you check it against what your BIS officer actually asks for
 * you correct it once.
 *
 * Loaded as a browser global (window.WaterStandard) and as a CommonJS module for node --test.
 */
(function (root) {
  "use strict";

  /* The two standards, by number only. No content from either is reproduced. */
  var STANDARDS = [
    { code: "IS 14543", what: "packaged drinking water" },
    { code: "IS 14544", what: "packaged natural mineral water" }
  ];

  var CATEGORIES = [
    { id: "chemical", label: "Chemical" },
    { id: "microbiological", label: "Microbiological" },
    { id: "other", label: "Other / physical" }
  ];

  /* How a loaded limit is written. The operator picks the shape; the values are theirs.
     "absent" covers a limit expressed as absence in a stated sample volume — the volume is the
     operator's text, taken from their copy of the standard, not supplied here. */
  var LIMIT_KINDS = [
    { id: "max", label: "Not more than (result ≤ limit)" },
    { id: "min", label: "Not less than (result ≥ limit)" },
    { id: "range", label: "Between two values (inclusive)" },
    { id: "absent", label: "Shall be absent in a stated sample volume" }
  ];

  var FREQ_UNITS = [
    { id: "days", label: "days" },
    { id: "weeks", label: "weeks" },
    { id: "months", label: "months" },
    { id: "years", label: "years" }
  ];

  var RESULT_KINDS = [
    { id: "value", label: "Measured value" },
    { id: "absent", label: "Absent (not detected in the sample volume)" },
    { id: "present", label: "Present / detected" }
  ];

  /* Status ids the engine produces, in the order they are counted and shown. Every one of them is
     a distinct line in the compliance file: "untested" and "overdue" are never folded into a pass. */
  var STATUSES = [
    { id: "error",        label: "Cannot be assessed",    tone: "bad"  },
    { id: "failed",       label: "Tested — FAILED",  tone: "bad"  },
    { id: "never_tested", label: "Never tested",          tone: "bad"  },
    { id: "no_frequency", label: "No frequency set",      tone: "warn" },
    { id: "overdue",      label: "Overdue",               tone: "bad"  },
    { id: "passed",       label: "Tested — passed",  tone: "ok"   }
  ];

  /* The import / blank-export shape. One format both ways, so a blank export is a valid import.
     Shipped empty: the template is the header row and nothing else. */
  var CSV_COLUMNS = [
    { key: "parameter",        note: "name of the parameter, as your copy of the standard writes it" },
    { key: "category",         note: "chemical | microbiological | other" },
    { key: "unit",             note: "unit the limit is expressed in, e.g. the unit printed in your table" },
    { key: "limit_kind",       note: "max | min | range | absent" },
    { key: "limit_low",        note: "for min and range: the lower figure. Decimal, no unit" },
    { key: "limit_high",       note: "for max and range: the upper figure. Decimal, no unit" },
    { key: "absence_basis",    note: "for absent: the sample volume your standard states" },
    { key: "clause",           note: "clause / table reference the limit was read from" },
    { key: "standard",         note: "IS 14543 or IS 14544 (or the standard you read)" },
    { key: "edition",          note: "edition / year / amendment of that standard" },
    { key: "frequency_number", note: "how often the test is required — the number" },
    { key: "frequency_unit",   note: "days | weeks | months | years" },
    { key: "frequency_source", note: "where that frequency comes from in your copy" }
  ];

  /* THIS TOOL'S OWN working layout of the compliance file. Not a BIS format. */
  var FILE_LAYOUT = {
    id: "openmsme-water-compliance-file-v1",
    disclaimer: "THIS TOOL'S OWN WORKING LAYOUT. BIS does not prescribe this file. Check it " +
      "against what your certification officer asks for before you present it.",
    sections: ["header", "standard", "licence", "counts", "parameters", "blockers", "register"]
  };

  function emptyData() {
    return {
      version: "bis-water-store-v1",
      plant: { name: "", address: "", scope: "" },
      standardRef: { code: "", edition: "", note: "", confirmed: false },
      params: [],
      tests: [],
      seq: 0,
      licence: {
        number: "", standardCode: "", grantedOn: "", expiresOn: "",
        validitySource: "", validityConfirmed: false,
        feeMinor: null, feePaidOn: "", feeCoversUntil: "",
        feeSource: "", feeConfirmed: false
      },
      /* This tool's own alert policy, set by you. Not a BIS escalation rule. */
      alerts: { leadDays: 14, escalateAfterDays: 7 }
    };
  }

  function emptyParam() {
    return {
      id: "", name: "", category: "chemical", unit: "",
      limitKind: "max", limitLow: "", limitHigh: "", absenceBasis: "",
      clause: "", standardCode: "", edition: "", limitConfirmed: false,
      freqN: "", freqUnit: "", freqSource: "", freqConfirmed: false
    };
  }

  /* ---- the compliance file ---------------------------------------------------------------
     Built from an assessment the engine has already computed. Nothing is decided here; this
     function only decides WHERE things sit in the file. */
  function complianceFile(data, assessment, todayISO) {
    var file = {
      layout: FILE_LAYOUT.id,
      layout_disclaimer: FILE_LAYOUT.disclaimer,
      generated_on: todayISO,
      inspector_ready: false,
      status: "DRAFT — not inspector-ready",
      bottler: { name: data.plant.name, address: data.plant.address, scope: data.plant.scope },
      standard: {
        code: data.standardRef.code, edition: data.standardRef.edition,
        note: data.standardRef.note,
        confirmed_by_operator: !!data.standardRef.confirmed
      },
      licence: null, counts: null, parameters: [], blockers: [], register: []
    };

    if (!assessment.loaded) {
      file.status = "NO STANDARD LOADED — nothing assessed";
      file.blockers = assessment.blockers.slice();
      return file;
    }

    file.inspector_ready = !!assessment.inspectorReady;
    file.status = assessment.inspectorReady
      ? "All mandated parameters tested and within the limits loaded and confirmed below"
      : "DRAFT — not inspector-ready";
    file.licence = assessment.licence;
    file.counts = assessment.counts;
    file.blockers = assessment.blockers.slice();

    file.parameters = assessment.rows.map(function (r) {
      return {
        parameter: r.name,
        category: r.category,
        status: r.status,
        status_label: r.statusLabel,
        verdict: r.verdict,
        result: r.resultText,
        compared_against: r.limitText,
        limit_source: r.limitSource,
        limit_confirmed: r.limitConfirmed,
        frequency: r.freqText,
        frequency_source: r.freqSource,
        frequency_confirmed: r.freqConfirmed,
        last_tested_on: r.lastTestedOn,
        next_due_on: r.dueOn,
        days: r.daysText,
        alert: r.alert,
        lab: r.lab,
        report_ref: r.reportRef,
        notes: r.flags
      };
    });

    file.register = data.tests.map(function (t) {
      return {
        entry: t.seq,
        parameter_id: t.paramId,
        sampled_on: t.sampledOn,
        tested_on: t.testedOn,
        recorded_at: t.recordedAt,
        lab: t.lab,
        report_ref: t.reportRef,
        result: t.resultKind === "value" ? t.resultValue : t.resultKind,
        supersedes_entry: t.supersedes || null,
        superseded: assessment.superseded.indexOf(t.id) !== -1,
        note: t.note
      };
    });

    return file;
  }

  /* Plain-text rendering of the same layout, for printing or pasting into a letter. */
  function complianceText(file) {
    var L = [];
    function line(s) { L.push(s === undefined ? "" : s); }
    function rule() { line("-".repeat(78)); }

    line("PACKAGED WATER — TEST COMPLIANCE FILE");
    line(file.layout_disclaimer);
    rule();
    line("Generated on      : " + file.generated_on);
    line("Status            : " + file.status);
    line("Inspector-ready   : " + (file.inspector_ready ? "yes" : "NO"));
    line("Bottler           : " + (file.bottler.name || "(not entered)"));
    line("Address           : " + (file.bottler.address || "(not entered)"));
    line("Scope             : " + (file.bottler.scope || "(not entered)"));
    line("Standard          : " + (file.standard.code || "(none loaded)") +
      (file.standard.edition ? " / " + file.standard.edition : "") +
      (file.standard.confirmed_by_operator ? " [confirmed]" : " [UNCONFIRMED]"));
    if (file.standard.note) line("Standard note     : " + file.standard.note);

    if (file.licence) {
      rule();
      line("BIS LICENCE AND MARKING FEE");
      line("Licence           : " + (file.licence.number || "(not entered)") +
        (file.licence.standardCode ? " under " + file.licence.standardCode : ""));
      line("Granted / expires : " + (file.licence.grantedOn || "?") + "  /  " + (file.licence.expiresOn || "?"));
      line("Licence state     : " + file.licence.verdict);
      line("Marking fee       : " + file.licence.feeText);
      line("Fee state         : " + file.licence.feeVerdict);
    }

    if (file.counts) {
      rule();
      line("COUNTS");
      for (var i = 0; i < STATUSES.length; i++) {
        var s = STATUSES[i];
        line("  " + (s.label + "                        ").slice(0, 24) + ": " + (file.counts[s.id] || 0));
      }
      line("  " + ("Mandated parameters" + "                        ").slice(0, 24) + ": " + file.counts.total);
    }

    if (file.blockers.length) {
      rule();
      line("WHY THIS FILE IS NOT INSPECTOR-READY");
      for (var b = 0; b < file.blockers.length; b++) line("  " + (b + 1) + ". " + file.blockers[b]);
    }

    rule();
    line("PARAMETERS");
    if (!file.parameters.length) line("  (none loaded)");
    for (var p = 0; p < file.parameters.length; p++) {
      var r = file.parameters[p];
      line("");
      line("  " + r.parameter + "  [" + r.category + "]  — " + r.status_label);
      line("    verdict        : " + r.verdict);
      line("    result         : " + r.result);
      line("    compared with  : " + r.compared_against);
      line("    limit source   : " + r.limit_source + (r.limit_confirmed ? " [confirmed]" : " [UNCONFIRMED]"));
      line("    frequency      : " + r.frequency + (r.frequency_confirmed ? " [confirmed]" : " [UNCONFIRMED]"));
      if (r.frequency_source) line("    freq. source   : " + r.frequency_source);
      line("    last tested    : " + (r.last_tested_on || "never"));
      line("    next due       : " + (r.next_due_on || "—") + (r.days ? "  (" + r.days + ")" : ""));
      if (r.lab) line("    lab / report   : " + r.lab + (r.report_ref ? " / " + r.report_ref : ""));
      for (var f = 0; f < r.notes.length; f++) line("    note           : " + r.notes[f]);
    }

    rule();
    line("TEST REGISTER (append-only; a correction is a later entry that supersedes an earlier one)");
    if (!file.register.length) line("  (no entries)");
    for (var e = 0; e < file.register.length; e++) {
      var t = file.register[e];
      line("  #" + t.entry + "  " + t.parameter_id + "  sampled " + (t.sampled_on || "?") +
        "  tested " + (t.tested_on || "?") + "  result " + t.result +
        (t.supersedes_entry ? "  (supersedes an earlier entry)" : "") +
        (t.superseded ? "  [SUPERSEDED]" : ""));
      line("        recorded " + t.recorded_at + (t.lab ? "  lab " + t.lab : "") +
        (t.report_ref ? "  report " + t.report_ref : ""));
      if (t.note) line("        note " + t.note);
    }
    rule();
    line("Produced by Open MSME — bis-packaged-water-isi-compliance-test. This tool does not");
    line("certify anything and does not make any bottler compliant. Every limit and frequency in");
    line("this file was loaded by the operator from their own copy of the standard named above.");
    return L.join("\n") + "\n";
  }

  function blankCsv() {
    return CSV_COLUMNS.map(function (c) { return c.key; }).join(",") + "\n";
  }

  var api = {
    STANDARDS: STANDARDS, CATEGORIES: CATEGORIES, LIMIT_KINDS: LIMIT_KINDS,
    FREQ_UNITS: FREQ_UNITS, RESULT_KINDS: RESULT_KINDS, STATUSES: STATUSES,
    CSV_COLUMNS: CSV_COLUMNS, FILE_LAYOUT: FILE_LAYOUT,
    emptyData: emptyData, emptyParam: emptyParam,
    complianceFile: complianceFile, complianceText: complianceText, blankCsv: blankCsv
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.WaterStandard = api;
})(typeof self !== "undefined" ? self : this);
