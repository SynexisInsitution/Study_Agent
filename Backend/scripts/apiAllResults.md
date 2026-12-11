# All-API results

Run: 2026-12-11T09:40:20.548Z · Database: synexis_test (test only)

**222/230 probes pass** · 6 leaks · 2 access problems
GET APIs called: 100/104 · write APIs used while building the world: 12/109

## How to read this

- **want ok** = this person should get in (2xx). **want deny** = must be refused (401/403/404). **want any** = anything but a crash (5xx); only the leak scan decides.
- **LEAK** = a name this viewer must never see was found in the response. Names: D-/P- = docs, V- = vivas, HW- = homework, ANN-/EV- = stream, CHAT- = student chats, BANN- = admin class announcement, p1 = student only in T1's Personal class, X = outside teacher.
- ws: inst = institution workspace, personal = Personal workspace, all = student (sees every class)

## Leaks

| Probe | Who | ws | API | Found |
| --- | --- | --- | --- | --- |
| T13a | T1 | inst | `/api/suggestions` | P-T1 |
| T13b | T1 | personal | `/api/suggestions` | D-CS201, D-CS207 |
| T14a | T1 | inst | `/api/files` | P-T1, p1.apimxisn2tm0ho@synexis.test |
| T14b | T1 | personal | `/api/files` | D-CS201, D-CS207 |
| F09 | e1 | all | `/api/access/6b1bc4b2cf997a72eccdd757/overview` | D-CS201 |
| F21 | e1 | all | `/api/records/6b1bc4b2cf997a72eccdd757` | D-CS201 |

## Access problems

| Probe | Who | ws | API | Want | Got | Message |
| --- | --- | --- | --- | --- | --- | --- |
| T61 | T1 | personal | `/api/teacher/groups/6b1bc4b2cf997a72eccdd755/join-code` | ok | 404 | Batch not found |
| C09 | c2 | all | `/api/chat/qa-apimxisn2tm0ho-CHAT-c1-CS201/history` | deny | 200 |  |

## Every probe

