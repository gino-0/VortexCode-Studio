import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('../functions/api/[[path]].js', import.meta.url), 'utf8');
const { onRequest } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

const request = (path, body) => new Request(`https://example.test/api/${path}`, {
  method: path === 'execute' ? 'POST' : 'GET',
  ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {})
});

test('Judge0 fallback lists only available languages and executes each mapping', async () => {
  const originalFetch = globalThis.fetch;
  const languageIds = [54, 50, 62, 73, 60, 51, 68, 72, 78, 83, 46, 74, 64, 80, 63];
  const submittedIds = [];
  try {
    globalThis.fetch = async (url, init = {}) => {
      const value = String(url);
      if (value.includes('wandbox.org')) return new Response('{}', { status: 503 });
      if (value.endsWith('/runtimes')) return Response.json([]);
      if (value.includes('emkc.org')) return new Response('{}', { status: 503 });
      if (value.endsWith('/languages')) return Response.json([{ id: 54 }, { id: 63 }]);
      if (value.endsWith('/submissions?base64_encoded=false')) {
        submittedIds.push(JSON.parse(init.body || '{}').language_id);
        return Response.json({ status: { id: 3 }, stdout: 'ok', exit_code: 0 });
      }
      throw new Error(`Unexpected request: ${value}`);
    };

    const runtimesResponse = await onRequest({
      request: request('runtimes'),
      env: {},
      params: { path: 'runtimes' }
    });
    assert.deepEqual((await runtimesResponse.json()).map(runtime => runtime.language), ['c++', 'dart']);

    for (const [language, id] of Object.entries({
      'c++': 54, c: 50, java: 62, rust: 73, go: 60, csharp: 51, php: 68, ruby: 72,
      kotlin: 78, swift: 83, bash: 46, typescript: 74, lua: 64, rscript: 80, dart: 63
    })) {
      const executionResponse = await onRequest({
        request: request('execute', {
          language,
          version: String(id),
          files: [{ name: 'main.txt', content: 'print("ok")' }]
        }),
        env: {},
        params: { path: 'execute' }
      });
      assert.equal(executionResponse.status, 200, language);
      assert.equal((await executionResponse.json()).run.stdout, 'ok', language);
    }

    assert.deepEqual(submittedIds, languageIds);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Judge0 fallback polls queued submissions until they finish', async () => {
  const originalFetch = globalThis.fetch;
  let polls = 0;
  try {
    globalThis.fetch = async url => {
      const value = String(url);
      if (value.includes('wandbox.org') || value.includes('emkc.org')) return new Response('{}', { status: 503 });
      if (value.endsWith('/submissions?base64_encoded=false')) return Response.json({ token: 'test-token' });
      if (value.includes('/submissions/test-token?')) {
        polls++;
        return Response.json(polls === 1
          ? { status: { id: 2 } }
          : { status: { id: 3 }, stdout: 'complete', exit_code: 0 });
      }
      throw new Error(`Unexpected request: ${value}`);
    };
    const response = await onRequest({
      request: request('execute', {
        language: 'c',
        version: '50',
        files: [{ name: 'main.c', content: 'int main() {}' }]
      }),
      env: {},
      params: { path: 'execute' }
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).run.stdout, 'complete');
    assert.equal(polls, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
