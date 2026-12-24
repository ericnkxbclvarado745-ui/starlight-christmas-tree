// Netlify Functions v2 + Netlify Blobs backend for Starlight Christmas Tree 3D (?s=xxxx sharing)
import { getStore } from '@netlify/blobs';
import crypto from 'node:crypto';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Type': 'application/json; charset=utf-8'
};

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, ...extraHeaders }
  });
}

function makeShareId() {
  return crypto.randomBytes(6).toString('base64url').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toLowerCase();
}

export default async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS });
  }

  const store = getStore({ name: 'starlight-shares', consistency: 'strong' });

  if (req.method === 'GET') {
    const url = new URL(req.url);
    const id = (url.searchParams.get('id') || '').trim();
    if (!/^[a-zA-Z0-9_-]{4,24}$/.test(id)) {
      return json({ error: '无效的分享编号' }, 400);
    }
    const raw = await store.get(id, { type: 'text' });
    if (!raw) {
      return json({ error: '该专属分享链接不存在或已失效' }, 404);
    }
    return new Response(raw, {
      status: 200,
      headers: {
        ...CORS,
        'Cache-Control': 'public, max-age=31536000, immutable'
      }
    });
  }

  if (req.method === 'POST') {
    let bodyText = '';
    try {
      bodyText = await req.text();
    } catch {
      return json({ error: '无法读取上传内容' }, 400);
    }
    if (bodyText.length > 5_200_000) {
      return json({ error: '上传总大小超过限制（最大 5MB）' }, 413);
    }

    let payload;
    try {
      payload = JSON.parse(bodyText);
    } catch {
      return json({ error: 'JSON 格式错误' }, 400);
    }

    if (!payload || !Array.isArray(payload.photos) || payload.photos.length === 0 || payload.photos.length > 24) {
      return json({ error: '照片数量需在 1~24 张之间' }, 400);
    }

    const sanitizedPhotos = payload.photos.map((p, idx) => {
      if (p.isPreset && typeof p.presetIndex === 'number' && p.presetIndex >= 0 && p.presetIndex < 12) {
        return {
          isPreset: true,
          presetIndex: p.presetIndex,
          name: String(p.name || '').slice(0, 32),
          poem: String(p.poem || '').slice(0, 64),
          ambient: /^#[0-9a-fA-F]{6}$/.test(p.ambient || '') ? p.ambient : '#ffd166'
        };
      }
      const dataUrl = typeof p.dataUrl === 'string' && /^data:image\/(jpeg|jpg|png|webp);base64,/.test(p.dataUrl)
        ? p.dataUrl
        : '';
      if (!dataUrl || dataUrl.length > 420_000) return null;
      return {
        isPreset: false,
        id: `shared-${idx}`,
        name: String(p.name || `珍藏回忆 ${idx + 1}`).slice(0, 32),
        poem: String(p.poem || '').slice(0, 64),
        ambient: /^#[0-9a-fA-F]{6}$/.test(p.ambient || '') ? p.ambient : '#ffd166',
        dataUrl
      };
    }).filter(Boolean);

    if (!sanitizedPhotos.length) {
      return json({ error: '没有可保存的有效图片' }, 400);
    }

    const s = payload.settings || {};
    const record = {
      v: 1,
      createdAt: Date.now(),
      settings: {
        line1: String(s.line1 || 'MERRY').slice(0, 24),
        line2: String(s.line2 || 'CHRISTMAS').slice(0, 28),
        font: ['serif', 'calligraphy', 'script', 'modern'].includes(s.font) ? s.font : 'serif',
        titleColor: /^#[0-9a-fA-F]{6}$/.test(s.titleColor || '') ? s.titleColor : '#f8df9b',
        titleScale: Math.max(0.65, Math.min(1.45, Number(s.titleScale) || 1)),
        theme: ['gold', 'aurora', 'rose'].includes(s.theme) ? s.theme : 'gold',
        bloom: Math.max(0.1, Math.min(1.25, Number(s.bloom) || 0.42)),
        particleScale: Math.max(0.6, Math.min(1.6, Number(s.particleScale) || 1)),
        snow: Math.max(0, Math.min(1, Number(s.snow) || 0.85)),
        rotSpeed: Math.max(0, Math.min(1.2, Number(s.rotSpeed) || 0.24))
      },
      photos: sanitizedPhotos
    };

    const id = makeShareId();
    await store.set(id, JSON.stringify(record));
    return json({ ok: true, id, count: sanitizedPhotos.length }, 201);
  }

  return json({ error: 'Method Not Allowed' }, 405);
};

export const config = {
  path: '/api/share'
};
