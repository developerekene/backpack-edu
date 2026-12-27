import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import type express from "express";
import {
  createRateLimiter,
  isAllowedCorsOrigin,
  verifyPaystackWebhookSignature,
} from "../server/security";
import {
  isSafeBlogUrl,
  plainTextFromHtml,
  sanitizeBlogHtml,
} from "../src/lib/blogStore";
import {
  EARLY_INTERVENTION_THRESHOLD,
  buildCourseStudentTelemetry,
  generateTelemetryVerificationCode,
  resolveSubjectMatter,
} from "../src/lib/performanceTelemetry";
import {
  buildCallInJoinUrl,
  filterAndRankCallInCandidates,
  isCallInStillRinging,
} from "../src/lib/liveCallIn";
import {
  computeTestimonialSummary,
  shouldShowEntityReviewPrompt,
  shouldShowPlatformTestimonialPrompt,
} from "../src/lib/testimonials";
import {
  buildWaitingRoomJoinUrl,
  shouldDisplayAcceptedWaitingRoomAlert,
} from "../src/lib/waitingRoomWatcher";
import {
  isLocalUserActingHost,
  selectActingHostModerator,
} from "../src/lib/actingHostElection";
import {
  DROID_TECH_NPM_RELEASES,
  DROID_TECH_PRIMITIVES,
  DROID_TECH_SIGNATURE,
  getDroidReleaseMap,
} from "../src/ui/droid/signature";
import type { Assessment, Course, Submission } from "../src/types";

test("Paystack HMAC-SHA512 webhook signature verification accepts valid HMAC and rejects tampered payloads", () => {
  const originalLive = process.env.PAYSTACK_LIVE_SECRET_KEY;
  const originalTest = process.env.PAYSTACK_TEST_SECRET_KEY;

  try {
    delete process.env.PAYSTACK_LIVE_SECRET_KEY;
    delete process.env.PAYSTACK_TEST_SECRET_KEY;
    const rawBody = Buffer.from(JSON.stringify({ event: "charge.success", data: { reference: "ref_123" } }));

    const unconfigured = verifyPaystackWebhookSignature(rawBody, "deadbeef");
    assert.equal(unconfigured.verified, false);
    assert.equal(unconfigured.reason, "secret_unconfigured");

    const secret = "sk_test_backpack_unit_secret_987654321";
    process.env.PAYSTACK_TEST_SECRET_KEY = secret;
    const validSig = crypto.createHmac("sha512", secret).update(rawBody).digest("hex");

    const valid = verifyPaystackWebhookSignature(rawBody, validSig);
    assert.equal(valid.verified, true);
    assert.equal(valid.reason, "hmac_valid");

    const tamperedBody = Buffer.from(JSON.stringify({ event: "charge.success", data: { reference: "ref_999" } }));
    const invalid = verifyPaystackWebhookSignature(tamperedBody, validSig);
    assert.equal(invalid.verified, false);
    assert.equal(invalid.reason, "hmac_invalid");

    const badFormat = verifyPaystackWebhookSignature(rawBody, "not-a-hex-signature");
    assert.equal(badFormat.verified, false);
    assert.equal(badFormat.reason, "hmac_invalid");
  } finally {
    if (originalLive === undefined) delete process.env.PAYSTACK_LIVE_SECRET_KEY;
    else process.env.PAYSTACK_LIVE_SECRET_KEY = originalLive;
    if (originalTest === undefined) delete process.env.PAYSTACK_TEST_SECRET_KEY;
    else process.env.PAYSTACK_TEST_SECRET_KEY = originalTest;
  }
});

