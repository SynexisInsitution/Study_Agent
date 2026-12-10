# Data-flow results 2026-12-09T19:42:58.642Z

100 pass · 0 fail · 0 error

| Case | Result | Checks | Failed views |
| --- | --- | --- | --- |
| D001 Create department CSE | pass | 4/4 |  |
| D002 Create department ECE | pass | 4/4 |  |
| D003 T01 joins CSE | pass | 4/4 |  |
| D004 T02, T03, T04 join CSE | pass | 5/5 |  |
| D005 T05, T06 join ECE | pass | 4/4 |  |
| D006 T01 becomes CSE HOD | pass | 4/4 |  |
| D007 T05 becomes ECE HOD | pass | 4/4 |  |
| D008 ECE HOD handed to T07 (no dept → tagged ECE) | pass | 5/5 |  |
| D009 ECE HOD handed back to T05 | pass | 4/4 |  |
| D010 Group G-CSE-1 (10 students, CSE) | pass | 4/4 |  |
| D011 Group G-CSE-2 (8 students, CSE) | pass | 4/4 |  |
| D012 Group G-ECE-1 (6 students, ECE) | pass | 4/4 |  |
| D013 HOD T01 creates CSE-A with G-CSE-1 | pass | 5/5 |  |
| D014 HOD T01 creates CSE-B with G-CSE-2 | pass | 4/4 |  |
| D015 Owner creates ECE-A with G-ECE-1 | pass | 5/5 |  |
| D016 HOD adds CS201 (T02) on CSE-A | pass | 5/5 |  |
| D017 HOD adds CS203 (T03) on CSE-A | pass | 5/5 |  |
| D018 HOD adds CS301 (T04) on CSE-B | pass | 5/5 |  |
| D019 Owner adds EC101 (T06) on ECE-A | pass | 4/4 |  |
| D020 HOD sets CSE-A advisor = T02 | pass | 5/5 |  |
| D021 FA T02 adds CS205 (T03) | pass | 5/5 |  |
| D022 FA T02 adds CS207 taught by self | pass | 4/4 |  |
| D023 HOD sets CSE-B advisor = T04 | pass | 4/4 |  |
| D024 Owner sets ECE-A advisor = T06 | pass | 4/4 |  |
| D025 3 students added to G-CSE-1 | pass | 5/5 |  |
| D026 2 original students taken out of G-CSE-1 | pass | 5/5 |  |
| D027 Group G-CSE-3 (5 students, CSE) not in any class | pass | 4/4 |  |
| D028 G-CSE-3 attached to CSE-B | pass | 5/5 |  |
| D029 Class OPEN-1 (no department) with G-CSE-3 | pass | 5/5 |  |
| D030 Owner adds MA101 (T07, ECE) on OPEN-1 | pass | 5/5 |  |
| D031 FA T02 made ECE HOD (tagged ECE) | pass | 5/5 |  |
| D032 ECE HOD back to T05 → T02 drops to FA | pass | 5/5 |  |
| D033 T02's department set back to CSE | pass | 5/5 |  |
| D034 CSE HOD handed from T01 to T03 | pass | 4/4 |  |
| D035 T01 becomes advisor of OPEN-1 | pass | 4/4 |  |
| D036 CSE HOD back to T01 (HOD beats FA) | pass | 4/4 |  |
| D037 CSE HOD cleared → T01 drops to FA | pass | 4/4 |  |
| D038 CSE HOD = T01 again | pass | 4/4 |  |
| D039 T01 also ECE HOD (two departments) | pass | 5/5 |  |
| D040 ECE HOD cleared (T01 keeps CSE) | pass | 4/4 |  |
| D041 ECE HOD = T05 | pass | 4/4 |  |
| D042 T01's department set back to CSE | pass | 5/5 |  |
| D043 CSE-B archived | pass | 5/5 |  |
| D044 CSE-B restored | pass | 5/5 |  |
| D045 CSE-B moved to ECE | pass | 5/5 |  |
| D046 CSE-B moved back to CSE | pass | 4/4 |  |
| D047 CS201 moved from T02 to T08 (no dept) | pass | 5/5 |  |
| D048 CS203 removed from CSE-A | pass | 5/5 |  |
| D049 CS209 added with no teacher | pass | 4/4 |  |
| D050 CS209 given to T03 | pass | 4/4 |  |
| D051 4 students added to the directory only | pass | 5/5 |  |
| D052 2 of them join G-ECE-1 | pass | 5/5 |  |
| D053 A G-CSE-1 student removed from the institution | pass | 5/5 |  |
| D054 A G-CSE-3 student (in CSE-B and OPEN-1) removed | pass | 5/5 |  |
| D055 Group G-ECE-2 (4, ECE) attached to ECE-A | pass | 5/5 |  |
| D056 G-ECE-1 detached from ECE-A | pass | 5/5 |  |
| D057 A student moves G-CSE-2 → G-CSE-1 | pass | 5/5 |  |
| D058 G-ECE-1 deleted | pass | 5/5 |  |
| D059 One new student in both G-CSE-1 and G-ECE-2 | pass | 5/5 |  |
| D060 Class CSE-C with G-CSE-1 + G-CSE-2 (overlap counted once) | pass | 4/4 |  |
| D061 CS401 (T09, no dept) on CSE-C by Owner | pass | 4/4 |  |
| D062 CSE-C advisor = T03 | pass | 4/4 |  |
| D063 CSE-C archived | pass | 5/5 |  |
| D064 CSE-C deleted | pass | 4/4 |  |
| D065 3 students added to G-CSE-2 | pass | 5/5 |  |
| D066 X1 joins with the CSE department code | pass | 4/4 |  |
| D067 X2 joins with the institution code | pass | 4/4 |  |
| D068 X3 joins with the ECE department code | pass | 4/4 |  |
| D069 HOD gives X1 CS211 on CSE-A | pass | 5/5 |  |
| D070 HOD can't give X2 (no dept) a course | pass | 4/4 |  |
| D071 X2 tagged CSE, then HOD gives CS213 | pass | 4/4 |  |
| D072 FA T02 can't give X3 (ECE) a course | pass | 4/4 |  |
| D073 FA T02 gives T04 (CSE) CS215 | pass | 5/5 |  |
| D074 X1 removed from the institution | pass | 5/5 |  |
| D075 T04 removed (FA of CSE-B, two courses) | pass | 5/5 |  |
| D076 T05 removed (ECE HOD) | pass | 4/4 |  |
| D077 T06 (FA of ECE-A) becomes ECE HOD | pass | 4/4 |  |
| D078 T06 removed | pass | 5/5 |  |
| D079 X3 becomes ECE HOD | pass | 4/4 |  |
| D080 HOD X3 makes self advisor of ECE-A | pass | 4/4 |  |
| D081 Create department MECH | pass | 4/4 |  |
| D082 T07 moves ECE → MECH | pass | 5/5 |  |
| D083 T07 becomes MECH HOD | pass | 4/4 |  |
| D084 Group G-MECH-1 (7, MECH) | pass | 4/4 |  |
| D085 HOD T07 creates MECH-A with G-MECH-1 | pass | 4/4 |  |
| D086 HOD T07 adds ME101 taught by self | pass | 4/4 |  |
| D087 HOD T07 can't give T08 (no dept) a course | pass | 4/4 |  |
| D088 OPEN-1 moved into MECH | pass | 5/5 |  |
| D089 Department ECE deleted | pass | 5/5 |  |
| D090 ECE-A moved into CSE | pass | 4/4 |  |
| D091 Department MECH deleted | pass | 5/5 |  |
| D092 ECE-A archived | pass | 4/4 |  |
| D093 ECE-A restored | pass | 4/4 |  |
| D094 MECH-A deleted | pass | 4/4 |  |
| D095 G-MECH-1 deleted | pass | 4/4 |  |
| D096 All courses removed from CSE-B | pass | 4/4 |  |
| D097 T02 removed (FA of CSE-A, teaches CS207) | pass | 5/5 |  |
| D098 CSE HOD cleared → T01 is FA of OPEN-1 only | pass | 4/4 |  |
| D099 T01 removed | pass | 5/5 |  |
| D100 Final sweep: every class, roster and list | pass | 12/12 |  |