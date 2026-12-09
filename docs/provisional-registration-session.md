# Proposal: Provisional registration as a live meeting round

> Status: **proposal only, not built yet.** The screenshots are mockups in the registry's current design system.

## Why change

Today, after the meeting, each country fills in Provisional entries one by one in the **Entries** tab. Hosts only see demand once every country has finished. Disagreements then have to be settled by email after the meeting.

Under this proposal the registration happens **during the meeting**. The Chairperson calls each skill in turn, and every country answers at once from its phone or laptop. Everyone sees the demand for each skill before the meeting moves on.

## The new process

1. **Chair calls a skill.** Skills are called **sector by sector**, and alphabetically by skill name within each sector. Sectors are also called alphabetically:
   - Construction and Building Technology
   - Creative Arts and Fashion
   - Information and Communication Technology
   - Manufacturing and Engineering Technology
   - Social and Personal Services
2. **Countries answer.** Each present country answers **Join** or **Not joining**. If it joins, it says how many competitors it will send:
   - **Individual skill:** 1 or 2 competitors (a maximum of 2 per country).
   - **Team skill:** 1 team only. The team size comes from the skill (e.g. 2 competitors), and the country can't change it.
3. **Live tally.** The Chair console and the projector show:
   - who has answered
   - total competitors against the skill's minimum and maximum (or workstations)
4. **Chair closes the skill and moves to the next one.** A country can change its answer until the skill is closed. The Chair can reopen a skill if a delegate made a mistake.
5. **Results and confirmation.** At the end, a skill × country matrix shows every answer. When the Chair presses **Create N Provisional entries**, the registry creates one entry per competitor. For a team skill it creates one entry per team. Every entry starts as **Pending**.

## Screenshots

### A. Chair console: calling skills in sector order
![Chair console](provisional-registration/a-chair-console.png)

### B. Country (phone): individual skill, 1 or 2 competitors
![Phone, individual skill](provisional-registration/b-phone-individual.png)

### C. Country (phone): team skill, 1 team only
![Phone, team skill](provisional-registration/c-phone-team.png)

### D. Projector: live tally
![Projector](provisional-registration/d-projector.png)

### E. Results matrix and entry creation
![Results](provisional-registration/e-summary.png)

## Rules the server enforces

| Rule | Behaviour |
|---|---|
| Who can answer | Only countries marked **Present** in the meeting, while the skill is open |
| Individual skill | `competitors` must be 1 or 2 |
| Team skill | `teams` is fixed at 1; the count comes from the skill's team size |
| Changing an answer | Allowed until the Chair closes the skill; each change is logged |
| Withdrawn / former-host skills | Left out of the queue automatically |
| Duplicates | Confirming twice never creates entries twice: the round stores the IDs of the entries it created |

## What changes in the app

- **Skills** get a new **Sector** field (one of the five sectors above). The queue order is: sector, then skill name.
- **Meetings** get a new agenda item type, **Provisional registration round**. When added, it builds the queue from the active skills.
- **New API:**
  - `POST /api/meetings/:id/items/:item/answers`: a country's answer.
  - `POST …/advance`, `POST …/reopen` and `POST …/confirm`: Chair only.
- **Updates are live** over the existing SSE channel. The Chair console, the projector and the phones refresh without reloading.
- **CSV export** of the results matrix, for the minutes.
- **Entries tab stays.** A country absent from the meeting can still register until Provisional registration closes (8 Jan 2027). Entries made in the meeting can be edited there afterwards (e.g. competitor names).

## After the meeting

Hosts review demand per skill with a simple rule:
- **Below minimum:** the host decides whether the skill continues, perhaps as a Demo Skill.
- **Within range:** all entries are Accepted.
- **Above maximum:** the host can cap it at 1 per country; second competitors go to **Reserve**.

## Decisions needed

1. **Sector for each skill.** The mockup uses the five sectors above. Please confirm the list and assign each skill.
2. **Host's own skill.** Should the host country answer for its own skill like everyone else, or be counted as joining automatically?
3. **Entry creation.** Should entries be created only when the Chair confirms at the end (recommended), or as each skill closes?
4. **Absent countries.** Should they be able to answer remotely while the round is open, or only through the Entries tab afterwards?
