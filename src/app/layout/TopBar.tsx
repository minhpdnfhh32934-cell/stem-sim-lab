import {
  House,
  Maximize2,
  Moon,
  PanelLeft,
  PanelRight,
  Redo2,
  Search,
  Settings,
  Sun,
  Undo2,
} from 'lucide-react';
import { memo, type ComponentProps } from 'react';
import { AiStatusPill } from '@/app/ai/AiStatusPill';
import { useT } from '@/app/i18n';
import { goHome, useIsHome, useIsLanding, useIsStudio, useIsTeacher } from '@/app/topics';
import { FileMenu } from '@/app/project/FileMenu';
import { redo, undo, useUndoStore } from '@/app/project/undo';
import type { SettingsDialog } from '@/app/settings/SettingsDialog';
// Its classes are used outside the dialog too (the Basic / Advanced switch, the first run).
import '@/app/settings/settings.css';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { useResolvedTheme } from '@/app/theme/useApplyTheme';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { IconButton } from '@/ui/IconButton';
import { Logo } from '@/ui/Logo';
import { useCommandPalette } from '@/app/command/commands';
import { useLayoutStore } from './layoutStore';
import { ProblemInput } from './ProblemInput';
import { SubjectSwitch } from './SubjectSwitch';
import { useLoaded, type Loaded } from './useLoaded';

const settings: Loaded<ComponentProps<typeof SettingsDialog>> = { Component: null };
const loadSettings = () => import('@/app/settings/SettingsDialog').then((m) => m.SettingsDialog);
const closeSettings = () => {
  useWorkspaceStore.getState().setSettingsOpen(false);
};

export const TopBar = memo(function TopBar() {
  const t = useT();
  const theme = useResolvedTheme();
  const toggleTheme = useSettingsStore((s) => s.toggleTheme);
  const setPresentation = useLayoutStore((s) => s.setPresentation);
  const compactPanel = useLayoutStore((s) => s.compactPanel);
  const setCompactPanel = useLayoutStore((s) => s.setCompactPanel);
  const toggle = (panel: 'library' | 'inspector') => {
    setCompactPanel(compactPanel === panel ? null : panel);
  };
  const settingsOpen = useWorkspaceStore((s) => s.settingsOpen);
  const setSettingsOpen = useWorkspaceStore((s) => s.setSettingsOpen);
  const openSettingsAt = useWorkspaceStore((s) => s.openSettingsAt);
  // Its code (every settings page) loads the first time it is opened.
  const settingsLoaded = useLoaded(
    settings,
    settingsOpen,
    loadSettings,
    t('app.loadFailed'),
    closeSettings,
  );
  const canUndo = useUndoStore((s) => s.canUndo);
  const canRedo = useUndoStore((s) => s.canRedo);

  const teacher = useIsTeacher();
  const studio = useIsStudio();
  const landing = useIsLanding();
  const home = (useIsHome() || landing) && !teacher;

  return (
    <header className="topbar">
      <button
        type="button"
        className="topbar__brand"
        // The name starts with the visible "SimLab" (WCAG 2.5.3, axe label-content-name-mismatch).
        aria-label={t('home.brandLabel', { name: t('app.name') })}
        data-tip={t('home.goHome')}
        data-tip-side="bottom"
        aria-current={home ? 'page' : undefined}
        onClick={goHome}
      >
        <Logo />
        <span className="topbar__brand-text">
          <span className="topbar__name">{t('app.name')}</span>
          <span className="topbar__tagline" aria-hidden="true">
            {t('app.tagline')}
          </span>
        </span>
        <House className="topbar__home-icon" size={15} strokeWidth={1.75} aria-hidden="true" />
      </button>

      {/* Compact window only (layout.css): the library opens as a drawer over the stage. */}
      {!landing && !teacher && (
        <IconButton
          className="topbar__panel-toggle"
          icon={PanelLeft}
          label={t('layout.toggleLibrary')}
          data-tour="library-toggle"
          active={compactPanel === 'library'}
          onClick={() => {
            toggle('library');
          }}
        />
      )}

      {/* Subjects and undo/redo belong to the lab; the AI Teacher page does not use them. */}
      {!landing && !teacher && !studio && <SubjectSwitch />}

      {/* On the home screen the big problem box is the main action; no second one up here. */}
      {home || teacher || studio ? <div className="topbar__spacer" /> : <ProblemInput />}

      <div className="topbar__actions">
        {/* Compact window only: the Inspector (parameters, Science Card) as a drawer. */}
        {!home && !teacher && !studio && (
          <IconButton
            className="topbar__panel-toggle"
            icon={PanelRight}
            label={t('layout.toggleInspector')}
            data-tour="inspector-toggle"
            active={compactPanel === 'inspector'}
            onClick={() => {
              toggle('inspector');
            }}
          />
        )}
        <AiStatusPill
          onClick={(section) => {
            if (section) openSettingsAt(section);
            else setSettingsOpen(true);
          }}
        />
        <IconButton
          className="topbar__optional"
          icon={Search}
          label={t('command.openButton')}
          onClick={() => {
            useCommandPalette.getState().setOpen(true);
          }}
        />
        <span className="topbar__divider" aria-hidden="true" />
        {!teacher && (
          <>
            <IconButton
              className="topbar__optional"
              icon={Undo2}
              label={t('topbar.undo')}
              disabled={!canUndo}
              onClick={() => {
                undo();
              }}
            />
            <IconButton
              className="topbar__optional"
              icon={Redo2}
              label={t('topbar.redo')}
              disabled={!canRedo}
              onClick={() => {
                redo();
              }}
            />
          </>
        )}
        <IconButton
          className="topbar__optional"
          icon={Moon}
          altIcon={Sun}
          showAlt={theme === 'dark'}
          label={t('topbar.toggleTheme')}
          animation="spin"
          onClick={() => {
            toggleTheme(theme);
          }}
        />
        <IconButton
          className="topbar__optional"
          icon={Maximize2}
          label={t('topbar.presentation')}
          onClick={() => {
            setPresentation(true);
          }}
        />
        <FileMenu />
        <IconButton
          icon={Settings}
          label={t('topbar.settings')}
          animation="spin"
          onClick={() => {
            setSettingsOpen(true);
          }}
        />
      </div>

      {settingsLoaded && settings.Component && (
        <settings.Component open={settingsOpen} onClose={closeSettings} />
      )}
    </header>
  );
});
