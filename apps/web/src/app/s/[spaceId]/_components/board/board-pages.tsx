"use client";

import { BOARD_PAGE_NAME_MAX_LENGTH, type BoardPage } from "@xom/protocol";
import { Button, Dialog, Field, Icon, Menu, Popover, Tooltip } from "@xom/ui";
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
  Pencil,
  Pin,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useState } from "react";
import {
  canShowHere,
  isInUse,
  type PageStatus,
  pageStatus,
  statusLabel,
} from "#src/lib/collab/board-page-status.ts";
import styles from "./board-pages.module.css";
import { PAGE_LIMIT } from "./use-board-pages.ts";

export function BoardPages({
  itemId,
  pages,
  current,
  readOnly,
  actions,
}: {
  itemId: string;
  pages: BoardPage[];
  current: BoardPage | null;
  readOnly: boolean;
  actions: {
    create: () => Promise<boolean>;
    rename: (pageId: string, name: string) => Promise<boolean>;
    remove: (pageId: string) => Promise<boolean>;
    duplicate: (pageId: string) => Promise<boolean>;
    show: (pageId: string) => Promise<boolean>;
  };
}) {
  const [open, setOpen] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [removing, setRemoving] = useState<BoardPage | null>(null);

  function startRename(page: BoardPage) {
    setRenaming(page.id);
    setDraft(page.name);
  }

  async function commitRename(page: BoardPage) {
    if (!draft.trim()) return;
    if (await actions.rename(page.id, draft.trim())) setRenaming(null);
  }

  async function confirmRemove() {
    if (!removing) return;
    const target = removing;
    setRemoving(null);
    await actions.remove(target.id);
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
              {pages.length}/{PAGE_LIMIT}
            </span>
            {readOnly ? (
              <Icon icon={Eye} size={16} aria-label="Chỉ xem" />
            ) : (
              <Button
                variant="icon"
                size="sm"
                aria-label="Tạo trang mới"
                onClick={() => void actions.create()}
              >
                <Icon icon={Plus} size={16} />
              </Button>
            )}
          </div>
          <ul className={styles.list}>
            {pages.map((page) => {
              const status = pageStatus(page, itemId);
              const label = statusLabel(status);
              return (
                <li key={page.id} className={styles.row} data-here={status.kind === "here" || undefined}>
                  <StatusIcon status={status} label={label} />
                  {renaming === page.id ? (
                    <form
                      className={styles.rename}
                      onSubmit={(event) => {
                        event.preventDefault();
                        void commitRename(page);
                      }}
                    >
                      <Field
                        label="Tên trang"
                        hideLabel
                        autoFocus
                        maxLength={BOARD_PAGE_NAME_MAX_LENGTH}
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
                      <Button
                        variant="icon"
                        size="sm"
                        aria-label="Huỷ đổi tên"
                        onClick={() => setRenaming(null)}
                      >
                        <Icon icon={X} size={16} />
                      </Button>
                    </form>
                  ) : (
                    <span className={styles.name} title={label}>
                      {page.name}
                    </span>
                  )}
                  {renaming !== page.id &&
                  (status.kind === "attached" || (status.kind === "busy" && status.board)) ? (
                    <span className={styles.where}>{status.board}</span>
                  ) : null}
                  {readOnly || renaming === page.id ? null : (
                    <div className={styles.actions}>
                      {canShowHere(status) ? (
                        <Button
                          variant="icon"
                          size="sm"
                          aria-label="Dùng ở bảng này"
                          onClick={() => void actions.show(page.id)}
                        >
                          <Icon icon={Pin} size={16} />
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
                            onSelect: () => void actions.duplicate(page.id),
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
            <Button variant="danger" onClick={() => void confirmRemove()}>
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
