import { Disposables } from '../../core/EventBus';
import type { GameSystem } from '../../core/SystemRunner';
import type { Game } from '../../game/Game';
import {
  DEVICE_MODES,
  LOOK_SENSITIVITIES,
  type DeviceMode,
  type LookSensitivity,
} from '../../persistence/settings';
import { VIEW_BOB_LEVELS, type ViewBobLevel } from '../../gameplay/player/viewBob';
import { RUN_MODES, type RunMode } from '../../core/config';
import { detectDevice, type DeviceKind } from '../device';
import { askTilt, tiltAvailable } from '../tilt';
import { el } from './dom';
import { radio } from './settings';

/** A slider over the sensitivity steps (its value an index), with the step shown beside it. */
function stepSlider(id: string): {
  row: HTMLLabelElement;
  input: HTMLInputElement;
  name: HTMLElement;
  out: HTMLOutputElement;
} {
  const input = el('input', 'menu-volume');
  input.type = 'range';
  input.min = '0';
  input.max = String(LOOK_SENSITIVITIES.length - 1);
  input.step = '1';
  input.id = id;
  const out = el('output', 'menu-volume-value');
  out.htmlFor.add(id);
  const name = el('span', 'menu-field-label');
  const row = el('label', 'menu-volume-row');
  row.append(name, input, out);
  return { row, input, name, out };
}

const stepOf = (input: HTMLInputElement): LookSensitivity | undefined =>
  LOOK_SENSITIVITIES[Number(input.value)];
const indexOf = (value: LookSensitivity) => String(LOOK_SENSITIVITIES.indexOf(value));

/**
 * The settings' Controls (2026-11-12): the look sensitivity for every device (the mouse, a finger's
 * drag, a gamepad's stick); on a phone or tablet, looking by tilting it (the gyroscope), how far,
 * and reversed. The gyroscope is given only to a secure page (https, or the game on this device
 * itself): opened over the LAN address it is unavailable, and the switch says so. A line names
 * the gamepad's buttons. First, how the game is played here (Phú 2026-11-30): as the device is
 * found, as a computer or as a phone or tablet; the controls are built at start, so a change offers
 * to start again (the page reloads; leaving it saves the game).
 */
export class ControlSettings implements GameSystem {
  readonly id = 'control-settings';
  private readonly root = el('fieldset', 'menu-choice');
  private readonly legend = el('legend');
  private readonly mode = el('fieldset', 'menu-choice settings-device');
  private readonly modeLegend = el('legend');
  private readonly modeNames = DEVICE_MODES.map(() => el('span'));
  private readonly modeHelp = el('p', 'menu-help');
  /** Shown while the mode chosen gives other controls than the ones the game started with. */
  private readonly restart = el('div', 'settings-device-restart');
  private readonly restartText = el('span');
  private readonly restartButton = el('button', 'menu-button primary');
  private readonly look = stepSlider('settings-look-sensitivity');
  private readonly tilt = el('div', 'menu-field');
  private readonly tiltBox = el('input');
  private readonly tiltName = el('span');
  private readonly tiltHelp = el('p', 'menu-help');
  private readonly tiltSpeed = stepSlider('settings-tilt-sensitivity');
  private readonly invertBox = el('input');
  private readonly invertName = el('span');
  /** How the player runs (owner, 2026-12-18): by itself (the run key walks) or holding the run key. */
  private readonly run = el('fieldset', 'menu-choice settings-run-mode');
  private readonly runLegend = el('legend');
  private readonly runNames = RUN_MODES.map(() => el('span'));
  private readonly runInputs: HTMLInputElement[] = [];
  /** The view's bob with the steps (owner, 2026-12-08): full, reduced or off. */
  private readonly bob = el('fieldset', 'menu-choice settings-view-bob');
  private readonly bobLegend = el('legend');
  private readonly bobNames = VIEW_BOB_LEVELS.map(() => el('span'));
  private readonly bobInputs: HTMLInputElement[] = [];
  private readonly bobHelp = el('p', 'menu-help');
  /** Taking damage from a fall shows (owner, 2026-12-10): on or off, beside the view bob. */
  private readonly hurtBox = el('input');
  private readonly hurtName = el('span');
  private readonly hurtHelp = el('p', 'menu-help');
  private readonly padHelp = el('p', 'menu-help');
  private readonly subscriptions = new Disposables();

  constructor(
    private readonly game: Game,
    private readonly settings: {
      addSection(section: HTMLElement): void;
      selector(group: HTMLFieldSetElement): void;
    },
    /** The controls the game started with, and the mode they came from. */
    private readonly device: DeviceKind,
    private readonly startMode: DeviceMode,
    /** Remembers the mode chosen for the next start. */
    private readonly saveMode: (mode: DeviceMode) => void,
  ) {}

