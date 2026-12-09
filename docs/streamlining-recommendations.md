# Streamlining the registry: recommendations

*Review of the WorldSkills ASEAN 2027 Skills Registry, including the new Meetings tab, as of 9 December 2026 (Provisional stage open until 8 January 2027).*

## Summary

The registry enforces the rules well: stages, places, permissions and decisions are all checked by the server. What slows people down is mostly the **layout of the work**:

1. **Nobody has a starting point.** Every role opens on the skills catalogue and has to find out for themselves what is waiting for them.
2. **Work is done one record at a time.** Each entry, skill and decision is its own dialog or dropdown, so a country entering 10 skills or a host completing 10 skills repeats the same steps 10 times.
3. **The Central tab is one very long page.** Settings, accounts, demand, decisions, logo, delegation and the log sit on about ten screens of scrolling.
4. **The three registration stages repeat work.** The same entry is touched at Interest, Provisional and Definitive, with no checklist of what each stage still needs.
5. **Rules are shown but not applied.** The demand rule ("accept all eligible entries", "Ready to make Official") is displayed as text; people still decide entry by entry.

The recommendations below keep the current rules and data, and change how the work is presented. They are grouped by role and then phased against the registration calendar. The "after" images are **mockups** built with the registry's own styles. They are not implemented yet.

---

## 1. A Home page for every role: "Needs your action"

**Today.** After signing in, everyone lands on the skills catalogue. A host has to open the Host desk to find entries waiting for a decision. A country has to open its entries to check whether names are missing, and Central has to scroll its tab to find account requests.

**Proposal.** Make a **Home** tab the default for each role, with three parts:

- **Stage timeline.** Shows the current stage, its closing date and the days left. It replaces the banner currently repeated on several pages.
- **Needs your action.** A short list of counted to-dos, each with one button that opens the exact screen. The items are computed from data the server already has:
  - **Host:** skills missing dates, workstations or limits; entries pending a decision; empty host information; skills ready to make Official.
  - **Country:** skills still undecided; entries missing names or the expert before Definitive; missing consent forms; unfilled delegation places; meeting check-in.
  - **Central:** account requests; skills without limits, by host; entries pending; countries with no entries or no account; skills below minimum after the Definitive stage closes.
- **Since your last visit.** The country's or host's slice of the activity log, plus the next meeting.

![Host home (mockup)](recommendations/after-home.png)

**Effort:** medium. No new data is needed: it uses `/api/state` and the activity log.

---

## 2. Countries: decide every skill on one screen

**Today.** A country adds entries one at a time through a dialog (skill, competitor names, expert, notes). At the Interest and Provisional stages the names are optional, so most rows read "TBC". There is also no record of which skills the country has *decided not to enter*, so neither the country nor the hosts can tell "not yet" from "no".

![Country entries today](recommendations/before-country-entries.png)
![Add entry dialog today](recommendations/before-entry-form.png)

**Proposal.** Replace the list-plus-dialog with an **entry matrix**:

- Every open skill appears once, with **Entering / Not entering / Undecided** and the number of competitors. Changes save as you go.
- Filters for **Undecided** and by host, and a **"Mark the rest Not entering"** button, so a country can finish in a few minutes.
- **"Confirm N entries for Provisional"** moves the country's entries to the current stage in one step, instead of editing each entry.
- A **"Ready for Definitive"** count with a per-entry checklist (competitor names, expert, consent form). Names and documents are asked for only when the stage needs them.
- Drop the **Country** column on a country's own entries page; it always shows the same country.

![Country entry matrix (mockup)](recommendations/after-country-entries.png)

Hosts gain from this too: "Not entering" answers tell them early which skills will struggle to reach their minimum.

**Effort:** medium. "Not entering" needs a small new record per country and skill. Entries and stage rules are unchanged.

---

## 3. Hosts: complete all skills in one table, decide entries with the rule

**Today.** The Host desk lists 10 skills, of which 9 show TBC for dates, workstations and limits. Each skill is completed through its own dialog. Entry decisions are a dropdown per row, and the demand rule ("Below minimum: each country may enter up to 2") is only shown as text. Host information, documents, skills and entries are all stacked on one page.

![Host desk today](recommendations/before-host-desk.png)

**Proposal.**

- **Sub-tabs** on the Host desk: Skills, Entries received (with a count), Host information, Documents.
- **Edit skills in a table.** Dates, workstations, minimum, maximum, city and venue are editable in place, with missing fields highlighted and one **Save changes** for the whole table. Add a **CSV template and import** for hosts that keep this in a spreadsheet.
- **Decisions by rule.** Group entries by skill and show the rule that applies with a one-click action, e.g. *"Within range: Accept all 6"* or *"Below minimum: Accept all 3"*. Single decisions are still possible.
- **"Ready to make Official"** becomes a button, and is a Central item on Home.

![Host desk with table editing and rule-based decisions (mockup)](recommendations/after-host-desk.png)

**Effort:** medium. Bulk endpoints for skills and decisions reuse the existing validation.

---

## 4. Central: split the tab into pages, start from an overview