test("CORS origin allowlist permits trusted Backpack & preview domains and rejects untrusted origins", () => {
  assert.equal(isAllowedCorsOrigin(undefined), true);
  assert.equal(isAllowedCorsOrigin("https://backpack-edu.com"), true);
  assert.equal(isAllowedCorsOrigin("https://www.backpack-edu.com"), true);
  assert.equal(isAllowedCorsOrigin("https://backpack-9e1e0.web.app"), true);
  assert.equal(isAllowedCorsOrigin("http://localhost:3000"), true);
  assert.equal(isAllowedCorsOrigin("https://ais-dev-preview.run.app"), true);

  assert.equal(isAllowedCorsOrigin("https://evil.example.com"), false);
  assert.equal(isAllowedCorsOrigin("https://backpack-edu.com.attacker.net"), false);
  assert.equal(isAllowedCorsOrigin("http://ais-dev-preview.run.app"), false);
});

test("Rate limiter enforces request caps and returns 429 with Retry-After header", () => {
  const limiter = createRateLimiter({
    name: `unit-test-${Date.now()}`,
    limit: 2,
    windowSec: 60,
  });

  const makeMockRes = () => {
    const headers: Record<string, string> = {};
    let statusCode = 200;
    let body: unknown = null;
    return {
      headers,
      get statusCode() {
        return statusCode;
      },
      get body() {
        return body;
      },
      setHeader(k: string, v: string) {
        headers[k] = v;
      },
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(payload: unknown) {
        body = payload;
        return this;
      },
    };
  };

  const mockReq = {
    headers: { "x-forwarded-for": "203.0.113.42" },
    ip: "203.0.113.42",
  } as unknown as express.Request;

  let nextCalls = 0;
  const next = () => {
    nextCalls += 1;
  };

  const res1 = makeMockRes();
  limiter(mockReq, res1 as unknown as express.Response, next);
  const res2 = makeMockRes();
  limiter(mockReq, res2 as unknown as express.Response, next);
  const res3 = makeMockRes();
  limiter(mockReq, res3 as unknown as express.Response, next);

  assert.equal(nextCalls, 2);
  assert.equal(res3.statusCode, 429);
  assert.ok(Number(res3.headers["Retry-After"]) >= 1);
});

test("Blog HTML sanitizer strips scripts, event handlers, dangerous tags, and javascript URLs while keeping safe formatting", () => {
  const malicious =
    `<p>Hello <strong>World</strong></p>` +
    `<script>alert('xss')</script>` +
    `<img src="x" onerror="alert(1)" />` +
    `<svg onload="alert(2)"><script>evil()</script></svg>` +
    `<iframe src="https://evil.example"></iframe>` +
    `<a href="javascript:alert(3)" onclick="steal()">Bad Link</a>` +
    `<a href="https://backpack-edu.com/courses">Good Link</a>`;

  const sanitized = sanitizeBlogHtml(malicious);

  assert.ok(sanitized.includes("<p>Hello <strong>World</strong></p>"));
  assert.ok(sanitized.includes('href="https://backpack-edu.com/courses"'));
  assert.ok(sanitized.includes('rel="noopener noreferrer"'));
  assert.ok(!sanitized.toLowerCase().includes("<script"));
  assert.ok(!sanitized.toLowerCase().includes("<iframe"));
  assert.ok(!sanitized.toLowerCase().includes("<svg"));
  assert.ok(!sanitized.toLowerCase().includes("onerror"));
  assert.ok(!sanitized.toLowerCase().includes("onclick"));
  assert.ok(!sanitized.toLowerCase().includes("javascript:"));

  assert.equal(isSafeBlogUrl("https://backpack-edu.com"), true);
  assert.equal(isSafeBlogUrl("/journal/123"), true);
  assert.equal(isSafeBlogUrl("javascript:alert(1)"), false);
  assert.equal(isSafeBlogUrl("data:text/html,<script>alert(1)</script>"), false);

  assert.equal(plainTextFromHtml("<p>One</p><script>bad()</script><p>Two</p>"), "One Two");
});

