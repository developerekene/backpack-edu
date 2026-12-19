import React from "react";
import { Link } from "react-router-dom";
import {
  FileText,
  ShieldCheck,
  Scale,
  Users,
  CreditCard,
  AlertTriangle,
  Globe,
  Mail,
  ArrowRight,
  Building2,
} from "lucide-react";
import Footer from "../components/Footer";

interface TermsSection {
  id: string;
  number: string;
  title: string;
  paragraphs: string[];
  bullets?: string[];
}

const TERMS_SECTIONS: TermsSection[] = [
  {
    id: "acceptance",
    number: "01",
    title: "Acceptance of Terms & Eligibility",
    paragraphs: [
      "Welcome to Backpack, an education technology and institutional learning management platform operated by Backpack Education Technologies Ltd. (“Backpack”, “we”, “us”, or “our”). By accessing our public website, creating an account, enrolling in a course, publishing educational content, or onboarding an educational institution, you agree to be bound by these Terms of Service (“Terms”) and our Privacy Policy.",
      "You must be at least 18 years old—or the age of majority in your jurisdiction—to create an independent instructor or institutional administrator account. Students under the applicable minimum age may only use Backpack under the supervision of a parent, legal guardian, or accredited educational institution that has obtained required parental consent.",
    ],
  },
  {
    id: "accounts-and-roles",
    number: "02",
    title: "User Accounts, Roles & Institutional Governance",
    paragraphs: [
      "Backpack supports distinct account roles, including Students, Instructors, and Educational Institutions (Basic Education Schools, Higher Education Institutions, and Vocational/Training Academies). You are responsible for safeguarding your login credentials and for all activity conducted under your account.",
    ],
    bullets: [
      "Institutions warrant that they are legitimate educational providers and that all registration, accreditation, bank settlement, and curriculum records submitted during onboarding are truthful and current.",
      "Instructors warrant that they hold the necessary authority or qualifications to teach assigned courses and agree to uphold student confidentiality and safeguarding standards.",
      "Students agree to provide accurate identity information, abide by their school’s academic honour code, and refrain from sharing gated course access credentials with unauthorised third parties.",
    ],
  },
  {
    id: "content-and-ip",
    number: "03",
    title: "Educational Content, Ownership & Editorial Standards",
    paragraphs: [
      "Institutions, instructors, and learners retain ownership of the original syllabi, lecture notes, assignments, journal articles, and media they upload to Backpack. By posting content to the Platform, you grant Backpack a limited, worldwide, non-exclusive, royalty-free licence to host, format, transmit, display, and back up your content solely as necessary to operate and promote the services you configure (including public catalogue listings or public Backpack Journal articles when you select Public visibility).",
      "All Backpack platform software, trademarks, documentation, and Backpack Editorial Desk articles are the intellectual property of Backpack Education Technologies Ltd. and may not be scraped, redistributed, or resold without prior written authorisation.",
    ],
  },
  {
    id: "payments-and-refunds",
    number: "04",
    title: "Tuition Payments, Settlements & Refund Policy",
    paragraphs: [
      "Paid courses, institutional fees, and voluntary vocational scholarships are processed through licensed payment service providers (including Paystack). Prior to completing any payment, the full itemized cost—including tuition, applicable processing charges, and instalment schedules—is displayed transparently.",
    ],
    bullets: [
      "Tuition revenue settles directly to the verified institutional payout bank account designated by the teaching organisation, in accordance with applicable regional banking regulations.",
      "Refund requests for cancelled courses, material curriculum discrepancies, or duplicate transactions are handled fairly in line with the Federal Competition and Consumer Protection Act (FCCPA 2018) of Nigeria and applicable consumer protection laws.",
      "To initiate a billing enquiry or refund review, contact hello@backpack-edu.com with your transaction reference within 14 days of the transaction.",
    ],
  },
  {
    id: "acceptable-use",
    number: "05",
    title: "Acceptable Use & Academic Integrity",
    paragraphs: [
      "To maintain a safe, trustworthy learning environment for minors, university learners, and educators, you agree not to misuse the Platform. Specifically, you must not:",
    ],
    bullets: [
      "Upload unlawful, defamatory, hateful, sexually explicit, plagiarized, or copyright-infringing content.",
      "Impersonate an accredited school, university, examination body, or another individual, or falsify report cards, transcripts, or certificates.",
      "Attempt to bypass exam proctoring, access another institution’s private records, scrape user data, or disrupt live video classrooms.",
      "Use the Platform to distribute spam, deceptive financial schemes, malware, or unauthorised commercial solicitations.",
    ],
  },
  {
    id: "advertising-and-third-party",
    number: "06",
    title: "Public Informational Pages, Advertising & Third-Party Links",
    paragraphs: [
      "To help keep Backpack’s educational guides, public course directory, and institutional tools accessible, Backpack may display third-party advertisements (such as Google AdSense) strictly on public informational pages. Advertising scripts are never displayed inside signed-in student dashboards, live classrooms, proctored assessments, or restricted institutional workspaces.",
      "Our public pages may also contain links to third-party educational resources, accreditation bodies, or payment gateways. Backpack is not responsible for the content or practices of external websites outside our control. See our Privacy Policy for full disclosures on advertising cookies and opt-out choices.",
    ],
  },
  {
    id: "termination-and-suspension",
    number: "07",
    title: "Moderation, Account Suspension & Termination",
    paragraphs: [
      "You may discontinue using Backpack or request deletion of your account at any time by emailing hello@backpack-edu.com. Backpack reserves the right to review reported abuse, remove policy-violating posts or courses, or suspend accounts that breach these Terms, infringe third-party rights, or pose a risk to learner safety.",
      "Where an institution’s account is closed, Backpack will work in good faith to allow reasonable export of non-prohibited academic records where required by applicable education regulations.",
    ],
  },
  {
    id: "disclaimers-and-liability",
    number: "08",
    title: "Disclaimers & Limitation of Liability",
    paragraphs: [
      "Backpack provides the Platform on an “as is” and “as available” basis. While we maintain rigorous engineering reliability and verify institutional documentation submitted during onboarding, individual institutions and instructors remain solely responsible for curriculum accreditation, instructional quality, grading decisions, and diploma conferral.",
      "To the fullest extent permitted by applicable law, Backpack Education Technologies Ltd. and its officers, engineers, and affiliates shall not be liable for indirect, incidental, special, or consequential damages arising from network outages, third-party payment delays, or user-generated content.",
    ],
  },
  {
    id: "governing-law",
    number: "09",
    title: "Governing Law, Dispute Resolution & Updates",
    paragraphs: [
      "These Terms are governed by and construed in accordance with the laws of the Federal Republic of Nigeria, without regard to conflict-of-law principles. Any dispute arising out of these Terms shall first be submitted in writing to hello@backpack-edu.com for good-faith resolution within 30 days before initiating formal proceedings in a court of competent jurisdiction in Nigeria.",
      "We may update these Terms periodically to reflect new platform capabilities or regulatory obligations. Material updates will be posted on this page with an updated effective date.",
    ],
  },
];

