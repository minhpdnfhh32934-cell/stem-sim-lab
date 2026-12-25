/**
 * Layouts of a biology lesson's 3D view (three.js side: loaded with the lesson's 3D module).
 *
 * - `Bio3DView`: the 3D picture fills the stage; the lesson's chips and controls sit over its
 *   top edge, the 3D/2D switch, the lesson's tools and "Đặt lại góc nhìn" in the top-right
 *   corner, a picked part's card on the right, a caption and any playback controls at the bottom. The camera keeps the subject clear of all of them.
 * - `Bio3DFigureBody`: a 3D figure block at the top of a lesson's page of text and tables, with
 *   the same top-right corner as every 3D view: the 3D/2D switch, the lesson's tools (the name
 *   labels' toggle), then "Đặt lại góc nhìn".
 */
import { ChevronDown, ChevronUp, Focus } from 'lucide-react';
import { useId, useRef, useState, type ReactNode } from 'react';
import { useT } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { IconButton } from '@/ui/IconButton';
import { L } from '../common';
import { Bio3DCanvas, type Bio3DCameraMode, type Bio3DFollowCamera } from './Bio3DCanvas';
import type { LookPreset } from '@/ui/three/lighting';
import type { Bio3DScene, SceneKit, Vec3 } from './kit';
import type { Bio3DLesson } from './prefs';
import type { RendererFactory } from './renderer';
import { Bio3DSwitch } from './switch';
import '../bio.css';

export interface SceneSpec {
  build: (kit: SceneKit) => Bio3DScene;
  /** Changes whenever the model's inputs change (the scene is rebuilt). */
  buildKey: string;
  /** What the picture shows now (accessible name). */
  label: string;
  time?: number;
  /** The exact time while the lesson plays (`Bio3DCanvasProps.clock`). */
  clock?: (() => number) | undefined;
  /** A new engine frame (`Bio3DCanvasProps.frame`): the scene is moved again at the same time. */
  frame?: number;
  running?: boolean;
  /** Optional camera that follows a moving body; omitted views keep their fitted overview. */
  cameraMode?: Bio3DCameraMode;
  followCamera?: Bio3DFollowCamera;
  viewDir?: Vec3;
  /** A real place: the height the camera stands at (`Bio3DCanvasProps.eye`). */
  eye?: number | undefined;
  aspect?: number;
  /** Light preset (habitats: outdoor). */
  look?: LookPreset;
  /** A tap on the picture: the id of what the scene's `pick` hit, or null. */
  onPick?: (id: string | null) => void;
  /** The picked part's id (the scene marks it). */
  selected?: string | null;
  /** The scene's named framing (`Bio3DScene.frames`, e.g. a close-up); default: the whole subject. */
  view?: string;
  /** Texts of the scene's name callouts by id; null or absent: none drawn. */
  callouts?: Readonly<Record<string, string>> | null;
}

function ResetView({ onReset }: { onReset: () => void }) {
  const Lz = useLocalized();
  return (
    <IconButton
      icon={Focus}
      size="lg"
      label={Lz(L('Đặt lại góc nhìn', 'Reset view'))}
      tooltipSide="left"
      onClick={onReset}
    />
  );
}

function ExpandableCaption({ caption, summary }: { caption: ReactNode; summary: ReactNode }) {
  const t = useT();
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  return (
    <p
      className={`bio3d__caption bio3d__caption--compact${expanded ? ' bio3d__caption--expanded' : ''}`}
    >
      <span className="bio3d__caption-text" aria-hidden="true">
        {expanded ? caption : summary}
      </span>
      <span id={id} className="sr-only">
        {caption}
      </span>
      <IconButton
        icon={expanded ? ChevronUp : ChevronDown}
        size="lg"
        className="bio3d__caption-toggle"
        label={t(expanded ? 'sim3d.placeCaption.showShort' : 'sim3d.placeCaption.showFull')}
        aria-expanded={expanded}
        aria-controls={id}
        onClick={() => {
          setExpanded((value) => !value);
        }}
      />
    </p>
  );
}

