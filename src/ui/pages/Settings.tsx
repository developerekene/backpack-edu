import React, { useEffect, useState } from 'react';
import { useAuth, getRoleSwitchCooldown, getRoleSwitchEligibility } from '../../store/AuthContext';
import { useAppContext } from '../../store/AppContext';
import { 
    ShieldCheck, 
    User as UserIcon, 
    AlertTriangle, 
    Bell, 
    CheckCircle2, 
    Volume2, 
    FileText, 
    Award, 
    Trash2, 
    Plus, 
    Building, 
    ExternalLink,
    Save,
    Accessibility,
    ArrowLeft,
    ArrowLeftRight,
    GraduationCap,
    Briefcase,
    Users,
    Sun,
    Moon,
    Pencil,
    X,
} from 'lucide-react';
import { FileUpload } from '../components/FileUpload';
import { RoleSwitchModal } from '../components/RoleSwitchModal';
import { getNotificationPermission, requestPushPermission, sendPushNotification } from '../../lib/pushNotifications';
import { UserDocument, BasicEducationConfig, HigherEducationConfig, Organization } from '../../types';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { PaystackSubaccountOnboarding } from '../components/PaystackSubaccountOnboarding';
import { APP_VERSION } from '../../lib/appVersion';
import { useAccessibility } from '../../store/AccessibilityContext';
import { useTheme } from '../../store/ThemeContext';
import { BasicEducationPresetEditor } from '../components/BasicEducationPresetEditor';
import { HigherEducationPresetEditor } from '../components/HigherEducationPresetEditor';
import {
    ALL_COUNTRIES,
    createBasicEducationConfigFromPreset,
    getCountryEntry,
    getDefaultPhaseForCategory,
    getPhaseOptionsForCategory,
    inferCountryCodeFromLocation
} from '../../data/basicEducationPresets';
import { createHigherEducationConfigFromPreset } from '../../data/higherEducationPresets';
import { getUserAdminOrgs } from '../../lib/orgPermissions';
import {
    hasOrgAccreditationSubmission,
    hasOrgRegistrationSubmission,
    isOrgAccreditationVerified,
    isOrgRegistrationVerified,
} from '../../lib/orgVerification';

