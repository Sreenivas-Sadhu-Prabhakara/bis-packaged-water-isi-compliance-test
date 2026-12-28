# Packaged water — ISI test register and compliance file

A single-page, offline test-schedule register for a **packaged drinking water or packaged natural
mineral water** bottling plant. It tracks every mandated chemical and microbiological test against
its own due date, records each lab result with the limit it was compared against, tracks BIS licence
and marking-fee validity for a bottler that prints the ISI mark, and produces a compliance file in
which **"never tested" and "overdue" are counted categories, not blanks**. Part of the
**Open MSME** family of free tools for micro and small businesses in India and the Philippines.

> **This tool ships no parameter list and no limit value — by design.**
> Which parameters IS 14543 (packaged drinking water) and IS 13428 (packaged natural mineral water)
> and the FSS standard mandate, what each permissible limit is, which clause it
> sits in and how often the test must be repeated are table values in those standards, and they have
> been amended. This is drinking water: a wrong limit for a microbiological or chemical parameter
> would let contaminated water pass as compliant. There is nothing seeded here, and deliberately no
> example file either, because an example gets copied. You load the parameter set from **your own
> copy of the standard**, stamp every row with the standard and edition you read it from, and tick
> it as confirmed. With nothing loaded the tool reports **"no standard loaded"** and assesses
> nothing at all.

> **The rules changed.** BIS certification is **no longer mandatory** for packaged drinking water or
> mineral water: FSSAI omitted the provision by gazette notification dated **17 October 2024**, and
> the BIS mark is no longer required. A bottler that prints the ISI mark by choice still needs a valid
> BIS licence. From **1 January 2026** every such business must follow **FSSAI's Scheme of Testing**
> (FSSAI order of 17 December 2025). Until 29 December 2026 this tool treated BIS certification as
> mandatory and named mineral water IS 14544; both are corrected.

## What it does

- **Loads your parameter set.** Download the blank 13-column template, fill it from your own copy of
  IS 14543 / IS 13428, the FSS standard and the FSSAI Scheme of Testing, and load it back (file or
  paste). Rows the tool cannot read are rejected **by line number** — never skipped quietly. Every
  loaded row arrives *unconfirmed*. A row that still says IS 14544 loads as IS 13428 and the import
  message says so.
- **Logs lab results into an append-only register.** No edit, no delete, no back-dating of the
  recording time. A correction is a **new entry that supersedes an earlier one**, and both stay on
  the file, visibly marked. The effective result for a parameter is derived by replaying the
  register, never stored as a mutable "latest".
- **Computes due dates.** Next test = the date of the test *actually performed* plus your frequency.
  Calendar months clamp to the month end (31 Jan + 1 month = 28/29 Feb). A test performed early
  moves the schedule earlier, never later. A due date landing on a Saturday or Sunday is **flagged,
  not moved**.
- **Separates four states that are usually collapsed into one:** tested-and-passed,
  tested-and-FAILED, **overdue** (counted in days elapsed, never "days left") and **never tested**.
  A parameter with no frequency set reads "no frequency set" and is never reported as up to date.
  A result the tool cannot compare — an unreadable number, a missing limit, or a lab bound such as
  `<0.05` against a tighter limit — reads "cannot be assessed", never a pass.
- **Tracks the BIS licence and the marking fee if you print the ISI mark**, because a licence can
  expire while every test is current and the ISI mark dies with the licence. You answer "Do you print
  the ISI mark?"; if no, the licence does not block the file for any day from 17 October 2024. For a
  day before that, BIS certification was mandatory and the licence is checked whatever the answer. A
  register saved before the question existed, with a licence number in it, is checked as before and
  told so. Fee held as whole paise.
- **Produces a compliance file** (JSON, text or print) that counts every category, lists exactly why
  it is not inspector-ready, and **refuses to call itself inspector-ready while any mandated
  parameter is untested** or any limit, frequency or validity period is unconfirmed.
- **Escalating alerts** from your *own* policy: a lead time and an escalation threshold you set.
  Nothing here is a BIS escalation rule.

Every verdict names the parameter, the result, the limit it was compared against, where that limit
came from (standard, edition, clause) and **whether you have confirmed it**.

## Who it's for

Packaged-drinking-water and mineral-water bottling MSMEs in India, and the plant chemist or quality
in-charge who has to produce a test history for an FSSAI officer or, for an ISI-mark user, BIS surveillance.

## The named rules it implements

