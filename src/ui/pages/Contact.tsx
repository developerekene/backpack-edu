import React, { useState } from "react";
import { Link } from "react-router-dom";
import {
  Mail,
  MapPin,
  Clock,
  Building2,
  Send,
  CheckCircle2,
  ShieldCheck,
  BookOpen,
  Scale,
  AlertCircle,
} from "lucide-react";
import Footer from "../components/Footer";
import { APP_VERSION } from "../../lib/appVersion";

const DEPARTMENTS = [
  { value: "general", label: "General Support & Platform Help" },
  { value: "institutions", label: "School & University Onboarding" },
  { value: "privacy", label: "Privacy, Cookies & Data Protection" },
  { value: "editorial", label: "Backpack Journal & Editorial Desk" },
  { value: "legal", label: "Legal, Compliance & Billing Disputes" },
];

const Contact: React.FC = () => {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [organization, setOrganization] = useState("");
  const [department, setDepartment] = useState("general");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ticketRef, setTicketRef] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim() || !email.trim() || !subject.trim() || !message.trim()) {
      setError("Please complete all required fields before sending your enquiry.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          organization: organization.trim(),
          department,
          subject: subject.trim(),
          message: message.trim(),
          appVersion: APP_VERSION,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "Unable to submit your message right now.");
      }
      setTicketRef(data.referenceId || "BP-INQ");
      setName("");
      setEmail("");
      setOrganization("");
      setSubject("");
      setMessage("");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to send message.";
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-10 pb-12">
      <section className="rounded-3xl border border-[#d6e9f8] dark:border-[#1e3a52] bg-gradient-to-br from-[#f0f7fd] via-white to-white dark:from-[#0f2231] dark:via-[#0d1d2b] dark:to-[#0a1824] p-6 sm:p-10 shadow-xs">
        <div className="max-w-3xl space-y-3">
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0078d4] dark:text-[#04a4ec] font-heading">
            <Mail className="w-4 h-4" />
            <span>Contact &amp; Institutional Support</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold font-heading tracking-tight text-slate-900 dark:text-white">
            Get in Touch with Backpack
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed font-body">
            Whether you represent a school, university, vocational academy, learner, parent, or
            editorial partner, our team responds to all enquiries within 1–2 business days.
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 space-y-5">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white dark:bg-slate-800/80 p-6 space-y-5 shadow-xs">
            <h2 className="text-base font-bold font-heading text-slate-900 dark:text-white">
              Registered Business &amp; Office Details
            </h2>

            <div className="space-y-4 text-xs sm:text-sm font-body text-slate-600 dark:text-slate-300">
              <div className="flex items-start gap-3">
                <Building2 className="w-4 h-4 text-[#0078d4] dark:text-[#04a4ec] shrink-0 mt-1" />
                <div>
                  <div className="font-bold text-slate-900 dark:text-white font-heading">
                    Legal Entity
                  </div>
                  <p className="mt-0.5">
                    Backpack Education Technologies Ltd. (operating as Backpack Education Inc.)
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Registered with the Corporate Affairs Commission (CAC), Federal Republic of Nigeria.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <MapPin className="w-4 h-4 text-[#0078d4] dark:text-[#04a4ec] shrink-0 mt-1" />
                <div>
                  <div className="font-bold text-slate-900 dark:text-white font-heading">
                    Physical Office Address
                  </div>
                  <p className="mt-0.5">
                    Plot 14, Independence Layout, Enugu, Enugu State, Nigeria
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Lagos Liaison Office: Admiralty Way, Lekki Phase 1, Lagos, Nigeria
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Mail className="w-4 h-4 text-[#0078d4] dark:text-[#04a4ec] shrink-0 mt-1" />
                <div>
                  <div className="font-bold text-slate-900 dark:text-white font-heading">
                    Direct Email Channels
                  </div>
                  <ul className="mt-1 space-y-1 text-xs sm:text-sm">
                    <li>
                      Support &amp; General:{" "}
                      <a
                        href="mailto:hello@backpack-edu.com"
                        className="text-[#0078d4] dark:text-[#04a4ec] font-semibold hover:underline"
                      >
                        hello@backpack-edu.com
                      </a>
                    </li>
                    <li>
                      Privacy &amp; Data Rights:{" "}
                      <a
                        href="mailto:hello@backpack-edu.com?subject=Privacy%20Inquiry"
                        className="text-[#0078d4] dark:text-[#04a4ec] font-semibold hover:underline"
                      >
                        hello@backpack-edu.com (Subject: Privacy)
                      </a>
                    </li>
                    <li>
                      Editorial &amp; Press:{" "}
                      <a
                        href="mailto:hello@backpack-edu.com?subject=Editorial%20Desk"
                        className="text-[#0078d4] dark:text-[#04a4ec] font-semibold hover:underline"
                      >
                        hello@backpack-edu.com (Subject: Editorial)
                      </a>
                    </li>
                  </ul>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Clock className="w-4 h-4 text-[#0078d4] dark:text-[#04a4ec] shrink-0 mt-1" />
                <div>
                  <div className="font-bold text-slate-900 dark:text-white font-heading">
                    Support Hours
                  </div>
                  <p className="mt-0.5">Monday – Friday, 8:00 AM – 6:00 PM WAT (UTC+1)</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    48-hour guaranteed response acknowledgement for billing and privacy requests.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white dark:bg-slate-800/80 p-6 space-y-3 shadow-xs">
            <h3 className="text-sm font-bold font-heading text-slate-900 dark:text-white">
              Helpful Self-Service Resources
            </h3>
            <div className="space-y-2 text-xs font-body">
              <Link
                to="/about-us#how-it-works"
                className="flex items-center gap-2 text-[#0078d4] dark:text-[#04a4ec] hover:underline font-semibold"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Platform User Guides &amp; Feature Documentation</span>
              </Link>
              <Link
                to="/privacy"
                className="flex items-center gap-2 text-[#0078d4] dark:text-[#04a4ec] hover:underline font-semibold"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Privacy Policy, Cookies &amp; Advertising Disclosures</span>
              </Link>
              <Link
                to="/terms"
                className="flex items-center gap-2 text-[#0078d4] dark:text-[#04a4ec] hover:underline font-semibold"
              >
                <Scale className="w-3.5 h-3.5" />
                <span>Terms of Service &amp; Refund Guidelines</span>
              </Link>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white dark:bg-slate-800/80 p-6 sm:p-8 shadow-xs">
            <h2 className="text-lg sm:text-xl font-bold font-heading text-slate-900 dark:text-white mb-1">
              Send Us a Message
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-body mb-6">
              Submit your enquiry below and our team will follow up via email.
            </p>

            {ticketRef && (
              <div className="mb-6 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/30 p-4 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div className="text-xs sm:text-sm text-emerald-800 dark:text-emerald-200 font-body">
                  <div className="font-bold font-heading">Message Received (Ref: {ticketRef})</div>
                  <p className="mt-0.5">
                    Thank you for contacting Backpack Education Technologies Ltd. Our support team
                    has logged your request and will reply within 48 hours.
                  </p>
                </div>
              </div>
            )}

            {error && (
              <div className="mb-5 rounded-xl border border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-red-950/30 p-3.5 flex items-center gap-2.5 text-xs sm:text-sm text-red-700 dark:text-red-300">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="contact-name"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-200 font-heading mb-1.5"
                  >
                    Full Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="contact-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Dr. Adaora Nwachukwu"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#0078d4]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="contact-email"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-200 font-heading mb-1.5"
                  >
                    Email Address <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="contact-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@institution.edu"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#0078d4]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="contact-org"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-200 font-heading mb-1.5"
                  >
                    School / Organisation (Optional)
                  </label>
                  <input
                    id="contact-org"
                    type="text"
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                    placeholder="e.g. Greenfield Secondary School"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#0078d4]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="contact-dept"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-200 font-heading mb-1.5"
                  >
                    Department
                  </label>
                  <select
                    id="contact-dept"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#0078d4]"
                  >
                    {DEPARTMENTS.map((dept) => (
                      <option key={dept.value} value={dept.value}>
                        {dept.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="contact-subject"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-200 font-heading mb-1.5"
                >
                  Subject <span className="text-red-500">*</span>
                </label>
                <input
                  id="contact-subject"
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="How can our team assist you?"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#0078d4]"
                />
              </div>

              <div>
                <label
                  htmlFor="contact-message"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-200 font-heading mb-1.5"
                >
                  Message <span className="text-red-500">*</span>
                </label>
                <textarea
                  id="contact-message"
                  rows={5}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Please share details about your question, institution, or request..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#0078d4] resize-y"
                />
              </div>

              <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-body">
                  By submitting this form, you agree to our{" "}
                  <Link to="/privacy" className="text-[#0078d4] dark:text-[#04a4ec] hover:underline">
                    Privacy Policy
                  </Link>
                  .
                </p>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-60 text-white text-sm font-bold font-heading transition shadow-xs cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>{submitting ? "Sending..." : "Send Message"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>

      <Footer />
    </div>
  );
};

export default Contact;
