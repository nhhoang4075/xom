import { TICK_MS } from "#src/sim/movement.ts";

export const INITIAL_LEAD = 3;
export const MIN_LEAD = 1;
export const MAX_LEAD = 12;
export const SLACK_WINDOW = 10;
export const COMFORTABLE_SLACK_MS = 3 * TICK_MS;

export interface PongStats {
  late: number;
  slackMs?: number;
}

export class LeadController {
  private currentLead = INITIAL_LEAD;
  private lastLate = 0;
  private slackWindow: (number | undefined)[] = [];

  get lead(): number {
    return this.currentLead;
  }

  reset(): void {
    this.lastLate = 0;
    this.changeLead(INITIAL_LEAD);
  }

  recordPong(stats: PongStats): number {
    if (stats.late > this.lastLate) {
      this.lastLate = stats.late;
      this.changeLead(this.currentLead + 1);
      return this.currentLead;
    }
    this.lastLate = stats.late;
    this.slackWindow.push(stats.slackMs);
    if (this.slackWindow.length > SLACK_WINDOW) this.slackWindow.shift();
    if (this.slackWindow.length === SLACK_WINDOW && this.slackWindow.every(isComfortable))
      this.changeLead(this.currentLead - 1);
    return this.currentLead;
  }

  private changeLead(next: number): void {
    this.currentLead = Math.min(MAX_LEAD, Math.max(MIN_LEAD, next));
    this.slackWindow = [];
  }
}

const isComfortable = (slackMs: number | undefined): boolean =>
  slackMs !== undefined && slackMs > COMFORTABLE_SLACK_MS;