  init(): void {
    const { game } = this;
    this.legend.dataset.icon = '⌖';
    this.root.dataset.section = 'controls';
    this.modeHelp.id = 'settings-device-help';
    this.mode.setAttribute('aria-describedby', this.modeHelp.id);
    this.mode.append(this.modeLegend);
    DEVICE_MODES.forEach((mode, i) => {
      const name = this.modeNames[i] ?? el('span');
      this.mode.append(
        radio('device-mode', mode, mode === this.startMode, name, () => {
          this.saveMode(mode);
          this.restart.hidden = detectDevice(mode) === this.device;
        }),
      );
    });
    this.mode.append(this.modeHelp);
    this.settings.selector(this.mode);
    this.restartButton.type = 'button';
    this.restartButton.addEventListener('click', () => location.reload());
    this.restart.hidden = true;
    this.restart.append(this.restartText, this.restartButton);
    this.root.append(this.legend, this.mode, this.restart, this.look.row);
    this.look.input.addEventListener('input', () => {
      const value = stepOf(this.look.input);
      if (value !== undefined) game.setControl('lookSensitivity', value);
    });
    this.run.append(this.runLegend);
    RUN_MODES.forEach((mode, i) => {
      const option = radio(
        'run-mode',
        mode,
        mode === game.controls.runMode,
        this.runNames[i] ?? el('span'),
        () => game.setControl('runMode', mode),
      );
      const input = option.querySelector('input');
      if (input) this.runInputs.push(input);
      this.run.append(option);
    });
    this.settings.selector(this.run);
    this.root.append(this.run);
    this.bobHelp.id = 'settings-view-bob-help';
    this.bob.setAttribute('aria-describedby', this.bobHelp.id);
    this.bob.append(this.bobLegend);
    VIEW_BOB_LEVELS.forEach((level, i) => {
      const option = radio(
        'view-bob',
        level,
        level === game.controls.viewBob,
        this.bobNames[i] ?? el('span'),
        () => game.setControl('viewBob', level),
      );
      const input = option.querySelector('input');
      if (input) this.bobInputs.push(input);
      this.bob.append(option);
    });
    this.bob.append(this.bobHelp);
    this.settings.selector(this.bob);
    this.root.append(this.bob);
    const hurt = el('label', 'menu-option');
    this.hurtBox.type = 'checkbox';
    this.hurtBox.id = 'settings-hurt-effect';
    this.hurtHelp.id = 'settings-hurt-effect-help';
    this.hurtBox.setAttribute('aria-describedby', this.hurtHelp.id);
    this.hurtBox.addEventListener('change', () =>
      game.setControl('hurtEffect', this.hurtBox.checked),
    );
    hurt.append(this.hurtBox, this.hurtName);
    this.root.append(hurt, this.hurtHelp);
    if (this.device !== 'computer') {
      const row = el('label', 'menu-option');
      this.tiltBox.type = 'checkbox';
      this.tiltBox.id = 'settings-tilt-look';
      this.tiltHelp.id = 'settings-tilt-help';
      this.tiltBox.setAttribute('aria-describedby', this.tiltHelp.id);
      this.tiltBox.disabled = !tiltAvailable();
      // iOS asks for the motion sensors from this tap: refused, it stays off.
      this.tiltBox.addEventListener('change', () => {
        if (!this.tiltBox.checked) {
          game.setControl('tiltLook', false);
          return;
        }
        void askTilt().then((granted) => {
          game.setControl('tiltLook', granted);
          if (!granted) this.tiltBox.checked = false;
        });
      });
      row.append(this.tiltBox, this.tiltName);
      const invert = el('label', 'menu-option');
      this.invertBox.type = 'checkbox';
      this.invertBox.addEventListener('change', () =>
        game.setControl('tiltInvert', this.invertBox.checked),
      );
      invert.append(this.invertBox, this.invertName);
      this.tiltSpeed.input.addEventListener('input', () => {
        const value = stepOf(this.tiltSpeed.input);
        if (value !== undefined) game.setControl('tiltSensitivity', value);
      });
      this.tilt.append(row, this.tiltHelp, this.tiltSpeed.row, invert);
      this.root.append(this.tilt);
    }
    this.root.append(this.padHelp);
    // Worded before it is added: the settings name its tab from the legend as it arrives (added
    // first, the Controls tab stayed blank until the language changed).
    this.words();
    this.show();
    this.settings.addSection(this.root);
    this.subscriptions.add(game.events.subscribe('LanguageChanged', () => this.words()));
    this.subscriptions.add(
      game.events.subscribe('ControlSettingsChanged', () => {
        this.show();
        this.words(); // the gamepad's line follows the run mode
      }),
    );
  }

  dispose(): void {
    this.subscriptions.dispose();
    this.root.remove();
  }

