"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Me, Space } from "@xom/protocol";
import { Button, Card, Icon, Select } from "@xom/ui";
import { Upload } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import { Soon } from "#src/components/soon.tsx";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { type FeedData, prependPost } from "#src/lib/feed.ts";
import { useToast } from "#src/providers/toast.tsx";
import styles from "./post-composer.module.css";

const PERSONAL = "personal";

export function PostComposer({ me, feedKey, spaces }: { me: Me; feedKey: string[]; spaces: Space[] }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [text, setText] = useState("");
  const [target, setTarget] = useState(PERSONAL);
  const create = useMutation({
    mutationFn: api.createPost,
    onSuccess: (post) => {
      queryClient.setQueryData<FeedData>(feedKey, (data) => data && prependPost(data, post));
      setText("");
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : "Không đăng được bài"),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = text.trim();
    if (!body || create.isPending) return;
    create.mutate({ text: body, ...(target === PERSONAL ? {} : { spaceId: target }) });
  }

  return (
    <Card padding="md">
      <form className={styles.composer} onSubmit={submit}>
        <div className={styles.entry}>
          <Avatar photoKey={me.photoKey} displayName={me.displayName} userId={me.userId} size={32} />
          <textarea
            className={styles.input}
            aria-label="Bài đăng"
            placeholder="Bạn muốn chia sẻ gì với nhóm"
            rows={2}
            maxLength={5000}
            value={text}
            disabled={create.isPending}
            onChange={(event) => setText(event.target.value)}
          />
        </div>
        <div className={styles.bar}>
          <Select
            label="Đăng vào"
            hideLabel
            value={target}
            onValueChange={setTarget}
            options={[
              { value: PERSONAL, label: "Trang cá nhân" },
              ...spaces.map((space) => ({ value: space.spaceId, label: space.name })),
            ]}
          />
          {/* TODO(spec/01 F-SOC-03) */}
          <Soon>
            <button type="button" className={styles.upload} disabled aria-label="Tải ảnh lên">
              <Icon icon={Upload} size={16} />
            </button>
          </Soon>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            loading={create.isPending}
            disabled={!text.trim()}
          >
            {create.isPending ? "Đang lưu…" : "Đăng"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
