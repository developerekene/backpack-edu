import React, { useState } from 'react';
import { EnrollmentRequest, Course } from '../../types';
import { X, CheckCircle, XCircle, FileText, User, CreditCard, ShieldCheck, DollarSign, MessageSquare, Paperclip, ExternalLink, Ban, History, Calendar, AlertCircle, HeartHandshake, Sparkles } from 'lucide-react';
import { useAppContext } from '../../store/AppContext';
import { AccommodationPlanBadge } from './accessibility/AccommodationPlanBadge';

import { findHigherProgramContext, listAllHigherPrograms } from '../../lib/higherEnrollment';

export interface BasicApprovalPlacement {
    basicClassId?: string;
    basicClassName?: string;
    basicArmId?: string;
    basicArmName?: string;
}

export interface AlternateProgramSuggestion {
    suggestedFacultyId: string;
    suggestedFacultyName: string;
    suggestedDepartmentId: string;
    suggestedDepartmentName: string;
    suggestedProgramId: string;
    suggestedProgramName: string;
    suggestedProgramNote?: string;
}

interface StudentReviewModalProps {
    request: EnrollmentRequest | null;
    course: Course | undefined;
    onClose: () => void;
    onApprove: (id: string, basicPlacement?: BasicApprovalPlacement) => void;
    onReject: (id: string, reason?: string) => void;
    onSuggestAlternateProgram?: (id: string, suggestion: AlternateProgramSuggestion) => void;
}

