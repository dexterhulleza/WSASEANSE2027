# Proposal: choosing the skill officials in the meeting

**Status:** proposal for review. Nothing is built yet.

For each skill, the meeting chooses three officials:

| Post | Chosen from | How |
|---|---|---|
| **Jury Chairperson** | the **Technical Delegates** of the member countries | a **random draw** by the system that gives every country the same share |
| **Chief Expert** | the countries **taking part in the skill** | chosen by the participating countries |
| **Deputy Chief Expert** | the countries taking part in the skill, **except the Chief Expert's country** | chosen in the same ballot |

The officials are chosen after the Provisional registration has been adopted and the entries are created, so the system knows which countries take part in each skill. The whole list is then put to the members for adoption, like the registration results.

## Which skills

- **Official Skills only.** A TBD skill gets its officials when it becomes Official, with the same steps for that skill alone.
- Skills that are a Demo Skill or Withdrawn are left out.

## Step 1. Jury Chairperson: the draw

![Projector during the Jury Chairperson draw](skill-officials/1-projector-jury-chair-draw.png)

### Who is in the draw

Every member country that has a **Technical Delegate registered** in the Delegation tab. A country without one is listed as "not in the draw" before the draw starts, so it can still register one.

The Jury Chairperson is the person, not just the country. The name comes from the Delegation tab. If a country later replaces its Technical Delegate, the post follows the new Technical Delegate.

### Equal opportunity

With **S** skills and **N** countries in the draw, every country chairs either ⌊S ÷ N⌋ or ⌈S ÷ N⌉ juries. For example:

- 13 skills, 11 countries: every country chairs 1 jury, and 2 countries chair 2.
- 22 skills, 11 countries: every country chairs exactly 2.

Which countries get the extra posts, and which skill goes to which country, is decided by the draw. No country can chair two juries more than another.

### Neutrality (recommended)

A Jury Chairperson is **not from a country that competes in that skill**, and not from the skill's host. The draw meets this rule wherever it can while keeping the equal share. If both cannot be met for a skill, for example because almost every country takes part in it, the equal share wins. The skill is then marked "Chair from a participating country" so the meeting can see it.

### How the draw works

1. The Chair presses **Draw**. The server creates a random 256-bit **draw code** using the operating system's secure random generator.
2. From the code, the list of skills and the list of countries, the server works out the assignment:
   - shuffle the countries;
   - give each country its share;
   - match countries to skills while respecting neutrality.
3. The projector reveals the result skill by skill. A side panel shows how many juries each country chairs, so everyone can see the shares are equal.

### Trust and checking

- The **same code always gives the same result**. The code, the lists and the result go into the minutes (CSV). Anyone can press **Check the draw** to recompute it and see that it matches.
- **Redraw** is possible only before the results are put to the members. It needs a reason, which is logged, and every earlier draw stays in the record.
- Nobody, including the Central Secretariat, can choose or edit a Jury Chairperson by hand. The only way to change one is a redraw.

## Step 2. Chief Expert and Deputy Chief Expert: the ballot

![A participating country's ballot, and a non-participating country on standby](skill-officials/2-phone-chief-expert-ballot.png)

The Chair calls the skills one at a time, as in the registration round, sector by sector and A to Z.

- **Only countries taking part in the skill vote** (recommended). Their experts will work under the Chief Expert. Other countries see "Please stand by".
- One ballot per country with two choices: **Chief Expert** and **Deputy Chief Expert**. They must be **two different countries**: the screen greys out the country already chosen as Chief Expert, and the server refuses a ballot with the same country twice. A country may choose itself.
- The country's expert name is shown next to it when the entry has one. Otherwise the post goes to the country, and the name is taken from the entry once it is filled in. The expert name is already required at the Definitive stage.

### Counting

- **Chief Expert:** the country with the most Chief Expert votes.
- **Deputy Chief Expert:** the country with the most Deputy votes, not counting the country that became Chief Expert. If it was the Deputy winner, the next country moves up.
- **Ties** are settled by a draw with its own logged code. The ballot shows "decided by draw".
- **Never the same person or country for both posts.** The server enforces this whatever the votes are.
- **Optional, for equal opportunity:** a limit on how many Chief Expert posts one country can hold, for example 2. Above the limit, the next country in the count takes the post.

### Special cases

- **3 participating countries** (the smallest an Official Skill can have): the same ballot works.
- **A participating country is absent:** it cannot vote, but it can still be chosen.
- **Fewer votes than countries:** the Chair can close the skill when every present participating country has answered, or at any time with "Close voting".

## Step 3. Adoption, then recording

![Chair's console with all three posts per skill](skill-officials/3-console-skill-officials.png)

1. When every skill has its three officials, **Put to the members for adoption** adds the agenda item *Adoption of the skill officials* (Adopt / Abstain / Do not adopt). Every member's ballot shows the full table.
2. When the decision is **Approved**, the Chair presses **Record the appointments**. The officials are saved on each skill and shown in the Skills catalogue, in each country's Entries tab and in the CSV.
3. If the meeting does not approve, the Chair can redraw or reopen a skill and put it to the members again.

## The meeting screens

- **Projector:** the draw reveal, then each skill's ballot with who has answered, then the full table.
- **Country screen:**
  - the ballot when the country takes part in the skill;
  - standby when it does not;
  - "Your country chairs: Welding, Cooking" after the draw.
- **Chair's console:** a new **Skill officials** tab with the steps strip (Draw → Choose → Adopt → Record), the draw, the ballots and the table.

## Rules the server would enforce

- The Jury Chairperson is always the registered Technical Delegate of the drawn country.
- Shares differ by at most one between countries. A draw that breaks this is rejected.
- The Chief Expert and the Deputy are from countries taking part in the skill, and are never the same country.
- Only participating, present countries can answer a skill's ballot.
- Nothing can be changed once the list is put to the members, except by deleting that adoption item before anyone votes.

## Decisions needed

1. **Neutral Jury Chairperson.** Should the Jury Chairperson never be from a country competing in the skill, or from the skill's host? *Recommended: yes, where the equal share allows.*
2. **Who votes for the Chief Expert and Deputy?** The participating countries only, or every member present? *Recommended: participating countries only.*
3. **Limit on Chief Expert posts per country.** For example, at most 2. *Recommended: yes, set in Settings, default 2.*
4. **Technical Delegate missing at the time of the draw.** Leave the country out of the draw, or draw it and let it name its Technical Delegate later? *Recommended: leave it out, with a warning before the draw so it can register one.*
5. **Carry-over between meetings.** If the draw is run again later, for example for a TBD skill that becomes Official, should countries that chaired fewer juries so far be drawn first? *Recommended: yes.*
