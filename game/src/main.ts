import './platform/ui/styles.css';
import { FrameClock } from './core/FrameClock';
import { Logger } from './core/Logger';
import { loadDeviceMode, saveDeviceMode } from './persistence/settings';
import { AudioLoader } from './platform/audio/AudioLoader';
import { BootError, Game } from './game/Game';
import { SUBJECTS } from './game/progressSummary';
import { BrowserInput } from './platform/BrowserInput';
import { AppIntro, type IntroPhases } from './platform/ui/AppIntro';
import { detectDevice } from './platform/device';
import { GamepadInput } from './platform/gamepad';
import { markMotion } from './platform/motion';
import { HandInput } from './platform/handInput';
import { HandCursor } from './platform/handCursor';
import { TiltLook } from './platform/tilt';
import { ControlSettings } from './platform/ui/ControlSettings';
import { prefersReducedMotion } from './platform/render/assemblyHandTimeline';
import { RendererHost, webgl2Gpu } from './platform/render/RendererHost';
import { createRunHistoryDb } from './platform/runHistoryDb';
import { createBrowserStorage } from './platform/storage';
import { DebugPanel } from './platform/ui/DebugPanel';
import { PerfOverlay } from './platform/ui/PerfOverlay';
import { el } from './platform/ui/dom';
import { HandChoiceView } from './platform/ui/HandChoice';
import { Hud } from './platform/ui/Hud';
import { InventoryView } from './platform/ui/InventoryView';
import { LaptopView } from './platform/ui/LaptopView';
import { TabletPanel } from './platform/ui/tablet/TabletPanel';
import { OverheardView } from './platform/ui/OverheardView';
import { EmergencyCaptions } from './platform/ui/EmergencyCaptions';
import { TaskPanel } from './platform/ui/TaskPanel';
import { WallScreenPanel } from './platform/ui/WallScreenPanel';
import { TouchControls } from './platform/ui/TouchControls';
import { DialogueView } from './platform/ui/DialogueView';
import { ExplainView } from './platform/ui/ExplainView';
import { AssemblyView } from './platform/ui/AssemblyView';
import { InspectView } from './platform/ui/InspectView';
import { PaperView } from './platform/ui/PaperView';
import { TestSetupView } from './platform/ui/TestSetupView';
import { MainMenu } from './platform/ui/MainMenu';
import { PauseMenu } from './platform/ui/PauseMenu';
import { SettingsPanel } from './platform/ui/settings';
import { WorkspaceLoader } from './platform/ui/workspace/WorkspaceLoader';
import { LanRooms } from './platform/net/LanRooms';
import { VoiceChat } from './platform/net/VoiceChat';
import { EMBEDDED, simlabGame } from './platform/net/simlabHost';
import { ChatView } from './platform/ui/ChatView';
import { emulatePointerLockUnderAutomation } from './platform/automationPointerLock';
import { WorldAhead } from './platform/worldAhead';

// Under automation the page's pointer lock never confines the machine's own cursor (before
// anything can ask for a lock).
emulatePointerLockUnderAutomation(window);

/** Longest frame step; after a stall (tab hidden, breakpoint) the game slows instead of jumping. */
const MAX_FRAME_S = 0.1;

