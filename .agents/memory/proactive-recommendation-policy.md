---
name: Proactive recommendation scope
description: Separation of proactive rules from user-driven AI advice and future rule decisions.
---

**Rule:** Keep the central proactive recommendation engine separate from AI advisors. The initial consolidation preserves existing financial rules and leaves additional rules and their implementation for the user to specify.

**Why:** The user explicitly distinguishes automatic, rule-based recommendations from user-driven AI advisor recommendations and will define additional behavior later.

**How to apply:** Do not route proactive runs through AI or silently introduce new financial rules, threshold mappings, schedules, or notifications during engine maintenance. Keep presentation limits separate from evaluation so future consumers can receive all matches.
