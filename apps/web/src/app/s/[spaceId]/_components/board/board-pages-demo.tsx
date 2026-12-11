"use client";

import { Badge, Button, Dialog, Field, Icon, Menu, Popover, SegmentedControl, Switch } from "@xom/ui";
import { ChevronDown, Copy, FileText, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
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
            <h3 className={styles.heading}>Trang của xóm</h3>
            <span className={styles.count}>
              {state.pages.length}/{PAGE_LIMIT} trang
            </span>
            {readOnly ? null : (
              <Button
                size="sm"
                variant="primary"
                onClick={() => apply(createPage(state))}
                aria-label="Tạo trang mới"
              >
                <Icon icon={Plus} size={16} />
                Tạo trang mới
              </Button>
            )}
          </div>
          {readOnly ? (
            <p className={styles.hint}>Khách và chế độ chỉ xem chỉ được nhìn, không đổi được trang.</p>
          ) : null}
          {notice ? (
            <p className={styles.notice} role="status">
              {notice}
            </p>
          ) : null}
          <ul className={styles.list}>
            {state.pages.map((page) => {
              const status = statusOf(state, viewer, page.id);
              const busy = status.kind === "busy";
              return (
                <li key={page.id} className={styles.row} data-here={status.kind === "here" || undefined}>
                  <div className={styles.main}>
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
                        <Button size="sm" variant="primary" type="submit">
                          Lưu
                        </Button>
                      </form>
                    ) : (
                      <span className={styles.name}>{page.name}</span>
                    )}
                    <Badge tone={status.kind === "here" ? "accent" : busy ? "warning" : "neutral"}>
                      {statusLabel(status)}
                    </Badge>
                    {busy ? (
                      <span className={styles.hint}>Đang có người mở, chỉ Tạo bản sao được.</span>
                    ) : null}
                  </div>
                  {readOnly ? null : (
                    <div className={styles.actions}>
                      {canShowHere(status) ? (
                        <Button size="sm" onClick={() => apply(showHere(state, viewer, page.id))}>
                          Dùng ở bảng này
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
            <p className={styles.demoTitle}>Bản demo, chỉ để thử</p>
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
              label={`Có người đang mở ở ${BOARD_NAMES[other]}`}
              hint="Trang gắn ở đó sẽ bị khoá, không lấy sang bảng này được."
              checked={state.elsewhereOpen}
              onCheckedChange={(elsewhereOpen) => setState({ ...state, elsewhereOpen })}
            />
            <Switch label="Xem như khách" checked={guest} onCheckedChange={setGuest} />
            <Button
              size="sm"
              onClick={() => {
                setState(seedPages());
                setNotice(null);
                setRenaming(null);
              }}
            >
              Đặt lại dữ liệu
            </Button>
            <p className={styles.hint}>
              Dữ liệu giả ở trình duyệt, nét vẽ trên bảng không đổi khi đổi trang.
            </p>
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
