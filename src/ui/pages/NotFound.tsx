import React from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Compass, Home, LayoutDashboard } from "lucide-react";
import { useAuth } from "../../store/AuthContext";
import { BlueBackpack3DIcon } from "../components/BlueBackpack3DIcon";

const NotFound: React.FC = () => {
  const navigate = useNavigate();
  const { currentUser } = useAuth();

  return (
    <div className="min-h-[68vh] flex items-center justify-center py-12 px-4">
      <div className="max-w-lg w-full bg-white dark:bg-[#0f2231] border border-[#d6e9f8] dark:border-[#1e3a52] rounded-3xl p-8 sm:p-10 text-center shadow-lg space-y-6">
        <div className="mx-auto w-16 h-16 rounded-2xl bg-[#f0f7fd] dark:bg-[#132838] border border-[#d6e9f8] dark:border-[#1e3a52] flex items-center justify-center">
          <BlueBackpack3DIcon className="w-10 h-10" />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#0078d4] dark:text-[#04a4ec] font-heading">
            Error 404
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white font-heading tracking-tight">
            Page Not Found
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed font-body">
            The page you are looking for doesn&apos;t exist, may have been moved,
            or the link might be outdated.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <Link
            to="/"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-sm font-bold font-heading transition shadow-sm"
          >
            <Home className="w-4 h-4" />
            <span>Go Home</span>
          </Link>

          {currentUser ? (
            <Link
              to="/dashboard"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#f0f7fd] dark:bg-[#132838] hover:bg-[#e2f0fb] dark:hover:bg-[#1a384f] text-[#0078d4] dark:text-[#04a4ec] border border-[#d6e9f8] dark:border-[#1e3a52] text-sm font-bold font-heading transition"
            >
              <LayoutDashboard className="w-4 h-4" />
              <span>Dashboard</span>
            </Link>
          ) : (
            <Link
              to="/explore"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#f0f7fd] dark:bg-[#132838] hover:bg-[#e2f0fb] dark:hover:bg-[#1a384f] text-[#0078d4] dark:text-[#04a4ec] border border-[#d6e9f8] dark:border-[#1e3a52] text-sm font-bold font-heading transition"
            >
              <Compass className="w-4 h-4" />
              <span>Explore Courses</span>
            </Link>
          )}
        </div>

        <div className="pt-2">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-[#0078d4] dark:hover:text-[#04a4ec] transition cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Go back to previous page</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default NotFound;
