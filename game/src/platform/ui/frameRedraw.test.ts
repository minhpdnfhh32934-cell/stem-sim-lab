import { describe, expect, it } from 'vitest';
import { EventBus } from '../../core/EventBus';
import { Logger } from '../../core/Logger';
import type { GameEvents } from '../../game/GameEvents';
import { FrameRedraw } from './frameRedraw';

describe('FrameRedraw', () => {
  it('draws once for a hundred events in one frame', () => {
    const events = new EventBus<GameEvents>(Logger.create('error', () => undefined));
    let draws = 0;
    const redraw = new FrameRedraw(() => draws++);
    events.subscribe('EntityStateChanged', () => redraw.mark());
    events.subscribe('ExperimentStationChanged', () => redraw.mark());
    for (let i = 0; i < 100; i++) {
      events.publish('EntityStateChanged', { entityId: `e${i}`, key: 'serves', value: 's' });
      events.publish('ExperimentStationChanged', { stationId: `s${i}` });
    }
    expect(draws).toBe(0);
    expect(redraw.flush()).toBe(true);
    expect(draws).toBe(1);
  });

  it('draws nothing in a frame with no event, and again after the next one', () => {
    let draws = 0;
    const redraw = new FrameRedraw(() => draws++);
    expect(redraw.flush()).toBe(false);
    redraw.mark();
    expect(redraw.pending).toBe(true);
    redraw.flush();
    expect(redraw.flush()).toBe(false);
    redraw.mark();
    redraw.flush();
    expect(draws).toBe(2);
  });

  it('a drawing that marks again is drawn at the next frame, not in a loop', () => {
    let draws = 0;
    const redraw = new FrameRedraw(() => {
      draws++;
      redraw.mark();
    });
    redraw.mark();
    redraw.flush();
    expect(draws).toBe(1);
    expect(redraw.pending).toBe(true);
  });
});
