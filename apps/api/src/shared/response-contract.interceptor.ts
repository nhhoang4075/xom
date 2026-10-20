import { type CallHandler, type ExecutionContext, Injectable, type NestInterceptor } from "@nestjs/common";
import { map, type Observable } from "rxjs";
import { endpointOfRoute } from "#src/shared/route-endpoint.ts";

/**
 * Interceptor toàn cục: kiểm tra mọi response JSON bằng schema `response` của endpoint trong `@xom/protocol` có cùng method + URL với route,
 * và gửi đi kết quả đã parse (zod bỏ trường thừa), để dữ liệu ngoài contract không lọt ra ngoài.
 * Endpoint không có schema response (204, 302) hoặc trả nội dung khác JSON (`contentType`) đi thẳng, không đổi gì.
 * Response lệch schema là lỗi của server: ném `Error` (kèm danh sách lỗi, không kèm dữ liệu) để `ErrorFilter` ghi log và trả 500 `internal`.
 * Route không có trong contract cũng ném lỗi (đóng khi không chắc); test `routes.test.ts` bắt trường hợp này trước khi chạy.
 */
@Injectable()
export class ResponseContractInterceptor implements NestInterceptor {
  /** Nest gọi quanh mỗi handler: tìm endpoint của route trước, kiểm tra và parse giá trị trả về sau. */
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== "http") return next.handle();
    const endpoint = endpointOfRoute(context.getClass(), context.getHandler());
    if (!endpoint)
      throw new Error(`Route ${context.getClass().name}.${context.getHandler().name} is not in the contract`);
    const schema = endpoint.response;
    if (!schema || endpoint.contentType) return next.handle();
    return next.handle().pipe(
      map((data) => {
        const r = schema.safeParse(data);
        if (r.success) return r.data;
        const issues = r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
        throw new Error(
          `Response of ${endpoint.operationId} does not match the contract: ${JSON.stringify(issues)}`,
        );
      }),
    );
  }
}
