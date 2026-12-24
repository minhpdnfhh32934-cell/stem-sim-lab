import { Minimize2 } from 'lucide-react';
import { lazy, Suspense, useEffect, type CSSProperties } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useT } from '@/app/i18n';
import { Boundary } from '@/ui/Boundary';
import { Skeleton } from '@/ui/Skeleton';
import { useModuleStore } from '@/modules/moduleStore';
import { HomeScreen } from '@/app/learner/HomeScreen';
import { useActiveTopic, useIsHome, useIsLanding, useIsStudio, useIsTeacher } from '@/app/topics';
import { effectiveTier, usePerfStore } from '@/perf/perfStore';
import { IconButton } from '@/ui/IconButton';
import { prepareStudio } from '@/ui/three/studio';
import { BottomPanel } from './BottomPanel';
import { Inspector } from './Inspector';
import { LAYOUT_LIMITS, useLayoutStore } from './layoutStore';
import { LeftSidebar } from './LeftSidebar';
import { Splitter } from './Splitter';
import { useShellServices } from './useShellServices';
import { ShellOverlays } from './ShellOverlays';
import { PerfNotes } from './PerfNotes';
import { Stage } from './Stage';
import { StatusBar } from './StatusBar';
import { ModuleTimeline } from './ModuleTimeline';
import { Timeline } from './Timeline';
import { TopBar } from './TopBar';
import { useCompact } from './useCompact';
import { LandingScreen } from '@/app/learner/LandingScreen';
import { LessonSims } from '@/app/sim/LessonSims';
import { ChatBubble } from '@/teacher/chat/ChatBubble';

/**
 * Main window layout (MASTER_PROMPT §7.1):
 *
 *   ┌──────────────────────── TopBar ────────────────────────┐
 *   │ Left │            Stage (2D/3D)           │ Inspector  │
 *   │ side │────────────── Timeline ────────────│ + Science  │
 *   │ bar  │──── Bottom panel (graphs/solution) │   Card     │
 *   └──────────────────────── StatusBar ─────────────────────┘
 */
// The AI teacher is its own chunk (PROMPT_PHAN_2 B0: separate from the simulations).
const TeacherScreen = lazy(() => import('@/teacher/screen/TeacherScreen'));
const StudioScreen = lazy(() => import('@/studio/StudioScreen'));

