import { NodeQueue } from "./node-queue.ts";

const LAST_STAMP = 0xffffffff;

export class SearchBuffers {
  readonly open = new NodeQueue();
  cost = new Float64Array(0);
  parent = new Int32Array(0);
  private seenAt = new Uint32Array(0);
  private closedAt = new Uint32Array(0);
  private stamp = 0;

  reset(size: number): void {
    if (size > this.cost.length) {
      this.cost = new Float64Array(size);
      this.parent = new Int32Array(size);
      this.seenAt = new Uint32Array(size);
      this.closedAt = new Uint32Array(size);
      this.stamp = 0;
    } else if (this.stamp === LAST_STAMP) {
      this.seenAt.fill(0);
      this.closedAt.fill(0);
      this.stamp = 0;
    }
    this.stamp++;
    this.open.clear();
  }

  improve(node: number, cost: number, from: number): boolean {
    if (this.seenAt[node] === this.stamp && cost >= (this.cost[node] as number)) return false;
    this.seenAt[node] = this.stamp;
    this.cost[node] = cost;
    this.parent[node] = from;
    return true;
  }

  isClosed(node: number): boolean {
    return this.closedAt[node] === this.stamp;
  }

  close(node: number): void {
    this.closedAt[node] = this.stamp;
  }
}
