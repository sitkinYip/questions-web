import {
  answerPresentationSteps,
  startPresentationSteps,
  resolveLevelPresentation,
} from "./session-presentation";
import { GamePlayScene } from "./GamePlayScene";
import { uiCopy } from "@/config/ui-copy";
import { GameRetryDialog } from "@/features/game/components/GameRequestFeedback";
import { createRequestId } from "@/shared/request-id";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent,
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import {
  gameApi,
  isFatalGameError,
  isRetryableGameError,
} from "@/api/game.client";
import type { GameAnswerResult, GameAssignment } from "@/api/game.contracts";
import { MiniGameModal } from "@/features/minigame/MiniGameModal";
import {
  computeServerTimeOffsetMs,
  type MinigameMode,
} from "@/features/minigame/protocol";
import {
  minigameHostState,
  type MinigameSession,
} from "@/features/minigame/useMinigameBridge";
import type { QuestAvailability, QuestClue } from "@/domain/quest/types";
import { createQuestAnswerGuideRepository } from "@/infrastructure/storage/quest-guide.repository";
import { createNarrativeAttentionRepository } from "@/infrastructure/storage/narrative-attention.repository";
import { useQuestBgm } from "@/features/audio/useQuestBgm";
import { GameFailure, GameHeader } from "@/features/game/GameContext";
import { GameNotificationCenter } from "@/features/game/GameNotificationCenter";
import { useGame } from "@/features/game/useGame";
import { useGamePresentation } from "@/features/game/useGamePresentation";
import { useHorizontalSwipe } from "@/shared/gestures/useHorizontalSwipe";
import {
  QuestNoticeToast,
  type QuestNotice,
} from "@/features/quest/QuestNoticeToast";
import { useQuestNavigationPosition } from "@/features/quest/useQuestNavigationPosition";
import { useDesktopLayout } from "@/shared/layout/useDesktopLayout";
import { GameLoadingScreen } from "@/features/game/components/GameLoadingScreen";
import { useMarkGameActivitySeen } from "@/features/game/game-unread";
import { invalidateGameList } from "@/features/game/game-queries";
import {
  combinationView,
  selectClueViews,
  selectCombinationClues,
} from "@/features/game/clue-presentation";

export function GamePlayPage() {
  const { id = "" } = useParams(),
    { player } = useGame();
  const query = useQuery({
    queryKey: ["game", player.id, "assignment", id],
    queryFn: ({ signal }) => gameApi.assignment(id, signal),
    refetchInterval: 5000,
  });
  const markSeen = useMarkGameActivitySeen();
  const assignment = query.data;
  const unavailable =
    query.isError && (!assignment || isFatalGameError(query.error));
  const enteredAssigned =
    !unavailable &&
    assignment?.id === id &&
    assignment.player === player.id &&
    assignment.status === "assigned";
  useEffect(() => {
    if (enteredAssigned) markSeen("assignments", [id]);
  }, [enteredAssigned, id, markSeen]);
  if (query.isPending) return <GameLoadingScreen scene="journey" />;
  if (unavailable)
    return (
      <main className="game-shell">
        <GameHeader />
        <GameFailure error={query.error} retry={() => void query.refetch()} />
      </main>
    );
  return (
    <GamePlayView
      key={`${player.id}:${id}:${assignment?.status === "cancelled"}`}
      assignment={query.data!}
    />
  );
}