async function start(app: HTMLElement, opening: IntroPhases, gpu: string | null): Promise<void> {
  const { storage, persistent } = createBrowserStorage();
  // A computer plays with keyboard and mouse; a phone or tablet gets touch controls (2026-11-12),
  // unless the player chose one or the other in Settings (2026-11-30).
  const deviceMode = loadDeviceMode(storage, Logger.create('warn').child('Settings'));
  const device = detectDevice(deviceMode);
  document.documentElement.dataset.device = device;
  const viewport = el('div', 'viewport');
  // The page's one canvas: the renderer draws on it; it goes with the page (or the error screen).
  const canvas = el('canvas');
  viewport.append(canvas);
  app.append(viewport);
  // One loop; the frame-rate cap (Settings) only skips display frames, see FrameClock. Made
  // before the game: the F3 overlay reads its frame rate from it.
  const clock = new FrameClock(performance.now(), MAX_FRAME_S);

  const game = await Game.boot({
    storage,
    // The end-to-end tests' servers open the closed subjects too (playwright.config.ts).
    ...(import.meta.env.VITE_ALL_SUBJECTS === '1' ? { openSubjects: SUBJECTS } : {}),
    // A neighbour scene comes in a few placements a frame, its door still shut (SceneManager):
    // a frame between slices (back-to-back timers ran several slices in one frame).
    pause: () => new Promise((done) => requestAnimationFrame(() => done())),
    reducedMotion: prefersReducedMotion,
    history: createRunHistoryDb(),
    config: {
      debug: { enabled: import.meta.env.DEV, logLevel: import.meta.env.DEV ? 'debug' : 'info' },
    },
    platformSystems: (g) => {
      const input = new BrowserInput(viewport, g, device !== 'computer');
      const enterWorld = () => {
        input.lockPointer().catch(() => undefined); // may need a fresh click; the HUD says so
      };
      const hud = new Hud(app, g, viewport, device !== 'computer');
      // After the HUD: the hotbar and the inventory panel paint over it and the results.
      const inventory = new InventoryView(app, g, viewport, () => input.lockPointer());
      // The hub's laptop (Phase F-2): its start-up, desktop and books, over the game.
      const laptop = new LaptopView(app, g, viewport, () => input.lockPointer());
      // The lab tablet's panel (Phase N2): opened from a held tablet, over the game.
      const tablet = new TabletPanel(app, g, viewport, () => input.lockPointer());
      // The guided tasks, on the right: after the HUD, whose objective docks beside it.
      const tasks = new TaskPanel(app, g, viewport, () => input.lockPointer());
      // The Physics hall's wall screen (Phase N2): the experiments by topic, their guides.
      const wallScreen = new WallScreenPanel(app, g, viewport, () => input.lockPointer());
      // The experiment workspaces: only this loader is in the menu's bundle, the rest is a chunk.
      const workspace = new WorkspaceLoader(app, g, () => input.lockPointer());
      // One settings element, shown by the main menu and by the pause menu.
      const settings = new SettingsPanel(g);
      // The world, drawn by a chunk loaded with the first world scene (RendererHost).
      const renderer = new RendererHost(
        viewport,
        g,
        canvas,
        undefined,
        gpu,
        () => laptop.shown || tablet.shown || wallScreen.shown,
      );
      // What the first world entry waits for, made ahead from the menu once the player uses it
      // (2026-12-13, N11 loading): the renderer's chunk, the physics engine, the lab pack.
      const ahead = new WorldAhead({
        steps: [() => renderer.fetchAhead(), () => g.physics.load(), () => g.loadLab()],
        atMenu: () => g.state.session.phase === 'menu',
        log: g.log.child('Ahead'),
        target: document,
        entryBegins: (listener) =>
          g.events.subscribe('WorldEntry', ({ step }) => {
            if (step === 'opening') listener();
          }),
      });
      // The Explain view at a station: its panel and the labels on the apparatus (Phase X).
      const explain = new ExplainView(
        app,
        g,
        viewport,
        (width, height) => renderer.explainAnchors(width, height),
        () => input.lockPointer(),
      );
      // Phase N8a: the assembly view (split screen) and a held piece's inspect window (F).
      const assembly = new AssemblyView(
        app,
        g,
        viewport,
        renderer,
        () => input.lockPointer(),
        device !== 'computer',
      );
      const inspect = new InspectView(app, g, viewport, renderer, () => input.lockPointer());
      // A conversation with a person of the world (Phase Y: the hub's teacher).
      const dialogue = new DialogueView(app, g, viewport, () => input.lockPointer());
      // The teacher's tests (Phase Y-5): the setup form over his line, and a paper held up.
      const testSetup = new TestSetupView(app, g);
      const paper = new PaperView(app, g, viewport, () => input.lockPointer());
      // The game's sound (Phase S): a chunk of its own; it starts at the first click or key.
      const audio = new AudioLoader(g, settings);
      // LAN rooms (Phase M): only under the dev server (npm run dev:lan); the menu says so otherwise.
      const rooms = new LanRooms(g);
      // The room's chat line and voice (2026-11-12); the chat line has the mouse while typing.
      let chat: ChatView | null = null;
      let hands: HandInput | null = null;
      const panelShown = (): boolean =>
        (chat?.shown ?? false) ||
        inventory.shown ||
        laptop.shown ||
        tablet.shown ||
        tasks.shown ||
        wallScreen.shown ||
        workspace.shown ||
        explain.shown ||
        assembly.shown ||
        inspect.shown ||
        dialogue.shown ||
        paper.shown;
      // A panel is open: the gamepad leaves the world alone (the hands: `panelHasMouse`).
      const panelOpen = (): boolean => (hands?.choice ?? null) !== null || panelShown();
      // A panel has the mouse (or the finger): no pause for a freed mouse, no touch controls. A
      // station's results too, but those only close by looking away: whoever looks must still turn.
      // The hands close them with their pointer (2026-12-28): an open hand would look away at once.
      const panelHasMouse = (): boolean => hud.resultsShown || panelOpen();
      chat = new ChatView(app, g, rooms, panelHasMouse, () => input.lockPointer());
      // Inside SimLab no voice (user decision 19/11/2026, simlabHost.ts): no microphone at all.
      const voice = EMBEDDED ? null : new VoiceChat(app, g, rooms);
      // A gamepad, on any device (2026-11-12): read each frame, beside the keys and the mouse.
      const gamepad = new GamepadInput(g, panelOpen);
      // Touch buttons shown only while they can act: asked again each time the prompt is drawn.
      const touch = device === 'computer' ? null : new TouchControls(app, g, device, panelHasMouse);
      if (touch) hud.onPrompt = () => touch.promptChanged();
      // Hands before the camera, read by SimLab around the game (2026-12-17).
      hands = new HandInput(g, () => hud.resultsShown || panelShown());
      return [
        input,
        gamepad,
        hands,
        renderer,
        ahead,
        audio,
        hud,
        inventory,
        laptop,
        tablet,
        tasks,
        wallScreen,
        workspace,
        explain,
        assembly,
        inspect,
        dialogue,
        // Phase F-3: the teacher heard teaching another player of the room nearby.
        new OverheardView(app, g),
        // An emergency call answered (Phú 2026-11-13): the squad's lines, the blast's flash.
        new EmergencyCaptions(app, g),
        ...(touch ? [touch, new TiltLook(g)] : []),
        testSetup,
        paper,
        // What a fist asks where a thing offers more than one action (2026-12-28).
        new HandChoiceView(app, g, hands),
        // Over a panel the hand is a pointer (2026-12-18): its mark over every panel.
        new HandCursor(app, g, viewport, panelHasMouse),
        settings,
        // The look sensitivity, the tilt, the gamepad's buttons: a section of the settings.
        new ControlSettings(g, settings, device, deviceMode, (mode) =>
          saveDeviceMode(storage, mode, g.log.child('Settings')),
        ),
        rooms,
        chat,
        ...(voice ? [voice] : []),
        new MainMenu(app, g, enterWorld, !persistent, settings, rooms, opening),
        new PauseMenu(app, g, settings, () => input.lockPointer(), panelHasMouse),
        // Dev only: in a production build this is false at compile time and the panel is not
        // shipped; there, F3 shows the frame rate alone (PerfOverlay).
        import.meta.env.DEV && g.config.debug.enabled
          ? new DebugPanel(app, g, audio, renderer, clock)
          : new PerfOverlay(app, g, clock),
      ];
    },
  });
  if (!persistent) game.log.warn('This browser blocks storage: progress will not be saved.');
  window.addEventListener('pagehide', () => game.save());

  const frame = (now: number) => {
    const dt = clock.tick(now, game.frameCap);
    if (dt !== null) game.update(dt);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

function showFatalError(app: HTMLElement, error: unknown): void {
  // eslint-disable-next-line no-console -- the logger may not exist when boot fails
  console.error(error);
  const box = el('div', 'fatal');
  box.append(
    el('h1', undefined, 'SIMLAB could not start'),
    el('p', undefined, error instanceof BootError ? `Stage: ${error.stage}` : 'Unexpected error'),
    el('pre', undefined, error instanceof Error ? error.message : String(error)),
  );
  // Inside SimLab the main menu's "Back to SimLab" never came: the way out is here instead.
  if (simlabGame()) {
    const back = el('button', 'menu-button', 'Back to SimLab');
    back.type = 'button';
    back.addEventListener('click', () => simlabGame()?.back());
    box.append(back);
  }
  app.replaceChildren(box);
}

markMotion();
const app = document.getElementById('app');
// Probe the WebGL 2 GPU name once at start (N11, 2026-12-14) so the opening and RendererHost
// agree on whether this machine starts at Low without creating a second probe context.
const gpu = webgl2Gpu();
// The app's opening, over the page while the game loads; it ends into the menu once it is ready.
const intro = new AppIntro(document.body, gpu);
if (app) {
  start(app, intro.phases, gpu)
    .then(() => intro.done())
    .catch((error: unknown) => {
      intro.fail();
      showFatalError(app, error);
    });
}
