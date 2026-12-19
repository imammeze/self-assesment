"use client";

import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type FormEvent,
  type MouseEvent,
} from "react";
import {
  ASSESSMENT_STATUS_LABELS,
  FINDING_STATUS_LABELS,
  ORG_UNIT_TYPE_LABELS,
  REVIEW_DECISION_LABELS,
  SCORE_SOURCE_LABELS,
  type FindingStatusKey,
  type ReviewDecisionKey,
} from "@/lib/labels";
import {
  formatBytes,
  formatDateInput,
  formatDateWib,
  formatScore,
  formatTimeWib,
} from "@/lib/format";
import {
  completeAssessmentReviewAction,
  requestAssessmentRevisionAction,
  reviewAnswerAction,
  saveAnswerAction,
  submitAssessmentAction,
} from "@/modules/assessments/actions";
import { sortAssessmentQuestions } from "@/modules/assessments/clause-sort";
import {
  evaluateAuditeeQuestionCompletion,
  requiresSelfMitigationPlan,
} from "@/modules/assessments/completion";
import type {
  AssessmentDetailView,
  SerializedEvidence,
  SerializedQuestion,
} from "@/modules/assessments/queries";
import {
  addAnswerLinkEvidenceAction,
  checkEvidenceHashAction,
  deleteEvidenceAction,
  finalizePresignedEvidenceAction,
  rejectEvidenceAction,
  requestEvidenceUploadUrlAction,
  uploadAnswerEvidenceAction,
} from "@/modules/evidence/actions";
import { uploadEvidenceWithDedup } from "@/modules/evidence/client-compress";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { DocumentHeaderBlock } from "@/components/ui/DocumentHeaderBlock";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { FindingStatusMark, NeutralMark } from "@/components/ui/StatusMark";
import {
  AlertIcon,
  CheckIcon,
  DownloadIcon,
  FileIcon,
  LinkIcon,
  LockIcon,
  MenuIcon,
} from "@/components/ui/icons";

export interface FindingCriterionRef {
  code: FindingStatusKey;
  label: string;
  point: number;
  definition: string;
  requiredAction: string;
  requiresNca: boolean;
  requiresReAudit: boolean;
}

function getQuestionCompletionLabel(q: SerializedQuestion): {
  label: string;
  complete: boolean;
} {
  const ans = q.answer;
  const validEv = ans?.evidences.filter((e) => !e.isRejected).length ?? 0;
  const res = evaluateAuditeeQuestionCompletion({
    isNa: ans?.isNa ?? false,
    naReason: ans?.naReason ?? null,
    allowNa: q.allowNa,
    selfOptionId: ans?.selfOptionId ?? null,
    selfFindingStatusCode: ans?.selfFindingStatusCode ?? null,
    selfMitigationPlan: ans?.selfMitigationPlan ?? null,
    selfNcaDate: ans?.selfNcaDate ?? null,
    selfDueDate: ans?.selfDueDate ?? null,
    activeEvidenceCount: validEv,
  });
  return { label: res.label, complete: res.complete };
}

