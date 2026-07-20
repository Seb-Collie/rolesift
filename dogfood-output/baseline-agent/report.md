# Dogfood Report: RoleSift local scanner baseline

| Field | Value |
|-------|-------|
| **Date** | 2026-07-20 |
| **App URL** | http://127.0.0.1:4173 |
| **Session** | rolecheck-baseline |
| **Scope** | Read-only black-box UX, accessibility, keyboard, and responsive audit of `/preview/index.html` and `/site/dev-scan-history.html` at 1440x900, 1024x768, and 390x844. |

## Summary

| Severity | Count |
|----------|-------|
| Critical | 0 |
| High | 0 |
| Medium | 0 |
| Low | 0 |
| **Total** | **0** |

## Final revalidation

**Verdict: GO.** The final cache-busted rebuild passes the audited visual, functional, responsive, keyboard, and accessibility gates on both pages. No release-blocking findings remain, and no console errors were observed.

- Long Full/Plus/Pro content now has a working nested scroll range (`clientHeight=680`, `scrollHeight=917` in the final Pro check), with later sections visibly reachable.
- Eligibility and scan-depth choices now expose radio roles and checked states; selection survives re-render with correct keyboard focus behavior.
- Scan History renders readable full-width cards at 390×844 with no horizontal overflow.
- Date sorting is explicitly descending by `created_at`; final order was confirmed as 14 Nov 2025, 5 Sept 2025, 8 Mar 2025, 22 Nov 2024, 20 Jun 2024.
- Final accessibility snapshots expose blocker, strength, and requirement list-item text correctly.
- Cached-result messaging clearly states: “Loaded previous scan — no credits charged.”

Final evidence:

- ![Final mobile history card](screenshots/final3-history-mobile-first-card.png)
- ![Final long Pro content scrolled](screenshots/final4-pro-strategy-scrolltop-200.png)
- ![Final mobile saved result](screenshots/final-pro-mobile-result-full.png)

The issue records below are retained as baseline audit history. All were resolved and revalidated in the final rebuild.

## Issues

### ISSUE-001 — RESOLVED: Long Full/Plus result content was rendered outside the panel and could not be reached

| Field | Value |
|-------|-------|
| **Status** | resolved in final rebuild |
| **Original severity** | high |
| **Category** | functional / visual / ux / accessibility |
| **URL** | http://127.0.0.1:4173/preview/index.html |
| **Repro Video** | N/A — browser recording was attempted, but the environment has no `ffmpeg`; step screenshots are provided. |

**Description**

The Plus and Pro scans complete, but only the beginning of each long analysis is visible. Expanding the report does not make the remaining sections reachable, and mouse-wheel scrolling over the panel does nothing. The accessibility tree contains later sections such as “PROFILE MATCH VALUE” and the upgrade action, but their rendered boxes are far below the visible panel (`y=1867` and `y=2499` respectively in the Plus case) while the panel ends near `y=824`. The apparent scroll section reports `clientHeight=680`, `scrollHeight=680`, and `overflow-y:auto`, so it exposes no scroll range. The same defect affects the much longer Pro Strategy content. A user cannot reach most of the higher-tier result.

**Repro Steps**

1. Open the preview at 1440×900, scroll to the panel, choose an eligibility answer and the Plus tier, then run the scan.
   ![Plus result](screenshots/plus-desktop-result-full.png)

2. Select the “Plus Analysis” tab. The beginning of the analysis appears, but the content is cut off at the bottom edge of the panel.
   ![Plus Analysis clipped](screenshots/plus-analysis-tab-desktop-full.png)

3. Move the pointer over the panel and scroll down. **Observe:** the content does not move and later sections remain unreachable.
   ![Plus Analysis unchanged after scroll](screenshots/plus-analysis-tab-scrolled.png)

4. Run a Pro scan and open “Pro Strategy”. **Observe:** only the beginning is visible even though the accessibility tree contains many later strategy, risk, and deep-detail sections.
   ![Pro Strategy clipped](screenshots/pro-strategy-tab-desktop-full.png)

---

### ISSUE-005 — RESOLVED: Activating an eligibility choice with Space lost focus and restarted the panel tab sequence

| Field | Value |
|-------|-------|
| **Status** | resolved in final rebuild |
| **Original severity** | medium |
| **Category** | accessibility / ux |
| **URL** | http://127.0.0.1:4173/preview/index.html |
| **Repro Video** | N/A — recording unavailable; step screenshots provided. |

**Description**

The eligibility choices are keyboard-focusable and Space activates them, but activation re-renders the panel and drops focus from the selected choice. Pressing Tab next does not move to the adjacent “Maybe” control; focus jumps to the first shadow-root control, “Expand,” at the top of the panel. A keyboard user must traverse the panel again to continue tier selection and scanning.

**Repro Steps**

1. At 1440×900, scroll to the scanner panel and focus “Yes”. A visible focus ring appears.
   ![Yes focused](screenshots/keyboard-yes-focus.png)

2. Press Space. “Yes” becomes selected and the scan button enables.
   ![Yes selected](screenshots/keyboard-yes-selected.png)

