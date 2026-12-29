import React, { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Send, Star, X } from "lucide-react";
import { useAuth } from "../../store/AuthContext";
import { useAppContext } from "../../store/AppContext";
import { useEventContext } from "../../store/EventContext";
import { doesOrgMatchId } from "../../lib/orgPermissions";
import {
  markEntityReviewed,
  setEntityReviewDontShowAgain,
  setPlatformTestimonialDontShowAgain,
  shouldShowEntityReviewPrompt,
  shouldShowPlatformTestimonialPrompt,
  submitPlatformTestimonial,
  subscribeFeedbackPrompts,
  subscribeTestimonials,
  type FeedbackPromptRequest,
  type TestimonialItem,
} from "../../lib/testimonials";

const RATING_LABELS: Record<number, string> = {
  1: "Needs improvement",
  2: "Fair",
  3: "Good",
  4: "Very good",
  5: "Excellent",
};

/**
 * Global contextual feedback & review modal mounted in AppShell:
 * 1. Prompts hosts, organisations, and staff to submit a Backpack platform testimonial
 *    after ending an event, ending a live class, or completing course setup — unless
 *    they already rated Backpack or selected "Don't show again".
 * 2. Prompts students and participants to review the course or event they attended —
 *    unless they already reviewed that course/event or selected "Don't show again".
 */
