#!/usr/bin/env node
import { App } from 'aws-cdk-lib';
import { readAgentCoreProject, resolveTargetStacks, transformAgentCoreJson } from '@aws/agentcore-cdk';
import { AgentCoreStack } from '../lib/cdk-stack';

try {
  // The AgentCore CLI runs this app from agentcore/cdk/; readAgentCoreProject walks up to agentcore/.
  const project = readAgentCoreProject();
  // Goal 38 M3: agentcore.json keeps a placeholder knowledge base ID (private bindings stay out of Git); the real one comes from the environment (kb/kb.sh up).
  const KB_PLACEHOLDER = '0000000000';
  const kbId = process.env.DFG38_KB_ID;
  const json = JSON.stringify(project.agentCoreJson);
  if (json.includes(`"${KB_PLACEHOLDER}"`) && !/^[A-Z0-9]{10}$/.test(kbId ?? '')) throw new Error('Set DFG38_KB_ID to the ten-character knowledge base ID (see kb/kb.sh).');
  const agentCoreJson = JSON.parse(kbId ? json.replaceAll(`"${KB_PLACEHOLDER}"`, JSON.stringify(kbId)) : json);
  const app = new App();
  for (const stack of resolveTargetStacks({
    projectName: project.projectName,
    targets: project.targets,
    deployedState: project.deployedState,
  })) {
    new AgentCoreStack(app, stack.stackName, {
      env: stack.env,
      tags: stack.tags,
      description: stack.description,
      application: transformAgentCoreJson(agentCoreJson, {
        projectRoot: project.projectRoot,
        credentials: stack.credentials,
        target: stack.target,
      }),
    });
  }
  app.synth();
} catch (error) {
  console.error('AgentCore CDK synthesis failed:', error instanceof Error ? error.message : error);
  process.exit(1);
}
