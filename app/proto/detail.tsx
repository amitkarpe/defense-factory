import { useState } from "react";
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  Descriptions,
  Input,
  Modal,
  Row,
  Skeleton,
  Space,
  Tag,
  Timeline,
  Typography,
} from "antd";
import {
  ArrowLeftOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  LockOutlined,
  SafetyCertificateOutlined,
} from "@ant-design/icons";
import { api, due, sgt, useApi } from "./data.ts";
import { ErrorState, useShell } from "./main.tsx";
import { RequestDialog, severityColor, statusColor } from "./findings.tsx";
export function Detail({ id }: { id: string }) {
  const query = useApi("/findings/" + id),
    { person, go } = useShell(),
    { message } = App.useApp();
  const [ask, setAsk] = useState(false),
    [rejecting, setRejecting] = useState(false),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const data = query.data?.data;
  if (query.isError)
    return (
      <ErrorState error={query.error} retry={() => void query.refetch()} />
    );
  if (!data) return <Skeleton active paragraph={{ rows: 16 }} />;
  const { finding: f, rule, request, timeline } = data;
  const pending = f.status === "requested" && request?.state === "pending";
  const canDecide =
    pending && person.role === "manager" && request.requester !== person.name;
  const explanation =
    person.role === "viewer"
      ? "You are a viewer. Viewers can read; they cannot request or approve."
      : request?.requester === person.name && pending
        ? "You requested this fix. Another person who is a manager must decide."
        : person.role === "ops"
          ? "You are an ops engineer. A different manager must approve the request."
          : "You are a manager. You can review another person’s request.";
  async function decide(action: string) {
    setBusy(true);
    setError("");
    try {
      const result = await api(
        person.name,
        `/requests/${request.id}/${action}`,
        "POST",
        action === "reject" ? { reason } : {},
      );
      message.success(
        result.state === "done"
          ? "Sample fix applied and re-checked."
          : "Request " + result.state,
      );
      setRejecting(false);
      void query.refetch();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div data-testid="detail" className="detail">
      <Button
        type="text"
        icon={<ArrowLeftOutlined />}
        onClick={() => go("/findings?status=open,requested")}
      >
        Back to findings
      </Button>
      <div className="detail-heading">
        <div className="eyebrow">FINDING {f.id}</div>
        <Typography.Title level={2}>{f.title}</Typography.Title>
        <Space>
          <Tag color={severityColor[f.severity]}>{f.severity}</Tag>
          <Tag color={statusColor[f.status]}>{f.status}</Tag>
          <Tag>{f.module}</Tag>
          <Typography.Text
            type={due(f.due_at).includes("late") ? "danger" : "secondary"}
          >
            <ClockCircleOutlined /> {due(f.due_at)}
          </Typography.Text>
        </Space>
      </div>
      <Row gutter={20}>
        <Col span={15}>
          <Card title="Resource" className="detail-card">
            <Descriptions
              column={2}
              size="small"
              items={[
                { key: "name", label: "Name", children: f.resource, span: 2 },
                { key: "type", label: "Type", children: f.type },
                { key: "account", label: "Account", children: f.account },
                { key: "region", label: "Region", children: f.region },
                { key: "owner", label: "Owner", children: f.owner },
              ]}
            />
          </Card>
          <Card title="Why it matters" className="detail-card">
            <Typography.Paragraph>{rule.why}</Typography.Paragraph>
            <div className="comparison">
              <div>
                <span>EXPECTED</span>
                <p>
                  <CheckCircleOutlined /> {rule.expected}
                </p>
              </div>
              <div>
                <span>FOUND</span>
                <p>{rule.found}</p>
              </div>
            </div>
            <div className="fixed-command">
              <Typography.Text type="secondary">
                <LockOutlined /> Fixed command · no free commands
              </Typography.Text>
              <pre>{rule.fix}</pre>
            </div>
          </Card>
          <Card title="Activity" className="detail-card">
            <div data-testid="timeline">
              <Timeline
                items={timeline.map((e: any) => ({
                  color:
                    e.action === "re-checked" || e.action === "fixed"
                      ? "green"
                      : e.action === "requested"
                        ? "orange"
                        : "blue",
                  children: (
                    <div className="event">
                      <strong>
                        {e.action[0].toUpperCase() + e.action.slice(1)}
                      </strong>
                      <Typography.Text type="secondary">
                        {sgt(e.at)}
                      </Typography.Text>
                      <p>
                        {e.actor} <Tag>{e.role}</Tag>
                        {e.action === "approved" && (
                          <Tag color="blue">TEST approval</Tag>
                        )}
                      </p>
                    </div>
                  ),
                }))}
              />
            </div>
          </Card>
        </Col>
        <Col span={9}>
          <Card
            title={
              <Space>
                <SafetyCertificateOutlined /> Change request
              </Space>
            }
            className="request-card"
            extra={
              request && (
                <Tag color={request.state === "pending" ? "gold" : "green"}>
                  {request.state}
                </Tag>
              )
            }
          >
            {request ? (
              <>
                <Typography.Text type="secondary">{request.id}</Typography.Text>
                <Descriptions
                  column={1}
                  size="small"
                  style={{ marginTop: 16 }}
                  items={[
                    {
                      key: "ask",
                      label: "Requested by",
                      children: <strong>{request.requester}</strong>,
                    },
                    {
                      key: "reason",
                      label: "Reason",
                      children: request.reason,
                    },
                    {
                      key: "when",
                      label: "Requested",
                      children: sgt(request.created_at),
                    },
                    {
                      key: "who",
                      label: "May approve",
                      children: "Another person with the manager role",
                    },
                  ]}
                />
                {request.approver && (
                  <Typography.Paragraph>
                    Decided by <strong>{request.approver}</strong>
                  </Typography.Paragraph>
                )}
              </>
            ) : (
              <Typography.Paragraph>
                No request has been made for this finding.
              </Typography.Paragraph>
            )}
            <Alert
              type={canDecide ? "info" : "warning"}
              showIcon
              message={explanation}
              style={{ margin: "18px 0" }}
            />
            {f.status === "open" && person.role === "ops" && (
              <Button type="primary" block onClick={() => setAsk(true)}>
                Request fix
              </Button>
            )}
            {canDecide && (
              <Space direction="vertical" style={{ width: "100%" }}>
                <Button
                  type="primary"
                  block
                  data-testid="approve"
                  loading={busy}
                  onClick={() => void decide("approve")}
                >
                  Approve & apply sample fix
                </Button>
                <Button
                  block
                  data-testid="reject"
                  onClick={() => setRejecting(true)}
                >
                  Reject with a reason
                </Button>
              </Space>
            )}
            {f.status === "fixed" && (
              <Alert
                type="success"
                showIcon
                message="Fixed in this sample estate"
                description="The mock fix was read back. See the timeline for who approved and re-checked it."
              />
            )}
            {error && (
              <Alert type="error" message={error} style={{ marginTop: 12 }} />
            )}
            <div className="safety-note">
              <LockOutlined /> Sample only. No AWS command is sent.
            </div>
          </Card>
        </Col>
      </Row>
      <RequestDialog
        open={ask}
        onClose={() => setAsk(false)}
        selection={{
          count: 1,
          names: [f.title + " · " + f.resource],
          payload: { ids: [{ id: f.id, revision: f.revision }] },
        }}
        onDone={() => void query.refetch()}
      />
      <Modal
        title="Why reject this request?"
        open={rejecting}
        onCancel={() => setRejecting(false)}
        okText="Reject request"
        confirmLoading={busy}
        okButtonProps={{ disabled: reason.trim().length < 3 }}
        onOk={() => void decide("reject")}
      >
        <Input.TextArea
          aria-label="Reject reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={500}
          rows={3}
        />
      </Modal>
    </div>
  );
}
