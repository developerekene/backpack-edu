import React, { useState } from 'react';
import { Course, EnrollmentRequest, SpecialNeedsAccommodations } from '../../types';
import { X, Send, CheckCircle, FileText, Award, ShieldCheck, Plus, Trash2, Paperclip, MessageSquare, AlertCircle, Accessibility, Sparkles, Clock, Check, Settings2, HeartHandshake } from 'lucide-react';
import { useAuth } from '../../store/AuthContext';
import { useAppContext } from '../../store/AppContext';
import { useAccessibility, ExamMultiplier } from '../../store/AccessibilityContext';
import { FileUpload } from './FileUpload';
import { generateId } from '../../lib/id';
import { getEffectivePrice, formatPriceWithDecimals } from '../../lib/price';

import { findHigherProgramContext, listAllHigherPrograms } from '../../lib/higherEnrollment';

interface AdditionalDoc {
    id: string;
    name: string;
    url: string;
}

export interface HigherProgramApplicationMeta {
    higherFacultyId?: string;
    higherFacultyName?: string;
    higherDepartmentId?: string;
    higherDepartmentName?: string;
    higherProgramId?: string;
    higherProgramName?: string;
    higherDegreeAward?: string;
    higherEntryLevel?: string;
}

interface EnrollmentModalProps {
    course: Course;
    onClose: () => void;
    onEnroll: (
        paymentMethod: 'one-time' | 'installment',
        documents?: Record<string, string>,
        additionalDocs?: Array<{ id: string; name: string; url: string }>,
        studentNotes?: string,
        sessionId?: string,
        sessionName?: string,
        accommodations?: SpecialNeedsAccommodations,
        higherProgramMeta?: HigherProgramApplicationMeta
    ) => void;
    isReapplication?: boolean;
    previousRequest?: EnrollmentRequest | null;
    higherProgramOverride?: HigherProgramApplicationMeta;
}

