// Unique ids for new components.

let counter = 0;

export function generateId(prefix: string = 'node'): string {
  counter++;
  return `${prefix}-${Date.now()}-${counter}`;
}

export function generateComponentId(): string {
  return generateId('comp');
}
