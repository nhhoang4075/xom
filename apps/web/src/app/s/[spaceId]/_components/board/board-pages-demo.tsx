"use client";

import { Button, Dialog, Field, Icon, Menu, Popover, SegmentedControl, Switch, Tooltip } from "@xom/ui";
import {
  Check,
  ChevronDown,
  Circle,
  Copy,
  Eye,
  FileText,
  Link2,
  Lock,
  MoreHorizontal,
  PanelTopOpen,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import {
  BOARD_NAMES,
  type BoardKey,
  canShowHere,
  createPage,
  type DemoPage,
  type DemoState,
  deletePage,
  duplicatePage,
  isInUse,
  NAME_LIMIT,
  type Outcome,
  otherBoard,
  PAGE_LIMIT,
  type PageStatus,
  renamePage,
  seedPages,
  showHere,
  statusLabel,
  statusOf,
} from "#src/lib/collab/demo-pages.ts";
import styles from "./board-pages-demo.module.css";

export function BoardPagesDemo({ viewOnly }: { viewOnly: boolean }) {
  const [state, setState] = useState<DemoState>(seedPages);
  const [viewer, setViewer] = useState<BoardKey>("a");
  const [guest, setGuest] = useState(false);
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [removing, setRemoving] = useState<DemoPage | null>(null);

  const readOnly = guest || viewOnly;
  const current = state.pages.find((page) => page.id === state.shown[viewer]);
  const other = otherBoard(viewer);

  function apply(outcome: Outcome) {
    setState(outcome.state);
    setNotice(outcome.message);
  }

  function startRename(page: DemoPage) {
    setRenaming(page.id);
    setDraft(page.name);
    setNotice(null);
  }

  function commitRename(page: DemoPage) {
    const outcome = renamePage(state, page.id, draft);
    apply(outcome);
    if (!outcome.message) setRenaming(null);
  }

  function confirmRemove() {
    if (!removing) return;
    apply(deletePage(state, viewer, removing.id));
    setRemoving(null);
  }

  return (
    <>
      <Popover
        label="Trang của xóm"
        align="end"
        open={open}
        onOpenChange={setOpen}
        trigger={
          <Button size="sm" className={styles.trigger}>
            <Icon icon={FileText} size={16} />
            <span className={styles.triggerName}>{current ? current.name : "Chưa có trang"}</span>
            <Icon icon={ChevronDown} size={16} />
          </Button>
        }
      >
        <div className={styles.panel}>
          <div className={styles.head}>
            <h3 className={styles.heading}>Trang</h3>
            <span className={styles.count}>
              {state.pages.length}/{PAGE_LIMIT}
            </span>
            {readOnly ? (
              <Icon icon={Eye} size={16} aria-label="Chỉ xem" />
            ) : (
              <Button
                variant="icon"
                size="sm"
                aria-label="Tạo trang mới"
                onClick={() => apply(createPage(state))}
              >
                <Icon icon={Plus} size={16} />
              </Button>
            )}
          </div>
          {notice ? (
            <p className={styles.notice} role="status">
              {notice}
            </p>
          ) : null}
          <ul className={styles.list}>
            {state.pages.map((page) => {
              const status = statusOf(state, viewer, page.id);
              const label = statusLabel(status);
              return (
                <li key={page.id} className={styles.row} data-here={status.kind === "here" || undefined}>
                  <StatusIcon status={status} label={label} />
                  {renaming === page.id ? (
                    <form
                      className={styles.rename}
                      onSubmit={(event) => {
                        event.preventDefault();
                        commitRename(page);
                      }}
                    >
                      <Field
                        label="Tên trang"
                        hideLabel
                        autoFocus
                        maxLength={NAME_LIMIT}
                        value={draft}
                        onChange={(event) => setDraft(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Escape") {
                            event.stopPropagation();
                            setRenaming(null);
                          }
                        }}
                      />
                      <Button variant="icon" size="sm" type="submit" aria-label="Lưu tên">
                        <Icon icon={Check} size={16} />
                      </Button>
                    </form>
                  ) : (
                    <span className={styles.name} title={label}>
                      {page.name}
                    </span>
                  )}
                  {status.kind === "attached" || status.kind === "busy" ? (
                    <span className={styles.where}>{BOARD_NAMES[status.board]}</span>
                  ) : null}
                  {readOnly ? null : (
                    <div className={styles.actions}>
                      {canShowHere(status) ? (
                        <Button
                          variant="icon"
                          size="sm"
                          aria-label="Dùng ở bảng này"
                          onClick={() => apply(showHere(state, viewer, page.id))}
                        >
                          <Icon icon={PanelTopOpen} size={16} />
                        </Button>
                      ) : null}
                      <Menu
                        align="end"
                        trigger={
                          <Button variant="icon" size="sm" aria-label={`Thao tác với ${page.name}`}>
                            <Icon icon={MoreHorizontal} size={16} />
                          </Button>
                        }
                        items={[
                          {
                            key: "rename",
                            label: "Đổi tên",
                            icon: Pencil,
                            onSelect: () => startRename(page),
                          },
                          {
                            key: "duplicate",
                            label: "Tạo bản sao",
                            icon: Copy,
                            onSelect: () => apply(duplicatePage(state, page.id)),
                          },
                          {
                            key: "delete",
                            label: "Xoá",
                            icon: Trash2,
                            danger: true,
                            disabled: isInUse(status),
                            onSelect: () => setRemoving(page),
                          },
                        ]}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <div className={styles.demo}>
            <div className={styles.demoHead}>
              <span className={styles.demoTitle}>Demo</span>
              <Button
                variant="icon"
                size="sm"
                aria-label="Đặt lại dữ liệu"
                onClick={() => {
                  setState(seedPages());
                  setNotice(null);
                  setRenaming(null);
                }}
              >
                <Icon icon={RotateCcw} size={16} />
              </Button>
            </div>
            <SegmentedControl
              label="Đang xem bảng"
              value={viewer}
              onValueChange={(value) => {
                setViewer(value);
                setNotice(null);
              }}
              options={[
                { value: "a", label: BOARD_NAMES.a },
                { value: "b", label: BOARD_NAMES.b },
              ]}
            />
            <Switch
              label={`Có người mở ở ${BOARD_NAMES[other]}`}
              checked={state.elsewhereOpen}
              onCheckedChange={(elsewhereOpen) => setState({ ...state, elsewhereOpen })}
            />
            <Switch label="Xem như khách" checked={guest} onCheckedChange={setGuest} />
          </div>
        </div>
      </Popover>
      <Dialog
        open={removing !== null}
        onOpenChange={(next) => {
          if (!next) setRemoving(null);
        }}
        title="Xoá trang"
        description={`Xoá "${removing?.name ?? ""}"? Nét vẽ của trang sẽ mất và không khôi phục được.`}
        actions={
          <>
            <Button onClick={() => setRemoving(null)}>Hủy</Button>
            <Button variant="danger" onClick={confirmRemove}>
              Xoá
            </Button>
          </>
        }
      />
    </>
  );
}

function StatusIcon({ status, label }: { status: PageStatus; label: string }) {
  const icon = status.kind === "busy" ? Lock : status.kind === "attached" ? Link2 : Circle;
  return (
    <Tooltip content={label}>
      <span className={styles.status} data-kind={status.kind} role="img" aria-label={label}>
        <Icon icon={icon} size={16} />
      </span>
    </Tooltip>
  );
}