/** The app's only shell again (user decision 15/11/2026, #263): the classic window. */
export function AppShell() {
  useShellServices();
  const t = useT();
  const layout = useLayoutStore(
    useShallow((s) => ({
      leftWidth: s.leftWidth,
      rightWidth: s.rightWidth,
      bottomHeight: s.bottomHeight,
      presentation: s.presentation,
      setSize: s.setSize,
      setPresentation: s.setPresentation,
    })),
  );
  const { presentation } = layout;
  const moduleActive = useModuleStore((s) => s.active !== null || s.loading);
  const clock = useModuleStore((s) => s.active?.view.clock);
  // A topic without a table or chart of its own (Mendel, Hardy–Weinberg) gives that height to
  // the stage instead of an empty "no extra panel" box.
  const moduleWithoutBottom = useModuleStore(
    (s) => s.active !== null && s.active.view.Bottom === undefined,
  );
  const teacher = useIsTeacher();
  const studio = useIsStudio() && !teacher;
  const landing = useIsLanding();
  const labHome = useIsHome() && !teacher;
  const home = landing || labHome;
  // Science Studio is part of the lab (user decision 2026-10-20): the topic library stays on the
  // left, the lesson takes the centre. AI Teacher alone owns the whole window.
  const fullPage = teacher || studio;

  const showLeft = !presentation && !teacher && !landing;
  // The home screen uses the whole centre: no timeline, graphs or inspector until a topic opens.
  const showRight = !presentation && !home && !fullPage;
  const showBottom = !presentation && !home && !fullPage && !moduleWithoutBottom;

  // The first 3D view opens without a freeze: its light is made while the learner looks around.
  const inLab = !landing && !teacher;
  useEffect(() => {
    if (!inLab) return;
    const id = setTimeout(() => {
      const perf = usePerfStore.getState();
      if (perf.benchmark?.webgl2 && effectiveTier(perf) !== 'low') void prepareStudio();
    }, 500);
    return () => {
      clearTimeout(id);
    };
  }, [inLab]);

  // A narrow window gives the stage the whole width: the library and the Inspector open as
  // drawers from the top bar, one at a time, and close on Esc, a click outside or a new topic.
  const compact = useCompact();
  const compactPanel = useLayoutStore((s) => s.compactPanel);
  const setCompactPanel = useLayoutStore((s) => s.setCompactPanel);
  const topic = useActiveTopic();
  useEffect(() => {
    setCompactPanel(null);
  }, [topic, compact, setCompactPanel]);
  const drawer = compact ? compactPanel : null;
  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCompactPanel(null);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [drawer, setCompactPanel]);
  const leftDrawer = showLeft && drawer === 'library';
  const rightDrawer = showRight && drawer === 'inspector';

  const style = {
    '--left-w': `${layout.leftWidth}px`,
    '--right-w': `${layout.rightWidth}px`,
    '--bottom-h': `${layout.bottomHeight}px`,
  } as CSSProperties;

  return (
    <div
      className="shell"
      data-presentation={presentation || undefined}
      // The Inspector as a column (the chat and the "Hỏi thầy" button place themselves by it).
      data-inspector={(showRight && !compact) || undefined}
      data-bubble={(!presentation && !teacher && !landing) || undefined}
      data-bottom={showBottom || undefined}
      data-timeline={((!moduleActive || clock) && !home && !fullPage) || undefined}
      data-compact={compact || undefined}
      style={style}
    >
      {!presentation && <TopBar />}
      <ShellOverlays presentation={presentation} />

      <div className="shell__body">
        {(leftDrawer || rightDrawer) && (
          <div
            className="shell__scrim"
            aria-hidden="true"
            onClick={() => {
              setCompactPanel(null);
            }}
          />
        )}
        {leftDrawer && (
          <div className="shell__drawer shell__drawer--left">
            <LeftSidebar />
          </div>
        )}
        {showLeft && !compact && (
          <>
            <LeftSidebar />
            <Splitter
              orientation="vertical"
              value={layout.leftWidth}
              min={LAYOUT_LIMITS.left.min}
              max={LAYOUT_LIMITS.left.max}
              direction={1}
              onResize={(px) => {
                layout.setSize('left', px);
              }}
              onReset={() => {
                layout.setSize('left', LAYOUT_LIMITS.left.default);
              }}
              label={t('layout.resizeLeft')}
            />
          </>
        )}

        <main className="shell__center">
          <Boundary
            of={
              teacher ? 'teacher' : studio ? 'studio' : landing ? 'landing' : home ? 'home' : topic
            }
          >
            {teacher ? (
              <Suspense fallback={<Skeleton label={t('stage.loading')} variant="lines" />}>
                <TeacherScreen />
              </Suspense>
            ) : studio ? (
              <Suspense fallback={<Skeleton label={t('stage.loading')} variant="lines" />}>
                <StudioScreen />
              </Suspense>
            ) : landing ? (
              <LandingScreen />
            ) : labHome ? (
              <HomeScreen />
            ) : (
              <>
                <LessonSims />
                <Stage />
              </>
            )}
          </Boundary>
          {!moduleActive && !home && !fullPage && <Timeline />}
          {clock && !home && !fullPage && <ModuleTimeline key={topic} clock={clock} />}
          {showBottom && (
            <>
              <Splitter
                orientation="horizontal"
                value={layout.bottomHeight}
                min={LAYOUT_LIMITS.bottom.min}
                max={LAYOUT_LIMITS.bottom.max}
                direction={-1}
                onResize={(px) => {
                  layout.setSize('bottom', px);
                }}
                onReset={() => {
                  layout.setSize('bottom', LAYOUT_LIMITS.bottom.default);
                }}
                label={t('layout.resizeBottom')}
              />
              <BottomPanel />
            </>
          )}
        </main>

        {rightDrawer && (
          <div className="shell__drawer shell__drawer--right">
            <Inspector />
          </div>
        )}
        {showRight && !compact && (
          <>
            <Splitter
              orientation="vertical"
              value={layout.rightWidth}
              min={LAYOUT_LIMITS.right.min}
              max={LAYOUT_LIMITS.right.max}
              direction={-1}
              onResize={(px) => {
                layout.setSize('right', px);
              }}
              onReset={() => {
                layout.setSize('right', LAYOUT_LIMITS.right.default);
              }}
              label={t('layout.resizeRight')}
            />
            <Inspector />
          </>
        )}
      </div>

      {presentation && <PerfNotes className="stage__notes shell__perf-notes" />}
      {presentation ? (
        <IconButton
          className="shell__exit-presentation"
          icon={Minimize2}
          label={t('layout.exitPresentation')}
          variant="solid"
          size="lg"
          tooltipSide="left"
          onClick={() => {
            layout.setPresentation(false);
          }}
        />
      ) : (
        <StatusBar />
      )}
      {/* The launch page already has its own "AI Teacher" entry: the bubble is for the lab. */}
      {!presentation && !teacher && !landing && <ChatBubble />}
    </div>
  );
}
