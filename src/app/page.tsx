import Image from "next/image";
import type { ReactNode } from "react";
import { DayDemo, NovaDemo, PriorityDemo } from "@/components/landing/demos-lazy";
import { LivePlan } from "@/components/landing/live-plan";
import { ThemeButton } from "@/components/landing/theme-button";
import { NovaStar, Wordmark } from "@/components/ui/brand";
import { buttonClass } from "@/components/ui/button-class";
import { LinkButton } from "@/components/ui/primitives";
import { accountsConfigured } from "@/core/public-env";

const start = accountsConfigured ? "/signup" : "/demo";
const wrap = "mx-auto w-full max-w-6xl px-5 sm:px-8";
const h2 = "text-3xl font-semibold tracking-[-0.03em] sm:text-[2.5rem] sm:leading-[1.1]";

export default function Landing() {
  return (
    <>
      <header className="sticky top-0 z-40 border-b border-line bg-bg/90 backdrop-blur-md">
        <div className={`${wrap} flex h-16 items-center gap-1`}>
          <Wordmark className="mr-auto" />
          <nav aria-label="Main" className="hidden items-center md:flex">
            {[["#features", "Features"], ["#how", "How it works"], ["#faq", "Questions"]].map(([href, label]) => <a key={href} href={href} className={buttonClass("ghost")}>{label}</a>)}
          </nav>
          <ThemeButton />
          {accountsConfigured && <LinkButton href="/login" variant="ghost">Log in</LinkButton>}
          <a href="/demo" className={buttonClass("secondary", "md", "max-[26rem]:hidden")}>Try the demo</a>
        </div>
      </header>

      <main id="main">
        <section className="relative overflow-clip">
          <Trajectory />
          <div className={`${wrap} relative grid items-center gap-10 pb-16 pt-10 sm:pt-14 lg:grid-cols-[minmax(0,11fr)_minmax(0,10fr)] lg:gap-14 lg:pb-24`}>
            <div>
              <h1 className="text-[2.75rem] font-semibold leading-[1.02] tracking-[-0.045em] sm:text-6xl lg:text-[4.25rem]">Your goals deserve more than a checklist.</h1>
              <p className="mt-6 max-w-[46ch] text-lg text-ink-2">Meet TASKNOVA — the intelligent productivity companion that turns ambitious goals into achievable daily actions.</p>
              <div className="mt-8 flex flex-wrap gap-3">
                <a href={start} className={buttonClass("primary", "lg")}>Start Your Journey</a>
                <a href="#features" className={buttonClass("secondary", "lg")}>Explore Features</a>
              </div>
            </div>
            <LivePlan />
          </div>
        </section>

        <section aria-label="The product" className={`${wrap} pb-24`}>
          <figure>
            <div className="overflow-hidden rounded-2xl border border-line-strong shadow-pop">
              <Image src="/preview-dark.png" alt="The Today page: a timeline of the working day, the next task with its reason, a streak and goal progress" width={1440} height={900} className="[[data-theme=light]_&]:hidden" sizes="(min-width: 1152px) 1088px, 100vw" />
              <Image src="/preview-light.png" alt="The Today page: a timeline of the working day, the next task with its reason, a streak and goal progress" width={1440} height={900} className="[[data-theme=dark]_&]:hidden" sizes="(min-width: 1152px) 1088px, 100vw" />
            </div>
            <figcaption className="mt-3 text-sm text-ink-3">The Today page, with the sample workspace.</figcaption>
          </figure>
        </section>

        <div id="features" className="scroll-mt-20 border-y border-line bg-sunken">
          <div className={`${wrap} grid gap-20 py-20 sm:py-28 lg:gap-28`}>
            <Feature title="Priorities that explain themselves" demo={<PriorityDemo />}>
              Each task gets a score from its deadline, impact, effort, what it unblocks and the energy you have. Change your energy and watch the order move. The reason is always written next to the number.
            </Feature>
            <section>
              <div className="mb-8 max-w-2xl"><h2 className={h2}>A plan that fits the day you actually have</h2><p className="mt-4 text-lg text-ink-2">TASKNOVA works around your meetings, adds breaks, favours tasks that suit your energy and stops when your day does.</p></div>
              <DayDemo />
            </section>
            <Feature flip title="NOVA suggests. You decide." demo={<NovaDemo />}>
              Ask what to do next, talk through a hard task or say how much time you have. NOVA reads your workspace and offers changes as buttons. Nothing happens until you press one.
            </Feature>
            <section>
              <h2 className={h2}>And the parts that keep you going</h2>
              <dl className="mt-8 grid gap-x-12 sm:grid-cols-2">
                {[
                  ["Task Rescue", "Spots deadlines that no longer fit and suggests new dates for you to approve."],
                  ["Gentle nudges", "Notices what keeps getting postponed and offers a ten-minute start. No guilt."],
                  ["Focus sessions", "One task and one timer, with only real minutes recorded."],
                  ["Honest insights", "Charts and patterns counted from your own work. Small samples stay quiet."],
                  ["Weekly review", "What went well, what slipped and what to try next, with every number checked."],
                  ["Healthy streaks", "Days off don't break them, and long hours don't earn extra points."],
                ].map(([t, d]) => <div key={t} className="border-t border-line-strong py-5"><dt className="text-lg font-semibold">{t}</dt><dd className="mt-1 max-w-[48ch] text-ink-2">{d}</dd></div>)}
              </dl>
            </section>
          </div>
        </div>

        <section id="how" className={`${wrap} scroll-mt-20 py-20 sm:py-28`}>
          <h2 className={h2}>From intention to done</h2>
          <ol className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {[["Say what you want", "One sentence is enough: a goal and, if you have one, a date."], ["Approve the plan", "NOVA drafts phases, tasks and estimates. Edit or remove anything."], ["Work your day", "Your top tasks land in your free hours, with a timer when you're ready."], ["See it add up", "Goals fill in as work gets done, and each week ends with a review."]].map(([t, d], i) => (
              <li key={t}><span className="num grid size-10 place-items-center rounded-xl bg-violet-soft text-lg font-semibold text-violet-ink">{i + 1}</span><h3 className="mt-4 text-lg font-semibold">{t}</h3><p className="mt-1 text-ink-2">{d}</p></li>
            ))}
          </ol>
        </section>

        <section className={`${wrap} grid gap-10 border-t border-line py-20 sm:py-28 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-16`}>
          <h2 className={h2}>Made for people with more ambition than hours</h2>
          <dl className="grid gap-6">
            {[["Students", "Turn an exam date into thirty calm days of study."], ["Founders", "Know which task moves the launch today, and why."], ["Freelancers and creators", "See early when two deadlines are about to collide."], ["Anyone with a lot on", "Close the laptop on time, knowing the right thing got done."]].map(([t, d]) => <div key={t} className="grid gap-1 sm:grid-cols-[13rem_minmax(0,1fr)]"><dt className="font-semibold">{t}</dt><dd className="text-ink-2">{d}</dd></div>)}
          </dl>
        </section>

        <section className="border-y border-line bg-sunken" aria-labelledby="stories">
          <div className={`${wrap} py-20 sm:py-24`}>
            <h2 id="stories" className={h2}>What we want people to say</h2>
            <p className="mt-3 max-w-[60ch] text-ink-2">These are sample quotes from fictional people. TASKNOVA is new and has no customer stories to share yet.</p>
            <ul className="mt-10 grid gap-5 lg:grid-cols-3">
              {[["I stopped re-sorting my list every morning. It tells me what's first, and I can see why.", "a student preparing for finals"], ["It told me on Tuesday that Friday wasn't going to work. That is the whole job.", "a founder shipping a first version"], ["My streak survived a weekend away. I trust it more for that.", "a freelance designer"]].map(([q, who]) => (
                <li key={who} className="card flex flex-col p-6"><blockquote className="flex-1 text-lg leading-snug">“{q}”</blockquote><p className="mt-5 text-sm text-ink-3">Sample quote: {who}</p></li>
              ))}
            </ul>
          </div>
        </section>

        <section id="faq" className={`${wrap} grid scroll-mt-20 gap-10 py-20 sm:py-28 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-16`}>
          <h2 className={h2}>Questions</h2>
          <div className="divide-y divide-line border-y border-line">
            {[
              ["Can NOVA change my tasks on its own?", "No. It can only suggest changes from a short, fixed list, and each one waits for you to press its button."],
              ["What happens when the AI is unavailable?", "Planning, priorities, scheduling and reviews all have a built-in engine that runs without AI. The app tells you which one answered."],
              ["Who can see my tasks?", "Only you. The database itself checks ownership on each row, so one account can't read another's. When you use NOVA, the relevant tasks are sent to Anthropic's Claude API to write the answer."],
              ["Does it work with my calendar?", "You can import and export calendar files from Google, Apple and Outlook. Live two-way sync isn't built yet."],
              ["Is the demo real?", "Yes. It runs the same code as an account, with sample data that stays in your browser."],
            ].map(([q, a]) => <details key={q} className="group py-4"><summary className="flex list-none items-center justify-between gap-4 text-lg font-medium [&::-webkit-details-marker]:hidden">{q}<span aria-hidden className="relative size-4 shrink-0 before:absolute before:inset-x-0 before:top-1/2 before:h-0.5 before:-translate-y-1/2 before:bg-ink-3 after:absolute after:inset-y-0 after:left-1/2 after:w-0.5 after:-translate-x-1/2 after:bg-ink-3 group-open:after:hidden" /></summary><p className="mt-2 max-w-[62ch] text-ink-2">{a}</p></details>)}
          </div>
        </section>

        <section className={`${wrap} pb-24`}>
          <div className="relative overflow-hidden rounded-3xl bg-primary px-6 py-14 text-on-primary sm:px-12 sm:py-20">
            <NovaStar className="absolute -right-16 -top-16 size-80 opacity-15" />
            <h2 className="relative max-w-[16ch] text-4xl font-semibold tracking-[-0.035em] sm:text-5xl">Turn one intention into today&apos;s first step.</h2>
            <a href={start} className="relative mt-8 inline-flex h-12 items-center rounded-xl bg-white px-6 font-medium text-[#3a22b0] transition-transform active:scale-[0.98]">Start Your Journey</a>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className={`${wrap} flex flex-wrap items-center gap-x-8 gap-y-4 py-10`}>
          <div className="mr-auto"><Wordmark /><p className="mt-2 text-sm text-ink-3">Turn intentions into achievements.</p></div>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2 text-ink-2">
            <a href="#features" className="hover:text-ink hover:underline">Features</a><a href="#faq" className="hover:text-ink hover:underline">Questions</a><a href="/demo" className="hover:text-ink hover:underline">Demo</a>{accountsConfigured && <LinkPlain href="/login">Log in</LinkPlain>}
          </nav>
        </div>
      </footer>
    </>
  );
}

const LinkPlain = ({ href, children }: { href: string; children: ReactNode }) => <a href={href} className="hover:text-ink hover:underline">{children}</a>;

function Feature({ title, children, demo, flip }: { title: string; children: ReactNode; demo: ReactNode; flip?: boolean }) {
  return (
    <section className="grid items-center gap-8 lg:grid-cols-2 lg:gap-16">
      <div className={flip ? "lg:order-2" : ""}><h2 className={h2}>{title}</h2><p className="mt-4 max-w-[52ch] text-lg text-ink-2">{children}</p></div>
      <div className="min-w-0">{demo}</div>
    </section>
  );
}

/** The logo's trajectory at full size: one arc behind the hero, drawn once. */
function Trajectory() {
  return (
    <svg viewBox="0 0 1440 640" preserveAspectRatio="xMidYMax slice" aria-hidden className="pointer-events-none absolute inset-0 size-full">
      <path d="M-40 600C420 700 1010 560 1480 60" pathLength={1} className="trajectory fill-none stroke-blue" strokeWidth="1.5" />
    </svg>
  );
}
