# Cost and resources per project (Goal 23)

Amit, 12 Nov 2026: "How can I distinguish defense factory cost, $10, and other project cost, $20 per month?" and "if we just delete one project, it will delete everything".
Issue: [#150](https://github.com/amitkarpe/defense-factory/issues/150). Reworked on 12 Nov 2026 for the free lab account (profile `lab`, [#157](https://github.com/amitkarpe/defense-factory/issues/157)); the paid `amit` account is no longer used.

## Choice: one tag, one budget, one resource group

| | A. A tag on everything | B. One AWS account per project |
|---|---|---|
| Cost per project | Cost Explorer grouped by the tag; a budget per tag value | Each account has its own bill (consolidated billing still adds them up) |
| List and delete one project | A resource group by the tag lists the tagged, supported resources in ap-southeast-1; global, unsupported and untagged ones need other cover (the #152 inventory) | Close or empty one account: nothing else is touched |
| Work to start | Almost none: every resource this project makes already carries `project=defense-factory` | A new account, new roles, new network, and every script and the lab guard re-pointed |
| Limits | Only tagged things show. Some services cannot be tagged, and tax and shared items stay "no project tag" | AWS "projects" (AWS Settings) are one account each, but they are placed in US East (Ohio), Europe (Stockholm) or Asia Pacific (Sydney), not Singapore. A per-project spend limit is only on the paid plan |
| Cost | Free (Cost Explorer reads in this tool cost about USD 0.01 each; monitoring budgets are free, only action-enabled budgets are limited to the first two) | Free to create, but a new account is Amit's decision |

**Picked: A**, the simplest. Reasons: the tag is already there (the lowercase key `project`), the lab guard and tests keep working, and nothing is moved.
**Proposal only (not done):** if Amit later wants a hard wall between projects (separate bills and "delete the account"), make one account per project. That is Amit's decision.

## What is set up (in the lab account, free)

`lab/lab.sh project setup` (safe to run again):

1. Activates the cost allocation tag **`project`** (lowercase, the key the stacks carry; AWS tag keys are case-sensitive, so `Project` is another key). The lab account is on its own (it is in no Organization). It costs nothing. Every cost view and the budget below are still filtered to this one account, so another account's cost can never land in the numbers.
2. Asks AWS for this month's tag data (backfill). Without it only new usage is tagged, from the activation.
3. Makes the resource group `defense-factory`: the supported resources in ap-southeast-1 that carry `project=defense-factory`. It is not "every resource": global services, unsupported types and untagged items are outside it.
4. Makes the budget `defense-factory`: USD 15 a month, filtered by the tag and by this account. It only tracks; it sends no alert or email (add one in the Budgets console if wanted). `DF_PROJECT_BUDGET_USD` changes the limit.

## How to use it

| Question | Command |
|---|---|
| What did this project cost this month, and what did the rest cost? | `lab/lab.sh project show` (the "no project tag" line is everything else) |
| What does this project own? | `lab/lab.sh project list` |
| Delete only this project? | `lab/lab.sh down` and the `clear` commands delete by stack and tag, never by account. `project list` is the list a clean-up has to cover |

Tag data can take up to 24 hours to appear after setup; until then everything shows as "no project tag".

## Keep it true

- New resources need the tag `project=<name>` (lowercase), or they show as "no project tag". Other projects should use their own value.
- The resource group covers Singapore (ap-southeast-1). Global services show in the cost view but not in the group.
- Old resources of other projects are listed by Issue #152, read-only; nothing is deleted without Amit's word. That inventory is of the paid `amit` account; the lab account holds other projects' items too (an EKS network, several stacks and one old server), which carry no `project=defense-factory` tag.
- A resource group is slow to forget: servers deleted a minute ago can stay on `project list` for a short time. Check the real state with `lab/lab.sh status` and the read-backs of `down`.

## Removed from the paid `amit` account (12 Nov 2026)

Amit's word ("Turn it off", 12 Nov 2026, relayed by the manager, recorded on [#150](https://github.com/amitkarpe/defense-factory/issues/150)): the cost allocation tag `project` is inactive again, and the resource group `defense-factory` and the USD 15 budget `defense-factory` that the first version of #150 made there are deleted. Nothing else in `amit` was touched.
