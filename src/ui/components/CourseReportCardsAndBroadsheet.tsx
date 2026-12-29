import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Lock,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  Upload,
} from "lucide-react";
import type {
  BasicStudentTermRecord,
  BasicSubjectScoreEntry,
  BasicTermArmResultDoc,
  Course,
  Organization,
} from "../../types";
import { useAppContext } from "../../store/AppContext";
import { useAuth } from "../../store/AuthContext";
import {
  computeEntryPercentEquivalent,
  getComponentValueFromEntry,
  getGradingMode,
  getGradingModeMeta,
  getResolvedAssessmentComponents,
  getResolvedRubricLevels,
  isStudentEnrolledInSubject,
  syncScoresAndAttendanceFromBackpack,
} from "../../lib/basicGradingEngine";
import {
  getOrgOwnerStorageId,
  loadArmTermResultDoc,
  loadSessionTermRecords,
  saveArmTermResultDoc,
} from "../../lib/basicResultsStore";
import {
  downloadSubjectScoreTemplate,
  parseSubjectScoreUpload,
} from "../../lib/basicSpreadsheetIO";
import { computeBasicGrade } from "../../data/basicEducationPresets";

interface CourseReportCardsAndBroadsheetProps {
  course: Course;
  organization?: Organization;
  isStudent: boolean;
}

const ATTAINMENT_OPTIONS = ["A*", "A", "B", "C", "D", "E", "F"];
const EFFORT_OPTIONS = ["1", "2", "3", "4", "5"];

/**
 * Workspace 1 — Subject Teacher Workspace (inside each Basic Education Subject/Course).
 * Scoped strictly to THIS subject and class arm:
 * - Auto-Sync from Backpack quizzes/assignments/exams + Attendance + Previous Terms weights
 * - Inline offline paper exam & component score adjustment + Brief Subject Remark
 * - Excel (.xlsx) & CSV Template Download and 2-Second Upload
 * - Save Draft & "Submit Subject Scores" to Form Teacher / School Results Hub
 *
 * Students see a clean gateway to their dedicated "My Report Cards" view organized by Session -> Term.
 */
export const CourseReportCardsAndBroadsheet: React.FC<
  CourseReportCardsAndBroadsheetProps
