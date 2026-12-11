import React from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import Dashboard from "../pages/Dashboard";
import ExploreOrgs from "../pages/ExploreOrgs";
import Events from "../pages/Events";
import EventDetailsPage from "../pages/EventDetailsPage";
import MyCourses from "../pages/MyCourses";
import Home from "../pages/Home";
import Onboarding from "../pages/Onboarding";
import CourseUpload from "../pages/CourseUpload";
import Login from "../pages/Login";
import Signup from "../pages/Signup";
import CourseDetails from "../pages/CourseDetails";
import Lunch from "../pages/Lunch";
import { OrgProfile } from "../pages/OrgProfile";
import { Settings } from "../pages/Settings";
import { Profile } from "../pages/Profile";
import { Navbar } from "./Navbar";
import { AppProvider } from "../../store/AppContext";
import { AuthProvider, useAuth } from "../../store/AuthContext";
import { ThemeProvider } from "../../store/ThemeContext";
import { EventProvider } from "../../store/EventContext";
import { BlogProvider } from "../../store/BlogContext";
import { AccessibilityProvider } from "../../store/AccessibilityContext";
import { ColorFilterOverlay } from "./accessibility/ColorFilterOverlay";
import { ReadingFocusRuler } from "./accessibility/ReadingFocusRuler";
import { TTSFloatingController } from "./accessibility/TTSFloatingController";
import { UniversalAccessibilityModal } from "./accessibility/UniversalAccessibilityModal";
import AboutUs from "../pages/AboutUs";
import FeatureDetailsPage from "../pages/FeatureDetailsPage";
import Policy from "../pages/Policy";
import Blog from "../pages/Blog";
import BlogEditorPage from "../pages/BlogEditorPage";
import BlogManagePage from "../pages/BlogManagePage";
import { LiveRoomPage } from "../pages/LiveRoomPage";
import { ShortLiveRedirectPage } from "../pages/ShortLiveRedirectPage";
import { IncomingLiveClassCallModal } from "./IncomingLiveClassCallModal";
import { EventReminderWatcher } from "./EventReminderWatcher";
import { GlobalLoader } from "./GlobalLoader";
import SuperAdmin from "../pages/SuperAdmin";
import ScrollToTop from "./ScrollToTop";
import { Notifications } from "../pages/Notifications";
import { AttendancePage } from "../pages/AttendancePage";
import { PayrollPage } from "../pages/PayrollPage";

import { SuspendedAccountScreen } from "./SuspendedAccountScreen";
import { isSuperAdminUser } from "../../lib/approval";

const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const { currentUser, firebaseUser, loading } = useAuth();

  if (loading && !currentUser) {
    return (
      <div className="flex flex-col items-center justify-center py-24">
        {/* We rely on GlobalLoader for visual loading indicators */}
      </div>
    );
  }

  if (!currentUser && !firebaseUser && !loading)
    return <Navigate to="/login" replace />;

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
      <Navbar />
      <IncomingLiveClassCallModal />
      <EventReminderWatcher />
      <UniversalAccessibilityModal />
      <main className="flex-1 w-full flex flex-col">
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
          <Route path="/blog" element={<PageWrapper><Blog /></PageWrapper>} />
          <Route
            path="/blog/manage"
            element={
              <ProtectedRoute>
                <PageWrapper><BlogManagePage /></PageWrapper>
              </ProtectedRoute>
            }
          />
          <Route
            path="/blog/create"
            element={
              <ProtectedRoute>
                <PageWrapper><BlogEditorPage /></PageWrapper>
              </ProtectedRoute>
            }
          />
          <Route
            path="/blog/edit/:postId"
            element={
              <ProtectedRoute>
                <PageWrapper><BlogEditorPage /></PageWrapper>
              </ProtectedRoute>
            }
          />
          <Route path="/blog/:postId" element={<PageWrapper><Blog /></PageWrapper>} />
        </Routes>
      </main>
    </div>
  );
};

const Index: React.FC = () => {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AppProvider>
          <EventProvider>
            <BlogProvider>
              <AccessibilityProvider>
                <BrowserRouter>
                  <ScrollToTop />
                  <GlobalLoader />
                  <ColorFilterOverlay />
                  <ReadingFocusRuler />
                  <TTSFloatingController />
                  <AppShell />
                </BrowserRouter>
              </AccessibilityProvider>
            </BlogProvider>
          </EventProvider>
        </AppProvider>
      </AuthProvider>
    </ThemeProvider>
  );
};

export default Index;
