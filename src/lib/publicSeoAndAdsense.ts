import { BACKPACK_FEATURES_GUIDE } from "../data/backpackFeaturesGuide";
import {
  CURATED_EDITORIAL_ARTICLES,
  EDITORIAL_AUTHORS,
} from "../data/editorialArticles";

export const ADSENSE_CLIENT_ID = "ca-pub-5528750606185925";
export const SITE_NAME = "Backpack";
export const LEGAL_ENTITY_NAME = "Backpack Inc.";
export const PHYSICAL_ADDRESS =
  "17 Okokifor Street, off Okominor street, Niger cat., Ekpan, Warri, Delta State, Nigeria.";
export const SUPPORT_EMAIL = "hello@backpack-edu.com";

function normalizePathname(rawPathname: string): string {
  const withoutQuery = (rawPathname || "/").split("?")[0].split("#")[0];
  if (withoutQuery.length > 1 && withoutQuery.endsWith("/")) {
    return withoutQuery.slice(0, -1);
  }
  return withoutQuery || "/";
}

function escapeHtml(value: string): string {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function isPublicAdSenseEligiblePath(rawPathname: string): boolean {
  const path = normalizePathname(rawPathname);

  if (
    path === "/" ||
    path === "/about-us" ||
    path === "/explore" ||
    path === "/courses" ||
    path === "/events" ||
    path === "/journal" ||
    path === "/polls" ||
    path === "/blog" ||
    path === "/privacy" ||
    path === "/terms" ||
    path === "/contact"
  ) {
    return true;
  }

  if (path.startsWith("/about-us/features/")) {
    return true;
  }

  if (path.startsWith("/journal/")) {
    const rest = path.slice("/journal/".length);
    if (
      !rest ||
      rest === "manage" ||
      rest === "create" ||
      rest.startsWith("edit/")
    ) {
      return false;
    }
    return true;
  }

  if (path.startsWith("/polls/")) {
    const rest = path.slice("/polls/".length);
    if (
      !rest ||
      rest === "manage" ||
      rest === "create" ||
      rest.startsWith("edit/")
    ) {
      return false;
    }
    return true;
  }

  if (path.startsWith("/events/")) {
    if (path.endsWith("/register")) return false;
    return true;
  }

  return false;
}

export function isPrivateAppPath(rawPathname: string): boolean {
  const path = normalizePathname(rawPathname);
  const privatePrefixes = [
    "/login",
    "/signup",
    "/dashboard",
    "/my-courses",
    "/notifications",
    "/attendance",
    "/payroll",
    "/report-cards",
    "/higher-ed",
    "/onboard",
    "/upload-course",
    "/settings",
    "/profile",
    "/lunch",
    "/admin",
    "/super-admin",
    "/live",
    "/g/",
    "/j/",
    "/journal/manage",
    "/journal/create",
    "/journal/edit",
    "/blog/manage",
    "/blog/create",
    "/blog/edit",
    "/polls/manage",
    "/polls/create",
    "/polls/edit",
    "/verify-report",
  ];
  return privatePrefixes.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}

export interface RouteSeoMetadata {
  title: string;
  description: string;
  canonicalUrl: string;
  robots: string;
  ogType: "website" | "article";
  adSenseEligible: boolean;
  jsonLd: Record<string, unknown>[];
}

function buildOrganizationJsonLd(origin: string): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "EducationalOrganization",
    name: LEGAL_ENTITY_NAME,
    alternateName: "Backpack",
    url: origin,
    logo: `${origin}/backpack-logo.png`,
    email: SUPPORT_EMAIL,
    description:
      "Pan-African learning and organisation management platform for schools, universities, vocational academies, instructors, and students.",
    address: {
      "@type": "PostalAddress",
      streetAddress: "17 Okokifor Street, off Okominor street, Niger cat., Ekpan",
      addressLocality: "Warri",
      addressRegion: "Delta State",
      addressCountry: "NG",
    },
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer support",
      email: SUPPORT_EMAIL,
      availableLanguage: ["English"],
    },
  };
}

