import { clip } from "../text";
import type { PlanDraft, PlanPhase } from "../plan";
import type { Energy, Priority } from "../types";

/**
 * Goal-to-Execution without a model. Recognises the kind of goal, reads the time
 * frame from the sentence and fills a proven roadmap. It is labelled as a template
 * in the UI: useful offline, never passed off as AI.
 */
type T = [title: string, done: string, minutes: number, priority: Priority, impact: number, energy: Energy];
interface Phase { title: string; outcome: string; share: number; tasks: T[] }
interface Template { id: string; category: PlanDraft["category"]; match: RegExp; days: number; summary: (s: string) => string; phases: (s: string) => Phase[] }

const TEMPLATES: Template[] = [
  {
    id: "exam", category: "learning", days: 30, match: /\b(exam|exams|examination|examinations|finals|midterm|midterms|sat|gre|gmat|ielts|toefl|jee|neet|certification|board exam)\b/i,
    summary: () => "Map everything you could be asked, learn the weakest parts first, then switch to timed practice well before the day. The last stretch is for recall and rest, not new material.",
    phases: () => [
      { title: "Map the ground", outcome: "You know every topic, its weight and where you stand.", share: 0.12, tasks: [
        ["Collect the syllabus, exam dates and past papers", "One folder holds everything you'll be examined on.", 45, "high", 4, "low"],
        ["Rate every topic as strong, shaky or new", "Each topic on the syllabus has one of three labels.", 45, "critical", 5, "medium"],
        ["Block study sessions on your calendar", "Every study day has at least one protected session.", 30, "high", 4, "low"],
      ] },
      { title: "Close the gaps", outcome: "No topic is still labelled new.", share: 0.4, tasks: [
        ["Learn the first set of new topics", "You can explain each one aloud without notes.", 240, "critical", 5, "high"],
        ["Learn the second set of new topics", "You can explain each one aloud without notes.", 240, "high", 5, "high"],
        ["Turn shaky topics into one-page summaries", "One page per topic, written from memory first.", 180, "high", 4, "medium"],
        ["Make flashcards for formulas, dates and definitions", "Cards exist for everything that needs pure recall.", 90, "medium", 3, "low"],
      ] },
      { title: "Practise under pressure", outcome: "You've sat full papers against the clock.", share: 0.34, tasks: [
        ["Sit a first full past paper, timed", "Finished in exam conditions and marked.", 180, "critical", 5, "high"],
        ["Review mistakes and patch those topics", "Every lost mark has a cause and a fix.", 120, "high", 5, "medium"],
        ["Sit a second full past paper, timed", "Score compared with the first attempt.", 180, "high", 5, "high"],
        ["Drill the question types that cost most marks", "Twenty questions of your two weakest types.", 120, "high", 4, "high"],
      ] },
      { title: "Sharpen and rest", outcome: "You arrive rested, with everything fresh.", share: 0.14, tasks: [
        ["Recall every summary page from memory", "Each page rewritten once without looking.", 120, "high", 4, "medium"],
        ["Pack materials and confirm time and place", "Bag packed, route and start time checked.", 20, "medium", 3, "low"],
        ["Do a light review and stop early", "An hour of flashcards, then a full night's sleep.", 60, "medium", 4, "low"],
      ] },
    ],
  },
  {
    id: "hackathon", category: "project", days: 7, match: /\bhackathon|game jam|datathon|ideathon\b/i,
    summary: () => "Win the hackathon before it starts by settling the idea, the stack and the demo. During the build, protect one working path end to end and leave real time for the pitch.",
    phases: () => [
      { title: "Prepare", outcome: "Team, rules and tools are settled.", share: 0.25, tasks: [
        ["Read the rules, themes and judging criteria", "Criteria are listed in order of weight.", 30, "critical", 5, "low"],
        ["Agree on team roles", "Everyone knows what they own.", 30, "high", 4, "low"],
        ["Set up the repo, deployment and shared accounts", "A blank page deploys automatically.", 90, "high", 4, "medium"],
      ] },
      { title: "Choose the idea", outcome: "One sentence explains the problem and the twist.", share: 0.2, tasks: [
        ["List ten problems and pick one you can demo", "One problem chosen with a clear user.", 60, "critical", 5, "high"],
        ["Write the three-minute demo before any code", "Every screen in the demo is named.", 60, "critical", 5, "medium"],
      ] },
      { title: "Build", outcome: "The demo path works from start to finish.", share: 0.4, tasks: [
        ["Build the core path end to end", "The main action works with real data.", 300, "critical", 5, "high"],
        ["Add the one feature judges will remember", "It works twice in a row.", 240, "high", 5, "high"],
        ["Polish the screens that appear in the demo", "No placeholder text or broken states.", 120, "medium", 3, "medium"],
      ] },
      { title: "Pitch", outcome: "You can present it without looking at notes.", share: 0.15, tasks: [
        ["Record a backup demo video", "A clean run is saved offline.", 45, "high", 4, "low"],
        ["Write the pitch: problem, solution, proof, future", "It fits the time limit with 15 seconds spare.", 60, "critical", 5, "medium"],
        ["Rehearse the pitch five times with a timer", "Five runs, all under the limit.", 60, "high", 4, "medium"],
      ] },
    ],
  },
  {
    id: "startup", category: "business", days: 60, match: /\b(startup|start-up|mvp|saas|business|company|venture|product launch|launch an? app)\b/i,
    summary: () => "Talk to real people before building, then ship the smallest thing that solves their problem. Each phase ends with evidence, so you can change course cheaply.",
    phases: () => [
      { title: "Research", outcome: "You can name the customer and how they cope today.", share: 0.13, tasks: [
        ["Write a one-page problem statement", "It names one customer and one painful moment.", 60, "critical", 5, "high"],
        ["Map five alternatives people use today", "Each has a strength, a gap and a price.", 90, "high", 4, "medium"],
        ["List twenty people who have this problem", "Names and a way to reach each one.", 60, "high", 5, "low"],
      ] },
      { title: "Validation", outcome: "At least three people have asked for it.", share: 0.17, tasks: [
        ["Run five customer conversations", "Notes from five people, in their own words.", 240, "critical", 5, "high"],
        ["Publish a one-page site with a sign-up form", "The page is live and records interest.", 180, "high", 4, "medium"],
        ["Decide: go, change or stop", "One paragraph with the evidence behind it.", 45, "critical", 5, "high"],
      ] },
      { title: "Design", outcome: "The core flow is drawn and tested.", share: 0.15, tasks: [
        ["Cut the feature list to one core job", "Everything else is on a “later” list.", 60, "critical", 5, "high"],
        ["Sketch the core flow screen by screen", "Every screen from arrival to result.", 120, "high", 4, "medium"],
        ["Test a clickable prototype with three people", "Three people reached the result unaided.", 120, "high", 5, "medium"],
      ] },
      { title: "Development", outcome: "The core job works in production.", share: 0.32, tasks: [
        ["Set up the repo, database and deployment", "A push to main reaches a live URL.", 120, "high", 4, "medium"],
        ["Build sign-in and the data model", "A new user can sign up and save something.", 300, "high", 4, "high"],
        ["Build the core feature end to end", "A real user can get the main result.", 480, "critical", 5, "high"],
        ["Add payments or a waitlist", "You can take money or a commitment.", 180, "medium", 4, "medium"],
      ] },
      { title: "Testing", outcome: "Five people used it without help.", share: 0.12, tasks: [
        ["Watch five people use it without helping", "A list of every place they got stuck.", 180, "critical", 5, "medium"],
        ["Fix the three problems that hurt most", "Retested with one new person.", 240, "high", 5, "high"],
        ["Add error tracking and basic analytics", "You can see failures and the main action.", 90, "medium", 3, "low"],
      ] },
      { title: "Launch", outcome: "It's public and you're learning from use.", share: 0.11, tasks: [
        ["Write the launch post and a short demo", "Both explain the problem in the first line.", 120, "high", 4, "medium"],
        ["Contact everyone from the interviews", "Every one of them has a personal note.", 60, "high", 5, "low"],
        ["Launch and reply to every message that day", "Every comment has an answer.", 180, "critical", 5, "medium"],
      ] },
    ],
  },
  {
    id: "website", category: "project", days: 21, match: /\b(website|web site|landing page|portfolio|blog|online store|e-?commerce)\b/i,
    summary: () => "Settle the message before the layout, and write the words before the design. Then build, test on a phone and publish early enough to fix what you learn.",
    phases: () => [
      { title: "Plan", outcome: "You know who it's for and what they should do.", share: 0.2, tasks: [
        ["Write down the visitor and the one action they should take", "Two sentences, agreed with anyone involved.", 30, "critical", 5, "medium"],
        ["List the pages and what each one must say", "A page list with one purpose each.", 60, "high", 4, "medium"],
        ["Save three sites you admire and note why", "Three links with one specific reason each.", 30, "low", 2, "low"],
      ] },
      { title: "Write and design", outcome: "Real words sit in a real layout.", share: 0.3, tasks: [
        ["Write the copy for every page", "No placeholder text left.", 180, "critical", 5, "high"],
        ["Gather images, logos and proof", "One folder with files you have rights to use.", 60, "medium", 3, "low"],
        ["Design the home page on mobile and desktop", "Both sizes use the final copy.", 180, "high", 4, "high"],
      ] },
      { title: "Build", outcome: "Every page works on a preview link.", share: 0.33, tasks: [
        ["Set up hosting, domain and deployment", "The domain shows a page you deployed.", 60, "high", 4, "medium"],
        ["Build every page", "All pages are live on a preview link.", 420, "critical", 5, "high"],
        ["Connect forms, e-mail or payments", "A test submission reaches you.", 90, "high", 4, "medium"],
      ] },
      { title: "Launch", outcome: "It's live, fast and people know about it.", share: 0.17, tasks: [
        ["Test on a phone, slow network and keyboard only", "Every issue is fixed or written down.", 90, "high", 4, "medium"],
        ["Add page titles, descriptions and analytics", "Shared links show a proper preview.", 45, "medium", 3, "low"],
        ["Publish and tell twenty people", "Twenty messages sent.", 60, "high", 4, "low"],
      ] },
    ],
  },
  {
    id: "research", category: "learning", days: 45, match: /\b(research|thesis|dissertation|paper|essay|case study|science project|literature review)\b/i,
    summary: () => "Narrow the question first, then read with a purpose. Draft early in rough form, because rewriting is where the argument gets good.",
    phases: () => [
      { title: "Frame the question", outcome: "One question you can answer in the time you have.", share: 0.15, tasks: [
        ["Write three candidate questions and choose one", "One question, one sentence, clearly answerable.", 60, "critical", 5, "high"],
        ["Check requirements, format and marking criteria", "A checklist you can tick at the end.", 30, "high", 4, "low"],
        ["Get early feedback on the question", "A supervisor or peer has responded.", 30, "high", 4, "low"],
      ] },
      { title: "Read and gather", outcome: "Enough evidence to argue a position.", share: 0.3, tasks: [
        ["Find fifteen relevant sources and keep the best eight", "Eight sources saved with full references.", 150, "high", 4, "medium"],
        ["Take notes in your own words", "Half a page per source with page numbers.", 300, "high", 5, "medium"],
        ["Collect or analyse your data", "Results are in a table or chart.", 300, "critical", 5, "high"],
      ] },
      { title: "Draft", outcome: "A complete rough version exists.", share: 0.35, tasks: [
        ["Outline the argument in one page", "Each section has one claim and its evidence.", 60, "critical", 5, "high"],
        ["Write the rough draft without editing", "Every section has words in it.", 420, "critical", 5, "high"],
        ["Make the figures and tables", "Each is referenced in the text.", 120, "medium", 3, "medium"],
      ] },
      { title: "Refine and submit", outcome: "Submitted, with time to spare.", share: 0.2, tasks: [
        ["Revise the structure and cut a tenth", "Every paragraph supports the claim.", 180, "high", 5, "high"],
        ["Check citations and formatting", "Every item on the checklist is ticked.", 90, "high", 3, "low"],
        ["Proofread aloud and submit", "Confirmation saved.", 60, "critical", 5, "medium"],
      ] },
    ],
  },
  {
    id: "career", category: "career", days: 45, match: /\b(new job|get a job|job search|internship|career|resume|cv|interview|promotion|hired)\b/i,
    summary: () => "Aim at a short list of roles rather than applying everywhere. Tailored applications and real conversations do most of the work, so they get most of the time.",
    phases: () => [
      { title: "Aim", outcome: "A clear target role and shortlist.", share: 0.15, tasks: [
        ["Describe the role you want in five lines", "Role, level, place, pay range, deal-breakers.", 45, "critical", 5, "high"],
        ["Shortlist fifteen employers", "Each has a reason and a contact or posting.", 90, "high", 4, "medium"],
      ] },
      { title: "Prepare", outcome: "Your materials show proof, not duties.", share: 0.25, tasks: [
        ["Rewrite your résumé around results", "Every bullet has an outcome.", 150, "critical", 5, "high"],
        ["Polish one project or work sample", "You'd be happy for a stranger to open it.", 240, "high", 4, "high"],
        ["Update your public profile to match", "The headline names the target role.", 45, "medium", 3, "low"],
      ] },
      { title: "Reach out", outcome: "Conversations are under way.", share: 0.35, tasks: [
        ["Message ten people at shortlisted employers", "Ten personal messages sent.", 120, "high", 5, "medium"],
        ["Send the first five tailored applications", "Each one mirrors the posting's language.", 240, "critical", 5, "medium"],
        ["Send the next five and follow up", "Every application has a follow-up date.", 210, "high", 4, "medium"],
      ] },
      { title: "Interview", outcome: "You're ready for the hard questions.", share: 0.25, tasks: [
        ["Write six stories that show your strengths", "Situation, action and result for each.", 120, "high", 5, "medium"],
        ["Do two mock interviews", "Feedback written down after each.", 120, "high", 5, "high"],
        ["Prepare questions and your salary range", "Five questions and a number you can say aloud.", 45, "medium", 4, "medium"],
      ] },
    ],
  },
  {
    id: "fitness", category: "health", days: 60, match: /\b(marathon|half marathon|10k|5k|fitness|workout|gym|lose weight|get fit|run a)\b/i,
    summary: () => "Start easier than feels necessary and let consistency do the work. Check with a professional first if you have any health concerns.",
    phases: () => [
      { title: "Set up", outcome: "A routine that fits your week.", share: 0.15, tasks: [
        ["Choose three regular training slots", "All three are on your calendar.", 20, "high", 5, "low"],
        ["Record your starting point", "A simple, repeatable measure is written down.", 30, "medium", 3, "low"],
        ["Get the basic kit ready", "Everything is in one place.", 30, "low", 2, "low"],
      ] },
      { title: "Build the habit", outcome: "You've kept most sessions for a few weeks.", share: 0.35, tasks: [
        ["Finish the first week of easy sessions", "Three sessions, all at a comfortable effort.", 120, "critical", 5, "medium"],
        ["Finish the second week of easy sessions", "Three more sessions.", 120, "high", 5, "medium"],
        ["Review how it feels and adjust", "One change made, or none needed.", 20, "medium", 4, "low"],
      ] },
      { title: "Progress", outcome: "You can do clearly more than at the start.", share: 0.35, tasks: [
        ["Add one slightly harder session a week", "Completed for two weeks running.", 150, "high", 5, "high"],
        ["Plan a lighter recovery week", "Marked on the calendar.", 20, "medium", 4, "low"],
        ["Repeat your starting measure", "Compared with day one.", 45, "medium", 4, "medium"],
      ] },
      { title: "Finish strong", outcome: "The goal is met or the next one is set.", share: 0.15, tasks: [
        ["Complete the target event or test", "Done, with the result written down.", 120, "critical", 5, "high"],
        ["Decide what to keep doing", "A lighter routine you can sustain.", 20, "medium", 4, "low"],
      ] },
    ],
  },
  {
    id: "learn", category: "learning", days: 30, match: /\b(learn|study|master|get better at|improve my|course|become fluent|practice|practise)\b/i,
    summary: (s) => `Learn just enough of ${s} to start making things, then let small projects show you what to study next. Practice takes most of the time on purpose.`,
    phases: (s) => [
      { title: "Get oriented", outcome: "You know the path and have the tools.", share: 0.12, tasks: [
        [`Decide what you want to do with ${s}`, "One sentence naming something concrete.", 20, "high", 5, "medium"],
        [`Pick one main course or book for ${s}`, "One resource chosen, the others closed.", 45, "high", 4, "low"],
        ["Set up your tools and do the first exercise", "The first exercise works.", 60, "high", 4, "medium"],
      ] },
      { title: "Learn the core", outcome: `You can use the basics of ${s} without looking everything up.`, share: 0.35, tasks: [
        ["Work through the first third of the material", "Exercises done, not just read.", 240, "critical", 5, "high"],
        ["Work through the second third", "Exercises done, not just read.", 240, "high", 5, "high"],
        ["Write a one-page cheat sheet from memory", "Checked against the source.", 60, "medium", 4, "medium"],
      ] },
      { title: "Build something small", outcome: "A finished mini project.", share: 0.28, tasks: [
        ["Choose a mini project you can finish in a week", "Scope fits in three sentences.", 30, "high", 5, "medium"],
        ["Build the first working version", "It does the one main thing.", 300, "critical", 5, "high"],
        ["Fix what bothers you most", "Three improvements made.", 120, "medium", 3, "medium"],
      ] },
      { title: "Prove it", outcome: "Something you can show other people.", share: 0.25, tasks: [
        ["Build a final project from your own idea", "It works and it's yours.", 360, "critical", 5, "high"],
        ["Get feedback from someone more experienced", "Two specific suggestions received.", 45, "high", 4, "low"],
        ["Write down what you learned and what's next", "Half a page and one next goal.", 30, "medium", 3, "low"],
      ] },
    ],
  },
];

