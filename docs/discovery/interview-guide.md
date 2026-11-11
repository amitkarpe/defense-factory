# Interview guide (30 minutes)

**For:** L1 ops engineer, team lead, security (TISO or analyst). One person per session. Same shape each time, so answers can be compared.

**One rule above all: ask about the pain first. Show nothing until the end.** A demo early makes people judge the screen instead of describing their week.

```
 0-3 min   open          5-20 min   their week, their pain          20-27 min   show (optional)      27-30 min   close
 why we're here          one real advisory, then the next one       only if they ask / at the end    thanks, who else?
```

## Before

- Book 30 minutes. Ask to talk about **one recent advisory** they handled; they can look it up.
- Tell them: no wrong answers; we are learning, not testing them; notes only for the team.
- Bring: this page, a timer, [advisory-timeline.md](advisory-timeline.md) for later.
- Do **not** bring the product, a slide or a screenshot until minute 20.

## Open (3 min)

Say: "We are building a tool for security advisories. I want to hear how you do it today. I will not show you anything yet." Ask permission to take notes.

## Core questions

Ask in this order. Let them talk. Ask "and then?" and "what did that cost you?" Do not suggest answers.

| # | Question | Listen for |
|---|---|---|
| 1 | Tell me about the last advisory you handled. Start from when it arrived. | The real steps, not the policy |
| 2 | What was the **hardest** part? What took longest? | Waits, handoffs |
| 3 | Who did you have to ask? What did you wait for? | The approval chain |
| 4 | What do you do when the advisory is **not about us**, or the vendor patches it? How sure are you? | "No action" risk, trust |
| 5 | Where do you keep the record? Has anyone ever asked you to prove it? | Evidence, audit |
| 6 | What do you check after the fix? How do you know it worked? | Verification |
| 7 | What did you copy and paste? What did you type twice? | Waste |
| 8 | When did a fix go wrong or get rolled back? What happened next? | Fear, rollback |
| 9 | If you could remove **one** step, which? | Priority |
| 10 | What would make you **not trust** a tool that did part of this? | Trust, limits |

## Extra prompts by role

| Role | Also ask |
|---|---|
| **L1 ops engineer** | What do you do at 2 am if a critical advisory lands? What are you **not** allowed to do alone? Which command do you fear? |
| **Team lead** | What do you review, and what do you just trust? How do you pick who does it? What do you tell your manager? |
| **Security (TISO / analyst)** | What makes you accept "done"? What do you refuse? What would you want in a record? How do you hear about advisories? |

## Show (optional, minutes 20 to 27)

Only if they ask, or if the pain questions are done. Show **one** screen. Ask: "What do you expect this to do? What is missing? What would you not click?" Do not explain it first.

## Close (3 min)

- "What did I not ask that I should have?"
- "Who else should I talk to?"
- Thank them. Say what happens next, and when.

## Notes sheet (fill straight after)

| Field | Value |
|---|---|
| Role (not name), date (SGT) | |
| Top 3 pains, in their words | 1. 2. 3. |
| A number they gave (minutes, count, how often) | |
| A workaround they showed or described | |
| What they said they would **not** trust | |
| A surprise | |
| Follow-up asked of us | |
