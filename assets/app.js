/* bis-packaged-water-isi-compliance-test — UI wiring only.
 * Every judgement comes from assets/register.js; every layout from assets/standard.js.
 * Nothing leaves this browser: no fetch, no XHR, no beacon, no form action.
 */
(function (STD, REG) {
  "use strict";

  var KEY = "bisw-store-v1";
  var FILE_PREFIX = "bisw-report-";
  var MAX_ATTACH = 1024 * 1024; // 1 MB before base64; localStorage is small and shared

  /* ---------- store ---------- */
  var data = load();

  function load() {
    var d = STD.emptyData();
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return d;
      var p = JSON.parse(raw);
      if (!p || p.version !== d.version) return d;
      ["plant", "standardRef", "licence", "alerts"].forEach(function (k) {
        if (p[k]) d[k] = Object.assign(d[k], p[k]);
      });
      if (Array.isArray(p.params)) d.params = p.params.map(function (x) { return Object.assign(STD.emptyParam(), x); });
      if (Array.isArray(p.tests)) d.tests = p.tests;
      d.seq = p.seq || d.tests.length;
    } catch (e) {
      window.alert("The saved register in this browser could not be read, so it has NOT been loaded. " +
        "Nothing has been overwritten yet — export a copy from another browser, or press " +
        "“Erase everything in this browser” to start again. (" + e.message + ")");
      return STD.emptyData();
    }
    return d;
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
      return true;
    } catch (e) {
      window.alert("THIS BROWSER REFUSED TO SAVE (" + e.message + "). What you see on screen is NOT " +
        "stored. Download the compliance file now, then free space — attached lab reports are the " +
        "usual cause.");
      return false;
    }
  }

  /* ---------- small DOM helpers ---------- */
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, txt) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt !== undefined && txt !== null) n.textContent = txt;
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  function opt(value, label) { var o = el("option", null, label); o.value = value; return o; }
  function msg(id, text, kind) {
    var box = $(id);
    box.textContent = text || "";
    box.className = "msgbox" + (text ? " show " + (kind || "err") : "");
  }
  function todayISO() {
    var t = new Date();
    return t.getFullYear() + "-" + ("0" + (t.getMonth() + 1)).slice(-2) + "-" + ("0" + t.getDate()).slice(-2);
  }
  function download(name, text, type) {
    var url = URL.createObjectURL(new Blob([text], { type: type }));
    var a = el("a"); a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  /* ---------- static selects and the published shape ---------- */
  function fillSelect(sel, items, valueKey, labelKey) {
    clear(sel);
    items.forEach(function (i) { sel.appendChild(opt(i[valueKey], i[labelKey])); });
  }
  fillSelect($("p-kind"), STD.LIMIT_KINDS, "id", "label");
  var STD_CODES = STD.STANDARDS.map(function (x) { return x.code; });
  STD.STANDARDS.forEach(function (x) { $("std-code").insertBefore(opt(x.code, x.code + " — " + x.what), $("std-code").lastElementChild); });
  fillSelect($("t-result-kind"), STD.RESULT_KINDS, "id", "label");
  clear($("p-frequ"));
  $("p-frequ").appendChild(opt("", "— not set —"));
  STD.FREQ_UNITS.forEach(function (u) { $("p-frequ").appendChild(opt(u.id, u.label)); });

  (function shape() {
    var tb = $("shape-rows");
    STD.CSV_COLUMNS.forEach(function (c) {
      var tr = el("tr");
      tr.appendChild(el("td", null, c.key));
      tr.appendChild(el("td", null, c.note));
      tb.appendChild(tr);
    });
  })();

  /* ---------- form <-> store ---------- */
  var TEXT_BINDINGS = [
    ["std-edition", "standardRef", "edition"], ["std-note", "standardRef", "note"],
    ["l-number", "licence", "number"], ["l-std", "licence", "standardCode"],
    ["l-granted", "licence", "grantedOn"], ["l-expires", "licence", "expiresOn"],
    ["l-src", "licence", "validitySource"], ["l-feepaid", "licence", "feePaidOn"],
    ["l-feeuntil", "licence", "feeCoversUntil"], ["l-feesrc", "licence", "feeSource"],
    ["b-name", "plant", "name"], ["b-addr", "plant", "address"], ["b-scope", "plant", "scope"]
  ];
  var CHECK_BINDINGS = [
    ["std-confirmed", "standardRef", "confirmed"],
    ["l-confirmed", "licence", "validityConfirmed"],
    ["l-feeconfirmed", "licence", "feeConfirmed"]
  ];

  function formFromStore() {
    TEXT_BINDINGS.forEach(function (b) { $(b[0]).value = data[b[1]][b[2]] || ""; });
    CHECK_BINDINGS.forEach(function (b) { $(b[0]).checked = !!data[b[1]][b[2]]; });
    $("l-isi").value = data.licence.usesIsiMark === true ? "yes" : data.licence.usesIsiMark === false ? "no" : "";
    $("std-code").value = STD_CODES.indexOf(data.standardRef.code) !== -1
      ? data.standardRef.code : (data.standardRef.code ? "other" : "");
    $("l-fee").value = data.licence.feeMinor === null ? "" : REG.formatMinor(data.licence.feeMinor, 2);
    $("a-lead").value = data.alerts.leadDays;
    $("a-esc").value = data.alerts.escalateAfterDays;
  }

  TEXT_BINDINGS.forEach(function (b) {
    $(b[0]).addEventListener("input", function () {
      data[b[1]][b[2]] = this.value.trim();
      save(); render();
    });
  });
  CHECK_BINDINGS.forEach(function (b) {
    $(b[0]).addEventListener("change", function () {
      data[b[1]][b[2]] = this.checked;
      save(); render();
    });
  });
  $("std-code").addEventListener("change", function () {
    /* "other" is a real choice, not a label submitted by accident. */
    data.standardRef.code = this.value === "other" ? (data.standardRef.code && STD_CODES.indexOf(data.standardRef.code) === -1 ? data.standardRef.code : "other standard") : this.value;
    if (this.value === "") data.standardRef.code = "";
    save(); render();
  });
  $("l-isi").addEventListener("change", function () {
    data.licence.usesIsiMark = this.value === "yes" ? true : this.value === "no" ? false : null;
    save(); render();
  });
  var feeError = "";
  $("l-fee").addEventListener("input", function () {
    var p = REG.parseMinor(this.value, 2);
    feeError = p.error ? "The marking fee “" + this.value.trim() + "” is not a rupee amount (" +
      p.error + "), so it has NOT been saved." : "";
    if (!p.error) data.licence.feeMinor = p.empty ? null : p.minor;
    save(); render();
  });
  ["a-lead", "a-esc"].forEach(function (id) {
    $(id).addEventListener("input", function () {
      var v = parseInt(this.value, 10);
      data.alerts[id === "a-lead" ? "leadDays" : "escalateAfterDays"] = isNaN(v) || v < 0 ? 0 : v;
      save(); render();
    });
  });

  /* ---------- parameters ---------- */
  $("dl-template").addEventListener("click", function () {
    download("water-parameter-template-blank.csv", STD.blankCsv(), "text/csv");
  });
  $("dl-params").addEventListener("click", function () {
    download("water-parameter-set.csv", REG.paramsToCsv(data.params), "text/csv");
  });
  $("csv-file").addEventListener("change", function () {
    var f = this.files && this.files[0];
    if (!f) return;
    var r = new FileReader();
    r.onload = function () { loadCsv(String(r.result)); };
    r.onerror = function () { msg("csv-msg", "That file could not be read. Nothing was loaded.", "err"); };
    r.readAsText(f);
    this.value = "";
  });
  $("load-paste").addEventListener("click", function () { loadCsv($("csv-paste").value); });

  function loadCsv(text) {
    var out = REG.parseParamCsv(text, data.params.map(function (p) { return p.id; }));
    if (out.params.length) {
      data.params = data.params.concat(out.params);
      save();
    }
    var lines = [];
    if (out.params.length) lines.push("Loaded " + out.params.length + " parameter(s). Every one is UNCONFIRMED until you tick it below.");
    if (out.notes && out.notes.length) lines.push("Corrected on import:\n" + out.notes.join("\n"));
    if (out.errors.length) lines.push("NOT loaded (" + out.errors.length + "):\n" + out.errors.join("\n"));
    msg("csv-msg", lines.join("\n\n"), out.errors.length ? "err" : "ok");
    render();
  }

  $("clear-params").addEventListener("click", function () {
    if (!data.params.length) { msg("param-msg", "There are no parameters to remove.", "err"); return; }
    if (data.tests.length) {
      msg("param-msg", "The register holds " + data.tests.length + " entry/entries against these parameters. " +
        "Removing the parameter set would leave those results pointing at nothing. Export the " +
        "compliance file first, then erase everything in this browser if that is what you mean.", "err");
      return;
    }
    if (!window.confirm("Remove all " + data.params.length + " loaded parameters?")) return;
    data.params = [];
    save(); render();
    msg("param-msg", "Parameter set removed. Nothing is assessed until you load one again.", "ok");
  });

  $("add-param").addEventListener("click", function () {
    var name = $("p-name").value.trim();
    if (!name) { msg("param-msg", "A parameter needs a name.", "err"); return; }
    var kind = $("p-kind").value, cat = $("p-cat").value, fu = $("p-frequ").value;
    if (!STD.LIMIT_KINDS.some(function (k) { return k.id === kind; })) { msg("param-msg", "Unknown limit kind.", "err"); return; }
    if (!STD.CATEGORIES.some(function (c) { return c.id === cat; })) { msg("param-msg", "Unknown category.", "err"); return; }
    if (fu && !STD.FREQ_UNITS.some(function (u) { return u.id === fu; })) { msg("param-msg", "Unknown frequency unit.", "err"); return; }

    var p = STD.emptyParam();
    var taken = {};
    data.params.forEach(function (x) { taken[x.id] = true; });
    p.id = REG.slug(name, taken);
    p.name = name; p.category = cat; p.unit = $("p-unit").value.trim();
    p.limitKind = kind;
    p.limitLow = $("p-low").value.trim(); p.limitHigh = $("p-high").value.trim();
    p.absenceBasis = $("p-basis").value.trim();
    p.standardCode = $("p-std").value.trim(); p.edition = $("p-ed").value.trim();
    p.clause = $("p-clause").value.trim();
    p.freqN = $("p-freqn").value.trim(); p.freqUnit = p.freqN ? fu : "";
    p.freqSource = $("p-freqsrc").value.trim();

    var lt = REG.limitText(p);
    if (!lt.ok) { msg("param-msg", "Not added: " + lt.error + ".", "err"); return; }

    data.params.push(p);
    save(); render();
    ["p-name", "p-unit", "p-low", "p-high", "p-basis", "p-clause", "p-freqn", "p-freqsrc"].forEach(function (id) { $(id).value = ""; });
    msg("param-msg", "Added “" + p.name + "”, limit " + lt.text + ". It is UNCONFIRMED until you tick it.", "ok");
  });

  function removeParam(id) {
    var used = data.tests.filter(function (t) { return t.paramId === id; }).length;
    if (used) {
      msg("param-msg", "That parameter has " + used + " register entry/entries against it. The register " +
        "is append-only, so the parameter stays. Correct the rows instead.", "err");
      return;
    }
    data.params = data.params.filter(function (p) { return p.id !== id; });
    save(); render();
  }

  /* ---------- the register ---------- */
  $("add-test").addEventListener("click", function () {
    var pid = $("t-param").value;
    var p = data.params.filter(function (x) { return x.id === pid; })[0];
    if (!p) { msg("test-msg", "Choose a loaded parameter. (Nothing is assessed until a parameter set is loaded.)", "err"); return; }

    var kind = $("t-result-kind").value;
    if (!STD.RESULT_KINDS.some(function (k) { return k.id === kind; })) { msg("test-msg", "Unknown result type.", "err"); return; }

    var tested = $("t-tested").value, sampled = $("t-sampled").value;
    if (!REG.isISO(tested)) { msg("test-msg", "Enter the date on the lab report (date tested).", "err"); return; }
    if (sampled && !REG.isISO(sampled)) { msg("test-msg", "The sample date is not a valid date.", "err"); return; }
    var report = $("t-report").value.trim();
    if (!report) { msg("test-msg", "A lab report reference is required — it is what an inspector traces.", "err"); return; }
    var value = $("t-value").value.trim();
    if (kind === "value") {
      var d = REG.parseDec(value);
      if (!d.ok) { msg("test-msg", "Result: " + (d.empty ? "enter the measured value." : d.error + "."), "err"); return; }
    }
    var sup = $("t-supersede").value;
    if (sup) {
      var old = data.tests.filter(function (t) { return t.id === sup; })[0];
      if (!old) { msg("test-msg", "The entry being corrected is not in this register.", "err"); return; }
      if (old.paramId !== pid) { msg("test-msg", "Entry #" + old.seq + " is against a different parameter. A correction stays on its own parameter.", "err"); return; }
    }

    data.seq++;
    var entry = {
      id: "e" + data.seq + "-" + Date.now().toString(36), seq: data.seq, paramId: pid,
      sampledOn: sampled, testedOn: tested, recordedAt: new Date().toISOString(),
      lab: $("t-lab").value.trim(), reportRef: report,
      resultKind: kind, resultValue: kind === "value" ? value : "",
      note: $("t-note").value.trim(), supersedes: sup || null, hasFile: false
    };
    data.tests.push(entry);
    if (!save()) return;

    var fileInput = $("t-file");
    var f = fileInput.files && fileInput.files[0];
    var done = function (extra) {
      render();
      ["t-value", "t-report", "t-lab", "t-note"].forEach(function (id) { $(id).value = ""; });
      fileInput.value = "";
      $("t-supersede").value = "";
      var j = REG.judge(p, entry);
      msg("test-msg", "Entry #" + entry.seq + " appended: " + p.name + " — " +
        REG.resultText(p, entry) + " against " + (j.limit || "(no limit loaded)") + ". " + j.reason +
        (extra ? "\n" + extra : ""), j.state === "pass" && !extra ? "ok" : "err");
    };

    if (!f) { done(""); return; }
    if (f.size > MAX_ATTACH) {
      done("The entry is saved, but the attachment (" + Math.round(f.size / 1024) + " KB) is over the " +
        "1 MB limit for browser storage and was NOT stored. Keep the report file yourself; the " +
        "reference " + report + " is on the entry.");
      return;
    }
    var r = new FileReader();
    r.onload = function () {
      try {
        localStorage.setItem(FILE_PREFIX + entry.id, JSON.stringify({ name: f.name, type: f.type, url: String(r.result) }));
        entry.hasFile = true;
        save();
        done("");
      } catch (e) {
        done("The entry is saved, but this browser refused to store the attachment (" + e.message +
          "). The report file was NOT stored.");
      }
    };
    r.onerror = function () { done("The entry is saved, but the attachment could not be read and was NOT stored."); };
    r.readAsDataURL(f);
  });

  function openReport(id) {
    var raw = null;
    try { raw = localStorage.getItem(FILE_PREFIX + id); } catch (e) { raw = null; }
    if (!raw) { window.alert("That lab report file is not in this browser. The entry and its reference are still on the register."); return; }
    try {
      var rec = JSON.parse(raw);
      var a = el("a"); a.href = rec.url; a.download = rec.name || "lab-report";
      document.body.appendChild(a); a.click(); a.remove();
    } catch (e) {
      window.alert("That lab report file is stored but could not be read back (" + e.message + ").");
    }
  }

  /* A confirm tick is a claim the operator makes about one row, so it is stored on that row. */
  function chkCell(p, field) {
    var td = el("td", "ctr");
    var c = document.createElement("input");
    c.type = "checkbox";
    c.checked = !!p[field];
    c.setAttribute("aria-label", (field === "limitConfirmed" ? "Limit" : "Frequency") + " confirmed for " + p.name);
    if (field === "freqConfirmed" && !(parseInt(p.freqN, 10) > 0 && p.freqUnit)) c.disabled = true;
    c.addEventListener("change", function () { p[field] = c.checked; save(); render(); });
    td.appendChild(c);
    return td;
  }

  /* ---------- render ---------- */
  function render() {
    var today = todayISO();
    var a = REG.assess(data, today);

    /* banner */
    var b = $("banner");
    clear(b);
    b.className = "banner " + (!a.loaded ? "warn" : a.inspectorReady ? "ok" : "bad");
    if (!a.loaded) {
      b.appendChild(el("b", null, "No standard loaded — nothing assessed"));
      b.appendChild(el("div", "bsub", a.blockers[0]));
    } else if (a.inspectorReady) {
      b.appendChild(el("b", null, "All " + a.counts.total + " loaded parameters tested and within their confirmed limits"));
      b.appendChild(el("div", "bsub", "This says your register is complete against the parameter set YOU loaded from " +
        (data.standardRef.code || "your standard") + ". It is not a BIS verdict and it does not certify anything."));
    } else {
      var urgent = a.counts.failed + a.counts.never_tested + a.counts.overdue + a.counts.error;
      b.appendChild(el("b", null, "NOT inspector-ready — " + a.blockers.length + " thing(s) in the way" +
        (urgent ? ", " + urgent + " of them on the water itself" : "")));
      b.appendChild(el("div", "bsub", a.blockers[0]));
    }

    /* parameter table */
    var pr = $("param-rows");
    clear(pr);
    $("param-count").textContent = data.params.length ? "(" + data.params.length + ")" : "(none)";
    if (!data.params.length) {
      var tr0 = el("tr");
      var td0 = el("td", "empty", "No parameters loaded. This tool ships none — load them from your own copy of the standard.");
      td0.colSpan = 7; tr0.appendChild(td0); pr.appendChild(tr0);
    }
    data.params.forEach(function (p) {
      var lt = REG.limitText(p);
      var tr = el("tr");
      var c1 = el("td");
      c1.appendChild(el("b", null, p.name));
      c1.appendChild(el("div", "mono", p.category));
      tr.appendChild(c1);
      var c2 = el("td", lt.ok ? null : "empty", lt.text);
      tr.appendChild(c2);
      tr.appendChild(el("td", "mono", (p.standardCode || "?") + (p.edition ? " ed. " + p.edition : "") + (p.clause ? ", cl. " + p.clause : "")));
      tr.appendChild(chkCell(p, "limitConfirmed"));
      tr.appendChild(el("td", null, p.freqN && p.freqUnit ? "every " + p.freqN + " " + p.freqUnit : "not set"));
      tr.appendChild(chkCell(p, "freqConfirmed"));
      var c7 = el("td");
      var rm = el("button", "linkbtn danger", "remove");
      rm.type = "button";
      rm.addEventListener("click", function () { removeParam(p.id); });
      c7.appendChild(rm);
      tr.appendChild(c7);
      pr.appendChild(tr);
    });

    /* test form selects */
    var tp = $("t-param"), keep = tp.value;
    clear(tp);
    tp.appendChild(opt("", data.params.length ? "— choose —" : "— no parameters loaded —"));
    data.params.forEach(function (p) { tp.appendChild(opt(p.id, p.name)); });
    tp.value = keep && data.params.some(function (p) { return p.id === keep; }) ? keep : "";

    var ts = $("t-supersede"), keepS = ts.value;
    clear(ts);
    ts.appendChild(opt("", "— no, this is a new result —"));
    data.tests.forEach(function (t) {
      if (a.superseded.indexOf(t.id) !== -1) return;
      var p = data.params.filter(function (x) { return x.id === t.paramId; })[0];
      ts.appendChild(opt(t.id, "#" + t.seq + " " + (p ? p.name : t.paramId) + " tested " + (t.testedOn || "?")));
    });
    ts.value = keepS && data.tests.some(function (t) { return t.id === keepS; }) ? keepS : "";

    /* register */
    var rr = $("reg-rows");
    clear(rr);
    $("reg-count").textContent = data.tests.length ? "(" + data.tests.length + " entries, append-only)" : "(empty)";
    if (!data.tests.length) {
      var tr1 = el("tr");
      var td1 = el("td", "empty", "No results logged. An empty register is not a clear one.");
      td1.colSpan = 8; tr1.appendChild(td1); rr.appendChild(tr1);
    }
    data.tests.slice().reverse().forEach(function (t) {
      var p = data.params.filter(function (x) { return x.id === t.paramId; })[0];
      var sup = a.superseded.indexOf(t.id) !== -1;
      var tr = el("tr", sup ? "superseded" : null);
      tr.appendChild(el("td", "mono", "#" + t.seq));
      var c2 = el("td");
      c2.appendChild(el("b", null, p ? p.name : t.paramId + " (parameter no longer loaded)"));
      if (t.supersedes) {
        var earlier = data.tests.filter(function (x) { return x.id === t.supersedes; })[0];
        c2.appendChild(el("div", "mono", "corrects #" + (earlier ? earlier.seq : "?")));
      }
      if (sup) c2.appendChild(el("div", "mono", "superseded by a later entry"));
      tr.appendChild(c2);
      tr.appendChild(el("td", "mono", t.sampledOn || "—"));
      tr.appendChild(el("td", "mono", t.testedOn || "—"));
      var c5 = el("td", "mono");
      c5.appendChild(el("b", null, REG.resultText(p, t)));
      tr.appendChild(c5);
      tr.appendChild(el("td", null, (t.lab || "—") + (t.reportRef ? " / " + t.reportRef : "")));
      tr.appendChild(el("td", "mono", String(t.recordedAt || "").slice(0, 16).replace("T", " ")));
      var c8 = el("td");
      if (t.hasFile) {
        var ob = el("button", "linkbtn", "report");
        ob.type = "button";
        ob.addEventListener("click", function () { openReport(t.id); });
        c8.appendChild(ob);
      }
      tr.appendChild(c8);
      rr.appendChild(tr);
    });

    /* the dated rules, and saved figures a correction made out of date */
    var rb = $("rules-box");
    clear(rb);
    rb.appendChild(el("b", null, "The rules on " + today + ":"));
    STD.rulesOn(today).forEach(function (r) {
      rb.appendChild(el("p", null, r.text));
      if (r.checklist) {
        var ul = el("ul");
        r.checklist.forEach(function (c) { ul.appendChild(el("li", null, c)); });
        rb.appendChild(ul);
        rb.appendChild(el("p", null, STD.RULES.fssaiScheme.note));
      }
      rb.appendChild(el("p", "hint", "Source: " + r.source));
    });
    var lg = $("legacy-std");
    clear(lg);
    var refs = STD.legacyStandardRefs(data);
    if (refs.length) {
      var box = el("div", "note");
      box.appendChild(el("p", null, "Your saved data names IS 14544 for packaged natural mineral water in " + refs.length +
        " place(s): " + refs.join("; ") + ". This tool offered that number until 29 December 2026 and it was never right: " +
        "packaged natural mineral water is IS 13428. Correcting it changes only that number in the text: no result, limit or pass/fail changes."));
      var fixBtn = el("button", "btn", "Correct to IS 13428");
      fixBtn.type = "button";
      fixBtn.addEventListener("click", function () { STD.fixLegacyStandard(data); save(); formFromStore(); render(); });
      box.appendChild(fixBtn);
      lg.appendChild(box);
    }

    /* licence */
    var ls = $("lic-state");
    clear(ls);
    var lic = a.loaded ? a.licence : REG.licenceStatus(data.licence, today, data.alerts.leadDays);
    var l1 = el("span", "l");
    l1.appendChild(el("b", null, "Licence: "));
    l1.appendChild(document.createTextNode(lic.verdict));
    ls.appendChild(l1);
    var l2 = el("span", "l");
    l2.appendChild(el("b", null, "Marking fee: "));
    l2.appendChild(document.createTextNode(lic.feeText + (lic.feeVerdict ? " — " + lic.feeVerdict : "")));
    ls.appendChild(l2);
    if (feeError) {
      var le = el("span", "l");
      le.appendChild(el("b", null, "NOT SAVED: "));
      le.appendChild(document.createTextNode(feeError));
      ls.appendChild(le);
    }
    if (lic.assumed) ls.appendChild(el("span", "l", lic.applicabilityNote));
    if (lic.applies === true && (!lic.validityConfirmed || !lic.feeConfirmed)) {
      ls.appendChild(el("span", "l", "Validity and fee cover are UNCONFIRMED parameters until you tick the boxes above. " +
        "This tool does not know the validity period of a BIS licence or what a marking fee covers."));
    }

    /* counts */
    var cs = $("counts");
    clear(cs);
    if (a.loaded) {
      STD.STATUSES.forEach(function (s) {
        var n = a.counts[s.id] || 0;
        var box = el("div", "cnt " + (n ? s.tone : ""));
        box.appendChild(el("div", "n", String(n)));
        box.appendChild(el("div", "l", s.label));
        cs.appendChild(box);
      });
      var tot = el("div", "cnt");
      tot.appendChild(el("div", "n", String(a.counts.total)));
      tot.appendChild(el("div", "l", "Parameters loaded"));
      cs.appendChild(tot);
    }

    /* blockers */
    var bl = $("blockers");
    clear(bl);
    if (a.blockers.length) {
      bl.style.display = "";
      bl.appendChild(el("h4", null, a.loaded ? "Why this file is not inspector-ready" : "Nothing has been assessed"));
      var ol = el("ol");
      a.blockers.forEach(function (x) { ol.appendChild(el("li", null, x)); });
      bl.appendChild(ol);
    } else {
      bl.style.display = "none";
    }

    /* verdicts */
    var vs = $("verdicts");
    clear(vs);
    a.rows.forEach(function (r) {
      var card = el("div", "vd " + r.tone);
      var h = el("div", "vh");
      h.appendChild(el("b", null, r.name));
      h.appendChild(el("span", "badge " + r.tone, r.statusLabel));
      if (r.daysText) h.appendChild(el("span", "badge " + (r.status === "overdue" ? "bad" : r.alert === "due-soon" ? "warn" : "ok"), r.daysText));
      if (r.alert === "escalated") h.appendChild(el("span", "badge bad", "escalated"));
      card.appendChild(h);
      card.appendChild(el("p", null, r.verdict));
      var dl = el("dl");
      [["Result", r.resultText], ["Compared against", r.limitText],
       ["Limit source", r.limitSource + (r.limitConfirmed ? " (confirmed)" : " (UNCONFIRMED)")],
       ["Frequency", r.freqText + (r.freqText === "no frequency set" ? "" : r.freqConfirmed ? " (confirmed)" : " (UNCONFIRMED)")],
       ["Last tested", r.lastTestedOn || "never"], ["Next due", r.dueOn || "—"],
       ["Lab / report", (r.lab || "—") + (r.reportRef ? " / " + r.reportRef : "")]
      ].forEach(function (pair) {
        dl.appendChild(el("dt", null, pair[0]));
        dl.appendChild(el("dd", null, pair[1]));
      });
      card.appendChild(dl);
      r.flags.forEach(function (f) { card.appendChild(el("div", "flag", f)); });
      vs.appendChild(card);
    });

    return a;
  }

  /* ---------- exports ---------- */
  function currentFile() {
    var today = todayISO();
    return { today: today, file: STD.complianceFile(data, REG.assess(data, today), today) };
  }
  $("dl-json").addEventListener("click", function () {
    var c = currentFile();
    download("water-compliance-file-" + c.today + ".json", JSON.stringify(c.file, null, 2), "application/json");
  });
  $("dl-txt").addEventListener("click", function () {
    var c = currentFile();
    download("water-compliance-file-" + c.today + ".txt", STD.complianceText(c.file), "text/plain");
  });
  $("print").addEventListener("click", function () { window.print(); });
  $("wipe").addEventListener("click", function () {
    if (!window.confirm("Erase the parameter set, the whole register and every attached lab report from this browser? This cannot be undone.")) return;
    try {
      var kill = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k === KEY || k.indexOf(FILE_PREFIX) === 0) kill.push(k);
      }
      kill.forEach(function (k) { localStorage.removeItem(k); });
    } catch (e) { /* nothing more to do: the store is already unreachable */ }
    data = STD.emptyData();
    formFromStore();
    render();
  });

  formFromStore();
  render();
})(window.WaterStandard, window.WaterRegister);
