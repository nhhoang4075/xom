import type { AnyConsumer } from "#src/consumer.ts";

/**
 * Mọi consumer của worker, mỗi consumer một file trong thư mục này.
 * TODO(spec/03 §6, spec/02 §3.4; issue #104): chưa có consumer nào. `focus.ended` cần dữ liệu trần ngày (Redis `cap:*`) mà
 * đề bài chưa cho dựng; xem `.claude/impl104-p1.md`.
 */
// TODO(spec/02 §6.4): Consume chat.sent mentions and mentionAll with dedupe_key and existing notification settings.
export const consumers: readonly AnyConsumer[] = [];