const GENERIC: Template = {
  id: "generic", category: "personal", days: 30, match: /.*/,
  summary: () => "Define what finished looks like, get a rough version done early, then improve it. A short review at the end of each phase keeps the plan honest.",
  phases: () => [
    { title: "Define", outcome: "You know what finished looks like.", share: 0.15, tasks: [
      ["Describe the finished result in three sentences", "Someone else could tell whether it's done.", 30, "critical", 5, "medium"],
      ["List everything it needs, then cut a third", "A short list of what truly matters.", 45, "high", 5, "medium"],
      ["Name the biggest risk and how to test it", "One risk with one small test.", 30, "high", 4, "high"],
    ] },
    { title: "Start", outcome: "A rough version exists.", share: 0.3, tasks: [
      ["Do the riskiest small piece first", "You know whether the approach works.", 120, "critical", 5, "high"],
      ["Gather what you need", "Nothing left to wait for.", 60, "medium", 3, "low"],
      ["Finish a rough first version", "Incomplete but whole.", 240, "high", 5, "high"],
    ] },
    { title: "Improve", outcome: "It's good enough to show.", share: 0.35, tasks: [
      ["Show it to one person and listen", "Three pieces of feedback written down.", 45, "high", 4, "low"],
      ["Fix the most important problems", "The top three are resolved.", 240, "high", 5, "high"],
      ["Complete the remaining pieces", "Nothing on the short list is open.", 240, "medium", 4, "medium"],
    ] },
    { title: "Finish", outcome: "Done, delivered and closed.", share: 0.2, tasks: [
      ["Check it against your definition of finished", "All three sentences are true.", 45, "high", 4, "medium"],
      ["Deliver, publish or share it", "It's out of your hands.", 60, "critical", 5, "medium"],
      ["Note what to repeat next time", "Three lines.", 15, "low", 2, "low"],
    ] },
  ],
};

