/**
 * The times of the hand signs in one place (s). The pointer's grasp (`grasp.ts`) and the rules the
 * trained model is scored against (`gestures.ts`) keep their own: those are not tuned for the game.
 */

/** A sign counts once it has been shown this long: a misread frame neither walks nor stops. */
export const SHOWN = 0.12;
/** In that time it was read this often at least: at 10 pictures a second two bad ones last as long. */
export const READINGS = 3;
/**
 * A hand not seen, or a sign no picture shows, goes on for this long: MediaPipe drops a hand for a picture
 * or two, more so while it moves or holds something. Then the pointer gives the hand up (`GRACE`), and
 * what its fist holds is let go in that picture. A fist read for sure less often than this, among
 * pictures nobody is sure of, keeps no hold.
 */
export const MISSED = 0.35;
/**
 * A fist that opens, or is lost, for no longer than this is the same fist: from the first picture that shows
 * none to the first that shows it again. A picture that tells nothing (unsure, or cut off at the top or a
 * side) shows neither, and the time without any picture (over `SAME_WALK`) does not count. Not read for
 * sure for longer, it lets go of what it holds. Each of these times is over in the first picture taken after it.
 */
export const SAME_FIST = 0.5;
/** A movement sign lost for less than this, by a hand not seen or misread, resumes its origin. */
export const SAME_WALK = 1;
/** Unsure for this long, a hand has lost its sign: a held fist seen badly takes half a second. */
export const DOUBT = 1;
/** An arm that has stayed where it is for this long is at rest: up, down and aside count from there. */
export const RESTED = 0.25;
/** An arm let down is below the picture within this of its open hand last drawing the view. */
export const LET_DOWN = 1.2;