export function getRouteSeoMeta(
  rawPathname: string,
  origin: string,
): RouteSeoMetadata {
  const path = normalizePathname(rawPathname);
  const cleanOrigin = origin.replace(/\/$/, "");
  const canonicalUrl = `${cleanOrigin}${path === "/" ? "/" : path}`;
  const adSenseEligible = isPublicAdSenseEligiblePath(path);
  const isPrivate = isPrivateAppPath(path);
  const robots = isPrivate ? "noindex, nofollow" : "index, follow";
  const orgSchema = buildOrganizationJsonLd(cleanOrigin);

  if (path === "/") {
    return {
      title: "Backpack – Pan-African Learning & School Management Platform",
      description:
        "Discover accredited courses, live HD classrooms, digital report cards, university GPA tools, and educational guides for schools and learners across Africa.",
      canonicalUrl,
      robots,
      ogType: "website",
      adSenseEligible,
      jsonLd: [
        orgSchema,
        {
          "@context": "https://schema.org",
          "@type": "WebApplication",
          name: "Backpack",
          url: cleanOrigin,
          applicationCategory: "EducationalApplication",
          operatingSystem: "All",
          description:
            "Pan-African Learning & Organisation Management Platform connecting basic schools, universities, vocational academies, instructors, and learners.",
        },
      ],
    };
  }

  if (path === "/about-us") {
    return {
      title: "About Backpack – Mission, Team, Registration & Editorial Policy",
      description:
        "Learn about Backpack Inc., our engineering team, registered office in Nigeria, platform guides, and editorial standards.",
      canonicalUrl,
      robots,
      ogType: "website",
      adSenseEligible,
      jsonLd: [
        orgSchema,
        {
          "@context": "https://schema.org",
          "@type": "AboutPage",
          name: "About Backpack Inc.",
          url: canonicalUrl,
        },
      ],
    };
  }

  if (path.startsWith("/about-us/features/")) {
    const slug = path.slice("/about-us/features/".length);
    const feature = BACKPACK_FEATURES_GUIDE.find((f) => f.slug === slug);
    if (feature) {
      return {
        title: `${feature.title} – Backpack Platform Guide`,
        description: feature.shortDescription.slice(0, 158),
        canonicalUrl,
        robots,
        ogType: "article",
        adSenseEligible,
        jsonLd: [
          orgSchema,
          {
            "@context": "https://schema.org",
            "@type": "TechArticle",
            headline: feature.title,
            description: feature.fullOverview,
            url: canonicalUrl,
            publisher: {
              "@type": "Organization",
              name: LEGAL_ENTITY_NAME,
            },
          },
        ],
      };
    }
  }

  if (path === "/explore" || path === "/courses") {
    return {
      title: "Explore Accredited Courses & Institutions – Backpack",
      description:
        "Browse verified schools, universities, vocational academies, instructors, and scholarship-backed courses across Africa on Backpack.",
      canonicalUrl,
      robots,
      ogType: "website",
      adSenseEligible,
      jsonLd: [
        orgSchema,
        {
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: "Backpack Course & Institution Catalog",
          url: canonicalUrl,
        },
      ],
    };
  }

  if (path === "/polls" || path.startsWith("/polls/")) {
    return {
      title: "Backpack Polls – Community, Organisation & Classroom Voting",
      description:
        "Participate in public community polls, organisation elections, live event votes, and classroom check-ins on Backpack.",
      canonicalUrl,
      robots,
      ogType: "website",
      adSenseEligible,
      jsonLd: [orgSchema],
    };
  }

  if (path === "/journal" || path === "/blog") {
    return {
      title: "Backpack Journal – Education Guides, Research & Campus News",
      description:
        "Read original, author-attributed guides on continuous assessment, university GPA planning, inclusive classrooms, school finance, and online teaching.",
      canonicalUrl: `${cleanOrigin}/journal`,
      robots,
      ogType: "website",
      adSenseEligible,
      jsonLd: [
        orgSchema,
        {
          "@context": "https://schema.org",
          "@type": "Blog",
          name: "Backpack Journal",
          url: `${cleanOrigin}/journal`,
          publisher: {
            "@type": "Organization",
            name: LEGAL_ENTITY_NAME,
          },
        },
      ],
    };
  }

  if (path.startsWith("/journal/")) {
    const postId = path.slice("/journal/".length);
    const article = CURATED_EDITORIAL_ARTICLES.find((a) => a.id === postId);
    if (article) {
      return {
        title: `${article.title} – Backpack Journal`,
        description: article.summary.slice(0, 158),
        canonicalUrl,
        robots,
        ogType: "article",
        adSenseEligible,
        jsonLd: [
          orgSchema,
          {
            "@context": "https://schema.org",
            "@type": "Article",
            headline: article.title,
            description: article.summary,
            datePublished: article.publishedAt,
            dateModified: article.updatedAt,
            author: {
              "@type": "Person",
              name: article.authorName,
              jobTitle: article.authorTitle,
            },
            publisher: {
              "@type": "Organization",
              name: LEGAL_ENTITY_NAME,
              logo: {
                "@type": "ImageObject",
                url: `${cleanOrigin}/backpack-logo.png`,
              },
            },
            mainEntityOfPage: canonicalUrl,
          },
        ],
      };
    }
  }

  if (path === "/events" || path.startsWith("/events/")) {
    return {
      title: "Academic Events, Seminars & Live Workshops – Backpack",
      description:
        "Discover public academic seminars, webinars, workshops, and live institutional events hosted by verified educators across Africa.",
      canonicalUrl,
      robots,
      ogType: "website",
      adSenseEligible,
      jsonLd: [orgSchema],
    };
  }

  if (path === "/privacy") {
    return {
      title: "Privacy Policy, Cookies & Advertising Disclosure – Backpack",
      description:
        "Read how Backpack Inc. protects learner data, manages cookies and Google AdSense disclosures, and honours your privacy rights.",
      canonicalUrl,
      robots,
      ogType: "website",
      adSenseEligible,
      jsonLd: [orgSchema],
    };
  }

  if (path === "/terms") {
    return {
      title: "Terms of Service & Platform Governance – Backpack",
      description:
        "Review the Terms of Service governing students, instructors, and educational institutions using Backpack Inc.",
      canonicalUrl,
      robots,
      ogType: "website",
      adSenseEligible,
      jsonLd: [orgSchema],
    };
  }

  if (path === "/contact") {
    return {
      title: "Contact Backpack – Support, Office Address & Legal Enquiries",
      description:
        "Contact Backpack Inc. in Ekpan, Warri, Delta State, Nigeria for school onboarding, learner support, privacy rights, or editorial enquiries.",
      canonicalUrl,
      robots,
      ogType: "website",
      adSenseEligible,
      jsonLd: [
        orgSchema,
        {
          "@context": "https://schema.org",
          "@type": "ContactPage",
          name: "Contact Backpack Inc.",
          url: canonicalUrl,
        },
      ],
    };
  }

  return {
    title: "Backpack – Pan-African Learning & Organisation Management Platform",
    description:
      "Pan-African Learning & Organisation Management Platform for schools, universities, instructors, and students.",
    canonicalUrl,
    robots,
    ogType: "website",
    adSenseEligible,
    jsonLd: [orgSchema],
  };
}

