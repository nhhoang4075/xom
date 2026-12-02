export interface IdGenerator {
  uuid(): string;
  token(bytes?: number): string;
}