test("Performance telemetry groups by subject matter, computes growth curves, flags < 60% early intervention, and creates deterministic verification codes", () => {
  assert.equal(
    resolveSubjectMatter({
      courseTitle: "Organic Chemistry",
      assessmentTitle: "Alkanes & Alkynes Quiz",
    }),
    "Organic Chemistry",
  );

  assert.equal(
    resolveSubjectMatter({
      courseTitle: "Organic Chemistry",
      moduleTitles: ["Reaction Kinetics", "Aromatic Hydrocarbons"],
      assessmentTitle: "Week 4 Quiz: Aromatic Hydrocarbons",
      singleCourseMode: true,
    }),
    "Aromatic Hydrocarbons",
  );

  const course = {
    id: "course_1",
    title: "Financial Accounting",
    category: "Business",
    modules: [
      { id: "m1", title: "Double-Entry Bookkeeping", lessons: [] },
      { id: "m2", title: "Balance Sheet Analysis", lessons: [] },
    ],
  } as unknown as Course;

  const assessments = [
    {
      id: "a1",
      courseId: "course_1",
      title: "Quiz 1: Double-Entry Bookkeeping",
      subject: "Double-Entry Bookkeeping",
      dueDate: "2026-01-15T10:00:00.000Z",
      maxScore: 100,
    },
    {
      id: "a2",
      courseId: "course_1",
      title: "Quiz 2: Balance Sheet Analysis",
      subject: "Balance Sheet Analysis",
      dueDate: "2026-02-20T10:00:00.000Z",
      maxScore: 100,
    },
  ] as unknown as Assessment[];

  const submissions = [
    {
      id: "s1",
      courseId: "course_1",
      assessmentId: "a1",
      studentId: "stu_1",
      status: "graded",
      score: 48,
      maxScore: 100,
      submittedAt: "2026-01-15T09:00:00.000Z",
    },
    {
      id: "s2",
      courseId: "course_1",
      assessmentId: "a2",
      studentId: "stu_1",
      status: "graded",
      score: 82,
      maxScore: 100,
      submittedAt: "2026-02-20T09:00:00.000Z",
    },
  ] as unknown as Submission[];

  const report = buildCourseStudentTelemetry({
    studentId: "stu_1",
    studentName: "Ada Student",
    courses: [course],
    assessments,
    submissions,
  });

  assert.equal(report.totalGradedCount, 2);
  assert.equal(report.overallAverage, 65);
  assert.equal(report.growthDelta, 34);
  assert.equal(report.earlyWarnings.length, 1);
  assert.ok(report.earlyWarnings[0].percent < EARLY_INTERVENTION_THRESHOLD);
  assert.equal(report.earlyWarnings[0].subjectMatter, "Double-Entry Bookkeeping");

  const codeA = generateTelemetryVerificationCode("org_1", "stu_1", 65, 2);
  const codeB = generateTelemetryVerificationCode("org_1", "stu_1", 65, 2);
  const codeDifferent = generateTelemetryVerificationCode("org_1", "stu_1", 66, 2);
  assert.equal(codeA, codeB);
  assert.notEqual(codeA, codeDifferent);
  assert.ok(codeA.startsWith("BP-TR-"));
});

