# DAGITAB: 10-Minutong Pitch (Tagalog)

**Layunin:** sa huling minuto, sasabihin ng panel na **"Oo, aprubado."**
**Nagsasalita:** Louis → Alby → Dos · **Oras:** 10 minuto, tapos tanong
**Kanino tayo nagbebenta:** sa SASO (ang client) at sa panel. Kausapin sila bilang **bibili**, hindi bilang grader.

- **Plain text** = ang sasabihin mo. **[Brackets]** = ang gagawin mo sa screen.
- ★ = linyang hindi puwedeng laktawan: dahilan ito para mag-"oo" sila.
- Gamitin ang "kayo / ninyo": *"ang staff ninyo," "ang accreditation season ninyo"*, hindi *"ang system namin…"*.
- Puwedeng Taglish. Ang mahalaga, natural at may kumpiyansa.

---

## Ang isang pangungusap na pitch (kabisaduhin ninyong tatlo)

> **"Ang DAGITAB ang papalit sa papel, sa habulan ng pirma, at sa group chats. Iisang lugar para sa bawat
> organization, bawat approval at bawat dokumento, at handa na itong gamitin ngayong school year."**

---

## Ang daloy (run sheet)

Iisang kuwento: **ang isang activity, mula sa estudyante hanggang sa SASO.** Bawat role, ipinapakita kung ano
ang trabaho nila at kung paano nila naipapasa sa susunod.

| Oras | Bahagi | Sino | Account |
|---|---|---|---|
| 0:00 – 1:30 | 1. Intro: ang **About DAGITAB** page | Louis | (hindi naka-login) |
| 1:30 – 3:15 | 2. **Estudyante** | Louis | Paolo |
| 3:15 – 4:45 | 3. **Officer** ng organization | Alby | Mika (CCS-CSC Governor) |
| 4:45 – 6:15 | 4. **SASO staff** (moderator) | Alby | SASO staff |
| 6:15 – 7:30 | 5. **SASO head** (admin) | Dos | SASO head |
| 7:30 – 8:30 | 6. **Superadmin** (system administrator) | Dos | Superadmin |
| 8:30 – 10:00 | 7. Ang alok at ang tanong | Dos, tapos lahat | – |

---

## Bago magsimula (15 minuto bago)

- [ ] XAMPP: naka-on ang MySQL. `npm run db:reset` para malinis ang demo data, tapos `npm run dev`.
- [ ] Siguraduhing may sagot si DAGI: dapat may laman ang FAQ (kasama na ito sa `npm run db:reset`).
- [ ] Full screen ang browser, zoom 110–125%. **Patayin ang notifications.** Isara ang ibang tab.
- [ ] Isang window bawat account, **naka-login na lahat**, para walang magta-type ng password sa harap.
      Magkaibang browser o private window ang bawat isa (kung hindi, iisang login lang ang gagana):

| Window | Account | Gagamit |
|---|---|---|
| 1. Chrome | Hindi naka-login: `http://localhost:3000/welcome` | Louis |
| 2. Chrome Incognito | **Estudyante**: `paolo.reyes@my.cspc.edu.ph` | Louis |
| 3. Edge | **Officer, CCS-CSC Governor**: `mika.delapena@my.cspc.edu.ph` | Alby |
| 4. Edge InPrivate | **SASO staff**: `saso.staff.demo@cspc.edu.ph` | Alby |
| 5. Firefox | **SASO head**: `caacbang@my.cspc.edu.ph` (may e-mailed code, kaya **mag-login bago magsimula**) | Dos |
| 6. Firefox Private | **Superadmin**: `superadmin.demo@cspc.edu.ph` | Dos |

- [ ] Password ng lahat ng demo account: ang `SEED_PASSWORD` sa `.env`. **Huwag ipakita ang `.env` sa screen.**
- [ ] **Backup:** bukas sa video player ang `Downloads\DAGITAB-promo\DAGITAB-promo-v2.mp4`. Kung masira ang
      live demo: *"Ipapakita ko na lang ang recorded version,"* at i-play ang katugmang bahagi.
- [ ] **I-rehearse ang buong daloy ngayong gabi** (pagkatapos, `npm run db:reset` ulit para malinis bukas):
      approve kay Aisha (Mika); Take for review sa CTDE-SC at Endorse sa "Web Development Workshop" (SASO staff);
      Approve sa "Tech Talk: Careers in IT" (SASO head). Kung may ayaw pumayag (hal. kulang ang dokumento),
      pumili ng ibang record at isulat ito dito.