> = ({ course, organization, isStudent }) => {
  const { currentUser } = useAuth();
  const { courses, assessments, submissions, attendanceRecords } =
    useAppContext();

  const config =
    organization && !organization.isDeleted && organization.orgType === "basic"
      ? organization.basicEducationConfig
      : undefined;
  const orgOwnerId = getOrgOwnerStorageId(organization);

  const initialMatched = useMemo(() => {
    if (!config) return null;
    const session =
      config.sessions.find((s) => s.id === course.basicSessionId) ||
      config.sessions.find((s) => s.id === config.activeSessionId) ||
      config.sessions[0];
    const term =
      session?.terms.find((t) => t.id === course.basicTermId) ||
      session?.terms.find((t) => t.id === config.activeTermId) ||
      session?.terms[0];
    const cls =
      config.classes.find(
        (c) =>
          c.id === course.basicClassId ||
          (course.basicClassName &&
            c.name.toLowerCase() === course.basicClassName.toLowerCase()),
      ) || config.classes[0];
    const arm =
      cls?.arms.find(
        (a) =>
          a.id === course.basicArmId ||
          (course.basicArmName &&
            a.name.toLowerCase() === course.basicArmName.toLowerCase()),
      ) || cls?.arms?.[0];
    const subject =
      cls?.subjects.find(
        (s) =>
          s.linkedCourseId === course.id ||
          (course.basicSubjectName &&
            s.name.toLowerCase() === course.basicSubjectName.toLowerCase()) ||
          course.title.toLowerCase().includes(s.name.toLowerCase()),
      ) || cls?.subjects?.[0];

    return { session, term, cls, arm, subject };
  }, [config, course]);

  const [selectedSessionId, setSelectedSessionId] = useState<string>(
    () => initialMatched?.session?.id || "",
  );
  const [selectedTermId, setSelectedTermId] = useState<string>(
    () => initialMatched?.term?.id || "",
  );
  const [selectedArmId, setSelectedArmId] = useState<string>(
    () => initialMatched?.arm?.id || "",
  );

  const activeSession = useMemo(
    () =>
      config?.sessions.find((s) => s.id === selectedSessionId) ||
      initialMatched?.session ||
      config?.sessions[0],
    [config, selectedSessionId, initialMatched?.session],
  );
  const activeTerm = useMemo(
    () =>
      activeSession?.terms.find((t) => t.id === selectedTermId) ||
      activeSession?.terms.find((t) => t.id === config?.activeTermId) ||
      activeSession?.terms[0],
    [activeSession, selectedTermId, config?.activeTermId],
  );
  const activeClass = initialMatched?.cls;
  const activeArm = useMemo(
    () =>
      activeClass?.arms.find((a) => a.id === selectedArmId) ||
      initialMatched?.arm ||
      activeClass?.arms[0],
    [activeClass, selectedArmId, initialMatched?.arm],
  );
  const activeSubject = initialMatched?.subject;

  const [armDoc, setArmDoc] = useState<BasicTermArmResultDoc | null>(null);
  const [previousSessionRecords, setPreviousSessionRecords] = useState<
    BasicStudentTermRecord[]
  >([]);
  const [loadingDoc, setLoadingDoc] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [banner, setBanner] = useState<{
    type: "success" | "info" | "error";
    text: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (
      isStudent ||
      !organization ||
      !config ||
      !orgOwnerId ||
      !activeSession ||
      !activeTerm ||
      !activeClass ||
      !activeArm
    ) {
      return;
    }
    let cancelled = false;
    const run = async () => {
      setLoadingDoc(true);
      try {
        const [doc, sesRecs] = await Promise.all([
          loadArmTermResultDoc({
            orgId: organization.id,
            orgOwnerId,
            sessionId: activeSession.id,
            termId: activeTerm.id,
            classId: activeClass.id,
            armId: activeArm.id,
            config,
            schoolName: config.reportCardConfig?.schoolName || organization.name,
            sessionName: activeSession.name,
            termName: activeTerm.name,
            className: activeClass.name,
            armName: activeArm.name,
          }),
          loadSessionTermRecords(
            orgOwnerId,
            activeSession.id,
            config.termRecords || [],
          ),
        ]);
        if (!cancelled) {
          setArmDoc(doc);
          setPreviousSessionRecords(
            sesRecs.filter(
              (r) =>
                r.sessionId === activeSession.id &&
                r.termId !== activeTerm.id &&
                r.classId === activeClass.id,
            ),
          );
          setDirty(false);
        }
      } finally {
        if (!cancelled) setLoadingDoc(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [
    isStudent,
    organization,
    config,
    orgOwnerId,
    activeSession,
    activeTerm,
    activeClass,
    activeArm,
  ]);

  const mode = getGradingMode(config);
  const modeMeta = getGradingModeMeta(mode);
  const components = useMemo(
    () => getResolvedAssessmentComponents(config, activeSubject),
    [config, activeSubject],
  );
  const rubricLevels = useMemo(
    () => getResolvedRubricLevels(config),
    [config],
  );
  const scale = useMemo(() => config?.gradingScale || [], [config?.gradingScale]);

  const enrolledStudents = useMemo(() => {
    if (!activeArm || !activeSubject) return [];
    return (activeArm.students || []).filter((stu) =>
      isStudentEnrolledInSubject(stu, activeSubject),
    );
  }, [activeArm, activeSubject]);

  const recordsByStudentId = useMemo(() => {
    const map = new Map<string, BasicStudentTermRecord>();
    (armDoc?.records || []).forEach((r) => map.set(r.studentId, r));
    return map;
  }, [armDoc]);

  const workflowStatus = armDoc?.workflow?.armStatus || "draft";
  const isLockedPublished = workflowStatus === "approved_published";
  const subjectStatus = activeSubject
    ? armDoc?.workflow?.subjectStatuses?.[activeSubject.id]
    : undefined;

  const hubUrl = useMemo(() => {
    const params = new URLSearchParams();
    if (organization?.id) params.set("orgId", organization.id);
    if (activeClass?.id) params.set("classId", activeClass.id);
    if (activeArm?.id) params.set("armId", activeArm.id);
    if (activeSubject?.id) params.set("subjectId", activeSubject.id);
    params.set("tab", isStudent ? "report_cards" : "scores");
    return `/report-cards?${params.toString()}`;
  }, [organization?.id, activeClass?.id, activeArm?.id, activeSubject?.id, isStudent]);

  // Student View: clean gateway to dedicated Session -> Term My Report Cards hub
  if (isStudent) {
    return (
      <div className="bg-white dark:bg-[#0f2231] border border-[#d6e9f8] dark:border-[#1e3a52] rounded-2xl p-6 sm:p-7 space-y-5 shadow-xs">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#e2f0fb] dark:bg-[#1a384f] text-[#0078d4] dark:text-[#04a4ec] flex items-center justify-center shrink-0">
            <FileText className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white font-heading">
                My Official Termly Report Cards
              </h3>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#e2f0fb] dark:bg-[#1a384f] text-[#0078d4] dark:text-[#04a4ec]">
                {modeMeta.shortLabel}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
              Your report card combines all subjects in your class arm and is
              organised cleanly by <strong>Session &rarr; Term</strong> once
              approved and published by the Principal.
            </p>
          </div>
        </div>

        <Link
          to={hubUrl}
          className="px-4 py-2.5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold inline-flex items-center gap-2 transition shadow-xs"
        >
          <ShieldCheck className="w-4 h-4" />
          <span>Open My Report Cards (Session &rarr; Term)</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    );
  }

  if (!config || !activeClass || !activeArm || !activeSubject) {
    return (
      <div className="bg-white dark:bg-[#0f2231] border border-[#d6e9f8] dark:border-[#1e3a52] rounded-2xl p-6 space-y-3">
        <div className="flex items-center gap-2.5 text-slate-900 dark:text-white font-bold text-sm">
          <AlertCircle className="w-4 h-4 text-[#0078d4]" />
          <span>Subject Score Sheet Setup Needed</span>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-300">
          Ensure this school&apos;s Basic Education classes, arms, and subjects
          are configured in the School Results Hub before recording subject
          scores.
        </p>
        <Link
          to={hubUrl}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0078d4] text-white text-xs font-bold"
        >
          <span>Open School Results Hub</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    );
  }

  const updateStudentSubjectEntry = (
    studentId: string,
    studentName: string,
    updater: (prev: BasicSubjectScoreEntry) => BasicSubjectScoreEntry,
  ) => {
    if (!armDoc || isLockedPublished) return;
    const nowIso = new Date().toISOString();
    setArmDoc((prev) => {
      if (!prev) return prev;
      const existing = prev.records.find((r) => r.studentId === studentId);
      const baseRec: BasicStudentTermRecord = existing || {
        id: `${activeSession!.id}_${activeTerm!.id}_${activeClass.id}_${activeArm.id}_${studentId}`,
        sessionId: activeSession!.id,
        termId: activeTerm!.id,
        classId: activeClass.id,
        armId: activeArm.id,
        studentId,
        studentName,
        subjectScores: {},
        affectiveRatings: {},
        psychomotorRatings: {},
        updatedAt: nowIso,
      };
      const prevEntry = baseRec.subjectScores?.[activeSubject.id] || {};
      const nextEntry = updater(prevEntry);
      const updatedRec: BasicStudentTermRecord = {
        ...baseRec,
        subjectScores: {
          ...(baseRec.subjectScores || {}),
          [activeSubject.id]: nextEntry,
        },
        updatedAt: nowIso,
      };
      const nextRecords = existing
        ? prev.records.map((r) => (r.studentId === studentId ? updatedRec : r))
        : [...prev.records, updatedRec];
      return { ...prev, records: nextRecords, updatedAt: nowIso };
    });
    setDirty(true);
  };

  const handleAutoSyncSubject = async () => {
    if (!organization || !armDoc || !activeSession || !activeTerm) return;
    setSyncing(true);
    setBanner(null);
    try {
      const res = syncScoresAndAttendanceFromBackpack({
        org: organization,
        sessionId: activeSession.id,
        termId: activeTerm.id,
        classLevel: activeClass,
        arm: activeArm,
        subjects: activeClass.subjects,
        existingRecords: armDoc.records,
        courses,
        assessments,
        submissions,
        attendanceRecords,
        config,
        onlySubjectId: activeSubject.id,
        previousSessionRecords,
      });

      if (res.syncedScoreCellsCount === 0) {
        setBanner({
          type: "info",
          text: "No graded quizzes/assignments, attendance, or previous-term scores found to sync yet. Enter scores below or upload an Excel/CSV sheet.",
        });
        return;
      }

      const nextDoc: BasicTermArmResultDoc = {
        ...armDoc,
        records: res.nextRecords,
        updatedAt: new Date().toISOString(),
      };
      setArmDoc(nextDoc);
      setDirty(true);
      setBanner({
        type: "success",
        text: `Auto-synced ${res.syncedScoreCellsCount} student score${
          res.syncedScoreCellsCount === 1 ? "" : "s"
        } for ${activeSubject.name} (including any Attendance / Previous Terms weights). Review and click Save Draft or Submit Subject Scores.`,
      });
    } catch {
      setBanner({
        type: "error",
        text: "Could not sync course assessments right now.",
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleDownloadTemplate = (format: "xlsx" | "csv") => {
    if (!activeSession || !activeTerm) return;
    downloadSubjectScoreTemplate({
      format,
      className: activeClass.name,
      armName: activeArm.name,
      subject: activeSubject,
      sessionName: activeSession.name,
      termName: activeTerm.name,
      mode,
      components,
      students: enrolledStudents,
      existingRecords: armDoc?.records || [],
    });
  };

  const handleUploadSheet = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !armDoc || isLockedPublished) return;
    setImporting(true);
    setBanner(null);
    try {
      const parsed = await parseSubjectScoreUpload({
        file,
        mode,
        components,
        students: enrolledStudents,
      });
      if (parsed.matchedRows === 0) {
        setBanner({
          type: "error",
          text: "No student rows matched this class arm. Download the Excel/CSV template first so StudentID / AdmissionNo / Name match.",
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const nextMap = new Map<string, BasicStudentTermRecord>();
      armDoc.records.forEach((r) =>
        nextMap.set(r.studentId, {
          ...r,
          subjectScores: { ...(r.subjectScores || {}) },
        }),
      );

      enrolledStudents.forEach((stu) => {
        const patch = parsed.entriesByStudentId[stu.id];
        if (!patch) return;
        const existing = nextMap.get(stu.id) || {
          id: `${activeSession!.id}_${activeTerm!.id}_${activeClass.id}_${activeArm.id}_${stu.id}`,
          sessionId: activeSession!.id,
          termId: activeTerm!.id,
          classId: activeClass.id,
          armId: activeArm.id,
          studentId: stu.id,
          studentName: stu.name,
          subjectScores: {},
          affectiveRatings: {},
          psychomotorRatings: {},
          updatedAt: nowIso,
        };
        const prevEntry = existing.subjectScores[activeSubject.id] || {};
        existing.subjectScores[activeSubject.id] = {
          ...prevEntry,
          ...patch,
          components: patch.components
            ? { ...(prevEntry.components || {}), ...patch.components }
            : prevEntry.components,
        };
        existing.updatedAt = nowIso;
        nextMap.set(stu.id, existing);
      });

      setArmDoc({
        ...armDoc,
        records: Array.from(nextMap.values()),
        updatedAt: nowIso,
      });
      setDirty(true);
      setBanner({
        type: "success",
        text: `Imported scores for ${parsed.matchedRows} student${
          parsed.matchedRows === 1 ? "" : "s"
        } from ${file.name}${
          parsed.skippedRows > 0 ? ` (${parsed.skippedRows} unmatched skipped)` : ""
        }. Click Save Draft or Submit Subject Scores.`,
      });
    } catch {
      setBanner({
        type: "error",
        text: "Could not read that file. Please upload a valid .xlsx or .csv file.",
      });
    } finally {
      setImporting(false);
    }
  };

  const handleSaveOrSubmit = async (submitScores: boolean) => {
    if (!armDoc || isLockedPublished) return;
    setSaving(true);
    setBanner(null);
    try {
      const nowIso = new Date().toISOString();
      const nextWorkflow = {
        ...armDoc.workflow,
        subjectStatuses: {
          ...(armDoc.workflow?.subjectStatuses || {}),
          [activeSubject.id]: submitScores
            ? {
                status: "submitted" as const,
                submittedBy: currentUser?.name || "Subject Teacher",
                submittedByUserId: currentUser?.id,
                submittedAt: nowIso,
              }
            : {
                status: "draft" as const,
                submittedBy: currentUser?.name || "Subject Teacher",
                submittedByUserId: currentUser?.id,
                submittedAt: nowIso,
              },
        },
      };

      // When a subject teacher submits while the arm is still in draft, advance to submitted_by_teacher
      if (submitScores && nextWorkflow.armStatus === "draft") {
        nextWorkflow.armStatus = "submitted_by_teacher";
      }

      const toSave: BasicTermArmResultDoc = {
        ...armDoc,
        workflow: nextWorkflow,
        updatedAt: nowIso,
      };
      await saveArmTermResultDoc(toSave);
      setArmDoc(toSave);
      setDirty(false);
      setBanner({
        type: "success",
        text: submitScores
          ? `Submitted ${activeSubject.name} scores for ${activeClass.name} ${activeArm.name} to the Form Teacher & School Results Hub!`
          : `Saved draft scores for ${activeSubject.name} (${activeClass.name} ${activeArm.name}).`,
      });
    } catch {
      setBanner({
        type: "error",
        text: "Could not save scores right now. Please try again.",
      });
    } finally {
      setSaving(false);
    }
  };

  const gradedCount = enrolledStudents.filter((stu) => {
    const rec = recordsByStudentId.get(stu.id);
    const entry = rec?.subjectScores?.[activeSubject.id];
    return computeEntryPercentEquivalent(entry, mode, components, rubricLevels)
      .hasScore;
  }).length;

  return (
    <div className="bg-white dark:bg-[#0f2231] border border-[#d6e9f8] dark:border-[#1e3a52] rounded-2xl p-5 sm:p-6 space-y-5 shadow-xs">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#e2f0fb] dark:bg-[#1a384f] text-[#0078d4] dark:text-[#04a4ec] flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white font-heading">
                Subject Teacher Score Sheet &mdash; {activeSubject.name}
              </h3>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#e2f0fb] dark:bg-[#1a384f] text-[#0078d4] dark:text-[#04a4ec]">
                {modeMeta.shortLabel}
              </span>
              {isLockedPublished ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300">
                  <Lock className="w-3 h-3" />
                  Published &amp; Locked
                </span>
              ) : subjectStatus?.status === "submitted" ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-sky-100 dark:bg-sky-950/50 text-[#0078d4] dark:text-[#04a4ec]">
                  <CheckCircle2 className="w-3 h-3" />
                  Submitted
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300">
                  Draft ({gradedCount}/{enrolledStudents.length} graded)
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Scoped strictly to <strong>{activeSubject.name}</strong> in{" "}
              <strong>
                {activeClass.name} {activeArm.name}
              </strong>
              . Auto-sync Backpack assessments &amp; attendance, adjust paper
              exam scores or import Excel/CSV, add brief remarks, and submit to
              the Form Teacher.
            </p>
          </div>
        </div>

        <Link
          to={hubUrl}
          className="px-3.5 py-2 rounded-xl border border-[#b8daf4] dark:border-[#254b68] bg-[#f0f7fd] dark:bg-[#132838] text-[#0078d4] dark:text-[#04a4ec] hover:brightness-95 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 self-start transition"
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>School Results Hub</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* Session / Term / Arm Picker */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-800">
        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
            Academic Session
          </label>
          <select
            value={activeSession?.id || ""}
            onChange={(e) => {
              const nextSes = config.sessions.find(
                (s) => s.id === e.target.value,
              );
              setSelectedSessionId(e.target.value);
              if (nextSes?.terms?.[0]) setSelectedTermId(nextSes.terms[0].id);
            }}
            className="w-full bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-900 dark:text-white"
          >
            {config.sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
            Term
          </label>
          <select
            value={activeTerm?.id || ""}
            onChange={(e) => setSelectedTermId(e.target.value)}
            className="w-full bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-900 dark:text-white"
          >
            {(activeSession?.terms || []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
            Class Arm ({activeClass.name})
          </label>
          <select
            value={activeArm.id}
            onChange={(e) => setSelectedArmId(e.target.value)}
            className="w-full bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-900 dark:text-white"
          >
            {activeClass.arms.map((a) => (
              <option key={a.id} value={a.id}>
                {activeClass.name} {a.name} ({(a.students || []).length}{" "}
                students)
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleAutoSyncSubject}
            disabled={syncing || isLockedPublished || loadingDoc}
            className="px-3.5 py-2 rounded-xl bg-[#e2f0fb] dark:bg-[#1a384f] text-[#0078d4] dark:text-[#04a4ec] hover:bg-[#d0e7f9] disabled:opacity-50 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            {syncing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>Auto-Sync Assessments &amp; Attendance</span>
          </button>

          <button
            type="button"
            onClick={() => handleDownloadTemplate("xlsx")}
            disabled={enrolledStudents.length === 0}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a1824] text-slate-700 dark:text-slate-200 hover:border-[#0078d4] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600" />
            <span>Excel Template</span>
          </button>

          <button
            type="button"
            onClick={() => handleDownloadTemplate("csv")}
            disabled={enrolledStudents.length === 0}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a1824] text-slate-700 dark:text-slate-200 hover:border-[#0078d4] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span>CSV</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleUploadSheet}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={importing || isLockedPublished || enrolledStudents.length === 0}
            className="px-3 py-2 rounded-xl border border-[#b8daf4] dark:border-[#254b68] bg-white dark:bg-[#0a1824] text-[#0078d4] dark:text-[#04a4ec] hover:bg-[#f0f7fd] disabled:opacity-50 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            {importing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Upload className="w-3.5 h-3.5" />
            )}
            <span>Upload Excel / CSV</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleSaveOrSubmit(false)}
            disabled={saving || isLockedPublished || loadingDoc}
            className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#0a1824] text-slate-800 dark:text-slate-100 hover:border-[#0078d4] disabled:opacity-50 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>{dirty ? "Save Draft *" : "Save Draft"}</span>
          </button>

          <button
            type="button"
            onClick={() => handleSaveOrSubmit(true)}
            disabled={saving || isLockedPublished || loadingDoc}
            className="px-4 py-2 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition shadow-xs"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            <span>Submit Subject Scores</span>
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold flex items-start gap-2 ${
            banner.type === "error"
              ? "bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300"
              : banner.type === "success"
                ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300"
                : "bg-[#f0f7fd] dark:bg-[#132838] border-[#b8daf4] dark:border-[#254b68] text-slate-700 dark:text-slate-200"
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{banner.text}</span>
        </div>
      )}

      {/* Score Entry Table */}
      {loadingDoc ? (
        <div className="py-10 flex items-center justify-center gap-2 text-xs font-semibold text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-[#0078d4]" />
          <span>Loading {activeSubject.name} score sheet...</span>
        </div>
      ) : enrolledStudents.length === 0 ? (
        <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2">
          <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
            No students enrolled in {activeSubject.name} for {activeClass.name}{" "}
            {activeArm.name} yet.
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Add students to this class arm (or assign their Elective/Track) in
            the School Results Hub Roster tab.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-[#0a1824] border-b border-slate-200 dark:border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-3 text-left w-8">#</th>
                <th className="py-2.5 px-3 text-left min-w-[170px]">Student</th>
                {mode === "numeric_components" &&
                  components.map((comp) => (
                    <th key={comp.id} className="py-2.5 px-2 text-center min-w-[78px]">
                      <div>{comp.label}</div>
                      <div className="text-[9px] font-semibold text-[#0078d4] dark:text-[#04a4ec]">
                        /{comp.maxScore}
                      </div>
                    </th>
                  ))}
                {mode === "out_of_20_weighted" && (
                  <th className="py-2.5 px-2 text-center min-w-[90px]">
                    Score (/20)
                  </th>
                )}
                {(mode === "rubric_competency" ||
                  mode === "standards_based") && (
                  <th className="py-2.5 px-2 text-center min-w-[120px]">
                    Rating Level
                  </th>
                )}
                {mode === "effort_attainment" && (
                  <>
                    <th className="py-2.5 px-2 text-center">Attainment</th>
                    <th className="py-2.5 px-2 text-center">Effort (1-5)</th>
                  </>
                )}
                {mode === "narrative_milestone" && (
                  <>
                    <th className="py-2.5 px-2 text-center min-w-[115px]">
                      Milestone
                    </th>
                    <th className="py-2.5 px-2 text-left min-w-[190px]">
                      Observation
                    </th>
                  </>
                )}
                <th className="py-2.5 px-2.5 text-center min-w-[76px]">
                  Total / Grade
                </th>
                <th className="py-2.5 px-3 text-left min-w-[180px]">
                  Subject Remark
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {enrolledStudents.map((stu, idx) => {
                const rec = recordsByStudentId.get(stu.id);
                const entry = rec?.subjectScores?.[activeSubject.id];
                const evalRes = computeEntryPercentEquivalent(
                  entry,
                  mode,
                  components,
                  rubricLevels,
                );
                const band = evalRes.hasScore
                  ? computeBasicGrade(evalRes.percent, scale)
                  : null;

                return (
                  <tr
                    key={stu.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40"
                  >
                    <td className="py-2 px-3 font-semibold text-slate-400 tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="py-2 px-3">
                      <div className="font-bold text-slate-900 dark:text-white leading-tight">
                        {stu.name}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10px] text-slate-400">
                        <span>{stu.admissionNo || "No Adm. No"}</span>
                        {stu.track && (
                          <span className="px-1.5 py-0.2 rounded bg-[#e2f0fb] dark:bg-[#1a384f] text-[#0078d4] dark:text-[#04a4ec] font-bold">
                            {stu.track}
                          </span>
                        )}
                        {entry?.syncedSourceSummary && (
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                            · {entry.syncedSourceSummary}
                          </span>
                        )}
                      </div>
                    </td>

                    {mode === "numeric_components" &&
                      components.map((comp) => {
                        const val = getComponentValueFromEntry(entry, comp);
                        return (
                          <td key={comp.id} className="py-2 px-1.5 text-center">
                            <input
                              type="number"
                              min={0}
                              max={comp.maxScore}
                              step="0.5"
                              disabled={isLockedPublished}
                              value={val ?? ""}
                              placeholder="—"
                              onChange={(e) => {
                                const rawStr = e.target.value;
                                updateStudentSubjectEntry(
                                  stu.id,
                                  stu.name,
                                  (prev) => {
                                    const nextComps = {
                                      ...(prev.components || {}),
                                    };
                                    if (rawStr === "") {
                                      delete nextComps[comp.id];
                                    } else {
                                      const clamped = Math.max(
                                        0,
                                        Math.min(
                                          comp.maxScore,
                                          Number(rawStr) || 0,
                                        ),
                                      );
                                      nextComps[comp.id] = clamped;
                                    }
                                    const next: BasicSubjectScoreEntry = {
                                      ...prev,
                                      components: nextComps,
                                    };
                                    if (comp.id === "ca1")
                                      next.ca1 = nextComps.ca1;
                                    if (comp.id === "ca2")
                                      next.ca2 = nextComps.ca2;
                                    if (comp.id === "exam")
                                      next.exam = nextComps.exam;
                                    return next;
                                  },
                                );
                              }}
                              className="w-16 text-center bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-1.5 py-1 text-xs font-bold text-slate-900 dark:text-white tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0078d4] disabled:opacity-60"
                            />
                          </td>
                        );
                      })}

                    {mode === "out_of_20_weighted" && (
                      <td className="py-2 px-1.5 text-center">
                        <input
                          type="number"
                          min={0}
                          max={20}
                          step="0.5"
                          disabled={isLockedPublished}
                          value={entry?.scoreOutOf20 ?? ""}
                          placeholder="—"
                          onChange={(e) => {
                            const raw = e.target.value;
                            updateStudentSubjectEntry(stu.id, stu.name, (prev) => ({
                              ...prev,
                              scoreOutOf20:
                                raw === ""
                                  ? undefined
                                  : Math.max(0, Math.min(20, Number(raw) || 0)),
                            }));
                          }}
                          className="w-16 text-center bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-1.5 py-1 text-xs font-bold text-slate-900 dark:text-white tabular-nums"
                        />
                      </td>
                    )}

                    {(mode === "rubric_competency" ||
                      mode === "standards_based") && (
                      <td className="py-2 px-2 text-center">
                        <select
                          disabled={isLockedPublished}
                          value={entry?.rubricCode || ""}
                          onChange={(e) =>
                            updateStudentSubjectEntry(stu.id, stu.name, (prev) => ({
                              ...prev,
                              rubricCode: e.target.value || undefined,
                            }))
                          }
                          className="bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-bold text-slate-900 dark:text-white"
                        >
                          <option value="">Select...</option>
                          {rubricLevels.map((rl) => (
                            <option key={rl.code} value={rl.code}>
                              {rl.code} — {rl.label}
                            </option>
                          ))}
                        </select>
                      </td>
                    )}

                    {mode === "effort_attainment" && (
                      <>
                        <td className="py-2 px-1.5 text-center">
                          <select
                            disabled={isLockedPublished}
                            value={entry?.attainmentGrade || ""}
                            onChange={(e) =>
                              updateStudentSubjectEntry(stu.id, stu.name, (prev) => ({
                                ...prev,
                                attainmentGrade: e.target.value || undefined,
                              }))
                            }
                            className="bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-bold"
                          >
                            <option value="">—</option>
                            {ATTAINMENT_OPTIONS.map((g) => (
                              <option key={g} value={g}>
                                {g}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-1.5 text-center">
                          <select
                            disabled={isLockedPublished}
                            value={entry?.effortGrade || ""}
                            onChange={(e) =>
                              updateStudentSubjectEntry(stu.id, stu.name, (prev) => ({
                                ...prev,
                                effortGrade: e.target.value || undefined,
                              }))
                            }
                            className="bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-bold"
                          >
                            <option value="">—</option>
                            {EFFORT_OPTIONS.map((ef) => (
                              <option key={ef} value={ef}>
                                {ef}
                              </option>
                            ))}
                          </select>
                        </td>
                      </>
                    )}

                    {mode === "narrative_milestone" && (
                      <>
                        <td className="py-2 px-1.5 text-center">
                          <select
                            disabled={isLockedPublished}
                            value={entry?.milestoneStatus || ""}
                            onChange={(e) =>
                              updateStudentSubjectEntry(stu.id, stu.name, (prev) => ({
                                ...prev,
                                milestoneStatus: e.target.value || undefined,
                              }))
                            }
                            className="bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-bold"
                          >
                            <option value="">Select...</option>
                            {rubricLevels.map((rl) => (
                              <option key={rl.code} value={rl.code}>
                                {rl.code}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="text"
                            disabled={isLockedPublished}
                            value={entry?.narrativeComment || ""}
                            onChange={(e) =>
                              updateStudentSubjectEntry(stu.id, stu.name, (prev) => ({
                                ...prev,
                                narrativeComment: e.target.value,
                              }))
                            }
                            placeholder="Developmental observation..."
                            className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs"
                          />
                        </td>
                      </>
                    )}

                    <td className="py-2 px-2.5 text-center tabular-nums">
                      {evalRes.hasScore ? (
                        <div className="inline-flex items-center gap-1.5">
                          <span className="font-extrabold text-slate-900 dark:text-white">
                            {mode === "out_of_20_weighted"
                              ? `${evalRes.rawNumeric.toFixed(1)}/20`
                              : mode === "numeric_components"
                                ? `${evalRes.rawNumeric}`
                                : `${Math.round(evalRes.percent)}%`}
                          </span>
                          {band && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#e2f0fb] dark:bg-[#1a384f] text-[#0078d4] dark:text-[#04a4ec]">
                              {band.grade}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>

                    <td className="py-2 px-3">
                      <input
                        type="text"
                        disabled={isLockedPublished}
                        value={entry?.subjectRemark || ""}
                        onChange={(e) =>
                          updateStudentSubjectEntry(stu.id, stu.name, (prev) => ({
                            ...prev,
                            subjectRemark: e.target.value,
                          }))
                        }
                        placeholder="Brief subject remark..."
                        className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0078d4] disabled:opacity-60"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default CourseReportCardsAndBroadsheet;