test("Live call-in helpers build direct join URLs, evaluate ringing windows, and rank/filter candidates accurately", () => {
  const eventUrl = buildCallInJoinUrl({
    roomName: "evt-summit-2026",
    callInId: "callin_evt_1",
    eventId: "evt_123",
    isEventCall: true,
  });
  assert.equal(eventUrl, "/live/evt-summit-2026?eventId=evt_123&callInId=callin_evt_1");

  const courseUrl = buildCallInJoinUrl({
    roomName: "backpack-course_99",
    callInId: "callin_cls_2",
    courseId: "course_99",
  });
  assert.equal(
    courseUrl,
    "/live/backpack-course-99?courseId=course_99&callInId=callin_cls_2",
  );

  const standaloneUrl = buildCallInJoinUrl({
    roomName: "custom-office-hours",
    callInId: "callin_open_3",
  });
  assert.equal(standaloneUrl, "/live/custom-office-hours?callInId=callin_open_3");

  const now = 1_700_000_000_000;
  assert.equal(isCallInStillRinging({ status: "ringing", expiresAt: now + 5000 }, now), true);
  assert.equal(isCallInStillRinging({ status: "ringing", expiresAt: now - 1 }, now), false);
  assert.equal(isCallInStillRinging({ status: "accepted", expiresAt: now + 5000 }, now), false);
  assert.equal(isCallInStillRinging(null, now), false);

  const ranked = filterAndRankCallInCandidates({
    excludeUserId: "host_1",
    scope: "all",
    query: "",
    connectedIdentifiers: new Set(["stu_connected", "inroom@example.com"]),
    candidates: [
      { id: "host_1", name: "Host Self", email: "host@example.com", role: "instructor", inPrimaryGroup: true },
      { id: "admin_1", name: "Platform Admin", email: "admin@example.com", role: "super_admin", inPrimaryGroup: true },
      { id: "stu_connected", name: "Already Joined", email: "joined@example.com", role: "student", inPrimaryGroup: true },
      { id: "stu_other", name: "Zara Outside", email: "zara@example.com", role: "student", inPrimaryGroup: false },
      { id: "stu_primary", name: "Chidi Roster", email: "chidi@example.com", role: "student", inPrimaryGroup: true },
      { id: "stu_email_in", name: "Email Match", email: "inroom@example.com", role: "student", inPrimaryGroup: true },
    ],
  });

  // Excludes self and super_admin
  assert.equal(ranked.some((c) => c.id === "host_1"), false);
  assert.equal(ranked.some((c) => c.id === "admin_1"), false);
  assert.equal(ranked.length, 4);

  // Ranks available primary roster first, then available outside users, then already-in-call users
  assert.equal(ranked[0].id, "stu_primary");
  assert.equal(ranked[0].isAlreadyInCall, false);
  assert.equal(ranked[1].id, "stu_other");
  assert.equal(ranked[1].isAlreadyInCall, false);
  assert.equal(ranked[2].isAlreadyInCall, true);
  assert.equal(ranked[3].isAlreadyInCall, true);

  // Scope + search filter
  const primarySearch = filterAndRankCallInCandidates({
    excludeUserId: "host_1",
    scope: "primary",
    query: "chidi",
    connectedIdentifiers: new Set(),
    candidates: [
      { id: "stu_primary", name: "Chidi Roster", email: "chidi@example.com", role: "student", inPrimaryGroup: true },
      { id: "stu_other", name: "Chidi Outside", email: "other@example.com", role: "student", inPrimaryGroup: false },
    ],
  });
  assert.equal(primarySearch.length, 1);
  assert.equal(primarySearch[0].id, "stu_primary");
});

test("Testimonials summary computes averages accurately and prompt eligibility respects existing ratings and reviews", () => {
  const summary = computeTestimonialSummary([
    { rating: 5 },
    { rating: 5 },
    { rating: 4 },
    { rating: 2 },
  ]);
  assert.equal(summary.totalCount, 4);
  assert.equal(summary.averageRating, 4);
  assert.equal(summary.distribution[5], 2);
  assert.equal(summary.distribution[4], 1);
  assert.equal(summary.distribution[2], 1);

  assert.equal(
    shouldShowPlatformTestimonialPrompt({
      userId: "host_99",
      testimonials: [{ userId: "someone_else" }],
    }),
    true,
  );
  assert.equal(
    shouldShowPlatformTestimonialPrompt({
      userId: "host_99",
      testimonials: [{ userId: "host_99" }],
    }),
    false,
  );
  assert.equal(
    shouldShowPlatformTestimonialPrompt({
      userId: "host_99",
      authUid: "firebase_uid_99",
      testimonials: [{ userId: "firebase_uid_99" }],
    }),
    false,
  );

  assert.equal(
    shouldShowEntityReviewPrompt({
      userId: "stu_10",
      targetType: "course",
      targetId: "course_abc",
      existingReviews: [{ userId: "stu_other" }],
    }),
    true,
  );
  assert.equal(
    shouldShowEntityReviewPrompt({
      userId: "stu_10",
      targetType: "course",
      targetId: "course_abc",
      existingReviews: [{ userId: "stu_10" }],
    }),
    false,
  );
  assert.equal(
    shouldShowEntityReviewPrompt({
      userId: "stu_10",
      targetType: "event",
      targetId: "evt_xyz",
      existingReviews: [],
    }),
    true,
  );
});