export const Settings = () => {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const { currentUser, updateCurrentUser } = useAuth();
    const { organizations, updateOrganization, courses, orgMembers, enrollmentRequests } = useAppContext();
    const { openAccessibilityModal, hasActiveFeatures, examTimeMultiplier, dyslexicFont, colorFilter, ttsEnabled } = useAccessibility();
    const { theme, toggleTheme } = useTheme();

    const adminOrgs = getUserAdminOrgs(currentUser, organizations, orgMembers);
    const isOrgAccountOwner = currentUser?.role === 'organization';
    const isInstructorOrgAdmin = !isOrgAccountOwner && adminOrgs.length > 0;

    const requestedOrgId = searchParams.get('orgId') || '';
    const requestedSection = searchParams.get('section') || '';

    const [selectedManagedOrgId, setSelectedManagedOrgId] = useState<string>(() => {
        if (requestedOrgId && adminOrgs.some((o) => o.id === requestedOrgId)) {
            return requestedOrgId;
        }
        return adminOrgs[0]?.id || '';
    });
    const [settingsView, setSettingsView] = useState<'personal' | 'institution'>(() =>
        isOrgAccountOwner ||
        (adminOrgs.length > 0 &&
            (searchParams.get('tab') === 'institution' ||
                requestedSection === 'academic-setup' ||
                requestedSection === 'paystack'))
            ? 'institution'
            : 'personal'
    );

    const [isEditingOrgProfile, setIsEditingOrgProfile] = useState(false);
    const [isEditingAcademicSetup, setIsEditingAcademicSetup] = useState(
        () => requestedSection === 'academic-setup'
    );

    useEffect(() => {
        if (requestedSection === 'academic-setup') {
            const timer = setTimeout(() => {
                setIsEditingAcademicSetup(true);
                const el = document.getElementById('academic-setup-section');
                if (el) {
                    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }
            }, 120);
            return () => clearTimeout(timer);
        }
        if (requestedSection === 'paystack') {
            const timer = setTimeout(() => {
                const el = document.getElementById('paystack-subaccount-section');
                if (el) {
                    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }
            }, 120);
            return () => clearTimeout(timer);
        }
    }, [requestedSection]);

    const existingOrg =
        (selectedManagedOrgId
            ? adminOrgs.find((o) => o.id === selectedManagedOrgId)
            : undefined) ||
        adminOrgs[0] ||
        organizations.find((o) => o.ownerId === currentUser?.id || o.id === currentUser?.id);
    const [loading, setLoading] = useState(false);
    
    // Organization state
    const [orgName, setOrgName] = useState(() => existingOrg?.name || currentUser?.name || '');
    const [orgType, setOrgType] = useState(() => ((existingOrg?.orgType || currentUser?.orgType || 'basic') as 'basic' | 'higher' | 'vocational'));
    const [institutionPhase, setInstitutionPhase] = useState(() =>
        existingOrg?.institutionPhase ||
        currentUser?.institutionPhase ||
        getDefaultPhaseForCategory(((existingOrg?.orgType || currentUser?.orgType || 'basic') as 'basic' | 'higher' | 'vocational'))
    );
    const [orgDesc, setOrgDesc] = useState(() => existingOrg?.description || currentUser?.description || '');
    const [orgLocation, setOrgLocation] = useState(() => existingOrg?.location || currentUser?.location || '');
    const [orgCountry, setOrgCountry] = useState(() =>
        existingOrg?.country ||
        currentUser?.country ||
        inferCountryCodeFromLocation(existingOrg?.location || currentUser?.location || '')
    );
    const [orgCurrency, setOrgCurrency] = useState(() => existingOrg?.baseCurrency || currentUser?.baseCurrency || 'NGN');
    const [basicEducationConfig, setBasicEducationConfig] = useState<BasicEducationConfig>(() =>
        existingOrg?.basicEducationConfig ||
        currentUser?.basicEducationConfig ||
        createBasicEducationConfigFromPreset(
            existingOrg?.country ||
                currentUser?.country ||
                inferCountryCodeFromLocation(existingOrg?.location || currentUser?.location || ''),
            {
                institutionPhase:
                    existingOrg?.institutionPhase ||
                    currentUser?.institutionPhase ||
                    'all_through',
                schoolName: existingOrg?.name || currentUser?.name || '',
                currency: existingOrg?.baseCurrency || currentUser?.baseCurrency || 'NGN',
                includePresetClasses: false,
            }
        )
    );
    const [higherEducationConfig, setHigherEducationConfig] = useState<HigherEducationConfig>(() =>
        existingOrg?.higherEducationConfig ||
        currentUser?.higherEducationConfig ||
        createHigherEducationConfigFromPreset(
            existingOrg?.country ||
                currentUser?.country ||
                inferCountryCodeFromLocation(existingOrg?.location || currentUser?.location || ''),
            {
                institutionPhase:
                    existingOrg?.institutionPhase ||
                    currentUser?.institutionPhase ||
                    'university',
                institutionName: existingOrg?.name || currentUser?.name || '',
                currency: existingOrg?.baseCurrency || currentUser?.baseCurrency || 'NGN',
            }
        )
    );
    const [orgAddress, setOrgAddress] = useState(() => existingOrg?.address || currentUser?.address || '');
    const [orgRegId, setOrgRegId] = useState(() => existingOrg?.registrationId || currentUser?.registrationId || '');
    const [orgKycDoc, setOrgKycDoc] = useState(() => existingOrg?.kycDocumentUrl || currentUser?.kycDocumentUrl || '');
    const [isRegistered, setIsRegistered] = useState(() => !!(existingOrg?.registrationId || currentUser?.registrationId || existingOrg?.kycDocumentUrl || currentUser?.kycDocumentUrl));
    const [isAccredited, setIsAccredited] = useState(() => existingOrg?.isAccredited ?? currentUser?.isAccredited ?? false);
    const [accreditingBody, setAccreditingBody] = useState(() => existingOrg?.accreditingBody || currentUser?.accreditingBody || '');
    const [accreditationStatus, setAccreditationStatus] = useState(() => existingOrg?.accreditationStatus || currentUser?.accreditationStatus || 'accredited');
    const [accreditationDocUrl, setAccreditationDocUrl] = useState(() => existingOrg?.accreditationDocUrl || currentUser?.accreditationDocUrl || '');
    const [orgSaveSuccess, setOrgSaveSuccess] = useState(false);
    const [academicSaveLoading, setAcademicSaveLoading] = useState(false);
    const [academicSaveSuccess, setAcademicSaveSuccess] = useState(false);

    // Profile info state initialized from currentUser
    const [name, setName] = useState(() => currentUser?.name || '');
    const [headline, setHeadline] = useState(() => currentUser?.headline || '');
    const [bio, setBio] = useState(() => currentUser?.bio || '');
    const [cvUrl, setCvUrl] = useState(() => currentUser?.cvUrl || '');
    const [userKycDoc, setUserKycDoc] = useState(() => currentUser?.kycDocumentUrl || '');

    // Student Parent / Guardian info (100% Free)
    const [guardianName, setGuardianName] = useState(() => currentUser?.parentGuardian?.name || '');
    const [guardianRelationship, setGuardianRelationship] = useState(() => currentUser?.parentGuardian?.relationship || 'Parent');
    const [guardianEmail, setGuardianEmail] = useState(() => currentUser?.parentGuardian?.email || '');
    const [guardianPhone, setGuardianPhone] = useState(() => currentUser?.parentGuardian?.phone || '');
    const [guardianAttendanceAlerts, setGuardianAttendanceAlerts] = useState(() => currentUser?.parentGuardian?.receiveAttendanceAlerts ?? true);
    const [guardianGradebookAlerts, setGuardianGradebookAlerts] = useState(() => currentUser?.parentGuardian?.receiveGradebookAlerts ?? true);
    const [guardianPerfSummaries, setGuardianPerfSummaries] = useState(() => currentUser?.parentGuardian?.receivePerformanceSummaries ?? true);
    const [guardianConfirmed, setGuardianConfirmed] = useState(() => currentUser?.parentGuardian?.confirmedByStudent ?? false);

    // Certificate state
    const [userDocs, setUserDocs] = useState<UserDocument[]>(() => currentUser?.userDocuments || []);
    const [newCertTitle, setNewCertTitle] = useState('');
    const [newCertCategory, setNewCertCategory] = useState<'certificate' | 'cv' | 'transcript' | 'id_proof' | 'other'>('certificate');
    const [newCertUrl, setNewCertUrl] = useState('');
    const [certAddedStatus, setCertAddedStatus] = useState(false);

    // Push state
    const [pushPermission, setPushPermission] = useState<NotificationPermission>(() => getNotificationPermission());
    const [saveSuccess, setSaveSuccess] = useState(false);
    const [confirmTargetRole, setConfirmTargetRole] = useState<"student" | "instructor" | null>(null);
    const [roleSwitchNotice, setRoleSwitchNotice] = useState<string | null>(null);
    const [roleSwitchError] = useState<string | null>(null);
    const [certError, setCertError] = useState<string | null>(null);

    if (!currentUser) return null;

    const roleSwitchCooldown = getRoleSwitchCooldown(currentUser.lastRoleSwitchAt);
    const roleSwitchEligibility = getRoleSwitchEligibility(
        currentUser,
        courses,
        orgMembers,
        enrollmentRequests,
    );
    const canSwitchNow = roleSwitchCooldown.canSwitch && roleSwitchEligibility.eligible;

    const handleOrgSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        try {
            const trimmedRegId = isRegistered ? orgRegId.trim() : '';
            const nextKycDoc = isRegistered ? orgKycDoc : '';
            const trimmedAccBody = isAccredited ? accreditingBody.trim() : '';
            const nextAccDoc = isAccredited ? accreditationDocUrl : '';

            const prevSubject = existingOrg || currentUser;
            const prevRegId = (prevSubject?.registrationId || '').trim();
            const prevKycDoc = prevSubject?.kycDocumentUrl || '';
            const prevAccBody = (prevSubject?.accreditingBody || '').trim();
            const prevAccDoc = prevSubject?.accreditationDocUrl || '';

            const regDetailsUnchanged = trimmedRegId === prevRegId && nextKycDoc === prevKycDoc;
            const accDetailsUnchanged =
                Boolean(prevSubject?.isAccredited) === isAccredited &&
                trimmedAccBody === prevAccBody &&
                nextAccDoc === prevAccDoc;

            const hasRegSubmission = Boolean(trimmedRegId || nextKycDoc);
            const hasAccSubmission = Boolean(isAccredited && (trimmedAccBody || nextAccDoc));
            const nextRegVerified =
                hasRegSubmission && isOrgRegistrationVerified(prevSubject) && regDetailsUnchanged;
            const nextAccVerified =
                hasAccSubmission && isOrgAccreditationVerified(prevSubject) && accDetailsUnchanged;

            const syncedBasicConfig: BasicEducationConfig | undefined =
                orgType === 'basic'
                    ? {
                        ...basicEducationConfig,
                        countryCode: orgCountry,
                        countryName: getCountryEntry(orgCountry).name,
                        institutionPhase,
                        tuitionConfig: {
                            ...basicEducationConfig.tuitionConfig,
                            currency: orgCurrency,
                        },
                        reportCardConfig: {
                            ...basicEducationConfig.reportCardConfig,
                            schoolName: basicEducationConfig.reportCardConfig.schoolName || orgName.trim(),
                            schoolAddress:
                                basicEducationConfig.reportCardConfig.schoolAddress ||
                                orgAddress.trim() ||
                                orgLocation.trim(),
                        },
                        updatedAt: new Date().toISOString(),
                    }
                    : undefined;

            const syncedHigherConfig: HigherEducationConfig | undefined =
                orgType === 'higher'
                    ? {
                        ...higherEducationConfig,
                        countryCode: orgCountry,
                        countryName: getCountryEntry(orgCountry).name,
                        institutionPhase,
                        tuitionConfig: {
                            ...higherEducationConfig.tuitionConfig,
                            currency: orgCurrency,
                        },
                        branding: {
                            ...higherEducationConfig.branding,
                            institutionName:
                                higherEducationConfig.branding?.institutionName || orgName.trim(),
                            address:
                                higherEducationConfig.branding?.address ||
                                orgAddress.trim() ||
                                orgLocation.trim(),
                        },
                        updatedAt: new Date().toISOString(),
                    }
                    : undefined;

            const savedAtIso = new Date().toISOString();
            const orgPayload = {
                name: orgName.trim(),
                description: orgDesc.trim(),
                baseCurrency: orgCurrency,
                location: orgLocation.trim(),
                country: orgCountry,
                orgType: orgType,
                institutionPhase,
                ...(syncedBasicConfig ? { basicEducationConfig: syncedBasicConfig } : {}),
                ...(syncedHigherConfig ? { higherEducationConfig: syncedHigherConfig } : {}),
                academicSetupCompleted: true,
                academicSetupCompletedAt: savedAtIso,
                address: orgAddress.trim(),
                registrationId: trimmedRegId,
                kycDocumentUrl: nextKycDoc,
                isAccredited: isAccredited,
                accreditingBody: trimmedAccBody,
                accreditationStatus: (
                    !isAccredited
                        ? 'unaccredited'
                        : nextAccVerified
                            ? 'accredited'
                            : 'pending'
                ) as 'accredited' | 'pending' | 'unaccredited',
                accreditationDocUrl: nextAccDoc,
                registrationVerified: nextRegVerified,
                accreditationVerified: nextAccVerified,
                kycVerified: nextRegVerified || nextAccVerified
            };

            if (existingOrg) {
                await updateOrganization(existingOrg.id, orgPayload);
            }
            if (isOrgAccountOwner) {
                await updateCurrentUser({
                    role: 'organization',
                    ...orgPayload
                });
            }

            setOrgSaveSuccess(true);
            setIsEditingOrgProfile(false);
            setTimeout(() => setOrgSaveSuccess(false), 4000);
        } catch (err) {
            console.error("Failed to update organization settings:", err);
        } finally {
            setLoading(false);
        }
    };

    const handleSaveAcademicSetupOnly = async (
        type: 'basic' | 'higher',
        nextConfig: BasicEducationConfig | HigherEducationConfig,
    ) => {
        setAcademicSaveLoading(true);
        try {
            const savedAtIso = new Date().toISOString();
            const patch: Record<string, unknown> = {
                country: orgCountry,
                institutionPhase,
                baseCurrency: orgCurrency,
                academicSetupCompleted: true,
                academicSetupCompletedAt: savedAtIso,
            };

            if (type === 'basic') {
                const basicCfg = nextConfig as BasicEducationConfig;
                const syncedBasic: BasicEducationConfig = {
                    ...basicCfg,
                    countryCode: orgCountry,
                    countryName: getCountryEntry(orgCountry).name,
                    institutionPhase,
                    tuitionConfig: {
                        ...basicCfg.tuitionConfig,
                        currency: orgCurrency,
                    },
                    reportCardConfig: {
                        ...basicCfg.reportCardConfig,
                        schoolName: basicCfg.reportCardConfig.schoolName || orgName.trim(),
                        schoolAddress:
                            basicCfg.reportCardConfig.schoolAddress ||
                            orgAddress.trim() ||
                            orgLocation.trim(),
                    },
                    updatedAt: savedAtIso,
                };
                setBasicEducationConfig(syncedBasic);
                patch.basicEducationConfig = syncedBasic;
            } else {
                const higherCfg = nextConfig as HigherEducationConfig;
                const syncedHigher: HigherEducationConfig = {
                    ...higherCfg,
                    countryCode: orgCountry,
                    countryName: getCountryEntry(orgCountry).name,
                    institutionPhase,
                    tuitionConfig: {
                        ...higherCfg.tuitionConfig,
                        currency: orgCurrency,
                    },
                    branding: {
                        ...higherCfg.branding,
                        institutionName:
                            higherCfg.branding?.institutionName || orgName.trim(),
                        address:
                            higherCfg.branding?.address ||
                            orgAddress.trim() ||
                            orgLocation.trim(),
                    },
                    updatedAt: savedAtIso,
                };
                setHigherEducationConfig(syncedHigher);
                patch.higherEducationConfig = syncedHigher;
            }

            if (existingOrg) {
                await updateOrganization(existingOrg.id, patch);
            }
            if (isOrgAccountOwner) {
                await updateCurrentUser(patch);
            }
            setAcademicSaveSuccess(true);
            setTimeout(() => setAcademicSaveSuccess(false), 4500);
        } catch (err) {
            console.error("Failed to save academic setup:", err);
        } finally {
            setAcademicSaveLoading(false);
        }
    };

    const loadOrgFieldsIntoForm = (targetOrg: Organization | undefined) => {
        if (!targetOrg) return;
        const nextType = (targetOrg.orgType || 'basic') as 'basic' | 'higher' | 'vocational';
        const nextPhase = targetOrg.institutionPhase || getDefaultPhaseForCategory(nextType);
        const nextLocation = targetOrg.location || '';
        const nextCountry = targetOrg.country || inferCountryCodeFromLocation(nextLocation);
        const nextCurrency = targetOrg.baseCurrency || 'NGN';
        setOrgName(targetOrg.name || '');
        setOrgType(nextType);
        setInstitutionPhase(nextPhase);
        setOrgDesc(targetOrg.description || '');
        setOrgLocation(nextLocation);
        setOrgCountry(nextCountry);
        setOrgCurrency(nextCurrency);
        setBasicEducationConfig(
            targetOrg.basicEducationConfig ||
                createBasicEducationConfigFromPreset(nextCountry, {
                    institutionPhase: nextPhase,
                    schoolName: targetOrg.name || '',
                    currency: nextCurrency,
                    includePresetClasses: false,
                })
        );
        setHigherEducationConfig(
            targetOrg.higherEducationConfig ||
                createHigherEducationConfigFromPreset(nextCountry, {
                    institutionPhase: nextPhase,
                    institutionName: targetOrg.name || '',
                    currency: nextCurrency,
                })
        );
        setOrgAddress(targetOrg.address || '');
        setOrgRegId(targetOrg.registrationId || '');
        setOrgKycDoc(targetOrg.kycDocumentUrl || '');
        setIsRegistered(Boolean(targetOrg.registrationId || targetOrg.kycDocumentUrl));
        setIsAccredited(Boolean(targetOrg.isAccredited));
        setAccreditingBody(targetOrg.accreditingBody || '');
        setAccreditationStatus(targetOrg.accreditationStatus || 'accredited');
        setAccreditationDocUrl(targetOrg.accreditationDocUrl || '');
    };

    // IF USER IS AN ORGANIZATION OR AN INSTITUTION ADMIN SWITCHED TO INSTITUTION SETTINGS: Render Organization Settings Panel
    if (isOrgAccountOwner || (isInstructorOrgAdmin && settingsView === 'institution' && existingOrg)) {
        return (
            <div className="max-w-4xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 pb-16">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <button
                        type="button"
                        onClick={() => navigate(-1)}
                        className="inline-flex items-center space-x-2 text-xs font-bold text-slate-700 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-slate-300 transition cursor-pointer"
                    >
                        <ArrowLeft className="w-4 h-4 text-indigo-500" />
                        <span>Go Back</span>
                    </button>

                    {isInstructorOrgAdmin && (
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="inline-flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
                                <button
                                    type="button"
                                    onClick={() => setSettingsView('personal')}
                                    className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
                                >
                                    Personal Profile
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        loadOrgFieldsIntoForm(existingOrg);
                                        setSettingsView('institution');
                                    }}
                                    className="px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 text-white shadow-sm transition cursor-pointer"
                                >
                                    Organisation Settings
                                </button>
                            </div>
                            {adminOrgs.length > 1 && (
                                <select
                                    value={existingOrg?.id || ''}
                                    onChange={(e) => {
                                        const nextOrg = adminOrgs.find((o) => o.id === e.target.value);
                                        setSelectedManagedOrgId(e.target.value);
                                        loadOrgFieldsIntoForm(nextOrg);
                                    }}
                                    className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200"
                                >
                                    {adminOrgs.map((org) => (
                                        <option key={org.id} value={org.id}>
                                            {org.name}
                                        </option>
                                    ))}
                                </select>
                            )}
                        </div>
                    )}
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                        <div className="flex items-center space-x-2 mb-1">
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300">
                                {isInstructorOrgAdmin
                                    ? `Organisation Admin • ${existingOrg?.name}`
                                    : 'Organisation Account'}
                            </span>
                        </div>
                        <h1 className="text-3xl font-bold text-slate-900 dark:text-white tracking-tight">Organisation Settings</h1>
                        <p className="text-slate-500 dark:text-slate-400 mt-1 text-sm">Manage your organisation profile, KYC documents, and payout bank accounts.</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                        <Link
                            to="/profile"
                            className="inline-flex items-center px-4 py-2.5 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold transition shadow-xs space-x-1.5"
                        >
                            <UserIcon className="w-4 h-4 text-[#0078d4] dark:text-[#04a4ec]" />
                            <span>View Profile</span>
                        </Link>
                    </div>
                </div>

                {orgSaveSuccess && (
                    <div className="p-4 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 text-emerald-700 dark:text-emerald-300 rounded-xl flex items-center justify-between text-sm animate-in fade-in">
                        <div className="flex items-center space-x-2">
                            <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                            <span className="font-semibold">Organisation profile and KYC documents updated successfully!</span>
                        </div>
                    </div>
                )}

                {/* Organisation Profile Card (Editable only on click of Edit Profile) */}
                <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-6 sm:p-8 space-y-6 shadow-sm">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="flex items-start space-x-3">
                            <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 shrink-0">
                                <Building className="w-5 h-5" />
                            </div>
                            <div>
                                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                                    Organisation Profile
                                </h2>
                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                    {orgName || 'Unnamed Organisation'} ·{' '}
                                    {orgType === 'basic'
                                        ? 'Basic Education'
                                        : orgType === 'higher'
                                            ? 'Higher Education'
                                            : 'Vocational Education'}
                                    {orgLocation ? ` · ${orgLocation}` : ''} · {orgCurrency}
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => setIsEditingOrgProfile((prev) => !prev)}
                            className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 ${
                                isEditingOrgProfile
                                    ? 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-600'
                                    : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs'
                            }`}
                        >
                            {isEditingOrgProfile ? (
                                <>
                                    <X className="w-3.5 h-3.5" />
                                    <span>Close Editor</span>
                                </>
                            ) : (
                                <>
                                    <Pencil className="w-3.5 h-3.5" />
                                    <span>Edit Profile</span>
                                </>
                            )}
                        </button>
                    </div>

                    {!isEditingOrgProfile ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-700/80">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                                    Category
                                </span>
                                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 mt-0.5 block">
                                    {orgType === 'basic'
                                        ? 'Basic Education'
                                        : orgType === 'higher'
                                            ? 'Higher Education'
                                            : 'Vocational Education'}
                                </span>
                            </div>
                            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-700/80">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                                    {orgType === 'vocational' ? 'Institution Type' : 'Organisation Phase'}
                                </span>
                                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 mt-0.5 block truncate">
                                    {getPhaseOptionsForCategory(orgType).find((p) => p.value === institutionPhase)?.label ||
                                        institutionPhase}
                                </span>
                            </div>
                            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-700/80">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                                    Country &amp; Currency
                                </span>
                                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 mt-0.5 block">
                                    {getCountryEntry(orgCountry)?.name || orgCountry} ({orgCurrency})
                                </span>
                            </div>
                            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-700/80">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                                    Verification Status
                                </span>
                                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 mt-0.5 block">
                                    {isOrgRegistrationVerified(existingOrg || currentUser) ||
                                    isOrgAccreditationVerified(existingOrg || currentUser)
                                        ? 'Verified'
                                        : hasOrgRegistrationSubmission(existingOrg || currentUser) ||
                                            hasOrgAccreditationSubmission(existingOrg || currentUser)
                                            ? 'Pending Review'
                                            : 'Unverified'}
                                </span>
                            </div>
                            {orgDesc && (
                                <div className="sm:col-span-2 lg:col-span-4 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-700/80">
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                                        Mission &amp; Description
                                    </span>
                                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                                        {orgDesc}
                                    </p>
                                </div>
                            )}
                        </div>
                    ) : (
                        <form onSubmit={handleOrgSave} className="space-y-8 pt-2 border-t border-slate-200 dark:border-slate-700 animate-in fade-in">
                            {/* Basic Info */}
                            <div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                            <div>
                                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 uppercase tracking-wider">
                                    Organisation Name <span className="text-red-500">*</span>
                                </label>
                                <input
                                    type="text"
                                    required
                                    value={orgName}
                                    onChange={(e) => setOrgName(e.target.value)}
                                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-slate-900 dark:text-white text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 uppercase tracking-wider">
                                    Organisation Category <span className="text-red-500">*</span>
                                </label>
                                <select
                                    value={orgType}
                                    onChange={(e) => {
                                        const nextType = e.target.value as 'basic' | 'higher' | 'vocational';
                                        const nextPhase = getDefaultPhaseForCategory(nextType);
                                        setOrgType(nextType);
                                        setInstitutionPhase(nextPhase);
                                        if (nextType === 'basic') {
                                            setBasicEducationConfig(
                                                createBasicEducationConfigFromPreset(orgCountry, {
                                                    institutionPhase: nextPhase,
                                                    schoolName: orgName,
                                                    currency: orgCurrency,
                                                    billingCadence: basicEducationConfig.tuitionConfig.billingCadence,
                                                    paymentTermsAllowed: basicEducationConfig.tuitionConfig.paymentTermsAllowed,
                                                    includePresetClasses: false,
                                                })
                                            );
                                        } else if (nextType === 'higher') {
                                            setHigherEducationConfig(
                                                createHigherEducationConfigFromPreset(orgCountry, {
                                                    institutionPhase: nextPhase,
                                                    institutionName: orgName,
                                                    currency: orgCurrency,
                                                })
                                            );
                                        }
                                    }}
                                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-slate-900 dark:text-white text-sm outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                                >
                                    <option value="basic">Basic Education (Primary & Secondary)</option>
                                    <option value="higher">Higher Education (Colleges & Universities)</option>
                                    <option value="vocational">Vocational Education (NGOs & Institutes)</option>
                                </select>
                            </div>

                            <div className="md:col-span-2">
                                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 uppercase tracking-wider">
                                    {orgType === 'vocational' ? 'Institution Phase / Vocational Type' : 'Organisation Phase'} <span className="text-red-500">*</span>
                                </label>
                                <select
                                    value={
                                        getPhaseOptionsForCategory(orgType).some(
                                            (p) => p.value === institutionPhase
                                        )
                                            ? institutionPhase
                                            : getDefaultPhaseForCategory(orgType)
                                    }
                                    onChange={(e) => {
                                        const nextPhase = e.target.value;
                                        setInstitutionPhase(nextPhase);
                                        if (orgType === 'basic') {
                                            if (basicEducationConfig.curriculumMode === 'custom') {
                                                setBasicEducationConfig((prev) => ({
                                                    ...prev,
                                                    institutionPhase: nextPhase,
                                                    updatedAt: new Date().toISOString(),
                                                }));
                                            } else {
                                                setBasicEducationConfig(
                                                    createBasicEducationConfigFromPreset(orgCountry, {
                                                        institutionPhase: nextPhase,
                                                        schoolName: orgName,
                                                        currency: orgCurrency,
                                                        curriculumMode: nextPhase === 'custom' ? 'custom' : basicEducationConfig.curriculumMode,
                                                        billingCadence: basicEducationConfig.tuitionConfig.billingCadence,
                                                        paymentTermsAllowed: basicEducationConfig.tuitionConfig.paymentTermsAllowed,
                                                        includePresetClasses: false,
                                                    })
                                                );
                                            }
                                        } else if (orgType === 'higher') {
                                            if (existingOrg?.academicSetupCompleted && higherEducationConfig.faculties.length > 0) {
                                                setHigherEducationConfig((prev) => ({
                                                    ...prev,
                                                    institutionPhase: nextPhase,
                                                    updatedAt: new Date().toISOString(),
                                                }));
                                            } else {
                                                setHigherEducationConfig(
                                                    createHigherEducationConfigFromPreset(orgCountry, {
                                                        institutionPhase: nextPhase,
                                                        institutionName: orgName,
                                                        currency: orgCurrency,
                                                    })
                                                );
                                            }
                                        }
                                    }}
                                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-slate-900 dark:text-white text-sm outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                                >
                                    {getPhaseOptionsForCategory(orgType).map((phase) => (
                                        <option key={phase.value} value={phase.value}>
                                            {phase.label}
                                        </option>
                                    ))}
                                </select>
                                {(() => {
                                    const opts = getPhaseOptionsForCategory(orgType);
                                    const selected = opts.find((p) => p.value === institutionPhase) || opts[0];
                                    return selected?.description ? (
                                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                                            {selected.description}
                                        </p>
                                    ) : null;
                                })()}
                            </div>

                            <div className="md:col-span-2">
                                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 uppercase tracking-wider">
                                    Mission & Description <span className="text-red-500">*</span>
                                </label>
                                <textarea
                                    value={orgDesc}
                                    onChange={(e) => setOrgDesc(e.target.value)}
                                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-3 text-slate-900 dark:text-white text-sm outline-none focus:ring-2 focus:ring-indigo-500 h-24"
                                    placeholder="Describe your academic programmes and goals..."
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 uppercase tracking-wider">
                                    Country <span className="text-red-500">*</span>
                                </label>
                                <select
                                    value={orgCountry}
                                    onChange={(e) => {
                                        const nextCode = e.target.value;
                                        const entry = getCountryEntry(nextCode);
                                        const supported = ['NGN', 'KES', 'ZAR', 'GHS', 'GBP', 'USD'].includes(entry.currency) ? entry.currency : 'USD';
                                        setOrgCountry(nextCode);
                                        setOrgCurrency(supported);
                                        if (orgType === 'basic') {
                                            if (basicEducationConfig.curriculumMode === 'custom') {
                                                setBasicEducationConfig((prev) => ({
                                                    ...prev,
                                                    countryCode: nextCode,
                                                    countryName: entry.name,
                                                    tuitionConfig: { ...prev.tuitionConfig, currency: supported },
                                                    updatedAt: new Date().toISOString(),
                                                }));
                                            } else {
                                                setBasicEducationConfig(
                                                    createBasicEducationConfigFromPreset(nextCode, {
                                                        institutionPhase,
                                                        schoolName: orgName,
                                                        currency: supported,
                                                        curriculumMode: institutionPhase === 'custom' ? 'custom' : 'preset',
                                                        billingCadence: basicEducationConfig.tuitionConfig.billingCadence,
                                                        paymentTermsAllowed: basicEducationConfig.tuitionConfig.paymentTermsAllowed,
                                                        includePresetClasses: false,
                                                    })
                                                );
                                            }
                                        } else if (orgType === 'higher') {
                                            if (existingOrg?.academicSetupCompleted && higherEducationConfig.faculties.length > 0) {
                                                setHigherEducationConfig((prev) => ({
                                                    ...prev,
                                                    countryCode: nextCode,
                                                    countryName: entry.name,
                                                    tuitionConfig: { ...prev.tuitionConfig, currency: supported },
                                                    updatedAt: new Date().toISOString(),
                                                }));
                                            } else {
                                                setHigherEducationConfig(
                                                    createHigherEducationConfigFromPreset(nextCode, {
                                                        institutionPhase,
                                                        institutionName: orgName,
                                                        currency: supported,
                                                    })
                                                );
                                            }
                                        }
                                    }}
                                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-slate-900 dark:text-white text-sm outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                                >
                                    {ALL_COUNTRIES.map((c) => (
                                        <option key={c.code} value={c.code}>
                                            {c.name}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 uppercase tracking-wider">
                                    City / State Location <span className="text-red-500">*</span>
                                </label>
                                <input
                                    type="text"
                                    required
                                    value={orgLocation}
                                    onChange={(e) => setOrgLocation(e.target.value)}
                                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-slate-900 dark:text-white text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                            </div>

                            <div className="md:col-span-2">
                                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 uppercase tracking-wider">
                                    Settlement Currency <span className="text-red-500">*</span>
                                </label>
                                <select
                                    value={orgCurrency}
                                    onChange={(e) => {
                                        const nextCur = e.target.value;
                                        setOrgCurrency(nextCur);
                                        setBasicEducationConfig(prev => ({
                                            ...prev,
                                            tuitionConfig: {
                                                ...prev.tuitionConfig,
                                                currency: nextCur,
                                            },
                                        }));
                                        setHigherEducationConfig(prev => ({
                                            ...prev,
                                            tuitionConfig: {
                                                ...prev.tuitionConfig,
                                                currency: nextCur,
                                            },
                                        }));
                                    }}
                                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-slate-900 dark:text-white text-sm outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                                >
                                    <option value="NGN">NGN - Nigerian Naira (₦)</option>
                                    <option value="KES">KES - Kenyan Shilling (KSh)</option>
                                    <option value="ZAR">ZAR - South African Rand (R)</option>
                                    <option value="GHS">GHS - Ghanaian Cedi (GH₵)</option>
                                    <option value="GBP">GBP - British Pound Sterling (£)</option>
                                    <option value="USD">USD - US Dollar ($)</option>
                                </select>
                            </div>
                        </div>
                    </div>

                    {/* Legal & KYC */}
                    {(() => {
                        const kycSubject = existingOrg || currentUser;
                        const regSubmitted = hasOrgRegistrationSubmission(kycSubject);
                        const accSubmitted = hasOrgAccreditationSubmission(kycSubject);
                        const regVerified = isOrgRegistrationVerified(kycSubject);
                        const accVerified = isOrgAccreditationVerified(kycSubject);

                        return (
                            <div className="pt-6 border-t border-slate-200 dark:border-slate-700 space-y-6">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center">
                                        <ShieldCheck className="w-5 h-5 mr-2 text-indigo-600 dark:text-indigo-400" />
                                        Legal Registration &amp; Educational KYC
                                    </h2>
                                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                                        {regVerified && (
                                            <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                                Registration Verified by Super Admin
                                            </span>
                                        )}
                                        {accVerified && (
                                            <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                                Accreditation Verified by Super Admin
                                            </span>
                                        )}
                                        {!regVerified && !accVerified && (regSubmitted || accSubmitted) && (
                                            <span className="text-amber-600 dark:text-amber-400">
                                                Pending Super Admin Verification
                                            </span>
                                        )}
                                        {!regSubmitted && !accSubmitted && (
                                            <span className="text-slate-500 dark:text-slate-400">
                                                Not Registered or Accredited (Optional)
                                            </span>
                                        )}
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 uppercase tracking-wider">
                                        Official Physical Address <span className="text-red-500">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        required
                                        value={orgAddress}
                                        onChange={(e) => setOrgAddress(e.target.value)}
                                        className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-slate-900 dark:text-white text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                                        placeholder="e.g. 14 Victoria Island, Lagos, Nigeria"
                                    />
                                </div>

                                {/* Registration Section */}
                                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/40 space-y-4">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <label className="flex items-center space-x-3 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={isRegistered}
                                                onChange={(e) => setIsRegistered(e.target.checked)}
                                                className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-indigo-500"
                                            />
                                            <span className="text-sm font-bold text-slate-900 dark:text-white">
                                                Registered Corporate / Educational Entity
                                            </span>
                                        </label>
                                        <span
                                            className={`text-[11px] font-semibold ${
                                                regVerified
                                                    ? 'text-emerald-600 dark:text-emerald-400'
                                                    : regSubmitted
                                                        ? 'text-amber-600 dark:text-amber-400'
                                                        : 'text-slate-400 dark:text-slate-500'
                                            }`}
                                        >
                                            {regVerified
                                                ? 'Verified by Super Admin'
                                                : regSubmitted
                                                    ? 'Pending Super Admin Verification'
                                                    : 'Not Registered'}
                                        </span>
                                    </div>

                                    {isRegistered && (
                                        <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-700 animate-in fade-in">
                                            <div>
                                                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                                    Registration / Tax ID (RC Number / EIN / BN)
                                                </label>
                                                <input
                                                    type="text"
                                                    value={orgRegId}
                                                    onChange={(e) => setOrgRegId(e.target.value)}
                                                    className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-slate-900 dark:text-white text-xs outline-none focus:ring-2 focus:ring-indigo-500"
                                                    placeholder="e.g. RC 1892834"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                                                    Upload Certificate of Incorporation / Registration Proof (PDF or Image)
                                                </label>
                                                <FileUpload
                                                    label="Upload Registration Document"
                                                    onUpload={(url) => setOrgKycDoc(url)}
                                                />
                                                {orgKycDoc && (
                                                    <p className="mt-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-semibold flex items-center">
                                                        <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Certificate attached
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </div>

                                {/* Accreditation Section */}
                                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/40 space-y-4">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <label className="flex items-center space-x-3 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={isAccredited}
                                                onChange={(e) => setIsAccredited(e.target.checked)}
                                                className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-indigo-500"
                                            />
                                            <span className="text-sm font-bold text-slate-900 dark:text-white">
                                                Institution is Accredited by Official Educational Bodies
                                            </span>
                                        </label>
                                        <span
                                            className={`text-[11px] font-semibold ${
                                                accVerified
                                                    ? 'text-emerald-600 dark:text-emerald-400'
                                                    : accSubmitted
                                                        ? 'text-amber-600 dark:text-amber-400'
                                                        : 'text-slate-400 dark:text-slate-500'
                                            }`}
                                        >
                                            {accVerified
                                                ? 'Verified by Super Admin'
                                                : accSubmitted
                                                    ? 'Pending Super Admin Verification'
                                                    : 'Not Accredited'}
                                        </span>
                                    </div>

                            {isAccredited && (
                                <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-700 animate-in fade-in">
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div>
                                            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                                Accrediting Body Name
                                            </label>
                                            <input
                                                type="text"
                                                value={accreditingBody}
                                                onChange={(e) => setAccreditingBody(e.target.value)}
                                                className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-slate-900 dark:text-white text-xs outline-none focus:ring-2 focus:ring-indigo-500"
                                                placeholder="e.g. Ministry of Education, TVET, NUC"
                                            />
                                        </div>

                                        <div>
                                            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                                Accreditation Status
                                            </label>
                                            <select
                                                value={accreditationStatus}
                                                onChange={(e) => setAccreditationStatus(e.target.value as 'accredited' | 'pending' | 'unaccredited')}
                                                className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-slate-900 dark:text-white text-xs outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                                            >
                                                <option value="accredited">Fully Accredited</option>
                                                <option value="pending">Accreditation Pending Review</option>
                                                <option value="unaccredited">Provisional / Unaccredited</option>
                                            </select>
                                        </div>
                                    </div>

                                    <div>
                                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                                            Upload Accreditation Certificate / Licence (PDF or Image)
                                        </label>
                                        <FileUpload
                                            label="Upload Accreditation Document"
                                            onUpload={(url) => setAccreditationDocUrl(url)}
                                        />
                                        {accreditationDocUrl && (
                                            <p className="mt-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-semibold flex items-center">
                                                <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Accreditation proof attached
                                            </p>
                                        )}
                                    </div>
                                </div>
                            )}
                                </div>
                            </div>
                        );
                    })()}

                    <div className="pt-4 flex flex-wrap items-center justify-end gap-3">
                        <button
                            type="button"
                            onClick={() => setIsEditingOrgProfile(false)}
                            className="px-5 py-3 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 rounded-xl font-bold text-sm transition cursor-pointer"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={loading || !orgName.trim()}
                            className="px-6 py-3 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-xl font-bold flex items-center transition shadow-md text-sm cursor-pointer"
                        >
                            {loading ? 'Saving...' : 'Save Organisation Profile'}
                            <Save className="w-4 h-4 ml-2" />
                        </button>
                    </div>
                </form>
                    )}
                </div>

                {/* Academic Setup Card (Editable only on click of Edit Academic Setup) */}
                {(orgType === 'basic' || orgType === 'higher') && (
                    <div
                        id="academic-setup-section"
                        className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-6 sm:p-8 space-y-5 shadow-sm"
                    >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                            <div className="flex items-start space-x-3">
                                <div className="p-2.5 rounded-xl bg-sky-50 dark:bg-sky-900/40 text-[#0078d4] dark:text-[#04a4ec] shrink-0">
                                    <GraduationCap className="w-5 h-5" />
                                </div>
                                <div>
                                    <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                                        Academic Setup
                                    </h2>
                                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                        {orgType === 'basic'
                                            ? `${basicEducationConfig.classes?.length || 0} classes · ${basicEducationConfig.sessions?.length || 0} sessions · ${getCountryEntry(orgCountry)?.name || orgCountry} framework`
                                            : `${higherEducationConfig.faculties?.length || 0} faculties · ${higherEducationConfig.gradingScale?.name || 'Grading scale'} · ${getCountryEntry(orgCountry)?.name || orgCountry}`}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsEditingAcademicSetup((prev) => !prev)}
                                className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 ${
                                    isEditingAcademicSetup
                                        ? 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-600'
                                        : 'bg-[#0078d4] hover:bg-[#006cbd] text-white shadow-xs'
                                }`}
                            >
                                {isEditingAcademicSetup ? (
                                    <>
                                        <X className="w-3.5 h-3.5" />
                                        <span>Close Academic Setup</span>
                                    </>
                                ) : (
                                    <>
                                        <Pencil className="w-3.5 h-3.5" />
                                        <span>Edit Academic Setup</span>
                                    </>
                                )}
                            </button>
                        </div>

                        {isEditingAcademicSetup && (
                            <div className="pt-2 border-t border-slate-200 dark:border-slate-700 animate-in fade-in">
                                {orgType === 'basic' && (
                                    <BasicEducationPresetEditor
                                        countryCode={orgCountry}
                                        institutionPhase={institutionPhase}
                                        schoolName={orgName}
                                        currency={orgCurrency}
                                        config={basicEducationConfig}
                                        onChange={(nextConfig) => setBasicEducationConfig(nextConfig)}
                                        onSaveSetup={(nextConfig) =>
                                            handleSaveAcademicSetupOnly('basic', nextConfig)
                                        }
                                        savingSetup={academicSaveLoading}
                                        setupSavedNotice={academicSaveSuccess}
                                        showPromotion
                                        performedBy={currentUser?.name || orgName}
                                        onApplyPromotion={async (nextConfig) => {
                                            setBasicEducationConfig(nextConfig);
                                            if (existingOrg) {
                                                await updateOrganization(existingOrg.id, {
                                                    basicEducationConfig: nextConfig,
                                                });
                                            }
                                            if (isOrgAccountOwner) {
                                                await updateCurrentUser({
                                                    basicEducationConfig: nextConfig,
                                                });
                                            }
                                        }}
                                    />
                                )}

                                {orgType === 'higher' && (
                                    <HigherEducationPresetEditor
                                        compact
                                        countryCode={orgCountry}
                                        institutionPhase={institutionPhase}
                                        institutionName={orgName}
                                        currency={orgCurrency}
                                        config={higherEducationConfig}
                                        onChange={(nextConfig) => setHigherEducationConfig(nextConfig)}
                                        onSaveSetup={(nextConfig) =>
                                            handleSaveAcademicSetupOnly('higher', nextConfig)
                                        }
                                        savingSetup={academicSaveLoading}
                                        setupSavedNotice={academicSaveSuccess}
                                    />
                                )}
                            </div>
                        )}
                    </div>
                )}

                {/* Direct Payout Bank Account Section */}
                <div
                    id="paystack-subaccount-section"
                    className="scroll-mt-24 bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-6 sm:p-8 shadow-sm"
                >
                    <PaystackSubaccountOnboarding />
                </div>

                {/* Appearance (Light / Dark Mode) & Accessibility Preferences */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-6 shadow-sm flex flex-col justify-between gap-4">
                        <div className="flex items-start space-x-3">
                            <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 shrink-0">
                                {theme === 'dark' ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
                            </div>
                            <div>
                                <h2 className="text-base font-bold text-slate-900 dark:text-white">Appearance</h2>
                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                    Switch between Light Mode and Dark Mode across Backpack.
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={toggleTheme}
                            className="w-full inline-flex items-center justify-between px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-700/70 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 transition cursor-pointer"
                        >
                            <span className="inline-flex items-center gap-2">
                                {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-600" />}
                                <span>{theme === 'dark' ? 'Currently Dark Mode' : 'Currently Light Mode'}</span>
                            </span>
                            <span className="text-[#0078d4] dark:text-[#04a4ec]">
                                {theme === 'dark' ? 'Switch to Light' : 'Switch to Dark'}
                            </span>
                        </button>
                    </div>

                    <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-6 shadow-sm flex flex-col justify-between gap-4">
                        <div className="flex items-start space-x-3">
                            <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 shrink-0">
                                <Accessibility className="w-5 h-5" />
                            </div>
                            <div>
                                <div className="flex items-center gap-2">
                                    <h2 className="text-base font-bold text-slate-900 dark:text-white">Accessibility & Special Needs</h2>
                                    {hasActiveFeatures && (
                                        <span className="w-2 h-2 rounded-full bg-emerald-500" title="Active accommodations" />
                                    )}
                                </div>
                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                    Configure dyslexia-friendly fonts, visual filters, text-to-speech, and reading tools.
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => openAccessibilityModal()}
                            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition shadow-xs cursor-pointer"
                        >
                            <Accessibility className="w-4 h-4" />
                            <span>Open Accessibility Suite</span>
                        </button>
                    </div>
                </div>

                {/* About & App Version */}
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>About Backpack</span>
                    <span className="font-medium text-slate-600 dark:text-slate-300">
                        Backpack · Version {APP_VERSION}
                    </span>
                </div>
            </div>
        );
    }

    // Push Handlers
    const handleEnablePush = async () => {
        const perm = await requestPushPermission();
        setPushPermission(perm);
        if (perm === 'granted') {
            sendPushNotification("Push Notifications Active! 🔔", {
                body: "You will receive real-time desktop alerts for live classes, course updates, and grades."
            });
        }
    };

    // Save Profile & CV / Resume Details
    const handleSaveProfile = async () => {
        setLoading(true);
        const nowIso = new Date().toISOString();
        const guardianPayload =
            currentUser.role === 'student' && (guardianName.trim() || guardianEmail.trim() || currentUser.parentGuardian)
                ? {
                      name: guardianName.trim(),
                      relationship: guardianRelationship.trim() || 'Parent',
                      email: guardianEmail.trim(),
                      phone: guardianPhone.trim() || undefined,
                      receiveAttendanceAlerts: guardianAttendanceAlerts,
                      receiveGradebookAlerts: guardianGradebookAlerts,
                      receivePerformanceSummaries: guardianPerfSummaries,
                      confirmedByStudent: guardianConfirmed,
                      confirmedAt: guardianConfirmed
                          ? currentUser.parentGuardian?.confirmedAt || nowIso
                          : undefined,
                      lastUpdateSentAt: currentUser.parentGuardian?.lastUpdateSentAt,
                      updatedAt: nowIso,
                  }
                : currentUser.parentGuardian;

        await updateCurrentUser({
            name,
            headline,
            bio,
            cvUrl,
            kycDocumentUrl: userKycDoc,
            userDocuments: userDocs,
            ...(currentUser.role === 'student' ? { parentGuardian: guardianPayload } : {}),
        });
        setLoading(false);
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 3000);
    };

    // Add Certificate / Document
    const handleAddCertificate = async () => {
        if (!newCertTitle.trim() || !newCertUrl) {
            setCertError("Please enter a title and upload the document file.");
            return;
        }
        setCertError(null);

        const newDoc: UserDocument = {
            id: `doc_${Math.random().toString(36).substring(2, 15)}`,
            title: newCertTitle.trim(),
            url: newCertUrl,
            category: newCertCategory,
            uploadedAt: new Date().toISOString().split('T')[0]
        };

        const updatedDocs = [...userDocs, newDoc];
        setUserDocs(updatedDocs);

        setLoading(true);
        await updateCurrentUser({ userDocuments: updatedDocs });
        setLoading(false);

        setNewCertTitle('');
        setNewCertUrl('');
        setCertAddedStatus(true);
        setTimeout(() => setCertAddedStatus(false), 3000);
    };

    // Delete Document
    const handleDeleteDoc = async (docId: string) => {
        const updatedDocs = userDocs.filter(d => d.id !== docId);
        setUserDocs(updatedDocs);
        await updateCurrentUser({ userDocuments: updatedDocs });
    };

    return (
        <div className="max-w-4xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 pb-12">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <button
                        type="button"
                        onClick={() => navigate(-1)}
                        className="inline-flex items-center space-x-2 text-xs font-bold text-slate-700 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 mb-3 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-slate-300 transition cursor-pointer"
                    >
                        <ArrowLeft className="w-4 h-4 text-indigo-500" />
                        <span>Go Back</span>
                    </button>
                    <h1 className="text-3xl font-bold text-slate-900 dark:text-white tracking-tight">Settings & Profile</h1>
                    <p className="text-slate-500 dark:text-slate-400 mt-2">
                        Manage your profile, appearance, accessibility tools, credentials, and notifications.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 self-start">
                    <Link
                        to="/profile"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 transition shadow-2xs"
                    >
                        <UserIcon className="w-4 h-4 text-[#0078d4] dark:text-[#04a4ec]" />
                        <span>View Profile</span>
                    </Link>

                    {isInstructorOrgAdmin && existingOrg && (
                        <div className="inline-flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
                            <button
                                type="button"
                                onClick={() => setSettingsView('personal')}
                                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 text-white shadow-sm transition cursor-pointer"
                            >
                                Personal Profile
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    loadOrgFieldsIntoForm(existingOrg);
                                    setSettingsView('institution');
                                }}
                                className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition cursor-pointer flex items-center gap-1.5"
                            >
                                <Building className="w-3.5 h-3.5 text-indigo-500" />
                                <span>Organisation Settings</span>
                            </button>
                        </div>
                    )}
                </div>
            </div>

            {saveSuccess && (
                <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl flex items-center text-sm font-bold text-emerald-500">
                    <CheckCircle2 className="w-5 h-5 mr-3" />
                    Profile & Documents saved successfully! Your changes are active across Backpack.
                </div>
            )}

            {roleSwitchNotice && (
                <div className="p-4 bg-[#0078d4]/10 border border-[#0078d4]/25 rounded-2xl flex items-center text-sm font-bold text-[#0078d4] dark:text-[#04a4ec]">
                    <CheckCircle2 className="w-5 h-5 mr-3 shrink-0" />
                    <span>{roleSwitchNotice}</span>
                </div>
            )}

            {roleSwitchError && (
                <div className="p-4 bg-amber-500/10 border border-amber-500/25 rounded-2xl flex items-center text-sm font-bold text-amber-700 dark:text-amber-300">
                    <AlertTriangle className="w-5 h-5 mr-3 shrink-0" />
                    <span>{roleSwitchError}</span>
                </div>
            )}

            {currentUser.email?.toLowerCase() !== "ekenehq@gmail.com" &&
                (currentUser.role === "student" || currentUser.role === "instructor") && (
                <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-6 shadow-sm space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="flex items-start space-x-3">
                            <div className="p-2.5 rounded-xl bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec] shrink-0">
                                <ArrowLeftRight className="w-5 h-5" />
                            </div>
                            <div>
                                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                                    Account Mode: {currentUser.role === "instructor" ? "Instructor" : "Student"}
                                </h2>
                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                    Switch between Student and Instructor mode using the same account (3-month cooldown after each switch).
                                </p>
                            </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                            <button
                                type="button"
                                disabled={currentUser.role === "student"}
                                title={!roleSwitchCooldown.canSwitch ? roleSwitchCooldown.message || undefined : !roleSwitchEligibility.eligible ? roleSwitchEligibility.reason || undefined : undefined}
                                onClick={() => setConfirmTargetRole("student")}
                                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 border transition ${
                                    currentUser.role === "student"
                                        ? "bg-emerald-600 text-white border-emerald-600 cursor-default"
                                        : !canSwitchNow
                                            ? "bg-slate-100 dark:bg-slate-900/60 text-slate-500 border-slate-200 dark:border-slate-700 hover:bg-slate-200/70 cursor-pointer"
                                            : "bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-[#0078d4] cursor-pointer"
                                }`}
                            >
                                <GraduationCap className="w-4 h-4" />
                                <span>Student</span>
                            </button>

                            <button
                                type="button"
                                disabled={currentUser.role === "instructor"}
                                title={!roleSwitchCooldown.canSwitch ? roleSwitchCooldown.message || undefined : !roleSwitchEligibility.eligible ? roleSwitchEligibility.reason || undefined : undefined}
                                onClick={() => setConfirmTargetRole("instructor")}
                                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 border transition ${
                                    currentUser.role === "instructor"
                                        ? "bg-[#0078d4] text-white border-[#0078d4] cursor-default"
                                        : !canSwitchNow
                                            ? "bg-slate-100 dark:bg-slate-900/60 text-slate-500 border-slate-200 dark:border-slate-700 hover:bg-slate-200/70 cursor-pointer"
                                            : "bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-[#0078d4] cursor-pointer"
                                }`}
                            >
                                <Briefcase className="w-4 h-4" />
                                <span>Instructor</span>
                            </button>
                        </div>
                    </div>

                    {!roleSwitchCooldown.canSwitch && roleSwitchCooldown.message && (
                        <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-xs font-medium text-amber-800 dark:text-amber-200">
                            {roleSwitchCooldown.message}
                        </div>
                    )}

                    {roleSwitchCooldown.canSwitch && !roleSwitchEligibility.eligible && roleSwitchEligibility.reason && (
                        <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300">
                            {roleSwitchEligibility.reason}
                        </div>
                    )}

                    <RoleSwitchModal
                        isOpen={Boolean(confirmTargetRole)}
                        targetRole={confirmTargetRole || undefined}
                        onClose={() => setConfirmTargetRole(null)}
                        onSwitched={(newRole) => {
                            setRoleSwitchNotice(
                                `Switched to ${newRole === "instructor" ? "Instructor" : "Student"} account mode. Next switch will be available in 3 months.`,
                            );
                        }}
                    />
                </div>
            )}

            {/* Basic Profile Details */}
            <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden shadow-sm">
                <div className="p-6 border-b border-slate-200 dark:border-slate-700 flex items-center space-x-3">
                    <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400">
                        <UserIcon className="w-6 h-6" />
                    </div>
                    <div>
                        <h2 className="text-xl font-bold text-slate-900 dark:text-white">Personal Information</h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">Your display profile seen by instructors and course administrators.</p>
                    </div>
                </div>

                <div className="p-6 space-y-6">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                        <div>
                            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-2">Full Name</label>
                            <input
                                type="text"
                                value={name}
                                onChange={e => setName(e.target.value)}
                                className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                                placeholder="e.g. Jane Doe"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-2">Email Address</label>
                            <input
                                type="email"
                                value={currentUser.email}
                                disabled
                                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900/50 text-slate-500 text-sm cursor-not-allowed"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-2">Professional Headline / Title</label>
                        <input
                            type="text"
                            value={headline}
                            onChange={e => setHeadline(e.target.value)}
                            className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                            placeholder="e.g. Computer Science Student & Frontend Developer"
                        />
                    </div>

                    <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-2">Short Bio</label>
                        <textarea
                            rows={3}
                            value={bio}
                            onChange={e => setBio(e.target.value)}
                            className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                            placeholder="Share your academic interests, career goals, or background..."
                        />
                    </div>
                </div>
            </div>

            {/* Parent / Guardian Information (Students Only - 100% Free) */}
            {currentUser.role === 'student' && (
                <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden shadow-sm">
                    <div className="p-6 border-b border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center space-x-3">
                            <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400">
                                <Users className="w-6 h-6" />
                            </div>
                            <div>
                                <h2 className="text-xl font-bold text-slate-900 dark:text-white">Parent / Guardian Information</h2>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                    Keep your parent or guardian informed of your attendance, gradebook, and general performance completely free.
                                </p>
                            </div>
                        </div>
                        <span className="px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-bold self-start sm:self-auto">
                            100% Free Service
                        </span>
                    </div>

                    <div className="p-6 space-y-5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                                    Parent / Guardian Full Name
                                </label>
                                <input
                                    type="text"
                                    value={guardianName}
                                    onChange={(e) => setGuardianName(e.target.value)}
                                    placeholder="e.g. Mrs. Ngozi Okafor"
                                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                                    Relationship
                                </label>
                                <select
                                    value={guardianRelationship}
                                    onChange={(e) => setGuardianRelationship(e.target.value)}
                                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                                >
                                    <option value="Parent">Parent</option>
                                    <option value="Mother">Mother</option>
                                    <option value="Father">Father</option>
                                    <option value="Legal Guardian">Legal Guardian</option>
                                    <option value="Sponsor / Relative">Sponsor / Relative</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                                    Guardian Email Address
                                </label>
                                <input
                                    type="email"
                                    value={guardianEmail}
                                    onChange={(e) => setGuardianEmail(e.target.value)}
                                    placeholder="parent@example.com"
                                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                                    Phone Number (Optional)
                                </label>
                                <input
                                    type="tel"
                                    value={guardianPhone}
                                    onChange={(e) => setGuardianPhone(e.target.value)}
                                    placeholder="+234 800 000 0000"
                                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                            <label className="flex items-center space-x-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={guardianAttendanceAlerts}
                                    onChange={(e) => setGuardianAttendanceAlerts(e.target.checked)}
                                    className="w-4 h-4 rounded text-indigo-600"
                                />
                                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                                    Attendance Updates
                                </span>
                            </label>
                            <label className="flex items-center space-x-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={guardianGradebookAlerts}
                                    onChange={(e) => setGuardianGradebookAlerts(e.target.checked)}
                                    className="w-4 h-4 rounded text-indigo-600"
                                />
                                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                                    Gradebook Scores
                                </span>
                            </label>
                            <label className="flex items-center space-x-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={guardianPerfSummaries}
                                    onChange={(e) => setGuardianPerfSummaries(e.target.checked)}
                                    className="w-4 h-4 rounded text-indigo-600"
                                />
                                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                                    Performance Summaries
                                </span>
                            </label>
                        </div>

                        <label className="flex items-start space-x-2.5 p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/60 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={guardianConfirmed}
                                onChange={(e) => setGuardianConfirmed(e.target.checked)}
                                className="w-4 h-4 mt-0.5 rounded text-indigo-600"
                            />
                            <span className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                                I confirm these parent/guardian contact details are accurate and consent to sending them free attendance, gradebook, and academic performance updates. (You can also confirm or send updates from your Dashboard.)
                            </span>
                        </label>
                    </div>
                </div>
            )}

            {/* CV / Resume Upload Section */}
            <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden shadow-sm">
                <div className="p-6 border-b border-slate-200 dark:border-slate-700 flex items-center space-x-3">
                    <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400">
                        <FileText className="w-6 h-6" />
                    </div>
                    <div>
                        <h2 className="text-xl font-bold text-slate-900 dark:text-white">Curriculum Vitae (CV) / Resume</h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">Attach your standard CV to automatically satisfy course entry requirements.</p>
                    </div>
                </div>

                <div className="p-6 space-y-4">
                    {cvUrl && (
                        <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-xl flex items-center justify-between">
                            <div className="flex items-center space-x-3">
                                <FileText className="w-5 h-5 text-emerald-500" />
                                <div>
                                    <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400">CV Attached to Profile</p>
                                    <p className="text-xs text-slate-500 dark:text-slate-400">Available for 1-click attachment during course applications.</p>
                                </div>
                            </div>
                            <a
                                href={cvUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-bold transition hover:bg-indigo-500 flex items-center space-x-1"
                            >
                                <span>Preview CV</span>
                                <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                        </div>
                    )}

                    <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-2">Upload or Replace CV (PDF/DOC)</label>
                        <FileUpload
                            label="Upload Master CV / Resume"
                            onUpload={(url) => setCvUrl(url)}
                        />
                    </div>
                </div>
            </div>

            {/* Certificates & Qualifications Vault */}
            <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden shadow-sm">
                <div className="p-6 border-b border-slate-200 dark:border-slate-700 flex items-center space-x-3">
                    <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-900/40 text-amber-600 dark:text-amber-400">
                        <Award className="w-6 h-6" />
                    </div>
                    <div>
                        <h2 className="text-xl font-bold text-slate-900 dark:text-white">Certificates & Academic Vault</h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">Store diplomas, prerequisite certificates, and transcripts for course onboarding.</p>
                    </div>
                </div>

                <div className="p-6 space-y-6">
                    {/* Add Certificate Form */}
                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 space-y-4">
                        <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center">
                            <Plus className="w-4 h-4 mr-1.5 text-indigo-500" /> Add New Certificate or Credential
                        </h3>
                        {certError && (
                            <p className="text-xs font-semibold text-red-500 flex items-center gap-1.5">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                <span>{certError}</span>
                            </p>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">Document Title</label>
                                <input
                                    type="text"
                                    value={newCertTitle}
                                    onChange={e => setNewCertTitle(e.target.value)}
                                    placeholder="e.g. High School Diploma, Python Cert..."
                                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white outline-none"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">Category</label>
                                <select
                                    value={newCertCategory}
                                    onChange={e => setNewCertCategory(e.target.value as 'certificate' | 'transcript' | 'cv' | 'id_proof' | 'other')}
                                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white outline-none"
                                >
                                    <option value="certificate">Certificate / Diploma</option>
                                    <option value="transcript">Academic Transcript</option>
                                    <option value="cv">Specialised CV</option>
                                    <option value="id_proof">ID Proof</option>
                                    <option value="other">Other Prerequisite</option>
                                </select>
                            </div>
                        </div>

                        <div>
                            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">Upload File</label>
                            <FileUpload
                                label="Upload Certificate File"
                                onUpload={url => setNewCertUrl(url)}
                            />
                            {newCertUrl && (
                                <p className="text-xs text-emerald-500 font-medium mt-1.5 flex items-center">
                                    <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Document attached! Click "Save to Vault" below.
                                </p>
                            )}
                        </div>

                        <button
                            onClick={handleAddCertificate}
                            disabled={!newCertTitle.trim() || !newCertUrl}
                            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-lg text-xs font-bold transition flex items-center space-x-1.5 shadow-sm"
                        >
                            <Plus className="w-4 h-4" />
                            <span>Save Certificate to Vault</span>
                        </button>

                        {certAddedStatus && (
                            <p className="text-xs font-bold text-emerald-500 flex items-center animate-pulse">
                                <CheckCircle2 className="w-4 h-4 mr-1" /> Certificate added successfully!
                            </p>
                        )}
                    </div>

                    {/* Document List */}
                    <div className="space-y-3">
                        <h3 className="font-bold text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Your Saved Credentials ({userDocs.length})
                        </h3>

                        {userDocs.length === 0 ? (
                            <p className="text-xs text-slate-500 dark:text-slate-400 italic">No credentials uploaded yet.</p>
                        ) : (
                            <div className="space-y-2">
                                {userDocs.map((doc) => (
                                    <div key={doc.id} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-700/40 border border-slate-200 dark:border-slate-700 flex items-center justify-between">
                                        <div className="flex items-center space-x-3">
                                            <Award className="w-5 h-5 text-amber-500" />
                                            <div>
                                                <p className="text-sm font-bold text-slate-900 dark:text-white">{doc.title}</p>
                                                <p className="text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px]">
                                                    {doc.category} • Uploaded {doc.uploadedAt}
                                                </p>
                                            </div>
                                        </div>
                                        <div className="flex items-center space-x-2">
                                            <a
                                                href={doc.url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="px-3 py-1 bg-indigo-50 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 rounded-lg text-xs font-bold hover:bg-indigo-100 transition flex items-center space-x-1"
                                            >
                                                <span>View</span>
                                                <ExternalLink className="w-3 h-3" />
                                            </a>
                                            <button
                                                onClick={() => handleDeleteDoc(doc.id)}
                                                className="p-1.5 text-slate-400 hover:text-red-500 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 transition"
                                                title="Delete Document"
                                            >
                                                <Trash2 className="w-4 h-4" />
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Identity Document (KYC) Card */}
            <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden shadow-sm">
                <div className="p-6 border-b border-slate-200 dark:border-slate-700 flex items-center space-x-3">
                    <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400">
                        <ShieldCheck className="w-6 h-6" />
                    </div>
                    <div>
                        <h2 className="text-xl font-bold text-slate-900 dark:text-white">Identity Verification (KYC)</h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">Government ID verification for certified course qualifications.</p>
                    </div>
                </div>

                <div className="p-6 space-y-6">
                    {currentUser.kycVerified ? (
                        <div className="bg-emerald-500/10 border border-emerald-500/20 p-4 rounded-xl flex items-center">
                            <ShieldCheck className="w-6 h-6 text-emerald-400 mr-3" />
                            <div>
                                <h3 className="font-bold text-emerald-400 text-sm">Identity Verified</h3>
                                <p className="text-xs text-emerald-500/80">Your government-issued identity document is verified.</p>
                            </div>
                        </div>
                    ) : (
                        <div className="bg-amber-500/10 border border-amber-500/20 p-4 rounded-xl flex items-center">
                            <AlertTriangle className="w-6 h-6 text-amber-400 mr-3" />
                            <div>
                                <h3 className="font-bold text-amber-400 text-sm">Verification Pending</h3>
                                <p className="text-xs text-amber-500/80">Upload a valid government-issued ID (Passport, National ID, Driver's Licence) to verify your identity.</p>
                            </div>
                        </div>
                    )}

                    <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-2">Government ID Document</label>
                        <FileUpload label="Upload ID Document" onUpload={(url) => setUserKycDoc(url)} />
                        {userKycDoc && <div className="mt-2 text-xs text-emerald-400 font-medium flex items-center"><CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Government ID uploaded.</div>}
                    </div>
                </div>
            </div>

            {/* Instructor Payout Settlement Account */}
            {currentUser.role === 'instructor' && (
                <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-6 sm:p-8 shadow-sm">
                    <PaystackSubaccountOnboarding />
                </div>
            )}

            {/* Appearance (Light / Dark Mode) Card */}
            <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden shadow-sm">
                <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center space-x-3">
                        <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400">
                            {theme === 'dark' ? <Moon className="w-6 h-6" /> : <Sun className="w-6 h-6" />}
                        </div>
                        <div>
                            <h2 className="text-xl font-bold text-slate-900 dark:text-white">Appearance</h2>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                Choose between Light Mode and Dark Mode across Backpack.
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={toggleTheme}
                        className="px-4 py-2.5 bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-xl text-xs font-bold transition flex items-center space-x-2 shadow-2xs cursor-pointer self-start sm:self-auto"
                    >
                        {theme === 'dark' ? (
                            <>
                                <Sun className="w-4 h-4 text-amber-400" />
                                <span>Switch to Light Mode</span>
                            </>
                        ) : (
                            <>
                                <Moon className="w-4 h-4 text-slate-600" />
                                <span>Switch to Dark Mode</span>
                            </>
                        )}
                    </button>
                </div>
            </div>

            {/* Accessibility & Special Needs Accommodations Card */}
            <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden shadow-sm">
                <div className="p-6 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
                    <div className="flex items-center space-x-3">
                        <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400">
                            <Accessibility className="w-6 h-6" />
                        </div>
                        <div>
                            <h2 className="text-xl font-bold text-slate-900 dark:text-white">Accessibility & Special Needs</h2>
                            <p className="text-xs text-slate-500 dark:text-slate-400">Configure visual filters, dyslexia fonts, TTS reader, and health accommodations.</p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => openAccessibilityModal()}
                        className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold transition flex items-center space-x-1.5 shadow-sm"
                    >
                        <Accessibility className="w-4 h-4" />
                        <span>Open Accessibility Suite</span>
                    </button>
                </div>

                <div className="p-6">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="p-3 bg-slate-50 dark:bg-slate-700/40 rounded-xl border border-slate-200 dark:border-slate-700">
                            <span className="text-[10px] font-bold text-slate-400 uppercase block">Dyslexia Font</span>
                            <span className={`text-xs font-bold ${dyslexicFont ? 'text-emerald-500' : 'text-slate-600 dark:text-slate-300'}`}>
                                {dyslexicFont ? 'Enabled (OpenDyslexic)' : 'Default Font'}
                            </span>
                        </div>
                        <div className="p-3 bg-slate-50 dark:bg-slate-700/40 rounded-xl border border-slate-200 dark:border-slate-700">
                            <span className="text-[10px] font-bold text-slate-400 uppercase block">Eye-Strain Filter</span>
                            <span className={`text-xs font-bold capitalize ${colorFilter !== 'none' ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-600 dark:text-slate-300'}`}>
                                {colorFilter === 'none' ? 'None' : colorFilter.replace('_', ' ')}
                            </span>
                        </div>
                        <div className="p-3 bg-slate-50 dark:bg-slate-700/40 rounded-xl border border-slate-200 dark:border-slate-700">
                            <span className="text-[10px] font-bold text-slate-400 uppercase block">TTS Audio Reader</span>
                            <span className={`text-xs font-bold ${ttsEnabled ? 'text-emerald-500' : 'text-slate-600 dark:text-slate-300'}`}>
                                {ttsEnabled ? 'Active' : 'Off'}
                            </span>
                        </div>
                        <div className="p-3 bg-slate-50 dark:bg-slate-700/40 rounded-xl border border-slate-200 dark:border-slate-700">
                            <span className="text-[10px] font-bold text-slate-400 uppercase block">Exam Multiplier</span>
                            <span className={`text-xs font-bold ${examTimeMultiplier > 1.0 ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-600 dark:text-slate-300'}`}>
                                {examTimeMultiplier}x Time
                            </span>
                        </div>
                    </div>
                </div>
            </div>

            {/* Notification & Push Preferences Card */}
            <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden shadow-sm">
                <div className="p-6 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
                    <div className="flex items-center space-x-3">
                        <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400">
                            <Bell className="w-6 h-6" />
                        </div>
                        <div>
                            <h2 className="text-xl font-bold text-slate-900 dark:text-white">Push & Notification Preferences</h2>
                            <p className="text-xs text-slate-500 dark:text-slate-400">Desktop push notifications for live classes and assignment updates.</p>
                        </div>
                    </div>
                    <span className={`text-xs font-bold px-3 py-1 rounded-full uppercase tracking-wider ${
                        pushPermission === 'granted' 
                            ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20' 
                            : pushPermission === 'denied'
                            ? 'bg-red-500/10 text-red-400 border border-red-500/20'
                            : 'bg-amber-500/10 text-amber-500 border border-amber-500/20'
                    }`}>
                        Status: {pushPermission}
                    </span>
                </div>

                <div className="p-6 space-y-6">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-xl bg-slate-50 dark:bg-slate-700/50 border border-slate-200 dark:border-slate-700 gap-4">
                        <div className="space-y-1">
                            <div className="flex items-center space-x-2">
                                <Volume2 className="w-4 h-4 text-indigo-500" />
                                <h3 className="font-bold text-sm text-slate-900 dark:text-white">Browser Push Alerts</h3>
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                Receive instant desktop popups when live classes start or when your assignments are graded.
                            </p>
                        </div>
                        <div className="flex items-center space-x-3 whitespace-nowrap">
                            {pushPermission !== 'granted' ? (
                                <button
                                    onClick={handleEnablePush}
                                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold transition shadow-sm flex items-center space-x-2"
                                >
                                    <Bell className="w-4 h-4" />
                                    <span>Enable Push Notifications</span>
                                </button>
                            ) : (
                                <span className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 rounded-lg text-xs font-bold">
                                    <CheckCircle2 className="w-4 h-4" />
                                    <span>Push Alerts Enabled</span>
                                </span>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* Save All Changes Floating Bar */}
            <div className="pt-4 flex items-center justify-between border-t border-slate-200 dark:border-slate-700">
                <Link to="/profile" className="text-sm font-semibold text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400">
                    ← Back to Public Profile
                </Link>

                <button
                    onClick={handleSaveProfile}
                    disabled={loading}
                    className="px-8 py-3 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-xl font-bold text-sm transition flex items-center shadow-lg shadow-indigo-600/30"
                >
                    {loading ? (
                        <span>Saving Changes...</span>
                    ) : (
                        <>
                            <Save className="w-4 h-4 mr-2" />
                            <span>Save Profile & Settings</span>
                        </>
                    )}
                </button>
            </div>
            {/* About & App Version */}
            <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>About Backpack</span>
                <span className="font-medium text-slate-600 dark:text-slate-300">
                    Backpack · Version {APP_VERSION}
                </span>
            </div>
        </div>
    );
};