- [ ] **I-rehearse ang venue clash:** bilang Mika, gumawa ng event sa isang campus venue at i-send for approval;
      tapos subukan ang pangalawang event sa **parehong venue, petsa at oras**. Isulat ang venue at oras para kay Alby.

---

## 1. Louis — Intro: ang About DAGITAB page (0:00 – 1:30)

[Window 1: nakabukas ang `/welcome`, nasa itaas. Hayaang mag-play ang opening animation, ang logo at "DAGITAB".]

"Magandang umaga po. Kami po sina Louis, Alby at Dos, at ito po ang **DAGITAB**.

Ang *dagitab* ay salitang Filipino para sa **kislap** o *spark*. Gusto po naming ito ang maging kislap na
nagdudugtong sa mga estudyante, sa mga organization, at sa SASO."

[I-scroll pababa nang dahan-dahan. Bawat scene, isang linya lang.]

- [Scene "ONE PLACE"] "Ito po ang problema ngayon: papel, group chats, spreadsheets at nawawalang files,
  hiwa-hiwalay lahat."
- [Scene "STUDENTS"] "Para sa **estudyante**: sumali, mag-register sa event, bumoto, lahat sa phone."
- [Scene "OFFICERS"] "Para sa **officers**: gumawa ng activity, i-send sa SASO, at makita kung nasaan na."
- [Scene "SASO"] "Para sa **SASO**: i-check, ibalik na may remarks, at aprubahan, at naka-record lahat."
- [Scene "HELP"] "At kung may tanong, nandiyan si **DAGI**."

[Huminto sa "See it in action". **Huwag nang i-play ang buong video**, ituro lang.]

"Nandito rin po ang maikling video para sa sinumang gustong makakita nito sa loob ng dalawang minuto.

Pero mas maganda po kung **live** natin itong makita. Susundan natin ang **isang activity**: mula sa estudyante,
sa officer, hanggang sa SASO. Simulan natin sa estudyante."

---

## 2. Louis — Estudyante (1:30 – 3:15)

[Window 2: Paolo, `/dashboard`]

"Ito po si Paolo, isang estudyante. Nag-sign up siya gamit ang **@my.cspc.edu.ph** na e-mail niya.

Pagbukas niya, nakikita na niya agad ang mahalaga: ang mga request niya, mga paparating na event, at balita mula
sa mga organization niya."

[`/orgs` → buksan ang isang organization]
"Dito po siya sumasali sa organization: ang council ng college niya at ang SSC. Ang **President ng
organization** ang mag-a-approve."

[`/calendar` → buksan ang isang published event → ipakita ang Register]
★ "Isang **campus calendar** para sa lahat ng organization. Isang click lang para mag-register, at hindi
puwedeng mag-register nang dalawang beses."

[DAGI button sa sulok → i-type: **"paano sumali sa org"** → i-click ang isang follow-up]
"At kung may tanong siya, hindi na niya kailangang pumila sa SASO. Si **DAGI** ang sasagot, mula sa **sariling
FAQ ng SASO**, kahit Tagalog ang tanong. May mga kasunod pang tanong na puwedeng i-click."

★ "Kung hindi alam ni DAGI, isang pindot lang at **naipapasa na ang tanong sa SASO staff**, nang hindi umaalis
sa page."

"Pero sino ang nagpo-post ng mga event na ito? Ang officers. Alby."

---

## 3. Alby — Officer ng organization (3:15 – 4:45)

[Window 3: Mika, `/manage/members`]

"Salamat. Ito po si Mika, ang **Governor ng CCS Student Council**. Ang nakikita niya ay **ang organization
lang niya**, hindi ang ibang organization.

May bagong gustong sumali: si Aisha."

[I-approve ang pending na member na si Aisha]
"Isang click: **member na siya.** May notification agad si Aisha."

[`/manage/events` → gumawa ng event sa venue at oras na ni-rehearse → Submit]
"Ngayon, magpa-plano si Mika ng activity. Pipili siya ng **campus venue**… pero tingnan po ninyo:"

[Lalabas ang "already reserved" na mensahe]
★ "**Tinanggihan agad**: may nakareserba na sa venue na iyon. Wala nang dalawang organization na magkakasabay sa
iisang hall, bago pa may mag-print ng sulat."

[`/manage/accreditation`]
"Dito rin po ang **accreditation**: iisang checklist ng siyam na dokumento bawat school year, na ina-upload
online. Wala nang dalang folder."

★ "Kapag handa na ang activity, **ipinapasa ito sa SASO** para sa approval. Doon naman tayo."

---

## 4. Alby — SASO staff / moderator (4:45 – 6:15)