3. Press Tab once. **Observe:** focus jumps to “Expand” in the panel header instead of moving to “Maybe”.
   ![Focus jumps to Expand](screenshots/keyboard-after-tab.png)

---

### ISSUE-006 — RESOLVED: Scanner selection buttons did not expose their selected state semantically

| Field | Value |
|-------|-------|
| **Status** | resolved in final rebuild |
| **Original severity** | medium |
| **Category** | accessibility |
| **URL** | http://127.0.0.1:4173/preview/index.html |
| **Repro Video** | N/A — semantic defect. |

**Description**

Eligibility and scan-tier controls behave as mutually exclusive selections, but the accessibility snapshot continues to expose them as plain buttons with no `pressed`, `selected`, or checked state. Direct checks of `aria-pressed` return no value. Sighted users receive a strong fill/colour change, while screen-reader users cannot determine that “Yes” or a scan tier is currently selected before activating “Scan this job”.

**Repro Steps**

1. Select “Yes” and “Quick Check”.
   ![Selected eligibility and tier](screenshots/quick-desktop-starter-selected.png)

2. Inspect the accessibility snapshot or `aria-pressed`. **Observe:** all choices remain announced only as generic buttons, with no selected-state semantics.

---

### ISSUE-004 — RESOLVED: Mobile scan-history rows collapsed into an ~80px strip with most information clipped

| Field | Value |
|-------|-------|
| **Status** | resolved in final rebuild |
| **Original severity** | high |
| **Category** | visual / functional / responsive / ux |
| **URL** | http://127.0.0.1:4173/site/dev-scan-history.html |
| **Repro Video** | N/A — static responsive defect. |

**Description**

At 390×844, the history table remains visually laid out as a wide desktop grid while each data row is compressed into a very narrow strip at the left. Job titles wrap one character cluster per line, labels overlap, company/recommendation/status content is clipped, and a large blank white area occupies the rest of the table. The document and main container expose no horizontal overflow (`scrollWidth=390` and `366` respectively), so the missing columns cannot be panned into view. Users cannot compare or reliably act on history entries on mobile.

**Repro Steps**

1. Open Scan History at 390×844 and scroll to the first saved role.
   ![Mobile history row collapsed](screenshots/history-mobile-first-card.png)

2. Open “View details”. **Observe:** the expanded detail itself begins to use the width, but the parent row remains compressed, overlapping, and unreadable.
   ![Mobile expanded history detail](screenshots/history-mobile-first-detail-open.png)

---

### ISSUE-002 — RESOLVED: Default “Date” sort was not chronological despite “Newest scans appear first” copy

| Field | Value |
|-------|-------|
| **Status** | resolved in final rebuild |
| **Original severity** | medium |
| **Category** | functional / content |
| **URL** | http://127.0.0.1:4173/site/dev-scan-history.html |
| **Repro Video** | N/A — static data/order defect. |

**Description**

The history page states “Newest scans appear first,” and the Sort menu shows “Date” selected, but the rows are ordered 14 Nov 2025, 05 Sept 2025, 20 Jun 2024, 08 Mar 2025, 22 Nov 2024. Two 2024 records appear before newer 2025 records. The primary revisit workflow therefore presents stale data ahead of newer scans and contradicts both the selected sort and helper copy.

**Repro Steps**

1. Open Scan History at 1440×900. **Observe:** the five visible dates are not in descending chronological order even though the page says newest first.
   ![Incorrect default date order](screenshots/history-desktop-initial-full.png)

2. Open Sort. **Observe:** “Date” is selected while the same incorrect order remains.
   ![Date sort selected](screenshots/history-desktop-sort-open.png)

---

### ISSUE-003 — RESOLVED: Core blocker and strength evidence disappeared from the accessibility tree

| Field | Value |
|-------|-------|
| **Status** | resolved in final rebuild |
| **Original severity** | high |
| **Category** | accessibility |
| **URL** | http://127.0.0.1:4173/site/dev-scan-history.html and http://127.0.0.1:4173/preview/index.html |
| **Repro Video** | N/A — semantic defect. |

**Description**

Visible result evidence is not consistently exposed to assistive technology. In the expanded saved Google result, six visible “Blockers & gaps” bullets and two “Confirmed strengths” bullets appear as empty `listitem` nodes in the accessibility snapshot; only the separate “Role requirements” bullets contain text. The same empty-list-item pattern occurs throughout Quick, Plus, and Pro result snapshots. Screen-reader users can hear the section labels but not the evidence that explains the recommendation.

**Repro Steps**

1. In Scan History, bring the Google / Software Engineer row into view and open “View details”.
   ![Expanded historical result](screenshots/history-detail-google-open-full.png)

2. Scroll to the saved decision evidence. **Observe visually:** blocker and strength bullets contain substantive text.
   ![Visible blocker and strength evidence](screenshots/history-detail-google-bottom.png)

3. Inspect the accessibility snapshot. **Observe semantically:** the “Blockers & gaps” list contains six empty list items and “Confirmed strengths” contains two empty list items, so their visible text is not announced.

---
