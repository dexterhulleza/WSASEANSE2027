# WorldSkills ASEAN Special Edition 2027 — Skills Registry

A web registry for the Central, Host and Country Secretariats:

- **Skills catalogue**: skills offered by each host country, with dates, capacity, documents and demand.
- **Entries**: Country Secretariats register competitors or teams in any skill, only while a registration stage (Interest, Provisional, Definitive) is open. The stage is set by the schedule, never chosen by hand.
- **Delegations**: each country registers its Official Delegate, Technical Delegate, Technical Delegate Assistants, Team Leaders and any extra roles, within the places the Central Secretariat allows.
- **Host desk**: host countries manage their skills, host information and documents, and record a decision on every entry they receive.
- **Deleting skills**: a host country can delete any of its skills from the Host desk (**Delete** on the row in *Our skills*, click twice to confirm) while no country has entered it and no meeting has used it (a registration round answer or late change, or a skill officials post). The Central Secretariat can do the same. Otherwise the Delete button is greyed out with the reason, and the skill must be set to *Withdrawn* first. Beyond that, a skill can be deleted once its host declines it (status *Withdrawn*) or the country is unticked under Host countries. The host country can delete its own withdrawn skill while no country has entered it; the Central Secretariat can delete it together with its entries and documents. The Central tab lists countries that are no longer hosts but still have skills, with one button to delete all of them. Skills of a former host can't be edited; tick the country again to keep them. Every deletion is in the activity log.
- **Meetings**: Organizing Committee meetings with a roll call, voting on each agenda item (Approve / Abstain / Disapprove, or Accept / Abstain / Do not accept) with remarks, the Committee's decisions, a projector view and CSV minutes. See [Meetings](#meetings).
- **Provisional registration round**: during a meeting the Chair calls each skill, sector by sector and A to Z, and every present country answers whether it joins and with how many competitors. The members then adopt the summary (by skill or by country) by vote, and all the Provisional entries are created at once. See [Provisional registration round](#provisional-registration-round).
- **Central**: skill sectors, registration periods, host countries, roles and places, accounts, the event logo, demand vs capacity, entry decisions, CSV exports and an activity log.

The rules are enforced by the server, not just the page: a country can only read and change its own entries, delegation and files; hosts only their own skills; registration windows and delegation places are checked on every save.

## Using the registry

- **Home** is the first page after sign-in. **What to do now** lists what this account still has to do, each with a button, above the registration stage timeline (with days left).
- **Navigation:** Home, Skills, Entries, Delegation, Host desk, Meetings and Central. On phones these are in a bottom bar (five places; the rest under *More*). Central and the Host desk have sub-pages, and the address keeps the sub-page, the console tab and the catalogue filters (`#central/accounts`, `#skills?host=PH`).
- **Account menu** (initials, top right): Change password, Larger text, Sign out, and for the Central Secretariat *Act for a country*, shown by an amber banner with **Stop** while it is on.
- **Phones:** the catalogue is a list of cards by sector, and tables show each row as a card. A **?** next to a term explains it.
- **Forms:** errors appear next to the field. Settings, Delegation settings and Sectors show an *Unsaved changes* bar. Some actions offer **Undo** for 8 seconds (mark absent, remove a delegate, disable an account, change a decision).

## Meetings

The Meetings tab runs Organizing Committee meetings (a "1st Organizing Committee Meeting" is created on first start, with an empty agenda).

**Central Secretariat** (Meetings tab):

1. Add agenda items: title, proposal text, choice set (Approve / Abstain / Disapprove, Accept / Abstain / Do not accept, or "for information, no vote") and the remarks rule (optional, required when abstaining or voting against, or off).
2. Start the meeting and open the roll call. Each country confirms attendance from its own account; Central can also mark a country present or absent. Quorum is a simple majority of member countries.
3. The **Now** bar at the top of the console shows the item in hand and one **Next step** button (start the meeting, open the roll call, open or close voting, record the decision, call the next skill, and so on). Keyboard: **N** next step, **O** open or close voting, **1–6** console tabs, **P** projector, **?** help. Open one item at a time (opening an item closes any other open item). Votes and remarks appear live; close voting and record the decision (Approved, Not approved, Deferred, Noted).
4. **Country screen** settings decide what countries see: the full agenda or only the current item, results (never, after voting closes, or live), the per-country breakdown, the "x of y have voted" count, and whether a vote can be changed until voting closes. A preview shows exactly what a chosen country sees.
5. **Projector view** for the room (the Now bar's *Projector shows* picks the open item, the roll call, the registration summary or the skill officials), and **CSV** export of attendance, votes and remarks (the minutes). The projector shows each country's **flag** and the **name and position of its representative**, on the roll call and on every vote. Set them under Attendance → *Representative & flag* (the flag is uploaded once and used for every meeting: SVG, PNG, JPG or WEBP up to 1 MB; without one, the country code is shown). Countries can also give the representative's name and position when they check in.

**Voting cards.** Countries vote by tapping one of the WorldSkills ASEAN 2027 voting cards, the same as those raised in the room: **green** to approve (affirmative), **yellow** to abstain, and **red** to disapprove (negative). The chosen card is lifted and the others fade, and the recorded vote shows its card. The card images are in `public/cards/`.

![Voting cards on the country screen](docs/screenshots/voting-cards.png)

**Country Secretariats** see one card at a time, chosen by the meeting state: confirm attendance, vote now, vote recorded, or answer in the registration round. When no agenda item is open, the screen goes to **standby**: a clock, "Please stand by", the next agenda item (if the agenda is shown to countries) and the last result folded away below. It wakes up by itself when the Chair opens the next item. Data a country is not allowed to see is filtered by the server, never sent to the browser. A country has one vote per item: any of its accounts can cast or change it, and the last one counts. The Central Secretariat cannot vote on behalf of a country. Every vote, check-in and decision is in the activity log.

Only one meeting can be in session at a time.

**Resetting a meeting.** **Reset meeting data** in the meeting's ⋯ menu clears everything recorded, for example after a rehearsal. **Only the agenda remains**: the meeting keeps its title, date, venue, settings and agenda items, and goes back to *upcoming*.
- **Cleared in the meeting:** attendance and representatives, votes, remarks, decisions, the notice, the projector view (back to the open item), registration answers and late changes, and skill officials draws and choices. The lists of skills of the round and of the skill officials are rebuilt from the registry once the statuses are put back, so the skill officials list only the skills that are still Official. Votes or answers a country picked but did not send are dropped from its screen too.
- **Kept:** the agenda items (title, description, choices), and the meeting's title, date, venue and options.
- **Removed:** the adoption items. They are added again from the round or officials item.
- **Taken back from the registry:** the Provisional entries the meeting created (by the round or a late change) are deleted, with any names or files added to them since; entries it withdrew or moved to Provisional are put back as they were; skill statuses it set (Official, TBD) go back to what they were before the meeting; and the Jury Chairperson, Chief Expert and Deputy it recorded are removed from the skills.
- **Confirmation:** the dialog lists what will be cleared and taken back. The meeting must be closed first, and if it has a record, you are offered the CSV and must type its title.
- **Log:** the reset, with what was taken back, is noted in the change log.
- **Meetings reset before this version:** reset them again to remove the officials and entries they left. Skill statuses they set can't be traced any more; change them in the skill's *Edit* form if needed.

**Resetting the registration round or the skill officials.** To run just one of them again, use **Reset round** (Registration round tab, next to *Export CSV*) or **Reset** (Skill officials tab). The rest of the meeting (attendance, other items, votes, decisions) is kept, and the meeting can stay in session.
- **Registration round:** every answer and late change is cleared, the list of skills is rebuilt, and its adoption item is removed with its votes. The Provisional entries it created are deleted, entries it withdrew or moved are put back, and skill statuses (Official, TBD) go back to what they were before. If skill officials were assigned from the round, reset them first.
- **Skill officials:** the draws, the Chief Expert and Deputy choices and the adoption item are cleared, and the officials recorded on the skills are removed.
- **Start the registry from zero (optional):** every reset dialog (round, skill officials, meeting) offers a box to tick that also puts every Official and TBD skill back to *Proposed*, removes the officials recorded on skills, and deletes **every entry of every country**, with their files, so no country is taking part any more. Use it after rehearsals or resets that left statuses or entries the reset can't trace. Demo and Withdrawn skills keep their status. The Reset buttons show whenever the registry has something to clear this way, even if the item itself is empty.
- **Confirmation:** the dialog lists what will be cleared and taken back, and asks for the item's title. The reset is noted in the change log. It also works for rounds and officials recorded before this version.

**Deleting a meeting.** Use **Delete meeting** in the meeting's ⋯ menu. Any meeting can be deleted, but not while it is in session: close it first (the dialog offers to). An upcoming meeting with nothing recorded is deleted after one confirmation. A meeting with a record (votes, decisions, attendance, registration answers or an officials draw) shows what will be lost and a link to download the minutes (CSV), and the meeting's title must be typed to confirm. Entries, skill statuses and officials that the meeting already created stay in the registry. The deletion, with what the meeting held, is noted in the change log.

**Next meeting.** Press **New meeting** (or **New meeting with this agenda** in a meeting's ⋯ menu). The form suggests the next title (for example *2nd* → *3rd Organizing Committee Meeting*) and the same venue. Under **Agenda** it offers to copy the agenda of the most recent meeting, or of any other meeting, or to start empty. Tick the items to copy (All / None). Optionally, it also copies the country screen and projector settings. To add items from an earlier meeting to a meeting that already exists, use **Copy from a meeting** in *Agenda & voting*.

What is copied, and what starts fresh:
- Every copied item is new: it is pending, with no votes, no remarks and no decision.
- The title, proposal text, choice set, choice labels and remarks rule are kept.
- A registration round or skill officials item gets a new list of skills from today's settings.
- The items that put a round or the officials to the members are not copied, because they are added again from the round or officials item.
- Attendance is not copied, and the source meeting is not changed.

![New meeting with the agenda copied from the previous meeting](docs/screenshots/new-meeting-copy.png)

![Country voting screen](docs/screenshots/country-vote.png)

![Country screen on standby](docs/screenshots/country-standby.png)
![Central: agenda and voting](docs/screenshots/central-agenda.png)
![Phone: vote recorded](docs/screenshots/phone-voted.png)

## Provisional registration round

The Provisional registration is done live in an Organizing Committee meeting instead of by each country on its own.

1. **Sectors.** In the Central tab, under **Skill sectors**, the Central Secretariat chooses the sector of each skill. There are six: Construction and Building Technology; Creative Arts and Fashion; Information and Communication Technology; Manufacturing and Engineering Technology; Social and Personal Services; Transportation and Logistics. *Fill in the usual sector* suggests one for well-known WorldSkills skills; check it, then press **Save sectors**.
2. **Add the round.** In Meetings → *Agenda & voting*, press **Add registration round**. It lists every active skill of a current host, sector by sector and A to Z within a sector. (If sectors or skills change before anyone answers, use **Rebuild the list of skills** in the console.)
3. **Call each skill.** In the **Registration round** tab the Chair calls the first skill, then **Close and call next**. Any skill in the list can be called or reopened by clicking it.
4. **Countries answer** on their own screens: **Join** or **Not joining**. For an individual skill a joining country chooses **1 or 2 competitors**. For a team skill it can send **1 team** only. The server enforces both limits. Host countries answer for their own skills like everyone else. Only countries marked present can answer, and they can change the answer until the Chair moves on, unless *Allow changing a vote* is off. The Central Secretariat can record the answer for a present country (✎ on its tile), which is marked "recorded by Central".
5. **Live counts.** The console and the projector show who has answered, the countries joining and the competitors, against the skill's minimum and maximum.
6. **Summary and adoption.** Once the last skill has been called and closed, the **projector** switches to the summary: Official Skills, TBD, countries joining and competitors, then every skill sector by sector with the flags of the countries joining (or every country with its skills, using the *By skill / By country* switch on the screen). It stays up until the adoption vote opens. In the console the summary can be shown as a table, **by skill** (countries joining each skill) or **by country** (skills each country joins), always sector by sector. **Put to the members for adoption** adds the agenda item *Adoption of the Provisional registration results* (Adopt / Abstain / Do not adopt) right after the round. Every member's ballot shows the full summary, by skill or by country. Answers are frozen while it is on the agenda. Deleting the item reopens the round, but only before anyone votes.

   ![Projector summary by skill](docs/provisional-registration/projector-summary-by-skill.png)

   - **Official Skill or TBD.** Every summary also applies the **minimum participation rule**, set in Central → Settings (default: at least **5 competitors from at least 3 countries**; a team counts as its members unless set otherwise). Skills that meet it are **Official Skills**; the rest are **TBD**, with what is missing. The rule is frozen when the results go to the members.
7. **Create entries.** When the Committee records the decision **Approved** on the adoption item, the Chair presses **Create N Provisional entries**. Each skill's status also becomes **Official** or **TBD** under the adopted rule (Demo Skills and withdrawn skills are not changed). All entries are then created at once: one per competitor in an individual skill, one per team in a team skill. Each entry has the stage Provisional and the decision Pending. A country's earlier entries in a skill count toward its answer, and any extra earlier entries are listed for review. After that the round is locked, and it is exported in the meeting CSV.

Countries absent from the meeting register afterwards in the Entries tab while the Provisional stage is open.

### Late changes after the round

Once the round is confirmed (entries created), a country can still change its mind about a skill: join it, change its number of competitors, or withdraw. The adopted round is never rewritten; late changes are recorded on top of it. **There is no members' vote: the Chair's decision is final.**

1. **Request.** A present country presses **Ask for a late change** in Meetings, chooses the skill and the new answer (Not joining / Join with 1 / Join with 2), and can add a reason. A country has at most one pending request per skill and can withdraw it until the Chair decides.
2. **Review.** In the **Registration round** tab, the **Late changes** panel lists the requests with their effect on the skill: competitors and countries before and after, and whether it would become **Official** or **TBD** under the rule adopted with the round. A warning is shown if the withdrawing country holds the skill's Jury Chairperson, Chief Expert or Deputy post.
3. **Decide.** **Agree and apply** applies the change at once: new Provisional entries are created (decision Pending), or the extra entries of a country that withdraws or lowers its number are withdrawn (most recent first), and the skill is set to **Official** or **TBD** again. **Decline** leaves the entries as they were; a declined request can be reopened.

The Central Secretariat can also **Record a change for a country** (for example one asked for from the floor); it applies at once, like an agreed request. **Every table follows the applied changes:** the console's summary (Table, By skill, By country), the skill list, the projector summary and the countries' screens show the round as it stands now. Each answer changed by a late change is outlined with a dashed line, and hovering over it shows the adopted answer. The members' adoption ballot keeps the record as adopted. In the meeting CSV, a changed answer reads, for example, *Join: 1 competitor (late change; adopted: Not joining)*, and each late change also has its own row. The **Next step** button in the meeting bar points the Chair to new requests, the country sees the outcome on its screen, and late changes are included in the meeting CSV and the change log.

![Late change requests in the Chair console](docs/provisional-registration/late-2-chair-review.png)

![Chair console](docs/provisional-registration/2-chair-console.png)

More screenshots: [docs/provisional-registration-session.md](docs/provisional-registration-session.md).


## Skill officials

After the registration round, a **Skill officials** agenda item assigns, by consensus and skill by skill, the **Jury Chairperson**, the **Chief Expert** and the **Deputy Chief Expert** of every Official Skill.

- **Jury Chairpersons** are drawn by the system **per country**, among all member countries, whether or not their Technical Delegate is registered yet. The country's Technical Delegate chairs the jury; until one is registered the jury shows *name to follow*, and the name appears everywhere as soon as the country registers its Technical Delegate in the Delegation tab. Every country chairs the same number of juries, give or take one. Where those shares allow, the chair is not from a country taking part in the skill or hosting it; this rule can be switched off in the meeting.
- The meeting can change any chair, then confirms. Each draw has a code that anyone can use to check it, and redraws need a reason.
- The **Chief Expert** and the **Deputy** are chosen together from the countries taking part in the skill. They are never the same country.
- The whole list is then **put to the members for adoption** (Adopt / Abstain / Do not adopt), with the list on every ballot. Once the decision is **Approved**, **Record the appointments** saves them on the skills.

See [docs/skill-officials.md](docs/skill-officials.md).

## Look and feel

The interface uses the same light design system as the OCM voting app: a blue header (`#0a3a7a` to `#0f4ea6`), white cards with soft shadows and 12px corners, underline tabs and system fonts. There is no dark mode, and no web fonts are loaded from Google (the Content Security Policy blocks external fonts).

## How it is built

| Part | Choice |
|---|---|
| Server | Node.js 22, standard library only (no npm packages to install or patch) |
| Database | SQLite (built into Node 22) in the `/data` volume |
| Files | Stored in `/data/uploads`, served only to people allowed to see them |
| Sign-in | Email and password (scrypt hashes), session cookies, rate-limited sign-in |
| Live updates | Server-sent events refresh every open browser after each change |
| HTTPS | Caddy, with automatic Let's Encrypt certificates |
| Image | Built by GitHub Actions and published to `ghcr.io/dexterhulleza/wsaseanse2027` |

## Recommended Hostinger setup

| Item | Recommendation |
|---|---|
| Plan | Hostinger **KVM 1** (1 vCPU, 4 GB RAM) is enough for 11 countries; KVM 2 if you expect heavy document uploads |
| OS template | **Ubuntu 24.04 with Docker** |
| Domain | A subdomain, e.g. `registry.yourdomain.org`, with an **A record** pointing to the VPS IP |
| Firewall | Allow ports **22, 80, 443** only (hPanel → VPS → Security → Firewall) |
| Backups | Turn on Hostinger weekly VPS backups **and** the daily database backup below |

### Option A — SSH (recommended)

```bash
# on the VPS
git clone https://github.com/dexterhulleza/WSASEANSE2027.git registry
cd registry
cp .env.example .env
nano .env            # set DOMAIN, ADMIN_EMAIL, ADMIN_PASSWORD
docker compose up -d --build
docker compose logs -f app    # shows "Central Secretariat account ready"
```

Open `https://<your DOMAIN>` and sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`. The first start creates that Central Secretariat account and seeds the 17 proposed skills; after that the `ADMIN_*` values are ignored, so you can remove `ADMIN_PASSWORD` from `.env`.

Update to a new version:

```bash
cd registry && git pull && docker compose up -d --build
```

### Option B — Hostinger Docker Manager (hPanel)

1. After the first push, GitHub Actions publishes the image. In GitHub go to **Packages → wsaseanse2027 → Package settings** and set visibility to **Public** (the image holds no data or secrets), or log the VPS in to `ghcr.io`.
2. In hPanel open **VPS → Docker Manager → Compose → URL** and paste
   `https://github.com/dexterhulleza/WSASEANSE2027/blob/main/docker-compose.yml`.
3. Add the environment variables `DOMAIN`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, then **Deploy**.
4. To update later, redeploy the project (it pulls the newest `latest` image).

### Already running another site on ports 80/443?

Use `docker-compose.no-proxy.yml`, which publishes the app on `127.0.0.1:3000` only, and point your existing proxy (Traefik, Nginx Proxy Manager) at it with HTTPS:

```bash
docker compose -f docker-compose.no-proxy.yml up -d --build
```

## Backups

Daily consistent snapshot of the database and a copy of new uploads into the data volume (keeps 14):

```bash
# crontab -e on the VPS, runs at 02:30
30 2 * * * cd /root/registry && docker compose exec -T app npm run backup >> /var/log/registry-backup.log 2>&1
```

Copy backups off the server regularly, for example:

```bash
docker compose cp app:/data/backups ./backups-$(date +%F)
```

Restore: stop the app, copy a `registry-*.db` snapshot over `/data/registry.db` in the volume, start again.

## Account commands (run on the VPS, in the registry folder)

```bash
# Demo Country Secretariat accounts for all 11 countries (for testing and training).
# Prints each email and password once: <code>.secretariat@wsaseanse2027.tech, e.g. vn.secretariat@wsaseanse2027.tech
docker compose exec app npm run demo-accounts
docker compose exec app npm run demo-accounts -- --reset    # new passwords for all demo accounts
docker compose exec app npm run demo-accounts -- --remove   # delete them before go-live

# Forgot the administrator password? Sets a new temporary one (asked to change at sign-in).
docker compose exec app npm run reset-admin                  # lists Central Secretariat accounts
docker compose exec app npm run reset-admin -- you@example.org
```

## Settings (environment variables)

| Variable | Default | Meaning |
|---|---|---|
| `DOMAIN` | — | Public domain; Caddy requests its HTTPS certificate |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | — | First Central Secretariat account (first start only; password 10+ characters) |
| `ALLOW_SIGNUP` | `true` | Show "Request an account" on the sign-in page. Set `false` to create every account yourself |
| `APP_TIMEZONE` | `Asia/Manila` | Time zone for registration open/close dates |
| `SESSION_DAYS` | `7` | How long a sign-in lasts |

## Accounts and roles

- **Central Secretariat**: sees the Central tab, can act for any country (*Act for a country* in the account menu), sets registration periods, roles and places, skill status (Official, Demo Skill), approves accounts and resets passwords.
- **Country Secretariat**: one or more accounts per country. Manages its country's entries and delegation. If the country is a host, it also gets the Host desk.
- New accounts created by the Central Secretariat get a one-time password and must set their own at first sign-in. Self-registered accounts wait for approval.
- There is no email sending: password resets are done by the Central Secretariat from the Accounts panel.

## Data protection

The registry holds names and contact details of competitors (some may be under 18) and delegates. Before going live, agree a short privacy notice with the OCM, keep `ALLOW_SIGNUP` under review, limit Central accounts to the people who need them, and follow the Philippine Data Privacy Act of 2012 and each member state's rules.

## Development

```bash
npm start      # http://localhost:3000 (set COOKIE_SECURE=false, ADMIN_EMAIL, ADMIN_PASSWORD)
npm test       # end-to-end checks of the permission, registration, meeting and skill-deletion rules
```

Requires Node.js 22.13 or later. No `npm install` needed.