export const StudentReviewModal: React.FC<StudentReviewModalProps> = ({
    request,
    course,
    onClose,
    onApprove,
    onReject,
    onSuggestAlternateProgram,
}) => {
    const { organizations, orgMembers, getCourseAdmissionGate } = useAppContext();
    const [isRejecting, setIsRejecting] = useState(false);
    const [rejectionReason, setRejectionReason] = useState('');
    const [isSuggestingAlt, setIsSuggestingAlt] = useState(false);
    const [suggestedProgramId, setSuggestedProgramId] = useState('');
    const [suggestedProgramNote, setSuggestedProgramNote] = useState('');

    const courseOrg = organizations.find(
        o =>
            o.id === course?.orgId ||
            o.ownerId === course?.orgId ||
            (request && (o.id === request.orgId || o.ownerId === request.orgId)),
    );
    const isBasicEduOrg = courseOrg?.orgType === 'basic';
    const isHigherEduOrg = courseOrg?.orgType === 'higher';
    const basicClasses = courseOrg?.basicEducationConfig?.classes || [];
    const allHigherPrograms = isHigherEduOrg
        ? listAllHigherPrograms(courseOrg?.higherEducationConfig)
        : [];
    const appliedHigherCtx = isHigherEduOrg
        ? findHigherProgramContext(
              courseOrg?.higherEducationConfig,
              request?.higherProgramId || course?.higherProgramId,
              request?.higherProgramName || course?.higherProgramName,
          )
        : undefined;
    const alternateProgramOptions = allHigherPrograms.filter(
        (item) => item.program.id !== (appliedHigherCtx?.program.id || request?.higherProgramId || course?.higherProgramId),
    );

    const initialClassObj = basicClasses.find(
        c =>
            (request?.basicClassId && c.id === request.basicClassId) ||
            (course?.basicClassId && c.id === course.basicClassId) ||
            (request?.basicClassName && c.name.toLowerCase() === request.basicClassName.toLowerCase()) ||
            (course?.basicClassName && c.name.toLowerCase() === course.basicClassName.toLowerCase()),
    );
    const initialArmObj = initialClassObj?.arms.find(
        a =>
            (request?.basicArmId && a.id === request.basicArmId) ||
            (course?.basicArmId && a.id === course.basicArmId) ||
            (request?.basicArmName && a.name.toLowerCase() === request.basicArmName.toLowerCase()) ||
            (course?.basicArmName && a.name.toLowerCase() === course.basicArmName.toLowerCase()),
    );

    const [placementOverride, setPlacementOverride] = useState<{
        reqId: string;
        classId: string;
        armId: string;
    } | null>(null);

    const defaultBasicClassObj = initialClassObj || basicClasses[0];
    const defaultBasicArmObj =
        initialArmObj ||
        (defaultBasicClassObj?.arms?.length === 1
            ? defaultBasicClassObj.arms[0]
            : undefined);

    if (!request) return null;

    const assignedBasicClassId =
        placementOverride?.reqId === request.id
            ? placementOverride.classId
            : defaultBasicClassObj?.id || '';
    const assignedBasicArmId =
        placementOverride?.reqId === request.id
            ? placementOverride.armId
            : defaultBasicArmObj?.id || '';

    const selectedBasicClass = basicClasses.find(c => c.id === assignedBasicClassId);
    const selectedBasicArms = selectedBasicClass?.arms || [];
    const selectedBasicArm = selectedBasicArms.find(a => a.id === assignedBasicArmId);
    const needsBasicArmSelection = isBasicEduOrg && selectedBasicArms.length > 0 && !selectedBasicArm;

    const matchingStudentMember = orgMembers.find(
        (m) =>
            m.role === 'student' &&
            (m.courseIds?.includes(request.courseId) ||
                (isBasicEduOrg && m.basicClassId && m.basicClassId === selectedBasicClass?.id)) &&
            (m.userId === request.userId ||
                m.id === request.userId ||
                (request.userEmail && m.email?.toLowerCase() === request.userEmail.toLowerCase())),
    );
    const isWaived =
        Boolean(request.feeWaived) ||
        (matchingStudentMember?.requiresPayment === false && request.paidViaBackpack !== true);

    const isVocationalDonationFunded = courseOrg?.orgType === 'vocational' && course?.fundingModel === 'donations_sponsorships';
    const gate = (isVocationalDonationFunded && course) ? getCourseAdmissionGate(course.id) : null;

    const handleConfirmReject = () => {
        onReject(request.id, rejectionReason.trim() || undefined);
        setIsRejecting(false);
        onClose();
    };

    const handleConfirmSuggestAlternate = () => {
        if (!onSuggestAlternateProgram) return;
        const picked =
            alternateProgramOptions.find((p) => p.program.id === suggestedProgramId) ||
            allHigherPrograms.find((p) => p.program.id === suggestedProgramId);
        if (!picked) return;
        onSuggestAlternateProgram(request.id, {
            suggestedFacultyId: picked.faculty.id,
            suggestedFacultyName: picked.faculty.name,
            suggestedDepartmentId: picked.department.id,
            suggestedDepartmentName: picked.department.name,
            suggestedProgramId: picked.program.id,
            suggestedProgramName: picked.displayTitle,
            suggestedProgramNote: suggestedProgramNote.trim() || undefined,
        });
        setIsSuggestingAlt(false);
        onClose();
    };

    const handleConfirmApprove = () => {
        if (gate && !gate.canAdmitMore) {
            alert(`Admission Gate Reached: Donations received (${gate.currency} ${gate.totalDonations.toLocaleString()}) only cover up to ${gate.maxAdmissibleStudents} students. An additional ${gate.currency} ${gate.nextSeatNeededAmount.toLocaleString()} in donations is required to unlock another student admission seat.`);
            return;
        }
        if (needsBasicArmSelection) {
            return;
        }
        const basicPlacement: BasicApprovalPlacement | undefined = isBasicEduOrg
            ? {
                  basicClassId: selectedBasicClass?.id || request.basicClassId || course?.basicClassId,
                  basicClassName: selectedBasicClass?.name || request.basicClassName || course?.basicClassName,
                  basicArmId: selectedBasicArm?.id || request.basicArmId || course?.basicArmId,
                  basicArmName: selectedBasicArm?.name || request.basicArmName || course?.basicArmName,
              }
            : undefined;
        onApprove(request.id, basicPlacement);
        onClose();
    };

    const reapplicationCount = (request.reapplicationHistory && request.reapplicationHistory.length) || 0;

    return (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-3xl max-w-2xl w-full p-6 sm:p-8 shadow-2xl relative animate-in fade-in zoom-in-95 my-8">
                <button
                    onClick={onClose}
                    className="absolute top-5 right-5 text-slate-400 hover:text-slate-600 dark:hover:text-white p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700 transition"
                    aria-label="Close modal"
                >
                    <X className="w-5 h-5" />
                </button>

                <div className="flex items-center space-x-3.5 mb-6 pb-4 border-b border-slate-200 dark:border-slate-700">
                    <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 text-indigo-500 dark:text-indigo-400 flex items-center justify-center font-bold text-xl border border-indigo-500/20">
                        <User className="w-6 h-6" />
                    </div>
                    <div>
                        <div className="flex items-center space-x-2">
                            <h2 className="text-xl font-bold text-slate-900 dark:text-white">Review Student Application</h2>
                            {reapplicationCount > 0 && (
                                <span className="px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 text-[10px] font-bold flex items-center">
                                    <History className="w-3 h-3 mr-1" /> Attempt #{reapplicationCount + 1}
                                </span>
                            )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            Examine submitted documents, statement, and payment option before deciding admission.
                        </p>
                    </div>
                </div>

                <div className="space-y-6 text-sm">
                    {/* Student Info */}
                    <div className="bg-slate-50 dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <span className="text-xs text-slate-400 font-semibold uppercase block">Applicant Name</span>
                            <span className="font-bold text-slate-900 dark:text-white text-base">{request.userName || 'Student'}</span>
                        </div>
                        <div>
                            <span className="text-xs text-slate-400 font-semibold uppercase block">Application Status</span>
                            <span className={`inline-block px-2.5 py-0.5 rounded text-xs font-bold ${
                                request.status === 'pending' ? 'bg-amber-500/20 text-amber-400' :
                                request.status === 'approved' ? 'bg-emerald-500/20 text-emerald-400' :
                                request.status === 'cancelled' ? 'bg-slate-500/20 text-slate-400' :
                                'bg-red-500/20 text-red-400'
                            }`}>
                                {request.status.toUpperCase()}
                            </span>
                        </div>
                        <div>
                            <span className="text-xs text-slate-400 font-semibold uppercase block">
                                {isHigherEduOrg
                                    ? 'Applied Programme'
                                    : isBasicEduOrg
                                        ? 'Applied Class'
                                        : 'Applied Course'}
                            </span>
                            <span className="font-medium text-slate-800 dark:text-slate-200">
                                {isHigherEduOrg
                                    ? (request.higherProgramName || appliedHigherCtx?.displayTitle || course?.higherProgramName || request.courseTitle || course?.title)
                                    : isBasicEduOrg
                                        ? (request.basicClassName || course?.basicClassName || request.courseTitle || course?.title)
                                        : (request.courseTitle || course?.title)}
                            </span>
                            {isHigherEduOrg && (request.higherDepartmentName || appliedHigherCtx?.department.name) && (
                                <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                    {request.higherDepartmentName || appliedHigherCtx?.department.name}
                                    {request.higherEntryLevel ? ` · Entry: ${request.higherEntryLevel}` : ''}
                                </span>
                            )}
                        </div>
                        <div>
                            <span className="text-xs text-slate-400 font-semibold uppercase block">Admission Intake Session</span>
                            <span className="font-semibold text-indigo-600 dark:text-indigo-400 flex items-center mt-0.5 text-xs">
                                <Calendar className="w-3.5 h-3.5 mr-1" />
                                {request.sessionName || course?.activeSessionName || 'General Session'}
                            </span>
                        </div>
                        <div>
                            <span className="text-xs text-slate-400 font-semibold uppercase block">Selected Tuition Plan</span>
                            <span className="font-medium text-slate-800 dark:text-slate-200 capitalize flex items-center mt-0.5">
                                <CreditCard className="w-4 h-4 mr-1.5 text-indigo-400" />
                                {isWaived ? 'Tuition Waiver' : request.paymentMethod === 'installment' ? 'Instalments (3-Split)' : 'Full Payment'}
                            </span>
                        </div>
                        <div>
                            <span className="text-xs text-slate-400 font-semibold uppercase block">Date Submitted</span>
                            <span className="font-medium text-slate-600 dark:text-slate-300">
                                {request.appliedAt ? new Date(request.appliedAt).toLocaleDateString() : 'Recent'}
                            </span>
                        </div>
                    </div>

                    {/* Basic Education Class & Arm Placement */}
                    {isBasicEduOrg && basicClasses.length > 0 && request.status === 'pending' && (
                        <div className="p-4 bg-[#f0f7fd] dark:bg-[#0f2231] border border-[#b8daf4] dark:border-[#254b68] rounded-2xl space-y-3">
                            <div>
                                <h4 className="font-bold text-xs text-slate-900 dark:text-white uppercase tracking-wider">
                                    Class & Arm Placement (Basic Education)
                                </h4>
                                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                                    Students enrol by class and only have access to all subjects in their assigned class arm.
                                </p>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                                        Assign Class
                                    </label>
                                    <select
                                        value={assignedBasicClassId}
                                        onChange={(e) => {
                                            const nextId = e.target.value;
                                            const nextCls = basicClasses.find(c => c.id === nextId);
                                            setPlacementOverride({
                                                reqId: request.id,
                                                classId: nextId,
                                                armId: nextCls?.arms?.[0]?.id || '',
                                            });
                                        }}
                                        className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0078d4]"
                                    >
                                        {basicClasses.map(cls => (
                                            <option key={cls.id} value={cls.id}>
                                                {cls.name} ({cls.stage})
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                                        Assign Class Arm {selectedBasicArms.length > 0 && <span className="text-red-500">*</span>}
                                    </label>
                                    <select
                                        value={assignedBasicArmId}
                                        onChange={(e) =>
                                            setPlacementOverride({
                                                reqId: request.id,
                                                classId: assignedBasicClassId,
                                                armId: e.target.value,
                                            })
                                        }
                                        disabled={selectedBasicArms.length === 0}
                                        className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0078d4] disabled:opacity-50"
                                    >
                                        <option value="">
                                            {selectedBasicArms.length > 0 ? 'Select Arm...' : 'Single Stream (No Arms)'}
                                        </option>
                                        {selectedBasicArms.map(arm => (
                                            <option key={arm.id} value={arm.id}>
                                                {arm.name}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Special Needs & Health Accommodation Plan (Reviewer Visibility) */}
                    {request.accommodations && (
                        <AccommodationPlanBadge accommodations={request.accommodations} />
                    )}

                    {/* Vocational Admission Gate & Sponsorship Info */}
                    {isVocationalDonationFunded && gate && (
                        <div className="p-4 bg-gradient-to-br from-indigo-50 to-emerald-50 dark:from-indigo-950/40 dark:to-emerald-950/30 rounded-2xl border border-indigo-200 dark:border-indigo-800 space-y-3">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center space-x-2 text-indigo-700 dark:text-indigo-300 font-bold text-xs uppercase tracking-wider">
                                    <HeartHandshake className="w-4 h-4 text-indigo-500" />
                                    <span>Vocational Admission Gate Review</span>
                                </div>
                                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                    gate.canAdmitMore
                                        ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                        : 'bg-red-500/20 text-red-700 dark:text-red-300'
                                }`}>
                                    {gate.canAdmitMore ? `${gate.remainingSpots} Funded Spot(s) Open` : 'Gate Capacity Reached'}
                                </span>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
                                <div className="p-2 bg-white/70 dark:bg-slate-800/70 rounded-xl border border-indigo-100 dark:border-indigo-900/40">
                                    <span className="text-[10px] text-slate-400 font-bold block uppercase">Total Donations</span>
                                    <span className="font-bold text-slate-900 dark:text-white">
                                        {gate.currency} {gate.totalDonations.toLocaleString()}
                                    </span>
                                </div>
                                <div className="p-2 bg-white/70 dark:bg-slate-800/70 rounded-xl border border-indigo-100 dark:border-indigo-900/40">
                                    <span className="text-[10px] text-slate-400 font-bold block uppercase">Cost / Student</span>
                                    <span className="font-bold text-slate-900 dark:text-white">
                                        {gate.currency} {gate.tuitionCostPerStudent.toLocaleString()}
                                    </span>
                                </div>
                                <div className="p-2 bg-white/70 dark:bg-slate-800/70 rounded-xl border border-indigo-100 dark:border-indigo-900/40">
                                    <span className="text-[10px] text-slate-400 font-bold block uppercase">Gate Capacity</span>
                                    <span className="font-bold text-emerald-600 dark:text-emerald-400">
                                        {gate.maxAdmissibleStudents} Students
                                    </span>
                                </div>
                                <div className="p-2 bg-white/70 dark:bg-slate-800/70 rounded-xl border border-indigo-100 dark:border-indigo-900/40">
                                    <span className="text-[10px] text-slate-400 font-bold block uppercase">Admitted So Far</span>
                                    <span className="font-bold text-indigo-600 dark:text-indigo-400">
                                        {gate.currentlyAdmittedCount}
                                    </span>
                                </div>
                            </div>

                            {request.isSponsored && (
                                <div className="p-3 bg-emerald-100/70 dark:bg-emerald-950/60 rounded-xl border border-emerald-300 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
                                    <div className="font-bold flex items-center">
                                        <Sparkles className="w-3.5 h-3.5 mr-1 text-emerald-600" />
                                        <span>Directly Sponsored Student</span>
                                    </div>
                                    <p className="text-[11px]">
                                        Sponsored by <strong>{request.sponsorName || 'Private Donor'}</strong> ({request.sponsorEmail || 'email on file'}). The school is notified to ensure their admission and enrolment.
                                    </p>
                                </div>
                            )}

                            {!gate.canAdmitMore && (
                                <div className="p-3 bg-red-50 dark:bg-red-950/40 rounded-xl border border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300 flex items-start space-x-2">
                                    <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                                    <span>
                                        <strong>Admission gate closed for this course:</strong> All {gate.maxAdmissibleStudents} seats covered by current donations are taken. At least <strong>{gate.currency} {gate.nextSeatNeededAmount.toLocaleString()}</strong> more in donations must be received before admitting another student.
                                    </span>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Previous Reapplication History If Present */}
                    {request.reapplicationHistory && request.reapplicationHistory.length > 0 && (
                        <div className="p-4 bg-indigo-50/50 dark:bg-indigo-950/20 rounded-2xl border border-indigo-200 dark:border-indigo-900/50 space-y-2">
                            <h4 className="font-bold text-xs text-indigo-900 dark:text-indigo-300 flex items-center">
                                <History className="w-3.5 h-3.5 mr-1.5 text-indigo-500" />
                                Previous Application Attempts ({request.reapplicationHistory.length})
                            </h4>
                            <div className="space-y-1.5">
                                {request.reapplicationHistory.map((past, idx) => (
                                    <div key={idx} className="text-xs p-2 bg-white dark:bg-slate-800 rounded-xl border border-indigo-100 dark:border-indigo-900/30 flex items-center justify-between">
                                        <div>
                                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                                                {past.sessionName || 'Past Session'}:
                                            </span>{' '}
                                            <span className="text-red-500 dark:text-red-400 font-medium">Declined</span>
                                            {past.rejectionReason && (
                                                <span className="text-slate-500 dark:text-slate-400 italic block text-[11px] mt-0.5">
                                                    Reason: "{past.rejectionReason}"
                                                </span>
                                            )}
                                        </div>
                                        <span className="text-[10px] text-slate-400">
                                            {past.appliedAt ? new Date(past.appliedAt).toLocaleDateString() : ''}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Course Pricing Details */}
                    {course && (
                        <div className="p-4 bg-indigo-50/70 dark:bg-indigo-950/30 rounded-2xl border border-indigo-200 dark:border-indigo-900/50 flex items-center justify-between">
                            <div className="flex items-center space-x-3">
                                <DollarSign className="w-5 h-5 text-indigo-500" />
                                <div>
                                    <span className="font-bold text-slate-900 dark:text-white block text-xs">Course Tuition Fee</span>
                                    <span className="text-sm font-black text-indigo-600 dark:text-indigo-400">
                                        {course.currency || 'NGN'} {course.price.toLocaleString()}
                                    </span>
                                </div>
                            </div>
                            <div className="text-right">
                                <span className="text-xs text-indigo-500 dark:text-indigo-400 font-semibold block">Terms Offered</span>
                                <span className="text-xs text-slate-600 dark:text-slate-300 capitalize">
                                    {course.paymentTermsAllowed === 'both' ? 'Full & Instalments' : (course.paymentTermsAllowed || 'Full Payment')}
                                </span>
                            </div>
                        </div>
                    )}

                    {/* Student Statement of Purpose */}
                    {request.studentNotes && (
                        <div className="p-4 bg-slate-50 dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2">
                            <h4 className="font-bold text-xs text-slate-900 dark:text-white flex items-center">
                                <MessageSquare className="w-4 h-4 mr-1.5 text-indigo-500" />
                                Applicant's Statement / Notes
                            </h4>
                            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed italic bg-white dark:bg-slate-800 p-3 rounded-xl border border-slate-200 dark:border-slate-700/60">
                                "{request.studentNotes}"
                            </p>
                        </div>
                    )}

                    {/* Submitted Required Documents */}
                    <div className="space-y-3">
                        <h3 className="font-bold text-slate-900 dark:text-white text-xs uppercase tracking-wider text-indigo-600 dark:text-indigo-400 flex items-center">
                            <FileText className="w-4 h-4 mr-1.5" /> Required Documents Submitted
                        </h3>

                        {request.documents && Object.keys(request.documents).length > 0 ? (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                {Object.entries(request.documents).map(([docName, url]) => (
                                    <div key={docName} className="p-3.5 bg-slate-50 dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 flex items-center justify-between">
                                        <div className="truncate mr-2">
                                            <p className="font-semibold text-slate-900 dark:text-white truncate text-xs">{docName}</p>
                                            <span className="text-[10px] text-emerald-500 font-semibold flex items-center mt-0.5">
                                                <CheckCircle className="w-3 h-3 mr-1" /> Verified Upload
                                            </span>
                                        </div>
                                        <a
                                            href={url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="px-3 py-1.5 bg-indigo-600 text-white hover:bg-indigo-500 text-xs font-bold rounded-lg transition shrink-0 flex items-center space-x-1 shadow-sm"
                                        >
                                            <span>View</span>
                                            <ExternalLink className="w-3 h-3 ml-1" />
                                        </a>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div className="p-4 bg-slate-50 dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 text-center text-slate-500 text-xs italic">
                                No required document attachments were uploaded for this application.
                            </div>
                        )}
                    </div>

                    {/* Additional Supporting Documents */}
                    {request.additionalDocuments && request.additionalDocuments.length > 0 && (
                        <div className="space-y-3">
                            <h3 className="font-bold text-slate-900 dark:text-white text-xs uppercase tracking-wider text-indigo-600 dark:text-indigo-400 flex items-center">
                                <Paperclip className="w-4 h-4 mr-1.5" /> Additional Supporting Documents
                            </h3>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                {request.additionalDocuments.map(doc => (
                                    <div key={doc.id} className="p-3.5 bg-slate-50 dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 flex items-center justify-between">
                                        <div className="truncate mr-2">
                                            <p className="font-semibold text-slate-900 dark:text-white truncate text-xs">{doc.name}</p>
                                            <span className="text-[10px] text-slate-400">Custom Attachment</span>
                                        </div>
                                        <a
                                            href={doc.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="px-3 py-1.5 bg-slate-200 dark:bg-slate-700 hover:bg-indigo-600 hover:text-white text-xs font-bold rounded-lg transition shrink-0 flex items-center space-x-1"
                                        >
                                            <span>View</span>
                                            <ExternalLink className="w-3 h-3 ml-1" />
                                        </a>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Admission Requirements Reference */}
                    {course?.requirements && (
                        <div>
                            <h3 className="font-bold text-slate-900 dark:text-white mb-2 flex items-center text-xs">
                                <ShieldCheck className="w-4 h-4 mr-1.5 text-emerald-500" /> Organisation Admission Criteria Reference
                            </h3>
                            <div className="p-3 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                                {course.requirements}
                            </div>
                        </div>
                    )}

                    {/* Existing Alternate Program Suggestion Status */}
                    {request.suggestedProgramName && (
                        <div className="p-4 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-2xl space-y-1.5">
                            <h4 className="font-bold text-xs text-amber-800 dark:text-amber-200">
                                Alternate Programme Suggested: {request.suggestedProgramName}
                            </h4>
                            {request.suggestedDepartmentName && (
                                <p className="text-[11px] text-amber-700 dark:text-amber-300">
                                    {request.suggestedDepartmentName}
                                    {request.suggestedFacultyName ? ` (${request.suggestedFacultyName})` : ''}
                                </p>
                            )}
                            {request.suggestedProgramNote && (
                                <p className="text-xs text-slate-700 dark:text-slate-200 italic">
                                    &ldquo;{request.suggestedProgramNote}&rdquo;
                                </p>
                            )}
                            <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-white dark:bg-slate-800 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                                Student Response: {request.suggestedProgramStatus || 'pending_student'}
                            </span>
                        </div>
                    )}

                    {/* Inline Suggest Alternate Program Form (Higher Ed) */}
                    {isHigherEduOrg && isSuggestingAlt && (
                        <div className="p-4 bg-[#f0f7fd] dark:bg-[#0f2231] border border-[#b8daf4] dark:border-[#254b68] rounded-2xl space-y-3 animate-in fade-in">
                            <h4 className="font-bold text-xs text-[#0078d4] dark:text-[#04a4ec] flex items-center">
                                <Sparkles className="w-4 h-4 mr-1.5" />
                                Not Admitted — Suggest Alternate Programme
                            </h4>
                            <p className="text-xs text-slate-600 dark:text-slate-300">
                                Offer the applicant a different programme in your institution. They will be notified immediately and can accept or decline your suggested programme.
                            </p>
                            <div>
                                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                                    Select Alternate Programme <span className="text-red-500">*</span>
                                </label>
                                <select
                                    value={suggestedProgramId}
                                    onChange={(e) => setSuggestedProgramId(e.target.value)}
                                    className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white"
                                >
                                    <option value="">Choose an alternate programme...</option>
                                    {(alternateProgramOptions.length > 0 ? alternateProgramOptions : allHigherPrograms).map((item) => (
                                        <option key={item.program.id} value={item.program.id}>
                                            {item.displayTitle} — {item.department.name} ({item.faculty.name})
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                                    Admissions Note to Applicant (Optional)
                                </label>
                                <textarea
                                    rows={2}
                                    value={suggestedProgramNote}
                                    onChange={(e) => setSuggestedProgramNote(e.target.value)}
                                    placeholder="e.g. Your profile is a strong match for this related programme based on seat capacity and entry cut-off."
                                    className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0078d4]"
                                />
                            </div>
                            <div className="flex justify-end space-x-2">
                                <button
                                    type="button"
                                    onClick={() => setIsSuggestingAlt(false)}
                                    className="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-lg text-xs font-semibold"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    disabled={!suggestedProgramId}
                                    onClick={handleConfirmSuggestAlternate}
                                    className="px-4 py-1.5 bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white rounded-lg text-xs font-bold transition shadow-sm"
                                >
                                    Send Alternate Programme Offer
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Inline Rejection Reason Form */}
                    {isRejecting && (
                        <div className="p-4 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 rounded-2xl space-y-3 animate-in fade-in">
                            <h4 className="font-bold text-xs text-red-700 dark:text-red-300 flex items-center">
                                <AlertCircle className="w-4 h-4 mr-1.5 text-red-500" />
                                Constructive Feedback / Rejection Reason (Optional)
                            </h4>
                            <p className="text-xs text-slate-600 dark:text-slate-400">
                                This feedback will guide the student when they reapply in the next admission session.
                            </p>
                            <textarea
                                rows={2}
                                value={rejectionReason}
                                onChange={e => setRejectionReason(e.target.value)}
                                placeholder="e.g. Please provide updated academic transcripts or prerequisite certificates; you are encouraged to reapply in the next session."
                                className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-red-200 dark:border-red-900/50 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500"
                            />
                            <div className="flex justify-end space-x-2">
                                <button
                                    type="button"
                                    onClick={() => setIsRejecting(false)}
                                    className="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-lg text-xs font-semibold"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={handleConfirmReject}
                                    className="px-4 py-1.5 bg-red-600 hover:bg-red-500 text-white rounded-lg text-xs font-bold transition shadow-sm"
                                >
                                    Confirm Decline
                                </button>
                            </div>
                        </div>
                    )}
                </div>

                {/* Action Buttons */}
                <div className="mt-8 pt-4 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-end gap-2.5">
                    <button
                        onClick={onClose}
                        className="px-4 py-2.5 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 rounded-xl font-semibold text-xs transition"
                    >
                        Close
                    </button>
                    {request.status === 'pending' && !isRejecting && !isSuggestingAlt && (
                        <>
                            <button
                                onClick={() => setIsRejecting(true)}
                                className="px-4 py-2.5 bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:text-red-400 rounded-xl font-semibold text-xs transition flex items-center"
                            >
                                <XCircle className="w-4 h-4 mr-1.5" /> Decline
                            </button>
                            {isHigherEduOrg && onSuggestAlternateProgram && allHigherPrograms.length > 0 && (
                                <button
                                    onClick={() => {
                                        setSuggestedProgramId(alternateProgramOptions[0]?.program.id || allHigherPrograms[0]?.program.id || '');
                                        setIsSuggestingAlt(true);
                                    }}
                                    className="px-4 py-2.5 bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 border border-amber-300/60 dark:border-amber-700/60 rounded-xl font-semibold text-xs transition flex items-center"
                                >
                                    <Sparkles className="w-4 h-4 mr-1.5" /> Suggest Another Programme
                                </button>
                            )}
                            <button
                                onClick={handleConfirmApprove}
                                disabled={(gate ? !gate.canAdmitMore : false) || needsBasicArmSelection}
                                className={`px-5 py-2.5 rounded-xl font-semibold text-xs transition flex items-center shadow-md ${
                                    (gate && !gate.canAdmitMore) || needsBasicArmSelection
                                        ? 'bg-slate-300 dark:bg-slate-700 text-slate-500 cursor-not-allowed'
                                        : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-600/20'
                                }`}
                                title={
                                    gate && !gate.canAdmitMore
                                        ? 'Gate capacity reached. More donations required.'
                                        : needsBasicArmSelection
                                            ? 'Select a class arm before approving admission.'
                                            : 'Approve admission'
                                }
                            >
                                <CheckCircle className="w-4 h-4 mr-1.5" /> Accept & Approve Admission
                            </button>
                        </>
                    )}
                    {request.status === 'cancelled' && (
                        <span className="text-xs text-slate-500 flex items-center">
                            <Ban className="w-4 h-4 mr-1 text-slate-400" /> Cancelled by student
                        </span>
                    )}
                </div>
            </div>
        </div>
    );
};
