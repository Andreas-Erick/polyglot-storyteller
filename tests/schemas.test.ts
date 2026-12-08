import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { describe, expect, it } from 'vitest';
import { AuthorSchema, GlossCheckSchema, GlossSchema, ProofSchema } from '../src/lib/ai/schemas';

/** Structured outputs require every object to be closed and every field required. */
function assertStrict(node: unknown, path = '$'): void {
  if (Array.isArray(node)) return node.forEach((child, i) => assertStrict(child, `${path}[${i}]`));
  if (!node || typeof node !== 'object') return;
  const schema = node as Record<string, unknown>;
  if (schema.type === 'object') {
    expect(schema.additionalProperties, `${path}.additionalProperties`).toBe(false);
    expect([...(schema.required as string[])].sort(), `${path}.required`).toEqual(
      Object.keys(schema.properties as object).sort(),
    );
  }
  for (const [key, value] of Object.entries(schema)) assertStrict(value, `${path}.${key}`);
}

describe('reply schemas', () => {
  const schemas = { AuthorSchema, ProofSchema, GlossSchema, GlossCheckSchema };

  for (const [name, schema] of Object.entries(schemas)) {
    it(`${name} converts to a strict JSON schema on both request paths`, () => {
      for (const format of [betaZodOutputFormat(schema), zodOutputFormat(schema)]) {
        expect(format.type).toBe('json_schema');
        assertStrict(format.schema);
      }
    });
  }
});
