import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('../functions/api/[[path]].js', import.meta.url), 'utf8');
const { onRequest } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

const request = (path, body) => new Request(`https://example.test/api/${path}`, {
  method: path === 'execute' ? 'POST' : 'GET',
  ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {})
});

test('status endpoint reports revision and provider configuration without secrets', async () => {
  const response = await onRequest({
    request: request('status'),
    env: {
      CF_PAGES_COMMIT_SHA: 'deployed-commit',
      CF_PAGES_BRANCH: 'main',
      ONECOMPILER_TOKEN: 'onecompiler-secret',
      JUDGE0_BASE_URL: 'https://judge0.private.test',
      JUDGE0_TOKEN: 'judge0-secret',
      PISTON_BASE_URL: 'https://piston.private.test/api/v2',
      PISTON_TOKEN: 'piston-secret'
    },
    params: { path: 'status' }
  });
  assert.equal(response.status, 200);
  const body = await response.text();
  assert.deepEqual(JSON.parse(body), {
    commitSha: 'deployed-commit',
    branch: 'main',
    providers: {
      oneCompiler: true,
      judge0Token: true,
      judge0CustomUrl: true,
      pistonToken: true,
      pistonCustomUrl: true,
      publicFallbacks: true
    }
  });
  for (const secret of ['onecompiler-secret', 'judge0-secret', 'piston-secret', 'private.test']) {
    assert.equal(body.includes(secret), false);
  }
});

test('status endpoint is GET-only and obeys ACCESS_KEY', async () => {
  const wrongMethod = await onRequest({
    request: new Request('https://example.test/api/status', { method: 'POST' }),
    env: {},
    params: { path: 'status' }
  });
  assert.equal(wrongMethod.status, 405);

  const unauthorized = await onRequest({
    request: request('status'),
    env: { ACCESS_KEY: 'expected' },
    params: { path: 'status' }
  });
  assert.equal(unauthorized.status, 401);
});

