# dfg38: AgentCore backend (Goal 38, Issue #183)

The AI reader as an [agentcore-cli](https://github.com/aws/agentcore-cli) project (v1.0.2), in the free `lab` account only.

```
bridge → Runtime "reader_api" (adapter) → Harness "reader" (Bedrock, no tools)
```

- `app/reader/` the Harness: model, prompt (copy of `lab/agent-prompt.txt`), no tools, 1 iteration, 60 s.
- `app/reader_api/` the Runtime adapter: accepts only `{task: EXTRACT|COMPARE|SUMMARIZE, text}`, fixed limits, returns one validated JSON object. Anything else is refused. It may call one Harness and nothing else (IAM: two actions, both on the Harness only, in `agentcore/cdk/lib/cdk-stack.ts`).
- `bridge/agent.ts` uses the Runtime when it is READY (name `dfg38_default_reader_api`), else the older reader of `lab/agent.sh`. `DF_READER=harness` forces the older one.

Commands (run from this folder; the lab profile and Singapore only, never the paid `amit` account):

```bash
export AWS_PROFILE=lab AWS_REGION=ap-southeast-1
alias agentcore='npm exec --yes --package=@aws/agentcore@1.0.2 -- agentcore'
agentcore status --json
agentcore invoke --runtime reader_api --payload '{"task":"EXTRACT","text":"..."}' --json
agentcore logs runtime --name reader_api --since 5m --json
agentcore deploy          # after a change; the stack is AgentCore-dfg38-default
```

Private and not in Git: `agentcore/aws-targets.json` (holds the lab account), `agentcore/.cli/`. The CDK bootstrap stack `CDKToolkit` is shared in the lab account and stays after teardown.
Teardown: remove the resources from `agentcore/agentcore.json` and run `agentcore deploy --yes`, or delete the stack `AgentCore-dfg38-default`.
