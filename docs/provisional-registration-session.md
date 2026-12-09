# Provisional registration as a live meeting round

> Status: **built**. The screenshots below are from the running app, with sample data.

## Decisions taken

| Question | Decision |
|---|---|
| Sectors | Six sectors. The administrator (Central Secretariat) assigns each skill to a sector in the Central tab. |
| Host's own skill | Host countries answer like everyone else. |
| When entries are created | All at once, when the Chair confirms at the end, after the members adopt the results. |
| Official Skill or TBD | A general rule, which the Central Secretariat can change: a skill is an **Official Skill** with at least **5 competitors from at least 3 countries**. Skills below the rule are **TBD**. |
| Final approval | Once every skill has been called, the summary (by skill or by country) is put to the members as an agenda item for final approval and adoption. |
| Absent countries | They register afterwards in the Entries tab while the Provisional stage is open. |

## The process

1. **The Chair calls each skill.** Skills are called sector by sector, in this order, and A to Z within each sector:
   1. Construction and Building Technology
   2. Creative Arts and Fashion
   3. Information and Communication Technology
   4. Manufacturing and Engineering Technology
   5. Social and Personal Services
   6. Transportation and Logistics
2. **Each present country answers Join or Not joining.**
   - **Individual skill:** a country that joins sends 1 or 2 competitors.
   - **Team skill:** a country that joins sends 1 team. The team size is set on the skill.
3. **The count is live.** The Chair console and the projector show who has answered, the countries joining, and the competitors against the skill's minimum and maximum.
4. **The Chair closes the skill and calls the next.** A country can change its answer until then. The Chair can reopen any skill.
5. **The members see a summary and adopt it.** Once every skill has been called, the Chair reviews the summary in one of three views: a table, by skill or by country. The Chair then presses **Put to the members for adoption**. This adds an agenda item, *Adoption of the Provisional registration results* (Adopt / Abstain / Do not adopt), right after the round. Every member's ballot shows the full summary, with the same by skill / by country choice. Answers are frozen from this point. Deleting the adoption item reopens the round, but only while no one has voted.
   The summary classifies every skill under the **minimum participation rule** as **Official Skill** or **TBD**. For each TBD skill it says what is missing, e.g. "needs 1 more competitor and 1 more country". The adoption proposal names the TBD skills, and the rule is frozen with the proposal, so the members adopt exactly what they see.
6. **The Chair creates the entries.** Once the Committee records the decision **Approved** on the adoption item, the Chair presses **Create N Provisional entries**. Every entry is created at once: one per competitor, or one per team for a team skill. All entries start as **Pending**. Each skill's status is set to **Official** or **TBD** under the adopted rule; Demo Skills and withdrawn skills are left as they are. The round is then locked. A four-step strip in the console shows where the process stands: Call every skill → Put to the members → Members adopt → Create entries.

## Minimum participation rule

The rule is set in **Central → Settings → Minimum participation**:

- **Minimum competitors** (default 5) and **minimum countries** (default 3).
- **In team skills, count:** each team member as a competitor (default), or each team as one competitor.

A skill that meets both minimums is an **Official Skill**; any other skill is **TBD**. The classification shows:

- live, while the Chair calls each skill (console and projector)
- in every summary view (table, by skill, by country)
- on each member's adoption ballot
- in the Central *Demand vs capacity* table, which applies the rule to active entries at any time

![Minimum participation setting](provisional-registration/rule-0-settings-rule.png)

## Screenshots

### 1. Central tab: the sector of each skill
![Skill sectors](provisional-registration/1-settings-sectors.png)

### 2. Chair console: skills by sector, live answers, results
![Chair console](provisional-registration/2-chair-console.png)

### 3. Country phone: individual skill (1 or 2 competitors) and team skill (1 team)
<img src="provisional-registration/3a-phone-individual.png" width="320"> <img src="provisional-registration/3b-phone-team.png" width="320">

### 4. Projector
![Projector](provisional-registration/4-projector.png)

### 5. Summary for final approval: by skill or by country
![Summary by skill](provisional-registration/adopt-1-summary-by-skill.png)
![Summary by country](provisional-registration/adopt-2-summary-by-country.png)

### 6. Put to the members: the adoption vote
![Console during adoption](provisional-registration/adopt-3-console-adoption.png)

Each member's ballot shows the summary, by country or by skill:

<img src="provisional-registration/adopt-4-phone-adopt-by-country.png" width="320"> <img src="provisional-registration/adopt-5-phone-adopt-by-skill.png" width="320">

### 7. Adopted, then all entries created at once
![Adopted, ready to create entries](provisional-registration/adopt-6-adopted-ready.png)
![Round confirmed](provisional-registration/adopt-7-confirmed.png)

After confirmation, the catalogue and the Central tab show each skill's status:

![Central demand table](provisional-registration/rule-9-central-demand.png)

<img src="provisional-registration/7-phone-done.png" width="320">

## Rules the server enforces

| Rule | Behaviour |
|---|---|
| Who answers | Countries marked **Present**, and only for the skill in hand. The Central Secretariat can record an answer for a present country; the record shows that Central entered it. |
| Individual skill | 1 or 2 competitors |
| Team skill | 1 team only |
| Changing an answer | Allowed until the Chair moves on, unless the meeting setting *Allow changing a vote* is off. Every change is in the activity log. |
| Which skills are listed | Active skills of current host countries. Withdrawn skills, skills closed for entries and skills of former hosts are left out. |
| Adoption | Only after every skill has been called, and only once. Answers are frozen while the adoption item exists. Every member sees all answers with the adoption item. |
| Official / TBD | Set on each skill when the entries are created, using the rule frozen at adoption. Only skills with the status Proposed, Official or TBD change. |
| Confirming | Only after the members adopt the results (decision **Approved**), with no skill open, and only once. Earlier entries a country already made in a skill count toward its answer. Extra earlier entries are listed for review and never deleted. |
| Locking | Once confirmed, the round can't be changed or deleted. A meeting with answers can't be deleted. |

## Technical summary

- **Settings:** `settings.sectors` holds the six sectors, and each skill gets a `sector` field. `PUT /api/settings/sectors` is for Central only. New installs seed the sector for each sample skill.
- **Agenda item:** a registration round is an agenda item with `kind: "registration"`. It stores `queue` (skill IDs in calling order), `current`, `rounds[skillId] = { status, answers[country] = { join, count } }` and `confirmed`.
- **API endpoints:**
  - `POST /api/meetings/:id/agenda/:item/round`: the actions open, next, close and refresh.
  - `POST /api/meetings/:id/agenda/:item/answer`
  - `POST /api/meetings/:id/agenda/:item/adoption`: adds the voting item for adoption, linked to the round by `adoptionOf`.
  - `POST /api/meetings/:id/agenda/:item/confirm`: requires the adoption decision Approved, then creates the entries in one transaction.
- **What countries see:** during the round, a country receives only its own answers and the number of countries that have answered. It sees a skill's totals only after that skill closes. The adoption item carries every answer, so each member can see what it is voting on.
- **CSV:** the meeting CSV has one row per skill and country for the round.
- **Tests:** `test/registration-round.test.js` covers sector rules, the calling order, the answer limits, Central recording an answer, the adoption vote, confirming, locking and the CSV.
