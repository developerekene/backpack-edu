import React, { useState } from "react";
import {
  AlertTriangle,
  Award,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  GraduationCap,
  Layers,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Sliders,
  Trash2,
  X,
} from "lucide-react";
import type { BasicEducationConfig } from "../../types";
import { getNextDayYmd } from "../../lib/admissionPolicy";
import {
  deriveCertificateHeaderText,
  deriveCertificateQualificationTitle,
  encodeCustomQualificationType,
  getCustomQualificationTypeText,
  getQualificationSelectValue,
  getQualificationTypeMeta,
  getQualificationTypeOptions,
  isCustomQualificationType,
  isQualificationAllowedForOrg,
} from "../../lib/qualifications";
import {
  buildBasicClassFromTemplate,
  createBasicEducationConfigFromPreset,
  getCountryEntry,
  getPresetClassTemplates,
  type PresetClassTemplate,
} from "../../data/basicEducationPresets";
import {
  BasicClassPromotionModal,
  type PromotionCompletedInfo,
} from "./BasicClassPromotionModal";

interface BasicEducationPresetEditorProps {
  countryCode: string;
  institutionPhase: string;
  schoolName?: string;
  currency?: string;
  config: BasicEducationConfig;
  onChange: (nextConfig: BasicEducationConfig) => void;
  compact?: boolean;
  showPromotion?: boolean;
  performedBy?: string;
  onApplyPromotion?: (
    nextConfig: BasicEducationConfig,
    info: PromotionCompletedInfo,
  ) => Promise<void> | void;
  onSaveSetup?: (nextConfig: BasicEducationConfig) => Promise<void> | void;
  savingSetup?: boolean;
  setupSavedNotice?: boolean;
}

const DEFAULT_STAGE_OPTIONS = [
  "Early Years",
  "Primary",
  "Junior Secondary",
  "Senior Secondary",
];

export const BasicEducationPresetEditor: React.FC<
  BasicEducationPresetEditorProps