test("Waiting-room admission watcher builds direct join URLs and suppresses prompts only when user is already inside that call", () => {
  assert.equal(
    buildWaitingRoomJoinUrl({
      roomName: "evt-career-fair",
      eventId: "evt_55",
    }),
    "/live/evt-career-fair?eventId=evt_55&admitted=1",
  );
  assert.equal(
    buildWaitingRoomJoinUrl({
      roomName: "backpack-course_77",
      courseId: "course_77",
    }),
    "/live/backpack-course-77?courseId=course_77&admitted=1",
  );

  // Shows floating prompt on any other screen ONLY while the call is actively in session
  assert.equal(
    shouldDisplayAcceptedWaitingRoomAlert({
      alertRoomName: "evt-career-fair",
      alertEventId: "evt_55",
      alertKey: "evt-career-fair:1",
      isCallInSession: true,
      dismissedKeys: new Set(),
      currentPathname: "/dashboard",
      currentSearch: "",
      activeCallRoomName: null,
    }),
    true,
  );

  // Never shows floating prompt when the call is NOT in session (ended or not started yet)
  assert.equal(
    shouldDisplayAcceptedWaitingRoomAlert({
      alertRoomName: "evt-career-fair",
      alertEventId: "evt_55",
      alertKey: "evt-career-fair:1",
      isCallInSession: false,
      dismissedKeys: new Set(),
      currentPathname: "/dashboard",
      currentSearch: "",
      activeCallRoomName: null,
    }),
    false,
  );

  // Shows floating prompt even if user is currently on /notifications while live
  assert.equal(
    shouldDisplayAcceptedWaitingRoomAlert({
      alertRoomName: "evt-career-fair",
      alertEventId: "evt_55",
      alertKey: "evt-career-fair:1",
      isCallInSession: true,
      dismissedKeys: new Set(),
      currentPathname: "/notifications",
      currentSearch: "",
      activeCallRoomName: null,
    }),
    true,
  );

  // Suppressed if user is already on that live room page
  assert.equal(
    shouldDisplayAcceptedWaitingRoomAlert({
      alertRoomName: "evt-career-fair",
      alertEventId: "evt_55",
      alertKey: "evt-career-fair:1",
      isCallInSession: true,
      dismissedKeys: new Set(),
      currentPathname: "/live/evt-career-fair",
      currentSearch: "?eventId=evt_55",
      activeCallRoomName: null,
    }),
    false,
  );

  // Suppressed if user is already connected to that room (even minimized in floating PiP on /dashboard)
  assert.equal(
    shouldDisplayAcceptedWaitingRoomAlert({
      alertRoomName: "evt-career-fair",
      alertEventId: "evt_55",
      alertKey: "evt-career-fair:1",
      isCallInSession: true,
      dismissedKeys: new Set(),
      currentPathname: "/dashboard",
      currentSearch: "",
      activeCallRoomName: "evt-career-fair",
    }),
    false,
  );

  // Suppressed if user explicitly dismissed it
  assert.equal(
    shouldDisplayAcceptedWaitingRoomAlert({
      alertRoomName: "evt-career-fair",
      alertEventId: "evt_55",
      alertKey: "evt-career-fair:1",
      isCallInSession: true,
      dismissedKeys: new Set(["evt-career-fair:1"]),
      currentPathname: "/dashboard",
      currentSearch: "",
      activeCallRoomName: null,
    }),
    false,
  );
});