export const FeedbackPromptModal: React.FC = () => {
  const { currentUser, firebaseUser } = useAuth();
  const { courses, organizations, orgMembers, addCourseReview } = useAppContext();
  const { events, addEventReview } = useEventContext();

  const [testimonials, setTestimonials] = useState<TestimonialItem[]>([]);
  const [activePrompt, setActivePrompt] = useState<FeedbackPromptRequest | null>(null);

  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [roleOrHeadline, setRoleOrHeadline] = useState<string>("");
  const [message, setMessage] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);

  // Keep live platform testimonials synced so we know if the current user already rated
  useEffect(() => {
    return subscribeTestimonials(setTestimonials);
  }, []);

  // Derive a clean default role + institution label for host/staff testimonials
  const defaultUserRoleLabel = useMemo(() => {
    if (!currentUser) return "";
    const matchedOrg = organizations.find(
      (o) =>
        !o.isDeleted &&
        (doesOrgMatchId(o, currentUser.orgId) ||
          o.ownerId === currentUser.id ||
          orgMembers.some(
            (m) =>
              doesOrgMatchId(o, m.orgId) &&
              (m.userId === currentUser.id ||
                (currentUser.email &&
                  m.email?.toLowerCase() === currentUser.email.toLowerCase())),
          )),
    );
    const baseRole =
      currentUser.role === "organization"
        ? "Administrator"
        : currentUser.role === "instructor"
          ? "Instructor"
          : "Host";
    return matchedOrg?.name ? `${baseRole} · ${matchedOrg.name}` : baseRole;
  }, [currentUser, organizations, orgMembers]);

  // Listen to global prompt requests and gate against already-rated / "don't show again" state
  useEffect(() => {
    return subscribeFeedbackPrompts((request) => {
      if (!currentUser?.id) return;

      if (request.kind === "platform_testimonial") {
        const eligible = shouldShowPlatformTestimonialPrompt({
          userId: currentUser.id,
          authUid: firebaseUser?.uid,
          testimonials,
        });
        if (!eligible) return;

        setRating(5);
        setHoverRating(0);
        setRoleOrHeadline(defaultUserRoleLabel);
        setMessage("");
        setError(null);
        setSubmittedMessage(null);
        setActivePrompt(request);
        return;
      }

      if (request.kind === "course_review") {
        const course = courses.find((c) => c.id === request.courseId);
        const eligible = shouldShowEntityReviewPrompt({
          userId: currentUser.id,
          targetType: "course",
          targetId: request.courseId,
          existingReviews: course?.reviews || [],
        });
        if (!eligible) return;

        setRating(5);
        setHoverRating(0);
        setRoleOrHeadline("");
        setMessage("");
        setError(null);
        setSubmittedMessage(null);
        setActivePrompt(request);
        return;
      }

      if (request.kind === "event_review") {
        const event = events.find((e) => e.id === request.eventId);
        const eligible = shouldShowEntityReviewPrompt({
          userId: currentUser.id,
          targetType: "event",
          targetId: request.eventId,
          existingReviews: event?.reviews || [],
        });
        if (!eligible) return;

        setRating(5);
        setHoverRating(0);
        setRoleOrHeadline("");
        setMessage("");
        setError(null);
        setSubmittedMessage(null);
        setActivePrompt(request);
      }
    });
  }, [
    currentUser?.id,
    firebaseUser?.uid,
    testimonials,
    courses,
    events,
    defaultUserRoleLabel,
  ]);

  // Escape key closes the prompt cleanly
  useEffect(() => {
    if (!activePrompt) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && !isSubmitting) {
        setActivePrompt(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activePrompt, isSubmitting]);

  if (!activePrompt || !currentUser) return null;

  const displayRating = hoverRating || rating;

  const handleCloseTemporary = () => {
    if (isSubmitting) return;
    setActivePrompt(null);
  };

  const handleDontShowAgain = () => {
    if (isSubmitting) return;
    if (activePrompt.kind === "platform_testimonial") {
      setPlatformTestimonialDontShowAgain(currentUser.id);
      if (firebaseUser?.uid && firebaseUser.uid !== currentUser.id) {
        setPlatformTestimonialDontShowAgain(firebaseUser.uid);
      }
    } else if (activePrompt.kind === "course_review") {
      setEntityReviewDontShowAgain(currentUser.id, "course", activePrompt.courseId);
    } else if (activePrompt.kind === "event_review") {
      setEntityReviewDontShowAgain(currentUser.id, "event", activePrompt.eventId);
    }
    setActivePrompt(null);
  };

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (isSubmitting) return;
    const cleanText = message.trim();
    if (!cleanText) {
      setError(
        activePrompt.kind === "platform_testimonial"
          ? "Please share a quick note about your experience with Backpack."
          : "Please share a short review comment before submitting.",
      );
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      if (activePrompt.kind === "platform_testimonial") {
        await submitPlatformTestimonial({
          userId: currentUser.id,
          name: currentUser.name || currentUser.email || "Backpack Member",
          role: roleOrHeadline.trim() || defaultUserRoleLabel || "Educator",
          rating,
          message: cleanText,
          contextType: activePrompt.context,
        });
        setSubmittedMessage("Thank you! Your testimonial is now live on Backpack.");
      } else if (activePrompt.kind === "course_review") {
        await addCourseReview(activePrompt.courseId, {
          rating,
          title: roleOrHeadline.trim() || `${rating}-Star Course Review`,
          comment: cleanText,
          verified: true,
        });
        markEntityReviewed(currentUser.id, "course", activePrompt.courseId);
        setSubmittedMessage("Thank you! Your course review has been published.");
      } else if (activePrompt.kind === "event_review") {
        await addEventReview(activePrompt.eventId, {
          rating,
          title: roleOrHeadline.trim() || `${rating}-Star Event Review`,
          comment: cleanText,
          verified: true,
        });
        markEntityReviewed(currentUser.id, "event", activePrompt.eventId);
        setSubmittedMessage("Thank you! Your event review has been published.");
      }

      window.setTimeout(() => {
        setActivePrompt(null);
        setSubmittedMessage(null);
      }, 1300);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not save your feedback right now. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const copy = (() => {
    if (activePrompt.kind === "platform_testimonial") {
      if (activePrompt.context === "event_ended") {
        return {
          kicker: "Backpack Testimonial",
          title: "How did your live event go?",
          subtitle: activePrompt.sessionTitle
            ? `You just wrapped up "${activePrompt.sessionTitle}". Rate your experience hosting on Backpack.`
            : "You just wrapped up your live event. Rate your experience hosting on Backpack.",
          fieldLabel: "Your Role / Organization",
          fieldPlaceholder: "e.g. Event Host · Tech Community",
          textareaLabel: "Your Testimonial",
          textareaPlaceholder:
            "What worked well for you while hosting on Backpack?",
          submitLabel: "Publish Testimonial",
        };
      }
      if (activePrompt.context === "course_setup") {
        return {
          kicker: "Backpack Testimonial",
          title: "Course setup complete",
          subtitle: activePrompt.sessionTitle
            ? `"${activePrompt.sessionTitle}" has been created. How smooth was setting up your course on Backpack?`
            : "Your course has been created. How smooth was setting up your course on Backpack?",
          fieldLabel: "Your Role / Institution",
          fieldPlaceholder: "e.g. School Administrator · Horizon Academy",
          textareaLabel: "Your Testimonial",
          textareaPlaceholder:
            "Share what you think of course creation and school management on Backpack.",
          submitLabel: "Publish Testimonial",
        };
      }
      return {
        kicker: "Backpack Testimonial",
        title: "How did your live class go?",
        subtitle: activePrompt.sessionTitle
          ? `You just ended "${activePrompt.sessionTitle}". Share a quick rating for Backpack.`
          : "You just ended your live class. Share a quick rating for Backpack.",
        fieldLabel: "Your Role / Institution",
        fieldPlaceholder: "e.g. Physics Instructor · Lagos Academy",
        textareaLabel: "Your Testimonial",
        textareaPlaceholder:
          "How has Backpack supported your live classes and teaching workflow?",
        submitLabel: "Publish Testimonial",
      };
    }

    if (activePrompt.kind === "course_review") {
      return {
        kicker: "Course Review",
        title: `Rate "${activePrompt.courseTitle}"`,
        subtitle:
          "Share your feedback from this course to help instructors improve and guide other students.",
        fieldLabel: "Review Headline (Optional)",
        fieldPlaceholder: "e.g. Clear explanations and helpful live session",
        textareaLabel: "Your Review",
        textareaPlaceholder:
          "What did you learn or appreciate most about this course?",
        submitLabel: "Submit Review",
      };
    }

    return {
      kicker: "Event Review",
      title: `Rate "${activePrompt.eventTitle}"`,
      subtitle:
        "Share your takeaway from this live event to help the organizer and future participants.",
      fieldLabel: "Review Headline (Optional)",
      fieldPlaceholder: "e.g. Engaging session with great Q&A",
      textareaLabel: "Your Review",
      textareaPlaceholder:
        "How was the speaker, pacing, and overall event experience?",
      submitLabel: "Submit Review",
    };
  })();

  return (
    <div
      className="fixed inset-0 z-[10020] bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bp-feedback-prompt-title"
    >
      <div className="bg-white dark:bg-[#0f2231] rounded-2xl max-w-lg w-full border border-slate-200 dark:border-[#1e3a52] shadow-2xl p-6 space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-semibold text-[#0078d4] dark:text-[#38bdf8]">
              {copy.kicker}
            </p>
            <h3
              id="bp-feedback-prompt-title"
              className="text-lg font-bold text-slate-900 dark:text-white leading-snug break-words"
            >
              {copy.title}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {copy.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={handleCloseTemporary}
            disabled={isSubmitting}
            aria-label="Close rating prompt"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {submittedMessage ? (
          <div className="py-8 px-4 text-center space-y-3">
            <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-500" />
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              {submittedMessage}
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Star Rating Selector */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Your Rating
                </label>
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                  {displayRating} / 5 · {RATING_LABELS[displayRating]}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    onMouseEnter={() => setHoverRating(star)}
                    onMouseLeave={() => setHoverRating(0)}
                    aria-label={`Rate ${star} out of 5 stars`}
                    className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-amber-50 dark:hover:bg-amber-500/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0078d4]"
                  >
                    <Star
                      className={`w-6 h-6 transition-transform ${
                        star <= displayRating
                          ? "text-amber-500 fill-amber-500 scale-105"
                          : "text-slate-300 dark:text-slate-600"
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>

            {/* Role or Review Headline */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {copy.fieldLabel}
              </label>
              <input
                type="text"
                value={roleOrHeadline}
                onChange={(e) => setRoleOrHeadline(e.target.value)}
                placeholder={copy.fieldPlaceholder}
                maxLength={120}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#1e3a52] bg-slate-50 dark:bg-[#132838] text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0078d4]/40"
              />
            </div>

            {/* Review / Testimonial Text */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {copy.textareaLabel}
              </label>
              <textarea
                rows={4}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={copy.textareaPlaceholder}
                maxLength={800}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#1e3a52] bg-slate-50 dark:bg-[#132838] text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0078d4]/40 resize-none"
              />
            </div>

            {error && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {error}
              </p>
            )}

            {/* Footer Controls */}
            <div className="pt-2 border-t border-slate-100 dark:border-[#1e3a52] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
              <button
                type="button"
                onClick={handleDontShowAgain}
                disabled={isSubmitting}
                className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 underline underline-offset-4 text-left sm:text-center py-2 cursor-pointer disabled:opacity-50"
              >
                Don&apos;t show again
              </button>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleCloseTemporary}
                  disabled={isSubmitting}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-[#1a384f] hover:bg-slate-200 dark:hover:bg-[#234763] text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  Not now
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-1 sm:flex-initial px-5 py-2.5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isSubmitting ? "Saving..." : copy.submitLabel}</span>
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