function renderSsrShell(bodyHtml: string): string {
  return `
<div class="ssr-shell" style="font-family:Inter,system-ui,-apple-system,sans-serif;color:#0f172a;background:#f8fafd;line-height:1.65;">
  <header style="border-bottom:1px solid #e2e8f0;background:#ffffff;padding:16px 24px;">
    <nav aria-label="Primary" style="max-width:1120px;margin:0 auto;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px;">
      <a href="/" style="font-weight:800;font-size:20px;color:#0078d4;text-decoration:none;">Backpack</a>
      <div style="display:flex;flex-wrap:wrap;gap:18px;font-size:14px;">
        <a href="/explore" style="color:#334155;text-decoration:none;">Explore Courses</a>
        <a href="/journal" style="color:#334155;text-decoration:none;">Backpack Journal</a>
        <a href="/events" style="color:#334155;text-decoration:none;">Academic Events</a>
        <a href="/about-us" style="color:#334155;text-decoration:none;">About Us</a>
        <a href="/contact" style="color:#334155;text-decoration:none;">Contact</a>
      </div>
    </nav>
  </header>
  <main style="max-width:1120px;margin:0 auto;padding:32px 24px;">
    ${bodyHtml}
  </main>
  <footer role="contentinfo" style="border-top:1px solid #e2e8f0;background:#ffffff;padding:28px 24px;margin-top:40px;font-size:13px;color:#475569;">
    <div style="max-width:1120px;margin:0 auto;display:flex;flex-wrap:wrap;justify-content:space-between;gap:20px;">
      <div>
        <strong style="color:#0f172a;">${escapeHtml(LEGAL_ENTITY_NAME)}</strong>
        <p style="margin:6px 0 0;">${escapeHtml(PHYSICAL_ADDRESS)} · <a href="mailto:${SUPPORT_EMAIL}" style="color:#0078d4;">${SUPPORT_EMAIL}</a></p>
      </div>
      <nav aria-label="Footer" style="display:flex;flex-wrap:wrap;gap:16px;align-items:center;">
        <a href="/about-us" style="color:#334155;">About Us</a>
        <a href="/contact" style="color:#334155;">Contact Us</a>
        <a href="/privacy" style="color:#334155;">Privacy Policy</a>
        <a href="/terms" style="color:#334155;">Terms of Service</a>
        <a href="/journal" style="color:#334155;">Backpack Journal</a>
        <a href="/explore" style="color:#334155;">Explore Courses</a>
      </nav>
    </div>
  </footer>
</div>`.trim();
}