const TermsOfService: React.FC = () => {
  return (
    <div className="space-y-10 pb-12">
      <section className="rounded-3xl border border-[#d6e9f8] dark:border-[#1e3a52] bg-gradient-to-br from-[#f0f7fd] via-white to-white dark:from-[#0f2231] dark:via-[#0d1d2b] dark:to-[#0a1824] p-6 sm:p-10 shadow-xs">
        <div className="max-w-3xl space-y-4">
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0078d4] dark:text-[#04a4ec] font-heading">
            <Scale className="w-4 h-4" />
            <span>Legal &amp; Platform Governance</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold font-heading tracking-tight text-slate-900 dark:text-white">
            Terms of Service
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed font-body">
            These Terms govern your access to the Backpack learning platform, public educational
            directory, Backpack Journal, and institutional administration tools operated by Backpack
            Education Technologies Ltd.
          </p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs text-slate-500 dark:text-slate-400 font-body">
            <span className="inline-flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-[#0078d4] dark:text-[#04a4ec]" />
              Effective Date: January 1, 2026
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-[#0078d4] dark:text-[#04a4ec]" />
              Jurisdiction: Federal Republic of Nigeria
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-[#0078d4] dark:text-[#04a4ec]" />
              Backpack Education Technologies Ltd.
            </span>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <aside className="lg:col-span-4 lg:sticky lg:top-24 space-y-5">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white dark:bg-slate-800/80 p-5 space-y-3 shadow-xs">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 font-heading">
              Contents
            </h2>
            <nav aria-label="Terms of Service sections" className="space-y-1">
              {TERMS_SECTIONS.map((sec) => (
                <a
                  key={sec.id}
                  href={`#${sec.id}`}
                  className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-[#f0f7fd] dark:hover:bg-[#132838] hover:text-[#0078d4] dark:hover:text-[#04a4ec] transition"
                >
                  <span className="font-mono text-[11px] text-slate-400">{sec.number}</span>
                  <span className="truncate">{sec.title}</span>
                </a>
              ))}
            </nav>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white dark:bg-slate-800/80 p-5 space-y-3 shadow-xs text-xs text-slate-600 dark:text-slate-300">
            <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white font-heading">
              <ShieldCheck className="w-4 h-4 text-[#0078d4] dark:text-[#04a4ec]" />
              <span>Related Legal &amp; Trust Pages</span>
            </div>
            <ul className="space-y-2">
              <li>
                <Link to="/privacy" className="text-[#0078d4] dark:text-[#04a4ec] hover:underline font-medium">
                  Privacy Policy &amp; Cookies Disclosure →
                </Link>
              </li>
              <li>
                <Link to="/about-us" className="text-[#0078d4] dark:text-[#04a4ec] hover:underline font-medium">
                  About Us &amp; Corporate Registration →
                </Link>
              </li>
              <li>
                <Link to="/contact" className="text-[#0078d4] dark:text-[#04a4ec] hover:underline font-medium">
                  Contact &amp; Legal Enquiries →
                </Link>
              </li>
            </ul>
          </div>
        </aside>

        <div className="lg:col-span-8 space-y-6">
          {TERMS_SECTIONS.map((sec) => (
            <section
              key={sec.id}
              id={sec.id}
              className="scroll-mt-24 rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white dark:bg-slate-800/70 p-6 sm:p-8 space-y-4 shadow-xs"
            >
              <div className="flex items-center gap-3">
                <span className="w-8 h-8 rounded-xl bg-[#f0f7fd] dark:bg-[#132838] border border-[#d6e9f8] dark:border-[#1e3a52] text-[#0078d4] dark:text-[#04a4ec] text-xs font-bold font-mono flex items-center justify-center shrink-0">
                  {sec.number}
                </span>
                <h2 className="text-lg sm:text-xl font-bold font-heading text-slate-900 dark:text-white">
                  {sec.title}
                </h2>
              </div>

              <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed font-body">
                {sec.paragraphs.map((p, idx) => (
                  <p key={idx}>{p}</p>
                ))}
              </div>

              {sec.bullets && sec.bullets.length > 0 && (
                <ul className="space-y-2 pt-1 text-sm text-slate-600 dark:text-slate-300 leading-relaxed font-body list-disc pl-5">
                  {sec.bullets.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}

          <section className="rounded-2xl border border-[#d6e9f8] dark:border-[#1e3a52] bg-[#f0f7fd]/80 dark:bg-[#0f2231] p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0078d4] dark:text-[#04a4ec] font-heading">
                <Mail className="w-4 h-4" />
                <span>Legal &amp; Compliance Desk</span>
              </div>
              <h3 className="text-lg font-bold font-heading text-slate-900 dark:text-white">
                Questions about these Terms?
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-body">
                Backpack Education Technologies Ltd. · Plot 14, Independence Layout, Enugu, Nigeria ·{" "}
                <a href="mailto:hello@backpack-edu.com" className="text-[#0078d4] dark:text-[#04a4ec] font-semibold hover:underline">
                  hello@backpack-edu.com
                </a>
              </p>
            </div>
            <Link
              to="/contact"
              className="shrink-0 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs sm:text-sm font-bold font-heading transition"
            >
              <span>Contact Us</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </section>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white dark:bg-slate-800/60 p-4 flex items-start gap-3">
          <Users className="w-5 h-5 text-[#0078d4] dark:text-[#04a4ec] shrink-0 mt-0.5" />
          <div className="text-xs">
            <div className="font-bold text-slate-900 dark:text-white font-heading">Institution &amp; Learner Fairness</div>
            <p className="text-slate-500 dark:text-slate-400 mt-0.5">Clear rights for schools, teachers, parents, and students.</p>
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white dark:bg-slate-800/60 p-4 flex items-start gap-3">
          <CreditCard className="w-5 h-5 text-[#0078d4] dark:text-[#04a4ec] shrink-0 mt-0.5" />
          <div className="text-xs">
            <div className="font-bold text-slate-900 dark:text-white font-heading">Transparent Pricing</div>
            <p className="text-slate-500 dark:text-slate-400 mt-0.5">Itemized tuition disclosures and verifiable digital receipts.</p>
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white dark:bg-slate-800/60 p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-[#0078d4] dark:text-[#04a4ec] shrink-0 mt-0.5" />
          <div className="text-xs">
            <div className="font-bold text-slate-900 dark:text-white font-heading">Abuse &amp; Copyright Reporting</div>
            <p className="text-slate-500 dark:text-slate-400 mt-0.5">Prompt review of academic integrity and takedown requests.</p>
          </div>
        </div>
      </div>

      <Footer />
    </div>
  );
};

export default TermsOfService;
