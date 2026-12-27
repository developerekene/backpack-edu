import React, { Suspense, lazy, useEffect } from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import Home from "../pages/Home";
import Login from "../pages/Login";
import Signup from "../pages/Signup";
import { Navbar } from "./Navbar";
import { AppProvider } from "../../store/AppContext";
import { AuthProvider, useAuth } from "../../store/AuthContext";
import { ThemeProvider } from "../../store/ThemeContext";
import { EventProvider } from "../../store/EventContext";
import { BlogProvider } from "../../store/BlogContext";
import { PollProvider } from "../../store/PollContext";
import { ActiveLiveCallProvider } from "../../store/ActiveLiveCallContext";
import { AccessibilityProvider } from "../../store/AccessibilityContext";
import { ColorFilterOverlay } from "./accessibility/ColorFilterOverlay";
import { ReadingFocusRuler } from "./accessibility/ReadingFocusRuler";
import { TTSFloatingController } from "./accessibility/TTSFloatingController";
import { UniversalAccessibilityModal } from "./accessibility/UniversalAccessibilityModal";
import { IncomingLiveClassCallModal } from "./IncomingLiveClassCallModal";
import { WaitingRoomAcceptedPrompt } from "./WaitingRoomAcceptedPrompt";
import { PersistentLiveCallHost } from "./PersistentLiveCallHost";
import { FeedbackPromptModal } from "./FeedbackPromptModal";
import { EventReminderWatcher } from "./EventReminderWatcher";
import { GlobalLoader } from "./GlobalLoader";
import ScrollToTop from "./ScrollToTop";
import { AppErrorBoundary } from "./AppErrorBoundary";
import { DroidArchitectureProvider, DroidLoader } from "../droid";
import { buildLoginRedirectUrl } from "../../lib/authRedirect";

import { SuspendedAccountScreen } from "./SuspendedAccountScreen";
import { isSuperAdminUser } from "../../lib/approval";
import {
  ADSENSE_CLIENT_ID,
  getRouteSeoMeta,
  isPublicAdSenseEligiblePath,
} from "../../lib/publicSeoAndAdsense";

const Dashboard = lazy(() => import("../pages/Dashboard"));
const ExploreOrgs = lazy(() => import("../pages/ExploreOrgs"));
const Events = lazy(() => import("../pages/Events"));
const EventDetailsPage = lazy(() => import("../pages/EventDetailsPage"));
const MyCourses = lazy(() => import("../pages/MyCourses"));
const Onboarding = lazy(() => import("../pages/Onboarding"));
const CourseUpload = lazy(() => import("../pages/CourseUpload"));
const CourseDetails = lazy(() => import("../pages/CourseDetails"));
const Lunch = lazy(() => import("../pages/Lunch"));
const OrgProfile = lazy(() =>
  import("../pages/OrgProfile").then((m) => ({ default: m.OrgProfile })),
);
const Settings = lazy(() =>
  import("../pages/Settings").then((m) => ({ default: m.Settings })),
);
const Profile = lazy(() =>
  import("../pages/Profile").then((m) => ({ default: m.Profile })),
);
const AboutUs = lazy(() => import("../pages/AboutUs"));
const FeatureDetailsPage = lazy(() => import("../pages/FeatureDetailsPage"));
const Policy = lazy(() => import("../pages/Policy"));
const TermsOfService = lazy(() => import("../pages/TermsOfService"));
const Contact = lazy(() => import("../pages/Contact"));
const Blog = lazy(() => import("../pages/Blog"));
const BlogEditorPage = lazy(() => import("../pages/BlogEditorPage"));
const BlogManagePage = lazy(() => import("../pages/BlogManagePage"));
const Polls = lazy(() => import("../pages/Polls"));
const PollEditorPage = lazy(() => import("../pages/PollEditorPage"));
const PollManagePage = lazy(() => import("../pages/PollManagePage"));
const LiveRoomPage = lazy(() =>
  import("../pages/LiveRoomPage").then((m) => ({ default: m.LiveRoomPage })),
);
const ShortLiveRedirectPage = lazy(() =>
  import("../pages/ShortLiveRedirectPage").then((m) => ({ default: m.ShortLiveRedirectPage })),
);
const SuperAdmin = lazy(() => import("../pages/SuperAdmin"));
const Notifications = lazy(() =>
  import("../pages/Notifications").then((m) => ({ default: m.Notifications })),
);
const AttendancePage = lazy(() =>
  import("../pages/AttendancePage").then((m) => ({ default: m.AttendancePage })),
);
const PayrollPage = lazy(() =>
  import("../pages/PayrollPage").then((m) => ({ default: m.PayrollPage })),
);
const BasicResultsHubPage = lazy(() =>
  import("../pages/BasicResultsHubPage").then((m) => ({ default: m.BasicResultsHubPage })),
);
const HigherEducationHubPage = lazy(() =>
  import("../pages/HigherEducationHubPage").then((m) => ({ default: m.HigherEducationHubPage })),
);
const VerifyReportCardPage = lazy(() =>
  import("../pages/VerifyReportCardPage").then((m) => ({ default: m.VerifyReportCardPage })),
);
const NotFound = lazy(() => import("../pages/NotFound"));

