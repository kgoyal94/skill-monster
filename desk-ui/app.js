// The Desk. Plain JS, no build step, talks only to the server it came from.
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const api = async (path, body) => {
  const r = await fetch('/api' + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Skill-Monster': '1' }, body: JSON.stringify(body) } : {});
  const j = await r.json();
  if (!r.ok) throw Object.assign(new Error(j.error || r.statusText), j);
  return j;
};
const ago = iso => { const s = (Date.now() - new Date(iso)) / 1000; return s < 3600 ? `${Math.max(1, s / 60 | 0)}m ago` : s < 86400 ? `${s / 3600 | 0}h ago` : `${s / 86400 | 0}d ago`; };
let toastT;
const toast = html => { const t = $('#toast'); t.innerHTML = html; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 6000); };
let state;

async function refresh() {
  state = await api('/state');
  $('#org').textContent = state.org;
  $('#c-inbox').textContent = state.open || '';
  $('#c-skills').textContent = state.skills.length || '';
  $('#c-releases').textContent = state.releases || '';
  const rungText = state.rung === 0 ? 'Runs on this laptop. Nothing leaves it.' : state.rung === 2 ? `Company server · signed in as ${esc(state.user)}` : `Rung ${state.rung} · in your repo`;
  $('#status').innerHTML = `<b><span class="dot ok"></span>In your repo only</b>${rungText}<br>Monthly count: ${state.sharing.monthly_count ? 'on' : 'off'}.`;
}

const worksOn = (w) => Object.entries(w || {}).map(([m, r]) => !r.tested ? `<span class="tag">${esc(m)} not run</span>`
  : r.failed.length ? `<span class="tag fail">${esc(m)} ${r.pass}/${r.total} · held</span>` : `<span class="tag ok">${esc(m)} ${r.pass}/${r.total}</span>`).join(' ');

// ---------- Inbox ----------
async function inbox(selId) {
  const d = await api('/inbox');
  const groups = d.groups;
  const same = groups.filter(g => g.length > 1).reduce((n, g) => n + g.length, 0);
  const open = groups.reduce((n, g) => n + g.length, 0);
  const starters = state.skills.filter(s => s.starter && s.blanks);
  const head = `<div class="top"><div><h1>Inbox</h1><div class="sub">${open} open correction${open === 1 ? '' : 's'}${same ? ` · ${same} look like the same problem` : ''}</div></div><span class="tag m">Curator: ${esc(state.curator)}</span></div>`
    + (starters.length === 1
      ? `<div class="top small u0"><span><b>Starter progress (${esc(starters[0].name)}):</b> ${starters[0].filled} of ${starters[0].sections} sections filled, ${starters[0].blanks} blanks open.</span><a href="#/skill/${esc(starters[0].name)}" class="small">Fill blanks →</a></div>`
      : starters.length ? `<div class="top small u0"><span><b>Starter progress:</b> ${starters.reduce((n, s) => n + s.blanks, 0)} blanks open across ${starters.length} skills. They fill from real questions.</span><a href="#/skills" class="small">See skills →</a></div>` : '');
  if (!open) {
    $('#main').innerHTML = head + `<div class="empty"><img src="mascot.svg" alt=""><b>Inbox zero. The monster is full.</b><span class="small">Corrections people send from their assistant land here.</span></div>`;
    return;
  }
  const sel = selId || groups[0][0].id;
  $('#main').innerHTML = head + `<div class="split"><div class="list">${groups.map(g => {
    const c = g[0];
    return `<button class="row ${g.some(x => x.id === sel) ? 'sel' : ''}" data-id="${esc(c.id)}"><div class="t"><span class="mono"><b>${g.map(x => esc(x.id)).join(' + ')}</b></span>${g.length > 1 ? `<span class="tag m">${g.length} similar</span>` : '<span class="tag">Open</span>'}</div>
      <div class="q">${esc(c.what_was_wrong)}</div><div class="m"><span class="mono">${esc(c.skill)} ${esc(c.version)}</span><span>${[...new Set(g.map(x => x.reporter_role))].map(esc).join(' · ')}</span><span>${ago(c.created_at)}</span></div></button>`;
  }).join('')}</div><div class="detail" id="detail"></div></div>`;
  document.querySelectorAll('.row').forEach(b => b.onclick = () => { location.hash = `#/inbox/${b.dataset.id}`; });
  const det = await api(`/corrections/${sel}`);
  const c = det.correction;
  $('#detail').innerHTML = `<div class="u1"><span class="mono"><b>${esc(c.id)}</b>${det.similar.length > 1 ? ' + ' + det.similar.filter(x => x.id !== c.id).map(x => esc(x.id)).join(' + ') : ''}</span><span class="tag warn">Pending review</span></div>
    <div><b>${esc(c.what_was_wrong)}</b></div><div class="small muted">Skill: <span class="mono">${esc(c.skill)} ${esc(c.version)}</span> · ${det.similar.length} scrubbed report${det.similar.length > 1 ? 's' : ''}</div>
    <div class="sec"><div class="lbl">Scrubbed reports</div>${det.similar.map(x => `<div class="small"><b>${esc(x.reporter_role)}</b> · ${ago(x.created_at)}<div class="muted">Asked: "${esc(x.question)}"</div>${x.suggested_rule ? `<div class="muted">Suggests: "${esc(x.suggested_rule)}"</div>` : ''}${x.removed.length ? `<div class="dim">Removed before filing: ${x.removed.map(esc).join(', ')}</div>` : ''}</div>`).join('')}</div>
    ${c.votes.length ? `<div class="sec"><div class="lbl">Advisory votes</div><div class="small">${c.votes.map(v => `${esc(v.role)}: ${v.vote > 0 ? '+1' : '−1'}`).join(' · ')} <span class="dim">· votes advise, you decide</span></div></div>` : ''}
    <div class="sec u2"><a class="btn p" href="#/review/${esc(c.id)}">Review change →</a><button class="btn" id="snooze">Snooze</button><button class="btn d right" id="decl">Decline…</button></div>`;
  $('#snooze').onclick = async () => { await api('/snooze', { id: c.id }); toast(`${esc(c.id)} snoozed.`); await refresh(); inbox(); };
  $('#decl').onclick = async () => { const note = prompt('Why decline? The reporter sees this.'); if (!note) return; await api('/decline', { id: c.id, note }); toast(`${esc(c.id)} declined.`); await refresh(); inbox(); };
}