> = ({
  countryCode,
  institutionPhase,
  schoolName,
  currency,
  config,
  onChange,
  compact = false,
  showPromotion = false,
  performedBy,
  onApplyPromotion,
  onSaveSetup,
  savingSetup = false,
  setupSavedNotice = false,
}) => {
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [promotionModalOpen, setPromotionModalOpen] = useState(false);
  const [promotionToast, setPromotionToast] = useState("");
  const [bulkToast, setBulkToast] = useState("");
  const [pendingPresetAction, setPendingPresetAction] = useState<
    null | { mode: "preset" | "british" | "american"; label: string }
  >(null);

  const [selectedClassId, setSelectedClassId] = useState<string>("");
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>("");
  const [showInlineAddSubject, setShowInlineAddSubject] = useState(false);
  const [inlineNewSubjectName, setInlineNewSubjectName] = useState("");
  const [newClassName, setNewClassName] = useState("");
  const [newClassStage, setNewClassStage] = useState<string>("Primary");
  const [customStageName, setCustomStageName] = useState<string>("");
  const [newArmName, setNewArmName] = useState("");
  const [newSubjectName, setNewSubjectName] = useState("");
  const [newClassReq, setNewClassReq] = useState("");
  const [newClassDoc, setNewClassDoc] = useState("");
  const [newTermName, setNewTermName] = useState("");
  const [newSessionName, setNewSessionName] = useState("");

  // Inline rename states
  const [editingClassId, setEditingClassId] = useState<string | null>(null);
  const [editingClassName, setEditingClassName] = useState("");
  const [editingClassStage, setEditingClassStage] = useState("");
  const [editingArmId, setEditingArmId] = useState<string | null>(null);
  const [editingArmName, setEditingArmName] = useState("");
  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);
  const [editingSubjectName, setEditingSubjectName] = useState("");
  const [editingTermId, setEditingTermId] = useState<string | null>(null);
  const [editingTermName, setEditingTermName] = useState("");

  const country = getCountryEntry(countryCode);
  const activeSession =
    config.sessions.find((s) => s.id === config.activeSessionId) ||
    config.sessions[0];
  const selectedClass =
    config.classes.find((c) => c.id === selectedClassId) || config.classes[0];
  const selectedSubject =
    selectedClass?.subjects.find((s) => s.id === selectedSubjectId) ||
    selectedClass?.subjects[0];

  const showQuickNotice = (msg: string) => {
    setBulkToast(msg);
    window.setTimeout(() => setBulkToast(""), 3500);
  };

  const { preset: activePreset, classes: presetClassTemplates } =
    getPresetClassTemplates(countryCode, {
      institutionPhase,
      curriculumMode: config.curriculumMode,
    });

  const isPresetClassAdded = (presetName: string) =>
    config.classes.some(
      (c) => c.name.trim().toLowerCase() === presetName.trim().toLowerCase(),
    );

  const handleTogglePresetClass = (tpl: PresetClassTemplate) => {
    const existing = config.classes.find(
      (c) => c.name.trim().toLowerCase() === tpl.name.trim().toLowerCase(),
    );
    if (existing) {
      onChange({
        ...config,
        classes: config.classes.filter((c) => c.id !== existing.id),
        updatedAt: new Date().toISOString(),
      });
      if (selectedClassId === existing.id) {
        setSelectedClassId("");
      }
      return;
    }

    const built = buildBasicClassFromTemplate(
      tpl,
      config.classes.length + 1,
      activePreset.defaultTermCount,
      undefined,
      config.assessmentWeights,
      config.promotionPassMark ?? 50,
    );
    const presetOrderMap = new Map(
      presetClassTemplates.map((p, idx) => [p.name.trim().toLowerCase(), idx]),
    );
    const nextClasses = [...config.classes, built]
      .sort((a, b) => {
        const aIdx = presetOrderMap.get(a.name.trim().toLowerCase());
        const bIdx = presetOrderMap.get(b.name.trim().toLowerCase());
        if (aIdx !== undefined && bIdx !== undefined) return aIdx - bIdx;
        if (aIdx !== undefined) return -1;
        if (bIdx !== undefined) return 1;
        return a.order - b.order;
      })
      .map((cls, idx) => ({ ...cls, order: idx + 1 }));

    onChange({
      ...config,
      classes: nextClasses,
      updatedAt: new Date().toISOString(),
    });
    setSelectedClassId(built.id);
  };

  const handleAddAllPresetClasses = () => {
    const existingLower = new Set(
      config.classes.map((c) => c.name.trim().toLowerCase()),
    );
    const toAdd = presetClassTemplates
      .filter((tpl) => !existingLower.has(tpl.name.trim().toLowerCase()))
      .map((tpl, idx) =>
        buildBasicClassFromTemplate(
          tpl,
          config.classes.length + idx + 1,
          activePreset.defaultTermCount,
          `bcls_${Date.now()}_${idx + 1}`,
          config.assessmentWeights,
          config.promotionPassMark ?? 50,
        ),
      );
    if (toAdd.length === 0) return;
    onChange({
      ...config,
      classes: [...config.classes, ...toAdd].map((c, idx) => ({
        ...c,
        order: idx + 1,
      })),
      updatedAt: new Date().toISOString(),
    });
    showQuickNotice(`Added ${toAdd.length} preset classes.`);
  };

  const applyPresetFresh = (mode: "preset" | "british" | "american") => {
    const fresh = createBasicEducationConfigFromPreset(countryCode, {
      institutionPhase,
      schoolName,
      currency: currency || config.tuitionConfig.currency,
      curriculumMode: mode,
      billingCadence: config.tuitionConfig.billingCadence,
      paymentTermsAllowed: config.tuitionConfig.paymentTermsAllowed,
      includePresetClasses: false,
    });
    fresh.tuitionConfig = {
      ...fresh.tuitionConfig,
      installmentInterval: config.tuitionConfig.installmentInterval,
      customMilestonesText: config.tuitionConfig.customMilestonesText,
    };
    fresh.reportCardConfig = {
      ...fresh.reportCardConfig,
      ...config.reportCardConfig,
      schoolName: config.reportCardConfig.schoolName || schoolName || "",
    };
    onChange(fresh);
    setSelectedClassId("");
    setPendingPresetAction(null);
  };

  const handleCurriculumMode = (
    mode: "preset" | "british" | "american" | "custom",
  ) => {
    if (mode === "custom") {
      setCustomizeOpen(true);
      onChange({
        ...config,
        curriculumMode: "custom",
        systemName: `${country.name} — Personal School Structure`,
        updatedAt: new Date().toISOString(),
      });
      return;
    }
    if (config.curriculumMode === "custom") {
      const label =
        mode === "british"
          ? "British System"
          : mode === "american"
            ? "American K–12"
            : `${country.name} Preset`;
      setPendingPresetAction({ mode, label });
      return;
    }
    applyPresetFresh(mode);
  };

  const handleResetToPreset = () => {
    if (config.curriculumMode === "custom") {
      setPendingPresetAction({ mode: "preset", label: `${country.name} Preset` });
      return;
    }
    applyPresetFresh("preset");
  };

  const handleAddClass = () => {
    const entries = newClassName
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (entries.length === 0) return;

    const resolvedStage =
      newClassStage === "__custom__"
        ? customStageName.trim() || "Custom"
        : newClassStage;
    const baseArms: string[] = [];
    const baseSubjects = selectedClass?.subjects?.length
      ? selectedClass.subjects.map((s) => ({ name: s.name, code: s.code }))
      : [
          { name: "English Language", code: "ENG" },
          { name: "Mathematics", code: "MTH" },
        ];

    const nowTs = Date.now();
    const added = entries.map((name, idx) => {
      const classId = `bcls_${nowTs}_${idx}`;
      return {
        id: classId,
        name,
        stage: resolvedStage,
        order: config.classes.length + idx + 1,
        arms: baseArms.map((armName, aIdx) => ({
          id: `${classId}_arm_${aIdx}`,
          name: armName,
          formTeacherName: "",
          students: [],
        })),
        subjects: baseSubjects.map((sub, sIdx) => ({
          id: `${classId}_sub_${sIdx}`,
          name: sub.name,
          code: sub.code,
          assessmentWeights: { ...config.assessmentWeights },
          promotionPassMark: config.promotionPassMark ?? 50,
        })),
        tuitionPerTerm: selectedClass?.tuitionPerTerm || 0,
        tuitionPerSession: selectedClass?.tuitionPerSession || 0,
      };
    });

    onChange({
      ...config,
      curriculumMode: "custom",
      classes: [...config.classes, ...added],
      updatedAt: new Date().toISOString(),
    });
    setSelectedClassId(added[0].id);
    setNewClassName("");
    if (added.length > 1) {
      showQuickNotice(`Added ${added.length} classes.`);
    }
  };

  const handleSaveClassRename = (classId: string) => {
    const trimmed = editingClassName.trim();
    if (!trimmed) {
      setEditingClassId(null);
      return;
    }
    onChange({
      ...config,
      curriculumMode: "custom",
      classes: config.classes.map((c) =>
        c.id === classId
          ? {
              ...c,
              name: trimmed,
              stage: editingClassStage.trim() || c.stage,
            }
          : c,
      ),
      updatedAt: new Date().toISOString(),
    });
    setEditingClassId(null);
  };

  const handleAddArms = () => {
    if (!selectedClass) return;
    const entries = newArmName
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (entries.length === 0) return;
    const nowTs = Date.now();
    const existingLower = new Set(
      selectedClass.arms.map((a) => a.name.toLowerCase()),
    );
    const toAdd = entries
      .filter((name) => !existingLower.has(name.toLowerCase()))
      .map((name, idx) => ({
        id: `${selectedClass.id}_arm_${nowTs}_${idx}`,
        name,
        formTeacherName: "",
        students: [],
      }));
    if (toAdd.length === 0) {
      setNewArmName("");
      return;
    }
    onChange({
      ...config,
      curriculumMode: "custom",
      classes: config.classes.map((c) =>
        c.id !== selectedClass.id
          ? c
          : { ...c, arms: [...c.arms, ...toAdd] },
      ),
      updatedAt: new Date().toISOString(),
    });
    setNewArmName("");
  };

  const handleApplyArmsToAllClasses = () => {
    if (!selectedClass) return;
    const templateArmNames = selectedClass.arms.map((a) => a.name);
    const nowTs = Date.now();
    onChange({
      ...config,
      curriculumMode: "custom",
      classes: config.classes.map((cls) => {
        if (cls.id === selectedClass.id) return cls;
        const existingByName = new Map(
          cls.arms.map((a) => [a.name.toLowerCase(), a]),
        );
        return {
          ...cls,
          arms: templateArmNames.map((armName, idx) => {
            const existing = existingByName.get(armName.toLowerCase());
            return (
              existing || {
                id: `${cls.id}_arm_${nowTs}_${idx}`,
                name: armName,
                formTeacherName: "",
                students: [],
              }
            );
          }),
        };
      }),
      updatedAt: new Date().toISOString(),
    });
    showQuickNotice(
      templateArmNames.length === 0
        ? `Cleared arms across all ${config.classes.length} classes.`
        : `Applied (${templateArmNames.join(", ")}) arms to all ${config.classes.length} classes.`,
    );
  };

  const handleAddSubjects = () => {
    if (!selectedClass) return;
    const entries = newSubjectName
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (entries.length === 0) return;
    const nowTs = Date.now();
    const existingLower = new Set(
      selectedClass.subjects.map((s) => s.name.toLowerCase()),
    );
    const toAdd = entries
      .filter((name) => !existingLower.has(name.toLowerCase()))
      .map((name, idx) => ({
        id: `${selectedClass.id}_sub_${nowTs}_${idx}`,
        name,
        code: name
          .replace(/[^a-z0-9]/gi, "")
          .slice(0, 4)
          .toUpperCase(),
        assessmentWeights: { ...config.assessmentWeights },
        promotionPassMark: config.promotionPassMark ?? 50,
      }));
    if (toAdd.length === 0) {
      setNewSubjectName("");
      return;
    }
    onChange({
      ...config,
      curriculumMode: "custom",
      classes: config.classes.map((c) =>
        c.id !== selectedClass.id
          ? c
          : { ...c, subjects: [...c.subjects, ...toAdd] },
      ),
      updatedAt: new Date().toISOString(),
    });
    setSelectedSubjectId(toAdd[0].id);
    setNewSubjectName("");
  };

  const handleApplySubjectsToStage = () => {
    if (!selectedClass) return;
    const sameStageCount = config.classes.filter(
      (c) => c.stage === selectedClass.stage,
    ).length;
    const nowTs = Date.now();
    onChange({
      ...config,
      curriculumMode: "custom",
      classes: config.classes.map((cls) => {
        if (cls.id === selectedClass.id || cls.stage !== selectedClass.stage) {
          return cls;
        }
        return {
          ...cls,
          subjects: selectedClass.subjects.map((sub, idx) => ({
            id: `${cls.id}_sub_${nowTs}_${idx}`,
            name: sub.name,
            code: sub.code,
            assessmentWeights: sub.assessmentWeights
              ? { ...sub.assessmentWeights }
              : { ...config.assessmentWeights },
            promotionPassMark:
              sub.promotionPassMark ?? config.promotionPassMark ?? 50,
          })),
        };
      }),
      updatedAt: new Date().toISOString(),
    });
    showQuickNotice(
      `Applied ${selectedClass.subjects.length} subjects to all ${sameStageCount} ${selectedClass.stage} classes.`,
    );
  };

  const activeSubjectWeights =
    selectedSubject?.assessmentWeights || config.assessmentWeights;
  const activeSubjectPassMark =
    selectedSubject?.promotionPassMark ?? config.promotionPassMark ?? 50;
  const totalAssessmentWeight =
    (activeSubjectWeights.ca1Max || 0) +
    (activeSubjectWeights.ca2Max || 0) +
    (activeSubjectWeights.examMax || 0);

  const updateSelectedSubjectGrading = (
    updater: (sub: NonNullable<typeof selectedSubject>) => NonNullable<typeof selectedSubject>,
  ) => {
    if (!selectedClass || !selectedSubject) return;
    onChange({
      ...config,
      curriculumMode: "custom",
      classes: config.classes.map((cls) =>
        cls.id !== selectedClass.id
          ? cls
          : {
              ...cls,
              subjects: cls.subjects.map((sub) =>
                sub.id === selectedSubject.id ? updater(sub) : sub,
              ),
            },
      ),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleCopyWeightsToClassSubjects = () => {
    if (!selectedClass || !selectedSubject) return;
    const weightsToCopy = { ...activeSubjectWeights };
    const passMarkToCopy = activeSubjectPassMark;
    onChange({
      ...config,
      curriculumMode: "custom",
      classes: config.classes.map((cls) =>
        cls.id !== selectedClass.id
          ? cls
          : {
              ...cls,
              subjects: cls.subjects.map((sub) => ({
                ...sub,
                assessmentWeights: { ...weightsToCopy },
                promotionPassMark: passMarkToCopy,
              })),
            },
      ),
      updatedAt: new Date().toISOString(),
    });
    showQuickNotice(
      `Copied ${selectedSubject.name} weights & pass mark to all ${selectedClass.subjects.length} subjects in ${selectedClass.name}.`,
    );
  };

  return (
    <div className="p-5 bg-slate-50 dark:bg-slate-900/50 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#0078d4] dark:text-[#04a4ec] font-heading flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span>Basic Education System Preset</span>
          </p>
          <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-white mt-1 leading-snug">
            {config.systemName}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed tabular-nums">
            {activeSession?.name} • {activeSession?.terms.length || 0} Terms •{" "}
            {config.classes.length > 0 ? (
              <>
                {config.classes.length} Classes ({config.classes[0]?.name}
                {config.classes.length > 1
                  ? ` – ${config.classes[config.classes.length - 1]?.name}`
                  : ""}
                )
              </>
            ) : (
              "0 Classes added yet"
            )}{" "}
            • {config.assessmentWeights.ca1Label} ({config.assessmentWeights.ca1Max}) +{" "}
            {config.assessmentWeights.ca2Label} ({config.assessmentWeights.ca2Max}) +{" "}
            {config.assessmentWeights.examLabel} ({config.assessmentWeights.examMax})
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
            Click preset classes below to add the ones your school runs, then optionally add your own arms or subjects anytime.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {showPromotion && (
            <button
              type="button"
              onClick={() => setPromotionModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0078d4] hover:bg-[#006cbd] text-xs font-bold text-white cursor-pointer whitespace-nowrap transition shadow-2xs"
            >
              <GraduationCap className="w-3.5 h-3.5" />
              <span>Promote Classes</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setCustomizeOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-[#0078d4] text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap transition"
          >
            <Sliders className="w-3.5 h-3.5 text-[#0078d4] dark:text-[#04a4ec]" />
            <span>{customizeOpen ? "Hide Customisation" : "Customise Our Way"}</span>
          </button>
          <button
            type="button"
            onClick={handleResetToPreset}
            title="Reload Country Preset"
            className="p-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:text-[#0078d4] text-slate-500 dark:text-slate-400 cursor-pointer transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Inline confirmation before overwriting custom structure */}
      {pendingPresetAction && (
        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-300 dark:border-amber-700 text-xs text-amber-900 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <span>
              Switching to <strong>{pendingPresetAction.label}</strong> will replace your custom classes, arms, and subjects. Keep your edits or switch?
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPendingPresetAction(null)}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold cursor-pointer"
            >
              Keep My Edits
            </button>
            <button
              type="button"
              onClick={() => applyPresetFresh(pendingPresetAction.mode)}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer"
            >
              Switch Preset
            </button>
          </div>
        </div>
      )}

      {(promotionToast || bulkToast) && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{promotionToast || bulkToast}</span>
        </div>
      )}

      {/* Curriculum Style Switcher */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        {(
          [
            { id: "preset", label: `${country.name} Preset` },
            { id: "british", label: "British System" },
            { id: "american", label: "American K–12" },
            { id: "custom", label: "My School Way" },
          ] as const
        ).map((item) => {
          const active = config.curriculumMode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleCurriculumMode(item.id)}
              className={`px-3 py-2 rounded-xl border text-xs font-bold transition text-center leading-tight cursor-pointer ${
                active
                  ? "bg-[#0078d4] border-[#0078d4] text-white shadow-2xs"
                  : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Essential Quick-Start Row: Active Session & Tuition Billing Cadence */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 font-heading">
            Active Academic Session
          </label>
          <input
            type="text"
            value={activeSession?.name || ""}
            onChange={(e) => {
              const val = e.target.value;
              onChange({
                ...config,
                sessions: config.sessions.map((s) =>
                  s.id === activeSession?.id ? { ...s, name: val } : s,
                ),
                updatedAt: new Date().toISOString(),
              });
            }}
            placeholder="e.g. 2026/2027 Academic Session"
            className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#0078d4]/40"
          />
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 font-heading flex items-center gap-1.5">
            <CreditCard className="w-3.5 h-3.5 text-[#0078d4] dark:text-[#04a4ec]" />
            Default Tuition Fee Cycle
          </label>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: "per_term", label: "Per Term" },
                { id: "per_session", label: "Per Session" },
              ] as const
            ).map((opt) => {
              const active = config.tuitionConfig.billingCadence === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    onChange({
                      ...config,
                      tuitionConfig: {
                        ...config.tuitionConfig,
                        billingCadence: opt.id,
                      },
                      updatedAt: new Date().toISOString(),
                    })
                  }
                  className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition cursor-pointer ${
                    active
                      ? "bg-white dark:bg-slate-800 border-[#0078d4] text-[#0078d4] dark:text-[#04a4ec] ring-2 ring-[#0078d4]/20"
                      : "bg-white/70 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Default Payment Terms */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 font-heading">
            Default Payment Terms
          </label>
          <select
            value={config.tuitionConfig.paymentTermsAllowed}
            onChange={(e) =>
              onChange({
                ...config,
                tuitionConfig: {
                  ...config.tuitionConfig,
                  paymentTermsAllowed: e.target.value as
                    | "one-time"
                    | "installment"
                    | "both",
                },
                updatedAt: new Date().toISOString(),
              })
            }
            className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-900 dark:text-white cursor-pointer"
          >
            <option value="both">Both (Pay in Full &amp; Instalments)</option>
            <option value="one-time">Pay in Full Only</option>
            <option value="installment">Instalments Only</option>
          </select>
        </div>

        {config.tuitionConfig.paymentTermsAllowed !== "one-time" && (
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 font-heading">
              Instalment Plan
            </label>
            <select
              value={config.tuitionConfig.installmentInterval}
              onChange={(e) =>
                onChange({
                  ...config,
                  tuitionConfig: {
                    ...config.tuitionConfig,
                    installmentInterval: e.target.value as
                      | "weekly"
                      | "monthly"
                      | "custom",
                  },
                  updatedAt: new Date().toISOString(),
                })
              }
              className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-900 dark:text-white cursor-pointer"
            >
              <option value="custom">Custom Milestones (e.g. 50/50)</option>
              <option value="monthly">Monthly Instalments</option>
              <option value="weekly">Weekly Instalments</option>
            </select>
          </div>
        )}
      </div>

      {/* Preset Classes — Click to Add / Save */}
      <div className="space-y-4">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 font-heading">
                Preset Classes — Click to Add ({presetClassTemplates.length})
              </span>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Click any class below to add it to your school. Arms are optional and can be added in any format after selecting a class.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {presetClassTemplates.some((tpl) => !isPresetClassAdded(tpl.name)) && (
                <button
                  type="button"
                  onClick={handleAddAllPresetClasses}
                  className="text-[11px] font-bold text-[#0078d4] dark:text-[#04a4ec] hover:underline cursor-pointer"
                >
                  + Add All
                </button>
              )}
              {config.classes.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onChange({
                      ...config,
                      classes: [],
                      updatedAt: new Date().toISOString(),
                    });
                    setSelectedClassId("");
                  }}
                  className="text-[11px] font-semibold text-slate-500 hover:text-red-500 cursor-pointer"
                >
                  Clear All
                </button>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {presetClassTemplates.map((tpl) => {
              const added = isPresetClassAdded(tpl.name);
              return (
                <button
                  key={`${tpl.stage}-${tpl.name}`}
                  type="button"
                  onClick={() => handleTogglePresetClass(tpl)}
                  title={added ? "Added — click to remove" : "Click to add class"}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition ${
                    added
                      ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700 hover:bg-emerald-100 dark:hover:bg-emerald-950/60"
                      : "bg-white dark:bg-slate-800 border-dashed border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:border-[#0078d4] hover:text-[#0078d4] dark:hover:text-[#04a4ec]"
                  }`}
                >
                  {added ? (
                    <Check className="w-3 h-3 shrink-0" />
                  ) : (
                    <Plus className="w-3 h-3 shrink-0" />
                  )}
                  <span>{tpl.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* School's Added / Saved Classes */}
        <div className="pt-2 border-t border-slate-200/80 dark:border-slate-700/80">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 font-heading">
              Your School&apos;s Classes ({config.classes.length})
            </span>
            {config.classes.length > 0 && (
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Click any added class to rename it or add arms &amp; subjects
              </span>
            )}
          </div>
          {config.classes.length === 0 ? (
            <div className="p-3 rounded-xl bg-white dark:bg-slate-800/70 border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400">
              No classes added yet. Click any preset classes above to add them, or click{" "}
              <button
                type="button"
                onClick={() => setCustomizeOpen(true)}
                className="font-bold text-[#0078d4] dark:text-[#04a4ec] hover:underline cursor-pointer"
              >
                Customise Our Way
              </button>{" "}
              to add your own custom class names.
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {config.classes.map((cls) => (
                <button
                  key={cls.id}
                  type="button"
                  onClick={() => {
                    setSelectedClassId(cls.id);
                    setCustomizeOpen(true);
                  }}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition ${
                    customizeOpen && selectedClass?.id === cls.id
                      ? "bg-[#0078d4] text-white border-[#0078d4]"
                      : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-[#0078d4]"
                  }`}
                >
                  {cls.name}
                  {cls.arms.length > 0
                    ? ` (${cls.arms.map((a) => a.name).join("/")})`
                    : ""}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Expandable Personal School Customization Drawer */}
      {customizeOpen && (
        <div className="pt-4 border-t border-slate-200 dark:border-slate-700 space-y-5 animate-in fade-in">
          {/* Selected Class Arms & Subjects Editor (First — most common task!) */}
          {selectedClass && (
            <div className="p-4 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {editingClassId === selectedClass.id ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      type="text"
                      value={editingClassName}
                      onChange={(e) => setEditingClassName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleSaveClassRename(selectedClass.id);
                        }
                      }}
                      className="bg-slate-50 dark:bg-slate-900 border border-[#0078d4] rounded-lg px-2.5 py-1 text-xs font-bold text-slate-900 dark:text-white"
                      autoFocus
                    />
                    <input
                      type="text"
                      value={editingClassStage}
                      onChange={(e) => setEditingClassStage(e.target.value)}
                      placeholder="Stage (e.g. Primary)"
                      className="w-36 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1 text-xs text-slate-800 dark:text-slate-200"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveClassRename(selectedClass.id)}
                      className="p-1.5 rounded-lg bg-[#0078d4] text-white cursor-pointer"
                      title="Save name"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingClassId(null)}
                      className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                      title="Cancel"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5 text-[#0078d4] dark:text-[#04a4ec]" />
                      Editing: {selectedClass.name} ({selectedClass.stage})
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingClassId(selectedClass.id);
                        setEditingClassName(selectedClass.name);
                        setEditingClassStage(selectedClass.stage);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-700 hover:text-[#0078d4] text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" /> Rename
                    </button>
                  </div>
                )}

                {config.classes.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...config,
                        curriculumMode: "custom",
                        classes: config.classes.filter(
                          (c) => c.id !== selectedClass.id,
                        ),
                      })
                    }
                    className="text-[11px] font-bold text-red-500 hover:underline cursor-pointer"
                  >
                    Remove Class
                  </button>
                )}
              </div>

              {/* Arms (optional — can be 0 arms, inline rename, bulk add, apply to all) */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Class Arms / Streams (Optional — leave empty if no arms)
                  </span>
                  {config.classes.length > 1 && (
                    <button
                      type="button"
                      onClick={handleApplyArmsToAllClasses}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0078d4] dark:text-[#04a4ec] hover:underline cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Apply these arms to all {config.classes.length} classes</span>
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedClass.arms.map((arm) => (
                    <span
                      key={arm.id}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      {editingArmId === arm.id ? (
                        <>
                          <input
                            type="text"
                            value={editingArmName}
                            onChange={(e) => setEditingArmName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                const trimmed = editingArmName.trim();
                                if (trimmed) {
                                  onChange({
                                    ...config,
                                    curriculumMode: "custom",
                                    classes: config.classes.map((c) =>
                                      c.id !== selectedClass.id
                                        ? c
                                        : {
                                            ...c,
                                            arms: c.arms.map((a) =>
                                              a.id === arm.id
                                                ? { ...a, name: trimmed }
                                                : a,
                                            ),
                                          },
                                    ),
                                  });
                                }
                                setEditingArmId(null);
                              }
                            }}
                            className="w-20 bg-white dark:bg-slate-800 border border-[#0078d4] rounded px-1.5 py-0.5 text-xs"
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const trimmed = editingArmName.trim();
                              if (trimmed) {
                                onChange({
                                  ...config,
                                  curriculumMode: "custom",
                                  classes: config.classes.map((c) =>
                                    c.id !== selectedClass.id
                                      ? c
                                      : {
                                          ...c,
                                          arms: c.arms.map((a) =>
                                            a.id === arm.id
                                              ? { ...a, name: trimmed }
                                              : a,
                                          ),
                                        },
                                  ),
                                });
                              }
                              setEditingArmId(null);
                            }}
                            className="text-[#0078d4] cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                        </>
                      ) : (
                        <>
                          <span>{arm.name}</span>
                          <button
                            type="button"
                            title="Rename arm"
                            onClick={() => {
                              setEditingArmId(arm.id);
                              setEditingArmName(arm.name);
                            }}
                            className="text-slate-400 hover:text-[#0078d4] cursor-pointer"
                          >
                            <Pencil className="w-2.5 h-2.5" />
                          </button>
                          <button
                            type="button"
                            title="Remove arm"
                            onClick={() =>
                              onChange({
                                ...config,
                                curriculumMode: "custom",
                                classes: config.classes.map((c) =>
                                  c.id !== selectedClass.id
                                    ? c
                                    : {
                                        ...c,
                                        arms: c.arms.filter((a) => a.id !== arm.id),
                                      },
                                ),
                              })
                            }
                            className="text-slate-400 hover:text-red-500 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </>
                      )}
                    </span>
                  ))}
                  {selectedClass.arms.length === 0 && (
                    <span className="text-[11px] text-slate-400 italic py-1">
                      No arms added (single class — add arms only if your school divides this class into streams or sections)
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="font-semibold">Examples (click to fill or type your own):</span>
                  {[
                    "A, B, C",
                    "Gold, Silver, Bronze",
                    "Science, Art, Commercial",
                    "North, South",
                  ].map((example) => (
                    <button
                      key={example}
                      type="button"
                      onClick={() => setNewArmName(example)}
                      className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-[#0078d4] text-slate-600 dark:text-slate-300 font-medium cursor-pointer transition"
                    >
                      {example}
                    </button>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={newArmName}
                    onChange={(e) => setNewArmName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddArms();
                      }
                    }}
                    placeholder="Type arm names, comma-separated (e.g. A, B or Ruby, Pearl or Science, Art)"
                    className="flex-1 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={handleAddArms}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    + Add Arm
                  </button>
                </div>
              </div>

              {/* Subjects */}
              {!compact && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Subjects ({selectedClass.subjects.length})
                    </span>
                    {config.classes.filter((c) => c.stage === selectedClass.stage)
                      .length > 1 && (
                      <button
                        type="button"
                        onClick={handleApplySubjectsToStage}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0078d4] dark:text-[#04a4ec] hover:underline cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Apply to all {selectedClass.stage} classes</span>
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedClass.subjects.map((sub) => (
                      <span
                        key={sub.id}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-300"
                      >
                        {editingSubjectId === sub.id ? (
                          <>
                            <input
                              type="text"
                              value={editingSubjectName}
                              onChange={(e) => setEditingSubjectName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  const trimmed = editingSubjectName.trim();
                                  if (trimmed) {
                                    onChange({
                                      ...config,
                                      curriculumMode: "custom",
                                      classes: config.classes.map((c) =>
                                        c.id !== selectedClass.id
                                          ? c
                                          : {
                                              ...c,
                                              subjects: c.subjects.map((s) =>
                                                s.id === sub.id
                                                  ? { ...s, name: trimmed }
                                                  : s,
                                              ),
                                            },
                                      ),
                                    });
                                  }
                                  setEditingSubjectId(null);
                                }
                              }}
                              className="w-28 bg-white dark:bg-slate-800 border border-[#0078d4] rounded px-1.5 py-0.5 text-[11px]"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const trimmed = editingSubjectName.trim();
                                if (trimmed) {
                                  onChange({
                                    ...config,
                                    curriculumMode: "custom",
                                    classes: config.classes.map((c) =>
                                      c.id !== selectedClass.id
                                        ? c
                                        : {
                                            ...c,
                                            subjects: c.subjects.map((s) =>
                                              s.id === sub.id
                                                ? { ...s, name: trimmed }
                                                : s,
                                            ),
                                          },
                                    ),
                                  });
                                }
                                setEditingSubjectId(null);
                              }}
                              className="text-[#0078d4] cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                            </button>
                          </>
                        ) : (
                          <>
                            <span>{sub.name}</span>
                            <button
                              type="button"
                              title="Rename subject"
                              onClick={() => {
                                setEditingSubjectId(sub.id);
                                setEditingSubjectName(sub.name);
                              }}
                              className="text-slate-400 hover:text-[#0078d4] cursor-pointer"
                            >
                              <Pencil className="w-2.5 h-2.5" />
                            </button>
                            {selectedClass.subjects.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  onChange({
                                    ...config,
                                    curriculumMode: "custom",
                                    classes: config.classes.map((c) =>
                                      c.id !== selectedClass.id
                                        ? c
                                        : {
                                            ...c,
                                            subjects: c.subjects.filter(
                                              (s) => s.id !== sub.id,
                                            ),
                                          },
                                    ),
                                  })
                                }
                                className="text-slate-400 hover:text-red-500 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </>
                        )}
                      </span>
                    ))}
                  </div>
                  <div className="flex gap-1.5 pt-1">
                    <input
                      type="text"
                      value={newSubjectName}
                      onChange={(e) => setNewSubjectName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddSubjects();
                        }
                      }}
                      placeholder={`Add subject(s) to ${selectedClass.name} (comma-separated)...`}
                      className="flex-1 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={handleAddSubjects}
                      className="px-3 py-1.5 rounded-lg bg-[#0078d4] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                    >
                      + Subject
                    </button>
                  </div>
                </div>
              )}

              {/* Per-Class Admission Requirements & Required Documents */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-700 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                    Class Entry Requirements ({selectedClass.name})
                  </span>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Eligibility rules for enrolling into {selectedClass.name}{" "}
                    (e.g. Passing entrance assessment, previous class report card).
                  </p>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={newClassReq}
                      onChange={(e) => setNewClassReq(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          const val = newClassReq.trim();
                          if (!val) return;
                          onChange({
                            ...config,
                            curriculumMode: "custom",
                            classes: config.classes.map((c) =>
                              c.id !== selectedClass.id
                                ? c
                                : {
                                    ...c,
                                    requirements: [...(c.requirements || []), val],
                                  },
                            ),
                          });
                          setNewClassReq("");
                        }
                      }}
                      placeholder="Example: Age 6+ or completed Nursery 3"
                      className="flex-1 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const val = newClassReq.trim();
                        if (!val) return;
                        onChange({
                          ...config,
                          curriculumMode: "custom",
                          classes: config.classes.map((c) =>
                            c.id !== selectedClass.id
                              ? c
                              : {
                                  ...c,
                                  requirements: [...(c.requirements || []), val],
                                },
                          ),
                        });
                        setNewClassReq("");
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[#0078d4] text-white text-xs font-bold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {(selectedClass.requirements || []).length > 0 && (
                    <ul className="space-y-1">
                      {(selectedClass.requirements || []).map((req, idx) => (
                        <li
                          key={`${req}_${idx}`}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200"
                        >
                          <span>• {req}</span>
                          <button
                            type="button"
                            onClick={() =>
                              onChange({
                                ...config,
                                curriculumMode: "custom",
                                classes: config.classes.map((c) =>
                                  c.id !== selectedClass.id
                                    ? c
                                    : {
                                        ...c,
                                        requirements: (c.requirements || []).filter(
                                          (_, i) => i !== idx,
                                        ),
                                      },
                                ),
                              })
                            }
                            className="text-slate-400 hover:text-red-500 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="space-y-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                    Required Admission Documents ({selectedClass.name})
                  </span>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Documents parents or students must submit when enrolling into{" "}
                    {selectedClass.name} (e.g. Birth Certificate, Transfer Letter).
                  </p>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={newClassDoc}
                      onChange={(e) => setNewClassDoc(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          const val = newClassDoc.trim();
                          if (!val) return;
                          onChange({
                            ...config,
                            curriculumMode: "custom",
                            classes: config.classes.map((c) =>
                              c.id !== selectedClass.id
                                ? c
                                : {
                                    ...c,
                                    requiredDocuments: [
                                      ...(c.requiredDocuments || []),
                                      val,
                                    ],
                                  },
                            ),
                          });
                          setNewClassDoc("");
                        }
                      }}
                      placeholder="Example: Birth Certificate / Previous Report"
                      className="flex-1 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const val = newClassDoc.trim();
                        if (!val) return;
                        onChange({
                          ...config,
                          curriculumMode: "custom",
                          classes: config.classes.map((c) =>
                            c.id !== selectedClass.id
                              ? c
                              : {
                                  ...c,
                                  requiredDocuments: [
                                    ...(c.requiredDocuments || []),
                                    val,
                                  ],
                                },
                          ),
                        });
                        setNewClassDoc("");
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[#0078d4] text-white text-xs font-bold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {(selectedClass.requiredDocuments || []).length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {(selectedClass.requiredDocuments || []).map((doc, idx) => (
                        <span
                          key={`${doc}_${idx}`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#e2f0fb] dark:bg-[#1a384f] text-[#0078d4] dark:text-[#04a4ec] text-xs font-semibold"
                        >
                          <span>{doc}</span>
                          <button
                            type="button"
                            onClick={() =>
                              onChange({
                                ...config,
                                curriculumMode: "custom",
                                classes: config.classes.map((c) =>
                                  c.id !== selectedClass.id
                                    ? c
                                    : {
                                        ...c,
                                        requiredDocuments: (
                                          c.requiredDocuments || []
                                        ).filter((_, i) => i !== idx),
                                      },
                                ),
                              })
                            }
                            className="hover:text-red-500 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Milestone Class & Awarded Qualification */}
              {(() => {
                const basicQualOptions = getQualificationTypeOptions({
                  orgType: "basic",
                  institutionPhase: config.institutionPhase || institutionPhase,
                });
                const stageLower = (selectedClass.stage || "").toLowerCase();
                const suggestedQualType = stageLower.includes("senior")
                  ? "senior_secondary_cert"
                  : stageLower.includes("junior")
                    ? "junior_secondary_cert"
                    : stageLower.includes("primary")
                      ? "primary_leaving"
                      : stageLower.includes("early") || stageLower.includes("nursery")
                        ? "early_years_completion"
                        : "basic_promotion_cert";
                const rawActiveQualType =
                  selectedClass.awardedQualificationType || suggestedQualType;
                const activeQualType = isQualificationAllowedForOrg(
                  rawActiveQualType,
                  {
                    orgType: "basic",
                    institutionPhase: config.institutionPhase || institutionPhase,
                  },
                )
                  ? rawActiveQualType
                  : suggestedQualType;
                const activeQualSelectValue =
                  getQualificationSelectValue(activeQualType);
                const isCustomQualSelected =
                  isCustomQualificationType(activeQualType);
                const customQualText =
                  getCustomQualificationTypeText(activeQualType);
                const activeQualTitle = selectedClass.qualificationTitle || "";

                const updateClassMilestone = (patch: {
                  isMilestoneClass?: boolean;
                  awardedQualificationType?: string;
                  qualificationTitle?: string;
                }) => {
                  onChange({
                    ...config,
                    curriculumMode: "custom",
                    classes: config.classes.map((c) =>
                      c.id !== selectedClass.id ? c : { ...c, ...patch },
                    ),
                  });
                };

                return (
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-700 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(selectedClass.isMilestoneClass)}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            updateClassMilestone({
                              isMilestoneClass: checked,
                              ...(checked && !selectedClass.awardedQualificationType
                                ? { awardedQualificationType: suggestedQualType }
                                : {}),
                            });
                          }}
                          className="w-4 h-4 accent-[#0078d4] rounded cursor-pointer"
                        />
                        <Award className="w-3.5 h-3.5 text-[#0078d4] dark:text-[#04a4ec]" />
                        <span>
                          Milestone Class ({selectedClass.name}) — Link Awarded Qualification
                        </span>
                      </label>
                      {selectedClass.isMilestoneClass && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                          Milestone Active
                        </span>
                      )}
                    </div>

                    {selectedClass.isMilestoneClass && (
                      <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                              Awarded Qualification Type
                            </label>
                            <select
                              value={activeQualSelectValue}
                              onChange={(e) =>
                                updateClassMilestone({
                                  awardedQualificationType:
                                    e.target.value === "other"
                                      ? encodeCustomQualificationType(customQualText)
                                      : e.target.value,
                                })
                              }
                              className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-900 dark:text-white"
                            >
                              {basicQualOptions.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            {isCustomQualSelected && (
                              <div className="mt-2 p-2.5 rounded-lg bg-[#f0f7fd] dark:bg-[#0d2233] border border-[#b7dcf7] dark:border-[#1e4666] space-y-1">
                                <label className="block text-[10px] font-bold uppercase tracking-wider text-[#0078d4] dark:text-[#04a4ec]">
                                  Specify Custom Qualification / Credential Type *
                                </label>
                                <input
                                  type="text"
                                  value={customQualText}
                                  onChange={(e) =>
                                    updateClassMilestone({
                                      awardedQualificationType:
                                        encodeCustomQualificationType(e.target.value),
                                    })
                                  }
                                  placeholder="Type the exact qualification type (e.g. Montessori Primary Award)"
                                  className="w-full bg-white dark:bg-slate-900 border border-[#0078d4]/40 dark:border-[#04a4ec]/40 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0078d4]/30"
                                />
                                {!customQualText.trim() && (
                                  <p className="text-[10px] font-medium text-amber-700 dark:text-amber-300">
                                    Please explicitly type the custom qualification or credential type above.
                                  </p>
                                )}
                              </div>
                            )}
                          </div>

                          <div>
                            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                              Qualification Title
                            </label>
                            <input
                              type="text"
                              value={activeQualTitle}
                              onChange={(e) =>
                                updateClassMilestone({
                                  qualificationTitle: e.target.value,
                                })
                              }
                              placeholder={
                                getQualificationTypeMeta(activeQualType)?.titlePlaceholder ||
                                `e.g. ${selectedClass.name} Completion Certificate`
                              }
                              className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-900 dark:text-white"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800 text-[11px]">
                          <div>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                              Auto Certificate Header Text
                            </span>
                            <span className="font-bold text-slate-800 dark:text-slate-100">
                              {deriveCertificateHeaderText(activeQualType)}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                              Auto Certificate Qualification Title
                            </span>
                            <span className="font-bold text-slate-800 dark:text-slate-100">
                              {deriveCertificateQualificationTitle(
                                activeQualTitle,
                                activeQualType,
                                `${selectedClass.name} Milestone Certificate`,
                              )}
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* General Class Credentials Description & Refund Policy (Arms not included) */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-700 grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                    Certification &amp; Digital Credentials Description ({selectedClass.name})
                  </label>
                  <textarea
                    rows={3}
                    value={selectedClass.certificationDetails || ""}
                    onChange={(e) =>
                      onChange({
                        ...config,
                        curriculumMode: "custom",
                        classes: config.classes.map((c) =>
                          c.id !== selectedClass.id
                            ? c
                            : { ...c, certificationDetails: e.target.value },
                        ),
                      })
                    }
                    placeholder="Describe the certificate or credential issued for this class, verification ID, or accreditation details..."
                    className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-900 dark:text-white leading-relaxed"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                    Refund Policy &amp; Guarantee Window ({selectedClass.name})
                  </label>
                  <textarea
                    rows={3}
                    value={selectedClass.refundPolicy || ""}
                    onChange={(e) =>
                      onChange({
                        ...config,
                        curriculumMode: "custom",
                        classes: config.classes.map((c) =>
                          c.id !== selectedClass.id
                            ? c
                            : { ...c, refundPolicy: e.target.value },
                        ),
                      })
                    }
                    placeholder="e.g. 14-day tuition refund window if requested before the second week of term."
                    className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-900 dark:text-white leading-relaxed"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Add Custom Class(es) */}
          <div className="space-y-2">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 font-heading">
              Add Class Level(s)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={newClassName}
                onChange={(e) => setNewClassName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddClass();
                  }
                }}
                placeholder="e.g. Creche, Reception, Year 7 (comma-separated for multiple)"
                className="flex-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-white"
              />
              <select
                value={newClassStage}
                onChange={(e) => setNewClassStage(e.target.value)}
                className="sm:w-40 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white cursor-pointer"
              >
                {DEFAULT_STAGE_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
                <option value="__custom__">Custom Stage...</option>
              </select>
              {newClassStage === "__custom__" && (
                <input
                  type="text"
                  value={customStageName}
                  onChange={(e) => setCustomStageName(e.target.value)}
                  placeholder="Stage name"
                  className="sm:w-32 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                />
              )}
              <button
                type="button"
                onClick={handleAddClass}
                className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-[#0078d4] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" /> Add Class
              </button>
            </div>
          </div>

          {/* Terms Editor */}
          <div className="space-y-2">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 font-heading">
              Terms in Session
            </label>
            <div className="flex flex-wrap gap-1.5">
              {(activeSession?.terms || []).map((term) => (
                <div
                  key={term.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200"
                >
                  {editingTermId === term.id ? (
                    <>
                      <input
                        type="text"
                        value={editingTermName}
                        onChange={(e) => setEditingTermName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            const trimmed = editingTermName.trim();
                            if (trimmed && activeSession) {
                              onChange({
                                ...config,
                                curriculumMode: "custom",
                                sessions: config.sessions.map((s) =>
                                  s.id !== activeSession.id
                                    ? s
                                    : {
                                        ...s,
                                        terms: s.terms.map((t) =>
                                          t.id === term.id
                                            ? { ...t, name: trimmed }
                                            : t,
                                        ),
                                      },
                                ),
                              });
                            }
                            setEditingTermId(null);
                          }
                        }}
                        className="w-28 bg-slate-50 dark:bg-slate-900 border border-[#0078d4] rounded px-1.5 py-0.5 text-xs"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const trimmed = editingTermName.trim();
                          if (trimmed && activeSession) {
                            onChange({
                              ...config,
                              curriculumMode: "custom",
                              sessions: config.sessions.map((s) =>
                                s.id !== activeSession.id
                                  ? s
                                  : {
                                      ...s,
                                      terms: s.terms.map((t) =>
                                        t.id === term.id
                                          ? { ...t, name: trimmed }
                                          : t,
                                      ),
                                    },
                              ),
                            });
                          }
                          setEditingTermId(null);
                        }}
                        className="text-[#0078d4] cursor-pointer"
                      >
                        <Check className="w-3 h-3" />
                      </button>
                    </>
                  ) : (
                    <>
                      <span>{term.name}</span>
                      <button
                        type="button"
                        title="Rename term"
                        onClick={() => {
                          setEditingTermId(term.id);
                          setEditingTermName(term.name);
                        }}
                        className="text-slate-400 hover:text-[#0078d4] cursor-pointer"
                      >
                        <Pencil className="w-2.5 h-2.5" />
                      </button>
                      {(activeSession?.terms.length || 0) > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            onChange({
                              ...config,
                              curriculumMode: "custom",
                              sessions: config.sessions.map((s) =>
                                s.id !== activeSession?.id
                                  ? s
                                  : {
                                      ...s,
                                      terms: s.terms.filter((t) => t.id !== term.id),
                                    },
                              ),
                            })
                          }
                          className="text-slate-400 hover:text-red-500 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newTermName}
                onChange={(e) => setNewTermName(e.target.value)}
                placeholder="Add term (e.g. Summer Term)"
                className="flex-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={() => {
                  const trimmed = newTermName.trim();
                  if (!trimmed || !activeSession) return;
                  onChange({
                    ...config,
                    curriculumMode: "custom",
                    sessions: config.sessions.map((s) =>
                      s.id !== activeSession.id
                        ? s
                        : {
                            ...s,
                            terms: [
                              ...s.terms,
                              {
                                id: `bterm_${Date.now()}`,
                                name: trimmed,
                                order: s.terms.length + 1,
                              },
                            ],
                          },
                    ),
                  });
                  setNewTermName("");
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                + Term
              </button>
            </div>
          </div>

          {/* Per-Subject Assessment Weights (CA1 / CA2 / Exam) & Promotion Pass Mark */}
          <div className="p-4 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 font-heading">
                  Per-Subject Assessment Weights &amp; Promotion Pass Mark
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Configure CA1, CA2, Exam weights and pass mark individually for each subject.
                </p>
              </div>
              {selectedSubject && (
                <span
                  className={`text-[11px] font-bold tabular-nums ${
                    totalAssessmentWeight === 100
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-amber-600 dark:text-amber-400"
                  }`}
                >
                  {selectedSubject.name} Total: {totalAssessmentWeight}%
                </span>
              )}
            </div>

            {config.classes.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 italic">
                Add at least one class above to configure per-subject assessment weights and pass marks.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                      Class
                    </label>
                    <select
                      value={selectedClass?.id || ""}
                      onChange={(e) => {
                        const nextClassId = e.target.value;
                        setSelectedClassId(nextClassId);
                        const nextCls = config.classes.find(
                          (c) => c.id === nextClassId,
                        );
                        setSelectedSubjectId(nextCls?.subjects[0]?.id || "");
                      }}
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 font-semibold text-slate-900 dark:text-white"
                    >
                      {config.classes.map((cls) => (
                        <option key={cls.id} value={cls.id}>
                          {cls.name} ({cls.subjects.length} subjects)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                      Subject
                    </label>
                    <select
                      value={selectedSubject?.id || ""}
                      disabled={!selectedClass}
                      onChange={(e) => {
                        if (e.target.value === "__add_new_subject__") {
                          setShowInlineAddSubject(true);
                          setInlineNewSubjectName("");
                          return;
                        }
                        setShowInlineAddSubject(false);
                        setSelectedSubjectId(e.target.value);
                      }}
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 font-semibold text-slate-900 dark:text-white disabled:opacity-50"
                    >
                      {!selectedClass || selectedClass.subjects.length === 0 ? (
                        <option value="">No subjects in this class yet</option>
                      ) : (
                        selectedClass.subjects.map((sub) => {
                          const sw = sub.assessmentWeights || config.assessmentWeights;
                          const pm = sub.promotionPassMark ?? config.promotionPassMark ?? 50;
                          return (
                            <option key={sub.id} value={sub.id}>
                              {sub.name} ({sw.ca1Max}/{sw.ca2Max}/{sw.examMax} · Pass {pm}%)
                            </option>
                          );
                        })
                      )}
                      {selectedClass && (
                        <option value="__add_new_subject__">
                          + Add New Subject...
                        </option>
                      )}
                    </select>
                    {showInlineAddSubject && selectedClass && (
                      <div className="mt-2 flex items-center gap-1.5">
                        <input
                          type="text"
                          value={inlineNewSubjectName}
                          onChange={(e) => setInlineNewSubjectName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && inlineNewSubjectName.trim()) {
                              e.preventDefault();
                              const trimmed = inlineNewSubjectName.trim();
                              const newId = `sub_${Date.now()}`;
                              onChange({
                                ...config,
                                classes: config.classes.map((c) =>
                                  c.id === selectedClass.id
                                    ? {
                                        ...c,
                                        subjects: [
                                          ...c.subjects,
                                          {
                                            id: newId,
                                            name: trimmed,
                                            isCore: true,
                                            assessmentWeights: { ...config.assessmentWeights },
                                            promotionPassMark: config.promotionPassMark ?? 50,
                                          },
                                        ],
                                      }
                                    : c,
                                ),
                              });
                              setSelectedSubjectId(newId);
                              setInlineNewSubjectName("");
                              setShowInlineAddSubject(false);
                            }
                          }}
                          placeholder={`New subject for ${selectedClass.name} (e.g. Robotics)`}
                          className="flex-1 bg-white dark:bg-slate-900 border border-[#0078d4] rounded-lg px-2.5 py-1 text-xs"
                        />
                        <button
                          type="button"
                          disabled={!inlineNewSubjectName.trim()}
                          onClick={() => {
                            const trimmed = inlineNewSubjectName.trim();
                            if (!trimmed) return;
                            const newId = `sub_${Date.now()}`;
                            onChange({
                              ...config,
                              classes: config.classes.map((c) =>
                                c.id === selectedClass.id
                                  ? {
                                      ...c,
                                      subjects: [
                                        ...c.subjects,
                                        {
                                          id: newId,
                                          name: trimmed,
                                          isCore: true,
                                          assessmentWeights: { ...config.assessmentWeights },
                                          promotionPassMark: config.promotionPassMark ?? 50,
                                        },
                                      ],
                                    }
                                  : c,
                              ),
                            });
                            setSelectedSubjectId(newId);
                            setInlineNewSubjectName("");
                            setShowInlineAddSubject(false);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[#0078d4] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          Add
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowInlineAddSubject(false);
                            setInlineNewSubjectName("");
                          }}
                          className="px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {selectedSubject && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                      <div>
                        <label className="text-[10px] font-bold text-slate-500 block mb-1">
                          1st Assessment ({activeSubjectWeights.ca1Label})
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={activeSubjectWeights.ca1Max}
                          onChange={(e) => {
                            const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                            updateSelectedSubjectGrading((sub) => ({
                              ...sub,
                              assessmentWeights: {
                                ...(sub.assessmentWeights || config.assessmentWeights),
                                ca1Max: val,
                              },
                            }));
                          }}
                          className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 font-bold tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-500 block mb-1">
                          2nd Assessment ({activeSubjectWeights.ca2Label})
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={activeSubjectWeights.ca2Max}
                          onChange={(e) => {
                            const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                            updateSelectedSubjectGrading((sub) => ({
                              ...sub,
                              assessmentWeights: {
                                ...(sub.assessmentWeights || config.assessmentWeights),
                                ca2Max: val,
                              },
                            }));
                          }}
                          className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 font-bold tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-500 block mb-1">
                          {activeSubjectWeights.examLabel} Max (%)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={activeSubjectWeights.examMax}
                          onChange={(e) => {
                            const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                            updateSelectedSubjectGrading((sub) => ({
                              ...sub,
                              assessmentWeights: {
                                ...(sub.assessmentWeights || config.assessmentWeights),
                                examMax: val,
                              },
                            }));
                          }}
                          className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 font-bold tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-500 block mb-1">
                          Promotion Pass Mark (%)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={0.5}
                          value={activeSubjectPassMark}
                          onChange={(e) => {
                            const parsed = Number(e.target.value);
                            const nextPass = Number.isFinite(parsed)
                              ? Math.max(0, Math.min(100, parsed))
                              : 50;
                            updateSelectedSubjectGrading((sub) => ({
                              ...sub,
                              promotionPassMark: nextPass,
                            }));
                          }}
                          className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 font-bold tabular-nums"
                        />
                      </div>
                    </div>

                    {selectedClass && selectedClass.subjects.length > 1 && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={handleCopyWeightsToClassSubjects}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0078d4] dark:text-[#04a4ec] hover:underline cursor-pointer"
                        >
                          <Copy className="w-3 h-3" />
                          <span>
                            Copy these weights &amp; pass mark to all {selectedClass.name} subjects
                          </span>
                        </button>
                      </div>
                    )}
                  </>
                )}
              </>
            )}
          </div>

          {/* Optional Sessions & Admission Schedule (no longer mandatory or forced upfront) */}
          <div className="p-4 rounded-xl bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#0078d4] dark:text-[#04a4ec] font-heading flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" />
                  Academic Sessions &amp; Optional Admission Dates
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Manage additional academic sessions or optionally set admission open/close dates. Leave dates empty if you accept transfers or rolling admissions.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                  Sessions / Year:
                </label>
                <select
                  value={config.sessionsPerYear ?? 1}
                  onChange={(e) => {
                    const count = Math.max(1, Number(e.target.value) || 1);
                    onChange({
                      ...config,
                      sessionsPerYear: count,
                      updatedAt: new Date().toISOString(),
                    });
                  }}
                  className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-900 dark:text-white cursor-pointer"
                >
                  <option value={1}>1 / Year</option>
                  <option value={2}>2 / Year</option>
                  <option value={3}>3 / Year</option>
                  <option value={4}>4 / Year</option>
                </select>
              </div>
            </div>

            {/* Configured Sessions Strip + Add Session */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {config.sessions.map((sess) => {
                  const isCurrent = sess.id === activeSession?.id;
                  return (
                    <div
                      key={sess.id}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold transition ${
                        isCurrent
                          ? "bg-[#0078d4] border-[#0078d4] text-white"
                          : "bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onChange({
                            ...config,
                            activeSessionId: sess.id,
                            activeTermId: sess.terms[0]?.id || config.activeTermId,
                            sessions: config.sessions.map((s) => ({
                              ...s,
                              isCurrent: s.id === sess.id,
                            })),
                            updatedAt: new Date().toISOString(),
                          })
                        }
                        className="cursor-pointer"
                      >
                        {sess.name}
                        {sess.admissionDeadline
                          ? ` · Closes ${sess.admissionDeadline}`
                          : ""}
                      </button>
                      {config.sessions.length > 1 && (
                        <button
                          type="button"
                          title="Remove session"
                          onClick={() => {
                            const remaining = config.sessions.filter(
                              (s) => s.id !== sess.id,
                            );
                            const nextActive =
                              sess.id === activeSession?.id
                                ? remaining[0]
                                : activeSession;
                            onChange({
                              ...config,
                              activeSessionId: nextActive?.id || "",
                              sessions: remaining.map((s) => ({
                                ...s,
                                isCurrent: s.id === nextActive?.id,
                              })),
                              updatedAt: new Date().toISOString(),
                            });
                          }}
                          className={`cursor-pointer ${
                            isCurrent
                              ? "text-white/80 hover:text-white"
                              : "text-slate-400 hover:text-red-500"
                          }`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={newSessionName}
                  onChange={(e) => setNewSessionName(e.target.value)}
                  placeholder="Add another academic session (e.g. 2027/2028 Academic Session)"
                  className="flex-1 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    const trimmed = newSessionName.trim();
                    if (!trimmed) return;
                    const templateTerms = activeSession?.terms?.length
                      ? activeSession.terms.map((t, idx) => ({
                          ...t,
                          id: `bterm_${Date.now()}_${idx}`,
                          isCurrent: idx === 0,
                        }))
                      : [
                          { id: `bterm_${Date.now()}_0`, name: "First Term", order: 1, isCurrent: true },
                          { id: `bterm_${Date.now()}_1`, name: "Second Term", order: 2 },
                          { id: `bterm_${Date.now()}_2`, name: "Third Term", order: 3 },
                        ];
                    const newSessId = `bsess_${Date.now()}`;
                    onChange({
                      ...config,
                      activeSessionId: newSessId,
                      activeTermId: templateTerms[0]?.id || config.activeTermId,
                      sessions: [
                        ...config.sessions.map((s) => ({ ...s, isCurrent: false })),
                        {
                          id: newSessId,
                          name: trimmed,
                          isCurrent: true,
                          admissionStatus: "open",
                          terms: templateTerms,
                        },
                      ],
                      updatedAt: new Date().toISOString(),
                    });
                    setNewSessionName("");
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  + Add Session
                </button>
              </div>
            </div>

            {/* Active Session Optional Admission Window Dates */}
            {activeSession && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                    Admission Opens (Optional)
                  </label>
                  <input
                    type="date"
                    value={activeSession.admissionOpenDate || ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      onChange({
                        ...config,
                        sessions: config.sessions.map((s) =>
                          s.id === activeSession.id
                            ? { ...s, admissionOpenDate: val || undefined }
                            : s,
                        ),
                        updatedAt: new Date().toISOString(),
                      });
                    }}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-white cursor-pointer"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                    Admission Close / Deadline (Optional)
                  </label>
                  <input
                    type="date"
                    value={activeSession.admissionDeadline || ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      const autoStart = val ? getNextDayYmd(val) : undefined;
                      onChange({
                        ...config,
                        sessions: config.sessions.map((s) =>
                          s.id === activeSession.id
                            ? {
                                ...s,
                                admissionDeadline: val || undefined,
                                sessionStartDate: autoStart || s.sessionStartDate,
                              }
                            : s,
                        ),
                        updatedAt: new Date().toISOString(),
                      });
                    }}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-white cursor-pointer"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                    Session Starts (Optional)
                  </label>
                  <input
                    type="date"
                    value={
                      activeSession.sessionStartDate ||
                      (activeSession.admissionDeadline
                        ? getNextDayYmd(activeSession.admissionDeadline)
                        : "")
                    }
                    onChange={(e) => {
                      const val = e.target.value;
                      onChange({
                        ...config,
                        sessions: config.sessions.map((s) =>
                          s.id === activeSession.id
                            ? { ...s, sessionStartDate: val || undefined }
                            : s,
                        ),
                        updatedAt: new Date().toISOString(),
                      });
                    }}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-white cursor-pointer"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Dedicated Save Academic Setup Bar when used in Settings */}
      {onSaveSetup && (
        <div className="pt-3 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3">
          {setupSavedNotice ? (
            <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" /> Academic Setup saved and course creation unlocked!
            </span>
          ) : config.classes.length === 0 ? (
            <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
              Click at least one preset class above (or add a custom class) before saving.
            </span>
          ) : (
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Save directly here without needing to scroll down to the bottom of Settings.
            </span>
          )}
          <button
            type="button"
            disabled={savingSetup || config.classes.length === 0}
            onClick={() => void onSaveSetup(config)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white text-xs font-bold font-heading shadow-xs cursor-pointer transition"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savingSetup ? "Saving Setup..." : "Save Academic Setup"}</span>
          </button>
        </div>
      )}

      {showPromotion && (
        <BasicClassPromotionModal
          isOpen={promotionModalOpen}
          onClose={() => setPromotionModalOpen(false)}
          config={config}
          initialClassId={selectedClass?.id}
          initialArmId={selectedClass?.arms?.[0]?.id}
          performedBy={performedBy || schoolName}
          onApplyPromotion={async (nextConfig, info) => {
            onChange(nextConfig);
            if (onApplyPromotion) {
              await onApplyPromotion(nextConfig, info);
            }
            setPromotionToast(info.message);
            setTimeout(() => setPromotionToast(""), 5000);
          }}
        />
      )}
    </div>
  );
};
