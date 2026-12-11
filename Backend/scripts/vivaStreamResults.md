# Viva + Stream data-flow results

Run: 2026-12-11T09:14:48.513Z · API: http://127.0.0.1:55897/api

**33 pass · 0 fail · 0 error** — 148/148 checks

Database: synexis_test (test only)

## Rules

| Rule | Meaning |
| --- | --- |
| R1 | Personal is personal — Personal workspace shows only Personal data |
| R2 | Institutional is institutional — never Personal data, never another teacher's |
| R3 | Teacher app = assigned subjects — overview, classroom, stream, live, vivas, calendar per subject |
| R4 | FA/HOD are admin-panel roles; teacher app = own subjects. Admin FA class view counts only institution vivas |
| R5 | Department = its classes (HOD gets 404 on other departments) |
| R6 | Admin counts institution vivas only |
| R7 | Switching workspace never serves the other workspace's cached dashboard |
| R8 | Results follow the subject and the roster |

## World

- CSE-A (G-CSE: c1..c6): CS201 → T1, CS207 → T1, CS205 → T2 · FA = T2
- ECE-A (G-ECE: e1..e4): EC101 → T3 · FA = T4 (advises only)
- T5 = CSE HOD · T1 has a Personal class (c1, c2, p1) · X = outside teacher (Personal), gave c3 a viva

## Every case

| Case | Rule | What happened | Result | Failed views (got vs want) |
| --- | --- | --- | --- | --- |
| A01 | R5 | Departments CSE + ECE, T5 = CSE HOD | ✅ pass |  |
| A02 | R5 | Groups G-CSE (c1..c6), G-ECE (e1..e4) | ✅ pass |  |
| A03 | R3 | Classes CSE-A, ECE-A with subjects (T1 teaches CS201+CS207, T2 CS205, T3 EC101) | ✅ pass |  |
| A04 | R4 | FA: T2 on CSE-A (also teaches CS205), T4 on ECE-A (advises only) | ✅ pass |  |
| B01 | R3 | Institution docs attached to their subject classrooms | ✅ pass |  |
| B02 | R3 | Viva per subject (V-CS201 due in 7 days) | ✅ pass |  |
| B03 | R1 | T1's PERSONAL class (c1, c2, p1) with a personal doc + viva | ✅ pass |  |
| B04 | R1 | Outside teacher X (personal only) gives c3 a viva | ✅ pass |  |
| C01 | R3 | CS201 results: c1 80, c2 60, c3 40 | ✅ pass |  |
| C02 | R3 | CS207 results (same teacher, same students): c1 90, c5 50 | ✅ pass |  |
| C03 | R2 | CS205 results (T2): c2 70, c6 30 | ✅ pass |  |
| C04 | R5 | EC101 results (T3): e1 85, e2 45 | ✅ pass |  |
| C05 | R3 | Practice vivas: c4 on D-CS201 (70), c1 on D-CS205 (60) | ✅ pass |  |
| C06 | R1 | T1 PERSONAL results: c1 100, p1 20, c2 practice 50 | ✅ pass |  |
| C07 | R6 | X PERSONAL result: c3 75 (c3 is a CSE-A student) | ✅ pass |  |
| D01 | R1/R2/R3 | In progress: c4 V-CS201, c2 V-T1P (personal), c6 V-CS205, c3 V-X | ✅ pass |  |
| E01 | R3 | T1 announcement in CS201 | ✅ pass |  |
| E02 | R3 | T1 event in CS207 (in 3 days) | ✅ pass |  |
| E03 | R2 | T2 announcement in CS205 | ✅ pass |  |
| E04 | R1 | T1 announcement in PERSONAL class | ✅ pass |  |
| E05 | R3 | Student c1 comments on the CS201 announcement | ✅ pass |  |
| F01 | R6 | Admin teacher detail | ✅ pass |  |
| F02 | R6 | Admin student detail | ✅ pass |  |
| F03 | R5 | HOD T5 sees CSE classes only | ✅ pass |  |
| F04 | R4 | FA scope (admin panel): T4 can't open CSE-A; in the teacher app FA = own subjects only | ✅ pass |  |
| G01 | R7 | Personal → institution overview within 30s (response cache on) | ✅ pass |  |
| G02 | R1 | Personal workspace shows no institution data | ✅ pass |  |
| I01 | R1/R2 | Teacher Students list + student page, institution vs Personal | ✅ pass |  |
| I02 | R3 | Student's own overview: all their classes and vivas | ✅ pass |  |
| H01 | R8 | CS207 moved from T1 to T3 — results follow the subject, T1's doc becomes unassigned | ✅ pass |  |
| H02 | R8 | CS207 back to T1 — classroom returns, doc stays unassigned until T1 re-assigns it | ✅ pass |  |
| H03 | R8 | c5 removed from G-CSE — leaves every class view | ✅ pass |  |
| Z01 | all | Every subject view, FA card, admin and personal | ✅ pass |  |