export function Bio3DView({
  lesson,
  scene,
  top,
  tools,
  bottom,
  info,
  caption,
  captionSummary,
  sideInset = 'corner',
  className,
  createRenderer,
}: {
  lesson: Bio3DLesson;
  scene: SceneSpec;
  /** The lesson's chips and buttons (the same as over its 2D picture). */
  top?: ReactNode;
  /** The lesson's buttons in the corner, between the switch and "Đặt lại góc nhìn". */
  tools?: ReactNode;
  /** Playback or step controls under the picture. */
  bottom?: ReactNode;
  /** The picked part's card (right, between the top and the bottom rows). */
  info?: ReactNode;
  /** Extra class of the view (a lesson's own layout). */
  className?: string;
  /** What the picture shows and what in it is illustration. */
  caption?: ReactNode;
  /** Optional one-line place caption; expands to `caption` and keeps the full text screen-reader accessible. */
  captionSummary?: ReactNode;
  /** Reserve the top row for controls that sit in the top-right corner. */
  sideInset?: 'corner' | 'top';
  createRenderer?: RendererFactory;
}) {
  const hudRef = useRef<HTMLDivElement>(null);
  const [reset, setReset] = useState(0);
  return (
    <div className={`bio-view bio3d${className ? ` ${className}` : ''}`} data-lesson={lesson}>
      <Bio3DCanvas
        lesson={lesson}
        {...scene}
        hudRef={hudRef}
        resetNonce={reset}
        {...(createRenderer ? { createRenderer } : {})}
      />
      <div ref={hudRef} className="bio3d__hud">
        <div className="chem-overlay bio3d__top" data-inset="top">
          {top}
        </div>
        <div className="bio3d__side" data-inset={sideInset}>
          {tools}
          <ResetView
            onReset={() => {
              setReset((n) => n + 1);
            }}
          />
          <Bio3DSwitch lesson={lesson} />
        </div>
        {info}
        {(bottom !== undefined || caption !== undefined) && (
          <div className="bio3d__bottom" data-inset="bottom">
            {bottom}
            {caption !== undefined &&
              (captionSummary !== undefined ? (
                <ExpandableCaption caption={caption} summary={captionSummary} />
              ) : (
                <p className="bio3d__caption">{caption}</p>
              ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function Bio3DFigureBody({
  lesson,
  scene,
  top,
  bottom,
  info,
  caption,
  className,
  tools,
  createRenderer,
}: {
  lesson: Bio3DLesson;
  scene: SceneSpec;
  /** Chips over the figure's top edge (left of the switch). */
  top?: ReactNode;
  /** The lesson's buttons in the corner, between the switch and "Đặt lại góc nhìn". */
  tools?: ReactNode;
  /** Playback or step controls under the picture. */
  bottom?: ReactNode;
  /** The picked part's card (right, between the top and the bottom rows). */
  info?: ReactNode;
  caption?: ReactNode;
  /** Extra class of the figure block (a lesson's own height). */
  className?: string;
  createRenderer?: RendererFactory;
}) {
  const hudRef = useRef<HTMLDivElement>(null);
  const [reset, setReset] = useState(0);
  return (
    <div className={`bio3d-figure bio3d${className ? ` ${className}` : ''}`} data-lesson={lesson}>
      <Bio3DCanvas
        lesson={lesson}
        {...scene}
        hudRef={hudRef}
        resetNonce={reset}
        {...(createRenderer ? { createRenderer } : {})}
      />
      <div ref={hudRef} className="bio3d__hud">
        {top !== undefined && (
          <div className="chem-overlay bio3d__top" data-inset="top">
            {top}
          </div>
        )}
        <div className="bio3d__side" data-inset="corner">
          {tools}
          <ResetView
            onReset={() => {
              setReset((n) => n + 1);
            }}
          />
          <Bio3DSwitch lesson={lesson} />
        </div>
        {info}
        {(bottom !== undefined || caption !== undefined) && (
          <div className="bio3d__bottom" data-inset="bottom">
            {bottom}
            {caption !== undefined && <p className="bio3d__caption">{caption}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
