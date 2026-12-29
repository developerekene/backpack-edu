import React, { useMemo, useState } from "react";
import { BarChart3, Plus, X } from "lucide-react";
import { PollFormat, PollResultVisibility } from "../../../types";
import { useAuth } from "../../../store/AuthContext";
import { usePollContext } from "../../../store/PollContext";
import {
  POLL_FORMAT_META,
  getDefaultOptionsForFormat,
  isPollClosed,
} from "../../../lib/pollStore";
import { PlatformPollCard } from "./PlatformPollCard";

interface LiveCallPollsDrawerProps {
  roomName: string;
  courseId?: string;
  eventId?: string;
  sessionTitle?: string;
  canManagePolls: boolean;
  onClose: () => void;
}

export const LiveCallPollsDrawer: React.FC<LiveCallPollsDrawerProps> = ({
  roomName,
  courseId,
  eventId,
  sessionTitle,
  canManagePolls,
  onClose,
}) => {
  const { currentUser } = useAuth();
  const { polls, createPoll, updatePoll } = usePollContext();

  const [showCreate, setShowCreate] = useState(false);
  const [question, setQuestion] = useState("");
  const [format, setFormat] = useState<PollFormat>("single_choice");
  const [options, setOptions] = useState<string[]>(["", ""]);
  const [isAnonymous, setIsAnonymous] = useState(true);
  const [resultVisibility, setResultVisibility] =
    useState<PollResultVisibility>("always");
  const [submitting, setSubmitting] = useState(false);
  const [attachPollId, setAttachPollId] = useState("");

  const roomPolls = useMemo(
    () =>
      polls.filter(
        (p) =>
          p.liveRoomName === roomName ||
          (eventId && p.eventId === eventId) ||
          (courseId && p.courseId === courseId && p.visibility === "course"),
      ),
    [polls, roomName, eventId, courseId],
  );

  const attachablePolls = useMemo(() => {
    if (!currentUser) return [];
    const existingIds = new Set(roomPolls.map((p) => p.id));
    return polls.filter(
      (p) =>
        !existingIds.has(p.id) &&
        !isPollClosed(p) &&
        (p.authorId === currentUser.id ||
          (p.visibility === "public" && p.approvalStatus === "approved")),
    );
  }, [polls, roomPolls, currentUser]);

  const handleFormatSwitch = (next: PollFormat) => {
    setFormat(next);
    if (next === "yes_no") {
      setOptions(["Yes", "No"]);
    } else if (next === "rating") {
      setOptions([
        "1 — Poor",
        "2 — Fair",
        "3 — Good",
        "4 — Very Good",
        "5 — Excellent",
      ]);
    } else if (format === "yes_no" || format === "rating") {
      setOptions(["", ""]);
    }
  };

  const handleCreateQuickPoll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !question.trim()) return;
    const cleanOpts =
      format === "rating" || format === "yes_no"
        ? getDefaultOptionsForFormat(format)
        : options
            .map((label, idx) => ({
              id: `opt_${Date.now().toString(36)}_${idx + 1}`,
              label: label.trim(),
              voteCount: 0,
            }))
            .filter((o) => o.label.length > 0);
    if (cleanOpts.length < 2) return;

    setSubmitting(true);
    try {
      await createPoll({
        postKind: "personal",
        question: question.trim(),
        format,
        options: cleanOpts,
        maxSelections:
          format === "multiple_choice" ? Math.min(3, cleanOpts.length) : undefined,
        category: "Events & Conferences",
        authorId: currentUser.id,
        authorName: currentUser.name,
        authorRole: currentUser.role,
        courseId,
        eventId,
        eventTitle: sessionTitle,
        liveRoomName: roomName,
        visibility: "live_room",
        resultVisibility,
        requireSignIn: false,
        isAnonymous,
        allowVoteChange: true,
      });
      setQuestion("");
      setFormat("single_choice");
      setOptions(["", ""]);
      setShowCreate(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleAttachExisting = async () => {
    if (!attachPollId) return;
    await updatePoll(attachPollId, { liveRoomName: roomName });
    setAttachPollId("");
  };

  return (
    <div className="absolute inset-y-0 right-0 w-96 max-w-[94vw] sm:max-w-[88vw] bg-slate-900/98 backdrop-blur-md border-l border-slate-800 shadow-2xl z-40 flex flex-col animate-in slide-in-from-right duration-200">
      <div className="p-3.5 border-b border-slate-800 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-[#04a4ec]" />
          <h4 className="text-xs font-bold text-white uppercase tracking-wider">
            Live Polls ({roomPolls.length})
          </h4>
        </div>
        <div className="flex items-center gap-1.5">
          {canManagePolls && (
            <button
              type="button"
              onClick={() => setShowCreate((v) => !v)}
              className="px-2.5 py-1 rounded-lg bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showCreate ? "Close Form" : "New Poll"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 text-slate-200 hover:text-white rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            aria-label="Close polls"
          >
            <X className="w-3.5 h-3.5" />
            <span>Close</span>
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-4">
        {canManagePolls && showCreate && (
          <form
            onSubmit={(e) => void handleCreateQuickPoll(e)}
            className="p-3.5 rounded-xl bg-slate-800/80 border border-slate-700 space-y-3 text-xs"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask attendees a live question..."
              className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white focus:outline-none focus:border-[#04a4ec]"
            />

            <div className="grid grid-cols-2 gap-1.5">
              {(Object.keys(POLL_FORMAT_META) as PollFormat[]).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => handleFormatSwitch(fmt)}
                  className={`px-2 py-1.5 rounded-md border text-[11px] font-semibold cursor-pointer ${
                    format === fmt
                      ? "border-[#04a4ec] bg-[#04a4ec]/15 text-[#04a4ec]"
                      : "border-slate-700 text-slate-300"
                  }`}
                >
                  {POLL_FORMAT_META[fmt].shortLabel}
                </button>
              ))}
            </div>

            {format !== "yes_no" && format !== "rating" && (
              <div className="space-y-1.5">
                {options.map((opt, idx) => (
                  <input
                    key={idx}
                    type="text"
                    value={opt}
                    onChange={(e) =>
                      setOptions((prev) =>
                        prev.map((o, i) => (i === idx ? e.target.value : o)),
                      )
                    }
                    placeholder={`Option ${idx + 1}`}
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white focus:outline-none focus:border-[#04a4ec]"
                  />
                ))}
                {options.length < 6 && (
                  <button
                    type="button"
                    onClick={() => setOptions((prev) => [...prev, ""])}
                    className="text-[11px] font-semibold text-[#04a4ec] hover:underline cursor-pointer"
                  >
                    + Add option
                  </button>
                )}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isAnonymous}
                  onChange={(e) => setIsAnonymous(e.target.checked)}
                  className="accent-[#04a4ec]"
                />
                <span>Anonymous</span>
              </label>

              <select
                value={resultVisibility}
                onChange={(e) =>
                  setResultVisibility(e.target.value as PollResultVisibility)
                }
                className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-[11px] text-slate-200"
              >
                <option value="always">Live results</option>
                <option value="after_vote">After voting</option>
                <option value="after_close">After close</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={submitting || !question.trim()}
              className="w-full py-2 rounded-lg bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white font-semibold cursor-pointer"
            >
              {submitting ? "Launching..." : "Launch Live Poll"}
            </button>

            {attachablePolls.length > 0 && (
              <div className="pt-2.5 border-t border-slate-700 space-y-1.5">
                <span className="block text-[11px] text-slate-400">
                  Or push an existing Backpack poll to this room:
                </span>
                <div className="flex gap-1.5">
                  <select
                    value={attachPollId}
                    onChange={(e) => setAttachPollId(e.target.value)}
                    className="flex-1 min-w-0 px-2 py-1.5 rounded bg-slate-900 border border-slate-700 text-[11px] text-slate-200"
                  >
                    <option value="">Choose a poll...</option>
                    {attachablePolls.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.question.slice(0, 60)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!attachPollId}
                    onClick={() => void handleAttachExisting()}
                    className="px-2.5 py-1.5 rounded bg-slate-700 hover:bg-slate-600 disabled:opacity-40 text-white font-semibold cursor-pointer shrink-0"
                  >
                    Push
                  </button>
                </div>
              </div>
            )}
          </form>
        )}

        {roomPolls.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400 space-y-2">
            <BarChart3 className="w-7 h-7 mx-auto text-slate-600" />
            <p className="font-semibold text-slate-200">No live polls yet</p>
            <p>
              {canManagePolls
                ? "Launch a live poll above to engage participants in real time."
                : "When the host launches a poll, it will appear here automatically."}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {roomPolls.map((poll) => (
              <PlatformPollCard key={poll.id} poll={poll} mode="embedded" />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
