# Instructions for coding agents: runtime `reader_api`

You are writing the code for an AgentCore runtime. The AgentCore CLI deploys
this folder. Follow these rules exactly, or `agentcore dev` and
`agentcore deploy` will fail. `README.md` in this folder explains each rule
in more detail.

## Must

- Put the entrypoint in `main.ts` at the root of this folder. The CLI bundles
  it into `main.js`, which `agentcore.json` records as the entrypoint. A
  `"main"` in `package.json` other than `"main.ts"` is ignored.
- Implement the runtime contract with the AgentCore SDK for TypeScript
  (`bedrock-agentcore`, https://github.com/aws/bedrock-agentcore-sdk-typescript);
  examples: https://github.com/awslabs/amazon-bedrock-agentcore-samples.
- Serve the AgentCore HTTP contract on `0.0.0.0` port 8080: `POST /invocations`
  (JSON in; JSON or `text/event-stream` out) and `GET /ping` (returns
  `{"status": "Healthy"}` or `{"status": "HealthyBusy"}`). Use
  `BedrockAgentCoreApp` from `bedrock-agentcore/runtime`; it implements both.
- Start the server with `app.run({ port: parseInt(process.env.PORT ?? '8080') })`.
- Declare every dependency in `package.json`, including `bedrock-agentcore`
  and `tsx` (used by `agentcore dev`).
- Set `engines.node` to a range that includes at least one of
  18, 20 and 22. It constrains `runtimeVersion` in `agentcore.json`: the
  CLI keeps the current version while the range allows it, and only replaces
  it (with the highest allowed) when the range excludes it.
- Run `npm install` so `node_modules` exists; deploy bundles from it.
- Read resource IDs from environment variables (`MEMORY_<NAME>_ID`,
  `AGENTCORE_GATEWAY_<NAME>_URL`, `CREDENTIAL_<NAME>_NAME`, ...) and handle
  them being missing.
- Treat a Gateway URL according to its protocol: an MCP Gateway URL is already
  an MCP endpoint; a `protocolType: "None"` URL is a bare origin, so append
  `/mcp` for MCP or the route required by the HTTP target.
- Use the `X-Amzn-Bedrock-AgentCore-Runtime-Session-Id` header to tell
  conversations apart. Custom headers only arrive if they are named
  `X-Amzn-Bedrock-AgentCore-Runtime-Custom-*` and listed in
  `requestHeaderAllowlist`.

## Must not

- Do not use top-level `await` in `main.ts` or anything it imports; the
  bundle is CommonJS.
- Do not hardcode secrets or put `.env` files in this folder. Use
  `agentcore add credential` and `withApiKey`.
- Do not edit `agentcore/agentcore.json` unless the user asks. Set the build
  settings in the code instead (`Dockerfile`, `engines.node`); the CLI updates
  `agentcore.json` from them.
- Do not add a `Dockerfile` unless the user wants a container build.
  Adding one switches this runtime to container mode.
- If you implement `/ping` yourself, do not set `time_of_last_update` to the
  current time on every ping; only change it when the status changes.

## Check your work

- Run `npm install`, then `agentcore dev`, and invoke it locally.
- Run `agentcore deploy` when the user is ready.
- Contract reference: https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/runtime-http-protocol-contract.html