// ---------- Review ----------
async function review(id) {
  const d = await api(`/corrections/${id}`);
  const c = d.correction, ids = d.similar.map(x => x.id);
  const secOpts = d.skill.sections.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
  $('#main').innerHTML = `<div class="top"><div><h1>Review change · ${esc(c.id)}</h1><div class="sub mono">${esc(c.skill)} ${esc(d.skill.version)} → next patch · resolves ${ids.map(esc).join(' & ')}</div></div><a class="btn" href="#/inbox/${esc(c.id)}">← Back to Inbox</a></div>
  <div class="pad">
    <div class="small muted"><b>What people said:</b> ${esc(c.what_was_wrong)}${c.suggested_rule ? ` · <b>Suggested:</b> ${esc(c.suggested_rule)}` : ''}</div>
    <label class="f">Section to change<select id="sec">${secOpts}</select></label>
    <label class="f">Current rule (copy the exact sentence to replace, or leave empty to add a new rule)<textarea id="old" placeholder="Leave empty to add the new rule at the end of the section"></textarea></label>
    <label class="f">New rule<textarea id="new">${esc(c.suggested_rule)}</textarea></label>
    <div class="box"><div class="diff"><div><div class="lbl">Current rule · ${esc(d.skill.version)}</div><span id="dOld"></span></div><div><div class="lbl">New rule</div><span id="dNew"></span></div></div></div>
    <div class="box u9">
      <div><b>Guard test</b> <span class="small muted">so this mistake can't come back. It runs on every model before release.</span></div>
      <label class="f">Question<input type="text" id="tq" value="${esc(c.question)}"></label>
      <label class="f">The answer must say (separate alternatives with |, required groups with ;)<input type="text" id="te" placeholder="excluded|not included"></label>
      <label class="f">The answer must never say (optional, separate with ;)<input type="text" id="tx" placeholder="remain included"></label>
    </div>
    <div class="small">Will test on: ${state.models.map(m => `<span class="tag ${m.key_set ? '' : 'warn'}">${esc(m.name)}${m.key_set ? '' : ' · no key'}</span>`).join(' ')}</div>
    <div id="err"></div>
    <div class="bar"><button class="btn p" id="go">Approve and release</button><span class="small dim">Signed as ${esc(state.user)}. Receipts go to ${ids.length} reporter${ids.length > 1 ? 's' : ''}.</span></div>
    <div id="result"></div>
  </div>`;
  const sections = d.sections;
  const draw = () => {
    const sec = sections[$('#sec').value] || '', o = $('#old').value.trim(), n = $('#new').value.trim();
    $('#dOld').innerHTML = o ? (sec.includes(o) ? esc(sec.split(o)[0].slice(-160)) + `<del>${esc(o)}</del>` : `<span class="err">That text isn't in the section. Copy it exactly.</span>`) : `<span class="dim">(new rule added at the end)</span>`;
    $('#dNew').innerHTML = o && sec.includes(o) ? esc(sec.split(o)[0].slice(-160)) + `<ins>${esc(n)}</ins>` : `<ins>${esc(n)}</ins>`;
  };
  ['#sec', '#old', '#new'].forEach(s => $(s).oninput = draw); draw();
  $('#go').onclick = async () => {
    const include = $('#te').value.split(';').map(g => g.split('|').map(s => s.trim()).filter(Boolean)).filter(g => g.length);
    if (!$('#new').value.trim()) return $('#err').innerHTML = '<div class="err">Write the new rule first.</div>';
    if (!include.length) return $('#err').innerHTML = '<div class="err">Add what the answer must say, so the guard test can check it.</div>';
    $('#go').disabled = true; $('#go').textContent = 'Testing on every model…'; $('#err').innerHTML = '';
    try {
      const r = await api('/approve', { ids, section: $('#sec').value, old_text: $('#old').value.trim(), new_text: $('#new').value.trim(), test: { question: $('#tq').value, include, exclude: $('#tx').value.split(';').map(s => s.trim()).filter(Boolean) } });
      $('#go').innerHTML = `✓ Released ${esc(r.record.version)}`;
      $('#result').innerHTML = `<div class="box u7"><b>${esc(r.record.skill)} ${esc(r.record.version)} signed and released.</b> <span class="muted">The monster ate the old rule.</span><div class="u6">${worksOn(r.record.works_on)}</div>${r.receipts.map(x => `<div class="small muted u5">Receipt for ${esc(x.correction)}: ${esc(x.message)}</div>`).join('')}<div class="u6"><a href="#/skill/${esc(r.record.skill)}">View rollout →</a></div></div>`;
      toast(`<b>${esc(r.record.version)} signed and released.</b> The monster ate the old rule.`);
      refresh();
    } catch (e) {
      $('#go').disabled = false; $('#go').textContent = 'Approve and release';
      $('#err').innerHTML = `<div class="err">${esc(e.message)}${e.findings ? '<br>' + e.findings.filter(f => f.level === 'block').map(f => esc(f.message)).join('<br>') : ''}</div>`;
    }
  };
}