const PublicSeoAndAdSenseManager: React.FC = () => {
  const location = useLocation();
  const { currentUser } = useAuth();

  useEffect(() => {
    if (typeof document === "undefined" || typeof window === "undefined") return;
    const origin = window.location.origin;
    const meta = getRouteSeoMeta(location.pathname, origin);

    document.title = meta.title;

    const upsertMeta = (attr: "name" | "property", key: string, content: string) => {
      let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
      if (!el) {
        el = document.createElement("meta");
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute("content", content);
    };

    upsertMeta("name", "description", meta.description);
    upsertMeta("name", "robots", meta.robots);
    upsertMeta("property", "og:title", meta.title);
    upsertMeta("property", "og:description", meta.description);
    upsertMeta("property", "og:url", meta.canonicalUrl);
    upsertMeta("property", "og:type", meta.ogType);

    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.setAttribute("rel", "canonical");
      document.head.appendChild(canonical);
    }
    canonical.setAttribute("href", meta.canonicalUrl);

    const allowAdSense = isPublicAdSenseEligiblePath(location.pathname) && !currentUser;
    const adMetaSelector = 'meta[name="google-adsense-account"]';
    const adScriptSelector = 'script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]';

    if (allowAdSense) {
      upsertMeta("name", "google-adsense-account", ADSENSE_CLIENT_ID);
      if (!document.head.querySelector(adScriptSelector)) {
        const script = document.createElement("script");
        script.async = true;
        script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT_ID}`;
        script.crossOrigin = "anonymous";
        script.setAttribute("data-backpack-adsense", "true");
        document.head.appendChild(script);
      }
    } else {
      document.head.querySelectorAll(adMetaSelector).forEach((el) => el.remove());
      document.head.querySelectorAll(adScriptSelector).forEach((el) => el.remove());
      document.querySelectorAll(".google-auto-placed, ins.adsbygoogle").forEach((el) => el.remove());
    }
  }, [location.pathname, currentUser]);

  return null;
};

const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const { currentUser, firebaseUser, loading } = useAuth();
  const location = useLocation();

  if (loading && !currentUser) {
    return (
      <div className="flex flex-col items-center justify-center py-24">
        {/* We rely on GlobalLoader for visual loading indicators */}
      </div>
    );
  }

  if (!currentUser && !firebaseUser && !loading) {
    const target = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to={buildLoginRedirectUrl(target)} replace />;
  }

  return <>{children}</>;
};

const PageWrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="max-w-7xl w-full mx-auto px-3.5 sm:px-6 py-4 sm:py-6 flex-1">
    {children}
  </div>
);

const AppShell: React.FC = () => {
  const { currentUser } = useAuth();
  const isSuspendedLockout = Boolean(
    currentUser?.isSuspended && !isSuperAdminUser(currentUser),
  );

  if (isSuspendedLockout) {
    return <SuspendedAccountScreen />;
  }

  return (
    <div className="min-h-screen bg-[#f8fafd] dark:bg-[#0a1824] text-slate-900 dark:text-slate-100 flex flex-col font-sans transition-colors duration-200">
      <PublicSeoAndAdSenseManager />
      <Navbar />
      <IncomingLiveClassCallModal />
      <WaitingRoomAcceptedPrompt />
      <PersistentLiveCallHost />
      <FeedbackPromptModal />
      <EventReminderWatcher />
      <UniversalAccessibilityModal />
      <main className="flex-1 w-full flex flex-col">
        <Suspense
          fallback={
            <div className="flex items-center justify-center py-24">
              <DroidLoader size={28} />
            </div>
          }
        >
        <Routes>
          {/* Home & AboutUs have full-width layout capabilities with edge-to-edge Hero */}
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<PageWrapper><Login /></PageWrapper>} />
          <Route path="/signup" element={<PageWrapper><Signup /></PageWrapper>} />
          <Route path="/about-us" element={<AboutUs />} />
          <Route path="/about-us/features/:featureSlug" element={<FeatureDetailsPage />} />
          <Route path="/donate" element={<Navigate to="/explore" replace />} />
          <Route path="/donate/:courseId" element={<Navigate to="/explore" replace />} />

          <Route path="/privacy" element={<PageWrapper><Policy /></PageWrapper>} />
          <Route path="/terms" element={<PageWrapper><TermsOfService /></PageWrapper>} />
          <Route path="/terms-of-service" element={<Navigate to="/terms" replace />} />
          <Route path="/contact" element={<PageWrapper><Contact /></PageWrapper>} />
          <Route path="/contact-us" element={<Navigate to="/contact" replace />} />
          <Route path="/g/:shortCode" element={<PageWrapper><ShortLiveRedirectPage mode="speaker" /></PageWrapper>} />
          <Route path="/j/:shortCode" element={<PageWrapper><ShortLiveRedirectPage mode="attendee" /></PageWrapper>} />
          <Route path="/live" element={<PageWrapper><LiveRoomPage /></PageWrapper>} />
          <Route path="/live/:roomName" element={<PageWrapper><LiveRoomPage /></PageWrapper>} />
          <Route path="/explore" element={<PageWrapper><ExploreOrgs /></PageWrapper>} />
          <Route path="/courses" element={<PageWrapper><ExploreOrgs /></PageWrapper>} />
          <Route path="/org/:orgId" element={<PageWrapper><OrgProfile /></PageWrapper>} />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <PageWrapper><Dashboard /></PageWrapper>
              </ProtectedRoute>
            }
          />
          <Route
            path="/my-courses"
            element={
              <ProtectedRoute>
                <PageWrapper><MyCourses /></PageWrapper>
              </ProtectedRoute>
            }
          />
          <Route
            path="/notifications"
            element={
              <ProtectedRoute>
                <PageWrapper><Notifications /></PageWrapper>
              </ProtectedRoute>
            }
          />
          <Route
            path="/attendance"
            element={
              <ProtectedRoute>
                <PageWrapper><AttendancePage /></PageWrapper>
              </ProtectedRoute>
            }
          />
          <Route
            path="/payroll"
            element={
              <ProtectedRoute>
                <PageWrapper><PayrollPage /></PageWrapper>
              </ProtectedRoute>
            }
          />
          <Route
            path="/report-cards"
            element={
              <ProtectedRoute>
                <PageWrapper><BasicResultsHubPage /></PageWrapper>
              </ProtectedRoute>
            }
          />
          <Route
            path="/higher-ed"
            element={
              <ProtectedRoute>
                <PageWrapper><HigherEducationHubPage /></PageWrapper>
              </ProtectedRoute>
            }
          />
          <Route
            path="/verify-report"
            element={<PageWrapper><VerifyReportCardPage /></PageWrapper>}
          />
          <Route
            path="/onboard"
            element={
              <ProtectedRoute>
                <PageWrapper><Onboarding /></PageWrapper>
              </ProtectedRoute>
            }
          />
          <Route
            path="/upload-course"
            element={
              <ProtectedRoute>
                <PageWrapper><CourseUpload /></PageWrapper>
              </ProtectedRoute>
            }
          />
          <Route
            path="/course/:courseId"
            element={<PageWrapper><CourseDetails /></PageWrapper>}
          />
          <Route
            path="/settings"
            element={
              <ProtectedRoute>
                <PageWrapper><Settings /></PageWrapper>
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <PageWrapper><Profile /></PageWrapper>
              </ProtectedRoute>
            }
          />
          <Route
            path="/lunch"
            element={
              <ProtectedRoute>
                <PageWrapper><Lunch /></PageWrapper>
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <ProtectedRoute>
                <PageWrapper><SuperAdmin /></PageWrapper>
              </ProtectedRoute>
            }
          />
          <Route
            path="/super-admin"
            element={
              <ProtectedRoute>
                <PageWrapper><SuperAdmin /></PageWrapper>
              </ProtectedRoute>
            }
          />
          <Route path="/events" element={<PageWrapper><Events /></PageWrapper>} />
          <Route path="/events/:eventId" element={<PageWrapper><EventDetailsPage /></PageWrapper>} />
          <Route path="/events/:eventId/register" element={<PageWrapper><EventDetailsPage autoOpenRegister /></PageWrapper>} />
          <Route path="/journal" element={<PageWrapper><Blog /></PageWrapper>} />
          <Route
            path="/journal/manage"
            element={
              <ProtectedRoute>
                <PageWrapper><BlogManagePage /></PageWrapper>
              </ProtectedRoute>
            }
          />
          <Route
            path="/journal/create"
            element={
              <ProtectedRoute>
                <PageWrapper><BlogEditorPage /></PageWrapper>
              </ProtectedRoute>
            }
          />
          <Route
            path="/journal/edit/:postId"
            element={
              <ProtectedRoute>
                <PageWrapper><BlogEditorPage /></PageWrapper>
              </ProtectedRoute>
            }
          />
          <Route path="/journal/:postId" element={<PageWrapper><Blog /></PageWrapper>} />
          {/* Backwards-compatible legacy /blog routes */}
          <Route path="/blog" element={<Navigate to="/journal" replace />} />
          <Route path="/blog/manage" element={<Navigate to="/journal/manage" replace />} />
          <Route path="/blog/create" element={<Navigate to="/journal/create" replace />} />
          <Route
            path="/blog/edit/:postId"
            element={
              <ProtectedRoute>
                <PageWrapper><BlogEditorPage /></PageWrapper>
              </ProtectedRoute>
            }
          />
          <Route path="/blog/:postId" element={<PageWrapper><Blog /></PageWrapper>} />
          <Route path="/polls" element={<PageWrapper><Polls /></PageWrapper>} />
          <Route
            path="/polls/manage"
            element={
              <ProtectedRoute>
                <PageWrapper><PollManagePage /></PageWrapper>
              </ProtectedRoute>
            }
          />
          <Route
            path="/polls/create"
            element={
              <ProtectedRoute>
                <PageWrapper><PollEditorPage /></PageWrapper>
              </ProtectedRoute>
            }
          />
          <Route
            path="/polls/edit/:pollId"
            element={
              <ProtectedRoute>
                <PageWrapper><PollEditorPage /></PageWrapper>
              </ProtectedRoute>
            }
          />
          <Route path="/polls/:pollId" element={<PageWrapper><Polls /></PageWrapper>} />
          <Route path="*" element={<PageWrapper><NotFound /></PageWrapper>} />
        </Routes>
        </Suspense>
      </main>
    </div>
  );
};

const Index: React.FC = () => {
  return (
    <AppErrorBoundary>
      <DroidArchitectureProvider>
        <ThemeProvider>
          <AuthProvider>
            <AppProvider>
              <EventProvider>
                <BlogProvider>
                  <PollProvider>
                    <AccessibilityProvider>
                      <ActiveLiveCallProvider>
                        <BrowserRouter>
                          <ScrollToTop />
                          <GlobalLoader />
                          <ColorFilterOverlay />
                          <ReadingFocusRuler />
                          <TTSFloatingController />
                          <AppShell />
                        </BrowserRouter>
                      </ActiveLiveCallProvider>
                    </AccessibilityProvider>
                  </PollProvider>
                </BlogProvider>
              </EventProvider>
            </AppProvider>
          </AuthProvider>
        </ThemeProvider>
      </DroidArchitectureProvider>
    </AppErrorBoundary>
  );
};

export default Index;