  private show(): void {
    const c = this.game.controls;
    this.look.input.value = indexOf(c.lookSensitivity);
    this.look.out.textContent = `${c.lookSensitivity}×`;
    this.tiltBox.checked = c.tiltLook;
    this.tiltSpeed.input.value = indexOf(c.tiltSensitivity);
    this.tiltSpeed.out.textContent = `${c.tiltSensitivity}×`;
    this.tiltSpeed.input.disabled = !c.tiltLook;
    this.invertBox.checked = c.tiltInvert;
    this.invertBox.disabled = !c.tiltLook;
    for (const input of this.runInputs) input.checked = input.value === c.runMode;
    for (const input of this.bobInputs) input.checked = input.value === c.viewBob;
    this.hurtBox.checked = c.hurtEffect;
  }

  private words(): void {
    const t = this.game.texts;
    this.legend.textContent = t.ui('menu.controls', 'Controls');
    this.modeLegend.textContent = t.ui('menu.deviceMode', 'Play as');
    const modeNames: Record<DeviceMode, string> = {
      auto: t.ui('menu.deviceAuto', 'Automatic'),
      computer: t.ui('menu.deviceComputer', 'Computer'),
      mobile: t.ui('menu.deviceMobile', 'Phone or tablet'),
    };
    DEVICE_MODES.forEach((mode, i) => {
      const name = this.modeNames[i];
      if (name) name.textContent = modeNames[mode];
    });
    this.modeHelp.textContent = t.ui(
      'menu.deviceHelp',
      'Automatic: as this device is found. Computer: keyboard and mouse. Phone or tablet: touch buttons on the screen. A change applies when the game starts again.',
    );
    this.restartText.textContent = t.ui(
      'menu.deviceRestartText',
      'The game starts again to change the controls; your progress is saved first.',
    );
    this.restartButton.textContent = t.ui('menu.deviceRestart', 'Restart now');
    this.look.name.textContent = t.ui('menu.lookSensitivity', 'Look sensitivity');
    this.tiltName.textContent = t.ui('menu.tiltLook', 'Look by tilting the device');
    this.tiltHelp.textContent = tiltAvailable()
      ? t.ui(
          'menu.tiltHelp',
          'Turn and tilt the phone or tablet to look round, as well as dragging a finger.',
        )
      : t.ui(
          'menu.tiltUnavailable',
          'Not available here: the browser gives the gyroscope only to a secure page (https). Opened by the computer’s address on the network, the game cannot use it; dragging a finger still looks round.',
        );
    this.tiltSpeed.name.textContent = t.ui('menu.tiltSensitivity', 'Tilt sensitivity');
    this.invertName.textContent = t.ui('menu.tiltInvert', 'Reverse the tilt');
    this.runLegend.textContent = t.ui('menu.runMode', 'Movement');
    const runNames: Record<RunMode, string> = {
      auto: t.ui('menu.runModeAuto', 'Run automatically (hold Shift to walk)'),
      hold: t.ui('menu.runModeHold', 'Hold Shift to run'),
    };
    RUN_MODES.forEach((mode, i) => {
      const name = this.runNames[i];
      if (name) name.textContent = runNames[mode];
    });
    this.bobLegend.textContent = t.ui('menu.viewBob', 'View bob while moving');
    const bobNames: Record<ViewBobLevel, string> = {
      full: t.ui('menu.viewBobFull', 'Full'),
      reduced: t.ui('menu.viewBobReduced', 'Reduced'),
      off: t.ui('menu.viewBobOff', 'Off'),
    };
    VIEW_BOB_LEVELS.forEach((level, i) => {
      const name = this.bobNames[i];
      if (name) name.textContent = bobNames[level];
    });
    this.bobHelp.textContent = t.ui(
      'menu.viewBobHelp',
      'The view rises, falls and sways a little with each step, more when running. Reduced or Off if it makes you uncomfortable; aiming is never moved by it.',
    );
    this.hurtName.textContent = t.ui('menu.hurtEffect', 'Hurt effect');
    this.hurtHelp.textContent = t.ui(
      'menu.hurtEffectHelp',
      'A hard fall (slipping on something round) reddens the screen’s edges, jolts and blurs the view for a moment, and the view sways as you get up. The jolt and sway follow the view bob setting.',
    );
    this.padHelp.textContent =
      this.game.controls.runMode === 'auto'
        ? t.ui(
            'menu.gamepadHelpAuto',
            'A gamepad works too: left stick runs (pressed in, or LB, walks), right stick looks (pressed in: 3D model while holding), A use, B view 3D model / more, X put away, Y bag, RT throw, LT look closer, RB pour, d-pad left/right the hotbar, up the phone, down Explain, View tasks, Start pause.',
          )
        : t.ui(
            'menu.gamepadHelp',
            'A gamepad works too: left stick walks (pressed in, or LB, runs), right stick looks (pressed in: 3D model while holding), A use, B view 3D model / more, X put away, Y bag, RT throw, LT look closer, RB pour, d-pad left/right the hotbar, up the phone, down Explain, View tasks, Start pause.',
          );
  }
}
