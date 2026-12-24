import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAppContext } from '../../store/AppContext';
import { useAuth } from '../../store/AuthContext';
import { ScheduleEvent } from '../../types';
import { Calendar, Video, Plus, Trash2, PhoneOff, Clock } from 'lucide-react';
import { ProctoringSession } from './ProctoringSession';
import { useActiveLiveCall } from '../../store/ActiveLiveCallContext';
import { CustomAlert } from './CustomAlert';
import {
    getLiveClassRoomName,
    createLiveKitMeetingUrl,
    getLiveKitDirectUrl,
    endLiveClassSessionApi,
    isEventLiveActive,
    evaluateScheduleSlotWindow,
    parseScheduleSlotStartMs,
    getScheduleSlotEndMs,
    normalizeLiveRoomName,
} from '../../lib/liveClass';
import {
    parseLocalDateYmd,
    formatTime12OrFallback,
    formatDurationHoursMinutes,
    computeEndTime24FromDuration,
    computeDurationMinutesFromTimes,
    splitDurationHoursMinutes,
} from '../../lib/eventSchedule';
import { endWebRtcClassroom, markWebRtcRoomActive } from '../../lib/webrtcSignaling';
import { dispatchFeedbackPrompt } from '../../lib/testimonials';

export const CourseSchedule = ({
    courseId,
    isStudent,
    onJoinLiveCall,
    onStartLiveCall,
}: {
    courseId: string;
    isStudent: boolean;
    onJoinLiveCall?: (roomName: string) => void;
    onStartLiveCall?: (roomName: string) => void;
}) => {
    const { scheduleEvents, courses, addScheduleEvent, updateScheduleEvent, deleteScheduleEvent, endLiveClassSession, organizations } = useAppContext();
    const { currentUser } = useAuth();
    const location = useLocation();
    const { startOrSyncCall, endActiveCall, setManualPiP } = useActiveLiveCall();
    const currentCourse = courses.find(c => c.id === courseId);
    const courseEvents = scheduleEvents
        .filter(e => e.courseId === courseId && !e.id.startsWith('live_'))
        .sort((a, b) => {
            const aMs = parseScheduleSlotStartMs(a.date, a.time) ?? (parseLocalDateYmd(a.date)?.getTime() ?? 0);
            const bMs = parseScheduleSlotStartMs(b.date, b.time) ?? (parseLocalDateYmd(b.date)?.getTime() ?? 0);
            return aMs - bMs;
        });

    const myOrg = organizations.find(o => o.ownerId === currentUser?.id || o.id === currentUser?.id);

    const getEventRoomName = (evt: Partial<ScheduleEvent>) => {
        return getLiveClassRoomName(evt, courseId);
    };

    const participantDisplayName = currentUser?.role === 'organization'
        ? (myOrg?.name || currentUser?.name || "Organisation")
        : (currentUser?.name || "Participant");

    const [title, setTitle] = useState("");
    const [pendingEndCallEvent, setPendingEndCallEvent] = useState<ScheduleEvent | null>(null);
    const [date, setDate] = useState("");
    const [time, setTime] = useState("");
    const [endTime, setEndTime] = useState("");
    const [durationHours, setDurationHours] = useState(1);
    const [durationMinutes, setDurationMinutes] = useState(0);
    const [type, setType] = useState<'lecture' | 'meeting' | 'exam'>('lecture');
    const [scheduleFormError, setScheduleFormError] = useState<string | null>(null);
    const [isSubmittingSchedule, setIsSubmittingSchedule] = useState(false);

    const handleStartTimeChange = (nextStart: string) => {
        setTime(nextStart);
        setScheduleFormError(null);
        const totalMins = Math.max(0, Number(durationHours) || 0) * 60 + Math.max(0, Number(durationMinutes) || 0);
        if (nextStart && totalMins > 0) {
            const computed = computeEndTime24FromDuration(nextStart, totalMins);
            if (computed) setEndTime(computed.endTime24);
        }
    };

    const handleEndTimeChange = (nextEnd: string) => {
        setEndTime(nextEnd);
        setScheduleFormError(null);
        if (time && nextEnd) {
            const diff = computeDurationMinutesFromTimes(time, nextEnd);
            if (diff && diff > 0) {
                const split = splitDurationHoursMinutes(diff);
                setDurationHours(split.hours);
                setDurationMinutes(split.minutes);
            }
        }
    };

    const handleDurationChange = (nextHoursRaw: number, nextMinutesRaw: number) => {
        const clampedHours = Math.max(0, Math.min(23, Math.floor(Number.isFinite(nextHoursRaw) ? nextHoursRaw : 0)));
        const clampedMins = Math.max(0, Math.min(59, Math.floor(Number.isFinite(nextMinutesRaw) ? nextMinutesRaw : 0)));
        setDurationHours(clampedHours);
        setDurationMinutes(clampedMins);
        setScheduleFormError(null);
        const totalMins = clampedHours * 60 + clampedMins;
        if (time && totalMins > 0) {
            const computed = computeEndTime24FromDuration(time, totalMins);
            if (computed) setEndTime(computed.endTime24);
        }
    };

    // Tick every 20 seconds so timetable start windows open and close accurately in real time
    const [currentTime, setCurrentTime] = useState(() => Date.now());
    useEffect(() => {
        const timer = window.setInterval(() => setCurrentTime(Date.now()), 20_000);
        return () => window.clearInterval(timer);
    }, []);

    // Track which event has active proctoring
    const [activeProctoringId, setActiveProctoringId] = useState<string | null>(null);

    // Track active embedded video call room
    const [activeLiveKitRoom, setActiveLiveKitRoom] = useState<string | null>(null);

    useEffect(() => {
        if (onStartLiveCall || onJoinLiveCall || !activeLiveKitRoom) return;
        const matchedEvt = courseEvents.find((e) => getLiveClassRoomName(e, courseId) === activeLiveKitRoom);
        const canonicalRoom = normalizeLiveRoomName(activeLiveKitRoom, courseId);
        startOrSyncCall(
            {
                canonicalRoomName: canonicalRoom,
                roomName: activeLiveKitRoom,
                originPath: location.pathname,
                returnUrl: `${location.pathname}${location.search || ''}`,
                participantName: participantDisplayName,
                participantEmail: currentUser?.email,
                participantUserId: currentUser?.id,
                userRole: currentUser?.role,
                isHost: !isStudent,
                courseId,
                courseTitle: currentCourse?.title || matchedEvt?.title,
                scheduledEndAtMs: matchedEvt ? (getScheduleSlotEndMs(matchedEvt) ?? undefined) : undefined,
            },
            {
                onLeaveOnly: () => {
                    setActiveLiveKitRoom(null);
                    endActiveCall();
                },
                onClose: () => {
                    setActiveLiveKitRoom(null);
                    endActiveCall();
                },
            },
        );
    }, [
        onStartLiveCall,
        onJoinLiveCall,
        activeLiveKitRoom,
        courseEvents,
        courseId,
        location.pathname,
        location.search,
        participantDisplayName,
        currentUser?.email,
        currentUser?.id,
        currentUser?.role,
        isStudent,
        currentCourse?.title,
        startOrSyncCall,
        endActiveCall,
    ]);

    const handleCreateEvent = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isSubmittingSchedule) return;

        const computedFromDuration = Math.max(0, Number(durationHours) || 0) * 60 + Math.max(0, Number(durationMinutes) || 0);
        const computedFromTimes = time && endTime ? computeDurationMinutesFromTimes(time, endTime) : null;
        const resolvedDurationMins = computedFromDuration > 0 ? computedFromDuration : (computedFromTimes || 0);

        if (resolvedDurationMins < 5) {
            setScheduleFormError("Please set a valid duration of at least 5 minutes (or an end time after the start time).");
            return;
        }
        if (time && endTime && !computedFromTimes) {
            setScheduleFormError("End time must be after start time.");
            return;
        }

        const resolvedEndTime =
            endTime ||
            computeEndTime24FromDuration(time, resolvedDurationMins)?.endTime24 ||
            undefined;

        setScheduleFormError(null);
        setIsSubmittingSchedule(true);
        try {
            const newEventId = `evt_${Math.random().toString(36).substring(2, 11)}_${Date.now().toString(36)}`;
            const roomName = getLiveClassRoomName({ id: newEventId, courseId }, courseId);
            const internalRoomUrl = getLiveKitDirectUrl(roomName);
            const nowMs = Date.now();
            const newEvent: ScheduleEvent = {
                id: newEventId,
                courseId,
                title: title.trim(),
                date,
                time,
                endTime: resolvedEndTime,
                durationMins: resolvedDurationMins,
                type,
                meetingUrl: internalRoomUrl,
                isActive: false,
                createdAt: nowMs,
                updatedAt: nowMs,
            };
            await addScheduleEvent(newEvent);
            setTitle("");
            setDate("");
            setTime("");
            setEndTime("");
            setDurationHours(1);
            setDurationMinutes(0);
        } finally {
            setIsSubmittingSchedule(false);
        }
    };

    return (
        <div className="space-y-8">
            {!isStudent && (
                <form onSubmit={handleCreateEvent} className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-6 rounded-2xl">
                    <div className="mb-4">
                        <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center">
                            <Calendar className="w-5 h-5 mr-2 text-indigo-400" /> Schedule Class Event
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                            Live classes can only be started from a scheduled timetable slot at its set date and time.
                        </p>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-4">
                        <div>
                            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">Title</label>
                            <input required type="text" value={title} onChange={e => setTitle(e.target.value)} className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 text-slate-900 dark:text-white focus:ring-1 focus:ring-indigo-500 outline-none" placeholder="e.g. Week 1 Lecture" />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">Date</label>
                            <input required type="date" value={date} onChange={e => setDate(e.target.value)} className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 text-slate-900 dark:text-white focus:ring-1 focus:ring-indigo-500 outline-none" />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">Start Time</label>
                            <input required type="time" value={time} onChange={e => handleStartTimeChange(e.target.value)} className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 text-slate-900 dark:text-white focus:ring-1 focus:ring-indigo-500 outline-none" />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">End Time</label>
                            <input required type="time" value={endTime} onChange={e => handleEndTimeChange(e.target.value)} className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 text-slate-900 dark:text-white focus:ring-1 focus:ring-indigo-500 outline-none" />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">Duration (Hours &amp; Minutes)</label>
                            <div className="grid grid-cols-2 gap-2">
                                <div className="relative">
                                    <input
                                        type="number"
                                        min={0}
                                        max={23}
                                        value={durationHours}
                                        onChange={e => handleDurationChange(Number(e.target.value), durationMinutes)}
                                        aria-label="Duration hours"
                                        className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 pr-9 text-slate-900 dark:text-white focus:ring-1 focus:ring-indigo-500 outline-none"
                                    />
                                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400 pointer-events-none">hr</span>
                                </div>
                                <div className="relative">
                                    <input
                                        type="number"
                                        min={0}
                                        max={59}
                                        value={durationMinutes}
                                        onChange={e => handleDurationChange(durationHours, Number(e.target.value))}
                                        aria-label="Duration minutes"
                                        className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 pr-10 text-slate-900 dark:text-white focus:ring-1 focus:ring-indigo-500 outline-none"
                                    />
                                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400 pointer-events-none">min</span>
                                </div>
                            </div>
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">Type</label>
                            <select value={type} onChange={e => setType(e.target.value as 'lecture' | 'meeting' | 'exam')} className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 text-slate-900 dark:text-white focus:ring-1 focus:ring-indigo-500 outline-none">
                                <option value="lecture">Lecture</option>
                                <option value="meeting">Meeting</option>
                                <option value="exam">Exam</option>
                            </select>
                        </div>
                    </div>
                    {scheduleFormError && (
                        <p className="mb-3 text-xs font-semibold text-red-500">{scheduleFormError}</p>
                    )}
                    <button
                        type="submit"
                        disabled={isSubmittingSchedule}
                        className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-lg font-bold transition w-full sm:w-auto flex items-center justify-center shadow-sm cursor-pointer"
                    >
                        <Plus className="w-4 h-4 mr-2" />
                        <span>{isSubmittingSchedule ? "Scheduling..." : "Add to Timetable"}</span>
                    </button>
                </form>
            )}

            <div>
                <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-6">Class Timetable</h3>
                {courseEvents.length === 0 ? (
                    <div className="text-center py-10 bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">No events scheduled.</div>
                ) : (
                    <div className="space-y-4">
                        {courseEvents.map(evt => {
                            const slotWindow = evaluateScheduleSlotWindow(evt, currentTime);
                            const isPast = slotWindow.status === "ended";
                            const slotLiveActive = !isPast && isEventLiveActive(evt);
                            const derivedEndTime =
                                evt.endTime ||
                                computeEndTime24FromDuration(evt.time, evt.durationMins)?.endTime24 ||
                                "";
                            const startDisplay = formatTime12OrFallback(evt.time) || evt.time;
                            const endDisplay = derivedEndTime ? formatTime12OrFallback(derivedEndTime) : "";
                            const durationDisplay = formatDurationHoursMinutes(evt.durationMins) || `${evt.durationMins || 60}m`;
                            return (
                                <div key={evt.id} className={`flex flex-col sm:flex-row p-5 rounded-xl border ${isPast ? 'bg-slate-50 dark:bg-slate-900/30 border-slate-200 dark:border-slate-800 opacity-70' : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700'}`}>
                                    <div className="flex-shrink-0 sm:w-36 mb-3 sm:mb-0 text-center sm:text-left">
                                        <div className="text-sm font-bold text-indigo-400 uppercase tracking-wider">{(parseLocalDateYmd(evt.date) || new Date(evt.date)).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</div>
                                        <div className="text-slate-900 dark:text-white font-medium text-xs sm:text-sm">
                                            {endDisplay ? `${startDisplay} – ${endDisplay}` : startDisplay}
                                        </div>
                                        <div className="text-xs text-slate-500">{durationDisplay}</div>
                                    </div>
                                    <div className="flex-grow pl-0 sm:pl-6 sm:border-l border-slate-200 dark:border-slate-700 flex flex-col justify-between">
                                        <div>
                                            <div className="flex items-center justify-between">
                                                <div className="flex items-center space-x-2">
                                                    <h4 className="font-bold text-lg text-slate-900 dark:text-white">{evt.title}</h4>
                                                    <span className="px-2 py-0.5 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] uppercase font-bold rounded-full border border-slate-200 dark:border-slate-700">{evt.type}</span>
                                                </div>
                                                {!isStudent && (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            deleteScheduleEvent(evt.id);
                                                        }}
                                                        title="Delete event"
                                                        className="text-slate-400 hover:text-red-500 p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 transition cursor-pointer"
                                                    >
                                                        <Trash2 className="w-4 h-4" />
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                        <div className="mt-3 flex flex-col gap-3">
                                            <div className="flex flex-wrap items-center gap-2">
                                                {slotLiveActive && (
                                                    <span className="inline-flex items-center px-3.5 py-1.5 bg-emerald-500/10 text-emerald-500 dark:text-emerald-400 border border-emerald-500/20 rounded-lg text-xs font-bold">
                                                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse mr-2" /> Live Call Active
                                                    </span>
                                                )}

                                                {!slotLiveActive ? (
                                                    !isStudent ? (
                                                        slotWindow.canStart ? (
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    const room = getEventRoomName(evt);
                                                                    if (typeof window !== 'undefined' && courseId) {
                                                                        try {
                                                                            localStorage.removeItem(`bp_course_live_ended_${courseId}`);
                                                                        } catch {
                                                                            /* ignore */
                                                                        }
                                                                    }
                                                                    markWebRtcRoomActive(room, { courseId, isHost: true, role: 'host' }).catch(() => {});
                                                                    if (onStartLiveCall) {
                                                                        onStartLiveCall(room);
                                                                    } else {
                                                                        setActiveLiveKitRoom(room);
                                                                    }
                                                                    const meetingUrl = evt.meetingUrl || getLiveKitDirectUrl(room);
                                                                    updateScheduleEvent(evt.id, { isActive: true, endedAt: undefined, updatedAt: Date.now(), meetingUrl }).catch(() => {});
                                                                    createLiveKitMeetingUrl({
                                                                        roomName: room,
                                                                        courseId,
                                                                        role: 'instructor',
                                                                        forceSync: true,
                                                                    }).catch(() => {});
                                                                }}
                                                                className="inline-flex items-center px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-sm font-bold transition shadow-sm cursor-pointer"
                                                            >
                                                                <Video className="w-4 h-4 mr-2" /> Start Live Class
                                                            </button>
                                                        ) : (
                                                            <span
                                                                title={slotWindow.message}
                                                                className="inline-flex items-center px-3.5 py-2 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold cursor-not-allowed"
                                                            >
                                                                <Clock className="w-3.5 h-3.5 mr-1.5 opacity-70" />
                                                                {slotWindow.message}
                                                            </span>
                                                        )
                                                    ) : (
                                                        <span className="inline-flex items-center px-3 py-1.5 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 rounded-lg text-xs font-medium">
                                                            <Video className="w-3.5 h-3.5 mr-1.5 opacity-60" /> {isPast ? "Session ended" : "Waiting for instructor to start call"}
                                                        </span>
                                                    )
                                                ) : (
                                                    <>
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                const room = getEventRoomName(evt);
                                                                if (onJoinLiveCall) {
                                                                    onJoinLiveCall(room);
                                                                } else {
                                                                    setActiveLiveKitRoom(room);
                                                                }
                                                            }}
                                                            className={`inline-flex items-center px-4 py-2 rounded-lg text-sm font-bold transition shadow-sm cursor-pointer ${
                                                                activeLiveKitRoom === getEventRoomName(evt)
                                                                    ? 'bg-emerald-700 text-white'
                                                                    : 'bg-emerald-600 text-white hover:bg-emerald-500'
                                                            }`}
                                                        >
                                                            <Video className="w-4 h-4 mr-2" /> Join Video Call
                                                        </button>

                                                            {!isStudent && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setPendingEndCallEvent(evt)}
                                                                    className="inline-flex items-center px-3 py-2 bg-red-600/20 text-red-400 hover:bg-red-600 hover:text-white rounded-lg text-xs font-bold transition border border-red-500/30 cursor-pointer"
                                                                    title="End this live call for everyone"
                                                                >
                                                                    <PhoneOff className="w-3.5 h-3.5 mr-1" /> End Call
                                                                </button>
                                                            )}

                                                            {isStudent && evt.type === 'exam' && activeProctoringId !== evt.id && (
                                                                <button 
                                                                    onClick={() => setActiveProctoringId(evt.id)}
                                                                    className="inline-flex items-center px-3 py-2 bg-amber-600/20 text-amber-300 hover:bg-amber-600 hover:text-white rounded-lg text-xs font-bold transition border border-amber-500/30"
                                                                >
                                                                    Monitored Exam Mode
                                                                </button>
                                                            )}
                                                        </>
                                                    )}
                                                </div>
                                                
                                                {!onStartLiveCall && !onJoinLiveCall && activeLiveKitRoom === getEventRoomName(evt) && (
                                                    <div className="mt-4 rounded-xl border border-emerald-500/30 bg-slate-900 text-white p-3.5 flex items-center justify-between gap-3">
                                                        <div className="flex items-center gap-2 min-w-0">
                                                            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                                                            <span className="text-xs font-bold truncate">
                                                                Live class connected in Picture-in-Picture
                                                            </span>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            onClick={() => setManualPiP(false)}
                                                            className="px-3 py-1.5 rounded-lg bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold shrink-0 cursor-pointer"
                                                        >
                                                            Expand Call
                                                        </button>
                                                    </div>
                                                )}
                                                {activeProctoringId === evt.id && (
                                                    <div className="mt-2">
                                                        <ProctoringSession assessmentTitle={evt.title} onComplete={() => setActiveProctoringId(null)} />
                                                    </div>
                                                )}
                                            </div>
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                )}
            </div>

            <CustomAlert
                isOpen={Boolean(pendingEndCallEvent)}
                title="End Live Call for Everyone?"
                message={`Are you sure you want to end "${pendingEndCallEvent?.title || 'this live class'}" for all participants? Everyone currently in the room will be disconnected immediately.`}
                confirmText="End Call for All"
                cancelText="Cancel"
                type="warning"
                onConfirm={async () => {
                    const evtToEnd = pendingEndCallEvent;
                    setPendingEndCallEvent(null);
                    if (!evtToEnd) return;
                    const room = getEventRoomName(evtToEnd);
                    await endWebRtcClassroom(room, currentUser?.id || 'instructor').catch(() => {});
                    await endLiveClassSessionApi(room, courseId).catch(() => {});
                    if (endLiveClassSession) {
                        await endLiveClassSession(courseId, evtToEnd.id).catch(() => {});
                    } else {
                        const now = Date.now();
                        await updateScheduleEvent(evtToEnd.id, { isActive: false, endedAt: now, updatedAt: now }).catch(() => {});
                    }
                    setActiveLiveKitRoom(null);
                    endActiveCall();
                    dispatchFeedbackPrompt({
                        kind: 'platform_testimonial',
                        context: 'class_ended',
                        sessionTitle: evtToEnd.title || courses.find((c) => c.id === courseId)?.title,
                    });
                }}
                onCancel={() => setPendingEndCallEvent(null)}
            />
        </div>
    );
}