[Window 4: SASO staff, `/saso`]

"Ito po ang **inbox ng SASO staff**. Lahat ng naghihintay sa SASO ay nandito: activity proposals, financial
reports at accreditation. Wala nang hahabulin."

[`/saso/accreditations` → buksan ang **CTDE-SC**, ang naka-submit na accreditation → **Take for review** → mag-tick ng isang dokumento]
"Naka-submit ang accreditation ng CTDE Student Council. Isa-isang tsine-check ng staff ang bawat dokumento."

★ "Kapag may kulang, **ibinabalik ito na may remarks**, hindi na kailangang tumawag o maghanap ng tao."

[Inbox → buksan ang **"Web Development Workshop"** ng CCS-CSC → **Endorse to the SASO head**]
"Itong activity ng CCS, nire-review ng staff at **ine-endorse**. Pero tandaan po ninyo:"

★ "**Hindi ang staff ang nagbibigay ng final approval.** Ang SASO head lang. Hiwalay ang nagre-review at ang
nag-a-approve, kaya patas. Dos."

---

## 5. Dos — SASO head / admin (6:15 – 7:30)

[Window 5: SASO head, `/saso`]

"Salamat. Ito po ang **SASO head**. Dalawang hakbang ang pag-login ng account na ito: password at isang code
na ipinapadala sa e-mail."

[Buksan ang **"Tech Talk: Careers in IT"** (CCS-CSC, endorsed na ng staff) → **Approve**]
"Na-check na ito ng staff. Isang click ng SASO head: **aprubado.**"

[Window 2 (Paolo) → `/calendar` → ipakita ang Tech Talk]
★ "At nasa **campus calendar na ito para sa lahat ng estudyante.** Mula sa draft ng officer hanggang sa
published, nakatala ang bawat hakbang: kung sino at kailan."

[Window 5 → `/saso/tracker`]
★ "Ito naman ang sagot sa tanong ng SASO taon-taon: **sino pa ang hindi nakaka-comply?** Isang tingin lang."

[`/saso/statistics`]
"At ang **statistics** ng bawat organization, puwedeng i-download para sa semester report."

---

## 6. Dos — Superadmin / system administrator (7:30 – 8:30)

[Window 6: Superadmin, `/admin/accounts`]

"Panghuli, ang **superadmin**: halimbawa, ang IT office ng CSPC. Siya ang gumagawa ng mga account ng SASO, ang
nagpapalit ng role, at ang nagla-lock ng account kapag may problema."

[`/admin/audit` → ipakita sa itaas ang approval na ginawa ng SASO head kanina]
★ "Tingnan po ninyo: ang approval na ginawa ng SASO head **isang minuto pa lang ang nakalipas, nakatala na**
dito: kung sino, ano, at kailan. Wala nang *'sino ang nag-approve nito?'*"

[`/admin/uploads`]
"Kapag may hindi angkop na litrato, puwedeng i-report ng kahit sino. Pagkatapos ng tatlong report, itinatago ito
hanggang ma-review ng superadmin."

★ "At mahalaga po ito: **ang superadmin ay hindi nakakapag-approve o nakakapag-edit ng records ng organization.**
Accounts at system lang ang hawak niya. Bawat role, may sariling trabaho lang."

---

## 7. Dos, tapos lahat — Ang alok at ang tanong (8:30 – 10:00)

### Bakit ligtas mag-"oo" (8:30 – 9:00)

"Bago po kayo magpasya, ito ang nagpoprotekta sa data ng mga estudyante:"

- ★ "Ang bawat organization, **sariling records lang ang nakikita.** Sinubukan namin ito sa mga test."
- ★ "Naka-hash ang passwords, protektado ang bawat form, at may **two-step sign-in**."
- ★ "**Mahigit 650 automated tests** ang tumatakbo sa bawat pagbabago, at sinusunod namin ang **Data Privacy
  Act**: ang kailangan lang ang kinokolekta namin."

### Ang alok (9:00 – 9:30)

"Kaya ito po ang makukuha ng SASO **kapag inaprubahan ninyo ngayon**:

1. Isang system na **gumagana na**. Live ang nakita ninyo, hindi mock-up.
2. **Walang licence fee.** Open source (MIT licence); hosting lang ang gastos.
3. May **user guide**, **turnover note** at **deployment steps**, para maipagpatuloy ito ng IT office pagkatapos namin.
4. Subukan muna sa **isang accreditation cycle**. Kung hindi nito napagaan ang trabaho ng staff ninyo, wala
   kayong nawala."

### Dati at ngayon (9:30 – 9:45)

