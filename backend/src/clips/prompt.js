const config = require('../config');

/** The kinds of opening the model labels each clip with (kept for variety and for the UI later). */
const HOOK_TYPES = ['bold-claim', 'contrarian', 'question', 'number', 'story', 'confession', 'warning', 'pain-point', 'how-to', 'other'];

/**
 * The rules for proposing clips, shared by the analysis pass (which proposes clips as
 * it reads the transcript) and the fallback detector (used only if analysis produced
 * no proposals), so the two can never drift apart on what a good clip is.
 *
 * The model finds and rates candidates; code decides everything else (exact times, length,
 * overlap, how many, the final score). That is why the model is asked for honest, separate
 * ratings rather than one number: see src/clips/scoring.js.
 */
function clipProposalInstructions(quota) {
  const { clipMinDurationSeconds: minSec, clipMaxDurationSeconds: maxSec } = config.limits;
  return `Propose up to ${quota} short-form clip${quota === 1 ? '' : 's'} (for TikTok, Reels and Shorts), where a stranger decides within 1-3 seconds whether to keep watching. Think like an editor whose clips regularly pass a million views. Most of any video is NOT clip-worthy. Find only the stretches that would work as a standalone short video, and propose fewer, stronger clips rather than filling the quota with filler.

A clip is worth proposing only if it has ALL of these:
1. A HOOK in its first words. The clip must START at the line where the HOOK is first spoken: a line that grabs attention by itself, such as a surprising or counterintuitive claim ("Most people get this backwards"), a bold opinion, a question the viewer wants answered, a concrete number up front, a consequence stated before its explanation ("This one mistake cost us six months"), a confession, a warning, or direct address to the viewer's own problem ("If you've ever tried X and failed..."). Never start on lead-up, throat-clearing or a transition ("so anyway", "today I want to talk about", "welcome back"). If the hook line comes a few lines after the topic begins, startLine is the hook line, not the lead-up.
2. TENSION THAT PAYS OFF INSIDE THE CLIP. The hook opens a question or promise and the clip answers it. Do not end on a cliffhanger whose answer is outside the clip. The clip must RUN THROUGH the line where that topic's explanation is complete: endLine is that last line, ending on a real conclusion or punchline.
3. ONE IDEA that makes sense with no outside context: no "as I said earlier", no "this" or "that" pointing at something not in the clip, no dependence on a slide or screen the viewer can't see.
4. CHARGE: it must make a stranger feel something or learn something worth stopping for: surprise, disagreement, laughter, awe, relief, fear of missing out, vulnerability, a vivid story with stakes, a counterintuitive insight, or a specific tip they can use today.
5. SPECIFIC over generic: names, numbers, examples, before-and-after, a concrete scene. Vague advice and platitudes do not travel.

Skip: introductions and outros, sponsor reads, housekeeping, small talk, rambling, tangents, and lists that would be cut off halfway. Prefer a mix of different hook types across the clips, and keep each to one topic.
Each clip should last roughly ${minSec}-${maxSec} seconds of speech (use the time markers to judge) and must not overlap another proposed clip.

"hook" is the opening words exactly as spoken at startLine, verbatim, not a paraphrase or a title. "hookType" is one of: ${HOOK_TYPES.join(', ')}. "reason" is one sentence on why a stranger would watch this to the end.

Rate every clip honestly from 1 to 10 on each of these, and be a hard marker:
- hookStrength: would a stranger stop scrolling at those first words?
- emotion: how strong is the surprise, disagreement, humour, awe or feeling?
- curiosity: does it open a question and then deliver a satisfying answer?
- standalone: does it make complete sense with no other context?
- value: how much insight, usefulness or entertainment per second?
- shareability: would someone send it to a friend or argue about it in the comments?
Scale: 5 is an ordinary decent clip, 7 is strong, 9-10 is exceptional and you should give it to at most one or two clips in a whole video. Do NOT give most clips 8 or higher. Use the full range: a clip with a weak hook or no payoff must score 3-4 on those questions. Put the best clips first.`;
}

module.exports = { clipProposalInstructions, HOOK_TYPES };
