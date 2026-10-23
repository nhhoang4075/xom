import type { BusEvent, BusEventType } from "@xom/protocol/bus";

/** Cách một nhóm đọc EventBus (spec/04 §13: consumer group theo app, ví dụ `worker`, `world`). */
export type EventBusSubscription = {
  /** Tên consumer group. Mỗi group nhận mọi event; các consumer trong cùng group chia nhau event. */
  group: string;
  /** Tên consumer trong group (duy nhất trong group), ví dụ `worker-1`. */
  consumer: string;
  /** Chỉ nhận các `type` này; bỏ trống = nhận mọi type. Event bị bỏ qua vẫn được ack để group không kẹt. */
  types?: readonly BusEventType[];
};

/** Hàm xử lý một event. Trả về bình thường = đã xử lý xong (ack); ném lỗi = chưa xong, event sẽ được giao lại. */
export type EventBusHandler = (event: BusEvent) => Promise<void>;

/** Tay cầm để dừng đăng ký. */
export type EventBusHandle = {
  /** Ngừng nhận event mới và chờ event đang xử lý xong. Gọi nhiều lần vẫn an toàn. */
  stop(): Promise<void>;
};

/**
 * Port bus sự kiện nội bộ (spec/03 §4: Redis Streams `bus:activity`, bản giả trong bộ nhớ; spec/04 §13).
 * Giao ít nhất một lần (at-least-once): handler phải chống xử lý trùng, dùng `event.busEventId` (hoặc khoá suy ra từ nó)
 * làm `idempotencyKey` khi ghi sổ (spec/04 §13 "Khử trùng").
 */
export interface EventBus {
  /** Phát một event lên bus. Validate theo schema BusEvent; event sai schema ném lỗi và không được phát. */
  publish(event: BusEvent): Promise<void>;

  /**
   * Đăng ký đọc event cho một consumer trong một group. Mỗi event trong group được ack sau khi `handler` trả về.
   * Handler ném lỗi (hoặc payload hỏng) thì event ở lại trạng thái chưa ack và được giao lại cho consumer của group sau một khoảng
   * chờ do adapter quyết định (ghi ở mô tả adapter). Mỗi event được giao tối đa 5 lần tổng cộng cho mỗi group; lần thứ 5 vẫn lỗi
   * thì được chuyển vào danh sách lỗi của adapter (Redis: stream `<stream>:dead`; bộ nhớ: `deadLetters()`) và coi như đã ack.
   */
  subscribe(sub: EventBusSubscription, handler: EventBusHandler): Promise<EventBusHandle>;
}
