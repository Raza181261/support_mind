// pgvector reads vectors written as text, like [0.1,0.2,0.3]
export function toVectorLiteral(values: number[]): string {
  return `[${values.join(',')}]`;
}