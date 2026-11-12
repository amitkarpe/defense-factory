import {
  AppstoreOutlined,
  ArrowRightOutlined,
  ClockCircleOutlined,
  ExclamationCircleOutlined,
  SafetyCertificateOutlined,
} from "@ant-design/icons";
import {
  Avatar,
  Button,
  Card,
  Col,
  List,
  Row,
  Skeleton,
  Space,
  Statistic,
  Tag,
  Typography,
} from "antd";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useApi, number, NOW } from "./data.ts";
import { ErrorState, useShell } from "./main.tsx";
const colors = {
  critical: "#ef5e69",
  high: "#f5a252",
  medium: "#7584ef",
  low: "#42b7a2",
};
export function Overview() {
  const query = useApi("/overview"),
    requests = useApi("/requests?state=pending");
  const { go, person, dark } = useShell();
  const o = query.data?.data;
  if (query.isError)
    return (
      <ErrorState error={query.error} retry={() => void query.refetch()} />
    );
  if (!o) return <Skeleton active paragraph={{ rows: 14 }} />;
  const open = "status=open,requested";
  const tiles = [
    {
      id: "open",
      label: "Open findings",
      filter: open,
      icon: <AppstoreOutlined />,
      color: "#315eea",
    },
    {
      id: "critical",
      label: "Critical open",
      filter: open + "&severity=critical",
      icon: <ExclamationCircleOutlined />,
      color: "#e54b61",
    },
    {
      id: "overdue",
      label: "Overdue",
      filter: "due=overdue",
      icon: <ClockCircleOutlined />,
      color: "#df8c31",
    },
    {
      id: "due7",
      label: "Due in 7 days",
      filter: "due=7d",
      icon: <ClockCircleOutlined />,
      color: "#7660d6",
    },
    {
      id: "fixed7",
      label: "Fixed in 7 days",
      filter: "status=fixed&fixed=7d",
      icon: <SafetyCertificateOutlined />,
      color: "#159879",
    },
  ];
  const modules = ["compliance", "patching", "cost", "monitoring"].map(
    (module) => ({
      module,
      ...Object.fromEntries(
        Object.keys(colors).map((s) => [
          s,
          o.byModule.find((r: any) => r.module === module && r.severity === s)
            ?.n ?? 0,
        ]),
      ),
    }),
  );
  const axis = { fontSize: 11, fill: dark ? "#aab8d0" : "#77859c" };
  return (
    <div className="overview">
      <div className="page-heading">
        <div>
          <div className="eyebrow">ESTATE HEALTH</div>
          <Typography.Title level={2}>
            Your estate, at a glance
          </Typography.Title>
          <Typography.Text type="secondary">
            10 accounts. 4,000 resources. One clear picture of what needs
            attention.
          </Typography.Text>
        </div>
        <Button
          icon={<ArrowRightOutlined />}
          onClick={() => go("/findings?" + open)}
        >
          Open work queue
        </Button>
      </div>
      <div className="metrics">
        {tiles.map((t) => (
          <Card
            key={t.id}
            className="metric"
            hoverable
            data-testid={"tile-" + t.id}
            onClick={() => go("/findings?" + t.filter)}
          >
            <div className="metric-label">
              {t.label}
              <span style={{ color: t.color }}>{t.icon}</span>
            </div>
            <Statistic
              value={o.tiles[t.id].value}
              valueStyle={{ color: t.color, fontWeight: 650, fontSize: 31 }}
            />
            <small
              className={
                o.tiles[t.id].delta > 0 && t.id !== "fixed7"
                  ? "delta warn"
                  : "delta"
              }
            >
              {o.tiles[t.id].delta > 0 ? "+" : ""}
              {number(o.tiles[t.id].delta)} <span>vs the 7 days before</span>
            </small>
          </Card>
        ))}
      </div>
      <Row gutter={18} className="chart-row">
        <Col span={14}>
          <Card
            title="Progress over 30 days"
            extra={<Tag color="green">Opened vs fixed</Tag>}
          >
            <div className="chart">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={o.trend}
                  margin={{ left: -23, right: 10, top: 8, bottom: 0 }}
                  onClick={(state: any) =>
                    state?.activeLabel && go("/findings?" + open)
                  }
                >
                  <defs>
                    <linearGradient id="openedFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#315eea" stopOpacity={0.2} />
                      <stop offset="100%" stopColor="#315eea" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    vertical={false}
                    stroke={dark ? "#273247" : "#edf0f5"}
                  />
                  <XAxis
                    dataKey="day"
                    tick={axis}
                    tickFormatter={(x) => x.slice(5)}
                    tickLine={false}
                    axisLine={false}
                    minTickGap={24}
                  />
                  <YAxis tick={axis} tickLine={false} axisLine={false} />
                  <Tooltip />
                  <Legend iconType="circle" />
                  <Area
                    isAnimationActive={false}
                    name="Opened"
                    type="monotone"
                    dataKey="opened"
                    stroke="#315eea"
                    fill="url(#openedFill)"
                    strokeWidth={2}
                  />
                  <Area
                    isAnimationActive={false}
                    name="Fixed"
                    type="monotone"
                    dataKey="fixed"
                    stroke="#25a487"
                    fill="transparent"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </Col>
        <Col span={10}>
          <Card
            title="Open work by module"
            extra={
              <Typography.Text type="secondary">By severity</Typography.Text>
            }
          >
            <div className="chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={modules}
                  layout="vertical"
                  margin={{ left: 5, right: 5, top: 8, bottom: 0 }}
                >
                  <XAxis
                    type="number"
                    tick={axis}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="module"
                    width={88}
                    tick={{ ...axis, textTransform: "capitalize" } as any}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip />
                  <Legend iconType="circle" />
                  {Object.entries(colors).map(([severity, color]) => (
                    <Bar
                      isAnimationActive={false}
                      key={severity}
                      name={severity}
                      dataKey={severity}
                      stackId="a"
                      fill={color}
                      barSize={22}
                      onClick={(row: any) =>
                        go(
                          "/findings?" +
                            open +
                            "&module=" +
                            (row.module ?? row.payload?.module) +
                            "&severity=" +
                            severity,
                        )
                      }
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </Col>
      </Row>
      <Row gutter={18} className="lists-row">
        <Col span={13}>
          <Card
            title="Accounts that need attention"
            extra={
              <Typography.Text type="secondary">
                Open critical + high
              </Typography.Text>
            }
          >
            <List
              size="small"
              dataSource={o.topAccounts}
              renderItem={(a: any, i) => (
                <List.Item
                  className="account-link"
                  onClick={() =>
                    go(
                      "/findings?" +
                        open +
                        "&severity=critical,high&account=" +
                        a.account,
                    )
                  }
                >
                  <Space>
                    <span className="rank">{i + 1}</span>
                    <Avatar
                      shape="square"
                      style={{ background: "#eef2ff", color: "#315eea" }}
                    >
                      {a.account[0].toUpperCase()}
                    </Avatar>
                    <strong>{a.account}</strong>
                    <Tag>{a.env}</Tag>
                  </Space>
                  <Space>
                    <Tag color="red">{number(a.critical)} critical</Tag>
                    <Tag color="orange">{number(a.high)} high</Tag>
                    <ArrowRightOutlined />
                  </Space>
                </List.Item>
              )}
            />
          </Card>
        </Col>
        <Col span={11}>
          <Card
            title="Approvals waiting"
            extra={<BadgeCount count={requests.data?.data.total ?? 0} />}
          >
            <List
              size="small"
              loading={requests.isLoading}
              dataSource={requests.data?.data.data ?? []}
              locale={{ emptyText: "No approvals waiting" }}
              renderItem={(r: any) => (
                <List.Item
                  className="account-link"
                  onClick={() => go('/findings?status=requested&request='+r.id)}
                  actions={[
                    <Button
                      size="small"
                      key="review"
                      onClick={() =>
                        go("/findings?status=requested&request=" + r.id)
                      }
                    >
                      {person.role === "manager" ? "Review" : "View"}{" "}
                      <ArrowRightOutlined />
                    </Button>,
                  ]}
                >
                  <List.Item.Meta
                    avatar={
                      <Avatar
                        style={{ background: "#edf1fb", color: "#526585" }}
                      >
                        {r.requester[0]}
                      </Avatar>
                    }
                    title={
                      <Space>
                        <strong>{r.requester}</strong>
                        <Tag>{r.count} findings</Tag>
                      </Space>
                    }
                    description={
                      Math.floor((NOW - Date.parse(r.created_at)) / 3600000) +
                      " hours waiting · " +
                      r.reason
                    }
                  />
                </List.Item>
              )}
            />
          </Card>
        </Col>
      </Row>
    </div>
  );
}
function BadgeCount({ count }: { count: number }) {
  return <Tag color="gold">{count} requests</Tag>;
}
