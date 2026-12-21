import type { ArenaId } from "../desks/arenas.ts";
import { DEFAULT_RULES, type HouseRules } from "../match/rules.ts";

export interface StoryChapter {
  id: string;
  label: string;
  title: string;
  arenaId: ArenaId;
  botId: string;
  twist: string;
  rules: HouseRules;
  rewardPenId: string;
  rewardLabel: string;
  grantsLegend?: boolean;
  intro: [string, string];
  outro: [string, string];
}

export const STORY_FIRST_CLEAR_CREDIT_MS = 5 * 60_000; // +5 min bonus mastery credit (distinct from verified active play)

export const STORY_CHAPTERS: StoryChapter[] = [
  {
    id: "ch1",
    label: "Ch. 1",
    title: "Period 6 Begins",
    arenaId: "teak",
    botId: "golu",
    twist: "Opening flick capped (42%) · Best of 3",
    rules: { ...DEFAULT_RULES, openingCap: true, bestOf: 3 },
    rewardPenId: "gripper",
    rewardLabel: "Gripper",
    intro: [
      "The substitute teacher is still looking for chalk in the staffroom.",
      "Golu slams his Stick 10 onto the back teak desk. First duel of Class 8-B.",
    ],
    outro: [
      "Golu's blue barrel clatters across the terrazzo floor.",
      "You pocket a molded Gripper from the lost-and-found tray.",
    ],
  },
  {
    id: "ch2",
    label: "Ch. 2",
    title: "The Whispering Shelf",
    arenaId: "library",
    botId: "pinky",
    twist: "Green felt runner brakes weak flicks",
    rules: { ...DEFAULT_RULES, openingCap: true, bestOf: 3 },
    rewardPenId: "gel",
    rewardLabel: "Gel Add",
    intro: [
      "Behind History Rack 4, Pinky guards the library's felt table runner.",
      "She plays tiny lip taps with a slick emerald Gel Add.",
    ],
    outro: [
      "The librarian clears her throat just as Pinky's pen hits the carpet.",
      "Gel Add unlocked — its off-center flicks leave real slick streaks at Lv.2.",
    ],
  },
  {
    id: "ch3",
    label: "Ch. 3",
    title: "Mid-Term Exam Hall",
    arenaId: "exam",
    botId: "bunty",
    twist: "15cm Steel Scale + Period 6 (12s clock)",
    rules: { ...DEFAULT_RULES, periodSix: true, bestOf: 3 },
    rewardPenId: "trimax",
    rewardLabel: "Trimax Tank",
    intro: [
      "Bunty turned in his paper twenty minutes early. Factory-stock Trimax, pure skill.",
      "Every time the invigilator turns around, you only have 12 seconds.",
    ],
    outro: [
      "One clean bank past the steel scale sends Bunty's Trimax packing.",
      "Trimax Tank unlocked — triangular rail-glide mastery awaits.",
    ],
  },
  {
    id: "ch4",
    label: "Ch. 4",
    title: "After-School Lab",
    arenaId: "lab",
    botId: "monitor",
    twist: "Granite slab + chalk dust + No Metal strict",
    rules: { ...DEFAULT_RULES, noMetal: true, bestOf: 3 },
    rewardPenId: "maxtip",
    rewardLabel: "Max-Tip Sniper",
    intro: [
      "Class Monitor pinned the rule sheet right beside the Bunsen burners.",
      "No steel pens allowed on the black granite. Watch the chalk dust brakes.",
    ],
    outro: [
      "Monitor silently checks his clipboard and hands over the bench key.",
      "Max-Tip Sniper unlocked — longest lever arm in Class 8-B.",
    ],
  },
  {
    id: "ch5a",
    label: "Ch. 5A",
    title: "Nephew's Challenge",
    arenaId: "monsoon",
    botId: "nephew",
    twist: "Rain-slick edges · No Metal suspended!",
    rules: { ...DEFAULT_RULES, noMetal: false, bestOf: 3 },
    rewardPenId: "metal",
    rewardLabel: "Steel Clone",
    intro: [
      "Rain blows across the corridor window as Sir's Nephew lays down pure steel.",
      "Suddenly nobody remembers writing the No Metal rule on the board.",
    ],
    outro: [
      "You catch the steel barrel skidding off the wet window sill.",
      "Steel Clone unlocked — raw mass, zero excuses.",
    ],
  },
  {
    id: "ch5b",
    label: "Ch. 5B",
    title: "The Head Boy",
    arenaId: "monsoon",
    botId: "aarav",
    twist: "Finale · Best of 5 · Lv.4 Anchor Boss",
    rules: { ...DEFAULT_RULES, noMetal: false, bestOf: 5 },
    rewardPenId: "hero",
    rewardLabel: "Hero Fountain + Bench Legend Crest",
    grantsLegend: true,
    intro: [
      "Last bell rings. Head Boy Aarav uncovers a brass-nib Hero Fountain.",
      "Anchor-tuned at Lv.4. First to three wins owns the Last Bench forever.",
    ],
    outro: [
      "A single speck of fountain ink dries across the wet teak.",
      "Head Boy bows out. Hero Fountain & the Bench Legend crest are yours.",
    ],
  },
];

export function isStoryChapterUnlocked(index: number, clearedChapters: readonly string[]): boolean {
  if (index <= 0) return true;
  const prev = STORY_CHAPTERS[index - 1];
  return Boolean(prev && clearedChapters.includes(prev.id));
}

export function storyChapterById(id: string): StoryChapter | null {
  return STORY_CHAPTERS.find((c) => c.id === id) ?? null;
}
