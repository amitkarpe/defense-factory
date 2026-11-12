import "@ant-design/v5-patch-for-react-19";
import React, {
  useEffect,
  useMemo,
  useState,
  createContext,
  useContext,
} from "react";
import { createRoot } from "react-dom/client";
import { Refine } from "@refinedev/core";
import {
  App,
  Avatar,
  Badge,
  Button,
  ConfigProvider,
  Dropdown,
  Empty,
  Input,
  Layout,
  List,
  Menu,
  Modal,
  Segmented,
  Space,
  Switch,
  Tag,
  Typography,
  theme,
} from "antd";
import {
  ApartmentOutlined,
  AppstoreOutlined,
  AuditOutlined,
  CheckCircleOutlined,
  DownOutlined,
  SearchOutlined,
  SunOutlined,
  MoonOutlined,
} from "@ant-design/icons";
import { provider, useApi, type Person } from "./data.ts";
import { Overview } from "./overview.tsx";
import { Findings } from "./findings.tsx";
import { Detail } from "./detail.tsx";
import "antd/dist/reset.css";
import "./style.css";

type Context = {
  person: Person;
  dark: boolean;
  go: (url: string) => void;
  toggle: () => void;
};
export const Shell = createContext<Context>(null!);
export const useShell = () => useContext(Shell);
export function ErrorState({
  error,
  retry,
}: {
  error: any;
  retry: () => void;
}) {
  return (
    <div className="state">
      <Empty description={error?.message ?? "The server could not answer"} />
      <Button type="primary" onClick={retry}>
        Retry
      </Button>
    </div>
  );
}
const INITIAL: Person = { name: "Asha Rao", role: "ops" };
function Console() {
  const [person, setPerson] = useState<Person>(() => {
    try {
      return (
        JSON.parse(localStorage.getItem("proto-c-person") ?? "null") ?? INITIAL
      );
    } catch {
      return INITIAL;
    }
  });
  const [dark, setDark] = useState(
    () => localStorage.getItem("proto-c-theme") === "dark",
  );
  const [url, setUrl] = useState(location.pathname + location.search),
    [palette, setPalette] = useState(false),
    [term, setTerm] = useState("");
  const data = useMemo(() => provider(person.name), [person.name]);
  const go = (next: string) => {
    history.pushState({}, "", next);
    setUrl(next);
    setPalette(false);
  };
  const toggle = () => setDark((x) => !x);
  useEffect(() => {
    const pop = () => setUrl(location.pathname + location.search);
    addEventListener("popstate", pop);
    return () => removeEventListener("popstate", pop);
  }, []);
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((x) => !x);
      }
    };
    addEventListener("keydown", fn);
    return () => removeEventListener("keydown", fn);
  }, []);
  useEffect(() => {
    localStorage.setItem("proto-c-theme", dark ? "dark" : "light");
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);
  const changePerson = (p: Person) => {
    setPerson(p);
    localStorage.setItem("proto-c-person", JSON.stringify(p));
  };
  return (
    <ConfigProvider
      theme={{
        algorithm: dark ? theme.darkAlgorithm : theme.defaultAlgorithm,
        token: {
          colorPrimary: "#315eea",
          borderRadius: 10,
          fontFamily:
            'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
          colorSuccess: "#189579",
          controlHeight: 36,
        },
        components: {
          Layout: {
            headerBg: dark ? "#141c2d" : "#fff",
            siderBg: dark ? "#101726" : "#101d38",
          },
          Table: {
            headerBg: dark ? "#1a263b" : "#f3f6fc",
            cellPaddingBlockSM: 7,
          },
          Card: { paddingLG: 20 },
        },
      }}
    >
      <App>
        <Shell.Provider value={{ person, dark, go, toggle }}>
          <Refine
            key={person.name}
            dataProvider={data}
            resources={[
              { name: "findings" },
              { name: "requests" },
              { name: "views" },
            ]}
            options={{ disableTelemetry: true }}
          >
            <Frame
              url={url}
              go={go}
              person={person}
              setPerson={changePerson}
              toggle={toggle}
              palette={palette}
              setPalette={setPalette}
              term={term}
              setTerm={setTerm}
            />
          </Refine>
        </Shell.Provider>
      </App>
    </ConfigProvider>
  );
}
function Frame({
  url,
  go,
  person,
  setPerson,
  toggle,
  palette,
  setPalette,
  term,
  setTerm,
}: any) {
  const meta = useApi("/meta"),
    views = useApi("/views");
  const people: Person[] = meta.data?.data.people ?? [];
  const path = url.split("?")[0],
    detail = path.startsWith("/findings/");
  const items = [
    {
      key: "/",
      icon: <AppstoreOutlined />,
      label: <span data-testid="nav-overview">Overview</span>,
    },
    {
      key: "/findings?status=open,requested&sort=due&order=asc",
      icon: <AuditOutlined />,
      label: <span data-testid="nav-findings">Findings</span>,
    },
  ];
  const commands = [
    { name: "Go to Overview", run: () => go("/") },
    {
      name: "Go to Findings",
      run: () => go("/findings?status=open,requested"),
    },
    { name: "Go to Requests", run: () => go("/findings?status=requested") },
    ...(views.data?.data.data ?? []).map((v: any) => ({
      name: "View: " + v.name,
      run: () => go("/findings?" + v.state),
    })),
    { name: "Switch theme", run: toggle },
    ...people.map((p) => ({
      name: "Switch person: " + p.name,
      run: () => setPerson(p),
    })),
  ];
  return (
    <Layout className="shell">
      <Layout.Sider
        width={208}
        breakpoint="lg"
        collapsedWidth={60}
        className="sidebar"
      >
        <div className="brand">
          <span className="brand-icon">
            <ApartmentOutlined />
          </span>
          <span>
            Defense
            <br />
            <b>Factory</b>
          </span>
        </div>
        <div className="side-caption">WORKSPACE</div>
        <Menu
          theme="dark"
          mode="inline"
          items={items}
          selectedKeys={[path === "/" ? "/" : items[1].key]}
          onClick={({ key }) => go(key)}
        />
        <div className="side-note">
          <Badge status="processing" /> Foundation lab
          <br />
          <small>Option C · Ant Design</small>
          <p>
            10 accounts
            <br />
            4,000 resources
            <br />
            12,000 findings
          </p>
        </div>
        <div className="side-footer">
          <CheckCircleOutlined /> All changes are samples
        </div>
      </Layout.Sider>
      <Layout className="main-layout">
        <Layout.Header className="topbar">
          <Space size={14}>
            <Tag color="blue" data-testid="mode-pill">
              MOCK · sample data
            </Tag>
            <Typography.Text type="secondary">
              13 Nov 2026 · SGT
            </Typography.Text>
          </Space>
          <Space size={12}>
            <Button onClick={() => setPalette(true)} icon={<SearchOutlined />}>
              Search commands <kbd>⌘K</kbd>
            </Button>
            <Switch
              data-testid="theme-toggle"
              checkedChildren={<MoonOutlined />}
              unCheckedChildren={<SunOutlined />}
              checked={useShell().dark}
              onChange={toggle}
            />
            <Dropdown
              trigger={["click"]}
              menu={{
                items: people.map((p) => ({
                  key: p.name,
                  label: (
                    <span data-testid={"person-" + p.name.replaceAll(" ", "-")}>
                      {p.name} · {p.role}
                    </span>
                  ),
                })),
                onClick: ({ key }) =>
                  setPerson(people.find((p) => p.name === key)),
              }}
            >
              <Button data-testid="person-menu" type="text">
                <Avatar
                  size="small"
                  style={{ background: "#e9efff", color: "#315eea" }}
                >
                  {person.name
                    .split(" ")
                    .map((s: string) => s[0])
                    .join("")}
                </Avatar>
                <span className="person-label">
                  {person.name}
                  <small>{person.role}</small>
                </span>
                <DownOutlined />
              </Button>
            </Dropdown>
          </Space>
        </Layout.Header>
        <Layout.Content className="content">
          {meta.isError ? (
            <ErrorState error={meta.error} retry={() => void meta.refetch()} />
          ) : path === "/" ? (
            <Overview />
          ) : detail ? (
            <Detail id={decodeURIComponent(path.split("/")[2])} />
          ) : (
            <Findings
              key={url}
              search={url.split("?")[1] ?? "status=open,requested"}
            />
          )}
        </Layout.Content>
        <div className="bottomline">
          DEFENSE FACTORY{" "}
          <span>
            Sample estate · fixed at 13 Nov 2026, 00:00 SGT · no AWS connection
          </span>
        </div>
      </Layout>
      <Modal
        title="Commands"
        open={palette}
        footer={null}
        onCancel={() => setPalette(false)}
      >
        <Input
          autoFocus
          placeholder="Find a view, person or screen…"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          prefix={<SearchOutlined />}
        />
        <List
          className="commands"
          dataSource={commands.filter((x) =>
            x.name.toLowerCase().includes(term.toLowerCase()),
          )}
          renderItem={(x) => (
            <List.Item>
              <Button
                type="text"
                block
                style={{ textAlign: "left" }}
                onClick={() => {
                  x.run();
                  setPalette(false);
                }}
              >
                {x.name}
              </Button>
            </List.Item>
          )}
        />
      </Modal>
    </Layout>
  );
}
createRoot(document.getElementById("root")!).render(<Console />);
