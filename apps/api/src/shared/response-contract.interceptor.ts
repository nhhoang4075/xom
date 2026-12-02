import { type CallHandler, type ExecutionContext, Injectable, type NestInterceptor } from "@nestjs/common";
import { map, type Observable } from "rxjs";
import { endpointOfRoute } from "#src/shared/route-endpoint.ts";

@Injectable()
export class ResponseContractInterceptor implements NestInterceptor {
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