test('Judge0 fallback lists only available languages and executes each mapping', async () => {
  const originalFetch = globalThis.fetch;
  const languageIds = [54, 50, 62, 60, 51, 68, 72, 78, 83, 46, 74, 64, 80, 63];
  const submittedIds = [];
  let rustRequest;
  try {
    globalThis.fetch = async (url, init = {}) => {
      const value = String(url);
      if (value.includes('wandbox.org')) return new Response('{}', { status: 503 });
      if (value.endsWith('/runtimes')) return Response.json([]);
      if (value.includes('emkc.org')) return new Response('{}', { status: 503 });
      if (value.endsWith('/languages')) return Response.json([{ id: 54 }, { id: 63 }]);
      if (value.includes('play.rust-lang.org/execute')) {
        rustRequest = JSON.parse(init.body);
        return Response.json({ success: true, stdout: 'ok', stderr: '', code: 0 });
      }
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
    assert.deepEqual((await runtimesResponse.json()).map(runtime => runtime.language), ['c++', 'dart', 'rust']);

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
    assert.equal(rustRequest.channel, 'stable');
    assert.equal(rustRequest.edition, '2021');
    assert.match(rustRequest.code, /print/);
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

test('Rust with stdin skips the Playground and preserves input on Judge0', async () => {
  const originalFetch = globalThis.fetch;
  let rustPlaygroundCalled = false;
  let submittedInput;
  try {
    globalThis.fetch = async (url, init = {}) => {
      const value = String(url);
      if (value.includes('wandbox.org') || value.includes('emkc.org')) return new Response('{}', { status: 503 });
      if (value.includes('play.rust-lang.org')) {
        rustPlaygroundCalled = true;
        return Response.json({ success: true, stdout: '', stderr: '', code: 0 });
      }
      if (value.endsWith('/submissions?base64_encoded=false')) {
        submittedInput = JSON.parse(init.body).stdin;
        return Response.json({ status: { id: 3 }, stdout: 'stdin received', exit_code: 0 });
      }
      throw new Error(`Unexpected request: ${value}`);
    };
    const response = await onRequest({
      request: request('execute', {
        language: 'rust',
        version: 'stable',
        files: [{ name: 'main.rs', content: 'fn main() {}' }],
        stdin: 'input'
      }),
      env: {},
      params: { path: 'execute' }
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).run.stdout, 'stdin received');
    assert.equal(rustPlaygroundCalled, false);
    assert.equal(submittedInput, 'input');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Rust engine errors identify each failed provider', async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url, init = {}) => {
      const value = String(url);
      if (value.includes('play.rust-lang.org')) return new Response('{}', { status: 503 });
      if (value.includes('wandbox.org')) return new Response('{}', { status: 503 });
      if (value.includes('emkc.org')) {
        assert.equal(init.headers.Authorization, 'Bearer test-piston-token');
        return new Response('{}', { status: 401 });
      }
      if (value.includes('ce.judge0.test')) {
        return new Response('<html>blocked</html>', {
          headers: { 'content-type': 'text/html' }
        });
      }
      throw new Error(`Unexpected request: ${value}`);
    };
    const response = await onRequest({
      request: request('execute', {
        language: 'rust',
        version: 'stable',
        files: [{ name: 'main.rs', content: 'fn main() {}' }]
      }),
      env: { PISTON_TOKEN: 'test-piston-token', JUDGE0_BASE_URL: 'https://ce.judge0.test' },
      params: { path: 'execute' }
    });
    assert.equal(response.status, 502);
    const { message } = await response.json();
    assert.match(message, /Rust Playground: HTTP 503/);
    assert.match(message, /Piston: HTTP 401/);
    assert.match(message, /Judge0: non-JSON response \(text\/html\)/);
    assert.match(message, /configure ONECOMPILER_TOKEN or JUDGE0_BASE_URL and JUDGE0_TOKEN/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('configured Judge0 host receives its token and supports submission polling', async () => {
  const originalFetch = globalThis.fetch;
  let poll = 0;
  try {
    globalThis.fetch = async (url, init = {}) => {
      const value = String(url);
      if (value.includes('wandbox.org')) return new Response('{}', { status: 503 });
      if (value.includes('custom-judge0.test')) {
        assert.equal(init.headers['X-Auth-Token'], 'secret-token');
        if (value.endsWith('/submissions?base64_encoded=false')) return Response.json({ token: 'job-1' });
        if (value.includes('/submissions/job-1?')) {
          poll++;
          return Response.json(poll === 1
            ? { status: { id: 2 } }
            : { status: { id: 3 }, stdout: 'authenticated', exit_code: 0 });
        }
      }
      throw new Error(`Unexpected request: ${value}`);
    };
    const response = await onRequest({
      request: request('execute', {
        language: 'csharp',
        version: '51',
        files: [{ name: 'Main.cs', content: 'class Main {}' }]
      }),
      env: {
        JUDGE0_BASE_URL: 'https://custom-judge0.test',
        JUDGE0_TOKEN: 'secret-token'
      },
      params: { path: 'execute' }
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).run.stdout, 'authenticated');
    assert.equal(poll, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('OneCompiler token routes supported languages with correct slugs, file types and stdin', async () => {
  const originalFetch = globalThis.fetch;
  const submissions = [];
  try {
    globalThis.fetch = async (url, init = {}) => {
      const value = String(url);
      if (!value.includes('onecompiler.com/api/code/exec')) throw new Error(`Unexpected request: ${value}`);
      assert.equal(init.headers.Authorization, 'Bearer onecompiler-token');
      const body = JSON.parse(init.body);
      submissions.push(body.properties);
      return Response.json({ stdout: 'onecompiler output', stderr: '', exception: '' });
    };
    const runtimesResponse = await onRequest({
      request: request('runtimes'),
      env: { ONECOMPILER_TOKEN: 'onecompiler-token' },
      params: { path: 'runtimes' }
    });
    const runtimes = await runtimesResponse.json();
    assert.equal(runtimes.length, 14);

    const cases = [
      ['c++', 'cpp', 'cpp'], ['c', 'c', 'c'], ['java', 'java', 'java'],
      ['rust', 'rust', 'rs'], ['go', 'go', 'go'], ['csharp', 'csharp', 'cs'],
      ['php', 'php', 'php'], ['ruby', 'ruby', 'rb'], ['kotlin', 'kotlin', 'kt'],
      ['swift', 'swift', 'swift'], ['bash', 'bash', 'sh'], ['lua', 'lua', 'lua'],
      ['rscript', 'r', 'r'], ['typescript', 'typescript', 'ts']
    ];
    for (const [language, slug, extension] of cases) {
      const response = await onRequest({
        request: request('execute', {
          language,
          version: slug,
          files: [{ name: `main.${extension}`, content: 'source code' }],
          stdin: 'input'
        }),
        env: { ONECOMPILER_TOKEN: 'onecompiler-token' },
        params: { path: 'execute' }
      });
      assert.equal(response.status, 200, language);
      assert.equal((await response.json()).run.stdout, 'onecompiler output', language);
    }
    assert.deepEqual(
      submissions.map(({ language, files, stdin }) => [language, files[0].name, stdin]),
      cases.map(([language, slug, extension]) => [slug, `main.${extension}`, 'input'])
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