export function renderPublicSsrHtml(rawPathname: string): string {
  const path = normalizePathname(rawPathname);

  if (isPrivateAppPath(path)) {
    return `<main style="max-width:720px;margin:64px auto;padding:24px;font-family:Inter,system-ui,sans-serif;"><h1>Backpack Workspace</h1><p>Please enable JavaScript and sign in to access your private institutional or student workspace.</p><p><a href="/">Return to Backpack Home</a></p></main>`;
  }

  if (path === "/") {
    const featureLinks = BACKPACK_FEATURES_GUIDE.slice(0, 6)
      .map(
        (f) =>
          `<li><a href="/about-us/features/${escapeHtml(f.slug)}"><strong>${escapeHtml(f.title)}</strong></a>: ${escapeHtml(f.shortDescription)}</li>`,
      )
      .join("");
    const articleLinks = CURATED_EDITORIAL_ARTICLES.map(
      (a) =>
        `<article style="margin-bottom:18px;"><h3><a href="/journal/${escapeHtml(a.id)}">${escapeHtml(a.title)}</a></h3><p><em>By ${escapeHtml(a.authorName)}, ${escapeHtml(a.authorTitle)} · ${escapeHtml(a.readTime)}</em></p><p>${escapeHtml(a.summary)}</p></article>`,
    ).join("");

    return renderSsrShell(`
      <section>
        <h1>Backpack: Pan-African Learning &amp; Organisation Management Platform</h1>
        <p>Backpack connects basic education schools, universities, polytechnics, vocational academies, instructors, and learners across Africa with unified academic infrastructure: structured course catalogues, live HD video classrooms, continuous assessment &amp; report cards, GPA transcripts, accessible exam accommodations, and transparent tuition settlements.</p>
      </section>
      <section style="margin-top:28px;">
        <h2>Core Platform Capabilities</h2>
        <ul>${featureLinks}</ul>
        <p><a href="/about-us?tab=features#how-it-works">Explore all ${BACKPACK_FEATURES_GUIDE.length} Backpack platform guides</a></p>
      </section>
      <section style="margin-top:28px;">
        <h2>Featured Guides from Backpack Journal</h2>
        ${articleLinks}
        <p><a href="/journal">Browse all Backpack Journal articles</a></p>
      </section>
    `);
  }

  if (path === "/about-us") {
    const teamList = Object.values(EDITORIAL_AUTHORS)
      .map(
        (a) =>
          `<li><strong>${escapeHtml(a.name)}</strong> (${escapeHtml(a.role)}): ${escapeHtml(a.bio)}</li>`,
      )
      .join("");
    const allFeatures = BACKPACK_FEATURES_GUIDE.map(
      (f) =>
        `<li><a href="/about-us/features/${escapeHtml(f.slug)}"><strong>${escapeHtml(f.title)}</strong></a>: ${escapeHtml(f.shortDescription)}</li>`,
    ).join("");

    return renderSsrShell(`
      <article>
        <h1>About Backpack Inc.</h1>
        <p>We build modern educational technology infrastructure for African primary &amp; secondary schools, universities, polytechnics, and vocational academies, simplifying curriculum delivery, live instruction, academic record-keeping, and direct institutional tuition settlements.</p>
        <h2>Corporate Registration &amp; Physical Office</h2>
        <p><strong>Legal Entity:</strong> ${escapeHtml(LEGAL_ENTITY_NAME)}, incorporated in the Federal Republic of Nigeria under the Corporate Affairs Commission (CAC) framework.</p>
        <p><strong>Head Office:</strong> ${escapeHtml(PHYSICAL_ADDRESS)}</p>
        <p><strong>Official Contact:</strong> <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a> · <a href="/contact">Contact Form</a></p>
        <h2>Editorial Desk &amp; Authors</h2>
        <ul>${teamList}</ul>
        <h2>Editorial Standards &amp; Content Review</h2>
        <p>All educational guides and platform documentation on Backpack are authored by named engineers and educators, reviewed for factual and academic accuracy prior to publication, and updated periodically with visible revision dates.</p>
        <h2>Platform Feature Documentation</h2>
        <ul>${allFeatures}</ul>
      </article>
    `);
  }

  if (path.startsWith("/about-us/features/")) {
    const slug = path.slice("/about-us/features/".length);
    const feature = BACKPACK_FEATURES_GUIDE.find((f) => f.slug === slug);
    if (feature) {
      const groupsHtml = feature.functionalities
        .map(
          (g) =>
            `<section><h2>${escapeHtml(g.title)}</h2><p>${escapeHtml(g.description)}</p><ul>${g.items.map((it) => `<li>${escapeHtml(it)}</li>`).join("")}</ul></section>`,
        )
        .join("");
      const stepsHtml = feature.workflowSteps
        .map(
          (s) =>
            `<li><strong>${escapeHtml(s.title)}:</strong> ${escapeHtml(s.description)}</li>`,
        )
        .join("");
      return renderSsrShell(`
        <article>
          <p><a href="/about-us?tab=features#how-it-works">← Back to All Features</a></p>
          <h1>${escapeHtml(feature.title)}</h1>
          <p><strong>Category:</strong> ${escapeHtml(feature.category)} · <strong>Available to:</strong> ${escapeHtml(feature.availableTo.join(", "))}</p>
          <p>${escapeHtml(feature.fullOverview)}</p>
          ${groupsHtml}
          <h2>How It Works</h2>
          <ol>${stepsHtml}</ol>
        </article>
      `);
    }
  }

  if (path === "/explore" || path === "/courses") {
    const featuredReads = CURATED_EDITORIAL_ARTICLES.slice(0, 3)
      .map(
        (a) =>
          `<li><a href="/journal/${escapeHtml(a.id)}"><strong>${escapeHtml(a.title)}</strong></a>: ${escapeHtml(a.summary)}</li>`,
      )
      .join("");

    return renderSsrShell(`
      <article>
        <h1>Explore Accredited Courses, Institutions &amp; Instructors on Backpack</h1>
        <p>Discover structured academic programmes published by verified basic education schools, higher education universities and polytechnics, and vocational training academies across Nigeria, Ghana, Kenya, South Africa, and beyond.</p>
        <h2>Programme Categories Available</h2>
        <ul>
          <li><strong>Basic Education (Primary &amp; Secondary Schools):</strong> Termly curricula aligned with regional examination standards, continuous assessment tracking, and verifiable report cards.</li>
          <li><strong>Higher Education (Universities, Polytechnics &amp; Colleges):</strong> Semester credit-unit courses across Science, Engineering, Arts, Business, Law, and Postgraduate faculties with GPA/CGPA transcripts.</li>
          <li><strong>Vocational &amp; Professional Academies:</strong> Practical skills certifications, technology bootcamps, and donor-sponsored scholarship programmes with 100% tuition waivers for eligible learners.</li>
        </ul>
        <h2>Related Academic Guides</h2>
        <ul>${featuredReads}</ul>
      </article>
    `);
  }

  if (path === "/journal" || path === "/blog") {
    const articlesHtml = CURATED_EDITORIAL_ARTICLES.map(
      (a) => `
        <article style="border-bottom:1px solid #e2e8f0;padding:18px 0;">
          <h2><a href="/journal/${escapeHtml(a.id)}" style="color:#0f172a;text-decoration:none;">${escapeHtml(a.title)}</a></h2>
          <p style="font-size:13px;color:#475569;">By <strong>${escapeHtml(a.authorName)}</strong> (${escapeHtml(a.authorTitle)}) · Category: ${escapeHtml(a.category)} · ${escapeHtml(a.readTime)} · Published ${escapeHtml(a.publishedAt.slice(0, 10))}</p>
          <p>${escapeHtml(a.subtitle)}</p>
          <p>${escapeHtml(a.summary)}</p>
          <p><a href="/journal/${escapeHtml(a.id)}" style="color:#0078d4;">Read full article →</a></p>
        </article>
      `,
    ).join("");

    return renderSsrShell(`
      <section>
        <h1>Backpack Journal: Product Guides, Research &amp; Campus Updates</h1>
        <p>Original articles written by Backpack editors and engineers covering live translation and automated meeting minutes, disability and exam accommodations, attendance and truancy tracking, higher-education GPA and Senate broadsheets, basic education grading, tuition and instructor payroll, and low-bandwidth live classes.</p>
        ${articlesHtml}
      </section>
    `);
  }

  if (path.startsWith("/journal/")) {
    const postId = path.slice("/journal/".length);
    const article = CURATED_EDITORIAL_ARTICLES.find((a) => a.id === postId);
    if (article) {
      return renderSsrShell(`
        <article>
          <p><a href="/journal">← Back to Backpack Journal</a></p>
          <h1>${escapeHtml(article.title)}</h1>
          <p>${escapeHtml(article.subtitle)}</p>
          <p style="font-size:13px;color:#475569;">
            Written by <strong>${escapeHtml(article.authorName)}</strong> · ${escapeHtml(article.authorTitle)} ·
            Published ${escapeHtml(article.publishedAt.slice(0, 10))} ·
            Updated ${escapeHtml(article.updatedAt.slice(0, 10))} ·
            ${escapeHtml(article.readTime)}
          </p>
          <div>${article.contentHtml}</div>
          <aside style="margin-top:28px;padding:16px;border:1px solid #d6e9f8;border-radius:12px;background:#ffffff;">
            <h3>About the Author: ${escapeHtml(article.authorName)}</h3>
            <p>${escapeHtml(article.authorBio)}</p>
            <p><a href="/about-us#team">Meet the Backpack Engineering &amp; Editorial Team</a> · <a href="/contact">Contact Editorial Desk</a></p>
          </aside>
        </article>
      `);
    }
  }

  if (path === "/events" || path.startsWith("/events/")) {
    return renderSsrShell(`
      <article>
        <h1>Backpack Academic Events, Webinars &amp; Live Workshops</h1>
        <p>Join public lectures, institutional open days, technology workshops, and academic conferences hosted by accredited schools, universities, and educators across Africa.</p>
        <p>Browse upcoming schedules, register for public seminars, or explore <a href="/explore">accredited courses</a> and <a href="/journal">Backpack Journal articles</a>.</p>
      </article>
    `);
  }

  if (path === "/privacy") {
    return renderSsrShell(`
      <article>
        <h1>Privacy Policy, Cookies &amp; Advertising Disclosure</h1>
        <p><strong>Controller:</strong> ${escapeHtml(LEGAL_ENTITY_NAME)}, ${escapeHtml(PHYSICAL_ADDRESS)} Contact: <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>.</p>
        <p>This Privacy Policy explains what personal information Backpack collects from students, instructors, parents, and educational institutions, how we protect it, and your privacy rights.</p>
        <h2>Cookies, Advertising &amp; Google AdSense Disclosure</h2>
        <p>We use essential cookies for authentication and security, preference cookies for theme and accessibility settings, analytics cookies, and advertising cookies strictly on our public informational pages.</p>
        <p>Third-party vendors, including Google, use cookies to serve ads based on a visitor's prior visits to Backpack or other websites on the Internet. Google's use of advertising cookies enables it and its partners to serve ads to users based on their visit to this site and/or other websites. Users may opt out of personalised advertising by visiting <a href="https://www.google.com/settings/ads">Google Ads Settings</a> or <a href="https://www.aboutads.info/choices/">AboutAds Choices</a>.</p>
        <p><strong>Classroom Protection:</strong> Advertising scripts are never loaded inside signed-in student dashboards, live video classrooms, proctored assessments, or child-directed logged-in spaces.</p>
        <h2>Your Rights &amp; Contact</h2>
        <p>You may request access, correction, export, or deletion of your personal data at any time by emailing <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a> or submitting a request on our <a href="/contact">Contact page</a>.</p>
      </article>
    `);
  }

  if (path === "/terms") {
    return renderSsrShell(`
      <article>
        <h1>Terms of Service — Backpack Inc.</h1>
        <p>Effective Date: January 1, 2026 · Governing Law: Federal Republic of Nigeria.</p>
        <p>These Terms of Service govern access to the Backpack learning platform, public course catalogue, Backpack Journal, and institutional management tools for students, instructors, and accredited institutions.</p>
        <h2>Key Terms Summary</h2>
        <ul>
          <li><strong>Eligibility &amp; Accounts:</strong> Institutions and instructors warrant accurate accreditation and credential details; minors participate under school or parental/guardian supervision.</li>
          <li><strong>Content Ownership:</strong> Institutions and educators retain ownership of their original syllabi, lessons, and publications.</li>
          <li><strong>Transparent Tuition &amp; Refunds:</strong> Itemized tuition fees settle directly to verified institutional bank accounts via licensed payment providers, with consumer protection refund review via ${SUPPORT_EMAIL}.</li>
          <li><strong>Public-Page Advertising:</strong> Third-party advertising appears only on public informational pages and never inside logged-in academic classrooms.</li>
        </ul>
        <p>For legal enquiries, contact <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a> or visit our <a href="/contact">Contact page</a>.</p>
      </article>
    `);
  }

  if (path === "/contact") {
    return renderSsrShell(`
      <article>
        <h1>Contact Backpack Inc.</h1>
        <p>Reach our support, institutional onboarding, privacy, legal, or editorial teams.</p>
        <h2>Registered Office &amp; Direct Contact</h2>
        <ul>
          <li><strong>Legal Entity:</strong> ${escapeHtml(LEGAL_ENTITY_NAME)}</li>
          <li><strong>Head Office Address:</strong> ${escapeHtml(PHYSICAL_ADDRESS)}</li>
          <li><strong>Email:</strong> <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a></li>
          <li><strong>Support Hours:</strong> Monday – Friday, 8:00 AM – 6:00 PM WAT (UTC+1)</li>
        </ul>
      </article>
    `);
  }

  return renderSsrShell(`
    <article>
      <h1>Backpack — Pan-African Learning &amp; Organisation Management Platform</h1>
      <p>Explore accredited courses, educational guides, and institutional learning tools across Africa.</p>
    </article>
  `);
}

