// Where the glyph lives: a Confluence page (macro) or a Jira issue (issue panel).
// Every call goes through @forge/bridge as the signed-in user, so Atlassian permissions apply as usual.
// @forge/bridge is loaded only inside Atlassian: it throws at import time anywhere else.
let requestConfluence; let requestJira;

async function json(res, what) {
  if (!res.ok) {
    let detail = '';
    try { detail = (await res.text()).slice(0, 200); } catch { /* ignore */ }
    throw new Error(`${what}: HTTP ${res.status}${detail ? ` ${detail}` : ''}`);
  }
  return res.json();
}

function confluenceHost(content) {
  const id = content.id;
  const kind = content.type === 'blogpost' ? 'blogposts' : 'pages';
  return {
    label: 'page',
    async list() {
      const res = await requestConfluence(`/wiki/api/v2/${kind}/${id}/attachments?limit=100`);
      const data = await json(res, 'List attachments');
      return (data.results || []).map((a) => ({ id: a.id, name: a.title, size: a.fileSize, type: a.mediaType || '' }));
    },
    async download(att) {
      const res = await requestConfluence(`/wiki/rest/api/content/${id}/child/attachment/${att.id}/download`);
      if (!res.ok) throw new Error(`Download: HTTP ${res.status}`);
      return res.blob();
    },
    async upload(name, blob) {
      const form = new FormData();
      form.append('file', new File([blob], name, { type: 'image/png' }));
      form.append('minorEdit', 'true');
      form.append('comment', 'Sealed with Glyph Vault');
      // PUT creates the attachment or adds a new version when the name already exists.
      const res = await requestConfluence(`/wiki/rest/api/content/${id}/child/attachment`, { method: 'PUT', body: form });
      const data = await json(res, 'Upload');
      const r = (data.results && data.results[0]) || data;
      return { id: r.id, name: r.title || name };
    },
  };
}

function jiraHost(issue) {
  const key = issue.key || issue.id;
  return {
    label: 'issue',
    async list() {
      const res = await requestJira(`/rest/api/3/issue/${encodeURIComponent(key)}?fields=attachment`);
      const data = await json(res, 'List attachments');
      return ((data.fields && data.fields.attachment) || []).map((a) => ({ id: a.id, name: a.filename, size: a.size, type: a.mimeType || '' }));
    },
    async download(att) {
      const res = await requestJira(`/rest/api/3/attachment/content/${att.id}`);
      if (!res.ok) throw new Error(`Download: HTTP ${res.status}`);
      return res.blob();
    },
    async upload(name, blob) {
      const form = new FormData();
      form.append('file', new File([blob], name, { type: 'image/png' }));
      const res = await requestJira(`/rest/api/3/issue/${encodeURIComponent(key)}/attachments`, { method: 'POST', body: form });
      const data = await json(res, 'Upload');
      const r = Array.isArray(data) ? data[0] : data;
      return { id: r.id, name: r.filename || name };
    },
  };
}

// Outside Atlassian (local preview and tests): attachments live in memory.
function localHost() {
  const store = [];
  return {
    label: 'preview',
    async list() { return store.map(({ blob, ...a }) => a); },
    async download(att) { return store.find((a) => a.id === att.id).blob; },
    async upload(name, blob) {
      const a = { id: `local-${store.length + 1}`, name, size: blob.size, type: 'image/png', blob };
      store.push(a);
      return { id: a.id, name };
    },
  };
}

export async function connect() {
  if (window.self === window.top) return { host: localHost(), where: 'in memory (local preview)' };
  const bridge = await import('@forge/bridge');
  const { view } = bridge;
  ({ requestConfluence, requestJira } = bridge);
  try { await view.theme.enable(); } catch { /* theming is optional */ }
  const ctx = await view.getContext();
  const ext = ctx.extension || {};
  if (ext.issue) { document.documentElement.classList.add('in-jira'); return { host: jiraHost(ext.issue), where: 'on this issue' }; }
  if (ext.content && ext.content.id) return { host: confluenceHost(ext.content), where: 'on this page' };
  throw new Error('Open Glyph Vault on a saved Confluence page or a Jira issue.');
}
