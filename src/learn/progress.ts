import { CATALOG } from '@/app/catalog';
import type { MessageKey } from '@/app/i18n';
import { lessonOf, lessonSims } from '@/physics/registry';
import { challengesFor } from './challenges';
import { poeFor } from './poe';
import type { ProgressState } from './progressStore';

type Progress = Pick<ProgressState, 'visited' | 'challenges' | 'predictions'>;

export interface TopicProgress {
  /** Learning steps of the topic (opened, predicted, challenges), done / total. */
  done: number;
  total: number;
  complete: boolean;
}

/** Progress of one topic. Topics without activities count "opened" only. */
export function topicProgress(topic: string, p: Progress): TopicProgress {
  const challenges = challengesFor(topic);
  const poe = poeFor(topic);
  const total = 1 + (poe ? 1 : 0) + challenges.length;
  let done = p.visited[topic] ? 1 : 0;
  if (poe && p.predictions[poe.id] !== undefined) done++;
  done += challenges.filter((c) => p.challenges[c.id] !== undefined).length;
  return { done, total, complete: done === total };
}

export interface TopicStatus extends TopicProgress {
  /**
   * `opened` ("Đã mở"); `complete` only when a topic that has activities (prediction,
   * challenges) has them all done — opening a topic without activities stays `opened`.
   */
  state: 'new' | 'opened' | 'complete';
  /** What is left to do: simulations of the row not opened yet, predictions and challenges. */
  simsLeft: number;
  predictionsLeft: number;
  challengesLeft: number;
}

/** Where the learner is in one simulation, or in several taken together. */
function statusOf(ids: readonly string[], p: Progress): TopicStatus {
  const each = ids.map((id) => topicProgress(id, p));
  const done = each.reduce((n, x) => n + x.done, 0);
  const total = each.reduce((n, x) => n + x.total, 0);
  const complete = done === total;
  const opened = ids.some((id) => p.visited[id]);
  return {
    done,
    total,
    complete,
    state: !opened ? 'new' : total > ids.length && complete ? 'complete' : 'opened',
    simsLeft: ids.filter((id) => !p.visited[id]).length,
    predictionsLeft: ids.filter((id) => {
      const poe = poeFor(id);
      return poe !== undefined && p.predictions[poe.id] === undefined;
    }).length,
    challengesLeft: ids
      .flatMap((id) => challengesFor(id))
      .filter((c) => p.challenges[c.id] === undefined).length,
  };
}

export const topicStatus = (topic: string, p: Progress): TopicStatus => statusOf([topic], p);

/**
 * What the library shows for one topic: its own simulation and the others of its row (#477). One
 * that is a library topic itself (air and vacuum, in free fall) counts there, not twice.
 */
export function lessonStatus(topic: string, p: Progress): TopicStatus {
  const row = lessonSims(topic).filter((s) => s.id !== topic && lessonOf(s.id) === topic);
  return statusOf([topic, ...row.map((s) => s.id)], p);
}

/** Topics of a chapter that carry the "đã mở" mark, out of the available ones. */
export function chapterProgress(topics: readonly { id: string; status: string }[], p: Progress) {
  const available = topics.filter((t) => t.status === 'available');
  return {
    done: available.filter((t) => lessonStatus(t.id, p).state !== 'new').length,
    total: available.length,
  };
}

export interface Badge {
  id: string;
  title: MessageKey;
  /** Specific description of what was achieved. */
  desc: MessageKey;
  params?: Record<string, string | number>;
}

/**
 * Badges earned so far. They reward trying and finishing, never speed or rank — and never merely
 * opening topics (user decision 10/12/2026: the three "opened" badges were removed).
 */
export function earnedBadges(p: Progress): Badge[] {
  const out: Badge[] = [];
  if (Object.keys(p.predictions).length >= 5)
    out.push({
      id: 'predictor',
      title: 'learn.badges.predictor',
      desc: 'learn.badges.predictorDesc',
      params: { count: 5 },
    });
  if (Object.keys(p.challenges).length >= 1)
    out.push({
      id: 'challenger',
      title: 'learn.badges.challenger',
      desc: 'learn.badges.challengerDesc',
    });
  for (const chapter of CATALOG.physics) {
    // Library topics only: a simulation added to a lesson's row (#454) never takes a badge back.
    const ids = chapter.topics.flatMap((t) => challengesFor(t.id).map((c) => c.id));
    if (ids.length > 0 && ids.every((id) => p.challenges[id] !== undefined))
      out.push({
        id: `chapter.${chapter.id}`,
        title: 'learn.badges.chapter',
        desc: 'learn.badges.chapterDesc',
        params: { chapter: chapter.titleKey },
      });
  }
  return out;
}