export function buildRouteHeadInjection(
  rawPathname: string,
  origin: string,
): { title: string; description: string; headTags: string } {
  const meta = getRouteSeoMeta(rawPathname, origin);

  const jsonLdScripts = meta.jsonLd
    .map(
      (schema) =>
        `<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, "\\u003c")}</script>`,
    )
    .join("\n    ");

  const adSenseTags = meta.adSenseEligible
    ? `<meta name="google-adsense-account" content="${ADSENSE_CLIENT_ID}" />
    <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT_ID}" crossorigin="anonymous" data-backpack-adsense="true"></script>`
    : "";

  const headTags = [
    `<link rel="canonical" href="${escapeHtml(meta.canonicalUrl)}" />`,
    `<meta name="robots" content="${escapeHtml(meta.robots)}" />`,
    `<meta property="og:type" content="${meta.ogType}" />`,
    `<meta property="og:url" content="${escapeHtml(meta.canonicalUrl)}" />`,
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(meta.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(meta.description)}" />`,
    jsonLdScripts,
    adSenseTags,
  ]
    .filter(Boolean)
    .join("\n    ");

  return {
    title: meta.title,
    description: meta.description,
    headTags,
  };
}

export function buildSitemapXml(origin: string): string {
  const cleanOrigin = origin.replace(/\/$/, "");
  const today = new Date().toISOString().slice(0, 10);

  const staticUrls = [
    { loc: "/", priority: "1.0", changefreq: "weekly" },
    { loc: "/explore", priority: "0.9", changefreq: "daily" },
    { loc: "/journal", priority: "0.9", changefreq: "weekly" },
    { loc: "/events", priority: "0.8", changefreq: "weekly" },
    { loc: "/about-us", priority: "0.8", changefreq: "monthly" },
    { loc: "/contact", priority: "0.7", changefreq: "monthly" },
    { loc: "/privacy", priority: "0.6", changefreq: "monthly" },
    { loc: "/terms", priority: "0.6", changefreq: "monthly" },
  ];

  const featureUrls = BACKPACK_FEATURES_GUIDE.map((f) => ({
    loc: `/about-us/features/${f.slug}`,
    priority: "0.7",
    changefreq: "monthly",
  }));

  const articleUrls = CURATED_EDITORIAL_ARTICLES.map((a) => ({
    loc: `/journal/${a.id}`,
    priority: "0.8",
    changefreq: "monthly",
    lastmod: a.updatedAt.slice(0, 10),
  }));

  const allUrls = [
    ...staticUrls.map((u) => ({ ...u, lastmod: today })),
    ...featureUrls.map((u) => ({ ...u, lastmod: today })),
    ...articleUrls,
  ];

  const urlNodes = allUrls
    .map(
      (u) => `  <url>
    <loc>${escapeHtml(`${cleanOrigin}${u.loc}`)}</loc>
    <lastmod>${u.lastmod}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`,
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlNodes}
</urlset>
`;
}

export function buildRobotsTxt(origin: string): string {
  const cleanOrigin = origin.replace(/\/$/, "");
  return `User-agent: Mediapartners-Google
Allow: /
Disallow: /dashboard
Disallow: /my-courses
Disallow: /settings
Disallow: /profile
Disallow: /login
Disallow: /signup
Disallow: /admin
Disallow: /super-admin
Disallow: /live
Disallow: /onboard
Disallow: /upload-course
Disallow: /attendance
Disallow: /payroll
Disallow: /report-cards
Disallow: /higher-ed
Disallow: /notifications
Disallow: /lunch
Disallow: /api/

User-agent: *
Allow: /
Disallow: /dashboard
Disallow: /my-courses
Disallow: /settings
Disallow: /profile
Disallow: /login
Disallow: /signup
Disallow: /admin
Disallow: /super-admin
Disallow: /live
Disallow: /onboard
Disallow: /upload-course
Disallow: /attendance
Disallow: /payroll
Disallow: /report-cards
Disallow: /higher-ed
Disallow: /notifications
Disallow: /lunch
Disallow: /journal/manage
Disallow: /journal/create
Disallow: /journal/edit
Disallow: /api/

Sitemap: ${cleanOrigin}/sitemap.xml
`;
}
