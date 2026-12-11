export type FeatureAccent = "blue" | "emerald" | "amber" | "cyan" | "indigo";

export type FeatureIconKey =
  | "book-open"
  | "credit-card"
  | "video"
  | "radio"
  | "clipboard-check"
  | "user-check"
  | "banknote"
  | "message-square"
  | "award"
  | "newspaper"
  | "accessibility"
  | "building"
  | "bell"
  | "gamepad";

export interface FeatureFunctionalityGroup {
  title: string;
  description: string;
  items: string[];
}

export interface FeatureWorkflowStep {
  title: string;
  description: string;
}

export interface FeatureRoleCapability {
  role: "Institutions" | "Instructors" | "Students" | "Super Admins";
  summary: string;
}

export interface BackpackFeatureGuide {
  slug: string;
  number: string;
  title: string;
  category: string;
  shortDescription: string;
  fullOverview: string;
  accent: FeatureAccent;
  icon: FeatureIconKey;
  availableTo: Array<"Institutions" | "Instructors" | "Students" | "Super Admins">;
  appRoute: string;
  appRouteLabel: string;
  functionalities: FeatureFunctionalityGroup[];
  workflowSteps: FeatureWorkflowStep[];
  roleCapabilities: FeatureRoleCapability[];
}

export const BACKPACK_FEATURES_GUIDE: BackpackFeatureGuide[] = [
  {
    slug: "course-management",
    number: "01",
    title: "Courses & Curriculum Workspace",
    category: "Academic Delivery",
    shortDescription:
      "Create, structure, publish, and deliver modular courses with downloadable materials, student preview mode, and cohort reviews.",
    fullOverview:
      "Backpack provides a structured course workspace where institutions and instructors design full academic programs, organize lessons into modules, distribute study materials, and manage active cohorts from enrollment through completion.",
    accent: "blue",
    icon: "book-open",
    availableTo: ["Institutions", "Instructors", "Students"],
    appRoute: "/explore",
    appRouteLabel: "Explore Course Catalog",
    functionalities: [
      {
        title: "Course Authoring & Publishing",
        description:
          "Build complete course listings with institutional branding, tuition settings, and structured metadata.",
        items: [
          "Create and publish courses with titles, categories, thumbnails, schedules, and qualification titles.",
          "Edit live course details, pricing, syllabus metadata, and visibility at any time.",
          "Assign course instructors and link courses directly to an institutional workspace.",
          "Submit courses through platform approval workflows before public catalog listing.",
        ],
      },
      {
        title: "Modular Lessons & Study Materials",
        description:
          "Organize course content cleanly so learners always know what to study next.",
        items: [
          "Build sequential course modules and track lesson completion progress per student.",
          "Upload, update, and remove lecture notes, slides, PDFs, media files, and external links.",
          "Share public course preview links for prospective students to inspect curriculum details.",
        ],
      },
      {
        title: "Student View & Cohort Experience",
        description:
          "Ensure classroom clarity for both learners and faculty.",
        items: [
          "Switch into Preview as Student mode to verify exactly how modules, tabs, and materials render for learners.",
          "Centralized My Courses workspace showing active enrollments, progress bars, and quick classroom entry.",
          "Collect verified student ratings and course reviews directly inside the course workspace.",
        ],
      },
    ],
    workflowSteps: [
      {
        title: "Publish a Course",
        description:
          "Open Upload Course from your dashboard to define the syllabus overview, tuition model, and institutional affiliation.",
      },
      {
        title: "Organize Modules & Materials",
        description:
          "Add structured modules and attach downloadable handouts, decks, and reference links inside the Course Details workspace.",
      },
      {
        title: "Preview & Launch",
        description:
          "Toggle Student Preview to verify the learner journey, then open admissions and invite or approve enrolled students.",
      },
    ],
    roleCapabilities: [
      {
        role: "Institutions",
        summary:
          "Create institutional courses, assign faculty instructors, configure tuition and admission sessions, and oversee cohort analytics.",
      },
      {
        role: "Instructors",
        summary:
          "Author and edit assigned courses, manage modules and learning materials, preview the student view, and guide active cohorts.",
      },
      {
        role: "Students",
        summary:
          "Discover courses in the catalog, inspect public curriculum outlines, track lesson progress in My Courses, and submit course reviews.",
      },
    ],
  },
  {
    slug: "admissions-payments",
    number: "02",
    title: "Admissions, Enrollment & Tuition Payouts",
    category: "Enrollment & Finance",
    shortDescription:
      "Manage admission windows, applicant reviews, member invites, multi-currency Paystack tuition checkout, installments, donations, and direct bank payouts.",
    fullOverview:
      "Handle the complete enrollment and tuition lifecycle in one workflow—from timed admission sessions and application screening to direct institutional bank settlements through Paystack subaccounts.",
    accent: "emerald",
    icon: "credit-card",
    availableTo: ["Institutions", "Instructors", "Students"],
    appRoute: "/onboard",
    appRouteLabel: "Set Up Institution",
    functionalities: [
      {
        title: "Admission Sessions & Access Gates",
        description:
          "Control exactly when and how learners can apply or join each course.",
        items: [
          "Open or close course admissions on demand and manage named admission sessions with capacity and intake rules.",
          "Accept formal student enrollment requests with supporting applicant information.",
          "Review, approve, or decline applications from the dashboard and allow reapplication when appropriate.",
          "Send direct member invitations to onboard pre-approved students or instructors straight into specific courses.",
        ],
      },
      {
        title: "Multi-Currency Paystack Checkout & Installments",
        description:
          "Collect tuition cleanly across regional African currencies with flexible payment structures.",
        items: [
          "Support tuition payments in regional currencies (NGN, GHS, KES, ZAR, USD) via verified Paystack checkout.",
          "Configure upfront single tuition payments or structured installment milestone splits.",
          "Accept optional course donations and non-profit tuition support through dedicated donation modals.",
          "Display clear checkout disclosures and automated payment reference verification.",
        ],
      },
      {
        title: "Direct Subaccount Bank Settlements",
        description:
          "Route tuition revenue directly to institutional bank accounts without manual reconciliation.",
        items: [
          "Onboard institutional bank accounts via Paystack Subaccount setup in Settings.",
          "Inspect transparent provider revenue breakdowns before payout.",
          "Upgrade institutional workspace plans via the plan upgrade modal as cohorts scale.",
        ],
      },
    ],
    workflowSteps: [
      {
        title: "Connect Payout Subaccount",
        description:
          "Link your institutional bank account in Settings so approved tuition payments settle directly to your academy.",
      },
      {
        title: "Open an Admission Session",
        description:
          "Configure intake status, tuition pricing, and upfront or installment payment options on each course.",
      },
      {
        title: "Approve & Enroll Students",
        description:
          "Review incoming enrollment applications, approve qualified learners, and grant automatic classroom entry upon payment verification.",
      },
    ],
    roleCapabilities: [
      {
        role: "Institutions",
        summary:
          "Configure Paystack subaccounts, manage admission windows, approve or reject applicants, invite members, and manage plan tiers.",
      },
      {
        role: "Instructors",
        summary:
          "Review applicants on assigned courses, monitor enrollment lists, and onboard invited students into classroom cohorts.",
      },
      {
        role: "Students",
        summary:
          "Apply to open courses, accept institutional invitations, pay upfront or installment tuition securely, and cancel or reapply when needed.",
      },
    ],
  },
  {
    slug: "live-classes",
    number: "03",
    title: "Course Timetables & Live HD Classes",
    category: "Real-Time Teaching",
    shortDescription:
      "Schedule course timetables with start/end times and hours-and-minutes duration, send universal reminders, and host live video classrooms with captions, translation, screen share, and structured notes.",
    fullOverview:
      "Live Classes power synchronous course instruction. Instructors and institutions schedule timetable slots that appear universally to every member of the course, trigger real-time alerts, and launch interactive video classrooms with strict schedule timing and built-in accessibility tools.",
    accent: "blue",
    icon: "video",
    availableTo: ["Institutions", "Instructors", "Students"],
    appRoute: "/my-courses",
    appRouteLabel: "Go to My Courses",
    functionalities: [
      {
        title: "Universal Course Timetables & Automated Reminders",
        description:
          "Keep every enrolled student, instructor, and academy admin aligned on class times.",
        items: [
          "Schedule sessions with date, synchronized start time, end time, and hours-and-minutes duration.",
          "Timetables added by an instructor or organization reflect universally to all users on the course.",
          "Deliver real-time notifications when sessions are scheduled, automated reminder alerts before class starts, and incoming live class call prompts.",
          "Enforce strict end-time expiration so live class access closes once the scheduled duration passes.",
        ],
      },
      {
        title: "Interactive Live Video Classroom & Screen Sharing",
        description:
          "Run reliable HD classes across desktop and mobile browsers.",
        items: [
          "Built on LiveKit real-time rooms with automatic WebRTC peer fallback when needed.",
          "Generate short speaker and attendee join links (/g/ and /j/) alongside in-course classroom launch.",
          "Cross-device screen sharing with automatic fallback to streaming local files (images, videos, PDFs, slides) directly onto the shared stage on restricted mobile browsers.",
          "Live participant management, host controls, 1-minute scheduled-end countdown warning, and automatic termination at end time.",
        ],
      },
      {
        title: "Captions, Live Speech Translator, Recording & Structured Notes",
        description:
          "Make every lecture accessible, multilingual, and reviewable.",
        items: [
          "Real-time multi-language speech recognition captions and transcript capture with automatic language detection and cross-language translation.",
          "Convert long live-class transcripts into clean, structured study notes.",
          "Integrated Live Speech Translator inside the call with voice-cloned translated audio playback.",
          "In-browser live class recording and automatic attendance logging for participants who join.",
        ],
      },
    ],
    workflowSteps: [
      {
        title: "Add a Timetable Slot",
        description:
          "Inside a course's Schedule tab, set the session title, date, start time, end time, and duration in hours and minutes.",
      },
      {
        title: "Notify & Launch Live Class",
        description:
          "All enrolled users receive timetable updates and pre-class reminders; the host starts the live class when the window opens.",
      },
      {
        title: "Teach, Record & Wrap Up",
        description:
          "Share your screen or slides, enable captions or Live Speech Translator, capture attendance automatically, and finish cleanly with the 1-minute warning timer.",
      },
    ],
    roleCapabilities: [
      {
        role: "Institutions",
        summary:
          "Schedule and manage course timetables across academy courses, launch or supervise live classes, and review attendance logs.",
      },
      {
        role: "Instructors",
        summary:
          "Create course timetable slots, host live classes, manage speakers and participants, share screens or documents, record sessions, and generate structured notes.",
      },
      {
        role: "Students",
        summary:
          "View universal course timetables, receive real-time and pre-class reminders, join live classes with one click, and use captions, translation, and transcript notes.",
      },
    ],
  },
  {
    slug: "live-events",
    number: "04",
    title: "Live Events & Public/Private Broadcasts",
    category: "Community & Webinars",
    shortDescription:
      "Host standalone public or private webinars, workshops, seminars, and weekly recurring live events with registrations, invite links, and timed live rooms.",
    fullOverview:
      "Distinct from course live classes, Backpack Events lets institutions, instructors, and organizers host standalone public or private live sessions, in-person gatherings, and hybrid events with dedicated event pages, registration windows, and automated schedule enforcement.",
    accent: "indigo",
    icon: "radio",
    availableTo: ["Institutions", "Instructors", "Students"],
    appRoute: "/events",
    appRouteLabel: "Browse Live Events",
    functionalities: [
      {
        title: "Flexible Event Formats & Scheduling",
        description:
          "Support one-off webinars, recurring weekly series, and multi-format programs.",
        items: [
          "Create Public or Private events with Fixed Date, Continuous Weekly, or Anytime schedules.",
          "Configure exact start times, end times, and hours-and-minutes event duration.",
          "Weekly recurring events automatically close when a session ends and reopen 30 minutes prior to the next scheduled occurrence.",
          "Configure optional registration windows, event descriptions, cover banners, and dedicated shareable event detail pages.",
        ],
      },
      {
        title: "Private Invitations, Speakers & Registrations",
        description:
          "Control access cleanly for invite-only workshops and public conferences.",
        items: [
          "Generate dedicated speaker invite links and private attendee invite links from the Private Event Invite Panel.",
          "Track attendee RSVPs, registration status, and attendance counts on each event page.",
          "Automated event reminders delivered ahead of start time to registered participants and organizers.",
        ],
      },
      {
        title: "Timed Event Live Rooms",
        description:
          "Deliver reliable live broadcasts with clear lifecycle handling.",
        items: [
          "Launch interactive live event rooms with camera, mic, screen/file sharing, captions, and Live Speech Translator.",
          "Show a 1-minute earlier warning banner before automatically ending the live event once its scheduled duration is reached.",
          "When the host ends the live event for everyone, participants remain on the Call Ended screen with a 1-minute countdown before returning automatically to the Event Details page.",
        ],
      },
    ],
    workflowSteps: [
      {
        title: "Create Your Event",
        description:
          "Open Events and choose Public or Private visibility, schedule type (fixed, weekly, or anytime), start/end times, and duration.",
      },
      {
        title: "Share Registration or Invite Links",
        description:
          "Publish public events for open RSVP or send private speaker and participant invite links directly from the event details page.",
      },
      {
        title: "Go Live on Schedule",
        description:
          "Start the live event room during its active window; access automatically expires at end time and reopens next week for recurring series.",
      },
    ],
    roleCapabilities: [
      {
        role: "Institutions",
        summary:
          "Host branded open days, summits, workshops, and private briefings with full organizer controls and attendee tracking.",
      },
      {
        role: "Instructors",
        summary:
          "Organize guest lectures, office-hour series, or public masterclasses and invite co-speakers via secure links.",
      },
      {
        role: "Students",
        summary:
          "Discover upcoming public events, register with one click, join private events via invite links, and receive automated reminders.",
      },
    ],
  },
  {
    slug: "assessments-proctoring",
    number: "05",
    title: "Assessments, Proctoring & Academic Transcripts",
    category: "Evaluation & Integrity",
    shortDescription:
      "Build quizzes, assignments, and timed exams with webcam/screen proctoring, malpractice monitoring, rubric grading, accommodation multipliers, and student transcripts.",
    fullOverview:
      "Evaluate learner mastery with full academic integrity. Instructors build custom assessments with rich question types, run proctored timed exams that respect student accommodation plans, grade submissions, and generate consolidated student transcripts.",
    accent: "amber",
    icon: "clipboard-check",
    availableTo: ["Institutions", "Instructors", "Students"],
    appRoute: "/dashboard",
    appRouteLabel: "Open Dashboard",
    functionalities: [
      {
        title: "Assessment & Question Builder",
        description:
          "Author structured tests, quizzes, and coursework directly inside each course.",
        items: [
          "Create timed exams, quizzes, and assignments using the visual question builder.",
          "Preview assessments exactly as students will see them before publishing.",
          "Manage active, upcoming, and completed assessments from the course Assessments overview.",
        ],
      },
      {
        title: "Proctoring & Anti-Malpractice Monitoring",
        description:
          "Protect exam fairness while supporting student accessibility needs.",
        items: [
          "Webcam, microphone, and screen capture verification during proctored exam sessions.",
          "Automatic malpractice detection logging tab switches and window focus loss with timestamps.",
          "Automatic application of each student's approved exam time multiplier (e.g., 1.25x, 1.5x, 2x) from their accessibility accommodation plan.",
        ],
      },
      {
        title: "Grading & Student Transcripts",
        description:
          "Deliver clear, traceable performance records.",
        items: [
          "Review student submissions, apply scores and instructor feedback, and publish grades.",
          "Consolidated Student Transcript view summarizing scores across course assessments.",
          "Gradebook alerts and performance updates available to learners and linked guardians.",
        ],
      },
    ],
    workflowSteps: [
      {
        title: "Build & Preview Assessment",
        description:
          "Add questions, point weights, time limits, and proctoring rules inside a course's Assessments tab.",
      },
      {
        title: "Students Complete Timed Session",
        description:
          "Learners take the assessment under live timer and optional proctoring, with accessibility time multipliers automatically applied.",
      },
      {
        title: "Grade & Publish Transcript",
        description:
          "Score submissions, post written feedback, and update each learner's course transcript in real time.",
      },
    ],
    roleCapabilities: [
      {
        role: "Institutions",
        summary:
          "Oversee institutional assessment standards, review cohort score metrics, and monitor academic integrity across courses.",
      },
      {
        role: "Instructors",
        summary:
          "Create and preview assessments, enable proctoring, grade student submissions, view accommodation plans, and issue feedback.",
      },
      {
        role: "Students",
        summary:
          "Complete quizzes, assignments, and proctored exams with personal accessibility accommodations, and review graded transcripts.",
      },
    ],
  },
  {
    slug: "attendance-gate",
    number: "06",
    title: "Attendance, Campus Gate & Faculty Duty",
    category: "Operations & Telemetry",
    shortDescription:
      "Track physical campus gate clock-ins/outs, classroom roll calls, automated live-class attendance, offline rosters, CSV imports, faculty duty logs, and truancy.",
    fullOverview:
      "Unify online and physical attendance tracking in one operational console. Schools manage campus gate terminals for both registered and offline members, record class roll calls, monitor instructor duty logs, and spot truancy patterns early.",
    accent: "cyan",
    icon: "user-check",
    availableTo: ["Institutions", "Instructors", "Students"],
    appRoute: "/attendance",
    appRouteLabel: "Open Attendance Hub",
    functionalities: [
      {
        title: "Campus Gate Terminal (Online & Offline Members)",
        description:
          "Log daily arrivals and departures for physical campuses in real time.",
        items: [
          "Live clock-in and clock-out terminal with real-time clock, date filters, role filters (teacher/student), and status filters.",
          "Register offline school members individually or in bulk via CSV/spreadsheet import.",
          "Download sample CSV templates and import entire student or staff rosters in seconds.",
        ],
      },
      {
        title: "Classroom Roll Call & Automated Live Class Logs",
        description:
          "Capture attendance seamlessly across both in-person and virtual lectures.",
        items: [
          "Conduct manual course roll calls with Present, Late, Absent, or Excused markers via the Roll Call modal.",
          "Automatically log student attendance when learners join live video classrooms.",
          "Filter attendance history by course, session date, and mode (online vs. physical).",
        ],
      },
      {
        title: "Faculty Duty Logs & Truancy Oversight",
        description:
          "Give school leadership visibility into both student engagement and staff attendance.",
        items: [
          "Instructors submit daily duty check-ins and session logs through the Teacher Duty modal.",
          "Dedicated Truancy tab flagging repeated absences so institutions can intervene promptly.",
          "Optional parent/guardian attendance alerts configured in student settings.",
        ],
      },
    ],
    workflowSteps: [
      {
        title: "Set Up Rosters or Import CSV",
        description:
          "Sync enrolled online students automatically and optionally upload offline campus students and staff using the CSV importer.",
      },
      {
        title: "Record Daily Attendance",
        description:
          "Use the Campus Gate Terminal for arrivals/departures, run in-course Roll Calls, or let Live Classes capture attendance automatically.",
      },
      {
        title: "Monitor Duty & Truancy",
        description:
          "Review Faculty duty records and check the Truancy tab to spot attendance drops across cohorts.",
      },
    ],
    roleCapabilities: [
      {
        role: "Institutions",
        summary:
          "Operate the Campus Gate Terminal, manage offline rosters, oversee student and faculty attendance, and monitor truancy reports.",
      },
      {
        role: "Instructors",
        summary:
          "Take course roll calls, review automated live-class attendance logs, and submit faculty duty check-ins.",
      },
      {
        role: "Students",
        summary:
          "View personal attendance records across courses and live sessions, and keep linked guardians informed.",
      },
    ],
  },
  {
    slug: "payroll-disbursements",
    number: "07",
    title: "Staff Payroll, Split Groups & Payslips",
    category: "Institutional Finance",
    shortDescription:
      "Disburse instructor salaries individually, in batches, or via Paystack split groups across multiple currencies with itemized allowances, deductions, and PDF payslips.",
    fullOverview:
      "Eliminate manual salary spreadsheets. Institutions configure itemized instructor compensation packages, execute verified Paystack disbursements individually or in bulk split groups, and automatically issue downloadable PDF payslips.",
    accent: "emerald",
    icon: "banknote",
    availableTo: ["Institutions", "Instructors"],
    appRoute: "/payroll",
    appRouteLabel: "Open Payroll Portal",
    functionalities: [
      {
        title: "Individual, Batch & Split-Group Disbursements",
        description:
          "Pay one instructor or an entire department in a single verified checkout.",
        items: [
          "Execute individual payouts, ad-hoc multi-staff batch splits, or reusable Paystack Split Groups.",
          "Support five payroll currencies: NGN, GHS, KES, ZAR, and USD.",
          "Verify every payout transaction reference against Paystack with transparent fee breakdowns.",
        ],
      },
      {
        title: "Itemized Salary Breakdowns",
        description:
          "Document exact earnings and statutory deductions transparently.",
        items: [
          "Configure basic salary plus custom or preset allowances (Housing, Transport, Teaching Bonus, Exam Supervision).",
          "Apply custom or preset deductions (PAYE Income Tax, Pension Contribution, Health Insurance, Loan Repayment).",
          "Automatically calculate gross pay, total deductions, net salary, and grand disbursement total.",
        ],
      },
      {
        title: "Automated PDF Payslips & Disbursement History",
        description:
          "Give both administrators and instructors auditable payroll documentation.",
        items: [
          "Issue official itemized payslips automatically upon verified payroll completion.",
          "Download crisp PDF payslips with payout references, bank details, and salary breakdown lines.",
          "Maintain searchable disbursement history for institutional accounting.",
        ],
      },
    ],
    workflowSteps: [
      {
        title: "Verify Instructor Bank Subaccounts",
        description:
          "Instructors connect their bank payout details in Settings so they appear ready for payout in the institutional Payroll roster.",
      },
      {
        title: "Configure Breakdown or Split Group",
        description:
          "Set basic salary, allowances, and deductions for each staff member, and optionally group faculty into reusable Split Groups.",
      },
      {
        title: "Run Payroll & Issue PDF Payslips",
        description:
          "Complete verified Paystack settlement and automatically generate downloadable PDF payslips for every paid instructor.",
      },
    ],
    roleCapabilities: [
      {
        role: "Institutions",
        summary:
          "Manage instructor salary breakdowns, create split groups, disburse single or batch payroll via Paystack, and audit payout records.",
      },
      {
        role: "Instructors",
        summary:
          "Link a verified bank subaccount in Settings, receive direct salary disbursements, and view or download official PDF payslips.",
      },
    ],
  },
  {
    slug: "course-discussions",
    number: "08",
    title: "Course Discussions, Polls & Code Channels",
    category: "Collaboration",
    shortDescription:
      "Collaborate in multi-channel course discussion spaces featuring rich messages, syntax-highlighted code blocks, file attachments, interactive polls, and activity trends.",
    fullOverview:
      "Every course includes an interactive community space organized by channels so students and instructors can ask questions, share formatted code snippets, run live polls, and keep cohort discussions structured between live classes.",
    accent: "blue",
    icon: "message-square",
    availableTo: ["Institutions", "Instructors", "Students"],
    appRoute: "/my-courses",
    appRouteLabel: "Open Course Discussions",
    functionalities: [
      {
        title: "Channel-Based Cohort Messaging",
        description:
          "Keep announcements, Q&A, and project conversations neatly separated.",
        items: [
          "Navigate topic-focused course channels via the collapsible Channel Sidebar.",
          "Inspect channel details, member context, and pinned notes in the Channel Info Panel.",
          "Visualize recent channel engagement with built-in activity sparklines.",
        ],
      },
      {
        title: "Rich Composer, Code Highlighting & Polls",
        description:
          "Communicate technical and academic concepts clearly.",
        items: [
          "Send formatted posts with file/media attachments via the message composer.",
          "Embed syntax-highlighted code blocks with copy-ready formatting for programming and STEM classes.",
          "Create and vote in interactive inline polls directly inside discussion threads.",
        ],
      },
    ],
    workflowSteps: [
      {
        title: "Select a Course Channel",
        description:
          "Open the Discussions tab inside any enrolled course and pick a channel from the sidebar.",
      },
      {
        title: "Post Messages, Code, or Polls",
        description:
          "Write questions, drop syntax-highlighted code blocks, attach files, or launch a quick cohort poll.",
      },
      {
        title: "Collaborate in Real Time",
        description:
          "Peers and instructors reply directly in the feed while activity sparklines highlight active topics.",
      },
    ],
    roleCapabilities: [
      {
        role: "Institutions",
        summary:
          "Monitor cohort engagement across academy course channels and share institutional updates.",
      },
      {
        role: "Instructors",
        summary:
          "Facilitate Q&A, post code examples and study prompts, run cohort polls, and moderate course channels.",
      },
      {
        role: "Students",
        summary:
          "Ask questions, share code snippets or attachments, vote on polls, and collaborate with classmates.",
      },
    ],
  },
  {
    slug: "certificates",
    number: "09",
    title: "Customizable & Verifiable Course Certificates",
    category: "Credentials",
    shortDescription:
      "Design branded institutional completion certificates with custom templates, typography, logos, and grade levels, then export crisp PDF or image credentials.",
    fullOverview:
      "Reward student achievement with professional digital credentials. Institutions and instructors customize certificate templates per course, and qualifying students preview and download high-resolution PDF or image certificates directly from their course workspace.",
    accent: "amber",
    icon: "award",
    availableTo: ["Institutions", "Instructors", "Students"],
    appRoute: "/my-courses",
    appRouteLabel: "View My Courses",
    functionalities: [
      {
        title: "Visual Certificate Designer",
        description:
          "Tailor each course's certificate to reflect your institution's official identity.",
        items: [
          "Enable or disable certificates per course and customize qualification titles and body text.",
          "Select layout styles, accent palettes, typography presets, institutional logos, and grade level labels.",
          "Responsive live preview scaled automatically to match the final 800×565 credential layout.",
        ],
      },
      {
        title: "High-Resolution Student Export",
        description:
          "Deliver ready-to-share digital certificates without external design tools.",
        items: [
          "Automatically personalize certificates with the learner's full name, course title, and organization name.",
          "Export completed certificates as crisp PDF documents or high-resolution image files.",
          "Store and manage additional certificates, CVs, and transcripts in the user Settings document vault.",
        ],
      },
    ],
    workflowSteps: [
      {
        title: "Enable & Customize Template",
        description:
          "Open the Certificate tab in a course, enable issuance, and configure your branding, layout, colors, and qualification wording.",
      },
      {
        title: "Track Completion Progress",
        description:
          "Learners work through course modules and assessments until they meet the completion threshold.",
      },
      {
        title: "Preview & Download Credential",
        description:
          "Qualifying students preview their personalized certificate and download it as a PDF or image.",
      },
    ],
    roleCapabilities: [
      {
        role: "Institutions",
        summary:
          "Define institutional branding, accreditation titles, and certificate standards across all academy programs.",
      },
      {
        role: "Instructors",
        summary:
          "Configure and preview course-specific certificate designs, custom text, and grade level displays.",
      },
      {
        role: "Students",
        summary:
          "Unlock personalized certificates upon course completion and export them as PDF or image files.",
      },
    ],
  },
  {
    slug: "blog-publishing",
    number: "10",
    title: "Institutional & Community Blog",
    category: "Publishing & Community",
    shortDescription:
      "Publish rich institutional announcements and personal academic articles with multi-layout images/videos, categories, likes, comments, and editorial management.",
    fullOverview:
      "Backpack's integrated Blog gives academies, instructors, and community members a dedicated publishing platform for campus news, educational essays, tutorials, and cohort updates—complete with moderation and engagement controls.",
    accent: "indigo",
    icon: "newspaper",
    availableTo: ["Institutions", "Instructors", "Students", "Super Admins"],
    appRoute: "/blog",
    appRouteLabel: "Read Backpack Blog",
    functionalities: [
      {
        title: "Rich Article Editor & Media Layouts",
        description:
          "Craft polished articles without leaving the learning platform.",
        items: [
          "Create and edit posts via the dedicated Blog Editor with sanitized rich HTML formatting.",
          "Attach images and videos with selectable media presentation layouts.",
          "Tag posts by category, choose Organization vs. Personal post type, and manage drafts/published posts from Blog Manage.",
        ],
      },
      {
        title: "Discovery, Visibility & Reader Engagement",
        description:
          "Connect stories with the right audiences safely.",
        items: [
          "Filter feeds across All, Organization, Personal, and My Posts tabs with instant keyword search and category filtering.",
          "Highlight featured stories, support likes, comments, comment moderation, and share count tracking.",
          "Support organization-scoped private posts alongside public approved articles moderated by Super Admins.",
        ],
      },
    ],
    workflowSteps: [
      {
        title: "Write & Format Your Post",
        description:
          "Click Create Post on the Blog page, choose your post kind and category, compose rich content, and add images or videos.",
      },
      {
        title: "Publish & Manage",
        description:
          "Submit your article for listing and edit or organize your published posts anytime from the Blog Manage workspace.",
      },
      {
        title: "Engage Readers",
        description:
          "Students, faculty, and public visitors search articles, like posts, leave comments, and share direct article links.",
      },
    ],
    roleCapabilities: [
      {
        role: "Institutions",
        summary:
          "Publish official academy announcements, public thought leadership, and member-only campus updates.",
      },
      {
        role: "Instructors",
        summary:
          "Author study guides, educational articles, and course updates, and engage with reader comments.",
      },
      {
        role: "Students",
        summary:
          "Read institutional and community articles, publish personal reflections, and participate via likes, comments, and shares.",
      },
      {
        role: "Super Admins",
        summary:
          "Review, approve, reject, or moderate public blog submissions from the Super Admin portal.",
      },
    ],
  },
  {
    slug: "accessibility-accommodations",
    number: "11",
    title: "Universal Accessibility & Student Accommodations",
    category: "Inclusive Learning",
    shortDescription:
      "Personalize reading with OpenDyslexic fonts, text scaling, color filter overlays, reading focus ruler, built-in text-to-speech, and saved exam accommodation plans.",
    fullOverview:
      "Backpack embeds inclusive design globally across every screen. Learners and educators can adjust visual comfort, activate assistive reading tools, and save formal disability and health accommodation plans that automatically adapt timed assessments.",
    accent: "cyan",
    icon: "accessibility",
    availableTo: ["Institutions", "Instructors", "Students"],
    appRoute: "/settings",
    appRouteLabel: "Open Accessibility in Settings",
    functionalities: [
      {
        title: "Visual & Reading Comfort Controls",
        description:
          "Adapt typography, contrast, and motion instantly across the entire application.",
        items: [
          "Toggle OpenDyslexic-friendly font rendering, text size scaling, and expanded line spacing.",
          "Activate High-Contrast mode and Reduced Motion mode for sensory comfort.",
          "Apply customizable tinted Color Filter Overlays with adjustable intensity to reduce glare and visual stress.",
          "Enable the interactive Reading Focus Ruler with adjustable band height to track lines easily.",
        ],
      },
      {
        title: "Built-In Text-to-Speech (TTS) Controller",
        description:
          "Listen to course content and interface text hands-free.",
        items: [
          "Enable the floating Text-to-Speech controller accessible across pages.",
          "Select from available device voices and adjust playback speaking rate.",
          "Start, test, and stop speech synthesis instantaneously with one click.",
        ],
      },
      {
        title: "Saved Student Accommodation Plans",
        description:
          "Ensure formal academic accommodations follow the learner automatically.",
        items: [
          "Document disability categories, requested support services, medical notes, and emergency health notices on the student profile.",
          "Configure exam time multipliers (1.25x, 1.5x, 2x) that automatically extend proctored assessment timers.",
          "Display clear Accommodation Plan badges to authorized instructors and application reviewers.",
        ],
      },
    ],
    workflowSteps: [
      {
        title: "Open Universal Accessibility",
        description:
          "Launch the Universal Accessibility modal from the navigation bar or Settings page at any time.",
      },
      {
        title: "Customize Reading & Audio Tools",
        description:
          "Turn on OpenDyslexic font, text scaling, tinted overlays, reading ruler, or Text-to-Speech and see changes apply immediately.",
      },
      {
        title: "Save Accommodation Plan",
        description:
          "Students save their exam time multiplier and support preferences to sync automatically with instructors and proctored assessments.",
      },
    ],
    roleCapabilities: [
      {
        role: "Institutions",
        summary:
          "Review learner accommodation badges during enrollment screening and ensure institutional inclusivity compliance.",
      },
      {
        role: "Instructors",
        summary:
          "View authorized student accommodation plans inside courses so teaching and grading support every learner.",
      },
      {
        role: "Students",
        summary:
          "Customize global reading/audio settings anytime and save formal accommodation plans with automatic exam time extensions.",
      },
    ],
  },
  {
    slug: "institution-management",
    number: "12",
    title: "Institutional Profiles, Staff, Analytics & Role Switching",
    category: "Academy Administration",
    shortDescription:
      "Onboard academies, publish public institution profiles, verify KYC and custom domains, manage staff and co-admins, view analytics, link guardians, and switch roles.",
    fullOverview:
      "Give schools, universities, and vocational academies a complete digital headquarters. Manage brand identity, accreditation credentials, custom domains, faculty teams, parent/guardian communications, and real-time performance analytics from one workspace.",
    accent: "blue",
    icon: "building",
    availableTo: ["Institutions", "Instructors", "Students"],
    appRoute: "/dashboard",
    appRouteLabel: "Open Workspace Dashboard",
    functionalities: [
      {
        title: "Academy Onboarding, Public Profiles & Verification",
        description:
          "Establish institutional credibility for prospective students and partners.",
        items: [
          "Guided institution onboarding for Basic, Higher Education, and Vocational academies.",
          "Public organization profile pages (/org/:orgId) showcasing branding, bio, accreditation status, and active courses.",
          "Upload KYC registration documents and accreditation certificates for verification.",
          "Verify official institutional web domains via the Domain Verification card.",
        ],
      },
      {
        title: "Staff Management, Analytics & Sister Ecosystem",
        description:
          "Coordinate teams and track academy growth clearly.",
        items: [
          "Manage co-admins, faculty staff, and invited organization members from Staff Management.",
          "Track enrollments, course activity, assessments, and attendance trends in Analytics Overview.",
          "Controlled student/instructor role switching in Settings with eligibility checks and cooldown safeguards.",
          "Discover independent course pathways via the integrated Knowledge City information banner.",
        ],
      },
      {
        title: "Parent & Guardian Alerts + Document Vault",
        description:
          "Keep families informed and personal credentials organized.",
        items: [
          "Students can register parent/guardian contact details and enable attendance, gradebook, and performance summary alerts.",
          "Dispatch formatted progress summaries directly from the student dashboard.",
          "Upload and organize CVs, certificates, transcripts, and ID documents in Settings.",
        ],
      },
    ],
    workflowSteps: [
      {
        title: "Complete Academy Onboarding",
        description:
          "Register your institution type, location, currency, description, and verification documents.",
      },
      {
        title: "Verify Domain & Add Staff",
        description:
          "Verify your institutional domain and invite instructors or co-admins to help run courses and admissions.",
      },
      {
        title: "Monitor Analytics & Grow",
        description:
          "Track cohort metrics on your dashboard and publish your public institution profile link to prospective learners.",
      },
    ],
    roleCapabilities: [
      {
        role: "Institutions",
        summary:
          "Manage academy profiles, KYC and accreditation uploads, custom domain verification, staff permissions, and cohort analytics.",
      },
      {
        role: "Instructors",
        summary:
          "Manage professional headlines, bios, CVs, and payout details, and switch roles when eligible.",
      },
      {
        role: "Students",
        summary:
          "Explore verified institutional profiles, configure parent/guardian alert preferences, store academic documents, and switch roles when eligible.",
      },
    ],
  },
  {
    slug: "notifications-governance",
    number: "13",
    title: "Notifications, Reminders & Platform Governance",
    category: "Trust & Alerts",
    shortDescription:
      "Stay updated with categorized in-app and browser push notifications, automated class/event reminders, abuse reporting, and Super Admin approval & moderation tools.",
    fullOverview:
      "Reliable communication and strong platform trust keep Backpack safe and responsive. Real-time notifications alert users to schedule changes, grades, and live sessions, while comprehensive governance tools protect community standards.",
    accent: "amber",
    icon: "bell",
    availableTo: ["Institutions", "Instructors", "Students", "Super Admins"],
    appRoute: "/notifications",
    appRouteLabel: "Open Notifications",
    functionalities: [
      {
        title: "Real-Time Notification Center & Push Alerts",
        description:
          "Never miss a timetable update, grade, enrollment decision, or live call.",
        items: [
          "Filter notifications by Read/Unread status, keyword search, and categories (Live Class, Enrollment, Grade, Material, Info).",
          "Enable browser Push Notifications with subtle audio chimes directly from Notifications or Settings.",
          "Automated Event & Timetable Reminder Watcher triggers timely alerts ahead of upcoming live classes and events.",
          "Mark individual or all notifications read, inspect full details, or clear old alerts.",
        ],
      },
      {
        title: "Trust, Safety & Super Admin Governance",
        description:
          "Protect learners and institutions with transparent review workflows.",
        items: [
          "Submit abuse or policy violation reports from courses and content using the Report Abuse modal.",
          "Super Admin moderation dashboard covering Users & KYC Verification, Course Approvals, Event Approvals, Blog Approvals, Abuse Reports, and Suspension Appeals.",
          "Account suspension protection screen with built-in appeal query messaging and admin response threads.",
        ],
      },
    ],
    workflowSteps: [
      {
        title: "Enable Push Alerts",
        description:
          "Allow browser notifications in Settings or the Notifications page to receive instant alerts and sound chimes.",
      },
      {
        title: "Filter & Act on Updates",
        description:
          "Use category filters to jump directly to newly scheduled live classes, enrollment updates, or graded assignments.",
      },
      {
        title: "Report Issues or Moderate",
        description:
          "Users can flag inappropriate content anytime while Super Admins review approvals, KYC checks, and appeals centrally.",
      },
    ],
    roleCapabilities: [
      {
        role: "Institutions",
        summary:
          "Receive enrollment, KYC, course approval, and timetable alerts, and submit reports when needed.",
      },
      {
        role: "Instructors",
        summary:
          "Get notified of course assignments, student submissions, timetable reminders, and payroll updates.",
      },
      {
        role: "Students",
        summary:
          "Receive real-time timetable updates, live class call alerts, event reminders, enrollment outcomes, and grade notifications.",
      },
      {
        role: "Super Admins",
        summary:
          "Approve or reject courses, events, and blogs, verify institutional KYC, resolve abuse reports, and manage user suspensions and appeals.",
      },
    ],
  },
  {
    slug: "lunch-break",
    number: "14",
    title: "Lunch Break Games & Study Refresh",
    category: "Student Wellness",
    shortDescription:
      "Recharge between intense lectures with interactive memory-match brain games, score tracking, and study-break refresh activities available standalone or inside courses.",
    fullOverview:
      "Focused learning works best with short cognitive breaks. Backpack's Lunch Break hub gives logged-in users a lighthearted space to reset their focus between classes with interactive memory challenges and score tracking.",
    accent: "emerald",
    icon: "gamepad",
    availableTo: ["Students", "Instructors", "Institutions"],
    appRoute: "/lunch",
    appRouteLabel: "Open Lunch Break",
    functionalities: [
      {
        title: "Interactive Brain & Memory Games",
        description:
          "Take quick 2-minute mental resets without leaving Backpack.",
        items: [
          "Play Backpack-themed card-matching memory games with shuffled decks and move/match tracking.",
          "Toggle optional game sound effects and reset rounds cleanly at any time.",
          "Access Lunch Break from the dedicated /lunch page or directly inside a course workspace during study breaks.",
        ],
      },
      {
        title: "Break Rewards & Engagement",
        description:
          "Keep study routines light and sustainable across long cohorts.",
        items: [
          "Track scores, streaks, and completion milestones during break sessions.",
          "Explore optional sponsored break spotlights designed around education and student focus.",
        ],
      },
    ],
    workflowSteps: [
      {
        title: "Open Lunch Break",
        description:
          "Visit the Lunch Break page from your navigation menu or course workspace between lessons.",
      },
      {
        title: "Play a Quick Round",
        description:
          "Flip cards, match pairs, and challenge yourself to beat your best move count before returning to class.",
      },
      {
        title: "Return Refreshed",
        description:
          "Jump right back into your modules, discussions, or upcoming live class with renewed focus.",
      },
    ],
    roleCapabilities: [
      {
        role: "Students",
        summary:
          "Take quick cognitive refresh breaks between lectures and assessments without losing momentum.",
      },
      {
        role: "Instructors",
        summary:
          "Unwind briefly between live teaching blocks or grading sessions directly inside Backpack.",
      },
      {
        role: "Institutions",
        summary:
          "Provide learners with a built-in, safe, on-platform study break experience.",
      },
    ],
  },
];

export function getFeatureGuideBySlug(
  slug: string | undefined,
): BackpackFeatureGuide | undefined {
  if (!slug) return undefined;
  return BACKPACK_FEATURES_GUIDE.find((f) => f.slug === slug);
}