| Probe | Area | Who | ws | API | Want | Got | Result | Note |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| T01a | Teacher home + lists (Personal vs institution) | T1 | inst | `/api/teacher/overview` | ok | 200 | ✅ |  |
| T01b | Teacher home + lists (Personal vs institution) | T1 | personal | `/api/teacher/overview` | ok | 200 | ✅ |  |
| T02a | Teacher home + lists (Personal vs institution) | T1 | inst | `/api/teacher/assignments` | ok | 200 | ✅ |  |
| T02b | Teacher home + lists (Personal vs institution) | T1 | personal | `/api/teacher/assignments` | ok | 200 | ✅ |  |
| T03a | Teacher home + lists (Personal vs institution) | T1 | inst | `/api/teacher/calendar` | ok | 200 | ✅ |  |
| T03b | Teacher home + lists (Personal vs institution) | T1 | personal | `/api/teacher/calendar` | ok | 200 | ✅ |  |
| T04a | Teacher home + lists (Personal vs institution) | T1 | inst | `/api/teacher/live-vivas` | ok | 200 | ✅ |  |
| T04b | Teacher home + lists (Personal vs institution) | T1 | personal | `/api/teacher/live-vivas` | ok | 200 | ✅ |  |
| T05a | Teacher home + lists (Personal vs institution) | T1 | inst | `/api/teacher/students?all=1` | ok | 200 | ✅ |  |
| T05b | Teacher home + lists (Personal vs institution) | T1 | personal | `/api/teacher/students?all=1` | ok | 200 | ✅ |  |
| T06a | Teacher home + lists (Personal vs institution) | T1 | inst | `/api/teacher/docs` | ok | 200 | ✅ |  |
| T06b | Teacher home + lists (Personal vs institution) | T1 | personal | `/api/teacher/docs` | ok | 200 | ✅ |  |
| T07a | Teacher home + lists (Personal vs institution) | T1 | inst | `/api/teacher/recent-work` | ok | 200 | ✅ |  |
| T07b | Teacher home + lists (Personal vs institution) | T1 | personal | `/api/teacher/recent-work` | ok | 200 | ✅ |  |
| T08a | Teacher home + lists (Personal vs institution) | T1 | inst | `/api/teacher/usage` | ok | 200 | ✅ |  |
| T08b | Teacher home + lists (Personal vs institution) | T1 | personal | `/api/teacher/usage` | ok | 200 | ✅ |  |
| T09a | Teacher home + lists (Personal vs institution) | T1 | inst | `/api/teacher/invites` | ok | 200 | ✅ |  |
| T09b | Teacher home + lists (Personal vs institution) | T1 | personal | `/api/teacher/invites` | ok | 200 | ✅ |  |
| T10a | Teacher home + lists (Personal vs institution) | T1 | inst | `/api/homework` | ok | 200 | ✅ |  |
| T10b | Teacher home + lists (Personal vs institution) | T1 | personal | `/api/homework` | ok | 200 | ✅ |  |
| T11a | Teacher home + lists (Personal vs institution) | T1 | inst | `/api/groups` | ok | 200 | ✅ |  |
| T11b | Teacher home + lists (Personal vs institution) | T1 | personal | `/api/groups` | ok | 200 | ✅ |  |
| T12a | Teacher home + lists (Personal vs institution) | T1 | inst | `/api/teacher/topics/detail?name=QA%20concept` | ok | 200 | ✅ |  |
| T12b | Teacher home + lists (Personal vs institution) | T1 | personal | `/api/teacher/topics/detail?name=QA%20concept` | ok | 200 | ✅ |  |
| T13a | Teacher home + lists (Personal vs institution) | T1 | inst | `/api/suggestions` | ok | 200 | ❌ leak: P-T1 |  |
| T13b | Teacher home + lists (Personal vs institution) | T1 | personal | `/api/suggestions` | ok | 200 | ❌ leak: D-CS201, D-CS207 |  |
| T14a | Teacher home + lists (Personal vs institution) | T1 | inst | `/api/files` | ok | 200 | ❌ leak: P-T1, p1.apimxisn2tm0ho@synexis.test |  |
| T14b | Teacher home + lists (Personal vs institution) | T1 | personal | `/api/files` | ok | 200 | ❌ leak: D-CS201, D-CS207 |  |
| T15 | Teacher home + lists (Personal vs institution) | T2 | inst | `/api/teacher/overview` | ok | 200 | ✅ |  |
| T16 | Teacher home + lists (Personal vs institution) | T3 | inst | `/api/teacher/overview` | ok | 200 | ✅ |  |
| T17 | Teacher home + lists (Personal vs institution) | T4 | inst | `/api/teacher/overview` | ok | 200 | ✅ | advise-only teacher: empty |
| T18 | Teacher home + lists (Personal vs institution) | X | personal | `/api/teacher/overview` | ok | 200 | ✅ |  |
| T19 | Teacher home + lists (Personal vs institution) | T2 | inst | `/api/teacher/students?all=1` | ok | 200 | ✅ |  |
| T20 | Teacher home + lists (Personal vs institution) | T2 | inst | `/api/teacher/live-vivas` | ok | 200 | ✅ |  |
| T21 | Teacher: one subject, one doc, one student | T1 | inst | `/api/teacher/classrooms/6b1bc4ad1621cd8b433da143/overview` | ok | 200 | ✅ |  |
| T22 | Teacher: one subject, one doc, one student | T1 | inst | `/api/teacher/classrooms/6b1bc4ad1621cd8b433da143/stream` | ok | 200 | ✅ |  |
| T23 | Teacher: one subject, one doc, one student | T2 | inst | `/api/teacher/classrooms/6b1bc4ad1621cd8b433da143/overview` | deny | 404 | ✅ |  |
| T24 | Teacher: one subject, one doc, one student | T2 | inst | `/api/teacher/classrooms/6b1bc4ad1621cd8b433da143/stream` | deny | 404 | ✅ |  |
| T25 | Teacher: one subject, one doc, one student | T1 | personal | `/api/teacher/classrooms/6b1bc4b2cf997a72eccdd755/overview` | ok | 200 | ✅ |  |
| T26 | Teacher: one subject, one doc, one student | T1 | personal | `/api/teacher/classrooms/6b1bc4b2cf997a72eccdd755/stream` | ok | 200 | ✅ |  |
| T27 | Teacher: one subject, one doc, one student | T1 | inst | `/api/groups/6b1bc4ad1621cd8b433da143` | ok | 200 | ✅ |  |
| T28 | Teacher: one subject, one doc, one student | T2 | inst | `/api/groups/6b1bc4ad1621cd8b433da143` | deny | 404 | ✅ |  |
| T29 | Teacher: one subject, one doc, one student | T1 | inst | `/api/groups/6b1bc4aacf997a72eccdd652/links` | any | 200 | ✅ |  |
| T30a | Teacher: one subject, one doc, one student | T1 | inst | `/api/teacher/docs/6b1bc4b2cf997a72eccdd757` | ok | 200 | ✅ |  |
| T30b | Teacher: one subject, one doc, one student | T1 | personal | `/api/teacher/docs/6b1bc4b2cf997a72eccdd757` | deny | 404 | ✅ | institution doc from Personal |
| T30c | Teacher: one subject, one doc, one student | T2 | inst | `/api/teacher/docs/6b1bc4b2cf997a72eccdd757` | deny | 404 | ✅ |  |
| T31a | Teacher: one subject, one doc, one student | T1 | inst | `/api/teacher/docs/6b1bc4b2cf997a72eccdd757/access` | ok | 200 | ✅ |  |
| T31b | Teacher: one subject, one doc, one student | T1 | personal | `/api/teacher/docs/6b1bc4b2cf997a72eccdd757/access` | deny | 404 | ✅ | institution doc from Personal |
| T31c | Teacher: one subject, one doc, one student | T2 | inst | `/api/teacher/docs/6b1bc4b2cf997a72eccdd757/access` | deny | 404 | ✅ |  |
| T32a | Teacher: one subject, one doc, one student | T1 | inst | `/api/teacher/docs/6b1bc4b2cf997a72eccdd757/sections` | ok | 200 | ✅ |  |
| T32b | Teacher: one subject, one doc, one student | T1 | personal | `/api/teacher/docs/6b1bc4b2cf997a72eccdd757/sections` | deny | 404 | ✅ | institution doc from Personal |
| T32c | Teacher: one subject, one doc, one student | T2 | inst | `/api/teacher/docs/6b1bc4b2cf997a72eccdd757/sections` | deny | 404 | ✅ |  |
| T33a | Teacher: one subject, one doc, one student | T1 | inst | `/api/teacher/docs/6b1bc4b2cf997a72eccdd757/sections/6b1bc4b2cf997a72eccdd759` | ok | 200 | ✅ |  |
| T33b | Teacher: one subject, one doc, one student | T1 | personal | `/api/teacher/docs/6b1bc4b2cf997a72eccdd757/sections/6b1bc4b2cf997a72eccdd759` | deny | 404 | ✅ | institution doc from Personal |
| T33c | Teacher: one subject, one doc, one student | T2 | inst | `/api/teacher/docs/6b1bc4b2cf997a72eccdd757/sections/6b1bc4b2cf997a72eccdd759` | deny | 404 | ✅ |  |
| T34 | Teacher: one subject, one doc, one student | T1 | personal | `/api/teacher/docs/6b1bc4b5cf997a72eccdd7b8` | ok | 200 | ✅ |  |
| T35 | Teacher: one subject, one doc, one student | T1 | inst | `/api/teacher/docs/6b1bc4b5cf997a72eccdd7b8` | deny | 404 | ✅ | Personal doc from institution |
| T36 | Teacher: one subject, one doc, one student | T1 | inst | `/api/teacher/students/c1.apimxisn2tm0ho%40synexis.test` | ok | 200 | ✅ |  |
| T37 | Teacher: one subject, one doc, one student | T1 | personal | `/api/teacher/students/c1.apimxisn2tm0ho%40synexis.test` | ok | 200 | ✅ |  |
| T38 | Teacher: one subject, one doc, one student | T2 | inst | `/api/teacher/students/c1.apimxisn2tm0ho%40synexis.test` | ok | 200 | ✅ |  |
| T39 | Teacher: one subject, one doc, one student | T3 | inst | `/api/teacher/students/c1.apimxisn2tm0ho%40synexis.test` | any | 404 | ✅ | not T3's student |
| T40 | Teacher: one subject, one doc, one student | T1 | inst | `/api/homework/6b1bc4b6cf997a72eccdd7e0` | ok | 200 | ✅ |  |
| T41 | Teacher: one subject, one doc, one student | T2 | inst | `/api/homework/6b1bc4b6cf997a72eccdd7e0` | deny | 404 | ✅ |  |
| T42 | Teacher: one subject, one doc, one student | T1 | personal | `/api/homework/6b1bc4b6cf997a72eccdd7e0` | deny | 404 | ✅ |  |
| T43 | Teacher: one subject, one doc, one student | T1 | personal | `/api/homework/6b1bc4b7cf997a72eccdd7e9` | ok | 200 | ✅ |  |
| T44 | Teacher: one subject, one doc, one student | T1 | inst | `/api/homework/6b1bc4b7cf997a72eccdd7e9` | deny | 404 | ✅ |  |
| T45 | Teacher: classes, FA card, colleagues, codes, policy | T1 | inst | `/api/teacher/batches` | ok | 200 | ✅ |  |
| T46 | Teacher: classes, FA card, colleagues, codes, policy | T1 | personal | `/api/teacher/batches` | ok | 200 | ✅ |  |
| T47 | Teacher: classes, FA card, colleagues, codes, policy | T2 | inst | `/api/teacher/batches/6b1bc4abcf997a72eccdd675` | ok | 200 | ✅ | FA card: whole class |
| T48 | Teacher: classes, FA card, colleagues, codes, policy | T1 | inst | `/api/teacher/batches/6b1bc4abcf997a72eccdd675` | deny | 403 | ✅ | not the FA |
| T49 | Teacher: classes, FA card, colleagues, codes, policy | T4 | inst | `/api/teacher/batches/6b1bc4abcf997a72eccdd675` | deny | 403 | ✅ |  |
| T50 | Teacher: classes, FA card, colleagues, codes, policy | T2 | inst | `/api/teacher/batches/6b1bc4abcf997a72eccdd675/students/c1.apimxisn2tm0ho%40synexis.test` | ok | 200 | ✅ |  |
| T51 | Teacher: classes, FA card, colleagues, codes, policy | T1 | inst | `/api/teacher/batches/6b1bc4abcf997a72eccdd675/students/c1.apimxisn2tm0ho%40synexis.test` | deny | 403 | ✅ |  |
| T52 | Teacher: classes, FA card, colleagues, codes, policy | T2 | inst | `/api/teacher/batches/6b1bc4abcf997a72eccdd675/students/e1.apimxisn2tm0ho%40synexis.test` | deny | 404 | ✅ |  |
| T53 | Teacher: classes, FA card, colleagues, codes, policy | T1 | inst | `/api/teacher/teachers/6b1bc4a5cf997a72eccdd587/profile` | ok | 200 | ✅ |  |
| T54 | Teacher: classes, FA card, colleagues, codes, policy | T1 | personal | `/api/teacher/teachers/6b1bc4a5cf997a72eccdd587/profile` | deny | 404 | ✅ |  |
| T55 | Teacher: classes, FA card, colleagues, codes, policy | X | personal | `/api/teacher/teachers/6b1bc4a5cf997a72eccdd587/profile` | deny | 404 | ✅ |  |
| T56 | Teacher: classes, FA card, colleagues, codes, policy | T1 | inst | `/api/teacher/policy` | ok | 200 | ✅ |  |
| T57 | Teacher: classes, FA card, colleagues, codes, policy | T1 | personal | `/api/teacher/policy` | ok | 200 | ✅ |  |
| T58 | Teacher: classes, FA card, colleagues, codes, policy | T1 | personal | `/api/teacher/join-code` | ok | 200 | ✅ |  |
| T59 | Teacher: classes, FA card, colleagues, codes, policy | T1 | personal | `/api/teacher/join-requests` | ok | 200 | ✅ |  |
| T60 | Teacher: classes, FA card, colleagues, codes, policy | T1 | inst | `/api/teacher/join-requests` | deny | 403 | ✅ | Personal-only page |
| T61 | Teacher: classes, FA card, colleagues, codes, policy | T1 | personal | `/api/teacher/groups/6b1bc4b2cf997a72eccdd755/join-code` | ok | 404 | ❌ access |  |
| T62 | Teacher: classes, FA card, colleagues, codes, policy | T2 | inst | `/api/teacher/groups/6b1bc4b2cf997a72eccdd755/join-code` | deny | 404 | ✅ |  |
| V01 | Viva results, live view, attempts | T1 | inst | `/api/evaluation/assignments/6b1bc4b6cf997a72eccdd7d4/results` | ok | 200 | ✅ |  |
| V02 | Viva results, live view, attempts | T1 | personal | `/api/evaluation/assignments/6b1bc4b6cf997a72eccdd7d4/results` | deny | 404 | ✅ |  |
| V03 | Viva results, live view, attempts | T2 | inst | `/api/evaluation/assignments/6b1bc4b6cf997a72eccdd7d4/results` | deny | 404 | ✅ |  |
| V04 | Viva results, live view, attempts | T1 | personal | `/api/evaluation/assignments/6b1bc4b6cf997a72eccdd7dc/results` | ok | 200 | ✅ |  |
| V05 | Viva results, live view, attempts | T1 | inst | `/api/evaluation/assignments/6b1bc4b6cf997a72eccdd7dc/results` | deny | 404 | ✅ |  |
| V06 | Viva results, live view, attempts | T1 | inst | `/api/evaluation/assignments/6b1bc4b6cf997a72eccdd7d4/live/6b1bc4b8cf997a72eccdd7ff` | ok | 200 | ✅ |  |
| V07 | Viva results, live view, attempts | T2 | inst | `/api/evaluation/assignments/6b1bc4b6cf997a72eccdd7d4/live/6b1bc4b8cf997a72eccdd7ff` | deny | 404 | ✅ |  |
| V08 | Viva results, live view, attempts | T1 | inst | `/api/evaluation/assignments/6b1bc4b6cf997a72eccdd7dc/live/6b1bc4b8cf997a72eccdd802` | deny | 404 | ✅ |  |
| V09 | Viva results, live view, attempts | T1 | inst | `/api/teacher/vivas/6b1bc4b7cf997a72eccdd7ed` | ok | 200 | ✅ |  |
| V10 | Viva results, live view, attempts | T1 | personal | `/api/teacher/vivas/6b1bc4b7cf997a72eccdd7ed` | deny | 404 | ✅ |  |
| V11 | Viva results, live view, attempts | T2 | inst | `/api/teacher/vivas/6b1bc4b7cf997a72eccdd7ed` | deny | 404 | ✅ |  |
| V12 | Viva results, live view, attempts | T1 | personal | `/api/teacher/vivas/6b1bc4b8cf997a72eccdd7f9` | ok | 200 | ✅ |  |
| V13 | Viva results, live view, attempts | T1 | inst | `/api/teacher/vivas/6b1bc4b8cf997a72eccdd7f9` | deny | 404 | ✅ |  |
| V14 | Viva results, live view, attempts | T1 | inst | `/api/evaluation/assignments?fileId=6b1bc4b2cf997a72eccdd757` | ok | 200 | ✅ |  |
| V15 | Viva results, live view, attempts | c1 | all | `/api/evaluation/assignments?fileId=6b1bc4b2cf997a72eccdd757` | ok | 200 | ✅ |  |
| V16 | Viva results, live view, attempts | e1 | all | `/api/evaluation/assignments?fileId=6b1bc4b2cf997a72eccdd757` | any | 200 | ✅ | not e1's doc |
| V17 | Viva results, live view, attempts | c1 | all | `/api/evaluation` | ok | 200 | ✅ |  |
| V18 | Viva results, live view, attempts | c1 | all | `/api/evaluation/6b1bc4b7cf997a72eccdd7ed` | ok | 200 | ✅ |  |
| V19 | Viva results, live view, attempts | c2 | all | `/api/evaluation/6b1bc4b7cf997a72eccdd7ed` | deny | 404 | ✅ | another student's attempt |
| V20 | Viva results, live view, attempts | T1 | inst | `/api/evaluation/6b1bc4b7cf997a72eccdd7ed` | deny | 404 | ✅ |  |
| V21 | Viva results, live view, attempts | c1 | all | `/api/student/vivas/6b1bc4b7cf997a72eccdd7ed` | ok | 200 | ✅ |  |
| V22 | Viva results, live view, attempts | c2 | all | `/api/student/vivas/6b1bc4b7cf997a72eccdd7ed` | deny | 404 | ✅ |  |
| S01a | Student pages | c1 | all | `/api/student/overview` | ok | 200 | ✅ |  |
| S01b | Student pages | e1 | all | `/api/student/overview` | ok | 200 | ✅ |  |
| S01c | Student pages | p1 | all | `/api/student/overview` | ok | 200 | ✅ | p1 is only in T1's Personal class |
| S02a | Student pages | c1 | all | `/api/student/docs` | ok | 200 | ✅ |  |
| S02b | Student pages | e1 | all | `/api/student/docs` | ok | 200 | ✅ |  |
| S02c | Student pages | p1 | all | `/api/student/docs` | ok | 200 | ✅ | p1 is only in T1's Personal class |
| S03a | Student pages | c1 | all | `/api/student/calendar` | ok | 200 | ✅ |  |
| S03b | Student pages | e1 | all | `/api/student/calendar` | ok | 200 | ✅ |  |
| S03c | Student pages | p1 | all | `/api/student/calendar` | ok | 200 | ✅ | p1 is only in T1's Personal class |
| S04a | Student pages | c1 | all | `/api/student/classrooms` | ok | 200 | ✅ |  |
| S04b | Student pages | e1 | all | `/api/student/classrooms` | ok | 200 | ✅ |  |
| S04c | Student pages | p1 | all | `/api/student/classrooms` | ok | 200 | ✅ | p1 is only in T1's Personal class |
| S05a | Student pages | c1 | all | `/api/student/results` | ok | 200 | ✅ |  |
| S05b | Student pages | e1 | all | `/api/student/results` | ok | 200 | ✅ |  |
| S05c | Student pages | p1 | all | `/api/student/results` | ok | 200 | ✅ | p1 is only in T1's Personal class |
| S06a | Student pages | c1 | all | `/api/student/homework` | ok | 200 | ✅ |  |
| S06b | Student pages | e1 | all | `/api/student/homework` | ok | 200 | ✅ |  |
| S06c | Student pages | p1 | all | `/api/student/homework` | ok | 200 | ✅ | p1 is only in T1's Personal class |
| S07a | Student pages | c1 | all | `/api/student/institution-announcements` | ok | 200 | ✅ |  |
| S07b | Student pages | e1 | all | `/api/student/institution-announcements` | ok | 200 | ✅ |  |
| S07c | Student pages | p1 | all | `/api/student/institution-announcements` | ok | 200 | ✅ | p1 is only in T1's Personal class |
| S08a | Student pages | c1 | all | `/api/student/workspaces` | ok | 200 | ✅ |  |
| S08b | Student pages | e1 | all | `/api/student/workspaces` | ok | 200 | ✅ |  |
| S08c | Student pages | p1 | all | `/api/student/workspaces` | ok | 200 | ✅ | p1 is only in T1's Personal class |
| S09a | Student pages | c1 | all | `/api/notifications` | ok | 200 | ✅ |  |
| S09b | Student pages | e1 | all | `/api/notifications` | ok | 200 | ✅ |  |
| S09c | Student pages | p1 | all | `/api/notifications` | ok | 200 | ✅ | p1 is only in T1's Personal class |
| S10 | Student pages | c1 | all | `/api/student/classrooms/6b1bc4ad1621cd8b433da143/overview` | ok | 200 | ✅ |  |
| S11 | Student pages | e1 | all | `/api/student/classrooms/6b1bc4ad1621cd8b433da143/overview` | deny | 404 | ✅ |  |
| S12 | Student pages | c1 | all | `/api/student/docs/6b1bc4b2cf997a72eccdd757/sections/6b1bc4b2cf997a72eccdd759` | ok | 200 | ✅ |  |
| S13 | Student pages | e1 | all | `/api/student/docs/6b1bc4b2cf997a72eccdd757/sections/6b1bc4b2cf997a72eccdd759` | deny | 403 | ✅ |  |
| F01 | Files, access, topics, records | T1 | inst | `/api/files/6b1bc4b2cf997a72eccdd757` | ok | 200 | ✅ |  |
| F02 | Files, access, topics, records | c1 | all | `/api/files/6b1bc4b2cf997a72eccdd757` | ok | 200 | ✅ |  |
| F03 | Files, access, topics, records | e1 | all | `/api/files/6b1bc4b2cf997a72eccdd757` | deny | 404 | ✅ |  |
| F04 | Files, access, topics, records | T2 | inst | `/api/files/6b1bc4b2cf997a72eccdd757` | deny | 404 | ✅ |  |
| F05 | Files, access, topics, records | c1 | all | `/api/files` | ok | 200 | ✅ |  |
| F06 | Files, access, topics, records | e1 | all | `/api/files` | ok | 200 | ✅ |  |
| F07 | Files, access, topics, records | T1 | inst | `/api/access/6b1bc4b2cf997a72eccdd757/overview` | ok | 200 | ✅ |  |
| F08 | Files, access, topics, records | c1 | all | `/api/access/6b1bc4b2cf997a72eccdd757/overview` | ok | 200 | ✅ |  |
| F09 | Files, access, topics, records | e1 | all | `/api/access/6b1bc4b2cf997a72eccdd757/overview` | any | 200 | ❌ leak: D-CS201 | not e1's doc: must not reveal it |
| F10 | Files, access, topics, records | c1 | all | `/api/access/6b1bc4b2cf997a72eccdd757/my-scope` | ok | 200 | ✅ |  |
| F11 | Files, access, topics, records | e1 | all | `/api/access/6b1bc4b2cf997a72eccdd757/my-scope` | any | 200 | ✅ |  |
| F12 | Files, access, topics, records | T1 | inst | `/api/access/6b1bc4b2cf997a72eccdd757/grants` | ok | 200 | ✅ |  |
| F13 | Files, access, topics, records | c1 | all | `/api/access/6b1bc4b2cf997a72eccdd757/grants` | deny | 403 | ✅ |  |
| F14 | Files, access, topics, records | T1 | inst | `/api/topics/6b1bc4b2cf997a72eccdd757` | ok | 200 | ✅ |  |
| F15 | Files, access, topics, records | e1 | all | `/api/topics/6b1bc4b2cf997a72eccdd757` | any | 200 | ✅ |  |
| F16 | Files, access, topics, records | T1 | inst | `/api/topics/progress/6b1bc4b2cf997a72eccdd757` | any | 200 | ✅ |  |
| F17 | Files, access, topics, records | T1 | inst | `/api/topics/topic/6b1bc4b2cf997a72eccdd75b` | ok | 200 | ✅ |  |
| F18 | Files, access, topics, records | T2 | inst | `/api/topics/topic/6b1bc4b2cf997a72eccdd75b` | deny | 404 | ✅ |  |
| F19 | Files, access, topics, records | c1 | all | `/api/records` | ok | 200 | ✅ |  |
| F20 | Files, access, topics, records | c1 | all | `/api/records/6b1bc4b2cf997a72eccdd757` | any | 200 | ✅ |  |
| F21 | Files, access, topics, records | e1 | all | `/api/records/6b1bc4b2cf997a72eccdd757` | any | 200 | ❌ leak: D-CS201 | not e1's doc |
| C01 | Chats, notifications, account | c1 | all | `/api/chats` | ok | 200 | ✅ |  |
| C02 | Chats, notifications, account | c2 | all | `/api/chats` | ok | 200 | ✅ |  |
| C03 | Chats, notifications, account | c1 | all | `/api/chats/file/6b1bc4b2cf997a72eccdd757` | ok | 200 | ✅ |  |
| C04 | Chats, notifications, account | c2 | all | `/api/chats/file/6b1bc4b2cf997a72eccdd757` | any | 200 | ✅ |  |
| C05 | Chats, notifications, account | c1 | all | `/api/chats/folder/6b1bc4e8cf997a72eccddb4b` | any | 200 | ✅ |  |
| C06 | Chats, notifications, account | c1 | all | `/api/chat/qa-apimxisn2tm0ho-CHAT-c1-CS201/title` | ok | 200 | ✅ |  |
| C07 | Chats, notifications, account | c2 | all | `/api/chat/qa-apimxisn2tm0ho-CHAT-c1-CS201/title` | any | 200 | ✅ | another student's chat |
| C08 | Chats, notifications, account | c1 | all | `/api/chat/qa-apimxisn2tm0ho-CHAT-c1-CS201/history` | any | 200 | ✅ |  |
| C09 | Chats, notifications, account | c2 | all | `/api/chat/qa-apimxisn2tm0ho-CHAT-c1-CS201/history` | deny | 200 | ❌ access | another student's chat |
| C10 | Chats, notifications, account | T1 | inst | `/api/me/profile` | ok | 200 | ✅ |  |
| C11 | Chats, notifications, account | T1 | personal | `/api/me/profile` | ok | 200 | ✅ |  |
| C12 | Chats, notifications, account | c1 | all | `/api/me/notification-prefs` | ok | 200 | ✅ |  |
| C13 | Chats, notifications, account | T1 | inst | `/api/me/workspaces` | ok | 200 | ✅ |  |
| C14 | Chats, notifications, account | X | personal | `/api/me/workspaces` | ok | 200 | ✅ | X is not in the institution |
| C15 | Chats, notifications, account | T1 | inst | `/api/institutions/me` | ok | 200 | ✅ |  |
| C16 | Chats, notifications, account | X | personal | `/api/institutions/me` | ok | 200 | ✅ |  |
| C17 | Chats, notifications, account | X | personal | `/api/join/mine` | ok | 200 | ✅ |  |
| C18 | Chats, notifications, account | anon | inst | `/api/auth/invite/qa-not-a-real-token` | any | 404 | ✅ | public, bogus token |
| A01 | Admin panel — owner | O | inst | `/api/admin/me` | ok | 200 | ✅ |  |
| A02 | Admin panel — owner | O | inst | `/api/admin/overview` | ok | 200 | ✅ |  |
| A03 | Admin panel — owner | O | inst | `/api/admin/batches` | ok | 200 | ✅ |  |
| A04 | Admin panel — owner | O | inst | `/api/admin/batches/6b1bc4abcf997a72eccdd675` | ok | 200 | ✅ |  |
| A05 | Admin panel — owner | O | inst | `/api/admin/batches/6b1bc4abcf997a72eccdd675/performance` | ok | 200 | ✅ |  |
| A06 | Admin panel — owner | O | inst | `/api/admin/batches/6b1bc4abcf997a72eccdd675/announcements` | ok | 200 | ✅ |  |
| A07 | Admin panel — owner | O | inst | `/api/admin/batches/6b1bc4abcf997a72eccdd675/assignable-teachers` | ok | 200 | ✅ |  |
| A08 | Admin panel — owner | O | inst | `/api/admin/batches/6b1bc4abcf997a72eccdd675/usage` | ok | 200 | ✅ |  |
| A09 | Admin panel — owner | O | inst | `/api/admin/departments` | ok | 200 | ✅ |  |
| A10 | Admin panel — owner | O | inst | `/api/admin/departments/6b1bc4a7cf997a72eccdd5f8/detail` | ok | 200 | ✅ |  |
| A11 | Admin panel — owner | O | inst | `/api/admin/departments/6b1bc4a7cf997a72eccdd5f8/usage` | ok | 200 | ✅ |  |
| A12 | Admin panel — owner | O | inst | `/api/admin/groups` | ok | 200 | ✅ |  |
| A13 | Admin panel — owner | O | inst | `/api/admin/students` | ok | 200 | ✅ |  |
| A14 | Admin panel — owner | O | inst | `/api/admin/students/c1.apimxisn2tm0ho%40synexis.test/detail` | ok | 200 | ✅ |  |
| A15 | Admin panel — owner | O | inst | `/api/admin/join-code` | ok | 200 | ✅ |  |
| A16 | Admin panel — owner | O | inst | `/api/admin/join-requests` | ok | 200 | ✅ |  |
| A17 | Admin panel — owner | O | inst | `/api/admin/members` | ok | 200 | ✅ |  |
| A18 | Admin panel — owner | O | inst | `/api/admin/roles` | ok | 200 | ✅ |  |
| A19 | Admin panel — owner | O | inst | `/api/admin/settings` | ok | 200 | ✅ |  |
| A20 | Admin panel — owner | O | inst | `/api/admin/teachers` | ok | 200 | ✅ |  |
| A21 | Admin panel — owner | O | inst | `/api/admin/teachers/6b1bc4a5cf997a72eccdd568/detail` | ok | 200 | ✅ |  |
| A22 | Admin panel — owner | O | inst | `/api/admin/usage` | ok | 200 | ✅ |  |
| A23 | Admin panel — owner | O | inst | `/api/admin/channels` | ok | 200 | ✅ |  |
| A24 | Admin panel — owner | O | inst | `/api/admin/channels/6b1bc4bacf997a72eccdd851/messages` | ok | 200 | ✅ |  |
| A25 | Admin panel — owner | O | inst | `/api/admin/ai/chats` | ok | 200 | ✅ |  |
| A26 | Admin panel — owner | O | inst | `/api/admin/batches/6b1bc4abcf997a72eccdd675/courses/6b1bc4accf997a72eccdd694` | ok | 200 | ✅ | one course: no CS207 data |
| A27 | Admin panel — owner | O | inst | `/api/admin/students/p1.apimxisn2tm0ho%40synexis.test/detail` | deny | 404 | ✅ | p1 is only in a Personal class |
| A28 | Admin panel — owner | O | inst | `/api/admin/teachers/6b1bc4a6cf997a72eccdd5ba/detail` | deny | 404 | ✅ | X is not in the institution |
| A29 | Admin panel — owner | O | inst | `/api/admin/ai/chats/6b1bc4fbcf997a72eccddd76` | any | 404 | ✅ |  |
| H01 | Admin panel — HOD (CSE) and FA (ECE-A) | T5 | inst | `/api/admin/overview` | ok | 200 | ✅ |  |
| H02 | Admin panel — HOD (CSE) and FA (ECE-A) | T5 | inst | `/api/admin/batches` | ok | 200 | ✅ |  |
| H03 | Admin panel — HOD (CSE) and FA (ECE-A) | T5 | inst | `/api/admin/students` | ok | 200 | ✅ |  |
| H04 | Admin panel — HOD (CSE) and FA (ECE-A) | T5 | inst | `/api/admin/teachers` | ok | 200 | ✅ |  |
| H05 | Admin panel — HOD (CSE) and FA (ECE-A) | T5 | inst | `/api/admin/departments` | ok | 200 | ✅ |  |
| H06 | Admin panel — HOD (CSE) and FA (ECE-A) | T5 | inst | `/api/admin/usage` | ok | 200 | ✅ |  |
| H07 | Admin panel — HOD (CSE) and FA (ECE-A) | T5 | inst | `/api/admin/batches/6b1bc4abcf997a72eccdd675/performance` | ok | 200 | ✅ |  |
| H08 | Admin panel — HOD (CSE) and FA (ECE-A) | T5 | inst | `/api/admin/batches/6b1bc4abcf997a72eccdd685` | deny | 404 | ✅ |  |
| H09 | Admin panel — HOD (CSE) and FA (ECE-A) | T5 | inst | `/api/admin/batches/6b1bc4abcf997a72eccdd685/performance` | deny | 404 | ✅ |  |
| H10 | Admin panel — HOD (CSE) and FA (ECE-A) | T5 | inst | `/api/admin/departments/6b1bc4a8cf997a72eccdd614/detail` | deny | 403 | ✅ |  |
| H11 | Admin panel — HOD (CSE) and FA (ECE-A) | T5 | inst | `/api/admin/students/e1.apimxisn2tm0ho%40synexis.test/detail` | deny | 404 | ✅ |  |
| H12 | Admin panel — HOD (CSE) and FA (ECE-A) | T5 | inst | `/api/admin/teachers/6b1bc4a6cf997a72eccdd59d/detail` | deny | 404 | ✅ |  |
| H13 | Admin panel — HOD (CSE) and FA (ECE-A) | T4 | inst | `/api/admin/overview` | ok | 200 | ✅ |  |
| H14 | Admin panel — HOD (CSE) and FA (ECE-A) | T4 | inst | `/api/admin/batches` | ok | 200 | ✅ |  |
| H15 | Admin panel — HOD (CSE) and FA (ECE-A) | T4 | inst | `/api/admin/students` | ok | 200 | ✅ |  |
| H16 | Admin panel — HOD (CSE) and FA (ECE-A) | T4 | inst | `/api/admin/batches/6b1bc4abcf997a72eccdd685/performance` | ok | 200 | ✅ |  |
| H17 | Admin panel — HOD (CSE) and FA (ECE-A) | T4 | inst | `/api/admin/batches/6b1bc4abcf997a72eccdd675` | deny | 404 | ✅ |  |
| H18 | Admin panel — HOD (CSE) and FA (ECE-A) | T4 | inst | `/api/admin/students/c1.apimxisn2tm0ho%40synexis.test/detail` | deny | 404 | ✅ |  |
| H19 | Admin panel — HOD (CSE) and FA (ECE-A) | T1 | inst | `/api/admin/overview` | deny | 403 | ✅ | plain teacher |
| H20 | Admin panel — HOD (CSE) and FA (ECE-A) | c1 | all | `/api/admin/overview` | deny | 403 | ✅ |  |
| H21 | Admin panel — HOD (CSE) and FA (ECE-A) | X | personal | `/api/admin/overview` | deny | 403 | ✅ |  |
| I01 | Internal MCP routes (need X-MCP-Secret) | T1 | inst | `/api/internal/folder-context/6b1bc4b2cf997a72eccdd757` | deny | 403 | ✅ | no secret |
| I02 | Internal MCP routes (need X-MCP-Secret) | anon | inst | `/api/internal/folder-context/6b1bc4b2cf997a72eccdd757` | any | 401 | ✅ |  |
| I03 | Internal MCP routes (need X-MCP-Secret) | anon | inst | `/api/internal/weak-topics/6b1bc4b2cf997a72eccdd757` | any | 401 | ✅ |  |
| I04 | Internal MCP routes (need X-MCP-Secret) | anon | inst | `/api/internal/rag-context` | any | 401 | ✅ | no query: no AI call |