**Today.** The Central tab is about ten screens long: settings, accounts, demand vs capacity, entry decisions, event logo, delegation settings, delegations by country and the activity log. The entry decisions table duplicates the hosts' tables, and the accounts table puts a role dropdown on every row, where one stray click changes a person's access.

![Central tab today (full length)](recommendations/before-central-tab.png)

**Proposal.**

- **Sub-tabs**, like the Meetings tab: Overview, Schedule & hosts, Accounts, Skills & demand, Entry decisions, Delegations, Activity log, Branding.
- **Overview** shows the stage timeline, "Needs your action", and a **country progress** table: entries, delegation places filled and account status for each of the 11 countries. This shows at a glance who is behind.
- **Accounts:** change a role through an Edit dialog, not an inline dropdown. Add search, and **bulk-create** the Country Secretariat accounts (the `demo-accounts` command, but from the screen).
- **Activity log:** filters by country, person and action, and CSV export.
- **One Export menu** instead of three buttons.

![Central overview (mockup)](recommendations/after-central-overview.png)

**Effort:** small to medium. This is mostly rearranging existing panels; the country progress table is new but computed from current data.

---

## 5. Process: let each stage ask only for what it needs

| Stage | Today | Recommended |
|---|---|---|
| **Interest** (30 Oct – 20 Nov) | Add entries one by one, names TBC | Mark every skill Entering / Not entering in the matrix; give a number of competitors |
| **Provisional** (7 Dec – 8 Jan) | Edit each entry to move it on | **Confirm** the Interest answers in one step; hosts set limits; rule-based decisions start |
| **Definitive** (19 Mar – 30 Apr) | Names and expert required on save | Checklist per entry (names, expert, consent form for under-18s); "Ready for Definitive" count on Home |
| **After Definitive** | Central reads the demand table | Skills still below minimum are listed automatically, with **"Add to the next OC meeting agenda"** |

Related process changes:

- **Link meetings to the registry.** An agenda item can refer to skills (for example "Skills below minimum: Demo Skill or Withdrawn?"). When the Committee records its decision, the registry offers to apply it to those skills' status, so the vote and the registry can't drift apart.
- **Reuse names.** When the same person is both an entry's expert and a delegation member (or appears in several entries), pick them from a list instead of typing them again. This keeps spellings consistent across entries, delegations and exports.
- **Reminders.** Home already shows deadlines. Optional email reminders (SMTP), sent 7 days and 1 day before a stage closes to countries with undecided skills or missing names, would remove most chasing by Central. The registry has no email today, so this needs a mail account.
- **One owner per to-do.** Every Home item names who acts: the host, the country or Central. When something is late, the Central overview shows whose action it is.

---

## 6. Phone and tablet

**Today.** The layout works on a phone, but the large header, the long page introduction and six stat cards push the actual list below the fold. Tabs run off the screen, and wide tables scroll sideways.

![Country entries on a phone today](recommendations/before-phone.png)
![Home on a phone (mockup)](recommendations/after-phone-home.png)

**Proposal:**

- On small screens, shorten page introductions to one line with "More", and show stats as one compact row.
- Turn wide tables (entries, accounts, decisions) into stacked cards on phones.
- Use a **bottom tab bar** on phones for Home, Entries, Delegation and Meetings. The Meetings voting screen already works this way.

**Effort:** small to medium. These are CSS changes plus a card template for the three widest tables.

---

## 7. Under the hood

These don't change what users see, but keep the registry easy to maintain through 2027:

- **Split `public/app.js`** (about 1,160 lines) into a few files: views, forms, meetings, helpers. It still needs no build step, since browsers load modules natively.
- **Add browser tests to CI.** Run the Playwright screenshot run used for this review on every pull request, so layout breaks are caught along with rule breaks.
- **Health and backups.** Add a `/healthz` endpoint for Hostinger monitoring, and a daily check that the newest backup exists and opens.
- **Data protection.** Show consent-form status per competitor (some are under 18), and delete documents and personal data after the event on a set date agreed with the OCM.

---

## Suggested phasing

| When | What | Why then |
|---|---|---|
| **Before 8 Jan 2027** (Provisional closes) | Home with "Needs your action" (1); Central sub-tabs and overview (4); Host desk sub-tabs and skills table (3) | Hosts need limits set and countries need to confirm; these give everyone a to-do list now |
| **Before 19 Mar 2027** (Definitive opens) | Entry matrix with Not entering and Confirm (2); Definitive checklist and consent status (5); rule-based decisions (3); phone layouts (6) | The heaviest data entry happens at Definitive |
| **Before the 2nd OC meeting** | Link agenda items to skill status (5); reminders (5) | Below-minimum skills must be decided at the meeting |
| **Ongoing** | Code split, browser tests in CI, health checks (7) | Lower risk for later changes |

## How the screenshots were made

"Before" images are the current registry (branch `claude/meeting-voting`) with sample data: 4 Country Secretariat accounts, 6 entries in the Provisional stage, Cooking given dates and limits by the Philippines, and one pending account request. "After" images are static mockups built with the registry's own stylesheet. They show the layout only and are not connected to data.