export function GamePlayView({ assignment }: { assignment: GameAssignment }) {
  const isDesktop = useDesktopLayout();
  const { player, setPlayer } = useGame(),
    client = useQueryClient();
  const [activeIndex, setActiveIndex] = useState(assignment.currentIndex);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [successFeedback, setSuccessFeedback] = useState("");
  const [notice, setNotice] = useState<QuestNotice | null>(null);
  const answerFormRef = useRef<HTMLFormElement | null>(null);
  const guideTimer = useRef<number | null>(null);
  const viewActive = useRef(false);
  useLayoutEffect(() => {
    viewActive.current = true;
    return () => {
      viewActive.current = false;
    };
  }, []);
  const narrativeAttentionRepository = useMemo(
    () => createNarrativeAttentionRepository(window.localStorage),
    [],
  );
  const [openedNarrativeIds, setOpenedNarrativeIds] = useState(() =>
    narrativeAttentionRepository.load(player.id, assignment.id),
  );
  const [guideSeen, setGuideSeen] = useState(() => {
    try {
      return createQuestAnswerGuideRepository(window.localStorage).hasSeen(
        player.id,
      );
    } catch {
      return false;
    }
  });
  const [highlightAnswerForm, setHighlightAnswerForm] = useState(false);
  function clearFeedback() {
    setSuccessFeedback("");
    setNotice(null);
  }
  function showNotice(message: string, durationMs = 3000) {
    setNotice((current) => ({
      message,
      durationMs,
      sequence: (current?.sequence ?? 0) + 1,
    }));
  }
  const dismissNotice = useCallback((dismissed: QuestNotice) => {
    setNotice((current) => (current === dismissed ? null : current));
  }, []);
  function markNarrativeOpened(clue: QuestClue) {
    if (clue.kind !== "letter" && clue.kind !== "bless") return;
    narrativeAttentionRepository.markOpened(player.id, assignment.id, clue.id);
    setOpenedNarrativeIds((current) => new Set(current).add(clue.id));
  }
  function closeAnswerGuide(locate = false) {
    setGuideSeen(true);
    try {
      createQuestAnswerGuideRepository(window.localStorage).markSeen(player.id);
    } catch {
      /* UI preference only. */
    }
    if (!locate) return;
    answerFormRef.current?.scrollIntoView({
      behavior:
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
      block: "center",
    });
    setHighlightAnswerForm(true);
    if (guideTimer.current !== null) window.clearTimeout(guideTimer.current);
    guideTimer.current = window.setTimeout(
      () => setHighlightAnswerForm(false),
      2400,
    );
  }
  useEffect(
    () => () => {
      if (guideTimer.current !== null) window.clearTimeout(guideTimer.current);
    },
    [],
  );
  const flow = useGamePresentation((index) => {
    setActiveIndex(index);
    clearFeedback();
  });
  const request = useRef<{ answer: string; level: string; key: string } | null>(
    null,
  );
  const [retryAction, setRetryAction] = useState<
    "answer" | "start" | "minigame" | null
  >(null);
  const [startKey] = useState(createRequestId);
  const [now, setNow] = useState(Date.now);
  const [offset, setOffset] = useState(
    () => Date.parse(assignment.serverTime) - Date.now(),
  );
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const receivedAt = Date.now();
      setOffset(Date.parse(assignment.serverTime) - receivedAt);
      setNow(receivedAt);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [assignment.serverTime]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const step =
    assignment.levels[activeIndex] ||
    assignment.levels[assignment.currentIndex];
  const cardRef = useRef<HTMLElement | null>(null),
    navRef = useRef<HTMLElement | null>(null);
  useQuestNavigationPosition(step?.id || "", cardRef, !isDesktop);
  useEffect(() => {
    const nav = navRef.current,
      active = nav?.querySelector<HTMLButtonElement>(".is-active");
    if (!nav || !active || typeof nav.scrollTo !== "function") return;
    nav.scrollTo({
      left: Math.max(
        0,
        active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2,
      ),
      behavior:
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
    });
  }, [activeIndex]);
  const content = step?.question,
    override = step?.presentationOverride;
  const minigameScope = JSON.stringify([
    player.id,
    assignment.id,
    step?.id,
    content?.minigame?.entryUrl,
    assignment.status === "cancelled",
  ]);
  const [gameLaunch, setGameLaunch] = useState<{
    scope: string;
    session: MinigameSession | null;
  } | null>(null);
  const [previousMinigameScope, setPreviousMinigameScope] =
    useState(minigameScope);
  if (previousMinigameScope !== minigameScope) {
    setPreviousMinigameScope(minigameScope);
    setGameLaunch(null);
    if (retryAction === "minigame") setRetryAction(null);
  }
  const launchRequest = useRef<{
    key: string;
    scope: string;
    controller: AbortController | null;
  } | null>(null);
  const gameSession =
    gameLaunch?.scope === minigameScope ? gameLaunch.session : null;
  const minigameLaunching =
    gameLaunch?.scope === minigameScope && gameLaunch.session === null;
  useLayoutEffect(
    () => () => {
      launchRequest.current?.controller?.abort();
      launchRequest.current = null;
    },
    [minigameScope],
  );
  const { bgmUrl, background } = resolveLevelPresentation(assignment, override);
  const bgm = useQuestBgm(
    bgmUrl || undefined,
    flow.media?.type === "video" ||
      gameSession?.config.bgmPolicy === "pause_host",
    player.id,
  );
  const combinations = selectCombinationClues(
    assignment.clues,
    assignment.totalLevels,
  ).map(combinationView);
  const retainedCombination = combinations.at(-1);
  const start = useMutation({
    mutationFn: () => gameApi.start(assignment.id, startKey),
    onError: (error) => {
      if (!viewActive.current) return;
      setRetryAction(isRetryableGameError(error) ? "start" : null);
    },
    onSuccess: (value) => {
      if (!viewActive.current) {
        refreshAssignment();
        return;
      }
      setRetryAction(null);
      client.setQueryData(
        ["game", player.id, "assignment", assignment.id],
        value,
      );
      flow.start(startPresentationSteps(assignment, value));
    },
  });
  const submit = useMutation({
    mutationFn: (original?: { answer: string; level: string; key: string }) => {
      if (original)
        return gameApi.answer(
          assignment.id,
          original.level,
          original.answer,
          original.key,
        );
      const answer = answers[step.id] ?? step.lastAnswer;
      if (
        !request.current ||
        request.current.level !== step.id ||
        request.current.answer !== answer
      )
        request.current = { level: step.id, answer, key: createRequestId() };
      return gameApi.answer(
        assignment.id,
        step.id,
        answer,
        request.current.key,
      );
    },
    onSuccess: settleAnswer,
    onError: (error) => {
      if (viewActive.current) {
        if (isRetryableGameError(error)) setRetryAction("answer");
        else {
          setRetryAction(null);
          showNotice(error.message, 4200);
        }
      }
      refreshAssignment();
    },
  });
  const assignmentKey = ["game", player.id, "assignment", assignment.id];
  function refreshAssignment() {
    void client.invalidateQueries({ queryKey: assignmentKey });
  }
  function settleAnswer(result: GameAnswerResult) {
    if (!viewActive.current) {
      refreshAssignment();
      return;
    }
    setRetryAction(null);
    request.current = null;
    void client.cancelQueries({ queryKey: assignmentKey, exact: true });
    client.setQueryData(assignmentKey, result.assignment);
    setPlayer(result.player);
    if (result.result === "incorrect") {
      const attempt = result.assignment.levels.find(
        (level) => level.id === step.id,
      );
      showNotice(
        attempt?.locked
          ? uiCopy.gamePlayPage.locked
          : attempt?.cooldownUntil
            ? uiCopy.gamePlayPage.penalty
            : uiCopy.gamePlayPage.incorrect,
      );
      return;
    }
    setNotice(null);
    if (result.result === "already_completed") return;
    const settled = result.assignment;
    const completed = settled.status === "completed";
    setSuccessFeedback(
      completed
        ? uiCopy.gamePlayPage.allCompleted
        : uiCopy.gamePlayPage.correct,
    );
    const sequence = answerPresentationSteps(
      assignment,
      settled,
      step.id,
      result.effects,
    );
    if (result.player.level.order > player.level.order)
      sequence.push({
        type: "rank",
        rank: {
          code: String(result.player.level.order),
          name: result.player.level.name,
          isSpecial: false,
          numericValue: result.player.level.order,
        },
      });
    const firstStep = sequence[0];
    const hasAutomaticClues = firstStep?.type === "clue";
    const advance = firstStep?.type === "advance" ? firstStep : undefined;
    const isMinigame = content?.kind === "minigame";
    // 终章和无自动线索的多题完成弹窗直接展示。小游戏保留星芒经验结算。
    if (firstStep?.type !== "completion" || isMinigame) {
      const nextLevelIndex =
        completed || hasAutomaticClues
          ? null
          : (advance?.index ??
            (settled.levels[activeIndex + 1]?.question
              ? activeIndex + 1
              : null));
      const unlockedForStep = selectClueViews(settled.clues, {
        assignmentId: settled.id,
        totalLevels: settled.totalLevels,
        sessionLevel: step.id,
        levelOrder: settled.levels.map((level) => level.id),
      });
      sequence.unshift({
        type: "burst",
        burst: {
          title: isMinigame
            ? uiCopy.minigame.completed
            : completed
              ? "全部完成"
              : "回答正确",
          xpDelta:
            result.xpDelta ??
            Math.max(0, result.player.totalXp - player.totalXp),
          nextIndex: nextLevelIndex,
          hasClues: unlockedForStep.length > 0,
          autoContinue: hasAutomaticClues
            ? { target: "clues", delay: 1800 }
            : advance
              ? { target: "next", delay: advance.delay }
              : undefined,
        },
      });
    }
    flow.start(sequence);
    void invalidateGameList(client, player.id, "rewards");
  }
  const serverNow = now + offset;
  const expired = Boolean(
    assignment.endsAt && Date.parse(assignment.endsAt) <= serverNow,
  );
  const waiting = Boolean(
    assignment.startsAt && Date.parse(assignment.startsAt) > serverNow,
  );
  const cooling = Boolean(
    step?.cooldownUntil && Date.parse(step.cooldownUntil) > serverNow,
  );
  const availability: QuestAvailability = waiting
    ? { status: "not-started", startsAt: Date.parse(assignment.startsAt) }
    : expired
      ? { status: "ended", endedAt: Date.parse(assignment.endsAt) }
      : { status: "available" };
  async function launchMinigame(mode: MinigameMode) {
    const config = content?.minigame;
    if (
      content?.kind !== "minigame" ||
      !config ||
      !step ||
      expired ||
      waiting ||
      gameSession ||
      flow.busy ||
      launchRequest.current?.controller
    )
      return;
    const hasPenalty = step.hasPenalty ?? false;
    if (mode === "replay") {
      if (!step.completedAt || !config.allowReplay) return;
      setGameLaunch({
        scope: minigameScope,
        session: {
          assignmentId: assignment.id,
          levelId: step.id,
          config,
          mode,
          hasPenalty,
          attemptToken: null,
          timeOffset: offset,
          state: minigameHostState(step, assignment.serverTime),
        },
      });
      return;
    }
    if (
      step.completedAt ||
      step.locked ||
      cooling ||
      assignment.status !== "active"
    )
      return;
    const controller = new AbortController();
    const key =
      launchRequest.current?.scope === minigameScope
        ? launchRequest.current.key
        : createRequestId();
    launchRequest.current = { scope: minigameScope, key, controller };
    setGameLaunch({ scope: minigameScope, session: null });
    clearFeedback();
    try {
      const started = await gameApi.startMinigameAttempt(
        assignment.id,
        step.id,
        key,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      launchRequest.current = null;
      setRetryAction(null);
      setGameLaunch({
        scope: minigameScope,
        session: {
          ...started,
          assignmentId: assignment.id,
          levelId: step.id,
          config,
          hasPenalty,
          timeOffset: computeServerTimeOffsetMs(started.serverTime),
          state: minigameHostState(step, started.serverTime),
        },
      });
      if (started.mode === "replay") refreshAssignment();
    } catch (error) {
      if (controller.signal.aborted) return;
      setGameLaunch(null);
      if (isRetryableGameError(error)) {
        launchRequest.current = { scope: minigameScope, key, controller: null };
        setRetryAction("minigame");
      } else {
        launchRequest.current = null;
        setRetryAction(null);
        showNotice(
          error instanceof Error
            ? error.message
            : uiCopy.gameClient.requestFailed,
          4200,
        );
      }
      refreshAssignment();
    }
  }
  const moveTo = (index: number) => {
    if (!assignment.levels[index]?.question || submit.isPending || gameSession)
      return;
    flow.reset();
    setGameLaunch(null);
    setRetryAction(null);
    setActiveIndex(index);
    clearFeedback();
    submit.reset();
  };
  const swipe = useHorizontalSwipe({
    disabled: submit.isPending || flow.busy || !!gameSession,
    onSwipeLeft: () => moveTo(activeIndex + 1),
    onSwipeRight: () => moveTo(activeIndex - 1),
  });
  const updateQuestSpotlight = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType === "touch") return;
    const bounds = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty(
      "--spotlight-x",
      `${event.clientX - bounds.left}px`,
    );
    event.currentTarget.style.setProperty(
      "--spotlight-y",
      `${event.clientY - bounds.top}px`,
    );
    event.currentTarget.style.setProperty("--spotlight-opacity", "1");
  };
  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (
      submit.isPending ||
      step.completedAt ||
      step.locked ||
      cooling ||
      expired ||
      waiting ||
      assignment.status !== "active"
    )
      return;
    const answer = answers[step.id] ?? step.lastAnswer;
    if (
      !answer.trim() ||
      (content?.kind === "choice" &&
        !content.options.some((option) => option.key === answer))
    ) {
      showNotice(uiCopy.gamePlayPage.emptyAnswer);
      return;
    }
    setNotice(null);
    submit.mutate();
  }
  const workspaceClues = selectClueViews(assignment.clues, {
    assignmentId: assignment.id,
    totalLevels: assignment.totalLevels,
    levelOrder: assignment.levels.map((level) => level.id),
  });
  const attentionClueIds = new Set(
    workspaceClues
      .filter(
        (clue) =>
          (clue.kind === "letter" || clue.kind === "bless") &&
          !openedNarrativeIds.has(clue.id),
      )
      .map((clue) => clue.id),
  );
  const activeClues = step
    ? selectClueViews(assignment.clues, {
        assignmentId: assignment.id,
        totalLevels: assignment.totalLevels,
        sessionLevel: step.id,
        levelOrder: assignment.levels.map((level) => level.id),
      })
    : [];
  const activeClueIds = new Set(activeClues.map((clue) => clue.id));
  const nextNarrativeAttention = workspaceClues.find(
    (clue) => attentionClueIds.has(clue.id) && !activeClueIds.has(clue.id),
  );
  return (
    <GamePlayScene
      assignment={assignment}
      activeIndex={activeIndex}
      isDesktop={isDesktop}
      background={background}
      card={
        content
          ? {
              activeQuest: {
                id: step.id,
                kind: content.kind,
                minigame: content.minigame,
                title:
                  (override?.hideTitle ?? assignment.presentation.hideTitle)
                    ? undefined
                    : content.title,
                prompt: content.content[0]?.text || "",
                content: content.content,
                options: content.options,
                answerPlaceholder: content.placeholder,
                clues: activeClues,
              },
              activeAttempt: {
                hasPenalty: step.hasPenalty,
                lastSubmissionMeta: step.lastSubmissionMeta,
                status: step.completedAt
                  ? "completed"
                  : step.locked ||
                      (content.kind === "minigame"
                        ? cooling
                        : step.cooldownUntil)
                    ? "penalized"
                    : step.wrongCount
                      ? "incorrect"
                      : "unanswered",
                penaltyEndsAt: step.locked
                  ? -1
                  : step.cooldownUntil
                    ? Date.parse(step.cooldownUntil)
                    : null,
              },
              activeQuestionNumber: activeIndex + 1,
              questCardRef: cardRef,
              answerFormRef: answerFormRef,
              swipeHandlers: swipe,
              updateQuestSpotlight: updateQuestSpotlight,
              hideQuestSpotlight: (event) =>
                event.currentTarget.style.setProperty(
                  "--spotlight-opacity",
                  "0",
                ),
              availability: availability,
              highlightAnswerForm: highlightAnswerForm,
              handleSubmit: onSubmit,
              answer: answers[step.id] ?? step.lastAnswer,
              setAnswer: (value) => {
                closeAnswerGuide();
                setAnswers((previous) => ({ ...previous, [step.id]: value }));
              },
              isPermanentlyLocked: step.locked,
              isTemporarilyLocked: cooling,
              now: serverNow,
              pending: submit.isPending,
              minigameLaunching,
              onLaunchMinigame: (mode) => void launchMinigame(mode),
              canMoveNext:
                !!step.completedAt &&
                !!assignment.levels[activeIndex + 1]?.question,
              nextIndex: activeIndex + 1,
              moveTo: moveTo,
              feedback: successFeedback,
              feedbackTone: "success",
              attentionClueIds: attentionClueIds,
              openImages: flow.openImages,
              openVideo: flow.openVideo,
              setTextClue: flow.openText,
              onClueOpen: markNarrativeOpened,
            }
          : null
      }
      flow={flow}
      bgm={bgm}
      navRef={navRef}
      moveTo={moveTo}
      pending={submit.isPending}
      workspaceClues={workspaceClues}
      attentionClueIds={attentionClueIds}
      markNarrativeOpened={markNarrativeOpened}
      nextNarrativeAttention={nextNarrativeAttention}
      retainedCombination={retainedCombination}
      guideSeen={guideSeen}
      closeAnswerGuide={closeAnswerGuide}
      minigame={
        <MiniGameModal
          session={gameSession}
          muted={!bgm.musicEnabled}
          onClose={() => setGameLaunch(null)}
          onSettled={settleAnswer}
          onRequestError={refreshAssignment}
        />
      }
      renderHeader={(trailing, floatingState) => (
        <GameHeader
          title={assignment.title}
          backTo="/"
          progress={{
            completed: assignment.completedLevels,
            total: assignment.totalLevels,
          }}
          trailing={trailing}
          floating={floatingState?.floating}
          hidden={floatingState?.hidden}
        />
      )}
      brief={{
        rank: player.level.order,
        now: serverNow,
        pending: start.isPending,
        error: isRetryableGameError(start.error) ? null : start.error,
        onStart: () => start.mutate(),
      }}
      answerNotice={
        <QuestNoticeToast notice={notice} onDismiss={dismissNotice} />
      }
      retry={
        <GameRetryDialog
          open={retryAction !== null}
          action={retryAction ?? "answer"}
          pending={submit.isPending || start.isPending || minigameLaunching}
          onDismiss={() => setRetryAction(null)}
          onRetry={() => {
            if (retryAction === "start") start.mutate();
            else if (retryAction === "minigame") void launchMinigame("play");
            else submit.mutate(request.current ?? undefined);
          }}
        />
      }
      notifications={
        <GameNotificationCenter
          key={assignment.id}
          blocked={flow.busy || !!gameSession}
          onOpenImages={flow.openImages}
          onOpenVideo={flow.openVideo}
        />
      }
    />
  );
}
