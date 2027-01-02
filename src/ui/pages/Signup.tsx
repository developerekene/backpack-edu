import { useState, useEffect } from "react";
import { useNavigate, Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../../store/AuthContext";
import { getSafeRedirectTarget } from "../../lib/authRedirect";
import { formatGoogleAuthError } from "../../lib/googleAuth";
import { Role } from "../../types";
import { BlueBackpack3DIcon } from "../components/BlueBackpack3DIcon";
import authBanner from "../../assets/images/auth_banner.jpg";
import {
  Eye,
  EyeOff,
  User,
  Mail,
  Lock,
  ArrowRight,
  ShieldCheck,
  Video,
  Banknote,
  Star,
  Loader2,
  Building2,
  GraduationCap,
  UserCheck,
  AlertCircle,
  Copy,
  Check,
} from "lucide-react";

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

const Signup = () => {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [role, setRole] = useState<Role>("student");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [suggestedNotice, setSuggestedNotice] = useState<string | null>(null);
  const {
    signup,
    loginWithGoogle,
    currentUser,
    googleRedirectLoading,
    googleAuthError,
    clearGoogleAuthError,
  } = useAuth();
  const navigate = useNavigate();
  const isGoogleBusy = googleLoading || googleRedirectLoading;
  const displayError = error || googleAuthError || "";

  useEffect(() => {
    return () => {
      clearGoogleAuthError();
    };
  }, [clearGoogleAuthError]);

  // Generate an ultra-secure 14-character password
  const generateStrongPassword = () => {
    const lowercase = "abcdefghjkmnpqrstuvwxyz";
    const uppercase = "ABCDEFGHJKLMNPQRSTUVWXYZ";
    const numbers = "23456789";
    const symbols = "!@#$%&*?";

    const pick = (str: string) => str[Math.floor(Math.random() * str.length)];
    const chars = [
      pick(uppercase),
      pick(lowercase),
      pick(numbers),
      pick(symbols),
      pick(uppercase),
      pick(lowercase),
      pick(numbers),
      pick(symbols),
      pick(lowercase),
      pick(uppercase),
      pick(numbers),
      pick(lowercase),
      pick(symbols),
      pick(uppercase),
    ];

    for (let i = chars.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }

    return chars.join("");
  };

  const handleSuggestPassword = () => {
    const strong = generateStrongPassword();
    setPassword(strong);
    setConfirmPassword(strong);
    setShowPassword(true);
    setShowConfirmPassword(true);
    setSuggestedNotice("Strong password generated and applied to both fields!");
    if (navigator.clipboard) {
      navigator.clipboard.writeText(strong).catch(() => { });
    }
  };

  const handleCopyPassword = () => {
    if (password && navigator.clipboard) {
      navigator.clipboard
        .writeText(password)
        .then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        })
        .catch(() => { });
    }
  };

  const getPasswordStrength = (pass: string) => {
    if (!pass) {
      return {
        score: 0,
        label: "",
        color: "bg-slate-200 dark:bg-slate-700",
        text: "text-slate-400",
        tip: "",
      };
    }
    let score = 0;
    if (pass.length >= 6) score += 1;
    if (pass.length >= 9) score += 1;
    if (/[a-z]/.test(pass) && /[A-Z]/.test(pass)) score += 1;
    if (/\d/.test(pass)) score += 1;
    if (/[^a-zA-Z0-9]/.test(pass)) score += 1;

    if (score <= 1) {
      return {
        score: 1,
        label: "Weak",
        color: "bg-rose-500",
        text: "text-rose-500 dark:text-rose-400",
        tip: "Use at least 8 characters with numbers.",
      };
    } else if (score === 2) {
      return {
        score: 2,
        label: "Fair",
        color: "bg-amber-500",
        text: "text-amber-500 dark:text-amber-400",
        tip: "Add uppercase letters and symbols.",
      };
    } else if (score === 3 || score === 4) {
      return {
        score: 3,
        label: "Strong",
        color: "bg-emerald-500",
        text: "text-emerald-500 dark:text-emerald-400",
        tip: "Good password! Meets security standards.",
      };
    } else {
      return {
        score: 4,
        label: "Very Strong",
        color: "bg-sky-500",
        text: "text-sky-500 dark:text-sky-400",
        tip: "Excellent! Highly secure password.",
      };
    }
  };

  const strength = getPasswordStrength(password);

  const [searchParams] = useSearchParams();
  const rawRedirect = searchParams.get("redirect");
  const safeRedirect = rawRedirect
    ? getSafeRedirectTarget(rawRedirect, "") || null
    : null;

  // If already authenticated, redirect to appropriate page
  useEffect(() => {
    if (currentUser) {
      if (safeRedirect) {
        navigate(safeRedirect, { replace: true });
      } else if (currentUser.role === "organization") {
        navigate("/onboard", { replace: true });
      } else {
        navigate("/dashboard", { replace: true });
      }
    }
  }, [currentUser, navigate, safeRedirect]);

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    clearGoogleAuthError();

    if (!acceptedTerms) {
      setError(
        "Please agree to the Terms of Service and Privacy Policy before creating an account.",
      );
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      setError("Please enter a valid email address (e.g. name@domain.com).");
      return;
    }

    if (password !== confirmPassword) {
      setError(
        "Passwords do not match. Please ensure both passwords are identical.",
      );
      return;
    }

    if (password.length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }

    setLoading(true);
    try {
      const res = await signup(name.trim(), cleanEmail, password, role);
      if (safeRedirect) {
        navigate(safeRedirect, { replace: true });
      } else if (res.role === "organization") {
        navigate("/onboard", { replace: true });
      } else {
        navigate("/dashboard", { replace: true });
      }
    } catch (err: unknown) {
      const errorMessage =
        (err as Error)?.message || "Failed to create account";
      if (
        errorMessage.toLowerCase().includes("permission") ||
        errorMessage.toLowerCase().includes("missing or insufficient") ||
        errorMessage.toLowerCase().includes("firestore")
      ) {
        setError(
          "We couldn't complete your account setup right now. Please try again in a moment.",
        );
      } else if (errorMessage.includes("email-already-in-use")) {
        setError(
          "This email address is already registered. Please sign in instead.",
        );
      } else if (errorMessage.includes("weak-password")) {
        setError("Password should be at least 6 characters.");
      } else if (errorMessage.includes("invalid-email")) {
        setError("Please enter a valid actual email address.");
      } else {
        setError(errorMessage);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignUp = async () => {
    setError("");
    clearGoogleAuthError();
    if (!acceptedTerms) {
      setError(
        "Please agree to the Terms of Service and Privacy Policy before continuing with Google.",
      );
      return;
    }
    setGoogleLoading(true);
    try {
      const res = await loginWithGoogle(role, {
        mode: "signup",
        redirectTarget: safeRedirect || undefined,
      });
      if (res.redirected) {
        return;
      }
      if (safeRedirect) {
        navigate(safeRedirect, { replace: true });
      } else if (res.isNewUser && res.role === "organization") {
        navigate("/onboard", { replace: true });
      } else {
        navigate("/dashboard", { replace: true });
      }
    } catch (err: unknown) {
      const formatted = formatGoogleAuthError(err, "signup");
      setError(formatted);
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-140px)] flex items-center justify-center py-6 sm:py-10 px-3 sm:px-6">
      <div className="w-full max-w-5xl bg-white dark:bg-[#0f2231] rounded-3xl border border-[#d6e9f8] dark:border-[#1e3a52] shadow-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 transition-all">
        {/* Left Flank: Visual Brand Showcase */}
        <div className="relative hidden lg:flex lg:col-span-5 bg-gradient-to-br from-[#0078d4] to-[#004e8a] text-white p-8 xl:p-10 flex-col justify-between overflow-hidden">
          {/* Background illustration & gradient overlay */}
          <img
            src={authBanner}
            alt="Backpack learning community"
            className="absolute inset-0 w-full h-full object-cover mix-blend-overlay opacity-30 select-none pointer-events-none"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#002f52]/95 via-[#005a9e]/60 to-transparent pointer-events-none" />

          {/* Top Brand Header */}
          <div className="relative z-10 space-y-3">
            <Link to="/" className="inline-flex items-center space-x-3 group">
              <div className="w-11 h-11 rounded-2xl bg-white/15 backdrop-blur-md border border-white/25 flex items-center justify-center p-1.5 shadow-sm group-hover:scale-105 transition-transform">
                <BlueBackpack3DIcon className="w-8 h-8 drop-shadow-md" />
              </div>
              <div>
                <span className="font-extrabold text-xl font-heading tracking-tight text-white block">
                  BACKPACK
                </span>
                <span className="text-[10px] uppercase font-bold text-sky-200 tracking-wider block font-heading">
                  Education Without Borders
                </span>
              </div>
            </Link>
          </div>

          {/* Center Pitch */}
          <div className="relative z-10 my-auto py-8 space-y-6">
            <div className="space-y-3">
              <h2 className="text-2xl xl:text-3xl font-extrabold font-heading leading-tight text-white">
                Start Your Learning & Teaching Journey Today.
              </h2>
              <p className="text-xs sm:text-sm text-sky-100/90 leading-relaxed font-body">
                Whether you are a student advancing your career, an educator
                sharing mastery, or an institution onboarding cohorts.
              </p>
            </div>

            {/* Feature List */}
            <div className="space-y-2.5 pt-2">
              <div className="flex items-center space-x-3 text-xs font-medium text-white/95">
                <div className="w-6 h-6 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-3.5 h-3.5 text-sky-200" />
                </div>
                <span>Accredited digital certificate issuance</span>
              </div>
              <div className="flex items-center space-x-3 text-xs font-medium text-white/95">
                <div className="w-6 h-6 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                  <Video className="w-3.5 h-3.5 text-sky-200" />
                </div>
                <span>Live video lectures & screen sharing</span>
              </div>
              <div className="flex items-center space-x-3 text-xs font-medium text-white/95">
                <div className="w-6 h-6 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                  <Banknote className="w-3.5 h-3.5 text-sky-200" />
                </div>
                <span>Flexible local payments & tuition waivers</span>
              </div>
            </div>
          </div>

          {/* Bottom Social Proof */}
          <div className="relative z-10 p-4 rounded-2xl bg-white/10 backdrop-blur-md border border-white/20 space-y-1">
            <div className="flex items-center space-x-1 text-amber-300">
              {[...Array(5)].map((_, i) => (
                <Star key={i} className="w-3.5 h-3.5 fill-current" />
              ))}
              <span className="text-xs font-bold text-white ml-1.5 font-heading">
                Verified Trust
              </span>
            </div>
            <p className="text-[11px] text-sky-100 font-body">
              Direct bank settlements and verified academic records.
            </p>
          </div>
        </div>

        {/* Right Flank: Form Container */}
        <div className="lg:col-span-7 p-6 sm:p-10 xl:p-12 flex flex-col justify-center space-y-6">
          {/* Header */}
          <div className="space-y-2">
            <div className="lg:hidden flex items-center space-x-2.5 mb-2">
              <BlueBackpack3DIcon className="w-8 h-8" />
              <span className="font-extrabold text-lg font-heading text-slate-900 dark:text-white">
                BACKPACK
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold font-heading text-slate-900 dark:text-white tracking-tight">
              Create Your Account
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-body">
              Join Backpack to discover accredited courses or publish
              institutional programmes.
            </p>
          </div>

          {/* Error Message */}
          {displayError && (
            <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-600 dark:text-red-400 flex items-start gap-2.5 animate-in fade-in">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
              <span className="leading-relaxed font-body">{displayError}</span>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSignup} className="space-y-4 font-body">
            {/* Account Type Visual Selector */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 font-heading">
                I want to join as a...
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  {
                    value: "student",
                    label: "Student",
                    icon: GraduationCap,
                    desc: "Learn",
                  },
                  {
                    value: "instructor",
                    label: "Instructor",
                    icon: UserCheck,
                    desc: "Teach",
                  },
                  {
                    value: "organization",
                    label: "Organisation",
                    icon: Building2,
                    desc: "School / Org",
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  const isSelected = role === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => setRole(item.value as Role)}
                      className={`p-2.5 sm:p-3 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-1 ${isSelected
                          ? "bg-[#d6e9f8]/60 dark:bg-[#1a384f] border-[#0078d4] text-[#0078d4] dark:text-[#04a4ec] shadow-xs"
                          : "bg-[#f8fafd] dark:bg-[#132838] border-[#d6e9f8] dark:border-[#1e3a52] text-slate-600 dark:text-slate-400 hover:border-blue-200 dark:hover:border-blue-800"
                        }`}
                    >
                      <Icon
                        className={`w-4 h-4 ${isSelected
                            ? "text-[#0078d4] dark:text-[#04a4ec]"
                            : "text-slate-400"
                          }`}
                      />
                      <span className="text-xs font-bold font-heading">
                        {item.label}
                      </span>
                      <span className="text-[10px] text-slate-400 font-body hidden sm:inline">
                        {item.desc}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Full Name */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 font-heading">
                {role === "organization"
                  ? "Organisation Name"
                  : "Full Name"}
              </label>
              <div className="relative rounded-xl border border-[#d6e9f8] dark:border-[#1e3a52] bg-[#f8fafd] dark:bg-[#132838] focus-within:ring-2 focus-within:ring-[#0078d4]/30 focus-within:border-[#0078d4] transition-all">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  {role === "organization" ? (
                    <Building2 className="w-4.5 h-4.5" />
                  ) : (
                    <User className="w-4.5 h-4.5" />
                  )}
                </div>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full pl-11 pr-4 py-3 text-sm bg-transparent outline-none text-slate-900 dark:text-white placeholder:text-slate-400 font-body"
                  placeholder={
                    role === "organization"
                      ? "Lagos Technical Institute"
                      : "Ogochukwu Okoli"
                  }
                />
              </div>
            </div>

            {/* Email Field */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 font-heading">
                Email Address
              </label>
              <div className="relative rounded-xl border border-[#d6e9f8] dark:border-[#1e3a52] bg-[#f8fafd] dark:bg-[#132838] focus-within:ring-2 focus-within:ring-[#0078d4]/30 focus-within:border-[#0078d4] transition-all">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <Mail className="w-4.5 h-4.5" />
                </div>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-11 pr-4 py-3 text-sm bg-transparent outline-none text-slate-900 dark:text-white placeholder:text-slate-400 font-body"
                  placeholder="name@example.com"
                />
              </div>
            </div>

            {/* Password Grid (2 Columns on tablet/desktop) */}
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Password Field */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 font-heading">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={handleSuggestPassword}
                      className="text-[11px] font-semibold text-[#0078d4] dark:text-[#04a4ec] hover:underline cursor-pointer"
                      title="Generate and apply a strong password"
                    >
                      Generate strong password
                    </button>
                  </div>
                  <div className="relative rounded-xl border border-[#d6e9f8] dark:border-[#1e3a52] bg-[#f8fafd] dark:bg-[#132838] focus-within:ring-2 focus-within:ring-[#0078d4]/30 focus-within:border-[#0078d4] transition-all">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <Lock className="w-4.5 h-4.5" />
                    </div>
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (suggestedNotice) setSuggestedNotice(null);
                      }}
                      className="w-full pl-11 pr-11 py-3 text-sm bg-transparent outline-none text-slate-900 dark:text-white placeholder:text-slate-400 font-body"
                      placeholder="••••••••"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-white transition-colors cursor-pointer"
                      title={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? (
                        <EyeOff className="w-4.5 h-4.5" />
                      ) : (
                        <Eye className="w-4.5 h-4.5" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Confirm Password Field */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 font-heading">
                      Confirm Password
                    </label>
                    {password && confirmPassword && password === confirmPassword ? (
                      <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-0.5">
                        <Check className="w-3 h-3" /> Matches
                      </span>
                    ) : null}
                  </div>
                  <div className="relative rounded-xl border border-[#d6e9f8] dark:border-[#1e3a52] bg-[#f8fafd] dark:bg-[#132838] focus-within:ring-2 focus-within:ring-[#0078d4]/30 focus-within:border-[#0078d4] transition-all">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <Lock className="w-4.5 h-4.5" />
                    </div>
                    <input
                      type={showConfirmPassword ? "text" : "password"}
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full pl-11 pr-11 py-3 text-sm bg-transparent outline-none text-slate-900 dark:text-white placeholder:text-slate-400 font-body"
                      placeholder="••••••••"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-white transition-colors cursor-pointer"
                      title={
                        showConfirmPassword ? "Hide password" : "Show password"
                      }
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="w-4.5 h-4.5" />
                      ) : (
                        <Eye className="w-4.5 h-4.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* Password Strength Meter Bar & Suggestion Action */}
              {password ? (
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 space-y-2 animate-in fade-in">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center space-x-1.5">
                      <span className="text-slate-500 dark:text-slate-400 font-medium">Password strength:</span>
                      <span className={`font-bold ${strength.text}`}>{strength.label}</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyPassword}
                      className="text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white flex items-center gap-1 cursor-pointer transition-colors"
                      title="Copy password to clipboard"
                    >
                      {copied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                          <span className="text-emerald-500 font-bold">Copied!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy password</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* 4-Step Animated Password Strength Bar */}
                  <div className="grid grid-cols-4 gap-1.5 h-2">
                    <div className={`rounded-full transition-all duration-300 ${strength.score >= 1 ? strength.color : 'bg-slate-200 dark:bg-slate-700'}`} />
                    <div className={`rounded-full transition-all duration-300 ${strength.score >= 2 ? strength.color : 'bg-slate-200 dark:bg-slate-700'}`} />
                    <div className={`rounded-full transition-all duration-300 ${strength.score >= 3 ? strength.color : 'bg-slate-200 dark:bg-slate-700'}`} />
                    <div className={`rounded-full transition-all duration-300 ${strength.score >= 4 ? strength.color : 'bg-slate-200 dark:bg-slate-700'}`} />
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span>{strength.tip}</span>
                    {suggestedNotice && (
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                        Generated
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                <div className="px-1 text-[11px] text-slate-500 dark:text-slate-400">
                  <span>Must be at least 6 characters (8+ recommended).</span>
                </div>
              )}
            </div>

            {/* Terms of Service & Privacy Policy Consent */}
            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#f8fafd] dark:bg-[#132838] border border-[#d6e9f8] dark:border-[#1e3a52] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => {
                  setAcceptedTerms(e.target.checked);
                  if (e.target.checked && error.includes("Terms of Service")) {
                    setError("");
                  }
                }}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0078d4] focus:ring-[#0078d4] cursor-pointer shrink-0"
              />
              <span className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                I agree to Backpack&apos;s{" "}
                <Link
                  to="/terms"
                  className="text-[#0078d4] dark:text-[#04a4ec] font-bold hover:underline"
                >
                  Terms of Service
                </Link>{" "}
                and{" "}
                <Link
                  to="/privacy"
                  className="text-[#0078d4] dark:text-[#04a4ec] font-bold hover:underline"
                >
                  Privacy Policy
                </Link>
                .
              </span>
            </label>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={loading || isGoogleBusy}
              className="w-full mt-2 py-3 px-6 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] active:scale-[0.99] disabled:opacity-50 text-white font-bold font-heading shadow-md shadow-blue-500/15 transition-all flex items-center justify-center space-x-2 cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Creating Account...</span>
                </>
              ) : (
                <>
                  <span>Create Account</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <div className="relative flex items-center py-0.5">
            <div className="flex-1 border-t border-slate-200 dark:border-slate-700" />
            <span className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              or
            </span>
            <div className="flex-1 border-t border-slate-200 dark:border-slate-700" />
          </div>

          <button
            type="button"
            onClick={handleGoogleSignUp}
            disabled={loading || isGoogleBusy}
            className="w-full py-3 px-4 rounded-xl border border-[#d6e9f8] dark:border-[#1e3a52] bg-white dark:bg-[#132838] hover:bg-[#f0f7fd] dark:hover:bg-[#1a384f] disabled:opacity-50 text-slate-800 dark:text-white font-bold text-sm font-heading transition flex items-center justify-center gap-2.5 shadow-2xs cursor-pointer"
          >
            {isGoogleBusy ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#0078d4]" />
            ) : (
              <svg className="w-4.5 h-4.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
              </svg>
            )}
            <span>{isGoogleBusy ? "Connecting with Google..." : "Continue with Google"}</span>
          </button>

          {/* Switch to Sign In */}
          <div className="pt-2 text-center text-xs sm:text-sm text-slate-600 dark:text-slate-400 font-body">
            <span>Already have an account? </span>
            <Link
              to={
                rawRedirect
                  ? `/login?redirect=${encodeURIComponent(rawRedirect)}`
                  : "/login"
              }
              className="text-[#0078d4] dark:text-[#04a4ec] hover:underline font-bold font-heading ml-1"
            >
              Sign In
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Signup;
