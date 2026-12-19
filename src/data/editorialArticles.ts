import { BlogPost } from "../types";

export interface EditorialAuthorProfile {
  id: string;
  name: string;
  role: string;
  credentials: string;
  bio: string;
  isEditor: boolean;
}

export const EDITORIAL_AUTHORS: Record<string, EditorialAuthorProfile> = {
  "Ekenedilichukwu Okoli": {
    id: "author_ekene",
    name: "Ekenedilichukwu Okoli",
    role: "Lead Software Engineer",
    credentials: "System Architecture & Distributed Systems",
    bio: "Lead Software Engineer at Backpack Education Technologies, leading overall platform engineering, distributed system design, and secure cloud infrastructure.",
    isEditor: true,
  },
  "Ogochukwu Okoli": {
    id: "author_ogochukwu",
    name: "Ogochukwu Okoli",
    role: "AI Developer",
    credentials: "Intelligent Systems & Academic Technology",
    bio: "AI Developer at Backpack Education Technologies, engineering intelligent automated grading models, classroom tools, and accessible learning systems.",
    isEditor: true,
  },
  "Richard Onyekachi": {
    id: "author_richard",
    name: "Richard Onyekachi",
    role: "Backend Engineer",
    credentials: "Backend Architecture & Real-Time Classrooms",
    bio: "Backend Engineer at Backpack Education Technologies, building scalable backend architecture and reliable live classroom services.",
    isEditor: false,
  },
};

export interface CuratedEditorialArticle {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  tags: string[];
  authorName: string;
  authorTitle: string;
  authorBio: string;
  publishedAt: string;
  updatedAt: string;
  readTime: string;
  coverImage?: string;
  summary: string;
  contentHtml: string;
}