[Dahan-dahan.]
"Dati: mga folder, habulan ng pirma, sabay-sabay na booking, at bilangan nang mano-mano.
Ngayon: **isang inbox, isang checklist, isang calendar, at isang record ng bawat desisyon.**"

### Ang tanong (9:45 – 10:00)

**Dos:** "Kaya po, may isa kaming tanong sa SASO…"

**Kayong tatlo, sabay:**
> **"Aaprubahan po ba ninyo ang DAGITAB para sa school year na ito?"**

[Tumigil sa pagsasalita. Ngumiti. Hintayin ang sagot. **Huwag punuin ang katahimikan.**]

---

## Mga posibleng tanong at sagot (Q&A)

Bawat sagot, wala pang 20 segundo: **sagot, patunay, balik sa benepisyo.**

| Tanong | Sagot (sino) |
|---|---|
| "Paano kung mag-down ang server?" | "Naka-save sa MySQL ang bawat aksiyon, kaya walang nawawala kapag may page na nag-error. Ligtas na error page na may reference number ang nakikita ng user, hindi code. Nasa turnover note kung paano ito i-restart at i-back up." (Dos) |
| "Ligtas ba ang data ng estudyante?" | "Hiwalay ang bawat organization sa bawat query sa database, hindi lang nakatago sa menu. Naka-hash ang passwords, at nasa audit log ang bawat desisyon ng SASO. Sinusunod namin ang RA 10173." (Dos) |
| "Sino ang magme-maintain pagka-graduate ninyo?" | "May turnover note, user guide at deployment steps. Karaniwang Node.js at MySQL ito, kaya kaya itong patakbuhin ng IT office o ng ibang IT students." (Louis) |
| "Magkano?" | "Walang licence fee, open source ito. Hosting lang ang gastos, at sapat na ang maliit na server." (Louis) |
| "Puwede bang mag-login ang advisers?" | "Hindi pa sa version na ito, sinadya namin: ang SASO ang naglalagay ng pangalan at e-mail ng adviser. Puwede itong idagdag kung kailangan ng SASO." (Alby) |
| "AI ba si DAGI? Puwede ba siyang magkamali?" | "Hindi po AI. Sumasagot lang si DAGI mula sa FAQ na isinulat at ine-edit ng SASO staff, at walang ipinapadala sa labas. Kapag hindi siya sigurado, ipinapasa niya ang tanong sa SASO staff." (Alby) |
| "Paano kung may mag-upload ng hindi angkop?" | "Puwedeng i-report ng kahit sino. Pagkatapos ng tatlong report, itinatago ito hanggang ma-review ng superadmin. Chine-check din ang uri ng file, at ang system ang nagpapangalan dito." (Dos) |
| "Hindi technical ang staff namin." | "Isang inbox lang ang SASO pages, may Approve at Return. May user guide, at tumutulong din si DAGI. Kaya naming i-train ang staff ninyo sa isang maikling session." (Alby) |
| "Gumamit ba kayo ng AI sa paggawa?" | "Opo, gaya ng pinapayagan ng course, at idineklara namin: nakasulat ito sa bawat commit at sa AI log. Kaya naming ipaliwanag ang bawat bahagi; puwede ninyo kaming tanungin tungkol sa kahit anong screen." (Louis) |
| "Bakit kami magtitiwala sa student project?" | "Kasi nakita ninyo itong gumana nang live, at tested ito: mahigit 650 automated tests, manual test cases at defect log. Subukan muna sa isang accreditation cycle at husgahan base sa resulta." (Dos) |

---

## Mga tip sa pag-deliver

- **I-rehearse nang may timer ngayong gabi**, kahit dalawang beses. Kung humaba ang demo, i-skip ang venue clash
  (Part 3) at ang statistics (Part 5).
- **Isang pangungusap lang ang pasahan.** Louis: *"Pero sino ang nagpo-post ng mga event na ito? Ang officers.
  Alby."* Alby: *"…ang SASO head lang. Dos."*
- **Isang kuwento:** paulit-ulit na ipaalala na iisang activity ang sinusundan, mula estudyante hanggang SASO.
- **Tumingin sa SASO representative**, hindi sa screen, kapag sinasabi ang ★ na linya.
- **Huwag mag-sorry sa demo.** Kapag may nasira: *"Ipapakita ko na lang ang recorded version,"* at i-play ang backup.
- **Huwag basahin ang script.** Kabisaduhin ang ★ na linya; ang iba, sariling salita ninyo.
- **Tapusin sa tanong, tapos tumahimik.** Ang unang magsalita pagkatapos ng tanong, siya ang talo.
