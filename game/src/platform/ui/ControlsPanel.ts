import type { GameConfig } from '../../core/config';
import type { Texts } from '../../core/i18n';
import type { ControlSettings, Game } from '../../game/Game';
import { EMBEDDED, simlabGame } from '../net/simlabHost';
import { el, keyLabel } from './dom';

type Bindings = GameConfig['input']['bindings'];

/** One row: what to press (keys, each a list of alternatives) and what it does. */
interface Row {
  readonly keys: (b: Bindings, t: Texts) => readonly string[];
  readonly does: (t: Texts, controls: Readonly<ControlSettings>) => string;
}

const first = (codes: readonly string[], t: Texts) => keyLabel(codes[0], t);

/**
 * The game's controls, as the configured bindings make them (`config.input.bindings`), in four
 * groups. Esc and the mouse wheel are not bindings: the pause menu and the hotbar listen to them.
 */
const GROUPS: readonly { title: (t: Texts) => string; rows: readonly Row[] }[] = [
  {
    title: (t) => t.ui('controls.movement', 'Movement'),
    rows: [
      {
        keys: (b, t) =>
          [b.moveForward, b.moveLeft, b.moveBack, b.moveRight].map((c) => first(c, t)),
        does: (t) => t.ui('controls.move', 'Move (or the arrow keys)'),
      },
      {
        keys: (b, t) => [first(b.run, t)],
        // With auto-run (the default) moving runs, and the key held walks.
        does: (t, c) =>
          c.runMode === 'auto'
            ? t.ui('controls.walk', 'Walk, held (moving runs by itself)')
            : t.ui('controls.run', 'Run, held'),
      },
      { keys: (b, t) => [first(b.jump, t)], does: (t) => t.ui('controls.jump', 'Jump') },
      {
        keys: (_, t) => [t.ui('key.mouse', 'Mouse')],
        does: (t) => t.ui('controls.look', 'Look around (click the view first)'),
      },
    ],
  },
  {
    title: (t) => t.ui('controls.interaction', 'Interaction'),
    rows: [
      {
        keys: (b, t) => [first(b.interact, t)],
        does: (t) =>
          t.ui('controls.interact', 'The action shown at the crosshair: open, use, grab, a door'),
      },
      {
        keys: (b, t) => [first(b.secondary, t)],
        does: (t) =>
          t.ui(
            'controls.secondary',
            'Aimed at equipment: view its 3D model and info; else the other action shown',
          ),
      },
      {
        keys: (b, t) => [first(b.examine, t)],
        does: (t) =>
          t.ui(
            'controls.examine',
            'Holding a piece: view its 3D model, what it is, what it does and how it is used (G/F or Esc closes)',
          ),
      },
      {
        keys: (b, t) => [first(b.throw, t)],
        does: (t) => t.ui('controls.throw', 'Throw what you hold, when it can be thrown'),
      },
      {
        keys: (b, t) => b.pour.map((c) => first([c], t)),
        does: (t) =>
          t.ui(
            'controls.pour',
            'Held down: pour or squeeze the glassware you hold; with a stoppered vessel, turn it over',
          ),
      },
      {
        keys: (b, t) => b.inspect.map((c) => first([c], t)),
        does: (t) =>
          t.ui('controls.inspect', 'Held down: look closely (narrower view, slower mouse)'),
      },
    ],
  },
  {
    title: (t) => t.ui('controls.inventory', 'Inventory'),
    rows: [
      {
        keys: (b, t) => [first(b.stow, t)],
        does: (t) =>
          t.ui(
            'controls.stow',
            'Put away what you hold; with free hands, take out the selected item',
          ),
      },
      {
        keys: (b, t) => [`${first(b.hotbar1, t)}–${first(b.hotbar9, t)}`],
        does: (t) => t.ui('controls.hotbar', 'Choose a hotbar slot'),
      },
      {
        keys: (_, t) => [t.ui('key.wheel', 'Wheel')],
        does: (t) =>
          t.ui(
            'controls.wheel',
            'Turn what you hold, or the apparatus you aim at, 15°; else the next or previous hotbar slot',
          ),
      },
      {
        keys: (b, t) => [first(b.inventory, t)],
        does: (t) => t.ui('controls.panel', 'Open or close the inventory'),
      },
      {
        keys: (b, t) => [first(b.tasks, t)],
        does: (t) => t.ui('controls.tasks', 'The guide you follow: see it, or stop it'),
      },
      {
        keys: (b, t) => [first(b.explain, t)],
        does: (t) =>
          t.ui('controls.explain', 'By an experiment: its parts named, its principle step by step'),
      },
      {
        keys: (b, t) => [first(b.phone, t)],
        does: (t) =>
          t.ui('controls.phone', 'Take your phone out or put it away (call 114 for a fire)'),
      },
    ],
  },
  {
    title: (t) => t.ui('controls.room', 'In a LAN room'),
    rows: [
      {
        keys: (b, t) => [first(b.chat, t)],
        does: (t) => t.ui('controls.chat', 'Chat: type a line to the room, Enter sends it'),
      },
      // Inside SimLab there is no voice (simlabHost.ts): no "hold to talk" row.
      ...(EMBEDDED
        ? []
        : [
            {
              keys: (b: Bindings, t: Texts) => [first(b.talk, t)],
              does: (t: Texts) =>
                t.ui('controls.talk', 'Hold to talk: the players near you hear you'),
            },
          ]),
    ],
  },
  {
    title: (t) => t.ui('controls.system', 'System'),
    rows: [
      {
        keys: () => ['Esc'],
        does: (t) => t.ui('controls.pause', 'Pause, or close an open panel'),
      },
    ],
  },
];

