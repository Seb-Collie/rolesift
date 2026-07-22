# Dogfood Report: RoleSift Production Readiness

| Field | Value |
|-------|-------|
| **Date** | 2026-07-21 |
| **App URL** | http://127.0.0.1:4175 |
| **Session** | rolesift-final and isolated route sessions |
| **Scope** | Public routes, account routes, authenticated shells, responsive layouts, accessibility, console errors, and core interactions |

## Summary

| Severity | Count |
|----------|-------|
| Critical | 0 |
| High | 0 |
| Medium | 1 fixed |
| Low | 1 fixed |
| **Total** | **2 fixed** |

## Issues

### ISSUE-001: Duplicate footer landmarks on public and account pages

| Field | Value |
|-------|-------|
| **Severity** | medium |
| **Category** | accessibility / visual |
| **URL** | `/site/trust-security.html` (also affects 6 other routes) |
| **Repro Video** | N/A |
| **Status** | Fixed and browser-verified |

**Description**

The route renders two `<footer>` elements, so assistive technology receives two `contentinfo` landmarks and users see the full site footer twice. Six other public/account pages also contain duplicate footer landmarks.

**Repro Steps**

1. Navigate to `/site/trust-security.html` and scroll to the bottom.
   ![Duplicate footers](screenshots/issue-001-duplicate-footer.png)

2. **Observe:** the full footer appears twice; `document.querySelectorAll('footer').length` returns `2`.

**Resolution**

Removed the duplicate legacy/full footer blocks on all seven affected routes. Browser verification on `/site/trust-security.html` now returns one footer/contentinfo landmark with no horizontal overflow.

![Corrected Trust & Security footer](screenshots/fixed-trust-security.png)

---

### ISSUE-002: Inner FAQ disclosures suppressed the visible keyboard outline

| Field | Value |
|-------|-------|
| **Severity** | low |
| **Category** | accessibility |
| **URL** | `/site/faq.html` |
| **Repro Video** | N/A |
| **Status** | Fixed and keyboard-verified |

**Description**

The later `.faq-item > summary` rule used `outline: none !important` without a matching `:focus-visible` replacement. Once a FAQ category was opened, keyboard focus on an inner question had no visible outline.

**Resolution**

Added a high-contrast 3 px `:focus-visible` outline with offset. An Enter→Tab browser sequence now focuses the first inner disclosure and computes a solid 3 px outline.

![Corrected FAQ focus treatment](screenshots/fixed-faq-focus-desktop.png)

---
