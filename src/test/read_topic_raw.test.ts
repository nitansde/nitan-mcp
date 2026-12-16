import test from 'node:test';
import assert from 'node:assert/strict';
import { registerReadTopic } from '../tools/builtin/read_topic.js';

async function readTopic(rawPage: (page: number) => string, args: Record<string, unknown>) {
  let handler: any;
  const requests: string[] = [];
  const client = {
    get: async (url: string) => {
      requests.push(url);
      if (url.endsWith('.json')) return { title: 'T', posts_count: 250, highest_post_number: 250 };
      if (requests.length > 500) throw new Error('runaway paging');
      return rawPage(Number(new URL(url, 'https://x').searchParams.get('page')));
    },
  };
  registerReadTopic(
    { registerTool: (_n: string, _d: unknown, h: any) => { handler = h; } } as any,
    { siteState: { ensureSelectedSite: () => ({ base: 'https://x', client }) }, logger: { error() {} }, maxReadLength: 1000 } as any,
    {} as any,
  );
  const result = await handler({ topic_id: 1, ...args }, {});
  return { result, text: result.content[0].text as string, rawRequests: requests.length - 1 };
}

const page = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => `u | 2026-01-01 00:00:00 UTC | #${from + i}\n\nbody ${from + i}\n\n-------------------------\n`).join('\n');
const normal = (p: number) => (p <= 3 ? page((p - 1) * 100 + 1, Math.min(p * 100, 250)) : '');

test('reads across raw pages', async () => {
  const { text } = await readTopic(normal, { start_post_number: 195, post_limit: 10 });
  assert.match(text, /Post #195 /);
  assert.match(text, /Post #204 /);
  assert.doesNotMatch(text, /Post #205 /);
});

test('start past the last post returns empty without error', async () => {
  const { result, rawRequests } = await readTopic(normal, { start_post_number: 900 });
  assert.ok(!result.isError);
  assert.ok(rawRequests <= 10);
});

test('unparseable page fails after one request', async () => {
  const { result, text, rawRequests } = await readTopic(() => '<html>nope</html>', { start_post_number: 150 });
  assert.equal(result.isError, true);
  assert.match(text, /Unexpected \/raw\/ response.*<html>nope/);
  assert.equal(rawRequests, 1);
});