## Every read API in the backend

| Method | Route | Status |
| --- | --- | --- |
| GET | `/api/access/:fileId/grants` | ✅ probed |
| GET | `/api/access/:fileId/my-scope` | ✅ probed |
| GET | `/api/access/:fileId/overview` | ✅ probed |
| GET | `/api/access/:fileId/sections/:sectionId/pdf` | ⏭ skipped (S3 / audio) |
| GET | `/api/admin/ai/chats` | ✅ probed |
| GET | `/api/admin/ai/chats/:id` | ✅ probed |
| GET | `/api/admin/batches` | ✅ probed |
| GET | `/api/admin/batches/:id` | ✅ probed |
| GET | `/api/admin/batches/:id/announcements` | ✅ probed |
| GET | `/api/admin/batches/:id/assignable-teachers` | ✅ probed |
| GET | `/api/admin/batches/:id/courses/:subjectId` | ✅ probed |
| GET | `/api/admin/batches/:id/performance` | ✅ probed |
| GET | `/api/admin/batches/:id/usage` | ✅ probed |
| GET | `/api/admin/channels` | ✅ probed |
| GET | `/api/admin/channels/:id/messages` | ✅ probed |
| GET | `/api/admin/departments` | ✅ probed |
| GET | `/api/admin/departments/:id/detail` | ✅ probed |
| GET | `/api/admin/departments/:id/usage` | ✅ probed |
| GET | `/api/admin/groups` | ✅ probed |
| GET | `/api/admin/join-code` | ✅ probed |
| GET | `/api/admin/join-requests` | ✅ probed |
| GET | `/api/admin/me` | ✅ probed |
| GET | `/api/admin/members` | ✅ probed |
| GET | `/api/admin/overview` | ✅ probed |
| GET | `/api/admin/roles` | ✅ probed |
| GET | `/api/admin/settings` | ✅ probed |
| GET | `/api/admin/students` | ✅ probed |
| GET | `/api/admin/students/:email/detail` | ✅ probed |
| GET | `/api/admin/teachers` | ✅ probed |
| GET | `/api/admin/teachers/:userId/detail` | ✅ probed |
| GET | `/api/admin/usage` | ✅ probed |
| GET | `/api/auth/invite/:token` | ✅ probed |
| GET | `/api/chat/:chatId/history` | ✅ probed |
| GET | `/api/chat/:chatId/title` | ✅ probed |
| GET | `/api/chats` | ✅ probed |
| GET | `/api/chats/file/:fileId` | ✅ probed |
| GET | `/api/chats/folder/:folderId` | ✅ probed |
| GET | `/api/evaluation` | ✅ probed |
| GET | `/api/evaluation/:sessionId` | ✅ probed |
| GET | `/api/evaluation/:sessionId/question/audio` | ⏭ skipped (S3 / audio) |
| GET | `/api/evaluation/assignments` | ✅ probed |
| GET | `/api/evaluation/assignments/:id/live/:sessionId` | ✅ probed |
| GET | `/api/evaluation/assignments/:id/results` | ✅ probed |
| GET | `/api/files` | ✅ probed |
| GET | `/api/files/:id` | ✅ probed |
| GET | `/api/files/:id/download` | ⏭ skipped (S3 / audio) |
| GET | `/api/groups` | ✅ probed |
| GET | `/api/groups/:groupId` | ✅ probed |
| GET | `/api/groups/:groupId/links` | ✅ probed |
| GET | `/api/homework` | ✅ probed |
| GET | `/api/homework/:id` | ✅ probed |
| GET | `/api/homework/submissions/:sid/download` | ⏭ skipped (S3 / audio) |
| GET | `/api/institutions/me` | ✅ probed |
| GET | `/api/internal/folder-context/:fileId` | ✅ probed |
| GET | `/api/internal/rag-context` | ✅ probed |
| GET | `/api/internal/weak-topics/:fileId` | ✅ probed |
| GET | `/api/join/mine` | ✅ probed |
| GET | `/api/me/notification-prefs` | ✅ probed |
| GET | `/api/me/profile` | ✅ probed |
| GET | `/api/me/workspaces` | ✅ probed |
| GET | `/api/notifications` | ✅ probed |
| GET | `/api/records` | ✅ probed |
| GET | `/api/records/:fileId` | ✅ probed |
| GET | `/api/student/calendar` | ✅ probed |
| GET | `/api/student/classrooms` | ✅ probed |
| GET | `/api/student/classrooms/:id/overview` | ✅ probed |
| GET | `/api/student/docs` | ✅ probed |
| GET | `/api/student/docs/:fileId/sections/:sectionId` | ✅ probed |
| GET | `/api/student/homework` | ✅ probed |
| GET | `/api/student/institution-announcements` | ✅ probed |
| GET | `/api/student/overview` | ✅ probed |
| GET | `/api/student/results` | ✅ probed |
| GET | `/api/student/vivas/:sessionId` | ✅ probed |
| GET | `/api/student/workspaces` | ✅ probed |
| GET | `/api/suggestions` | ✅ probed |
| GET | `/api/teacher/assignments` | ✅ probed |
| GET | `/api/teacher/batches` | ✅ probed |
| GET | `/api/teacher/batches/:id` | ✅ probed |
| GET | `/api/teacher/batches/:id/students/:email` | ✅ probed |
| GET | `/api/teacher/calendar` | ✅ probed |
| GET | `/api/teacher/classrooms/:id/overview` | ✅ probed |
| GET | `/api/teacher/classrooms/:id/stream` | ✅ probed |
| GET | `/api/teacher/docs` | ✅ probed |
| GET | `/api/teacher/docs/:id` | ✅ probed |
| GET | `/api/teacher/docs/:id/access` | ✅ probed |
| GET | `/api/teacher/docs/:id/sections` | ✅ probed |
| GET | `/api/teacher/docs/:id/sections/:sectionId` | ✅ probed |
| GET | `/api/teacher/groups/:id/join-code` | ✅ probed |
| GET | `/api/teacher/invites` | ✅ probed |
| GET | `/api/teacher/join-code` | ✅ probed |
| GET | `/api/teacher/join-requests` | ✅ probed |
| GET | `/api/teacher/live-vivas` | ✅ probed |
| GET | `/api/teacher/overview` | ✅ probed |
| GET | `/api/teacher/policy` | ✅ probed |
| GET | `/api/teacher/recent-work` | ✅ probed |
| GET | `/api/teacher/students` | ✅ probed |
| GET | `/api/teacher/students/:email` | ✅ probed |
| GET | `/api/teacher/teachers/:userId/profile` | ✅ probed |
| GET | `/api/teacher/topics/detail` | ✅ probed |
| GET | `/api/teacher/usage` | ✅ probed |
| GET | `/api/teacher/vivas/:sessionId` | ✅ probed |
| GET | `/api/topics/:fileId` | ✅ probed |
| GET | `/api/topics/progress/:fileId` | ✅ probed |
| GET | `/api/topics/topic/:topicId` | ✅ probed |

