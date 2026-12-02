import zlib from 'node:zlib';
import { grid } from '../cli/ui.js';
import { FLAG_SHORTCUT } from './app.js';

/**
 * The Slack app manifest your org registers itself (api.slack.com/apps → Create from manifest).
 * Socket Mode, three bot scopes, no public URL. It is your app, in your workspace, not ours.
 */
export function slackManifest(org = 'your company') {
  return {
    display_information: {
      name: 'Skill Monster',
      description: 'Wrong answers have a natural predator.',
      background_color: '#16140f',
      long_description:
        `Flag a wrong AI answer from any message, and get a receipt when the fix is live. Curators get the Monday digest and approve fixes right here. ` +
        `This app is registered and run by ${org} on its own server, with its own tokens. It talks only to Slack and sends nothing to Skill Monster.`,
    },
    features: {
      app_home: { home_tab_enabled: false, messages_tab_enabled: true, messages_tab_read_only_enabled: true },
      bot_user: { display_name: 'Skill Monster', always_online: false },
      shortcuts: [{ name: 'Flag a wrong answer', type: 'message', callback_id: FLAG_SHORTCUT, description: "Send a fix to the skill's curator. Names and secrets removed first." }],
      slash_commands: [{ command: '/skill-monster', description: 'Flag a wrong answer, see the digest, or post a release note', usage_hint: 'flag | digest | note <skill> | help', should_escape: false }],
    },
    oauth_config: { scopes: { bot: ['chat:write', 'commands'] } },
    settings: { interactivity: { is_enabled: true }, org_deploy_enabled: false, socket_mode_enabled: true, token_rotation_enabled: false },
  };
}

/** The pixel monster as a 512×512 PNG, for the app icon. Built here, so there's no image to download. */
export function monsterIcon(size = 512): Buffer {
  const g = grid('hungry');
  const scale = Math.floor((size * 0.8) / 12), pad = Math.floor((size - scale * 12) / 2);
  const ink = [0x16, 0x14, 0x0f], monster = [0xc6, 0xf4, 0x32];
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const gx = Math.floor((x - pad) / scale), gy = Math.floor((y - pad) / scale);
      const on = gx >= 0 && gy >= 0 && gx < 12 && gy < 12 && g[gy][gx] === 1;
      const px = on ? monster : ink;
      const o = y * (size * 3 + 1) + 1 + x * 3;
      raw[o] = px[0]; raw[o + 1] = px[1]; raw[o + 2] = px[2];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

function chunk(type: string, data: Buffer) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
  return Buffer.concat([len, td, crc]);
}

let table: number[] | undefined;
function crc32(b: Buffer) {
  table ??= Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  let c = 0xffffffff;
  for (const x of b) c = table[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