// ---------- Skills ----------
function skills() {
  $('#main').innerHTML = `<div class="top"><div><h1>Skills</h1><div class="sub">${state.skills.length} skills · store: ${esc(state.store)}</div></div></div><div class="pad"><div class="box"><table><thead><tr><th>Skill</th><th>Released</th><th>Owner</th><th>Works on</th><th>Blanks</th></tr></thead><tbody>${state.skills.map(s => `<tr><td><a href="#/skill/${esc(s.name)}"><b class="mono">${esc(s.name)}</b></a><div class="small dim">${esc(s.title)}</div></td><td class="mono">${esc(s.released ?? 'unreleased')}</td><td>${esc(s.owner)}</td><td>${worksOn(s.works_on)}</td><td>${s.blanks ?? '–'}</td></tr>`).join('') || '<tr><td colspan="5" class="dim">No skills yet. Run <span class="mono">skill-monster starters</span>, then <span class="mono">skill-monster new Run <span class="mono">skill-monster new product-analytics-kb</span>.lt;starterRun <span class="mono">skill-monster new product-analytics-kb</span>.gt;</span>.</td></tr>'}</tbody></table></div></div>`;
}

async function skill(name) {
  const d = await api(`/skills/${name}`);
  const rel = d.releases[0];
  const aud = state.audience || {};
  const total = Object.values(aud).reduce((a, b) => a + b, 0);
  const live = rel ? Object.entries(rel.works_on).filter(([, w]) => w.tested && !w.failed.length).reduce((n, [m]) => n + (aud[m] || 0), 0) : 0;
  $('#main').innerHTML = `<div class="top"><div><h1 class="mono u3">${esc(name)} <span class="tag m">${esc(rel?.version ?? 'unreleased')}</span></h1><div class="sub">Owner: ${esc(d.meta.owner)} · ${d.tests.length} guard tests · ${d.blanks.length} blanks</div></div><button class="btn p" id="rel">Release next version</button></div>
  <div class="pad">
    ${rel && total ? `<div class="box u10"><div class="lbl">Rollout · ${esc(rel.version)}</div><div class="u4">${live} of ${total} people</div><div class="small muted">People on models that fail a guard test stay on their last passing version until it passes.</div></div>` : ''}
    ${rel ? `<div><div class="lbl">Works-on checks · ${esc(rel.version)}</div><div class="box"><table><thead><tr><th>Model</th><th>Status</th><th>Guard tests</th><th>People</th></tr></thead><tbody>${Object.entries(rel.works_on).map(([m, w]) => `<tr><td><b>${esc(m)}</b></td><td>${!w.tested ? '<span class="tag">Not run</span>' : w.failed.length ? '<span class="tag fail">Sick · held</span>' : '<span class="tag ok">Pass</span>'}</td><td>${w.tested ? `${w.pass} / ${w.total}${w.failed.length ? ` · fails ${w.failed.map(esc).join(', ')}` : ''}` : '–'}</td><td>${aud[m] ?? '–'}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
    <div id="err"></div>
    ${d.blanks.length ? `<div><div class="lbl">Visible blanks</div><div class="box"><table><tbody>${d.blanks.map(b => `<tr><td class="mono">${esc(b.section)}</td><td>Not defined yet: ${esc(b.what)}</td><td class="dim">${esc(b.ask ?? '')}</td></tr>`).join('')}</tbody></table></div><div class="small dim">Fill a blank by editing the section in ${esc(state.store)}, then release.</div></div>` : ''}
    <div><div class="lbl">Check-up</div>${d.checkup.map(f => `<div class="small"><span class="dot ${f.level === 'block' ? 'fail' : f.level === 'warn' ? 'warn' : 'ok'}"></span> ${esc(f.message)}</div>`).join('')}</div>
    <div><div class="lbl">Guard tests</div><div class="box"><table><tbody>${d.tests.map(t => `<tr><td class="mono">${esc(t.id)}</td><td>${esc(t.question)}</td><td class="small dim">${t.added_from ? 'from ' + esc(t.added_from) : t.seeded ? 'seeded' : ''}</td></tr>`).join('')}</tbody></table></div></div>
    <div><div class="lbl">Version history</div><div class="box"><table><thead><tr><th>Version</th><th>Change</th><th>Signed by</th><th>Signature</th></tr></thead><tbody>${d.releases.map(r => `<tr><td class="mono"><b>${esc(r.version)}</b></td><td>${esc(r.changelog)}</td><td>${esc(r.signed_by)} <span class="dim">${ago(r.signed_at)}</span></td><td>${r.verified.ok ? '<span class="tag ok">Valid</span>' : `<span class="tag fail">${esc(r.verified.reason)}</span>`}</td></tr>`).join('') || '<tr><td colspan="4" class="dim">Not released yet.</td></tr>'}</tbody></table></div></div>
  </div>`;
  $('#rel').onclick = async () => {
    const version = prompt('Version to release', bump(rel?.version ?? d.meta.version, !!rel)); if (!version) return;
    $('#rel').disabled = true; $('#rel').textContent = 'Testing on every model…';
    try { const r = await api('/release', { skill: name, version }); toast(`<b>${esc(name)} ${esc(r.record.version)} signed and released.</b>`); await refresh(); skill(name); }
    catch (e) { $('#rel').disabled = false; $('#rel').textContent = 'Release next version'; $('#err').innerHTML = `<div class="err">${esc(e.message)}${e.findings ? '<br>' + e.findings.filter(f => f.level === 'block').map(f => esc(f.message)).join('<br>') : ''}</div>`; }
  };
}
const bump = (v, released) => { if (!released) return v; const [a, b, c] = v.split('.').map(Number); return `${a}.${b}.${c + 1}`; };

// ---------- Releases ----------
async function releases() {
  const all = [];
  for (const s of state.skills) if (s.released) { const d = await api(`/skills/${s.name}`); d.releases.forEach(r => all.push(r)); }
  all.sort((a, b) => b.signed_at.localeCompare(a.signed_at));
  $('#main').innerHTML = `<div class="top"><div><h1>Releases</h1><div class="sub">Every release is signed. Assistants only accept signed versions.</div></div></div><div class="pad"><div class="box"><table><thead><tr><th>Skill</th><th>Version</th><th>Change</th><th>Works on</th><th>Signed</th></tr></thead><tbody>${all.map(r => `<tr><td class="mono">${esc(r.skill)}</td><td class="mono"><b>${esc(r.version)}</b></td><td>${esc(r.changelog)}</td><td>${worksOn(r.works_on)}</td><td>${esc(r.signed_by)} <span class="dim">${ago(r.signed_at)}</span> ${r.verified.ok ? '<span class="tag ok">✓</span>' : '<span class="tag fail">!</span>'}</td></tr>`).join('') || '<tr><td colspan="5" class="dim">No releases yet.</td></tr>'}</tbody></table></div></div>`;
}

// ---------- Settings ----------
function settings() {
  const payload = { releases: state.releases, receipts: null, installs: Object.values(state.audience || {}).reduce((a, b) => a + b, 0) || null, skills: state.skills.length, source: 'direct', rung: state.rung };
  $('#main').innerHTML = `<div class="top"><div><h1>Settings and privacy</h1><div class="sub">Rung ${state.rung} · store: ${esc(state.store)}</div></div></div><div class="pad">
    <div><div class="lbl">Data boundary</div><div class="box">
      <div class="setting"><div><b>Scrub names and customer data before filing corrections</b><div class="small muted">Required on every rung. Runs before anything is written.</div></div><span class="tag">Required</span></div>
      <div class="setting"><div><b>Signed releases only</b><div class="small muted">Assistants are served the newest signed release that passed its guard tests on their model.</div></div><span class="tag">Required</span></div>
      <div class="setting"><div><b>Send anonymous monthly count to skillmonster.ai</b><div class="small muted">Off by default. When on, sends only the counts below once a month. No skill names, prompts or user IDs.</div></div><button class="switch" role="switch" aria-checked="${state.sharing.monthly_count}" data-k="monthly_count" aria-label="Monthly count"></button></div>
      <div class="u8"><div class="small muted"><b>Exact payload if enabled:</b></div><pre class="json">${esc(JSON.stringify(payload, null, 2))}</pre></div>
    </div></div>
    <div><div class="lbl">Sharing</div><div class="box"><div class="setting"><div><b>Offer "set up your own" after a receipt</b><div class="small muted">One line in the reporter's assistant, once. Nothing is sent.</div></div><button class="switch" role="switch" aria-checked="${state.sharing.share_invitations}" data-k="share_invitations" aria-label="Share invitations"></button></div></div></div>
    <div><div class="lbl">Models (your keys, read from environment variables)</div><div class="box"><table><tbody>${state.models.map(m => `<tr><td><b>${esc(m.name)}</b></td><td class="mono">${esc(m.provider)} · ${esc(m.model)}</td><td>${m.key_set ? '<span class="tag ok">Key set</span>' : '<span class="tag warn">No key: tests skipped</span>'}</td></tr>`).join('')}</tbody></table></div><div class="small dim">Change models in skill-monster.yaml. Keys never go in the file.</div></div>
  </div>`;
  document.querySelectorAll('.switch').forEach(b => b.onclick = async () => {
    const v = b.getAttribute('aria-checked') !== 'true';
    const r = await api('/settings', { sharing: { [b.dataset.k]: v } });
    state.sharing = r.sharing; b.setAttribute('aria-checked', String(v)); refresh();
  });
}

async function route() {
  const [, view, arg] = (location.hash || '#/inbox').split('/');
  document.querySelectorAll('nav a').forEach(a => a.classList.toggle('on', a.dataset.k === (view === 'review' ? 'inbox' : view === 'skill' ? 'skills' : view)));
  try {
    if (!state) await refresh();
    if (view === 'review') await review(arg);
    else if (view === 'skills') skills();
    else if (view === 'skill') await skill(arg);
    else if (view === 'releases') await releases();
    else if (view === 'settings') settings();
    else await inbox(arg);
  } catch (e) { $('#main').innerHTML = `<div class="pad"><div class="err">${esc(e.message)}</div></div>`; }
  $('#main').focus();
}
addEventListener('hashchange', route);
route();