function extractHost(url: string | null): string {
  if (!url) return "";
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

export function AssessmentWorkpaper({
  detail,
  findingCriteria,
  maxEvidenceFileSizeMb,
}: {
  detail: AssessmentDetailView;
  findingCriteria: FindingCriterionRef[];
  maxEvidenceFileSizeMb: number;
}) {
  const router = useRouter();
  const [navOpenMobile, setNavOpenMobile] = useState(false);
  const [criteriaDialogOpen, setCriteriaDialogOpen] = useState(false);
  const [banner, setBanner] = useState<{
    tone: "ok" | "err";
    text: string;
    missingClauses?: string[];
  } | null>(null);
  const [isSubmitting, startSubmit] = useTransition();

  const isAuditeeEditable = detail.access.canAnswer;
  const isAuditorReviewing = detail.access.canReview;

  // Kelompokkan pertanyaan per kategori dengan urutan klausul sesuai nomornya (Daftar Klausul & isi selaras)
  const orderedQuestions = useMemo(
    () => sortAssessmentQuestions(detail.questions),
    [detail.questions]
  );
  const [activeQuestionId, setActiveQuestionId] = useState<string | null>(
    orderedQuestions[0]?.id ?? null
  );
  const [highlightedQuestionId, setHighlightedQuestionId] = useState<string | null>(
    null
  );
  const navLinkRefs = useRef<Map<string, HTMLAnchorElement>>(new Map());
  const highlightTimerRef = useRef<number | null>(null);
  const scrollLockTimerRef = useRef<number | null>(null);
  const isProgrammaticScrollRef = useRef<boolean>(false);

  useEffect(() => {
    function syncFromHash() {
      const hash = window.location.hash;
      if (!hash.startsWith("#q-")) return;
      const targetId = hash.slice(3);
      if (orderedQuestions.some((q) => q.id === targetId)) {
        setActiveQuestionId(targetId);
      }
    }

    const rafId = window.requestAnimationFrame(syncFromHash);
    window.addEventListener("hashchange", syncFromHash);

    const articles = Array.from(
      document.querySelectorAll<HTMLElement>('article[id^="q-"]')
    );
    if (articles.length === 0 || typeof IntersectionObserver === "undefined") {
      return () => {
        window.cancelAnimationFrame(rafId);
        window.removeEventListener("hashchange", syncFromHash);
      };
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (isProgrammaticScrollRef.current) {
          return;
        }
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        const topEntry = visible[0];
        if (topEntry) {
          setActiveQuestionId(topEntry.target.id.slice(2));
        }
      },
      {
        rootMargin: "-96px 0px -60% 0px",
        threshold: 0,
      }
    );

    for (const el of articles) {
      observer.observe(el);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("hashchange", syncFromHash);
      observer.disconnect();
    };
  }, [orderedQuestions]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      if (scrollLockTimerRef.current !== null) {
        window.clearTimeout(scrollLockTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!activeQuestionId) return;
    const activeLink = navLinkRefs.current.get(activeQuestionId);
    activeLink?.scrollIntoView({ block: "nearest", behavior: "auto" });
  }, [activeQuestionId]);

  function scrollToQuestion(questionId: string) {
    setNavOpenMobile(false);
    setActiveQuestionId(questionId);
    setHighlightedQuestionId(questionId);

    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedQuestionId((prev) => (prev === questionId ? null : prev));
    }, 1400);

    isProgrammaticScrollRef.current = true;
    if (scrollLockTimerRef.current !== null) {
      window.clearTimeout(scrollLockTimerRef.current);
    }
    scrollLockTimerRef.current = window.setTimeout(() => {
      isProgrammaticScrollRef.current = false;
    }, 750);

    const target = document.getElementById(`q-${questionId}`);
    if (target) {
      const prefersReducedMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
      ).matches;
      target.scrollIntoView({
        behavior: prefersReducedMotion ? "auto" : "smooth",
        block: "start",
      });
    }
    window.history.replaceState(null, "", `#q-${questionId}`);
  }

  function handleSelectClause(
    event: MouseEvent<HTMLAnchorElement>,
    questionId: string
  ) {
    event.preventDefault();
    scrollToQuestion(questionId);
  }
  const groupedCategories: Array<{
    categoryCode: string;
    categoryName: string;
    questions: SerializedQuestion[];
  }> = [];

  for (const q of orderedQuestions) {
    const existing = groupedCategories.find(
      (g) => g.categoryCode === q.categoryCode
    );
    if (existing) {
      existing.questions.push(q);
    } else {
      groupedCategories.push({
        categoryCode: q.categoryCode,
        categoryName: q.categoryName,
        questions: [q],
      });
    }
  }

  const totalQuestions = detail.questions.length;
  const completedCount = detail.questions.filter(
    (q) => getQuestionCompletionLabel(q).complete
  ).length;
  const reviewedCount = detail.questions.filter(
    (q) => q.answer?.reviewDecision != null
  ).length;

  function handleSubmitToAuditor() {
    setBanner(null);
    startSubmit(async () => {
      const res = await submitAssessmentAction({ assessmentId: detail.id });
      if (!res.ok) {
        const missing =
          "missingClauses" in res ? res.missingClauses : undefined;
        setBanner({ tone: "err", text: res.error, missingClauses: missing });

        const firstIncomplete = orderedQuestions.find(
          (q) => !getQuestionCompletionLabel(q).complete
        );

        toast.custom(
          (t) => (
            <div
              role="alert"
              className="w-full max-w-md rounded-panel border border-danger bg-surface p-4 shadow-lg"
            >
              <div className="flex items-start gap-3">
                <span className="mt-0.5 shrink-0 text-danger">
                  <AlertIcon size={18} />
                </span>
                <div className="min-w-0 flex-1 space-y-2">
                  <p className="text-[14px] font-semibold text-ink">
                    Belum dapat dikirim ke auditor
                  </p>
                  <p className="text-[13px] leading-snug text-ink-soft">
                    {missing && missing.length > 0
                      ? `Masih ada ${missing.length} butir yang belum lengkap (seperti ${missing.slice(0, 3).join(", ")}${missing.length > 3 ? ", dan lainnya" : ""}). Lengkapi jawaban, status temuan awal, data tindak lanjut (bila Minor N/C ke atas), dan minimal 1 evidence sebelum mengirim.`
                      : res.error}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {firstIncomplete ? (
                      <button
                        type="button"
                        onClick={() => {
                          toast.dismiss(t.id);
                          scrollToQuestion(firstIncomplete.id);
                        }}
                        className="inline-flex items-center rounded-button bg-navy-deep px-3.5 py-1.5 text-[12px] font-semibold text-white hover:bg-accent cursor-pointer"
                      >
                        Buka butir belum lengkap
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => toast.dismiss(t.id)}
                      className="inline-flex items-center rounded-button border border-line bg-surface px-3.5 py-1.5 text-[12px] font-semibold text-ink hover:bg-paper hover:border-line-strong cursor-pointer"
                    >
                      Tutup
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ),
          {
            id: "assessment-submit-validation",
            duration: 8000,
          }
        );
        return;
      }

      toast.dismiss("assessment-submit-validation");
      toast.success(
        "Assessment berhasil dikirim ke auditor. Jawaban dan evidence kini terkunci."
      );
      router.push(`/dashboard?sessionId=${encodeURIComponent(detail.id)}`);
      router.refresh();
    });
  }

  function handleRequestRevision() {
    setBanner(null);
    startSubmit(async () => {
      const res = await requestAssessmentRevisionAction({
        assessmentId: detail.id,
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: res.error });
        toast.error(res.error);
        return;
      }
      toast.success("Assessment dikembalikan ke Auditee dengan status Perlu Revisi.");
      setBanner({
        tone: "ok",
        text: "Assessment dikembalikan ke Auditee dengan status Perlu Revisi.",
      });
      router.refresh();
    });
  }

  function handleCompleteReview() {
    setBanner(null);
    startSubmit(async () => {
      const res = await completeAssessmentReviewAction({
        assessmentId: detail.id,
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: res.error });
        toast.error(res.error);
        return;
      }
      toast.success("Tinjauan selesai. Nilai tervalidasi auditor menjadi skor resmi.");
      setBanner({
        tone: "ok",
        text: "Tinjauan selesai. Nilai tervalidasi auditor kini menjadi skor resmi assessment.",
      });
      router.refresh();
    });
  }

  const auditorNames =
    detail.auditors.length > 0
      ? detail.auditors.map((a) => a.name).join(", ")
      : "Belum ditetapkan";

  return (
    <div className="w-full space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[13px] font-semibold text-ink-soft">
            {detail.period.name} / {detail.standard.code} ({detail.standard.version})
          </p>
          <h1 className="mt-0.5 font-serif text-[26px] font-semibold text-ink">
            {detail.department.code}: {detail.department.name}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {detail.period.status === "CLOSED" ? (
            <NeutralMark>Periode Ditutup</NeutralMark>
          ) : null}
          <NeutralMark emphasized={detail.status === "COMPLETED"}>
            {detail.status === "SUBMITTED" || detail.status === "COMPLETED" ? (
              <LockIcon size={13} />
            ) : null}
            {ASSESSMENT_STATUS_LABELS[detail.status]}
          </NeutralMark>

          {isAuditorReviewing ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setCriteriaDialogOpen(true)}
            >
              Kriteria Temuan (5/4/3/2/1)
            </Button>
          ) : null}

          <a
            href={`/api/reports/assessment/${detail.id}`}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-button border border-line bg-surface px-4 py-1.5 text-[13px] font-semibold text-ink hover:bg-paper hover:border-line-strong"
          >
            <DownloadIcon size={14} />
            Unduh Excel
          </a>

          {isAuditeeEditable ? (
            <Button
              variant="primary"
              disabled={isSubmitting}
              onClick={handleSubmitToAuditor}
            >
              {isSubmitting ? "Mengirim..." : "Kirim ke auditor"}
            </Button>
          ) : null}
        </div>
      </div>

      <DocumentHeaderBlock
        items={[
          {
            label: "Periode",
            value:
              detail.period.status === "CLOSED"
                ? `${detail.period.name} (Ditutup)`
                : detail.period.name,
          },
          { label: "Standar", value: `${detail.standard.code} (${detail.standard.version})` },
          ...(detail.department.type === "DEPARTMENT"
            ? [
                {
                  label: "Direktorat / Divisi",
                  value: `${detail.department.directorateName} / ${detail.department.divisionName}`,
                },
              ]
            : detail.department.type === "DIVISION"
              ? [
                  {
                    label: "Direktorat Induk",
                    value: detail.department.directorateName,
                  },
                ]
              : []),
          {
            label: ORG_UNIT_TYPE_LABELS[detail.department.type],
            value: `${detail.department.code} - ${detail.department.name}`,
          },
          { label: "Auditor", value: auditorNames },
          { label: "Penanggung Jawab Auditee", value: detail.leadAuditeeName ?? "-" },
          {
            label: "Jadwal Audit",
            value: detail.auditDate
              ? `${formatDateWib(detail.auditDate)}${detail.auditTimeSlot ? ` (${detail.auditTimeSlot})` : ""}`
              : "Belum dijadwalkan",
          },
          {
            label: "Lokasi / Ruang",
            value:
              [detail.location, detail.room].filter(Boolean).join(" / ") || "-",
          },
          ...(detail.access.canSeeOptionScores
            ? [
                {
                  label: `Skor (${SCORE_SOURCE_LABELS[detail.scoreSummary.source]})`,
                  value: formatScore(detail.scoreSummary.overallScore),
                },
              ]
            : [
                {
                  label: "Kelengkapan Pengisian",
                  value: `${completedCount} / ${totalQuestions} butir lengkap`,
                },
              ]),
        ]}
      />

      {!isAuditeeEditable &&
      !isAuditorReviewing &&
      !detail.access.canDownloadEvidence ? (
        <div
          role="status"
          className="rounded-control border border-line-strong bg-paper px-4 py-2.5 text-[13px] text-ink"
        >
          <strong>Mode lihat saja (di luar penugasan):</strong> Anda dapat melihat
          jawaban, catatan tinjauan, status temuan, serta skor kepatuhan unit ini,
          namun tidak dapat memvalidasi atau mengunduh berkas evidence.
        </div>
      ) : null}

      {banner ? (
        <div
          role={banner.tone === "err" ? "alert" : "status"}
          className={`rounded-control border px-4 py-3 text-[14px] ${
            banner.tone === "err"
              ? "border-danger bg-status-major-bg/50 text-danger"
              : "border-success-text/40 bg-status-compliance-bg text-success-text"
          }`}
        >
          <p className="font-semibold">{banner.text}</p>
          {banner.missingClauses && banner.missingClauses.length > 0 ? (
            <ul className="mt-2 list-disc pl-5 text-[13px] space-y-0.5 text-ink">
              {banner.missingClauses.slice(0, 5).map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
              {banner.missingClauses.length > 5 ? (
                <li className="text-ink-soft">
                  dan {banner.missingClauses.length - 5} butir lainnya yang
                  ditandai belum lengkap di Daftar Klausul.
                </li>
              ) : null}
            </ul>
          ) : null}
        </div>
      ) : null}

      <div className="lg:hidden">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setNavOpenMobile((prev) => !prev)}
          aria-expanded={navOpenMobile}
        >
          <MenuIcon size={15} />
          {navOpenMobile ? "Tutup navigator klausul" : "Buka navigator klausul"}
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)] items-start">
        <aside
          aria-label="Navigator klausul"
          className={[
            "rounded-panel border border-line bg-surface p-3 lg:sticky lg:top-20 lg:max-h-[calc(100vh-100px)] lg:overflow-y-auto",
            navOpenMobile ? "block" : "hidden lg:block",
          ].join(" ")}
        >
          <div className="border-b border-line pb-2 mb-2">
            <p className="text-[13px] font-semibold text-ink">
              Daftar Klausul
            </p>
            <p className="text-[12px] text-ink-soft tabular-nums">
              {isAuditorReviewing
                ? `${reviewedCount}/${totalQuestions} ditinjau`
                : `${completedCount}/${totalQuestions} lengkap`}
            </p>
          </div>
          <div className="space-y-3">
            {groupedCategories.map((group) => (
              <div key={group.categoryCode} className="space-y-1">
                <p className="text-[12px] font-semibold text-ink-soft">
                  {group.categoryName}
                </p>
                <ul className="space-y-0.5">
                  {group.questions.map((q) => {
                    const comp = getQuestionCompletionLabel(q);
                    const reviewed = Boolean(q.answer?.reviewDecision);
                    const isActive = activeQuestionId === q.id;
                    return (
                      <li key={q.id}>
                        <a
                          ref={(el) => {
                            if (el) {
                              navLinkRefs.current.set(q.id, el);
                            } else {
                              navLinkRefs.current.delete(q.id);
                            }
                          }}
                          href={`#q-${q.id}`}
                          aria-current={isActive ? "location" : undefined}
                          onClick={(e) => handleSelectClause(e, q.id)}
                          className={[
                            "flex items-start justify-between gap-2 rounded-control border-l-[3px] px-2 py-1 text-[13px] transition-colors duration-150",
                            isActive
                              ? "border-accent bg-heat-0 text-accent"
                              : "border-transparent hover:bg-paper",
                          ].join(" ")}
                        >
                          <span
                            className={`min-w-0 font-semibold tabular-nums leading-snug break-words ${
                              isActive ? "text-accent" : "text-ink"
                            }`}
                          >
                            {q.clauseCode}
                          </span>
                          <span
                            className={`shrink-0 whitespace-nowrap pt-0.5 text-[11px] ${
                              isAuditorReviewing
                                ? reviewed
                                  ? "text-success-text font-semibold"
                                  : "text-ink-soft"
                                : comp.complete
                                  ? "text-success-text font-semibold"
                                  : "text-ink-soft"
                            }`}
                          >
                            {isAuditorReviewing
                              ? reviewed
                                ? "Ditinjau"
                                : "Menunggu"
                              : comp.label}
                          </span>
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </aside>

        <div className="space-y-8 min-w-0">
          {groupedCategories.map((group) => {
            const catSummary = detail.scoreSummary.categories.find(
              (c) => c.categoryCode === group.categoryCode
            );
            return (
              <section key={group.categoryCode} className="space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line-strong pb-1.5">
                  <h2 className="font-serif text-[20px] font-semibold text-ink">
                    {group.categoryName}
                  </h2>
                  <p className="text-[13px] text-ink-soft tabular-nums">
                    {group.questions.length} butir
                    {detail.access.canSeeOptionScores && catSummary
                      ? ` | Skor kategori: ${formatScore(catSummary.score)}`
                      : ""}
                  </p>
                </div>

                <div className="divide-y divide-line rounded-panel border border-line bg-surface">
                  {group.questions.map((q) => (
                    <QuestionWorkpaperRow
                      key={q.id}
                      question={q}
                      isHighlighted={highlightedQuestionId === q.id}
                      canAnswer={isAuditeeEditable}
                      canReview={isAuditorReviewing}
                      canDownloadEvidence={detail.access.canDownloadEvidence}
                      canSeeOptionScores={detail.access.canSeeOptionScores}
                      maxEvidenceFileSizeMb={maxEvidenceFileSizeMb}
                      findingCriteria={findingCriteria}
                      onMutated={() => router.refresh()}
                    />
                  ))}
                </div>
              </section>
            );
          })}

          {isAuditeeEditable ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-line bg-surface p-4">
              <p className="text-[14px] text-ink-soft tabular-nums">
                Kelengkapan saat ini:{" "}
                <strong className="text-ink">
                  {completedCount} dari {totalQuestions}
                </strong>{" "}
                butir siap dikirim.
              </p>
              <Button
                variant="primary"
                disabled={isSubmitting}
                onClick={handleSubmitToAuditor}
              >
                {isSubmitting ? "Mengirim..." : "Kirim ke auditor"}
              </Button>
            </div>
          ) : null}

          {isAuditorReviewing ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-line bg-surface p-4">
              <p className="text-[14px] text-ink-soft tabular-nums">
                Progres tinjauan:{" "}
                <strong className="text-ink">
                  {reviewedCount} dari {totalQuestions}
                </strong>{" "}
                butir sudah diberi keputusan.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  disabled={isSubmitting}
                  onClick={handleRequestRevision}
                >
                  Kembalikan untuk revisi
                </Button>
                <Button
                  variant="primary"
                  disabled={isSubmitting}
                  onClick={handleCompleteReview}
                >
                  Selesaikan tinjauan
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      <Dialog
        open={criteriaDialogOpen}
        onOpenChange={setCriteriaDialogOpen}
        title="Kriteria Temuan Audit (Skala 5/4/3/2/1)"
        description="Acuan penetapan status temuan secara manual oleh Auditor."
        maxWidthClass="max-w-2xl"
      >
        <div className="divide-y divide-line">
          {findingCriteria.map((c) => (
            <div key={c.code} className="py-3 space-y-1">
              <FindingStatusMark code={c.code} label={c.label} point={c.point} />
              <p className="text-[14px] text-ink">{c.definition}</p>
              <p className="text-[13px] text-ink-soft">
                <strong>Tindakan:</strong> {c.requiredAction}
              </p>
            </div>
          ))}
        </div>
      </Dialog>
    </div>
  );
}

function QuestionWorkpaperRow({
  question,
  isHighlighted,
  canAnswer,
  canReview,
  canDownloadEvidence,
  canSeeOptionScores,
  maxEvidenceFileSizeMb,
  findingCriteria,
  onMutated,
}: {
  question: SerializedQuestion;
  isHighlighted: boolean;
  canAnswer: boolean;
  canReview: boolean;
  canDownloadEvidence: boolean;
  canSeeOptionScores: boolean;
  maxEvidenceFileSizeMb: number;
  findingCriteria: FindingCriterionRef[];
  onMutated: () => void;
}) {
  const ans = question.answer;
  const [selectedOptionId, setSelectedOptionId] = useState<string>(
    ans?.selfOptionId ?? ""
  );
  const [selfFindingStatusCode, setSelfFindingStatusCode] = useState<string>(
    ans?.selfFindingStatusCode ?? ""
  );
  const [selfMitigationPlan, setSelfMitigationPlan] = useState<string>(
    ans?.selfMitigationPlan ?? ""
  );
  const [selfNcaDate, setSelfNcaDate] = useState<string>(
    ans?.selfNcaDate ?? ""
  );
  const [selfDueDate, setSelfDueDate] = useState<string>(
    ans?.selfDueDate ?? ""
  );
  const [currentCondition, setCurrentCondition] = useState<string>(
    ans?.currentCondition ?? ""
  );
  const [isNa, setIsNa] = useState<boolean>(ans?.isNa ?? false);
  const [naReason, setNaReason] = useState<string>(ans?.naReason ?? "");
  const [saveState, setSaveState] = useState<string>("");
  const [rowError, setRowError] = useState<string | null>(null);
  const [isSaving, startSave] = useTransition();

  // Evidence dialogs/forms
  const [showLinkForm, setShowLinkForm] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkDesc, setLinkDesc] = useState("");
  const [showFileForm, setShowFileForm] = useState(false);
  const [fileToUpload, setFileToUpload] = useState<File | null>(null);
  const [fileDesc, setFileDesc] = useState("");

  // Auditor review state
  const [reviewDecision, setReviewDecision] = useState<ReviewDecisionKey>(
    ans?.reviewDecision ?? "APPROVED"
  );
  const [validatedOptionId, setValidatedOptionId] = useState<string>(
    ans?.validatedOptionId ?? ans?.selfOptionId ?? ""
  );
  const [reviewNote, setReviewNote] = useState<string>(ans?.reviewNote ?? "");
  const [naApproved, setNaApproved] = useState<string>(
    ans?.naApproved === true ? "YES" : ans?.naApproved === false ? "NO" : ""
  );
  const [findingStatusCode, setFindingStatusCode] = useState<string>(
    ans?.finding?.statusCode ?? ans?.selfFindingStatusCode ?? ""
  );
  const [findingDescription, setFindingDescription] = useState<string>(
    ans?.finding?.description ?? ""
  );
  const [ncaDate, setNcaDate] = useState<string>(
    ans?.finding?.ncaDate ?? ans?.selfNcaDate ?? formatDateInput(new Date())
  );
  const [dueDate, setDueDate] = useState<string>(
    ans?.finding?.dueDate ?? ans?.selfDueDate ?? ""
  );

  const selectedCriterion = findingCriteria.find(
    (c) => c.code === findingStatusCode
  );
  const comp = getQuestionCompletionLabel(question);

  function persistAuditeeAnswer(overrides?: {
    selfOptionId?: string;
    selfFindingStatusCode?: string;
    selfMitigationPlan?: string;
    selfNcaDate?: string;
    selfDueDate?: string;
    currentCondition?: string;
    isNa?: boolean;
    naReason?: string;
  }) {
    if (!canAnswer) return;
    const nextOption = overrides?.selfOptionId ?? selectedOptionId;
    const nextSelfFinding =
      overrides?.selfFindingStatusCode ?? selfFindingStatusCode;
    const nextSelfMitigationPlan =
      overrides?.selfMitigationPlan ?? selfMitigationPlan;
    const nextSelfNcaDate = overrides?.selfNcaDate ?? selfNcaDate;
    const nextSelfDueDate = overrides?.selfDueDate ?? selfDueDate;
    const nextCondition = overrides?.currentCondition ?? currentCondition;
    const nextIsNa = overrides?.isNa ?? isNa;
    const nextNaReason = overrides?.naReason ?? naReason;
    const requiresNcaPlan =
      !nextIsNa && requiresSelfMitigationPlan(nextSelfFinding);

    setRowError(null);
    setSaveState("Menyimpan...");
    startSave(async () => {
      const res = await saveAnswerAction({
        assessmentQuestionId: question.id,
        selfOptionId: nextIsNa ? null : nextOption || null,
        selfFindingStatusCode: nextIsNa
          ? null
          : ((nextSelfFinding || null) as FindingStatusKey | null),
        selfMitigationPlan: requiresNcaPlan
          ? nextSelfMitigationPlan || null
          : null,
        selfNcaDate: requiresNcaPlan ? nextSelfNcaDate || null : null,
        selfDueDate: requiresNcaPlan ? nextSelfDueDate || null : null,
        currentCondition: nextCondition || null,
        isNa: nextIsNa,
        naReason: nextIsNa ? nextNaReason : null,
      });
      if (!res.ok) {
        setSaveState("");
        setRowError(res.error);
        return;
      }
      setSaveState(`Tersimpan ${formatTimeWib(res.data.savedAt)}`);
      onMutated();
    });
  }

  function handleUploadFile(e: FormEvent) {
    e.preventDefault();
    if (!fileToUpload) {
      setRowError("Pilih berkas terlebih dahulu.");
      return;
    }
    const selectedFile = fileToUpload;
    setRowError(null);

    startSave(async () => {
      const res = await uploadEvidenceWithDedup({
        file: selectedFile,
        extraFields: {
          assessmentQuestionId: question.id,
          description: fileDesc,
        },
        checkHash: checkEvidenceHashAction,
        upload: uploadAnswerEvidenceAction,
        presigned: {
          targetType: "answer",
          targetId: question.id,
          requestUploadUrl: requestEvidenceUploadUrlAction,
          finalizeUpload: finalizePresignedEvidenceAction,
        },
      });
      if (!res.ok) {
        setRowError(res.error);
        return;
      }
      setFileToUpload(null);
      setFileDesc("");
      setShowFileForm(false);
      setSaveState(`Berkas ${res.data.originalName} diunggah`);
      onMutated();
    });
  }

  function handleAddLink(e: FormEvent) {
    e.preventDefault();
    setRowError(null);
    startSave(async () => {
      const res = await addAnswerLinkEvidenceAction({
        assessmentQuestionId: question.id,
        url: linkUrl,
        description: linkDesc,
      });
      if (!res.ok) {
        setRowError(res.error);
        return;
      }
      setLinkUrl("");
      setLinkDesc("");
      setShowLinkForm(false);
      setSaveState("Tautan evidence ditambahkan");
      onMutated();
    });
  }

  function handleDeleteEvidence(evidenceId: string) {
    setRowError(null);
    startSave(async () => {
      const res = await deleteEvidenceAction({ evidenceId });
      if (!res.ok) {
        setRowError(res.error);
        return;
      }
      onMutated();
    });
  }

  function handleSaveReview(e: FormEvent) {
    e.preventDefault();
    setRowError(null);
    setSaveState("Menyimpan tinjauan...");
    startSave(async () => {
      const res = await reviewAnswerAction({
        assessmentQuestionId: question.id,
        reviewDecision,
        validatedOptionId:
          reviewDecision === "SCORE_CHANGED" ? validatedOptionId : null,
        reviewNote: reviewNote || null,
        naApproved:
          ans?.isNa && naApproved
            ? naApproved === "YES"
            : null,
        findingStatusCode: (findingStatusCode || null) as FindingStatusKey | null,
        findingDescription: findingDescription || null,
        ncaDate: selectedCriterion?.requiresNca ? ncaDate : null,
        dueDate: selectedCriterion?.requiresNca ? dueDate : null,
      });

      if (!res.ok) {
        setSaveState("");
        setRowError(res.error);
        return;
      }
      setSaveState(`Tinjauan tersimpan ${formatTimeWib(res.data.reviewedAt)}`);
      onMutated();
    });
  }

  const evidences = ans?.evidences ?? [];

  return (
    <article
      id={`q-${question.id}`}
      className={[
        "p-4 sm:p-5 scroll-mt-20 space-y-4 transition-colors duration-500",
        isHighlighted ? "bg-heat-0/60 ring-1 ring-inset ring-accent/40" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div className="space-y-1.5 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 min-w-0">
            <span className="inline-flex items-center rounded-control bg-heat-0 px-2 py-0.5 text-[13px] font-semibold text-accent tabular-nums break-words">
              {question.clauseCode}
            </span>
            <span className="text-[12px] text-ink-soft break-words">
              {question.clauseTitle}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {saveState ? (
              <span className="text-[12px] font-semibold text-success-text tabular-nums">
                {saveState}
              </span>
            ) : null}
            {ans?.finding ? (
              <FindingStatusMark
                code={ans.finding.statusCode}
                label={ans.finding.statusLabel}
                point={ans.finding.point}
              />
            ) : null}
            <NeutralMark emphasized={comp.complete}>{comp.label}</NeutralMark>
          </div>
        </div>

        <h3 className="text-[15px] font-semibold text-ink leading-snug break-words">
          {question.questionText}
        </h3>
      </div>

      {rowError ? (
        <div
          role="alert"
          className="rounded-control border border-danger bg-status-major-bg/40 px-3 py-2 text-[13px] text-danger"
        >
          {rowError}
        </div>
      ) : null}

      {ans?.reviewDecision === "REVISION_REQUESTED" && ans.reviewNote ? (
        <div className="rounded-control border border-status-minor-fg/40 bg-status-minor-bg/60 px-3 py-2 text-[13px] text-status-minor-fg">
          <p className="font-semibold">Catatan revisi auditor:</p>
          <p>{ans.reviewNote}</p>
        </div>
      ) : null}

      <div
        className={
          canReview
            ? "grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] items-start"
            : "space-y-4"
        }
      >
        <div className="space-y-4">
          {canAnswer ? (
            <>
              <fieldset className="space-y-1.5">
                <legend className="text-[13px] font-semibold text-ink-soft">
                  Pilih salah satu jawaban yang paling sesuai kondisi saat ini
                </legend>
                <div className="space-y-1.5">
                  {question.options.map((opt) => {
                    const checked = !isNa && selectedOptionId === opt.id;
                    return (
                      <label
                        key={opt.id}
                        className={[
                          "flex items-start gap-3 rounded-control border p-3 cursor-pointer transition-colors duration-100",
                          checked
                            ? "border-2 border-accent bg-heat-0/50"
                            : "border-line-strong bg-surface hover:bg-paper",
                        ].join(" ")}
                      >
                        <input
                          type="radio"
                          name={`opt-${question.id}`}
                          value={opt.id}
                          checked={checked}
                          onChange={() => {
                            setIsNa(false);
                            setSelectedOptionId(opt.id);
                            persistAuditeeAnswer({
                              selfOptionId: opt.id,
                              isNa: false,
                            });
                          }}
                          className="mt-1 h-4 w-4 shrink-0 accent-accent"
                        />
                        <span className="text-[14px] text-ink leading-snug">
                          {opt.label}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <fieldset className="space-y-1.5">
                <legend className="text-[13px] font-semibold text-ink-soft">
                  Status temuan awal (wajib dipilih){" "}
                  <span className="text-danger" aria-hidden="true">
                    *
                  </span>
                </legend>
                <div className="flex flex-wrap gap-2">
                  {findingCriteria.map((criterion) => {
                    const checked =
                      !isNa && selfFindingStatusCode === criterion.code;
                    return (
                      <label
                        key={criterion.code}
                        className={`inline-flex items-center gap-1.5 rounded-control border px-2.5 py-1.5 text-[13px] font-semibold cursor-pointer transition-colors duration-100 ${
                          checked
                            ? "border-accent bg-heat-0 text-accent"
                            : "border-line-strong bg-surface text-ink hover:bg-paper"
                        }`}
                      >
                        <input
                          type="radio"
                          name={`self-find-${question.id}`}
                          value={criterion.code}
                          checked={checked}
                          onChange={() => {
                            setIsNa(false);
                            setSelfFindingStatusCode(criterion.code);
                            persistAuditeeAnswer({
                              selfFindingStatusCode: criterion.code,
                              isNa: false,
                            });
                          }}
                          className="accent-accent"
                        />
                        <span>{criterion.label}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              {!isNa && requiresSelfMitigationPlan(selfFindingStatusCode) ? (
                <div className="space-y-3 rounded-control border border-status-minor-fg/40 bg-status-minor-bg/25 p-3.5">
                  <p className="text-[13px] font-semibold text-status-minor-fg">
                    Rencana Tindak Lanjut Temuan (wajib diisi sebelum kirim)
                  </p>

                  <Field
                    id={`self-mit-${question.id}`}
                    label="Mitigation Plan"
                    required
                  >
                    <Textarea
                      id={`self-mit-${question.id}`}
                      value={selfMitigationPlan}
                      onChange={(e) => setSelfMitigationPlan(e.target.value)}
                      onBlur={() =>
                        persistAuditeeAnswer({ selfMitigationPlan })
                      }
                      placeholder="Tuliskan rencana tindakan perbaikan (Mitigation Plan) untuk temuan ini..."
                      className="min-h-[70px]"
                    />
                  </Field>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field
                      id={`self-nca-${question.id}`}
                      label="Date NCA"
                      required
                    >
                      <Input
                        id={`self-nca-${question.id}`}
                        type="date"
                        value={selfNcaDate}
                        onChange={(e) => {
                          const val = e.target.value;
                          setSelfNcaDate(val);
                          persistAuditeeAnswer({ selfNcaDate: val });
                        }}
                        required
                      />
                    </Field>
                    <Field
                      id={`self-due-${question.id}`}
                      label="Due Date"
                      required
                    >
                      <Input
                        id={`self-due-${question.id}`}
                        type="date"
                        value={selfDueDate}
                        min={selfNcaDate || undefined}
                        onChange={(e) => {
                          const val = e.target.value;
                          setSelfDueDate(val);
                          persistAuditeeAnswer({ selfDueDate: val });
                        }}
                        required
                      />
                    </Field>
                  </div>

                  <div className="flex justify-end">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={isSaving}
                      onClick={() =>
                        persistAuditeeAnswer({
                          selfMitigationPlan,
                          selfNcaDate,
                          selfDueDate,
                        })
                      }
                    >
                      Simpan rencana tindak lanjut
                    </Button>
                  </div>
                </div>
              ) : null}

              {question.allowNa ? (
                <div className="rounded-control border border-line bg-paper p-3 space-y-2">
                  <label className="inline-flex items-center gap-2 text-[14px] font-semibold text-ink">
                    <input
                      type="checkbox"
                      checked={isNa}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setIsNa(checked);
                        if (!checked) {
                          persistAuditeeAnswer({ isNa: false, naReason: "" });
                        }
                      }}
                      className="h-4 w-4 accent-accent"
                    />
                    Tandai sebagai Tidak Berlaku (N/A) untuk departemen ini
                  </label>
                  {isNa ? (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <Input
                        aria-label="Alasan N/A"
                        value={naReason}
                        onChange={(e) => setNaReason(e.target.value)}
                        onBlur={() => {
                          if (naReason.trim().length >= 5) {
                            persistAuditeeAnswer({ isNa: true, naReason });
                          }
                        }}
                        placeholder="Jelaskan mengapa klausul ini tidak berlaku (wajib disetujui auditor)"
                      />
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={isSaving}
                        onClick={() =>
                          persistAuditeeAnswer({ isNa: true, naReason })
                        }
                      >
                        Simpan alasan
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : null}

              <Field
                id={`cond-${question.id}`}
                label="Kondisi saat ini (keterangan tambahan)"
              >
                <Textarea
                  id={`cond-${question.id}`}
                  value={currentCondition}
                  onChange={(e) => setCurrentCondition(e.target.value)}
                  onBlur={() =>
                    persistAuditeeAnswer({ currentCondition })
                  }
                  placeholder="Ringkasan implementasi atau catatan pendukung untuk auditor..."
                />
              </Field>
            </>
          ) : (
            <div className="space-y-3 rounded-control border border-line bg-paper p-4">
              <div>
                <p className="text-[12px] font-semibold text-ink-soft">
                  Jawaban Auditee
                </p>
                {ans?.isNa ? (
                  <p className="mt-1.5 text-[14px] font-semibold text-ink">
                    Diajukan N/A. Alasan: {ans.naReason ?? "-"}
                    {ans.naApproved === true
                      ? " (Disetujui auditor)"
                      : ans.naApproved === false
                        ? " (Ditolak auditor)"
                        : " (Menunggu keputusan auditor)"}
                  </p>
                ) : (
                  (() => {
                    const chosen = question.options.find(
                      (o) => o.id === ans?.selfOptionId
                    );
                    if (!chosen) {
                      return (
                        <p className="mt-1.5 text-[14px] text-ink-soft">
                          Belum dijawab.
                        </p>
                      );
                    }
                    return (
                      <div className="mt-1.5 flex items-start gap-2.5 text-[14px] text-ink">
                        {canSeeOptionScores && chosen.score !== null ? (
                          <span className="shrink-0 rounded-control border border-line-strong bg-surface px-2 py-0.5 text-[12px] font-semibold tabular-nums">
                            Nilai self: {chosen.score}
                          </span>
                        ) : null}
                        <span className="leading-snug">{chosen.label}</span>
                      </div>
                    );
                  })()
                )}
              </div>

              {ans?.validatedOptionId &&
              ans.validatedOptionId !== ans.selfOptionId ? (
                <div className="border-t border-line pt-2.5">
                  <p className="text-[12px] font-semibold text-accent">
                    Jawaban Tervalidasi Auditor
                  </p>
                  {(() => {
                    const valOpt = question.options.find(
                      (o) => o.id === ans.validatedOptionId
                    );
                    return valOpt ? (
                      <div className="mt-1.5 flex items-start gap-2.5 text-[14px] text-ink">
                        {canSeeOptionScores && valOpt.score !== null ? (
                          <span className="shrink-0 rounded-control border border-accent bg-heat-0 px-2 py-0.5 text-[12px] font-semibold text-accent tabular-nums">
                            Nilai validasi: {valOpt.score}
                          </span>
                        ) : null}
                        <span className="leading-snug">{valOpt.label}</span>
                      </div>
                    ) : null;
                  })()}
                </div>
              ) : null}

              {!ans?.isNa && ans?.selfFindingStatusCode ? (
                <div className="border-t border-line pt-2.5">
                  <p className="text-[12px] font-semibold text-ink-soft">
                    Usulan status temuan Auditee
                  </p>
                  {(() => {
                    const selfCrit = findingCriteria.find(
                      (c) => c.code === ans.selfFindingStatusCode
                    );
                    return (
                      <div className="mt-1.5">
                        <FindingStatusMark
                          code={ans.selfFindingStatusCode}
                          label={
                            selfCrit?.label ??
                            FINDING_STATUS_LABELS[ans.selfFindingStatusCode]
                          }
                          point={selfCrit?.point}
                        />
                      </div>
                    );
                  })()}
                </div>
              ) : null}

              {!ans?.isNa &&
              requiresSelfMitigationPlan(ans?.selfFindingStatusCode) &&
              (ans?.selfMitigationPlan || ans?.selfNcaDate || ans?.selfDueDate) ? (
                <div className="border-t border-line pt-2.5 space-y-2 text-[13px]">
                  <p className="text-[12px] font-semibold text-ink-soft">
                    Rencana Tindak Lanjut Temuan (Auditee)
                  </p>
                  <div className="rounded-control border border-line bg-surface px-3 py-2 space-y-2">
                    <div>
                      <span className="block text-[11px] font-semibold text-ink-soft">
                        Mitigation Plan
                      </span>
                      <p className="text-ink whitespace-pre-wrap leading-snug">
                        {ans.selfMitigationPlan ?? "-"}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-3 border-t border-line pt-2 tabular-nums">
                      <div>
                        <span className="block text-[11px] font-semibold text-ink-soft">
                          Date NCA
                        </span>
                        <span className="text-ink">
                          {ans.selfNcaDate
                            ? formatDateWib(`${ans.selfNcaDate}T00:00:00.000Z`)
                            : "-"}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[11px] font-semibold text-ink-soft">
                          Due Date
                        </span>
                        <span className="text-ink">
                          {ans.selfDueDate
                            ? formatDateWib(`${ans.selfDueDate}T00:00:00.000Z`)
                            : "-"}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}

              {ans?.currentCondition ? (
                <div className="border-t border-line pt-2.5">
                  <p className="text-[12px] font-semibold text-ink-soft">
                    Kondisi saat ini
                  </p>
                  <p className="mt-1 text-[14px] text-ink whitespace-pre-wrap leading-snug">
                    {ans.currentCondition}
                  </p>
                </div>
              ) : null}

              {ans?.reviewDecision && !canReview ? (
                <div className="border-t border-line pt-2.5 text-[13px]">
                  <p className="font-semibold text-ink">
                    Keputusan auditor: {REVIEW_DECISION_LABELS[ans.reviewDecision]}
                  </p>
                  {ans.reviewNote ? (
                    <p className="text-ink-soft mt-0.5">{ans.reviewNote}</p>
                  ) : null}
                </div>
              ) : null}
            </div>
          )}

          <EvidenceSection
            evidences={evidences}
            evidenceGuidance={question.evidenceGuidance}
            maxEvidenceFileSizeMb={maxEvidenceFileSizeMb}
            canAnswer={canAnswer}
            canReview={canReview}
            canDownloadEvidence={canDownloadEvidence}
            isSaving={isSaving}
            showFileForm={canReview ? false : showFileForm}
            setShowFileForm={canReview ? () => undefined : setShowFileForm}
            fileDesc={canReview ? "" : fileDesc}
            setFileDesc={canReview ? () => undefined : setFileDesc}
            setFileToUpload={canReview ? () => undefined : setFileToUpload}
            onUploadFile={
              canReview ? (e) => e.preventDefault() : handleUploadFile
            }
            showLinkForm={canReview ? false : showLinkForm}
            setShowLinkForm={canReview ? () => undefined : setShowLinkForm}
            linkUrl={canReview ? "" : linkUrl}
            setLinkUrl={canReview ? () => undefined : setLinkUrl}
            linkDesc={canReview ? "" : linkDesc}
            setLinkDesc={canReview ? () => undefined : setLinkDesc}
            onAddLink={canReview ? (e) => e.preventDefault() : handleAddLink}
            onDelete={canReview ? () => undefined : handleDeleteEvidence}
            onRejectToggle={
              canReview
                ? (evId, reject, note) => {
                    setRowError(null);
                    startSave(async () => {
                      const res = await rejectEvidenceAction({
                        evidenceId: evId,
                        isRejected: reject,
                        rejectionNote: note,
                      });
                      if (!res.ok) {
                        setRowError(res.error);
                        return;
                      }
                      onMutated();
                    });
                  }
                : () => undefined
            }
          />
        </div>

        {canReview ? (
          <div>
            <form
              onSubmit={handleSaveReview}
              className="space-y-3.5 rounded-control border border-line-strong bg-paper p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
                <p className="text-[13px] font-semibold text-ink">
                  Panel Keputusan Auditor
                </p>
                <span className="rounded-control border border-line bg-surface px-2 py-0.5 text-[12px] font-semibold text-ink-soft tabular-nums">
                  Bobot: {question.weight}
                </span>
              </div>

              {ans?.isNa ? (
                <Field
                  id={`na-app-${question.id}`}
                  label="Persetujuan permintaan N/A"
                  required
                >
                  <Select
                    id={`na-app-${question.id}`}
                    value={naApproved}
                    onChange={(e) => setNaApproved(e.target.value)}
                    required
                  >
                    <option value="">Pilih keputusan N/A</option>
                    <option value="YES">Setujui N/A (kecualikan dari skor)</option>
                    <option value="NO">Tolak N/A (wajib dijawab auditee)</option>
                  </Select>
                </Field>
              ) : null}

              <div className="flex flex-wrap gap-2">
                {(
                  ["APPROVED", "SCORE_CHANGED", "REVISION_REQUESTED"] as const
                ).map((dec) => (
                  <label
                    key={dec}
                    className={`inline-flex items-center gap-1.5 rounded-control border px-2.5 py-1.5 text-[13px] font-semibold cursor-pointer ${
                      reviewDecision === dec
                        ? "border-accent bg-heat-0 text-accent"
                        : "border-line-strong bg-surface text-ink"
                    }`}
                  >
                    <input
                      type="radio"
                      name={`dec-${question.id}`}
                      checked={reviewDecision === dec}
                      onChange={() => setReviewDecision(dec)}
                      className="accent-accent"
                    />
                    {REVIEW_DECISION_LABELS[dec]}
                  </label>
                ))}
              </div>

              {reviewDecision === "SCORE_CHANGED" ? (
                <Field
                  id={`val-opt-${question.id}`}
                  label="Pilih jawaban hasil validasi auditor"
                  required
                >
                  <Select
                    id={`val-opt-${question.id}`}
                    value={validatedOptionId}
                    onChange={(e) => setValidatedOptionId(e.target.value)}
                    required
                  >
                    <option value="">Pilih opsi nilai</option>
                    {question.options.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        [{opt.score ?? "-"}] {opt.label}
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : null}

              <Field
                id={`rev-note-${question.id}`}
                label={
                  reviewDecision === "APPROVED"
                    ? "Catatan auditor (opsional)"
                    : "Alasan / catatan revisi (wajib)"
                }
                required={reviewDecision !== "APPROVED"}
              >
                <Textarea
                  id={`rev-note-${question.id}`}
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  className="min-h-[64px]"
                  required={reviewDecision !== "APPROVED"}
                />
              </Field>

              <div className="border-t border-line pt-3 space-y-3">
                <Field
                  id={`find-st-${question.id}`}
                  label="Status Temuan Final (penetapan auditor)"
                >
                  <Select
                    id={`find-st-${question.id}`}
                    value={findingStatusCode}
                    onChange={(e) => setFindingStatusCode(e.target.value)}
                  >
                    <option value="">Belum ditetapkan</option>
                    {findingCriteria.map((c) => {
                      const stdLabel = FINDING_STATUS_LABELS[c.code];
                      const optionLabel =
                        c.label.trim().toLowerCase() ===
                        stdLabel.trim().toLowerCase()
                          ? `${c.point} - ${c.label}`
                          : `${c.point} - ${c.label} (${stdLabel})`;
                      return (
                        <option key={c.code} value={c.code}>
                          {optionLabel}
                        </option>
                      );
                    })}
                  </Select>
                </Field>

                {selectedCriterion?.requiresNca ? (
                  <div className="space-y-3 rounded-control border border-line bg-surface p-3">
                    <Field
                      id={`find-desc-${question.id}`}
                      label="Deskripsi temuan"
                      required
                    >
                      <Textarea
                        id={`find-desc-${question.id}`}
                        value={findingDescription}
                        onChange={(e) => setFindingDescription(e.target.value)}
                        className="min-h-[64px]"
                        required
                      />
                    </Field>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field
                        id={`find-nca-${question.id}`}
                        label="Tanggal NCA"
                        required
                      >
                        <Input
                          id={`find-nca-${question.id}`}
                          type="date"
                          value={ncaDate}
                          onChange={(e) => setNcaDate(e.target.value)}
                          required
                        />
                      </Field>
                      <Field
                        id={`find-due-${question.id}`}
                        label="Tenggat perbaikan"
                        required
                      >
                        <Input
                          id={`find-due-${question.id}`}
                          type="date"
                          value={dueDate}
                          onChange={(e) => setDueDate(e.target.value)}
                          required
                        />
                      </Field>
                    </div>
                    {selectedCriterion.requiresReAudit ? (
                      <p className="text-[12px] text-ink-soft">
                        Major N/C otomatis menjadwalkan tanggal re-audit setelah
                        Tanggal NCA sesuai pengaturan sistem.
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <div className="flex justify-end">
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={isSaving}
                >
                  {isSaving ? "Menyimpan..." : "Simpan keputusan butir"}
                </Button>
              </div>
            </form>
          </div>
        ) : null}
      </div>
    </article>
  );
}

function EvidenceSection({
  evidences,
  evidenceGuidance,
  maxEvidenceFileSizeMb,
  canAnswer,
  canReview,
  canDownloadEvidence,
  isSaving,
  showFileForm,
  setShowFileForm,
  fileDesc,
  setFileDesc,
  setFileToUpload,
  onUploadFile,
  showLinkForm,
  setShowLinkForm,
  linkUrl,
  setLinkUrl,
  linkDesc,
  setLinkDesc,
  onAddLink,
  onDelete,
  onRejectToggle,
}: {
  evidences: SerializedEvidence[];
  evidenceGuidance: string | null;
  maxEvidenceFileSizeMb: number;
  canAnswer: boolean;
  canReview: boolean;
  canDownloadEvidence: boolean;
  isSaving: boolean;
  showFileForm: boolean;
  setShowFileForm: (v: boolean) => void;
  fileDesc: string;
  setFileDesc: (v: string) => void;
  setFileToUpload: (f: File | null) => void;
  onUploadFile: (e: FormEvent) => void;
  showLinkForm: boolean;
  setShowLinkForm: (v: boolean) => void;
  linkUrl: string;
  setLinkUrl: (v: string) => void;
  linkDesc: string;
  setLinkDesc: (v: string) => void;
  onAddLink: (e: FormEvent) => void;
  onDelete: (id: string) => void;
  onRejectToggle: (id: string, reject: boolean, note?: string) => void;
}) {
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState("");

  return (
    <div className="space-y-2.5 rounded-control border border-line bg-paper/60 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[13px] font-semibold text-ink">
            Evidence ({evidences.filter((e) => !e.isRejected).length} aktif)
          </p>
          {evidenceGuidance ? (
            <p className="text-[12px] text-ink-soft">
              Panduan: {evidenceGuidance}
            </p>
          ) : null}
        </div>

        {canAnswer ? (
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setShowFileForm(!showFileForm);
                setShowLinkForm(false);
              }}
            >
              <FileIcon size={14} />
              Tambah berkas
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setShowLinkForm(!showLinkForm);
                setShowFileForm(false);
              }}
            >
              <LinkIcon size={14} />
              Tambah tautan
            </Button>
          </div>
        ) : null}
      </div>

      {showFileForm ? (
        <form
          onSubmit={onUploadFile}
          className="space-y-2 rounded-control border border-line bg-surface p-3"
        >
          <input
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx,.pptx,.doc,.xls"
            onChange={(e) => setFileToUpload(e.target.files?.[0] ?? null)}
            className="block w-full text-[13px] text-ink file:mr-3 file:rounded-control file:border file:border-line-strong file:bg-paper file:px-2.5 file:py-1 file:text-[12px] file:font-semibold"
            required
          />
          <p className="text-[12px] text-ink-soft">
            Maksimal ukuran berkas:{" "}
            <strong className="text-ink">{maxEvidenceFileSizeMb} MB</strong>.
            Format: PDF, PNG, JPG, WebP, Word, Excel, PowerPoint.
          </p>
          <Input
            placeholder="Keterangan singkat berkas (opsional)"
            value={fileDesc}
            onChange={(e) => setFileDesc(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setShowFileForm(false)}
            >
              Batal
            </Button>
            <Button size="sm" variant="primary" type="submit" disabled={isSaving}>
              Unggah berkas
            </Button>
          </div>
        </form>
      ) : null}

      {showLinkForm ? (
        <form
          onSubmit={onAddLink}
          className="space-y-2 rounded-control border border-line bg-surface p-3"
        >
          <Input
            type="url"
            placeholder="https://dokumen-internal.organisasi/..."
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            required
          />
          <Input
            placeholder="Keterangan dokumen di tautan (wajib)"
            value={linkDesc}
            onChange={(e) => setLinkDesc(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setShowLinkForm(false)}
            >
              Batal
            </Button>
            <Button size="sm" variant="primary" type="submit" disabled={isSaving}>
              Simpan tautan
            </Button>
          </div>
        </form>
      ) : null}

      {evidences.length === 0 ? (
        <p className="text-[13px] text-ink-soft">
          Belum ada evidence terlampir. Minimal satu berkas atau tautan wajib
          ditambahkan sebelum pengiriman.
        </p>
      ) : (
        <ul className="divide-y divide-line rounded-control border border-line bg-surface">
          {evidences.map((ev) => (
            <li key={ev.id} className="px-3 py-2 text-[13px] space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {ev.type === "FILE" ? (
                    <FileIcon size={15} className="shrink-0 text-ink-soft" />
                  ) : (
                    <LinkIcon size={15} className="shrink-0 text-ink-soft" />
                  )}
                  <div className="min-w-0">
                    {ev.type === "FILE" ? (
                      <span className="font-semibold text-ink break-all">
                        {ev.originalName}
                      </span>
                    ) : canDownloadEvidence && ev.url ? (
                      <a
                        href={ev.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-accent underline break-all"
                      >
                        {ev.description || ev.url}
                      </a>
                    ) : (
                      <span className="font-semibold text-ink break-all">
                        {ev.description || "Tautan evidence eksternal"}
                      </span>
                    )}
                    <span className="block text-[12px] text-ink-soft">
                      {ev.type === "FILE"
                        ? `${formatBytes(ev.sizeBytes)}${ev.description ? ` | ${ev.description}` : ""}`
                        : canDownloadEvidence
                          ? extractHost(ev.url)
                          : "Tautan eksternal"}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {ev.type === "FILE" ? (
                    canDownloadEvidence ? (
                      <>
                        <a
                          href={`/api/evidence/${ev.id}?preview=1`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[34px] items-center rounded-button border border-line bg-surface px-3.5 py-1 text-[12px] font-semibold text-accent hover:bg-paper hover:border-line-strong"
                        >
                          Buka
                        </a>
                        <a
                          href={`/api/evidence/${ev.id}`}
                          className="inline-flex min-h-[34px] items-center rounded-button border border-line bg-surface px-3.5 py-1 text-[12px] font-semibold text-ink hover:bg-paper hover:border-line-strong"
                        >
                          Unduh
                        </a>
                      </>
                    ) : (
                      <span className="text-[12px] text-ink-soft">
                        Unduhan dibatasi
                      </span>
                    )
                  ) : !canDownloadEvidence ? (
                    <span className="text-[12px] text-ink-soft">
                      Tautan dibatasi
                    </span>
                  ) : null}

                  {canAnswer ? (
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={isSaving}
                      onClick={() => onDelete(ev.id)}
                    >
                      Hapus
                    </Button>
                  ) : null}

                  {canReview ? (
                    ev.isRejected ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={isSaving}
                        onClick={() => onRejectToggle(ev.id, false)}
                      >
                        <CheckIcon size={13} />
                        Terima kembali
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={isSaving}
                        onClick={() => {
                          setRejectingId(ev.id);
                          setRejectNote("");
                        }}
                      >
                        Tolak evidence
                      </Button>
                    )
                  ) : null}
                </div>
              </div>

              {ev.isRejected ? (
                <p className="flex items-start gap-1.5 rounded-control bg-status-major-bg/50 px-2 py-1 text-[12px] text-danger">
                  <AlertIcon size={14} className="mt-0.5 shrink-0" />
                  <span>
                    <strong>Ditolak auditor:</strong> {ev.rejectionNote ?? "-"}
                  </span>
                </p>
              ) : null}

              {rejectingId === ev.id ? (
                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <Input
                    value={rejectNote}
                    onChange={(e) => setRejectNote(e.target.value)}
                    placeholder="Alasan penolakan evidence (wajib)"
                  />
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={isSaving || rejectNote.trim().length < 3}
                    onClick={() => {
                      onRejectToggle(ev.id, true, rejectNote);
                      setRejectingId(null);
                    }}
                  >
                    Simpan penolakan
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setRejectingId(null)}
                  >
                    Batal
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
