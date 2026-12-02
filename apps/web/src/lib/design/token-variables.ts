export function tokenVariable(group: string, key: string): string {
  return `--xom-${group}-${key.replace(/\./g, "_")}`;
}

export function tokenReference(group: string, key: string): string {
  return `var(${tokenVariable(group, key)})`;
}