const UNIT_DAYS: Record<string, number> = { day: 1, week: 7, fortnight: 14, month: 30, year: 365 };
const WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12 };

/** "in 30 days", "6 weeks", "a month" → days. */
export function parseTimeframe(goal: string): number | null {
  const m = /\b(\d{1,3}|a|an|one|two|three|four|five|six|seven|eight|nine|ten|twelve)[\s-]+(day|week|fortnight|month|year)s?\b/i.exec(goal);
  if (!m) return /\bweekend\b/i.test(goal) ? 2 : null;
  const n = WORDS[m[1]!.toLowerCase()] ?? Number(m[1]);
  return n > 0 ? Math.min(365, n * UNIT_DAYS[m[2]!.toLowerCase()]!) : null;
}

export function parseSubject(goal: string): string {
  const m = /\b(?:learn|study|master|get better at|improve my|practi[cs]e|become fluent in)\s+(?:how to\s+)?(.+?)(?=\s+(?:in|within|by|over|before|for|to)\b|[.,!?]|$)/i.exec(goal);
  return clip(m?.[1]?.trim() ?? "", 60) || "the subject";
}

const cleanTitle = (goal: string) => {
  const t = goal.trim().replace(/[.!?]+$/, "").replace(/^(i\s+(want|need|would like|'d like|plan|have)\s+to|i'm going to|help me(\s+to)?|please)\s+/i, "");
  return clip(t.charAt(0).toUpperCase() + t.slice(1), 160) || "New goal";
};

export function templatePlan(goal: string, requestedDays?: number): PlanDraft {
  const template = TEMPLATES.find((t) => t.match.test(goal)) ?? GENERIC;
  const stated = requestedDays ?? parseTimeframe(goal);
  const days = Math.max(1, stated ?? template.days);
  const subject = parseSubject(goal);
  const defs = template.phases(subject);

  let n = 0;
  let elapsed = 0;
  let previousLast: string | null = null;
  const phases: PlanPhase[] = defs.map((p, i) => {
    const start = Math.min(days, Math.floor(elapsed * days) + 1);
    elapsed += p.share;
    const end = i === defs.length - 1 ? days : Math.max(start, Math.round(elapsed * days));
    let previous = previousLast;
    const tasks = p.tasks.map(([title, description, estimate_minutes, priority, impact, energy], j) => {
      const key = `t${++n}`;
      const due_day = Math.max(start, Math.round(start + ((j + 1) / p.tasks.length) * (end - start)));
      const depends_on = previous ? [previous] : [];
      previous = key;
      return { key, title, description, estimate_minutes, priority, impact, energy, due_day, depends_on };
    });
    previousLast = previous;
    return { title: p.title, description: p.outcome, start_day: start, end_day: end, tasks };
  });

  return {
    title: cleanTitle(goal),
    summary: template.summary(subject),
    category: template.category,
    total_days: days,
    assumptions: [
      ...(stated ? [] : [`You didn't give a deadline, so this uses ${days} days.`]),
      "Time estimates are typical figures. Change them to match your pace.",
    ],
    phases,
  };
}