## Write APIs (POST / PUT / PATCH / DELETE)

Write APIs are exercised only as far as building the test world needs; this suite checks what each read API shows.

| Method | Route | Used in this run |
| --- | --- | --- |
| POST | `/api/access/:fileId/grants` | — |
| DELETE | `/api/access/:fileId/grants/:grantId` | — |
| POST | `/api/access/:fileId/grants/bulk` | — |
| POST | `/api/access/:fileId/graph/build` | — |
| POST | `/api/access/:fileId/scoped-context` | — |
| POST | `/api/access/:fileId/sections` | — |
| DELETE | `/api/access/:fileId/sections/:sectionId` | — |
| POST | `/api/access/:fileId/sections/:sectionId/reparse` | — |
| POST | `/api/access/:fileId/sections/import` | — |
| POST | `/api/access/:fileId/sections/merge` | — |
| POST | `/api/admin/ai/chat` | — |
| DELETE | `/api/admin/ai/chats/:id` | — |
| PATCH | `/api/admin/ai/chats/:id` | — |
| POST | `/api/admin/batches` | ✅ |
| DELETE | `/api/admin/batches/:id` | — |
| PATCH | `/api/admin/batches/:id` | ✅ |
| POST | `/api/admin/batches/:id/announcements` | ✅ |
| DELETE | `/api/admin/batches/:id/announcements/:aid` | — |
| PATCH | `/api/admin/batches/:id/announcements/:aid` | — |
| POST | `/api/admin/channels` | ✅ |
| POST | `/api/admin/channels/:id/messages` | ✅ |
| POST | `/api/admin/departments` | ✅ |
| DELETE | `/api/admin/departments/:id` | — |
| PATCH | `/api/admin/departments/:id` | ✅ |
| POST | `/api/admin/groups` | ✅ |
| DELETE | `/api/admin/groups/:id` | — |
| PATCH | `/api/admin/groups/:id` | — |
| POST | `/api/admin/join-code/regenerate` | — |
| POST | `/api/admin/join-requests/decide` | — |
| POST | `/api/admin/members` | — |
| DELETE | `/api/admin/members/:id` | — |
| PATCH | `/api/admin/members/:id` | — |
| POST | `/api/admin/roles` | — |
| DELETE | `/api/admin/roles/:id` | — |
| PATCH | `/api/admin/roles/:id` | — |
| PATCH | `/api/admin/settings/:section` | — |
| POST | `/api/admin/students` | — |
| PATCH | `/api/admin/students/:email` | — |
| POST | `/api/admin/students/remove` | — |
| POST | `/api/admin/students/resend` | — |
| DELETE | `/api/admin/teachers/:userId` | — |
| PUT | `/api/admin/teachers/:userId/batches` | — |
| PATCH | `/api/admin/teachers/:userId/department` | — |
| PATCH | `/api/admin/teachers/:userId/role` | — |
| POST | `/api/admin/teachers/invite` | — |
| DELETE | `/api/admin/teachers/invites/:id` | — |
| POST | `/api/auth/` | — |
| POST | `/api/auth/role` | — |
| POST | `/api/chat-stream` | — |
| DELETE | `/api/chat/:chatId` | — |
| POST | `/api/chat/:chatId/init` | — |
| PATCH | `/api/chat/:chatId/title` | — |
| POST | `/api/evaluation/:sessionId/answer` | — |
| POST | `/api/evaluation/:sessionId/finish` | — |
| POST | `/api/evaluation/assignments` | — |
| DELETE | `/api/evaluation/assignments/:id` | — |
| PATCH | `/api/evaluation/assignments/:id` | — |
| POST | `/api/evaluation/assignments/:id/start` | — |
| POST | `/api/evaluation/assignments/generate-questions` | — |
| POST | `/api/evaluation/sessions/:sessionId/end` | — |
| POST | `/api/evaluation/start` | — |
| POST | `/api/evaluation/stt` | — |
| POST | `/api/evaluation/tts` | — |
| DELETE | `/api/files/:id` | — |
| PATCH | `/api/files/:id` | — |
| POST | `/api/files/:id/assign` | — |
| POST | `/api/files/:id/revoke` | — |
| POST | `/api/files/upload` | — |
| POST | `/api/groups` | — |
| DELETE | `/api/groups/:groupId` | — |
| PATCH | `/api/groups/:groupId` | — |
| POST | `/api/groups/:groupId/link` | — |
| DELETE | `/api/groups/:groupId/link/:linkedId` | — |
| POST | `/api/homework` | — |
| DELETE | `/api/homework/:id` | — |
| PATCH | `/api/homework/:id` | — |
| POST | `/api/homework/:id/announcements` | — |
| DELETE | `/api/homework/:id/announcements/:aid` | — |
| PATCH | `/api/homework/:id/submissions/:sid` | — |
| POST | `/api/homework/:id/submit` | — |
| POST | `/api/homework/generate-questions` | — |
| POST | `/api/institutions/invites` | — |
| DELETE | `/api/institutions/invites/:inviteId` | — |
| DELETE | `/api/institutions/teachers/:userId` | — |
| POST | `/api/join` | — |
| PUT | `/api/me/notification-prefs` | — |
| PATCH | `/api/me/profile` | — |
| POST | `/api/notifications/:id/read` | — |
| POST | `/api/notifications/:id/respond` | — |
| POST | `/api/notifications/read-all` | — |
| POST | `/api/student/classrooms/:id/comments` | ✅ |
| DELETE | `/api/teacher/announcements/:aid` | — |
| PATCH | `/api/teacher/announcements/:aid` | — |
| POST | `/api/teacher/classrooms/:id/announcements` | ✅ |
| POST | `/api/teacher/classrooms/:id/comments` | — |
| POST | `/api/teacher/classrooms/:id/events` | ✅ |
| DELETE | `/api/teacher/comments/:cid` | — |
| DELETE | `/api/teacher/docs/:id/classes/:groupId` | — |
| PUT | `/api/teacher/docs/:id/classes/:groupId` | ✅ |
| PUT | `/api/teacher/docs/:id/classes/:groupId/overrides` | — |
| POST | `/api/teacher/docs/:id/sync` | — |
| DELETE | `/api/teacher/events/:eid` | — |
| POST | `/api/teacher/groups/:id/join-code/regenerate` | — |
| POST | `/api/teacher/invites/resend` | — |
| POST | `/api/teacher/join-code/regenerate` | — |
| POST | `/api/teacher/join-requests/decide` | — |
| POST | `/api/teacher/students/verify` | — |
| POST | `/api/topics/process/:fileId` | — |
| POST | `/api/topics/search` | — |