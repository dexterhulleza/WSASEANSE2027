# UI/UX recommendations: responsiveness and an easier interface

**Status:** implemented, all four phases. See [What was built](#what-was-built) at the end. The findings and recommendations below are kept as they were reviewed.

**How this was reviewed:** every main screen was opened in Chromium on the demo data, as a Country Secretariat (Philippines, also a host) and as the Central Secretariat. Screens were captured at three sizes:

- phone: 320 px wide, iPhone SE;
- tablet: 820 px;
- laptop: 1366 px.

The findings below come from those screenshots.

## In short

1. **On phones, some screens do not fit.**
   - The Skills catalogue table is wider than the phone (774 px on a 320 px screen), so the whole page scrolls sideways.
   - The top tabs are cut off ("Philippines entri…"), and nothing shows that more tabs exist.
2. **Long pages.**
   - The Central page is one page of about 20,000 px on a laptop and 35,000 px on a phone: sectors, settings, accounts, demand, decisions and the log, one after another.
   - The Host desk is about 11,000 px on a phone.
3. **Users have to work out what to do next themselves.** No screen says "this is the stage we are in, and this is what you still need to do".
4. **The meeting screens for countries are already clear** (one card at a time, standby, the ballot). The **Chair's console** works, but it shows many buttons at once, and the next step is not always the obvious one.

![Phone mockup of the main recommendations](ui-ux/5-mockup-phone.png)

*Mockup: A, a home screen with "What to do now" and the stage timeline. B, the catalogue as cards grouped by sector. C, Central split into sub-pages, with the account actions in a menu. All three use a bottom navigation bar on phones. The figures in the mockup are illustrative.*

## 1. Responsiveness (phones and tablets)

| # | What we saw | Recommendation | Effort |
|---|---|---|---|
| 1.1 | The **Skills catalogue table** is 774 px wide on a 320 px phone; the page scrolls sideways and the stat cards are cut. | Under 700 px, show **one card per skill**: name, host, status, entries and countries, a demand bar, and the officials line. Group the cards by **sector headers** instead of repeating the sector in every row. Keep the table on tablet and laptop. | M |
| 1.2 | **Top tabs are cut off** on phones; country names make them long ("Philippines entries", "Philippines delegation"). | Shorter tab labels: **Skills, Entries, Delegation, Host desk, Meetings, Central**. The country is already shown in the header. On phones, a **bottom navigation bar** with icons (5 places at most, with "More" for the rest). | M |
| 1.3 | **Header on phones:** "Password" and "Sign out" take a full row; Central also has "Acting for". | One **account button** (initials) that opens a menu: who is signed in, *Act for a country*, *Change password*, *Sign out*. While acting for a country, show a coloured banner: "Acting for Viet Nam · Stop". | S |
| 1.4 | **Stat cards stack one per row** on phones: 6 tall cards on Entries before any entry is visible. | On phones, a **2-column grid** of compact stat cards. Show at most 4 and put the rest in "More figures". | S |
| 1.5 | **Accounts table on a laptop:** the action buttons are cut ("Reset passw…") and squeezed into three rows. | One **"⋯" menu per row** (Reset password, Disable, Delete). Show the status as a pill and "Last sign-in" as relative time ("2 h ago"). | S |
| 1.6 | **Meetings on phones (Central):** the meeting title, four buttons and four stat cards come before the tabs. | On phones, a compact header (title, status pill, one "⋯" menu for Edit, Projector, CSV, Close). The Chair's console is meant for a laptop: under 700 px, say so and show a read-only summary. | M |
| 1.7 | **Tables with many columns** (entries, demand, officials) rely on sideways scrolling inside a box, with no sign that there is more. | On phones, turn rows into cards (as in 1.1). Where a table must stay, keep the first column fixed and show a fade at the right edge. | M |
| 1.8 | **Date fields** show the browser's format (in the test browser, mm/dd/yyyy), while the rest of the app writes "8 Jan 2027". | Show the date in words under each date field ("Thursday 8 January 2027"), so a wrong month/day order is visible. | S |

![The catalogue on a 320 px phone](ui-ux/1-phone-catalogue-too-wide.png)
![Stat cards on the Entries page on a phone](ui-ux/2-phone-entries-stat-stack.png)

## 2. Navigation and page structure

| # | Recommendation | Why |
|---|---|---|
| 2.1 | **Split Central into sub-pages:** Overview · Settings · Accounts · Sectors · Demand & decisions · Log. **Overview** lists what needs attention: account requests waiting, countries without a Technical Delegate, TBD skills, entries to decide. | One 20,000 px page makes it hard to find anything. Each part is used at different times. |
| 2.2 | **Split the Host desk** the same way: My skills · Entry decisions · Host information. | It is 11,000 px on a phone. |
| 2.3 | **Remember the position:** the sub-page, filters and search stay as they were after an action or a page reload (keep them in the URL). | Live updates re-render the page. Users should not lose their place. |
| 2.4 | **Breadcrumb-style titles** in detail sheets ("Skills › Cooking") and a fixed **Close** button at the top on phones. | The skill sheet is long on phones. |

## 3. Easy to understand and follow

| # | Recommendation | Why |
|---|---|---|
| 3.1 | **A home screen for each role, with "What to do now"** (mockup A). Show the stage timeline (Interest ✓ → **Provisional** → Definitive), the days left, and the 2–3 things this user still has to do, each with a button. Countries see, for example, entries without competitor or expert names, a missing Technical Delegate, or a meeting in session. Hosts see entries waiting for a decision. Central sees account requests and countries without a Technical Delegate. | Today users have to piece this together from banners, tables and counts. |
| 3.2 | **Explain the terms where they appear:** C1–C3, Min–Max, Places, Demand, TBD, Official Skill, Provisional/Definitive. Use a small "?" next to a column header that opens a one-line explanation. Rename **Places** to **Places left**, and **Demand** to **Against min/max**. | Newcomers to WorldSkills terms will not know them. |
| 3.3 | **Fewer words in page introductions.** Keep the first sentence and move the rest behind "How this works". | The long introductions on Entries and Meetings push the content below the fold on phones. |
| 3.4 | **One primary button per screen**: the next step is the only blue (filled) button, and everything else is plain. In the Chair's console, use one **"Next step"** button that changes with the state: *Start item → Draw → Confirm → Call next skill → Put to the members → Record*. | In the console, several blue and green buttons compete. |
| 3.5 | **The same step strip everywhere** a process has steps: the registration round, skill officials, and the entry stages. Show done ✓, current (highlighted) and next. | The registration round and skill officials already use it. Entries would benefit too. |
| 3.6 | **Status colours used the same way everywhere:** green = done or OK, amber = needs attention or TBD, red = problem or danger, blue = information or current. "Close meeting" should not be the blue primary button: make it neutral, with a confirmation. | It is a consequential action shown as the main action. |
| 3.7 | **Show a hint when nothing is there yet**, saying what to do (for example, "No entries yet. Add one with **Add entry**"). | Some empty tables are only a blank box. |

## 4. Meetings

| # | Recommendation |
|---|---|
| 4.1 | **Chair's console:** keep the "Now" panel (the item in hand and its next step) **fixed at the top** while scrolling, with the countries' answers or votes below. |
| 4.2 | **Replace browser `confirm()` and `prompt()` pop-ups** with the app's own dialogs; there are 10 confirms and 1 prompt, the reason for drawing again. Each dialog says what will happen and has a clearly labelled button ("Close voting: 2 countries have not voted"). Browser pop-ups look like a warning from the browser, are blocked in some kiosk setups, and cannot be styled. |
| 4.3 | **Keyboard shortcuts for the Chair** (shown with "?"), for example N for next skill and O for open/close voting, so the Chair can keep their eyes on the room. |
| 4.4 | **Projector:** a "Show on projector" switch for the summary and for the list of officials. The Chair can then choose what the room sees, instead of it following the open item only. |
| 4.5 | **Country screens:** the action card is good. Add a small status bar ("Connected · updated 2 s ago"). If the live connection drops, say so and reconnect, so a delegate never votes from a stale screen. |

![The meeting header on a phone (Central)](ui-ux/3-phone-meetings-header.png)

## 5. Forms and feedback

| # | Recommendation |
|---|---|
| 5.1 | **Save per section, and show unsaved changes:** in Settings, a bar fixed to the bottom ("You have unsaved changes · Save · Discard"), and a warning when leaving the page with unsaved changes. |
| 5.2 | **Errors next to the field**, in addition to the message at the end of the form, with the page scrolled to the first error. |
| 5.3 | **Undo** instead of "are you sure?" for reversible actions (mark absent, remove a delegate): a toast with **Undo** for 8 seconds. |
| 5.4 | **Toasts** stay at least 4 seconds, are announced to screen readers, and never cover the primary button on phones (place them at the top). |

![Account actions cut off in the Accounts table](ui-ux/4-accounts-buttons-cut.png)

## 6. Accessibility

| # | Recommendation |
|---|---|
| 6.1 | **Touch targets of at least 44 × 44 px** on phones. The ↑ ↓ ✎ 🗑 buttons are 32 px, and small buttons are about 30 px high. |
| 6.2 | **Icons with text or a label:** emoji (🗑 ✎ 🎲) look different on each device. Use one simple icon set, and give every icon button a visible tooltip and an `aria-label`. |
| 6.3 | **Contrast:** check the grey helper text on the light-grey background, and the light text on the projector's dark background, against WCAG AA (4.5:1). |
| 6.4 | **Announce live changes:** when an item opens, voting closes, or the Chair calls the next skill, announce it in an `aria-live` region, and move focus to the new card on the country screen. |
| 6.5 | **A larger-text setting** for older delegates' phones and tablets, remembered on the device. |

## Suggested order

| Phase | Items | What it fixes |
|---|---|---|
| **1. Quick wins (about 2–3 days)** | 1.3 account menu, 1.4 compact stat cards, 1.5 row "⋯" menus, 1.8 dates in words, 3.2 term explanations, 3.6 colours, 6.1 touch targets | The most visible phone problems and confusing terms |
| **2. Phone layout (about 1 week)** | 1.1 catalogue cards, 1.2 bottom navigation and short tabs, 1.6 meeting header, 1.7 table cards | Every page fits a phone, with no sideways scrolling |
| **3. Guidance (about 1 week)** | 3.1 home with "What to do now", 2.1 Central sub-pages, 2.2 Host desk sub-pages, 3.4 one "Next step" button | Users always know where they are and what is next |
| **4. Polish** | 4.x meetings, 5.x forms, 6.2–6.5 accessibility | Fewer mistakes during live meetings, more inclusive |

## Decisions for you

1. **Bottom navigation on phones**, or keep the top tabs but make them shorter and scrollable? *Recommended: bottom navigation on phones and top tabs on larger screens.*
2. **A home screen** as the first page after sign-in, instead of the Skills catalogue? *Recommended: yes, for every role.*
3. **The Chair's console on phones:** read-only with a message, or fully usable? *Recommended: read-only under 700 px; the Chair uses a laptop.*

## What was built

All four phases were implemented, following the recommended answer to each of the three decisions: a bottom navigation bar on phones, a home screen for every role, and a read-only Chair's console under 700 px.

| Phase | Item | What changed |
|---|---|---|
| 1 | 1.3 | An **account button** with the user's initials opens a menu: name, email and role, *Act for a country* (Central), *Change password*, *Larger text* and *Sign out*. While acting for a country, an amber banner says so, with **Stop**. |
| 1 | 1.4 | Stat cards are a **2-column grid** on phones, at most four, with **More figures** for the rest. |
| 1 | 1.5 | Accounts: one **⋯ menu** per row (Reset password, Disable or Enable, Delete), the status as a pill, and **Last sign-in** as relative time ("33 min ago", exact time on hover). |
| 1 | 1.8 | Every date field shows the **date in words** under it ("Thursday 7 January 2027"). |
| 1 | 3.2 | A **?** next to C1–C3, Min–Max, Places left, Against min/max, Status, Stage, Decision, General rule and Quorum opens a one-line explanation. *Places* is now **Places left** and *Demand* is **Against min/max**. |
| 1 | 3.6 | Green means done or OK, amber needs attention, red is a problem, blue is the next step. **Close meeting** moved to the ⋯ menu as a neutral action with a confirmation. *Mark present* and *Open console* are no longer green. |
| 1 | 6.1 | Buttons, fields, chips and icon buttons are at least **44 px** on phones. |
| 2 | 1.1 | Under 700 px the catalogue shows **one card per skill**, grouped under **sector headers**. The host chips became a select. |
| 2 | 1.2 | Short tab labels: **Home, Skills, Entries, Delegation, Host desk, Meetings, Central**. On phones a **bottom bar** with icons holds five places; the rest are under **More**. |
| 2 | 1.6 | The meeting header is the title, the status and one **⋯ menu** (Close or Reopen, Edit, Projector, CSV, Delete). On phones the Chair's console is **read-only**: the Now panel, the agenda with its status and decisions, and attendance, with *Use the full console anyway*. |
| 2 | 1.7 | On phones, entries, delegates, host skills, accounts, demand and the log show **each row as a card**, labelled by column. Tables that stay tables keep their **first column fixed**, and a **fade** at the right edge shows there is more. |
| 3 | 3.1 | **Home** is the first page after sign-in: **What to do now** (a live meeting, entries without names, a missing Technical Delegate, entries to decide, skills without dates or limits; for Central: account requests, countries without a Technical Delegate, skills without a sector, TBD skills, entries without a decision), the **stage timeline** with days left, and four figures. |
| 3 | 2.1 | Central has sub-pages: **Overview** (Needs attention, figures, stages, exports, delegations by country) · **Settings** · **Accounts** · **Sectors** · **Demand & decisions** · **Log**. The sub-page tabs show counts of what is waiting. |
| 3 | 2.2 | The Host desk has sub-pages: **My skills** · **Entry decisions** (undecided entries first) · **Host information**. |
| 3 | 2.3 | The address keeps the place: `#central/accounts`, `#meetings/officials`, `#skills?host=PH&q=cook`. A reload or a live update returns to the same sub-page, console tab, filters and search. |
| 3 | 2.4 | Skill sheets show a breadcrumb ("Skills › Philippines"), and their header with **Close** stays at the top while scrolling; on phones a sheet fills the screen. |
| 3 | 3.3 | Page introductions are one sentence; the rest is behind **How this works**. |
| 3 | 3.4 | The Chair's console has one **Next step** button that follows the meeting: Start meeting → Open the roll call → Open voting → Close voting → Record the decision; in the registration round, Call the first skill → Close and call next → Put the results to the members → Create the Provisional entries; for skill officials, Draw → Confirm → Call each skill → Agreed → Put the list to the members → Record the appointments; at the end, Close meeting. Inside the console every other button is plain. |
| 3 | 3.5 | The **stage strip** (done ✓, current, next, with dates and days left) is on Home, Entries and the Central overview. |
| 3 | 3.7 | Empty lists say what to do next ("No entries yet. Choose **Add entry**…"; "No skills match these filters" with **Clear the filters**). |
| 4 | 4.1 | The **Now** bar (the item in hand, how many have answered, the Next step) stays at the top of the console while scrolling. |
| 4 | 4.2 | The 10 `confirm()` and 1 `prompt()` pop-ups are now the app's own dialogs, each saying what will happen, with a labelled button ("Close voting: 2 not voted"). Drawing the Jury Chairpersons again asks for the reason in the dialog. Escape cancels; focus stays in the dialog. |
| 4 | 4.3 | Chair shortcuts: **N** next step, **O** open or close voting, **1–6** console tabs, **P** projector in a new window, **?** the list. |
| 4 | 4.4 | **Projector shows**: *The open item* (as before), *Roll call*, *Registration summary* or *Skill officials*, chosen in the Now bar and saved with the meeting. |
| 4 | 4.5 | Country screens in a meeting show **Connected · live · updated just now**. If the live connection drops it says **Connection lost. Reconnecting…**, the vote buttons are disabled, and the screen refreshes on reconnecting. |
| 4 | 5.1 | Settings, Delegation settings and Sectors show an **Unsaved changes** bar with **Discard** and **Save**. Leaving with unsaved changes asks first, and live updates wait until the form is saved or discarded. |
| 4 | 5.2 | Form errors appear **next to the field**, which is outlined, focused and scrolled into view. |
| 4 | 5.3 | **Undo** for 8 seconds after marking a country absent, removing a delegate, disabling an account and changing an entry's decision. |
| 4 | 5.4 | Toasts stay at least 4 seconds, can be dismissed, are announced to screen readers, and sit at the top of the screen on phones (above the Unsaved changes bar on larger screens). |
| 4 | 6.2 | One stroke **icon set** replaces the emoji (✎ 🗑 🎲 ↑ ↓ ▶ ■ ＋ ⬇ ↗); every icon-only button has a tooltip and an accessible name. |
| 4 | 6.3 | Helper text is darker (`#52607a`, at least 5.5:1 on the light backgrounds). Absent countries on the projector are less faded. |
| 4 | 6.4 | When an item opens, closes, or the next skill is called, the change is **announced** (`aria-live`) and focus moves to the new card on the country screen. |
| 4 | 6.5 | **Larger text** in the account menu, remembered on the device. |

Server change: one meeting setting, `projector` (`auto`, `roll`, `summary` or `officials`). Everything else is in the page.

![Home on a phone](ui-ux/after-1-phone-home.png)
![The catalogue as cards on a phone](ui-ux/after-2-phone-catalogue-cards.png)
![Entries on a phone: stage strip, compact figures, rows as cards](ui-ux/after-3-phone-entries.png)
![Bottom navigation with More](ui-ux/after-4-phone-bottom-nav.png)
![Central overview: needs attention](ui-ux/after-5-central-overview.png)
![Accounts: one menu per row](ui-ux/after-6-accounts-menu.png)
![The app's own dialog](ui-ux/after-7-app-dialog.png)
![The Now bar with the Next step, fixed while scrolling](ui-ux/after-8-console-next-step.png)
![Settings: field error and Unsaved changes bar](ui-ux/after-9-settings-unsaved-field-error.png)
![Country screen: connection status](ui-ux/after-10-country-connected.png)