| Named instrument | What this tool does with it | Where the figures come from |
|---|---|---|
| **IS 14543** — packaged drinking water (other than packaged natural mineral water); edition read: IS 14543:2004, <https://law.resource.org/pub/in/bis/S06/is.14543.2004.pdf> | Named as the standard a parameter row and a licence may be read from. | **You.** No parameter, limit, clause or frequency from it is reproduced here. |
| **IS 13428** — packaged natural mineral water; edition read: IS 13428:2005, <https://law.resource.org/pub/in/bis/S06/is.13428.2005.pdf> | Same. Until 29 Dec 2026 this tool wrongly named it IS 14544; saved data that still says so is named on screen with a one-click correction. | **You.** |
| **FSS regulations 2.10.8** (packaged drinking water) and **2.10.7** (mineral water) | Named as standards a parameter row may be read from. | **You.** |
| **BIS certification voluntary from 17 October 2024** — gazette notification of 17 Oct 2024, as stated in the FSSAI order of 17 December 2025: <https://www.fssai.gov.in/upload/advisories/2025/12/6944f19f64122Scheme%20of%20Testing%20PDW%20MW.pdf> (read 22 Dec 2026) | A missing or expired BIS licence blocks the file only if you print the ISI mark, or for a day before 17 October 2024. | The date and text: `RULES.bisVoluntary` in `assets/standard.js`. |
| **FSSAI Scheme of Testing from 1 January 2026** — same FSSAI order (read 22 Dec 2026) | Stated on screen and in the compliance file for every day from 1 January 2026, with the order's intervals (microbiological monthly, listed chemical parameters three-monthly, pesticide residues and all parameters six-monthly, packaging mostly six-monthly), NABL-accredited FSSAI-notified laboratories, source-water and failure rules. The intervals are **not** loaded for you: enter each frequency from the order and name it as the frequency source. | `RULES.fssaiScheme` in `assets/standard.js`. |
| BIS licence validity / marking-fee cover | Tracked as dates with their own source note; for an ISI-mark user both structurally block the compliance verdict until you tick that you read them off the licence document or the BIS demand. | **You.** This tool does not know the validity period of a licence or what a marking fee covers. |
| Test frequencies | Per-parameter, with their own source note; unconfirmed frequencies block the verdict. | **You.** |

Nothing else is cited, and no limit, clause number, form number, fee or rate is stated anywhere in
this tool. A result **outside** a loaded limit is flagged as a failure whatever the confirmation state of
that limit — that direction is never unsafe. BIS/QCO **licence and marking tracking in general** is
a separate Open MSME tool,
[bis-isi-qco-licence-marking-compliance](https://github.com/Sreenivas-Sadhu-Prabhakara/bis-isi-qco-licence-marking-compliance);
this tool tracks only what the water test register needs.

## The compliance file layout is this tool's own

Neither BIS nor FSSAI prescribes the compliance file this tool produces, and **this tool does not
claim it does**. From 1 January 2026 the FSSAI Scheme of Testing (order of 17 December 2025) has its
own record forms, Forms 1 to 6 (monthly and six-monthly test reports, the laboratory format, source
water, containers and packaging). This file is not those forms: keep them as well. The layout lives in
exactly one place — `assets/standard.js` (`FILE_LAYOUT`, `complianceFile`, `complianceText`) — so that
when you check it against what the officer who inspects you actually asks for, you correct it once.
Both the file and the UI say so on their face.

## Install and run

Static page, no build step, no dependencies, no network calls:

```sh
git clone https://github.com/Sreenivas-Sadhu-Prabhakara/bis-packaged-water-isi-compliance-test.git
cd bis-packaged-water-isi-compliance-test
python3 -m http.server 20621
```

Then open <http://localhost:20621/>. You can also open `index.html` directly, or use the hosted copy
at <https://sreenivas-sadhu-prabhakara.github.io/bis-packaged-water-isi-compliance-test/>.

Tests (the date arithmetic, the limit comparison, the status machine and the refusals):

```sh
node --test
```

## Where your data lives, and who can read it

Everything you type — the parameter set, the whole register, the licence details, the bottler's name
and address, and any lab report you attach — is held in **this browser's local storage on this
machine**. There is no server, no account and no upload; the page makes no network request of any
kind.

That means: **anyone who can open this browser profile can read all of it**, lab letterheads and
commercial data included, as can anyone with administrator access to this computer or to a backup of
it. It is not encrypted. On a shared plant PC, use *"Erase everything in this browser"* when you are
done, and keep your own exported copy — clearing site data deletes the register. Attached lab
reports are capped at 1 MB each and are stored under their own keys; if the browser refuses to store
one, the tool says so loudly and keeps the entry, because the report **reference** is what an
inspector traces. Exported filenames carry only a date, never a licence number or a plant name.

## Scope and accuracy

This tool **does not** know a single parameter, limit, clause or test frequency and will not guess
one. It **does not** decide whether your plant is compliant and it cannot make anyone compliant,
certified or eligible — it reports what your own register says against the limits you loaded, and
marks every unconfirmed figure as unconfirmed. It **does not** file anything with BIS, send anything
anywhere, or make a network call. It **does not** check your FSSAI licence, whether your laboratory
is FSSAI-notified, or the FSSAI Scheme's source-water and repeat-testing rules — it states them. It **does not** replace the laboratory's own report, the
laboratory's accreditation, or BIS surveillance. It does not sync between devices or browsers: a
second machine starts empty. It does not claim to be tamper-evident — the register is append-only
in the application, which is a discipline, not a cryptographic guarantee.

Results are compared with limits as exact decimal strings, digit by digit, never as binary
floating-point numbers; the marking fee is held as whole paise.

MIT licensed.
