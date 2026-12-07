export class NodeQueue {
  private readonly nodes: number[] = [];
  private readonly scores: number[] = [];

  get size(): number {
    return this.nodes.length;
  }

  push(node: number, score: number): void {
    let i = this.nodes.length;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if ((this.scores[parent] as number) <= score) break;
      this.nodes[i] = this.nodes[parent] as number;
      this.scores[i] = this.scores[parent] as number;
      i = parent;
    }
    this.nodes[i] = node;
    this.scores[i] = score;
  }

  pop(): number | undefined {
    const top = this.nodes[0];
    const node = this.nodes.pop();
    const score = this.scores.pop();
    const size = this.nodes.length;
    if (size === 0 || node === undefined || score === undefined) return top;
    let i = 0;
    for (;;) {
      let child = i * 2 + 1;
      if (child >= size) break;
      if (child + 1 < size && (this.scores[child + 1] as number) < (this.scores[child] as number)) child++;
      if ((this.scores[child] as number) >= score) break;
      this.nodes[i] = this.nodes[child] as number;
      this.scores[i] = this.scores[child] as number;
      i = child;
    }
    this.nodes[i] = node;
    this.scores[i] = score;
    return top;
  }
}
