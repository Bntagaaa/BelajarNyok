import { test, expect } from '@playwright/test';
import type { APIRequestContext } from '@playwright/test';
import { createHash, randomBytes } from 'node:crypto';
import { demoEmail, demoPassword } from '../../playwright.config';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { Attempt, Content, Profile, Quiz } from '../../shared/model';
import type { Stats } from '../../src/api';
const auth = (token: string) => ({ Authorization: 'Bearer ' + token });
async function session(request: APIRequestContext, admin = false) {
  const response = admin
    ? await request.post('/api/auth/login', { data: { email: demoEmail, password: demoPassword } })
    : await request.post('/api/auth/guest');
  expect(response.ok()).toBe(true);
  return (await response.json()) as { token: string; profile: Profile };
}
const id = () => randomBytes(8).toString('hex');

test('student dashboard, responsive layout, lesson graph, save and complete', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Halo, Nadia!' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mata pelajaran', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Mulai belajar' }).click();
  await expect(page.getByRole('heading', { name: 'Fungsi dan Grafik', exact: true })).toBeVisible();
  await expect(page.getByRole('slider')).toBeVisible();
  await page.getByRole('slider').fill('2');
  await expect(page.getByText('f(x) = 2x + 1', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Simpan', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Tersimpan', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Tandai selesai' }).click();
  await expect(page.getByRole('button', { name: 'Materi selesai' })).toBeDisabled();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Materi selesai' })).toBeDisabled();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Buka menu' }).click();
  await page
    .getByRole('navigation', { name: 'Navigasi utama' })
    .getByRole('link', { name: 'Tersimpan' })
    .click();
  await expect(page.getByRole('link', { name: /Fungsi dan Grafik/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  expect(errors).toEqual([]);
});

test('register, sign in again, and protect administration', async ({ request }) => {
  const email = id() + '@example.test',
    password = 'test-password-123';
  const r = await request.post('/api/auth/register', { data: { email, password, name: 'Ayu' } });
  expect(r.status()).toBe(200);
  const data = await r.json();
  expect(data.profile.role).toBe('student');
  expect((await request.get('/api/admin/dashboard', { headers: auth(data.token) })).status()).toBe(403);
  const again = await request.post('/api/auth/login', { data: { email, password } });
  expect((await again.json()).profile.id).toBe(data.profile.id);
});

test('learner completes practice from the browser and receives targeted remediation', async ({ page }) => {
  await page.goto('/kuis/kuis-fungsi');
  await page.getByRole('button', { name: 'Mulai latihan' }).click();
  await expect(
    page.getByRole('heading', { name: 'Jika f(x) = 2x + 1, berapakah nilai f(3)?' }),
  ).toBeVisible();
  await page.getByRole('radio', { name: /5$/ }).check();
  await page.getByRole('button', { name: 'Periksa jawaban' }).click();
  await expect(page.getByText('Coba lagi', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Kumpulkan jawaban' }).click();
  await page.getByRole('button', { name: 'Ya, kumpulkan' }).click();
  await expect(page.getByRole('heading', { name: 'Hasil latihan' })).toBeVisible();
  await page.getByRole('button', { name: 'Mulai remedial' }).click();
  await expect(
    page.getByRole('heading', { name: 'Jika f(x) = 3x − 2, berapakah nilai f(4)?' }),
  ).toBeVisible();
});

test('exam hides keys and results, isolates attempts, calculates score, and persists history', async ({
  request,
}) => {
  const { token } = await session(request),
    outsider = await session(request),
    headers = auth(token);
  const r = await request.post('/api/quizzes/kuis-fungsi/attempt', { headers, data: { mode: 'exam' } });
  expect(r.status()).toBe(201);
  const attempt = (await r.json()) as Attempt;
  expect(attempt.expiresAt).toBeTruthy();
  expect(JSON.stringify(attempt)).not.toContain('explanation');
  expect(attempt).not.toHaveProperty('key');
  expect((await request.get('/api/attempts/' + attempt.id, { headers: auth(outsider.token) })).status()).toBe(
    404,
  );
  for (const q of attempt.questions) {
    const correct: Record<string, string> = {
      'fungsi-1': '3',
      'fungsi-2': '2',
      'fungsi-3': '3',
      'fungsi-4': '3',
    };
    const response = await request.put('/api/attempts/' + attempt.id + '/answer', {
      headers,
      data: { questionId: q.id, value: correct[q.id], flag: true },
    });
    expect((await response.json()).feedback).toEqual({});
  }
  const finish = await request.post('/api/attempts/' + attempt.id + '/submit', { headers });
  expect((await finish.json()).score).toBe(100);
  const after = await request.get('/api/stats', { headers });
  expect(((await after.json()) as Stats).attempts[0].score).toBe(100);
});

test('admin creates draft, publishes a lesson, and restores a saved revision', async ({ page }) => {
  await page.goto('/masuk?next=/admin/konten');
  await page.getByLabel('Email').fill(demoEmail);
  await page.getByLabel('Kata sandi').fill(demoPassword);
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Konten', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Tambah konten' }).click();
  const title = 'Materi verifikasi ' + id();
  await page.getByLabel('Judul', { exact: true }).fill(title);
  await page.getByRole('button', { name: 'Tambah blok' }).click();
  await page.getByRole('button', { name: 'Paragraf', exact: true }).click();
  await page.getByLabel('Isi blok').fill('Isi materi percobaan.');
  await page.getByRole('button', { name: 'Simpan', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Terbitkan' })).toBeEnabled();
  await page.getByRole('button', { name: 'Pratinjau' }).click();
  await expect(page.getByText('Isi materi percobaan.')).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Terbitkan' }).click();
  await expect(page.getByText('Terbit', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Riwayat versi' }).click();
  await expect(page.getByText('Versi 1', { exact: true })).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Pulihkan', exact: true }).click();
  await expect(page.getByLabel('Isi blok')).toHaveValue('Isi materi percobaan.');
});

test('admin uploads media, builds a quiz and publishes it', async ({ request }) => {
  const { token } = await session(request, true),
    headers = auth(token);
  const bytes = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAObcTpcAAAAASUVORK5CYII=',
    'base64',
  );
  const upload = await request.post('/api/admin/media', {
    headers,
    multipart: {
      file: { name: 'pixel.png', mimeType: 'image/png', buffer: bytes },
      alt: 'Contoh piksel',
      folder: 'Pengujian',
    },
  });
  expect(upload.status()).toBe(201);
  const media = await upload.json();
  expect((await request.get(media.url)).headers()['content-type']).toBe('image/png');
  expect(
    (
      await request.patch('/api/admin/media/' + media.id, {
        headers,
        data: { name: 'Pixel', alt: 'Piksel baru', folder: 'Uji' },
      })
    ).ok(),
  ).toBe(true);
  const data = {
    quiz: { title: 'Kuis ' + id(), chapterId: 'bab-fungsi', questionIds: ['fungsi-1'] },
    state: 'published',
    confirm: true,
  };
  const result = await request.post('/api/admin/quizzes', { headers, data });
  expect(result.status()).toBe(201);
  const quiz = (await result.json()) as Quiz;
  expect((await request.get('/api/quizzes/' + quiz.id)).status()).toBe(200);
});

test('remote MCP negotiates Streamable HTTP, uses OAuth PKCE, and creates an idempotent draft', async ({
  request,
  baseURL,
}) => {
  const { token } = await session(request, true),
    headers = auth(token),
    resource = baseURL + '/mcp',
    redirect = 'https://example.test/callback';
  const challengeSeed = randomBytes(48).toString('base64url');
  const challenge = createHash('sha256').update(challengeSeed).digest('base64url');
  const unauth = await request.post('/mcp', { data: {} });
  expect(unauth.status()).toBe(401);
  expect(unauth.headers()['www-authenticate']).toContain('oauth-protected-resource');
  expect((await (await request.get('/.well-known/oauth-protected-resource/mcp')).json()).resource).toBe(
    resource,
  );
  const registered = await request.post('/oauth/register', {
    data: { redirect_uris: [redirect], client_name: 'Verifier', token_endpoint_auth_method: 'none' },
  });
  const clientId = (await registered.json()).client_id;
  expect(registered.status()).toBe(201);
  const authorize = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirect,
    resource,
    scope: 'content:read content:write',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    response_type: 'code',
    state: 'random-state',
  });
  const broker = await request.get('/oauth/authorize?' + authorize, { maxRedirects: 0 });
  const consent = new URL(broker.headers().location).searchParams.get('permintaan');
  expect(consent).toBeTruthy();
  const granted = await request.post('/oauth/consent', { headers, data: { id: consent, allow: true } });
  const callback = new URL((await granted.json()).redirect);
  expect(callback.searchParams.get('state')).toBe('random-state');
  const form = {
    client_id: clientId,
    redirect_uri: redirect,
    resource,
    code: callback.searchParams.get('code')!,
    code_verifier: challengeSeed,
    grant_type: 'authorization_code',
  };
  const bad = await request.post('/oauth/token', { form: { ...form, code_verifier: 'X'.repeat(64) } });
  expect(bad.status()).toBe(400);
  const exchanged = await request.post('/oauth/token', { form });
  expect(exchanged.status()).toBe(200);
  const { access_token } = await exchanged.json();
  expect((await request.post('/oauth/token', { form })).status()).toBe(400);
  const client = new Client({ name: 'belajarnyok-playwright', version: '1.0.0' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(resource), { requestInit: { headers: auth(access_token) } }),
  );
  const { tools } = await client.listTools();
  expect(tools.map((t) => t.name)).toContain('create_lesson');
  expect(tools).toHaveLength(43);
  const schema = await client.callTool({ name: 'get_content_schema', arguments: {} });
  expect(schema.isError).not.toBe(true);
  expect(schema.structuredContent).toHaveProperty('result.block');
  expect((await client.listResources()).resources[0]?.uri).toBe('belajarnyok://schemas/v1');
  expect((await client.listPrompts()).prompts[0]?.name).toBe('author_lesson');
  const args = {
    content: {
      kind: 'lesson',
      parentId: 'bab-fungsi',
      title: 'Materi agen ' + id(),
      blocks: [
        { id: 'paragraph', order: 0, version: 1, type: 'paragraph', props: { text: 'Disusun melalui MCP.' } },
      ],
    },
    idempotencyKey: id(),
  };
  const created = await client.callTool({ name: 'create_lesson', arguments: args });
  expect(created.isError).not.toBe(true);
  const draft = (created.structuredContent as { result: Content }).result;
  expect(draft.state).toBe('draft');
  expect(draft.source).toBe('ai');
  const duplicate = await client.callTool({ name: 'create_lesson', arguments: args });
  expect((duplicate.structuredContent as { result: Content }).result.id).toBe(draft.id);
  expect((await request.get('/api/lessons/' + draft.id)).status()).toBe(404);
  const refused = await client.callTool({
    name: 'get_learning_progress',
    arguments: { userId: 'demo-admin' },
  });
  expect(refused.isError).toBe(true);
  await client.callTool({ name: 'request_publish', arguments: { id: draft.id } });
  const published = await request.post('/api/admin/content/bulk', {
    headers,
    data: { ids: [draft.id], action: 'publish', confirm: true },
  });
  expect(published.ok()).toBe(true);
  expect((await request.get('/api/lessons/' + draft.id)).status()).toBe(200);
  await client.close();
  expect(
    (await request.post('/oauth/revoke', { form: { client_id: clientId, token: access_token } })).status(),
  ).toBe(200);
  expect((await request.post('/mcp', { headers: auth(access_token), data: {} })).status()).toBe(401);
});

test('dashboard keyboard navigation, mobile layout, and accessibility rules', async ({
  browser,
  baseURL,
}) => {
  const { default: AxeBuilder } = await import('@axe-core/playwright');
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Halo, Nadia!' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Navigasi utama' })).toBeHidden();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Lewati ke konten' })).toBeFocused();
  expect(
    (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map(
      (v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) }),
    ),
  ).toEqual([]);
  await page.keyboard.press('Control+k');
  await page.getByRole('textbox', { name: 'Cari judul materi' }).fill('Latihan Fungsi');
  await expect(
    page.getByRole('link', { name: 'Latihan Fungsi dan Grafik', exact: true }).last(),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Cari materi' })).toBeHidden();
  await page.getByRole('button', { name: 'Ganti tema' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(
    (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map(
      (v) => v.id,
    ),
  ).toEqual([]);
  await context.close();
});


test('public legal pages are linked and accessible without login', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Kebijakan Privasi', exact: true }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByRole('heading', { name: 'Kebijakan Privasi', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: '3. Masuk dengan Google' })).toBeVisible();
  await page.getByRole('link', { name: 'Ketentuan Layanan', exact: true }).click();
  await expect(page).toHaveURL(/\/terms$/);
  await expect(page.getByRole('heading', { name: 'Ketentuan Layanan', exact: true })).toBeVisible();
  await page.goto('/masuk');
  await expect(page.getByRole('link', { name: 'Kebijakan Privasi', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ketentuan Layanan', exact: true })).toBeVisible();
});