test("Acting host election promotes the earliest active moderator when host leaves/disconnects and hands back when host returns", () => {
  const moderators = [
    { id: "Chidi Mod - abc123", userId: "uid_mod_2", displayName: "Chidi Mod", grantedAt: 2000 },
    { id: "Ada Mod - xyz789", userId: "uid_mod_1", displayName: "Ada Mod", grantedAt: 1000 },
  ];

  // No acting host when original host is present
  assert.equal(
    selectActingHostModerator({
      hostPresent: true,
      moderators,
      presentParticipants: [
        { identity: "Ada Mod - xyz789", userId: "uid_mod_1", displayName: "Ada Mod" },
        { identity: "Chidi Mod - abc123", userId: "uid_mod_2", displayName: "Chidi Mod" },
      ],
    }),
    null,
  );

  // When host leaves/disconnects, earliest-appointed present moderator gets Acting Host rights
  const promotedFirst = selectActingHostModerator({
    hostPresent: false,
    moderators,
    presentParticipants: [
      { identity: "Ada Mod - xyz789", userId: "uid_mod_1", displayName: "Ada Mod" },
      { identity: "Chidi Mod - abc123", userId: "uid_mod_2", displayName: "Chidi Mod" },
    ],
  });
  assert.equal(promotedFirst?.userId, "uid_mod_1");
  assert.equal(
    isLocalUserActingHost(promotedFirst, {
      identity: "Ada Mod - xyz789",
      userId: "uid_mod_1",
      displayName: "Ada Mod",
    }),
    true,
  );
  assert.equal(
    isLocalUserActingHost(promotedFirst, {
      identity: "Chidi Mod - abc123",
      userId: "uid_mod_2",
      displayName: "Chidi Mod",
    }),
    false,
  );

  // If the first moderator also disconnects, the next present moderator seamlessly receives Acting Host rights
  const promotedFallback = selectActingHostModerator({
    hostPresent: false,
    moderators,
    presentParticipants: [
      { identity: "Chidi Mod - abc123", userId: "uid_mod_2", displayName: "Chidi Mod" },
      { identity: "Regular Learner - 999aaa", userId: "uid_learner", displayName: "Regular Learner" },
    ],
  });
  assert.equal(promotedFallback?.userId, "uid_mod_2");

  // If no appointed moderator is currently connected, nobody is falsely promoted
  assert.equal(
    selectActingHostModerator({
      hostPresent: false,
      moderators,
      presentParticipants: [
        { identity: "Regular Learner - 999aaa", userId: "uid_learner", displayName: "Regular Learner" },
      ],
    }),
    null,
  );
});

test("D'roid Technologies Limited (@droid-tech) signature catalogs all 29 npm releases across all 15 UI primitives", () => {
  assert.equal(DROID_TECH_SIGNATURE.organization, "D'roid Technologies Limited");
  assert.equal(DROID_TECH_SIGNATURE.handle, "@droid-tech");
  assert.equal(DROID_TECH_SIGNATURE.releaseCount, 29);
  assert.equal(DROID_TECH_NPM_RELEASES.length, 29);
  assert.equal(DROID_TECH_PRIMITIVES.length, 15);

  const uniquePackages = new Set(DROID_TECH_NPM_RELEASES.map((r) => r.packageName));
  assert.equal(uniquePackages.size, 29);

  const releaseMap = getDroidReleaseMap();
  for (const primitive of DROID_TECH_PRIMITIVES) {
    assert.ok(
      releaseMap[primitive].length >= 1,
      `Expected at least one official @droid-tech release mapped to ${primitive}`,
    );
  }
});


