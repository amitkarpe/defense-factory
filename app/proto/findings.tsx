import { useEffect, useMemo, useRef, useState } from "react";
import { useTable } from "@refinedev/antd";
import {
  App,
  Alert,
  Button,
  Card,
  Checkbox,
  Empty,
  Input,
  Modal,
  Popover,
  Segmented,
  Select,
  Skeleton,
  Space,
  Table,
  Tag,
  Typography,
} from "antd";
import {
  DeleteOutlined,
  FilterOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  SettingOutlined,
} from "@ant-design/icons";
import { api, due, number, sgt, useApi, type Row } from "./data.ts";
import { ErrorState, useShell } from "./main.tsx";
export const severityColor: Record<string, string> = {
  critical: "red",
  high: "orange",
  medium: "geekblue",
  low: "cyan",
};
export const statusColor: Record<string, string> = {
  open: "volcano",
  requested: "gold",
  fixed: "green",
  accepted: "default",
};
const FILTERS = ["module", "severity", "status", "account", "type", "due"];
const COLUMN_NAMES: Record<string, string> = {
  severity: "Severity",
  title: "Finding",
  resource: "Resource",
  type: "Type",
  account: "Account",
  module: "Module",
  status: "Status",
  due: "Due",
  first_seen: "First seen",
};
const BASE_COLUMNS = Object.keys(COLUMN_NAMES);
export function RequestDialog({
  open,
  onClose,
  selection,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  selection: any;
  onDone: () => void;
}) {
  const { person } = useShell(),
    { message } = App.useApp();
  const [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <Modal
      title={`Request ${number(selection.count)} sample fixes`}
      open={open}
      onCancel={onClose}
      footer={
        <Space>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            type="primary"
            data-testid="request-submit"
            loading={busy}
            disabled={reason.trim().length < 3}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                await api(person.name, "/requests", "POST", {
                  reason,
                  ...selection.payload,
                });
                message.success("Request sent. Another manager must approve.");
                onDone();
                onClose();
                setReason("");
              } catch (e: any) {
                setError(e.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Send request
          </Button>
        </Space>
      }
    >
      <Alert
        type="info"
        showIcon
        message="Mock changes only"
        description="The server freezes this list. A different manager must review it before any sample finding changes."
      />
      <div className="request-preview">
        {selection.names?.slice(0, 4).map((name: string, i: number) => (
          <p key={i}>{name}</p>
        ))}
        {selection.count > 4 && <p>…and {number(selection.count - 4)} more</p>}
      </div>
      <Typography.Text strong>Why should these be fixed?</Typography.Text>
      <Input.TextArea
        data-testid="request-reason"
        aria-label="Request reason"
        rows={3}
        maxLength={500}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Give the approver a clear reason…"
      />
      {error && (
        <Alert
          type="error"
          showIcon
          message={error}
          style={{ marginTop: 12 }}
        />
      )}
    </Modal>
  );
}
export function Findings({ search }: { search: string }) {
  const { person, go } = useShell(),
    { message } = App.useApp();
  const [params, setParams] = useState(() => new URLSearchParams(search));
  const [compact, setCompact] = useState(true),
    [chosen, setChosen] = useState<Record<string, Row>>({}),
    [allMatching, setAllMatching] = useState(false),
    [request, setRequest] = useState(false),
    [save, setSave] = useState(false),
    [viewName, setViewName] = useState("");
  const [visible, setVisible] = useState(
    () => params.get("columns")?.split(",") ?? BASE_COLUMNS,
  );
  const apiQuery = useMemo(
    () =>
      Object.fromEntries([...params].filter(([k, v]) => v && k !== "columns")),
    [params],
  );
  const queryKey = JSON.stringify(apiQuery),
    keyRef = useRef(queryKey),
    cache = useRef<Record<number, Row>>({});
  const { tableProps, tableQuery, setCurrentPage, currentPage } = useTable<Row>(
    {
      resource: "findings",
      pagination: { currentPage: 1, pageSize: 200 },
      syncWithLocation: false,
      meta: { query: apiQuery },
      queryOptions: {
        retry: false,
        refetchOnWindowFocus: false,
        placeholderData: (previous: any) => previous,
      },
      errorNotification: false,
    },
  );
  const [cacheVersion, setCacheVersion] = useState(0);
  const total = tableQuery.data?.total ?? 0,
    root = useRef<HTMLDivElement>(null),
    stickBottom = useRef(false);
  useEffect(() => {
    if (
      !tableQuery.data ||
      tableQuery.isPlaceholderData ||
      tableQuery.isFetching
    )
      return;
    if (keyRef.current !== queryKey) {
      cache.current = {};
      keyRef.current = queryKey;
    }
    const offset = (currentPage - 1) * 200;
    tableQuery.data.data.forEach((r, i) => {
      cache.current[offset + i] = r;
    });
    setCacheVersion((v) => v + 1);
  }, [
    tableQuery.data,
    currentPage,
    queryKey,
    tableQuery.isPlaceholderData,
    tableQuery.isFetching,
  ]);
  useEffect(() => {
    root.current
      ?.querySelector(".ant-table-tbody-virtual-holder")
      ?.setAttribute("data-testid", "grid");
  }, [total, compact, cacheVersion]);
  // Native virtual rows settle their measured height after a window arrives. Keep a user who reached the end at the end.
  useEffect(() => {
    if (stickBottom.current) {
      const frame = requestAnimationFrame(() => {
        const el = root.current?.querySelector(
          ".ant-table-tbody-virtual-holder",
        );
        if (el) el.scrollTop = el.scrollHeight;
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [cacheVersion]);
  const facets = useApi("/findings/facets?" + new URLSearchParams(apiQuery)),
    views = useApi("/views");
  const update = (name: string, value?: string) => {
    const next = new URLSearchParams(params);
    value ? next.set(name, value) : next.delete(name);
    setParams(next);
    history.replaceState({}, "", "/findings?" + next);
    setCurrentPage(1);
    setChosen({});
    setAllMatching(false);
    const grid = root.current?.querySelector(".ant-table-tbody-virtual-holder");
    if (grid) grid.scrollTop = 0;
  };
  const refresh = () => {
    cache.current = {};
    void tableQuery.refetch();
    void facets.refetch();
  };
  const clear = () => go("/findings?sort=due&order=asc");
  const rows = useMemo(
    () =>
      Array.from(
        { length: total },
        (_, i) => cache.current[i] ?? ({ id: "", _index: i } as unknown as Row),
      ),
    [total, cacheVersion],
  );
  const selected = allMatching ? total : Object.keys(chosen).length;
  const fields = BASE_COLUMNS.map((key) => ({
    key,
    dataIndex: key === "due" ? "due_at" : key,
    title: COLUMN_NAMES[key],
    width:
      (
        {
          title: 320,
          resource: 220,
          account: 160,
          first_seen: 155,
          due: 155,
        } as any
      )[key] ?? 120,
    ellipsis: true,
    sorter: true,
    sortOrder:
      params.get("sort") === key
        ? params.get("order") === "desc"
          ? "descend"
          : "ascend"
        : null,
    hidden: !visible.includes(key),
    render: (value: any, row: Row) =>
      !row.id ? (
        <Skeleton.Input active size="small" style={{ width: 65, height: 14 }} />
      ) : key === "severity" ? (
        <Tag color={severityColor[value]}>{value}</Tag>
      ) : key === "status" ? (
        <Tag color={statusColor[value]}>{value}</Tag>
      ) : key === "due" ? (
        <span className={due(value).includes("late") ? "late" : ""}>
          {due(value)}
        </span>
      ) : key === "first_seen" ? (
        sgt(value)
      ) : key === "title" ? (
        <Typography.Link strong>{value}</Typography.Link>
      ) : (
        value
      ),
  }));
  const active = [...params].filter(
    ([k, v]) => v && !["sort", "order", "columns"].includes(k),
  );
  return (
    <div
      className="findings"
      ref={root}
      data-density={compact ? "compact" : "comfortable"}
    >
      <div className="page-heading">
        <div>
          <div className="eyebrow">OPERATIONS WORKSPACE</div>
          <Typography.Title level={2}>Findings</Typography.Title>
          <Typography.Text type="secondary">
            A clear queue. Every request has an owner. Every fix has a check.
          </Typography.Text>
        </div>
        <Space>
          <Button icon={<ReloadOutlined />} onClick={refresh}>
            Refresh
          </Button>
          <Button
            type="primary"
            data-testid="bulk-request"
            disabled={
              !selected || person.role !== "ops" || tableQuery.isFetching
            }
            onClick={() => setRequest(true)}
          >
            Request fix{selected ? " · " + number(selected) : ""}
          </Button>
        </Space>
      </div>
      <div className="saved-views">
        <Space wrap>
          {(views.data?.data.data ?? []).map((v: any) => (
            <Space.Compact key={v.id}>
              <Button
                data-testid={v.builtin ? "view-" + v.id : undefined}
                type={params.toString() === v.state ? "primary" : "default"}
                onClick={() => go("/findings?" + v.state)}
              >
                {v.name}
              </Button>
              {!v.builtin && v.owner === person.name && (
                <Button
                  aria-label={"Delete view " + v.name}
                  icon={<DeleteOutlined />}
                  onClick={async () => {
                    await api(person.name, "/views/" + v.id, "DELETE");
                    void views.refetch();
                  }}
                />
              )}
            </Space.Compact>
          ))}
          <Button
            data-testid="view-save"
            disabled={person.role === "viewer"}
            type="dashed"
            icon={<PlusOutlined />}
            onClick={() => setSave(true)}
          >
            Save view
          </Button>
        </Space>
      </div>
      <Card className="grid-card">
        <div className="filter-row">
          <Input
            prefix={<SearchOutlined />}
            placeholder="Search findings, resources or IDs…"
            data-testid="grid-search"
            aria-label="Search findings"
            value={params.get("q") ?? ""}
            onChange={(e) => update("q", e.target.value)}
            allowClear
            style={{ width: 330 }}
          />
          {FILTERS.map((key) => (
            <Select
              key={key}
              data-testid={"filter-" + key}
              aria-label={"Filter " + key}
              placeholder={key[0].toUpperCase() + key.slice(1)}
              allowClear
              value={params.get(key) || undefined}
              style={{ minWidth: key === "account" ? 166 : 128 }}
              onChange={(value) => update(key, value)}
              options={(facets.data?.data[key] ?? []).map((x: any) => ({
                value: x.value,
                label: `${x.value === "7d" ? "Due in 7 days" : x.value} (${number(x.count)})`,
              }))}
            />
          ))}
        </div>
        {active.length > 0 && (
          <div className="filter-chips">
            <FilterOutlined />
            {active.map(([k, v]) => (
              <Tag key={k} closable onClose={() => update(k)}>
                {k}: {v}
              </Tag>
            ))}
            <Button type="link" size="small" onClick={clear}>
              Clear all
            </Button>
          </div>
        )}
        <div className="grid-toolbar">
          <Space>
            <Typography.Text strong data-testid="grid-total">
              {number(total)} of 12,000
            </Typography.Text>
            <Typography.Text type="secondary">findings</Typography.Text>
            <span className="divider" />
            <Typography.Text>{number(selected)} selected</Typography.Text>
            <Button
              type="link"
              size="small"
              data-testid="select-all-matching"
              onClick={() => {
                setAllMatching(true);
                setChosen({});
              }}
            >
              Select all {number(total)} that match
            </Button>
          </Space>
          <Space>
            <Segmented
              aria-label="Row density"
              size="small"
              options={["Compact", "Comfortable"]}
              value={compact ? "Compact" : "Comfortable"}
              onChange={(v) => setCompact(v === "Compact")}
            />
            <Popover
              trigger="click"
              placement="bottomRight"
              content={
                <Checkbox.Group
                  options={BASE_COLUMNS.map((value) => ({
                    label: COLUMN_NAMES[value],
                    value,
                  }))}
                  value={visible}
                  onChange={(v) => {
                    const list = v as string[];
                    setVisible(list);
                    update("columns", list.join(","));
                  }}
                />
              }
            >
              <Button
                aria-label="Show or hide columns"
                size="small"
                icon={<SettingOutlined />}
              >
                Columns
              </Button>
            </Popover>
          </Space>
        </div>
        {tableQuery.isError || facets.isError ? (
          <ErrorState
            error={tableQuery.error ?? facets.error}
            retry={() => {
              refresh();
            }}
          />
        ) : total === 0 && !tableQuery.isLoading ? (
          <div className="state">
            <Empty
              description={
                active.length
                  ? "No match for these filters"
                  : "No findings in this estate"
              }
            />
            {active.length > 0 && (
              <Button onClick={clear}>Clear filters</Button>
            )}
          </div>
        ) : (
          <Table<Row>
            {...tableProps}
            virtual
            rowKey={(r) => r.id || "slot-" + r._index}
            pagination={false}
            dataSource={rows}
            columns={fields as any}
            size={compact ? "small" : "middle"}
            scroll={{ x: 1480, y: compact ? 360 : 340 }}
            loading={tableQuery.isFetching}
            onScroll={(e) => {
              const y = e.currentTarget.scrollTop;
              stickBottom.current =
                e.currentTarget.scrollHeight -
                  e.currentTarget.clientHeight -
                  y <
                4;
              const page = Math.min(
                Math.ceil(total / 200),
                Math.floor(y / (e.currentTarget.scrollHeight / total) / 200) +
                  1,
              );
              if (page !== currentPage && !tableQuery.isFetching)
                setCurrentPage(page);
            }}
            onChange={(_p, _f, sorter: any) => {
              const next = new URLSearchParams(params);
              next.set("sort", sorter.columnKey ?? "due");
              next.set("order", sorter.order === "descend" ? "desc" : "asc");
              go("/findings?" + next);
            }}
            onRow={(row) =>
              ({
                "data-testid": row.id ? "grid-row" : undefined,
                onClick: (e: any) => {
                  if (row.id && !e.target.closest(".ant-checkbox-wrapper"))
                    go("/findings/" + row.id);
                },
              }) as any
            }
            rowSelection={{
              columnWidth: 44,
              fixed: true,
              selectedRowKeys: allMatching
                ? Object.values(cache.current).map((r) => r.id)
                : Object.keys(chosen),
              preserveSelectedRowKeys: true,
              getCheckboxProps: (r) => ({
                disabled: !r.id || tableQuery.isFetching,
              }),
              onSelect: (row, selected) => {
                setAllMatching(false);
                setChosen((previous) => {
                  const next = { ...previous };
                  selected ? (next[row.id] = row) : delete next[row.id];
                  return next;
                });
              },
              onSelectAll: (selected) => {
                setAllMatching(false);
                setChosen((previous) => {
                  const next = { ...previous };
                  for (const row of tableQuery.data?.data ?? [])
                    selected ? (next[row.id] = row) : delete next[row.id];
                  return next;
                });
              },
            }}
          />
        )}
        <div className="grid-footer">
          <Typography.Text type="secondary">
            Continuous scroll · server filters · 200 rows per fetch
          </Typography.Text>
          <Space>
            {selected > 500 && (
              <Typography.Text type="danger">
                Up to 500 per request. Narrow the filter.
              </Typography.Text>
            )}
            <Button
              size="small"
              onClick={() => {
                setChosen({});
                setAllMatching(false);
              }}
              disabled={!selected}
            >
              Clear selection
            </Button>
          </Space>
        </div>
      </Card>
      <RequestDialog
        open={request}
        onClose={() => setRequest(false)}
        onDone={() => {
          setChosen({});
          setAllMatching(false);
          refresh();
        }}
        selection={{
          count: selected,
          names: Object.values(chosen).map((r) => r.title + " · " + r.resource),
          payload: allMatching
            ? { filter: apiQuery }
            : {
                ids: Object.values(chosen).map(({ id, revision }) => ({
                  id,
                  revision,
                })),
              },
        }}
      />
      <Modal
        title="Save this view"
        open={save}
        onCancel={() => setSave(false)}
        okText="Save view"
        onOk={async () => {
          try {
            await api(person.name, "/views", "POST", {
              name: viewName,
              state: params.toString(),
            });
            setSave(false);
            setViewName("");
            void views.refetch();
            message.success("View saved for " + person.name);
          } catch (e: any) {
            message.error(e.message);
          }
        }}
      >
        <Input
          aria-label="View name"
          placeholder="For example, Payments due this week"
          maxLength={40}
          value={viewName}
          onChange={(e) => setViewName(e.target.value)}
        />
      </Modal>
    </div>
  );
}
