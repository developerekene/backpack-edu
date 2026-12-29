import React from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Layers,
  Users,
} from "lucide-react";
import Footer from "../components/Footer";
import {
  BACKPACK_FEATURES_GUIDE,
  getFeatureGuideBySlug,
} from "../../data/backpackFeaturesGuide";
import {
  FEATURE_ACCENT_STYLES,
  FEATURE_ICON_MAP,
} from "../../data/backpackFeatureVisuals";

const FeatureDetailsPage: React.FC = () => {
  const { featureSlug } = useParams<{ featureSlug: string }>();
  const feature = getFeatureGuideBySlug(featureSlug);

  if (!feature) {
    return (
      <div className="w-full text-slate-900 dark:text-slate-100 flex flex-col">
        <div className="max-w-3xl mx-auto px-4 py-20 text-center space-y-5">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#d6e9f8]/70 dark:bg-[#0f2231] border border-[#0078d4]/20 flex items-center justify-center text-[#0078d4] dark:text-[#04a4ec]">
            <Layers className="w-7 h-7" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold font-heading text-slate-900 dark:text-white">
            Feature Guide Not Found
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 font-body">
            The Backpack feature you requested could not be found. Browse the full list of platform features on our About Us page.
          </p>
          <div className="pt-2">
            <Link
              to="/about-us?tab=features#how-it-works"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-sm font-semibold font-heading transition shadow-xs"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Features</span>
            </Link>
          </div>
        </div>
        <div className="max-w-7xl mx-auto px-3.5 sm:px-6 w-full">
          <Footer />
        </div>
      </div>
    );
  }

  const IconComponent = FEATURE_ICON_MAP[feature.icon];
  const styles = FEATURE_ACCENT_STYLES[feature.accent];
  const currentIndex = BACKPACK_FEATURES_GUIDE.findIndex((f) => f.slug === feature.slug);
  const prevFeature =
    currentIndex > 0
      ? BACKPACK_FEATURES_GUIDE[currentIndex - 1]
      : BACKPACK_FEATURES_GUIDE[BACKPACK_FEATURES_GUIDE.length - 1];
  const nextFeature =
    currentIndex < BACKPACK_FEATURES_GUIDE.length - 1
      ? BACKPACK_FEATURES_GUIDE[currentIndex + 1]
      : BACKPACK_FEATURES_GUIDE[0];

  const totalFunctionalityCount = feature.functionalities.reduce(
    (sum, group) => sum + group.items.length,
    0,
  );

  return (
    <div className="w-full text-slate-900 dark:text-slate-100 flex flex-col">
      {/* 1. FEATURE HERO HEADER */}
      <section className="relative w-full overflow-hidden pt-8 pb-12 sm:pt-12 sm:pb-16 border-b border-[#d6e9f8] dark:border-[#1e3a52] bg-gradient-to-b from-[#f0f7fd]/90 via-white to-white dark:from-[#0f2231]/30 dark:via-[#0a1824] dark:to-[#0a1824]">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-7xl h-full pointer-events-none -z-10 overflow-hidden">
          <div className="absolute top-[-15%] left-1/2 -translate-x-1/2 w-[800px] h-[360px] bg-gradient-to-b from-[#d6e9f8]/70 via-[#0078d4]/10 to-transparent dark:from-[#0078d4]/20 dark:via-[#0f2231]/30 dark:to-transparent rounded-full blur-3xl opacity-80" />
        </div>

        <div className="relative max-w-7xl mx-auto px-3.5 sm:px-6 space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <Link
              to="/about-us?tab=features#how-it-works"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white dark:bg-[#0f2231] hover:bg-slate-50 dark:hover:bg-[#1a384f] text-slate-700 dark:text-slate-200 border border-[#d6e9f8] dark:border-[#1e3a52] text-xs sm:text-sm font-semibold font-heading transition shadow-2xs whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4 text-[#0078d4] dark:text-[#04a4ec]" />
              <span>Back to Features</span>
            </Link>

            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-heading tabular-nums">
              <span>
                Feature {feature.number} of{" "}
                {String(BACKPACK_FEATURES_GUIDE.length).padStart(2, "0")}
              </span>
              <span aria-hidden="true">·</span>
              <span>{feature.category}</span>
              <span aria-hidden="true">·</span>
              <span>{totalFunctionalityCount} Functionalities</span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-8 space-y-5">
              <div className="flex items-center gap-4">
                <div
                  className={`w-14 h-14 rounded-2xl border flex items-center justify-center shrink-0 ${styles.iconBox}`}
                >
                  <IconComponent className="w-7 h-7" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold font-heading text-slate-500 dark:text-slate-400">
                    <span className={styles.accentText}>{feature.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>Available to {feature.availableTo.join(", ")}</span>
                  </div>
                  <h1 className="mt-1 text-2xl sm:text-4xl font-extrabold font-heading tracking-tight text-slate-900 dark:text-white leading-tight [text-wrap:balance]">
                    {feature.title}
                  </h1>
                </div>
              </div>

              <p className="text-sm sm:text-base md:text-lg text-slate-600 dark:text-slate-300 leading-relaxed font-body max-w-3xl">
                {feature.fullOverview}
              </p>
            </div>

            <div className="lg:col-span-4 flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end justify-end gap-3 pt-1">
              <Link
                to={feature.appRoute}
                className="w-full sm:w-auto lg:w-full px-6 py-3 bg-[#0078d4] hover:bg-[#006cbd] text-white text-sm font-semibold font-heading rounded-xl transition-all shadow-sm hover:shadow-md flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
              >
                <span>{feature.appRouteLabel}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/about-us#how-it-works"
                className="w-full sm:w-auto lg:w-full px-5 py-3 bg-white dark:bg-[#0f2231] hover:bg-slate-50 dark:hover:bg-[#1a384f] text-slate-800 dark:text-slate-200 border border-[#d6e9f8] dark:border-[#1e3a52] text-sm font-semibold font-heading rounded-xl transition-all shadow-2xs flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
              >
                <span>View User Guides</span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 2. FULL FUNCTIONALITIES BREAKDOWN */}
      <div className="max-w-7xl mx-auto px-3.5 sm:px-6 w-full space-y-16 py-12">
        <section className="space-y-6">
          <div className="space-y-2 max-w-3xl">
            <span
              className={`text-xs font-bold uppercase tracking-wider font-heading ${styles.accentText}`}
            >
              Full Functionalities
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold font-heading text-slate-900 dark:text-white tracking-tight">
              Everything Included in {feature.title}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-body">
              A complete breakdown of the real capabilities built into this feature across Backpack.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8">
            {feature.functionalities.map((group, idx) => (
              <article
                key={group.title}
                className="bg-white dark:bg-slate-800/90 rounded-2xl sm:rounded-3xl p-6 sm:p-8 border border-slate-200/90 dark:border-slate-700/70 shadow-xs relative overflow-hidden flex flex-col justify-between"
              >
                <div
                  className={`h-1.5 w-full bg-gradient-to-r ${styles.topBar} absolute top-0 left-0`}
                />

                <div>
                  <div className="pb-4 border-b border-slate-100 dark:border-slate-700/60">
                    <h3 className="text-lg font-bold font-heading text-slate-900 dark:text-white">
                      {String(idx + 1).padStart(2, "0")}. {group.title}
                    </h3>
                    <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-body leading-relaxed">
                      {group.description}
                    </p>
                  </div>

                  <ul className="mt-5 space-y-3.5">
                    {group.items.map((item) => (
                      <li key={item} className="flex items-start gap-3">
                        <CheckCircle2
                          className={`w-4 h-4 shrink-0 mt-0.5 ${styles.checkColor}`}
                        />
                        <span className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 font-body leading-relaxed">
                          {item}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* 3. HOW IT WORKS WORKFLOW & ROLE ACCESS BREAKDOWN */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-stretch">
          <div className="bg-white dark:bg-slate-800/90 rounded-3xl p-7 sm:p-9 border border-slate-200/90 dark:border-slate-700/70 shadow-xs flex flex-col justify-between gap-6">
            <div>
              <div className="flex items-center gap-3.5 border-b border-slate-100 dark:border-slate-700/60 pb-5">
                <div
                  className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 ${styles.iconBox}`}
                >
                  <IconComponent className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-lg sm:text-xl font-bold font-heading text-slate-900 dark:text-white">
                    How It Works Step-by-Step
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-body">
                    Standard workflow for using this feature inside Backpack
                  </p>
                </div>
              </div>

              <div className="space-y-5 pt-5">
                {feature.workflowSteps.map((step, index) => (
                  <div key={step.title} className="flex items-start gap-3.5">
                    <div
                      className={`w-7 h-7 rounded-full ${styles.stepCircle} text-white font-bold text-xs font-heading flex items-center justify-center shrink-0 mt-0.5 shadow-xs tabular-nums`}
                    >
                      {index + 1}
                    </div>
                    <div>
                      <h4 className="text-sm font-bold font-heading text-slate-900 dark:text-white">
                        {step.title}
                      </h4>
                      <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-body leading-relaxed">
                        {step.description}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-700/60">
              <Link
                to={feature.appRoute}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs sm:text-sm font-semibold font-heading transition shadow-xs hover:shadow-md"
              >
                <span>{feature.appRouteLabel}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800/90 rounded-3xl p-7 sm:p-9 border border-slate-200/90 dark:border-slate-700/70 shadow-xs flex flex-col justify-between gap-6">
            <div>
              <div className="flex items-center gap-3.5 border-b border-slate-100 dark:border-slate-700/60 pb-5">
                <div className="w-12 h-12 rounded-2xl bg-[#d6e9f8]/70 dark:bg-[#0f2231] border border-[#0078d4]/20 flex items-center justify-center text-[#0078d4] dark:text-[#04a4ec] shrink-0">
                  <Users className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-lg sm:text-xl font-bold font-heading text-slate-900 dark:text-white">
                    Who Can Use This Feature
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-body">
                    Permissions and everyday capabilities by account role
                  </p>
                </div>
              </div>

              <div className="space-y-4 pt-5">
                {feature.roleCapabilities.map((entry) => (
                  <div
                    key={entry.role}
                    className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800"
                  >
                    <h4 className="text-sm font-bold font-heading text-slate-900 dark:text-white">
                      {entry.role}
                    </h4>
                    <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-body leading-relaxed">
                      {entry.summary}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-700/60 flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500 dark:text-slate-400 font-body">
                Want to explore another feature?
              </span>
              <Link
                to="/about-us?tab=features#how-it-works"
                className="inline-flex items-center gap-1.5 text-xs font-bold font-heading text-[#0078d4] dark:text-[#04a4ec] hover:underline whitespace-nowrap shrink-0"
              >
                <span>All {BACKPACK_FEATURES_GUIDE.length} Features</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </section>

        {/* 4. PREVIOUS / NEXT FEATURE NAVIGATION */}
        <section className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Link
            to={`/about-us/features/${prevFeature.slug}`}
            className="group p-5 rounded-2xl bg-white dark:bg-slate-800/90 border border-slate-200/90 dark:border-slate-700/70 hover:border-[#0078d4] dark:hover:border-[#04a4ec] transition shadow-2xs flex items-center gap-4"
          >
            <div className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 flex items-center justify-center text-slate-600 dark:text-slate-300 group-hover:text-[#0078d4] dark:group-hover:text-[#04a4ec] shrink-0">
              <ChevronLeft className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 font-heading block">
                Previous Feature · {prevFeature.number}
              </span>
              <span className="text-sm sm:text-base font-bold font-heading text-slate-900 dark:text-white group-hover:text-[#0078d4] dark:group-hover:text-[#04a4ec] transition truncate block">
                {prevFeature.title}
              </span>
            </div>
          </Link>

          <Link
            to={`/about-us/features/${nextFeature.slug}`}
            className="group p-5 rounded-2xl bg-white dark:bg-slate-800/90 border border-slate-200/90 dark:border-slate-700/70 hover:border-[#0078d4] dark:hover:border-[#04a4ec] transition shadow-2xs flex items-center justify-between gap-4 text-right"
          >
            <div className="min-w-0 flex-1">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 font-heading block">
                Next Feature · {nextFeature.number}
              </span>
              <span className="text-sm sm:text-base font-bold font-heading text-slate-900 dark:text-white group-hover:text-[#0078d4] dark:group-hover:text-[#04a4ec] transition truncate block">
                {nextFeature.title}
              </span>
            </div>
            <div className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 flex items-center justify-center text-slate-600 dark:text-slate-300 group-hover:text-[#0078d4] dark:group-hover:text-[#04a4ec] shrink-0">
              <ChevronRight className="w-5 h-5" />
            </div>
          </Link>
        </section>

        <Footer />
      </div>
    </div>
  );
};

export default FeatureDetailsPage;
