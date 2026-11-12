import { AgentCoreApplication, type AgentCoreApplicationProps } from '@aws/agentcore-cdk';
import { CfnResource, Stack, aws_iam as iam, aws_bedrockagentcore as bac, type StackProps } from 'aws-cdk-lib';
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
    const adapter = this.application.runtime('reader_api');
    // Two actions on one resource: the adapter may invoke this Harness and nothing else.
    // Both are needed: InvokeHarness is also checked as InvokeAgentRuntime on the Harness ARN (without it the call fails AccessDenied; tested live 12 Nov).
    adapter.addToRolePolicy(new iam.PolicyStatement({ actions: ['bedrock-agentcore:InvokeHarness', 'bedrock-agentcore:InvokeAgentRuntime'], resources: [reader.harnessArn] }));
    adapter.addEnvironmentVariable('HARNESS_ARN', reader.harnessArn);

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