export const CURATED_EDITORIAL_ARTICLES: CuratedEditorialArticle[] = [
  {
    id: "guide-live-translation-meeting-minutes",
    title:
      "Real-Time Captions, Local Language Translation, and Live Meeting Minutes in Backpack Classes",
    subtitle:
      "How live lectures auto-detect spoken language, translate speech into Hausa, Igbo, Yoruba, and global languages, and export searchable proceedings.",
    category: "Research",
    tags: [
      "Live Translation",
      "Meeting Minutes",
      "Live Captions",
      "Applied AI",
    ],
    authorName: "Ogochukwu Okoli",
    authorTitle: EDITORIAL_AUTHORS["Ogochukwu Okoli"].role,
    authorBio: EDITORIAL_AUTHORS["Ogochukwu Okoli"].bio,
    publishedAt: "2026-12-10T09:00:00.000Z",
    updatedAt: "2026-12-17T14:30:00.000Z",
    readTime: "5 min read",
    summary:
      "Inside Backpack's real-time speech pipeline: automatic spoken-language detection, live captions, translated audio playback, searchable Record of Proceedings, and structured notes export.",
    contentHtml: `
      <p>In a large lecture room or online seminar, two students listening to the exact same explanation often leave with very different notes. A student who is hard of hearing, a learner studying in a second language, or someone whose audio cuts out for twenty seconds can miss the one definition that ties a whole topic together.</p>
      <h2>Auto-Detected Speech and Live Translation</h2>
      <p>Inside Backpack live classes and live events, participants can turn on Live Captions (CC) and Live Transcript without waiting for a post-class upload. Spoken Input Language can be set manually or left on Auto-Detect so the system follows multilingual speakers as they switch between English and local expressions.</p>
      <p>From the same panel, learners can translate live remarks into languages such as Hausa, Igbo, Yoruba, French, and other supported languages. Each entry shows both the translated text and the original remark underneath, so technical terms like medical or engineering vocabulary remain clear and verifiable. Participants who prefer listening can also enable Speak Translated Audio directly from the captions menu.</p>
      <h2>Record of Proceedings and Structured Notes</h2>
      <p>Taking notes while trying to follow a fast slide deck is exhausting for both students and departmental secretaries. Backpack's Meeting Minutes drawer runs right beside the live video and shared slides, capturing numbered entries tagged with the speaker name, role, and timestamp.</p>
      <ul>
        <li><strong>Proceedings Tab:</strong> Keeps a chronological, timestamped log of spoken remarks and translations as the session unfolds.</li>
        <li><strong>Structured Notes Tab:</strong> Organises the session into readable study notes and summaries once remarks accumulate.</li>
        <li><strong>Search by Speaker or Topic:</strong> Lets any participant filter long lectures by keyword or speaker name without scrolling through the full transcript.</li>
        <li><strong>Copy and Export:</strong> Lecturers and students can copy notes or export the proceedings directly after class for revision or departmental records.</li>
      </ul>
      <h2>Why This Matters for Academic Equity</h2>
      <p>When live captions, translation, and minutes sit inside the classroom itself, students do not need third-party paid tools or separate transcription apps just to keep up. Deaf and hard-of-hearing students, non-native speakers, and learners reviewing complex sciences all get the same clear written record from minute one.</p>
    `.trim(),
  },
  {
    id: "guide-inclusive-accessible-online-classrooms",
    title:
      "How Backpack's Special Needs & Accessibility Suite Supports Neurodivergent and Disabled Learners",
    subtitle:
      "Practical tools built into every screen: dyslexia-friendly fonts, text scaling, reading focus aids, text-to-speech, and automatic exam time accommodations.",
    category: "Study Notes",
    tags: ["Accessibility", "Disability Inclusion", "Exam Accommodations", "Academia"],
    authorName: "Ogochukwu Okoli",
    authorTitle: EDITORIAL_AUTHORS["Ogochukwu Okoli"].role,
    authorBio: EDITORIAL_AUTHORS["Ogochukwu Okoli"].bio,
    publishedAt: "2026-10-09T08:30:00.000Z",
    updatedAt: "2026-12-17T14:30:00.000Z",
    readTime: "5 min read",
    summary:
      "A walkthrough of Backpack's built-in Special Needs & Accessibility Suite, from Lexend and OpenDyslexic typography to saved 1.25x, 1.5x, and 2.0x exam extra-time plans.",
    contentHtml: `
      <p>Most learning platforms treat accessibility as a footnote in a help doc. A student with dyslexia, low vision, visual stress, or motor fatigue is left installing browser extensions that break buttons, clip quiz timers, or fail completely on mobile phones. On Backpack, the Special Needs &amp; Accessibility Suite is built directly into the app and persists across lessons, study materials, and exams.</p>
      <h2>Visual and Typography Controls</h2>
      <p>Learners can open the accessibility panel from anywhere in the platform and adjust the reading surface to match how their eyes process text:</p>
      <ul>
        <li><strong>Dyslexia-Friendly Typography:</strong> Switches interface and reading copy to Lexend or OpenDyslexic to reduce letter confusion and line skipping.</li>
        <li><strong>Text Scaling (100% to 145%):</strong> Magnifies text in clear steps (100%, 115%, 130%, and 145%) without breaking responsive layouts on phones or laptops.</li>
        <li><strong>Custom Line Spacing:</strong> Lets students choose Standard (1.5), Relaxed (1.85), or Loose (2.2) line height to cut down visual crowding in dense passages.</li>
        <li><strong>Reduced Motion and High Contrast:</strong> Disables moving animations, speeds up transitions, and sharpens text-to-background contrast.</li>
      </ul>
      <h2>Eye-Strain Filters, Reading Tools, and Audio Support</h2>
      <p>For students dealing with migraine sensitivity, scotopic stress, or long study sessions, the Eye-Strain Filters tab provides tinted colour overlays that soften screen glare. The Reading &amp; Audio tab pairs focus reading guides with built-in Text-to-Speech (TTS), so visually impaired learners and auditory readers can listen to course content at a comfortable pace without external screen-reading software.</p>
      <h2>Automatic Exam and Health Accommodations</h2>
      <p>In physical exam halls, students approved for extra time often have to chase invigilators before every single paper just to confirm their allocation. In Backpack's Exam &amp; Health Accommodations section, institutions can record approved student accommodations once (such as 1.25x, 1.5x, or 2.0x time multipliers). Whenever that student opens a timed assessment, the extra time is applied automatically in the background, privately and without administrative friction.</p>
    `.trim(),
  },
  {
    id: "guide-school-attendance-truancy-timesheets",
    title:
      "Tracking Campus Gates, Classroom Roll Calls, Truancy Risk, and Teacher Timesheets in One Place",
    subtitle:
      "How schools replace scattered paper registers with unified staff and student attendance records, automated truancy flags, and exportable broadsheets.",
    category: "Campus News",
    tags: [
      "Attendance",
      "School Administration",
      "Truancy Monitoring",
      "Timesheets",
    ],
    authorName: "Ekenedilichukwu Okoli",
    authorTitle: EDITORIAL_AUTHORS["Ekenedilichukwu Okoli"].role,
    authorBio: EDITORIAL_AUTHORS["Ekenedilichukwu Okoli"].bio,
    publishedAt: "2026-12-04T09:30:00.000Z",
    updatedAt: "2026-12-17T14:30:00.000Z",
    readTime: "5 min read",
    summary:
      "How Backpack's School Attendance Management module combines campus gate check-ins, live and physical classroom roll calls, truancy alerts, and verified teacher duty hours.",
    contentHtml: `
      <p>In many schools, attendance data lives in three places that never talk to each other: a gate logbook at the security post, paper class registers sitting in teachers' drawers, and a separate staff sign-in sheet in the principal's office. By the time a school notices a student has missed three weeks of classes, mid-term exams have already passed.</p>
      <h2>Dual Tracking for Both Students and Staff</h2>
      <p>Backpack's School Attendance Management workspace brings physical campus presence and online classroom attendance into one view for administrators and instructors:</p>
      <ul>
        <li><strong>Campus Gate Terminal:</strong> Logs teachers and students checking in and out at the physical campus gate, showing live counts of who is on campus and who is on duty today.</li>
        <li><strong>Classroom Roll Call and Live Logs:</strong> Teachers can take physical class attendance directly inside a session, while online live classes log student attendance automatically as participants join.</li>
        <li><strong>Teacher Duty Timesheets:</strong> Tracks verified working hours for classroom teaching, laboratory supervision, and student consultations, giving school heads an accurate record before running monthly payroll.</li>
      </ul>
      <h2>Catching Truancy Early with Clear Thresholds</h2>
      <p>Rather than waiting until the end of the term to tally missed days, Backpack measures student attendance against an institutional standing threshold (75% by default) and runs automated truancy monitoring. Learners with 10% or more unexcused absence are flagged under persistent absence, and those reaching 50% or more are escalated under severe absence inside the Truancy &amp; Academic Risk Register.</p>
      <h2>Broadsheet Export for Parents and Inspectors</h2>
      <p>Whenever a school needs records for parent meetings, scholarship sponsors, or Ministry inspections, administrators can export the attendance broadsheet in one click. Because gate check-ins, classroom roll calls, and staff timesheets share one system, numbers stay consistent across departments without manual re-typing.</p>
    `.trim(),
  },
  {
    id: "guide-effective-live-classes-low-bandwidth",
    title:
      "Running Reliable Live Classes on Low-Bandwidth Networks Without Dropping Participants",
    subtitle:
      "How Backpack's LiveKit classrooms handle waiting rooms, large cohorts, screen sharing, recording, and background Picture-in-Picture on mobile data.",
    category: "Events & Highlights",
    tags: ["Live Classes", "Online Teaching", "Low Bandwidth", "Instructors"],
    authorName: "Richard Onyekachi",
    authorTitle: EDITORIAL_AUTHORS["Richard Onyekachi"].role,
    authorBio: EDITORIAL_AUTHORS["Richard Onyekachi"].bio,
    publishedAt: "2026-11-05T13:20:00.000Z",
    updatedAt: "2026-12-17T14:30:00.000Z",
    readTime: "5 min read",
    summary:
      "Practical patterns for running stable 80+ student live sessions on variable mobile networks using Backpack's waiting room controls, audio-first teaching, recording, and background Picture-in-Picture.",
    contentHtml: `
      <p>Teaching 80 or more students live when half the class is on mobile data requires different engineering and teaching habits than hosting a small office video call. When bandwidth dips, crisp voice audio, steady screen shares, and reliable session continuity matter far more than keeping dozens of HD webcams turned on.</p>
      <h2>Controlled Entry with Waiting Rooms</h2>
      <p>Every Backpack live class and live event includes host waiting-room controls. As students or invited guests arrive, hosts see waiting participants right above the classroom grid and can accept or decline individuals one by one, or admit the full queue at once with the Accept Everyone button. That keeps uninvited visitors out while letting large classes start on time.</p>
      <h2>Staying Connected While Switching Tabs or Sharing Screens</h2>
      <p>A common frustration in browser-based classrooms is getting disconnected the moment you minimize the tab to check a PDF, answer a message, or share a different window. Backpack keeps live audio and video sessions active in the background using Picture-in-Picture (PiP) support, so lecturers can switch windows while screen sharing and students can check course notes without being kicked out of the call.</p>
      <h2>Practical Habits for Low-Bandwidth Cohorts</h2>
      <ul>
        <li><strong>Lead with Clear Audio and Slides:</strong> Keep participant microphones muted until called on via hand-raise controls, and share clean slides or code editors rather than heavy full-motion video.</li>
        <li><strong>Check Understanding Inside the Room:</strong> Use live chat, quick polls, and Breakout Rooms (for live events) to keep large groups engaged without asking everyone to unmute at once.</li>
        <li><strong>Record for Catch-Up:</strong> Hit Record Event or class recording from the top bar so students hit by power cuts or temporary network drops can replay the session afterward alongside the transcript and slides.</li>
      </ul>
    `.trim(),
  },
  {
    id: "guide-transparent-tuition-collection-direct-settlements",
    title:
      "Itemized Tuition Collection, Direct Subaccount Settlements, and Instructor Payroll on Backpack",
    subtitle:
      "How schools stop chasing bank deposit slips, split fees automatically to departmental accounts, and pay instructors with itemized PDF payslips.",
    category: "Campus News",
    tags: ["School Finance", "Tuition", "Instructor Payroll", "Bursary"],
    authorName: "Ekenedilichukwu Okoli",
    authorTitle: EDITORIAL_AUTHORS["Ekenedilichukwu Okoli"].role,
    authorBio: EDITORIAL_AUTHORS["Ekenedilichukwu Okoli"].bio,
    publishedAt: "2026-10-24T11:00:00.000Z",
    updatedAt: "2026-12-17T14:30:00.000Z",
    readTime: "6 min read",
    summary:
      "How Backpack handles itemized multi-currency tuition, instalment plans, Paystack subaccount split routing, exam-docket clearance holds, and batch instructor payroll with automated payslips.",
    contentHtml: `
      <p>At the start of every term or semester, school bursaries and university finance offices deal with the same two headaches: verifying stacks of bank transfer screenshots from parents and students, and then calculating monthly instructor salaries across separate spreadsheets at the end of the month.</p>
      <h2>Itemized Tuition and Multi-Currency Checkout</h2>
      <p>Instead of posting one lump figure with no explanation, schools on Backpack configure itemized fee schedules covering base tuition, laboratory or studio fees, library and ICT levies, and optional hostel or convocation charges. Checkout runs through Paystack with multi-currency support (NGN, KES, GHS, ZAR, GBP, and USD), and institutions can allow either one-time payment or structured instalment milestones.</p>
      <h2>Direct Subaccount Splits and Automatic Clearance</h2>
      <p>In universities and multi-department institutes, tuition does not all sit in one bank account. Backpack supports direct Paystack subaccount settlements and departmental split routing, sending central tuition, faculty dues, and hostel charges straight to their designated institutional accounts. For higher education institutions, fee status also ties cleanly into exam-docket clearance holds, so cleared students can print verifiable dockets right away without lining up at the bursary.</p>
      <h2>Batch Instructor Payroll with Automated Payslips</h2>
      <p>Paying staff is handled inside the same finance suite through Backpack's Instructor Payroll tool:</p>
      <ul>
        <li><strong>One-Batch Runs:</strong> Choose the pay period, currency, and payment method, review which instructors have verified payout accounts ready, and settle selected staff in one batch.</li>
        <li><strong>Saved Pay Groups:</strong> Group instructors by faculty, department, or contract tier so monthly runs take minutes instead of hours.</li>
        <li><strong>Salary Breakdowns and PDF Payslips:</strong> Configure itemized salary breakdowns per instructor, generate automated PDF payslips, and keep a searchable history of every completed disbursement.</li>
      </ul>
    `.trim(),
  },
  {
    id: "guide-university-gpa-cgpa-credit-load-planning",
    title:
      "Higher Education on Backpack: Configurable Grading Scales, Credit Loads, and Senate Broadsheets",
    subtitle:
      "How universities, polytechnics, and colleges configure faculties, departments, 5.0 or 4.0 GPA rules, carryovers, and QR-verifiable transcripts.",
    category: "Study Notes",
    tags: ["Higher Education", "GPA & CGPA", "Senate Broadsheets", "Course Registration"],
    authorName: "Ogochukwu Okoli",
    authorTitle: EDITORIAL_AUTHORS["Ogochukwu Okoli"].role,
    authorBio: EDITORIAL_AUTHORS["Ogochukwu Okoli"].bio,
    publishedAt: "2026-09-28T10:15:00.000Z",
    updatedAt: "2026-12-17T14:30:00.000Z",
    readTime: "6 min read",
    summary:
      "A practical look at Backpack's Higher Education Portal: country-aware academic presets, custom hierarchy labels, weighted GPA/CGPA scales, Adviser and HOD approvals, and QR-verifiable academic credentials.",
    contentHtml: `
      <p>Universities, polytechnics, and colleges of education do not all follow one naming template. One campus runs Faculties, Departments, 100-500 Levels, and two Semesters on a 5.0 GPA scale; another runs Schools, Programmes, Trimesters or Quarters, and UK Honours or ECTS grading. Hard-coding a single national structure breaks down the moment an institution expands or enrols cross-border cohorts.</p>
      <h2>Country-Aware Presets and Custom Academic Labels</h2>
      <p>In Backpack's Higher Education setup, institutions pick a country-aware preset and rename academic hierarchy labels to match their real senate terminology (Faculties or Schools, Departments, Programmes, Levels, and Semesters, Trimesters, or Quarters). Grading scales are equally configurable: 5.0 GPA, 4.0 GPA, UK Honours percentage bands, ECTS, or a custom institutional scale.</p>
      <h2>Course Registration with Credit Caps and Carryover Checks</h2>
      <p>Every semester, credit-unit math and prerequisite rules catch first-year and returning students off guard. Under a 5.0 scale (A = 5 down to F = 0), a 4-unit core course contributes twice as many quality points as a 2-unit elective. Backpack enforces each department's minimum and maximum credit-load caps during course registration, checks prerequisites, flags compulsory carryover courses first, and routes forms to the Course Adviser and Head of Department (HOD) for sign-off.</p>
      <h2>From Score Entry to Senate Broadsheets and QR Credentials</h2>
      <ul>
        <li><strong>Multi-Stage Result Review:</strong> Lecturers enter or sync continuous assessment and exam scores, which flow through HOD review, Faculty Board vetting, and Senate approval.</li>
        <li><strong>Departmental Senate Broadsheets:</strong> Export clean, formatted broadsheets in PDF, Excel, or CSV without rebuilding pivot tables by hand.</li>
        <li><strong>QR-Verifiable Documents:</strong> Issue official Course Forms, Exam Dockets (linked to bursary clearance), Official Transcripts, and Degree Certificates with scannable QR verification codes.</li>
      </ul>
    `.trim(),
  },
  {
    id: "guide-digital-broadsheets-continuous-assessment",
    title:
      "Running Basic Education Classes, Continuous Assessment, and Report Cards Without Spreadsheet Chaos",
    subtitle:
      "How primary and secondary schools set up classes, arms, subject tracks, approval gates, and verifiable term report cards on Backpack.",
    category: "Research",
    tags: [
      "Basic Education",
      "Continuous Assessment",
      "Report Cards",
      "School Administration",
    ],
    authorName: "Ekenedilichukwu Okoli",
    authorTitle: EDITORIAL_AUTHORS["Ekenedilichukwu Okoli"].role,
    authorBio: EDITORIAL_AUTHORS["Ekenedilichukwu Okoli"].bio,
    publishedAt: "2026-09-14T09:00:00.000Z",
    updatedAt: "2026-12-17T14:30:00.000Z",
    readTime: "6 min read",
    summary:
      "How primary and secondary schools configure classes, arms, compulsory vs elective subject tracks, CA/exam weights, role-based approvals, and verifiable report cards on Backpack.",
    contentHtml: `
      <p>Every term, secondary schools spend the final two weeks before vacation copying Continuous Assessment (CA) marks from paper registers into master broadsheets and handwritten report booklets. One mistyped digit or an elective counted as a zero can distort a student's class position and trigger days of parent queries.</p>
      <h2>Structured Setup for Primary and Secondary Schools</h2>
      <p>Backpack separates Basic Education from Higher Education so principals and exam officers only see workflows built for schools. Institutions choose a regional curriculum preset (such as Nigeria NERDC, UK, US, Ghana, Kenya, or South Africa), organise Classes, Arms, and Terms, and tag every subject as either Compulsory or Elective/Track-based. When a Senior Secondary student in the Science arm does not take Literature or Commerce, Backpack records it as N/A and excludes it from the average divisor.</p>
      <h2>Role-Based Grading and Approval Workflow</h2>
      <p>Instead of dumping every teacher into one shared spreadsheet, Backpack separates grading into three clear stages:</p>
      <ul>
        <li><strong>Subject Teacher Entry:</strong> Subject teachers record CA1, CA2, and Examination marks under the school's configured weights, or upload scores in bulk via CSV after offline marking.</li>
        <li><strong>Class / Form Teacher Compilation:</strong> Form teachers review the full class-arm broadsheet, record affective and psychomotor ratings (such as punctuality, neatness, and leadership), and enter term remarks.</li>
        <li><strong>Principal Approval and Publication:</strong> School leadership checks class summaries, approves final results, and publishes QR-verifiable report cards that parents and receiving schools can authenticate immediately.</li>
      </ul>
      <h2>Transparent End-of-Session Promotions</h2>
      <p>At the end of Third Term, promotion reviews apply the school's compulsory pass criteria (such as English Language and Mathematics) and minimum cumulative average rules, while allowing documented administrative decisions (Promoted, Administratively Promoted, or Repeated) and preserving full historical session records.</p>
    `.trim(),
  },
  {
    id: "guide-community-events-discussions-journal",
    title:
      "Building Active Learning Communities with Live Events, Discussion Channels, and Backpack Journal",
    subtitle:
      "How schools and instructors keep learners connected beyond lecture hours through public events, attendee reviews, code-friendly discussions, and moderated publishing.",
    category: "Campus News",
    tags: [
      "Community Building",
      "Live Events",
      "Discussions",
      "Backpack Journal",
    ],
    authorName: "Ekenedilichukwu Okoli",
    authorTitle: EDITORIAL_AUTHORS["Ekenedilichukwu Okoli"].role,
    authorBio: EDITORIAL_AUTHORS["Ekenedilichukwu Okoli"].bio,
    publishedAt: "2026-11-19T12:00:00.000Z",
    updatedAt: "2026-12-17T14:30:00.000Z",
    readTime: "5 min read",
    summary:
      "How Backpack supports healthy academic communities with public and private Live Events, star ratings and abuse reporting, channel-based course discussions, Lunch Break games, and Backpack Journal.",
    contentHtml: `
      <p>Good schools are more than file folders and exam timers. Students stay motivated when they can ask questions between lectures, attend guest talks outside their own department, and read clear updates from their institution without getting buried in noisy group chats.</p>
      <h2>Public and Private Live Events with Real Accountability</h2>
      <p>Schools, faculties, and instructors can host open workshops, career talks, or invitation-only seminars through Backpack Events. Hosts manage waiting rooms, invite guest speakers, and split large crowds into Breakout Rooms when needed. After a session, attendees can leave star ratings and written reviews on the event page, while built-in abuse reporting gives community members a direct way to flag misconduct for administrative review.</p>
      <h2>Course Discussion Channels Built for Technical and Academic Work</h2>
      <p>Inside each course, channel-based discussions keep topic threads organized instead of letting assignments disappear under off-topic messages. Instructors and students can post formatted snippets with syntax-highlighted code blocks, run quick in-channel polls, and answer peer questions where everyone in the cohort can search them later. Parents and guardians stay in the loop through dedicated alert notifications, and students can unwind between study sessions with Backpack's built-in Lunch Break brain games.</p>
      <h2>Publishing Institutional Knowledge on Backpack Journal</h2>
      <p>Backpack Journal gives schools, instructors, and students a structured publishing space for research notes, campus announcements, and study guides:</p>
      <ul>
        <li><strong>Rich Formatting and Attachments:</strong> Compose articles with headings, lists, cover visuals, embedded videos, slideshows, and downloadable PDF or document attachments.</li>
        <li><strong>Audience Visibility Controls:</strong> Publish publicly to the wider web, limit posts to signed-in members, restrict updates to your own organization, or share with selected peers.</li>
        <li><strong>Editorial Review:</strong> Public submissions go through moderation so campus feeds stay useful, accurate, and free of spam.</li>
      </ul>
    `.trim(),
  },
];

export const INITIAL_EDITORIAL_BLOG_POSTS: BlogPost[] =
  CURATED_EDITORIAL_ARTICLES.map((article, idx) => ({
    id: article.id,
    postKind: "organization",
    isFeatured: idx === 0,
    title: article.title,
    subtitle: article.subtitle,
    coverImage: article.coverImage || undefined,
    content: article.contentHtml,
    category: article.category,
    tags: article.tags,
    authorId: EDITORIAL_AUTHORS[article.authorName]?.id || "backpack_editorial",
    authorName: article.authorName,
    authorRole: "instructor",
    orgId: "backpack_editorial",
    orgName: "Backpack Editorial Desk",
    mediaLayout: "none",
    media: [],
    visibility: "public",
    allowedUserIds: [],
    excludedUserIds: [],
    likes: [],
    comments: [],
    sharesCount: 0,
    approvalStatus: "approved",
    approvedAt: article.publishedAt,
    approvedBy: "Backpack Editorial Board",
    createdAt: article.publishedAt,
    updatedAt: article.updatedAt,
  }));