export const EnrollmentModal: React.FC<EnrollmentModalProps> = ({
    course,
    onClose,
    onEnroll,
    isReapplication = false,
    previousRequest = null,
    higherProgramOverride,
}) => {
    const { currentUser } = useAuth();
    const { organizations, getCourseAdmissionGate, courseDonations } = useAppContext();
    const {
        studentAccommodations: globalAccommodations,
        examTimeMultiplier: globalMultiplier,
        openAccessibilityModal,
    } = useAccessibility();

    const activeSessionName = course.activeSessionName || (course.admissionSessions && course.admissionSessions.find(s => s.status === 'open')?.name) || 'Current Session';
    const activeSessionId = course.activeSessionId || (course.admissionSessions && course.admissionSessions.find(s => s.status === 'open')?.id);

    const courseOrg = organizations.find(o => o.id === course.orgId || o.ownerId === course.orgId);
    const isBasicEduClassAdmission = courseOrg?.orgType === 'basic' && Boolean(course.basicClassName || course.basicClassId);
    const isHigherEduProgramAdmission = courseOrg?.orgType === 'higher';

    const matchedBasicClass = isBasicEduClassAdmission
        ? (courseOrg?.basicEducationConfig?.classes || []).find(
              c =>
                  (course.basicClassId && c.id === course.basicClassId) ||
                  (course.basicClassName && c.name.toLowerCase() === course.basicClassName.toLowerCase()),
          )
        : undefined;

    const allHigherPrograms = isHigherEduProgramAdmission
        ? listAllHigherPrograms(courseOrg?.higherEducationConfig)
        : [];

    const initialHigherCtx = isHigherEduProgramAdmission
        ? findHigherProgramContext(
              courseOrg?.higherEducationConfig,
              higherProgramOverride?.higherProgramId || course.higherProgramId || previousRequest?.higherProgramId,
              higherProgramOverride?.higherProgramName || course.higherProgramName || previousRequest?.higherProgramName,
          ) || allHigherPrograms[0]
        : undefined;

    const [selectedHigherProgramId, setSelectedHigherProgramId] = useState<string>(
        initialHigherCtx?.program.id || higherProgramOverride?.higherProgramId || course.higherProgramId || ''
    );
    const activeHigherCtx = isHigherEduProgramAdmission
        ? allHigherPrograms.find(p => p.program.id === selectedHigherProgramId) || initialHigherCtx
        : undefined;
    const [selectedEntryLevel, setSelectedEntryLevel] = useState<string>(
        higherProgramOverride?.higherEntryLevel ||
        previousRequest?.higherEntryLevel ||
        course.higherLevel ||
        activeHigherCtx?.program.levels?.[0] ||
        '100L'
    );

    const basicClassDisplayName = matchedBasicClass?.name || course.basicClassName || course.title;
    const higherProgramDisplayName =
        activeHigherCtx?.displayTitle ||
        higherProgramOverride?.higherProgramName ||
        course.higherProgramName ||
        course.title;

    const isVocationalDonationFunded = courseOrg?.orgType === 'vocational' && course.fundingModel === 'donations_sponsorships';
    const gate = isVocationalDonationFunded ? getCourseAdmissionGate(course.id) : null;
    const matchingSponsorship = isVocationalDonationFunded
        ? courseDonations.find(d =>
            d.courseId === course.id &&
            d.donationType === 'sponsorship' &&
            d.sponsoredStudentEmails?.some(e => e.toLowerCase() === currentUser?.email?.toLowerCase())
        )
        : null;

    const [paymentMethod, setPaymentMethod] = useState<'one-time' | 'installment'>(
        previousRequest?.paymentMethod || (course.paymentTermsAllowed === 'installment' ? 'installment' : 'one-time')
    );
    const [documents, setDocuments] = useState<Record<string, string>>(
        previousRequest?.documents || {}
    );
    const [additionalDocs, setAdditionalDocs] = useState<AdditionalDoc[]>(
        previousRequest?.additionalDocuments || []
    );
    const [newDocName, setNewDocName] = useState('');
    const [newDocUrl, setNewDocUrl] = useState('');
    const [studentNotes, setStudentNotes] = useState(
        previousRequest?.studentNotes || ''
    );
    const [loading, setLoading] = useState(false);

    // Accommodations in form
    const existingAcc = previousRequest?.accommodations || currentUser?.accommodations || globalAccommodations;
    const [hasAccommodations, setHasAccommodations] = useState<boolean>(
        Boolean(existingAcc?.enabled || (existingAcc?.disabilityCategories && existingAcc.disabilityCategories.length > 0) || (existingAcc?.examTimeMultiplier && existingAcc.examTimeMultiplier > 1.0))
    );
    const [examMultiplier, setExamMultiplier] = useState<ExamMultiplier>(
        existingAcc?.examTimeMultiplier || globalMultiplier || 1.0
    );
    const [selectedCategories, setSelectedCategories] = useState<string[]>(
        existingAcc?.disabilityCategories || []
    );
    const [medicalNotes, setMedicalNotes] = useState<string>(
        existingAcc?.medicalNotes || ''
    );
    const [emergencyNotice, setEmergencyNotice] = useState<string>(
        existingAcc?.emergencyHealthNotice || ''
    );

    if (!currentUser || currentUser.role === 'organization' || currentUser.role === 'instructor') return null;

    const effectivePrice = isBasicEduClassAdmission || isHigherEduProgramAdmission ? 0 : getEffectivePrice(course.price);
    const requiresPayment = !isVocationalDonationFunded && effectivePrice > 0;
    const installmentPrice = requiresPayment ? Math.round((effectivePrice / 3) * 100) / 100 : 0;

    // Resolve requirements & required documents from Class (Basic Ed), Program (Higher Ed), or Course (Vocational)
    const configuredRequiredDocs: string[] = isBasicEduClassAdmission
        ? (matchedBasicClass?.requiredDocuments && matchedBasicClass.requiredDocuments.length > 0
            ? matchedBasicClass.requiredDocuments
            : course.requiredDocuments || [])
        : isHigherEduProgramAdmission
        ? (activeHigherCtx?.program.requiredDocuments && activeHigherCtx.program.requiredDocuments.length > 0
            ? activeHigherCtx.program.requiredDocuments
            : course.requiredDocuments || [])
        : (course.requiredDocuments || []);

    const configuredRequirementsList: string[] = isBasicEduClassAdmission
        ? (matchedBasicClass?.requirements && matchedBasicClass.requirements.length > 0
            ? matchedBasicClass.requirements
            : (course.requirements || '').split('\n').filter(Boolean))
        : isHigherEduProgramAdmission
        ? (activeHigherCtx?.program.requirements && activeHigherCtx.program.requirements.length > 0
            ? activeHigherCtx.program.requirements
            : (course.requirements || '').split('\n').filter(Boolean))
        : (course.requirements || '').split('\n').filter(Boolean);

    // Standard default document list if class/program/course doesn't specify any
    const effectiveRequiredDocs = configuredRequiredDocs.length > 0
        ? configuredRequiredDocs
        : ['Identification Document (ID/Passport)', 'Academic Transcript / Certificate', 'Curriculum Vitae (CV)'];

    const missingDocs = configuredRequiredDocs.length > 0
        ? configuredRequiredDocs.some(doc => !documents[doc])
        : false;

    const toggleCategory = (catId: string) => {
        setSelectedCategories(prev =>
            prev.includes(catId) ? prev.filter(c => c !== catId) : [...prev, catId]
        );
    };

    const handleSubmitApplication = () => {
        setLoading(true);
        const finalAccommodations: SpecialNeedsAccommodations | undefined = hasAccommodations ? {
            enabled: true,
            disabilityCategories: selectedCategories,
            examTimeMultiplier: examMultiplier,
            medicalNotes: medicalNotes.trim() || undefined,
            emergencyHealthNotice: emergencyNotice.trim() || undefined,
            allowInstructorVisibility: true,
            allowReviewerVisibility: true,
            preferredFormatting: [],
            updatedAt: new Date().toISOString()
        } : undefined;

        const higherProgramMeta: HigherProgramApplicationMeta | undefined = isHigherEduProgramAdmission
            ? {
                  higherFacultyId: activeHigherCtx?.faculty.id || higherProgramOverride?.higherFacultyId || course.higherFacultyId,
                  higherFacultyName: activeHigherCtx?.faculty.name || higherProgramOverride?.higherFacultyName || course.higherFacultyName,
                  higherDepartmentId: activeHigherCtx?.department.id || higherProgramOverride?.higherDepartmentId || course.higherDepartmentId,
                  higherDepartmentName: activeHigherCtx?.department.name || higherProgramOverride?.higherDepartmentName || course.higherDepartmentName,
                  higherProgramId: activeHigherCtx?.program.id || higherProgramOverride?.higherProgramId || course.higherProgramId,
                  higherProgramName: higherProgramDisplayName,
                  higherDegreeAward: activeHigherCtx?.program.degreeAward || higherProgramOverride?.higherDegreeAward,
                  higherEntryLevel: selectedEntryLevel || activeHigherCtx?.program.levels?.[0] || '100L',
              }
            : undefined;

        onEnroll(
            paymentMethod,
            documents,
            additionalDocs,
            studentNotes,
            activeSessionId,
            activeSessionName,
            finalAccommodations,
            higherProgramMeta
        );
    };

    const attachProfileCv = (docName: string) => {
        if (currentUser.cvUrl) {
            setDocuments(prev => ({ ...prev, [docName]: currentUser.cvUrl! }));
        }
    };

    const attachSavedDoc = (docName: string, url: string) => {
        setDocuments(prev => ({ ...prev, [docName]: url }));
    };

    const handleAddCustomDoc = () => {
        if (!newDocName.trim() || !newDocUrl.trim()) return;
        setAdditionalDocs(prev => [
            ...prev,
            { id: generateId('doc'), name: newDocName.trim(), url: newDocUrl.trim() }
        ]);
        setNewDocName('');
        setNewDocUrl('');
    };

    const handleRemoveCustomDoc = (id: string) => {
        setAdditionalDocs(prev => prev.filter(d => d.id !== id));
    };

    return (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl w-full max-w-xl overflow-hidden flex flex-col max-h-[92vh] shadow-2xl animate-in zoom-in-95 duration-200">
                {/* Modal Header */}
                <div className="flex justify-between items-center p-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                    <div>
                        <div className="flex items-center space-x-2 mb-1">
                            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-[10px] font-bold">
                                Intake: {activeSessionName}
                            </span>
                            {isReapplication && (
                                <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 text-[10px] font-bold">
                                    Reapplication
                                </span>
                            )}
                        </div>
                        <h3 className="text-xl font-bold text-slate-900 dark:text-white">
                            {isBasicEduClassAdmission
                                ? (isReapplication ? `Reapply for ${basicClassDisplayName} Admission` : `Apply for ${basicClassDisplayName} Admission`)
                                : isHigherEduProgramAdmission
                                    ? (isReapplication ? `Reapply for ${higherProgramDisplayName} Programme` : `Apply for ${higherProgramDisplayName} Programme`)
                                    : (isReapplication ? `Reapply for ${course.title}` : `Apply for ${course.title}`)}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {isBasicEduClassAdmission
                                ? `Basic Education enrolment is by class. Once approved and assigned to a ${basicClassDisplayName} arm, you will automatically have access to all subjects for your assigned arm only.`
                                : isHigherEduProgramAdmission
                                    ? `Higher Education applications and enrolment are per Programme. If not admitted to your chosen programme, admissions may suggest an alternate programme for your review.`
                                    : isReapplication
                                        ? `Submitting a new admission application for ${activeSessionName}. You can update your attachments and statement below.`
                                        : 'Submit your required documents and application for review by the organisation.'}
                        </p>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="p-6 overflow-y-auto flex-1 space-y-6">
                    {/* Higher Education Program & Entry Level Selector */}
                    {isHigherEduProgramAdmission && allHigherPrograms.length > 0 && (
                        <div className="p-4 bg-[#f0f7fd] dark:bg-[#0f2231] border border-[#b8daf4] dark:border-[#254b68] rounded-2xl space-y-3">
                            <div>
                                <h4 className="font-bold text-xs uppercase tracking-wider text-[#0078d4] dark:text-[#04a4ec]">
                                    Programme Application Selection
                                </h4>
                                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                                    Select the degree or diploma programme and entry level you are applying for.
                                </p>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div className="sm:col-span-2">
                                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                                        Target Programme
                                    </label>
                                    <select
                                        value={selectedHigherProgramId}
                                        onChange={(e) => {
                                            const nextId = e.target.value;
                                            setSelectedHigherProgramId(nextId);
                                            const found = allHigherPrograms.find(p => p.program.id === nextId);
                                            if (found?.program.levels?.[0]) {
                                                setSelectedEntryLevel(found.program.levels[0]);
                                            }
                                        }}
                                        className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white"
                                    >
                                        {allHigherPrograms.map((item) => (
                                            <option key={item.program.id} value={item.program.id}>
                                                {item.displayTitle} — {item.department.name} ({item.faculty.name})
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                                        Entry Level
                                    </label>
                                    <select
                                        value={selectedEntryLevel}
                                        onChange={(e) => setSelectedEntryLevel(e.target.value)}
                                        className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white"
                                    >
                                        {(activeHigherCtx?.program.levels && activeHigherCtx.program.levels.length > 0
                                            ? activeHigherCtx.program.levels
                                            : ['100L', '200L']
                                        ).map((lvl) => (
                                            <option key={lvl} value={lvl}>
                                                {lvl}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Reapplication Banner */}
                    {isReapplication && (
                        <div className="p-4 bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/60 rounded-2xl text-xs text-indigo-900 dark:text-indigo-200 flex items-start space-x-3">
                            <CheckCircle className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                            <div>
                                <span className="font-bold block text-indigo-900 dark:text-indigo-200">
                                    Eligible for Reapplication in Next Admission Session
                                </span>
                                Admissions are open for <span className="font-semibold">{activeSessionName}</span>. Your previous documents have been preserved for convenience — feel free to upload refreshed credentials or write an updated statement.
                            </div>
                        </div>
                    )}

                    {/* Notice box */}
                    <div className="p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl text-xs text-slate-700 dark:text-slate-300 flex items-start space-x-3">
                        <ShieldCheck className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                        <div>
                            <span className="font-bold block text-slate-900 dark:text-white">Application Review & Admission Process</span>
                            No tuition fee is charged now. The admissions team at the partner organisation will evaluate your submitted documents for <span className="font-medium text-indigo-600 dark:text-indigo-400">{activeSessionName}</span> and approve your enrolment.
                        </div>
                    </div>

                    {/* Admission Guidelines */}
                    {configuredRequirementsList.length > 0 && (
                        <div className="space-y-2 p-4 bg-white dark:bg-slate-800/70 rounded-2xl border border-slate-200 dark:border-slate-700/80">
                            <h4 className="font-bold text-slate-900 dark:text-white text-xs uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                                {isBasicEduClassAdmission
                                    ? `${basicClassDisplayName} Entry Requirements`
                                    : isHigherEduProgramAdmission
                                        ? `${higherProgramDisplayName} Entry Requirements`
                                        : 'Admission Guidelines & Criteria'}
                            </h4>
                            <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5 list-disc pl-5">
                                {configuredRequirementsList.map((req, idx) => (
                                    <li key={idx}>{req.replace(/^•\s*/, '')}</li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {/* Required Documents Section */}
                    <div className="space-y-4 pt-2">
                        <div className="flex items-center justify-between">
                            <div>
                                <h4 className="font-bold text-slate-900 dark:text-white text-sm flex items-center">
                                    <Paperclip className="w-4 h-4 text-indigo-500 mr-2" />
                                    Application Documents
                                </h4>
                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                    Upload official documents for the organisation's review board.
                                </p>
                            </div>
                        </div>

                        {effectiveRequiredDocs.map(docName => {
                            const isAttached = !!documents[docName];
                            const isMandatory = configuredRequiredDocs.includes(docName);
                            return (
                                <div key={docName} className="bg-white dark:bg-slate-800/80 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3 shadow-sm">
                                    <div className="flex items-center justify-between">
                                        <label className="text-xs font-bold text-slate-900 dark:text-white flex items-center">
                                            <span>{docName}</span>
                                            {isMandatory && (
                                                <span className="text-red-500 ml-1 text-xs">*</span>
                                            )}
                                        </label>
                                        {isAttached ? (
                                            <span className="text-emerald-600 dark:text-emerald-400 text-[10px] font-bold flex items-center bg-emerald-500/10 px-2.5 py-0.5 rounded-full border border-emerald-500/20">
                                                <CheckCircle className="w-3 h-3 mr-1" /> Document Attached
                                            </span>
                                        ) : (
                                            <span className="text-slate-400 text-[10px]">
                                                {isMandatory ? 'Required' : 'Optional'}
                                            </span>
                                        )}
                                    </div>

                                    {/* Quick attach from profile */}
                                    <div className="flex flex-wrap gap-2 text-[11px]">
                                        {currentUser.cvUrl && (docName.toLowerCase().includes('cv') || docName.toLowerCase().includes('resume')) && (
                                            <button
                                                type="button"
                                                onClick={() => attachProfileCv(docName)}
                                                className="px-2.5 py-1 bg-indigo-50 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 font-medium rounded-lg hover:bg-indigo-100 transition flex items-center"
                                            >
                                                <FileText className="w-3 h-3 mr-1" /> Use Profile CV
                                            </button>
                                        )}

                                        {currentUser.userDocuments && currentUser.userDocuments.map(saved => (
                                            <button
                                                key={saved.id}
                                                type="button"
                                                onClick={() => attachSavedDoc(docName, saved.url)}
                                                className="px-2.5 py-1 bg-amber-50 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 font-medium rounded-lg hover:bg-amber-100 transition flex items-center"
                                            >
                                                <Award className="w-3 h-3 mr-1" /> Use "{saved.title}"
                                            </button>
                                        ))}
                                    </div>

                                    <FileUpload
                                        label={`Upload file for ${docName}`}
                                        onUpload={url => setDocuments(prev => ({ ...prev, [docName]: url }))}
                                    />
                                </div>
                            );
                        })}
                    </div>

                    {/* Additional Custom Supporting Documents */}
                    <div className="p-4 bg-white dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3">
                        <div className="flex items-center justify-between">
                            <h4 className="font-bold text-xs text-slate-900 dark:text-white flex items-center">
                                <Plus className="w-3.5 h-3.5 mr-1.5 text-indigo-500" />
                                Add Other Supporting Documents (Optional)
                            </h4>
                        </div>

                        {additionalDocs.length > 0 && (
                            <div className="space-y-2">
                                {additionalDocs.map(doc => (
                                    <div key={doc.id} className="flex items-center justify-between p-2.5 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 text-xs">
                                        <div className="flex items-center space-x-2 truncate">
                                            <Paperclip className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                                            <span className="font-semibold text-slate-900 dark:text-white truncate">{doc.name}</span>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => handleRemoveCustomDoc(doc.id)}
                                            className="p-1 text-slate-400 hover:text-red-500 transition"
                                        >
                                            <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}

                        <div className="space-y-2 pt-1">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <input
                                    type="text"
                                    placeholder="Document Title (e.g. Portfolio)"
                                    value={newDocName}
                                    onChange={e => setNewDocName(e.target.value)}
                                    className="px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                                <input
                                    type="text"
                                    placeholder="File URL / Google Drive link"
                                    value={newDocUrl}
                                    onChange={e => setNewDocUrl(e.target.value)}
                                    className="px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                            </div>
                            <div className="flex items-center justify-between">
                                <FileUpload
                                    label="Or upload custom file"
                                    onUpload={url => setNewDocUrl(url)}
                                />
                                <button
                                    type="button"
                                    onClick={handleAddCustomDoc}
                                    disabled={!newDocName.trim() || !newDocUrl.trim()}
                                    className="px-3.5 py-1.5 bg-slate-200 dark:bg-slate-700 hover:bg-indigo-600 hover:text-white disabled:opacity-40 text-slate-800 dark:text-slate-200 text-xs font-bold rounded-lg transition"
                                >
                                    Add Document
                                </button>
                            </div>
                        </div>
                    </div>

                    {/* Special Needs & Health Accommodations Form Section */}
                    <div className="p-4 bg-gradient-to-br from-indigo-50/70 to-purple-50/70 dark:from-slate-800/90 dark:to-indigo-950/30 rounded-2xl border border-indigo-200 dark:border-indigo-800/80 space-y-3">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center space-x-2.5">
                                <div className="w-8 h-8 rounded-xl bg-indigo-600/15 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center border border-indigo-500/30">
                                    <Accessibility className="w-4 h-4" />
                                </div>
                                <div>
                                    <span className="font-bold text-xs text-indigo-950 dark:text-indigo-200 block">
                                        Special Needs & Health Accommodations
                                    </span>
                                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                        Disability, neurodiversity, extra exam time, or health adjustments.
                                    </span>
                                </div>
                            </div>

                            <div className="flex items-center space-x-2">
                                <button
                                    type="button"
                                    onClick={() => openAccessibilityModal()}
                                    className="px-2.5 py-1.5 bg-white dark:bg-slate-800 hover:bg-indigo-50 text-indigo-600 dark:text-indigo-400 text-[11px] font-bold rounded-xl border border-indigo-200 dark:border-indigo-700 transition flex items-center space-x-1"
                                    title="Open Visual, Filter & Audio Accessibility Suite"
                                >
                                    <Settings2 className="w-3.5 h-3.5" />
                                    <span className="hidden sm:inline">Engine Settings</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setHasAccommodations(!hasAccommodations)}
                                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${
                                        hasAccommodations ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-700'
                                    }`}
                                >
                                    <span
                                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ${
                                            hasAccommodations ? 'translate-x-5' : 'translate-x-0'
                                        }`}
                                    />
                                </button>
                            </div>
                        </div>

                        {hasAccommodations && (
                            <div className="pt-2 border-t border-indigo-100 dark:border-indigo-900/50 space-y-3.5 animate-in fade-in duration-150">
                                {/* Timer Multipliers */}
                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center">
                                        <Clock className="w-3.5 h-3.5 mr-1 text-indigo-500" />
                                        Automatic Exam & Quiz Timer Multiplier:
                                    </label>
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                        {([1.0, 1.25, 1.5, 2.0] as ExamMultiplier[]).map((mult) => (
                                            <button
                                                key={mult}
                                                type="button"
                                                onClick={() => setExamMultiplier(mult)}
                                                className={`py-2 px-2.5 rounded-xl text-left border text-xs transition ${
                                                    examMultiplier === mult
                                                        ? 'bg-indigo-600 text-white border-indigo-600 font-bold shadow-xs'
                                                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-indigo-300'
                                                }`}
                                            >
                                                <div className="font-bold">{mult === 1.0 ? '1.0x Standard' : `${mult}x Extra`}</div>
                                                <div className={`text-[10px] ${examMultiplier === mult ? 'text-indigo-100' : 'text-slate-400'}`}>
                                                    {mult === 1.0 ? 'Standard time' : `+${Math.round((mult - 1) * 100)}% time`}
                                                </div>
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {/* Categories */}
                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold text-slate-800 dark:text-slate-200 block">
                                        Disability & Health Categories:
                                    </label>
                                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-xs">
                                        {[
                                            { id: 'visual_impairment', label: 'Visual Impairment' },
                                            { id: 'hearing_impairment', label: 'Hearing Impairment' },
                                            { id: 'adhd_neurodivergent', label: 'ADHD / Neurodivergent' },
                                            { id: 'dyslexia_reading', label: 'Dyslexia / Reading' },
                                            { id: 'motor_mobility', label: 'Motor & Mobility' },
                                            { id: 'chronic_illness', label: 'Chronic Illness' },
                                            { id: 'mental_health', label: 'Mental Health / Anxiety' },
                                            { id: 'temporary_injury', label: 'Temporary Injury' },
                                            { id: 'other', label: 'Other Special Need' },
                                        ].map((cat) => {
                                            const isChecked = selectedCategories.includes(cat.id);
                                            return (
                                                <button
                                                    key={cat.id}
                                                    type="button"
                                                    onClick={() => toggleCategory(cat.id)}
                                                    className={`p-2 rounded-xl border text-left flex items-center space-x-1.5 transition ${
                                                        isChecked
                                                            ? 'bg-indigo-600 text-white border-indigo-600 font-semibold'
                                                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                                                    }`}
                                                >
                                                    <span className={`w-3 h-3 rounded flex items-center justify-center border text-[10px] ${
                                                        isChecked ? 'bg-white text-indigo-600' : 'border-slate-400'
                                                    }`}>
                                                        {isChecked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                                                    </span>
                                                    <span className="truncate text-[11px]">{cat.label}</span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>

                                {/* Confidential Notes for Instructor & Reviewer */}
                                <div className="space-y-1">
                                    <label className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center">
                                        <ShieldCheck className="w-3.5 h-3.5 mr-1 text-emerald-500" />
                                        Confidential Health & Instructor Notes:
                                    </label>
                                    <input
                                        type="text"
                                        value={medicalNotes}
                                        onChange={(e) => setMedicalNotes(e.target.value)}
                                        placeholder="e.g. Needs frequent rest intervals, dyslexia font accommodation, audio assistance..."
                                        className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                    />
                                </div>

                                <div className="space-y-1">
                                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                                        Emergency Health Notice (Optional):
                                    </label>
                                    <input
                                        type="text"
                                        value={emergencyNotice}
                                        onChange={(e) => setEmergencyNotice(e.target.value)}
                                        placeholder="e.g. In case of seizure/medical emergency: Contact 555-0199"
                                        className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                    />
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Student Statement / Notes to Admissions */}
                    <div className="p-4 bg-white dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2">
                        <label className="font-bold text-xs text-slate-900 dark:text-white flex items-center">
                            <MessageSquare className="w-3.5 h-3.5 mr-1.5 text-indigo-500" />
                            Statement of Purpose / Notes for Reviewer
                        </label>
                        <textarea
                            rows={3}
                            placeholder="Briefly state your background, qualifications, or reasons for applying to this course..."
                            value={studentNotes}
                            onChange={e => setStudentNotes(e.target.value)}
                            className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                    </div>

                    {/* Vocational Donation/Sponsorship Funding Info */}
                    {isVocationalDonationFunded && gate && (
                        <div className="p-4 bg-gradient-to-br from-indigo-50 to-emerald-50 dark:from-indigo-950/40 dark:to-emerald-950/30 rounded-2xl border border-indigo-200 dark:border-indigo-800 space-y-3">
                            <div className="flex items-center space-x-2 text-indigo-700 dark:text-indigo-300 font-bold text-xs uppercase tracking-wider">
                                <HeartHandshake className="w-4 h-4 text-indigo-500" />
                                <span>Vocational Tuition Covered by Donations</span>
                            </div>

                            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                                This vocational course operates under a donation-funded model. You will not be billed for tuition; student admission is granted based on available funded seats ({gate.remainingSpots} remaining open) before the course closes.
                            </p>

                            {matchingSponsorship ? (
                                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/60 rounded-xl border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 space-y-1">
                                    <div className="font-bold flex items-center">
                                        <Sparkles className="w-3.5 h-3.5 mr-1 text-emerald-500" />
                                        <span>Direct Sponsorship Verified!</span>
                                    </div>
                                    <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                                        You have been directly sponsored for this course by <strong>{matchingSponsorship.donorName}</strong>. The school administration has been notified of your private sponsorship.
                                    </p>
                                </div>
                            ) : (
                                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 bg-white/70 dark:bg-slate-800/70 p-2.5 rounded-xl border border-indigo-100 dark:border-indigo-900/40">
                                    <span>Funded Capacity: {gate.currentlyAdmittedCount} / {gate.maxAdmissibleStudents} admitted</span>
                                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                                        {gate.remainingSpots > 0 ? `${gate.remainingSpots} open seats` : 'Awaiting additional donations'}
                                    </span>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Tuition Payment Preference */}
                    {requiresPayment && (
                        <div className="space-y-3 pt-2">
                            <div>
                                <h4 className="font-bold text-slate-900 dark:text-white text-xs uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                                    Preferred Tuition Plan (Due upon Acceptance)
                                </h4>
                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                    Select how you plan to pay tuition once approved.
                                </p>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                {(course.paymentTermsAllowed === 'one-time' || course.paymentTermsAllowed === 'both' || !course.paymentTermsAllowed) && (
                                    <button
                                        type="button"
                                        onClick={() => setPaymentMethod('one-time')}
                                        className={`p-3.5 rounded-2xl border text-left transition-all ${
                                            paymentMethod === 'one-time'
                                                ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-500 ring-2 ring-indigo-500/20'
                                                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                                        }`}
                                    >
                                        <div className="font-bold text-slate-900 dark:text-white text-xs mb-0.5">Pay in Full</div>
                                        <div className="text-base font-black text-indigo-600 dark:text-indigo-400">
                                            {course.currency} {formatPriceWithDecimals(effectivePrice)}
                                        </div>
                                        <div className="text-[10px] text-slate-500 mt-1">One-time payment upon acceptance</div>
                                    </button>
                                )}

                                {(course.paymentTermsAllowed === 'installment' || course.paymentTermsAllowed === 'both' || !course.paymentTermsAllowed) && (
                                    <button
                                        type="button"
                                        onClick={() => setPaymentMethod('installment')}
                                        className={`p-3.5 rounded-2xl border text-left transition-all ${
                                            paymentMethod === 'installment'
                                                ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-500 ring-2 ring-indigo-500/20'
                                                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                                        }`}
                                    >
                                        <div className="font-bold text-slate-900 dark:text-white text-xs mb-0.5">Flexible Instalments</div>
                                        <div className="text-base font-black text-indigo-600 dark:text-indigo-400">
                                            {course.currency} {formatPriceWithDecimals(installmentPrice)}{' '}
                                            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-normal">
                                                /{course.installmentInterval === 'weekly' ? 'wk' : 'mo'}
                                            </span>
                                        </div>
                                        <div className="text-[10px] text-slate-500 mt-1">Pay in instalments upon acceptance</div>
                                    </button>
                                )}
                            </div>
                        </div>
                    )}

                    {missingDocs && (
                        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 text-xs flex items-center space-x-2">
                            <AlertCircle className="w-4 h-4 shrink-0" />
                            <span>Please attach all mandatory documents marked with an asterisk (*) to submit.</span>
                        </div>
                    )}

                    {/* Pre-payment Transparency Notice */}
                    <div className="p-3 bg-slate-100/80 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700/80 text-[11px] text-slate-600 dark:text-slate-400 flex items-start space-x-2.5">
                        <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <div>
                            <span className="font-bold text-slate-800 dark:text-slate-200 block">
                                Transparent Application:
                            </span>
                            No fee is charged during this application step. If admitted, complete itemized tuition and fee details will be clearly presented prior to payment. Zero hidden charges guaranteed.
                        </div>
                    </div>
                </div>

                {/* Modal Footer */}
                <div className="p-6 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 flex gap-3">
                    <button
                        type="button"
                        onClick={onClose}
                        className="py-3 px-5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold rounded-2xl text-xs transition"
                    >
                        Cancel
                    </button>
                    <button
                        onClick={handleSubmitApplication}
                        disabled={loading || missingDocs}
                        className="flex-1 py-3 px-6 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-2xl font-bold transition flex items-center justify-center space-x-2 shadow-lg shadow-indigo-600/25 text-xs sm:text-sm"
                    >
                        {loading ? <span>Submitting Application...</span> : (
                            <>
                                <span>Submit Application for Review</span>
                                <Send className="w-4 h-4" />
                            </>
                        )}
                    </button>
                </div>
            </div>
        </div>
    );
};