/** Where SimLab offers hand control by camera: the signs it reads (src/input/hand/play.ts). */
const HANDS = {
  title: (t: Texts) =>
    t.ui('controls.hands', 'By hand, with the camera (start it in the pause menu, Esc)'),
  rows: [
    {
      keys: (_: Bindings, t: Texts) => [t.ui('key.finger', 'Index finger up')],
      does: (t: Texts) =>
        t.ui(
          'controls.handWalk',
          'Walk forward; the hand up and aside walks and turns, out to a side turns on the spot, straight up runs; let it down out of the picture to stop',
        ),
    },
    {
      keys: (_: Bindings, t: Texts) => [t.ui('key.vSign', 'Index and middle fingers up (V)')],
      does: (t: Texts) =>
        t.ui(
          'controls.handBack',
          'Step back from where the V was raised; keep it in the middle to back up straight, move it to one side to turn on the spot, or up and aside to back up and turn; never run backward',
        ),
    },
    {
      keys: (_: Bindings, t: Texts) => [t.ui('key.openHand', 'Open hand')],
      does: (t: Texts) => t.ui('controls.handLook', 'Look round: move the hand that way'),
    },
    {
      keys: (_: Bindings, t: Texts) => [t.ui('key.fist', 'Fist')],
      does: (t: Texts) =>
        t.ui(
          'controls.handUse',
          'Like E: grab, use, a door (open the hand first); where a thing can do more, press one of the buttons that appear; holding something, close and open the hand to put it down. Closed on a part that slides, it drags the part along until it opens',
        ),
    },
    {
      keys: (_: Bindings, t: Texts) => [t.ui('key.fistSwing', 'Swing the fist')],
      does: (t: Texts) =>
        t.ui(
          'controls.handSwing',
          'Trial: push it forward to throw, sideways to change the item slot, up to jump',
        ),
    },
    {
      keys: (_: Bindings, t: Texts) => [t.ui('key.handPanel', 'Hand, with a panel open')],
      does: (t: Texts) =>
        t.ui(
          'controls.handPanel',
          'A pointer: make a fist to press, open the hand to let go, keep it closed and move it up or down to scroll; no walking, looking or E',
        ),
    },
  ],
};

/** Development builds only: the developer panel's key. */
const DEVELOPER = {
  title: (t: Texts) => t.ui('controls.developer', 'Development'),
  rows: [
    {
      keys: (b: Bindings, t: Texts) => [first(b.toggleDebug, t)],
      does: (t: Texts) => t.ui('controls.debug', 'Developer panel'),
    },
  ],
};

/**
 * The controls, group by group, in the current language: the main menu's dialog and the pause
 * menu show the same.
 */
export function controlGroups(game: Game): HTMLElement[] {
  const { config, texts: t } = game;
  // A phone or tablet plays by touch (TouchControls): its guide, not the keyboard's keys.
  const device = document.documentElement.dataset.device;
  const touch = device === 'phone' || device === 'tablet';
  const draw = (group: (typeof GROUPS)[number]) => {
    const list = el('dl', 'controls-list');
    for (const row of group.rows) {
      const keys = el('dt', 'controls-keys');
      keys.append(...row.keys(config.input.bindings, t).map((k) => el('kbd', undefined, k)));
      list.append(keys, el('dd', 'controls-does', row.does(t, game.controls)));
    }
    const section = el('section', 'controls-group');
    section.append(el('h3', 'controls-group-title', group.title(t)), list);
    return section;
  };
  const keys = touch
    ? touchGroups(t)
    : [...GROUPS, ...(config.debug.enabled ? [DEVELOPER] : [])].map(draw);
  const hand = simlabGame()?.hand;
  if (!hand) return keys;
  const signs = draw(HANDS);
  signs.classList.add('controls-signs');
  // First while the camera is on: its panel lies over the last ones in the pause menu.
  return hand.on() ? [signs, ...keys] : [...keys, signs];
}

