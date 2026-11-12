import { AgentCoreApplication, type AgentCoreApplicationProps } from '@aws/agentcore-cdk';
import { CfnResource, Stack, Tags, aws_iam as iam, aws_bedrock as bedrock, aws_bedrockagentcore as bac, type StackProps } from 'aws-cdk-lib';
import { Construct } from 'constructs';

export interface AgentCoreStackProps extends StackProps {
  /** Props for the AgentCore application, produced by transformAgentCoreJson from agentcore/agentcore.json. */
  application: AgentCoreApplicationProps;
}

/**
 * The stack the AgentCore CLI deploys. Everything declared in agentcore/agentcore.json is
 * created by the AgentCoreApplication construct. Add your own resources below it and wire
 * them to your runtimes and harnesses through the application's accessors.
 */
export class AgentCoreStack extends Stack {
  public readonly application: AgentCoreApplication;

  constructor(scope: Construct, id: string, props: AgentCoreStackProps) {
    super(scope, id, props);
    this.application = new AgentCoreApplication(this, 'Application', props.application);

    // Goal 38 M1: the Runtime adapter may invoke ONE thing, the Harness "reader", and gets its ARN from here (never from the caller).
    const reader = this.application.harness('reader');
    const advisor = this.application.harness('advisor'); // M3: the one Harness with memory
    const adapter = this.application.runtime('reader_api');
    // Two actions on one resource: the adapter may invoke this Harness and nothing else.
    // Both are needed: InvokeHarness is also checked as InvokeAgentRuntime on the Harness ARN (without it the call fails AccessDenied; tested live 12 Nov).
    adapter.addToRolePolicy(new iam.PolicyStatement({ actions: ['bedrock-agentcore:InvokeHarness', 'bedrock-agentcore:InvokeAgentRuntime'], resources: [reader.harnessArn, advisor.harnessArn] }));
    adapter.addEnvironmentVariable('HARNESS_ARN', reader.harnessArn);
    adapter.addEnvironmentVariable('ADVISOR_ARN', advisor.harnessArn);

    // Goal 38 M2: the Harness reaches the read Gateway; the Gateway's Policy engine allows ONE call from ONE caller. Everything else is denied.
    const gateway = this.application.gateway('df-reads');
    const engine = this.application.policyEngine('df_policy');
    // The Harness YAML holds a placeholder for the Gateway ARN (no account number in Git); the real one goes in here.
    const harnessResource = reader.node.findAll().find((n) => n instanceof CfnResource && n.cfnResourceType === 'AWS::BedrockAgentCore::Harness') as CfnResource;
    harnessResource.addPropertyOverride('Tools.0.Config.AgentCoreGateway.GatewayArn', gateway.gatewayArn);
    // Cedar: principal = the Harness's execution role (the one verified identity). For an assumed role the Gateway names the caller
    // arn:aws:sts::<account>:assumed-role/<role-name> (no session part), not the role ARN, so the ARN form would match nothing. Action = the one discovered tool name, resource = this Gateway,
    // condition = the one lab this deployment belongs to. There is no other permit, so every other call is denied by default.
    const allow = new bac.CfnPolicy(this, 'AllowLabStatus', {
      name: 'allow_lab_status',
      policyEngineId: engine.policyEngineId,
      description: 'The Harness may read the status of lab worker1 and nothing else.',
      validationMode: 'FAIL_ON_ANY_FINDINGS',
      definition: { cedar: { statement: [
        'permit(',
        `  principal == AgentCore::IamEntity::"arn:aws:sts::${this.account}:assumed-role/${reader.role.roleName}",`,
        '  action == AgentCore::Action::"facts___readLabStatus",',
        `  resource == AgentCore::Gateway::"${gateway.gatewayArn}"`,
        ')',
        'when { context.input.lab == "worker1" };',
      ].join('\n') } },
    });
    allow.node.addDependency(gateway);
    // M3: the one knowledge base search, same caller, same Gateway. Only plain Retrieve (one search, no extra model calls); AgenticRetrieveStream is not in the project, so it stays denied.
    const allowDocs = new bac.CfnPolicy(this, 'AllowDocsRetrieve', {
      name: 'allow_docs_retrieve',
      policyEngineId: engine.policyEngineId,
      description: 'The Harness may search the knowledge base with Retrieve and nothing else there.',
      validationMode: 'FAIL_ON_ANY_FINDINGS',
      definition: { cedar: { statement: [
        'permit(',
        `  principal == AgentCore::IamEntity::"arn:aws:sts::${this.account}:assumed-role/${reader.role.roleName}",`,
        '  action == AgentCore::Action::"docs___Retrieve",',
        `  resource == AgentCore::Gateway::"${gateway.gatewayArn}"`,
        ');',
      ].join('\n') } },
    });
    allowDocs.node.addDependency(gateway);
    allowDocs.node.addDependency(allow); // policies in one engine are created one after the other

    // Goal 38 M3: one Bedrock Guardrail on every model call. The adapter (not the caller) sets it per call: agentcore-cli v1.0.2 has no YAML field for it.
    // Prompt-attack filter on input only (security text that describes an exploit must still pass), and a block on secrets typed or pasted into a notice.
    const guardrail = new bedrock.CfnGuardrail(this, 'Guardrail', {
      name: 'defense-factory-g38',
      description: 'Defense Factory Goal 38: block prompt attacks and secrets in the reader input.',
      blockedInputMessaging: 'Blocked by the Defense Factory guardrail.',
      blockedOutputsMessaging: 'Blocked by the Defense Factory guardrail.',
      contentPolicyConfig: { filtersConfig: [{ type: 'PROMPT_ATTACK', inputStrength: 'HIGH', outputStrength: 'NONE' }] },
      sensitiveInformationPolicyConfig: { piiEntitiesConfig: ['AWS_ACCESS_KEY', 'AWS_SECRET_KEY', 'PASSWORD'].map((type) => ({ type, action: 'BLOCK' })) },
    });
    const guardrailVersion = new bedrock.CfnGuardrailVersion(this, 'GuardrailVersion', { guardrailIdentifier: guardrail.attrGuardrailId, description: 'defense-factory-g38' });
    for (const harness of [reader, advisor]) harness.addToRolePolicy(new iam.PolicyStatement({ actions: ['bedrock:ApplyGuardrail'], resources: [guardrail.attrGuardrailArn] }));
    adapter.addEnvironmentVariable('GUARDRAIL_ARN', guardrail.attrGuardrailArn);
    adapter.addEnvironmentVariable('GUARDRAIL_VERSION', guardrailVersion.attrVersion);
    Tags.of(guardrail).add('project', 'defense-factory-g38');

    // Example: give a runtime a DynamoDB table.
    //
    // import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
    // const orders = new dynamodb.Table(this, 'Orders', {
    //   partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
    // });
    // const checkout = this.application.runtime('checkout'); // or .harness('support')
    // checkout.grantReadWrite(orders);
    // checkout.addEnvironmentVariable('ORDERS_TABLE', orders.tableName);
  }
}
