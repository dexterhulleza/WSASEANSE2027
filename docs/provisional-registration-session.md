# Provisional registration as a live meeting round

> Status: **built**, on branch `claude/provisional-registration-session`. No pull request yet. The screenshots below are from the running app, with sample data.

## Decisions taken

| Question | Decision |
|---|---|
| Sectors | Six sectors. The administrator (Central Secretariat) assigns each skill to a sector in the Central tab. |
| Host's own skill | Host countries answer like everyone else. |
| When entries are created | All at once, when the Chair confirms at the end. |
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
5. **The Chair confirms the round.** This creates every Provisional entry at once: one per competitor, or one per team for a team skill. All entries start as **Pending**. After that the round is locked.

## Screenshots

### 1. Central tab: the sector of each skill
![Skill sectors](provisional-registration/1-settings-sectors.png)

### 2. Chair console: skills by sector, live answers, results
![Chair console](provisional-registration/2-chair-console.png)

### 3. Country phone: individual skill (1 or 2 competitors) and team skill (1 team)
<img src="provisional-registration/3a-phone-individual.png" width="320"> <img src="provisional-registration/3b-phone-team.png" width="320">

### 4. Projector
![Projector](provisional-registration/4-projector.png)

### 5. Results before confirming
![Results](provisional-registration/5-results.png)

### 6. After confirming: the round is locked and the entries are created
![Confirmed](provisional-registration/6-confirmed.png)

<img src="provisional-registration/7-phone-done.png" width="320">

## Rules the server enforces

| Rule | Behaviour |
|---|---|
| Who answers | Countries marked **Present**, and only for the skill in hand. The Central Secretariat can record an answer for a present country; the record shows that Central entered it. |
| Individual skill | 1 or 2 competitors |
| Team skill | 1 team only |
| Changing an answer | Allowed until the Chair moves on, unless the meeting setting *Allow changing a vote* is off. Every change is in the activity log. |
| Which skills are listed | Active skills of current host countries. Withdrawn skills, skills closed for entries and skills of former hosts are left out. |
| Confirming | Only with no skill open, and only once. Earlier entries a country already made in a skill count toward its answer. Extra earlier entries are listed for review and never deleted. |
| Locking | Once confirmed, the round can't be changed or deleted. A meeting with answers can't be deleted. |

## Technical summary

- **Settings:** `settings.sectors` holds the six sectors, and each skill gets a `sector` field. `PUT /api/settings/sectors` is for Central only. New installs seed the sector for each sample skill.
- **Agenda item:** a registration round is an agenda item with `kind: "registration"`. It stores `queue` (skill IDs in calling order), `current`, `rounds[skillId] = { status, answers[country] = { join, count } }` and `confirmed`.
- **API endpoints:**
  - `POST /api/meetings/:id/agenda/:item/round`: the actions open, next, close and refresh.
  - `POST /api/meetings/:id/agenda/:item/answer`
  - `POST /api/meetings/:id/agenda/:item/confirm`: creates the entries in one transaction.
- **What countries see:** a country receives only its own answers and the number of countries that have answered. It sees a skill's totals only after that skill closes.
- **CSV:** the meeting CSV has one row per skill and country for the round.
- **Tests:** `test/registration-round.test.js` covers sector rules, the calling order, the answer limits, Central recording an answer, confirming, locking and the CSV.