/**
 * The controls reference opened from the main menu: a modal dialog (the page's own `<dialog>`:
 * it keeps the focus inside, Esc closes it, the focus goes back to the button that opened it).
 * Texts follow the language through `show`, like every menu text.
 */
export class ControlsPanel {
  readonly root = el('dialog', 'controls-dialog');
  private readonly groups = el('div', 'controls-groups');

  constructor(
    private readonly game: Game,
    show: (element: HTMLElement, text: () => string) => HTMLElement,
  ) {
    const t = game.texts;
    const title = show(el('h2', 'controls-title'), () => t.ui('controls.title', 'Controls'));
    title.id = 'controls-title';
    this.root.setAttribute('aria-labelledby', title.id);
    const close = show(el('button', 'menu-button controls-close'), () =>
      t.ui('controls.close', 'Close'),
    );
    close.addEventListener('click', () => this.root.close());
    const head = el('header', 'controls-head');
    head.append(title, close);

    this.root.append(head, this.groups);
    this.render();
    // A click on the backdrop (outside the dialog's box) closes it too.
    this.root.addEventListener('click', (event) => {
      if (event.target === this.root) this.root.close();
    });
  }

  /** The groups and their rows in the current language (the menu calls it when that changes). */
  render(): void {
    this.groups.replaceChildren(...controlGroups(this.game));
  }

  get open(): boolean {
    return this.root.open;
  }

  show(): void {
    if (this.root.open) return;
    this.render(); // the run key's row follows the run mode
    this.root.showModal();
  }
}

/** The touch controls (a phone or tablet), in the keys' layout: what to touch, what it does. */
function touchGroups(t: Texts): HTMLElement[] {
  const groups: [string, [string, string][]][] = [
    [
      t.ui('controls.movement', 'Movement'),
      [
        [
          t.ui('touch.guideStick', 'Left thumb'),
          t.ui(
            'touch.guideStickDoes',
            'Walk: push the stick as far as you want to go fast; at its edge, run',
          ),
        ],
        [
          t.ui('touch.guideDrag', 'Drag'),
          t.ui('touch.guideDragDoes', 'Look round: drag a finger anywhere free on the screen'),
        ],
        [
          t.ui('touch.guideTilt', 'Tilt'),
          t.ui(
            'touch.guideTiltDoes',
            'Look by tilting the device: Settings → Controls (needs a secure https page)',
          ),
        ],
      ],
    ],
    [
      t.ui('controls.interaction', 'Interaction'),
      [
        [
          'E',
          t.ui('touch.guideUse', 'Use what the dot in the middle points at: open, take, sit, talk'),
        ],
        [
          'G',
          t.ui(
            'touch.guideMore',
            'Aimed at equipment: view 3D model and info; else its other action',
          ),
        ],
        ['F', t.ui('touch.guideExamine', 'Holding a piece: view its 3D model and use')],
        ['⤴', t.ui('touch.guideThrow', 'Throw what you hold')],
        ['R', t.ui('touch.guidePour', 'Hold: pour the glassware you hold')],
        ['C', t.ui('touch.guideCloser', 'Hold: look closer')],
      ],
    ],
    [
      t.ui('controls.inventory', 'Inventory'),
      [
        [
          'Q',
          t.ui(
            'touch.guideStow',
            'Put away what you hold; with free hands, take out the chosen item',
          ),
        ],
        [
          t.ui('touch.guideSlot', 'Tap a slot'),
          t.ui('touch.guideSlotDoes', 'Choose an item on the hotbar'),
        ],
        [
          'I · T · H · P',
          t.ui('touch.guideTop', 'Bag · tasks · Explain · phone (a keypad dials 114)'),
        ],
        ['II', t.ui('touch.guidePause', 'Pause; a dialog or panel is tapped as it is')],
      ],
    ],
  ];
  return groups.map(([title, rows]) => {
    const list = el('dl', 'controls-list');
    for (const [keys, does] of rows) {
      const dt = el('dt', 'controls-keys');
      dt.append(el('kbd', undefined, keys));
      list.append(dt, el('dd', 'controls-does', does));
    }
    const section = el('section', 'controls-group');
    section.append(el('h3', 'controls-group-title', title), list);
    return section;
  });
}
