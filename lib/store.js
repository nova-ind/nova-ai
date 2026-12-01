/* -------------------- Storage layer: MongoDB (ya local file) --------------------
 * MongoDB URI set hai (Render) → MongoDB use hoga. Nahi hai → local JSON file
 * fallback (app kabhi band nahi hoti). Dono ka API same hai.
 */
import path from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { MongoClient } from './mongo.js';

function nowIso() {
  return new Date().toISOString();
}

class MongoStore {
  constructor(client) {
    this.kind = 'mongodb';
    this.client = client;
    this.error = '';
  }

  async ping() {
    await this.client.ping();
    return true;
  }

  async status() {
    try {
      await this.client.ping();
      return { kind: this.kind, ok: true, database: this.client.dbName, error: '' };
    } catch (error) {
      return { kind: this.kind, ok: false, database: this.client.dbName, error: String(error.message || error) };
    }
  }

  async upsertUser(user) {
    const now = nowIso();
    const found = (await this.client.find('users', { googleId: user.googleId }, { limit: 1 }))[0] || null;
    const doc = {
      googleId: String(user.googleId),
      email: String(user.email || ''),
      name: String(user.name || ''),
      picture: String(user.picture || ''),
      settings: user.settings || found?.settings || {},
      createdAt: found?.createdAt || now,
      updatedAt: now,
      lastLoginAt: now,
    };
    await this.client.updateOne(
      'users',
      { googleId: doc.googleId },
      { $set: doc },
      { upsert: true },
    );
    return doc;
  }

  async getUser(googleId) {
    const found = (await this.client.find('users', { googleId: String(googleId) }, { limit: 1 }))[0] || null;
    return found;
  }

  async listChats(userId, limit = 200) {
    return this.client.find('chats', { userId: String(userId) }, {
      sort: { updatedAt: -1 },
      limit,
    });
  }

  async saveChat(userId, chat) {
    const doc = {
      id: String(chat.id),
      userId: String(userId),
      title: String(chat.title || ''),
      createdAt: Number(chat.createdAt || Date.now()),
      updatedAt: Number(chat.updatedAt || Date.now()),
      messages: Array.isArray(chat.messages) ? chat.messages : [],
      deleted: Boolean(chat.deleted),
    };
    await this.client.updateOne(
      'chats',
      { id: doc.id, userId: doc.userId },
      { $set: doc },
      { upsert: true },
    );
    return doc;
  }

  async deleteChat(userId, chatId) {
    await this.client.updateOne(
      'chats',
      { id: String(chatId), userId: String(userId) },
      { $set: { deleted: true, updatedAt: Date.now() } },
      { upsert: true },
    );
  }

  async listMedia(userId, limit = 300) {
    return this.client.find('media', { userId: String(userId) }, {
      sort: { updatedAt: -1 },
      limit,
    });
  }

  async saveMedia(userId, item) {
    const doc = {
      id: String(item.id),
      userId: String(userId),
      prompt: String(item.prompt || ''),
      type: String(item.type || 'story'),
      provider: String(item.provider || ''),
      imageProvider: String(item.imageProvider || ''),
      videoProvider: String(item.videoProvider || ''),
      status: String(item.status || ''),
      step: String(item.step || ''),
      output: item.output ? String(item.output) : null,
      outputUrl: item.outputUrl ? String(item.outputUrl) : null,
      duration: Number(item.duration || 0),
      durationSeconds: Number(item.durationSeconds || item.duration || 0),
      studio: Boolean(item.studio),
      ratio: String(item.ratio || '16:9'),
      mood: String(item.mood || 'auto'),
      songGenre: String(item.songGenre || 'auto'),
      regionFeel: String(item.regionFeel || 'auto'),
      sceneCount: Number(item.sceneCount || (Array.isArray(item.scenes) ? item.scenes.length : 0)),
      scenes: Array.isArray(item.scenes) ? item.scenes : [],
      visualBeats: Array.isArray(item.visualBeats) ? item.visualBeats : [],
      trackList: Array.isArray(item.trackList) ? item.trackList : [],
      imagePrompts: Array.isArray(item.imagePrompts) ? item.imagePrompts : [],
      fx: Array.isArray(item.fx) ? item.fx : [],
      transitions: Array.isArray(item.transitions) ? item.transitions : [],
      visualizers: Array.isArray(item.visualizers) ? item.visualizers : [],
      audioFx: Array.isArray(item.audioFx) ? item.audioFx : [],
      preview: item.preview ? String(item.preview) : null,
      createdAt: Number(item.createdAt || Date.now()),
      updatedAt: Number(item.updatedAt || Date.now()),
      deleted: Boolean(item.deleted),
    };
    await this.client.updateOne(
      'media',
      { id: doc.id, userId: doc.userId },
      { $set: doc },
      { upsert: true },
    );
    return doc;
  }

  async deleteMedia(userId, mediaId) {
    await this.client.updateOne(
      'media',
      { id: String(mediaId), userId: String(userId) },
      { $set: { deleted: true, updatedAt: Date.now() } },
      { upsert: true },
    );
    await this.deleteMediaFiles(userId, mediaId);
  }

  /* -------------------- media files (image/video bytes) -------------------- *
   * MongoDB document limit 16MB hai — isliye bade files 4MB ke chunks me
   * store hote hain + ek manifest document.
   * ---------------------------------------------------------------------- */
  async saveMediaFile(userId, mediaId, kind, index, bytes, mime) {
    const buffer = Buffer.from(bytes || []);
    const chunkSize = 4 * 1024 * 1024;
    let parts = 0;
    for (let offset = 0; offset < buffer.length || parts === 0; offset += chunkSize) {
      const chunk = buffer.subarray(offset, Math.min(offset + chunkSize, buffer.length));
      const doc = {
        id: `${mediaId}:${kind}:${index}:${parts}`,
        userId: String(userId),
        mediaId: String(mediaId),
        kind: String(kind),
        index: Number(index),
        part: parts,
        mime: String(mime || 'application/octet-stream'),
        size: chunk.length,
        bytes: chunk,
        updatedAt: nowIso(),
      };
      await this.client.updateOne('mediaFiles', { id: doc.id, userId: doc.userId }, { $set: doc }, { upsert: true });
      parts += 1;
      if (buffer.length === 0) break;
    }
    const manifest = {
      id: `${mediaId}:${kind}:${index}`,
      userId: String(userId),
      mediaId: String(mediaId),
      kind: String(kind),
      index: Number(index),
      mime: String(mime || 'application/octet-stream'),
      size: buffer.length,
      parts,
      updatedAt: nowIso(),
    };
    await this.client.updateOne('mediaFiles', { id: manifest.id, userId: manifest.userId }, { $set: manifest }, { upsert: true });
    return manifest;
  }

  async getMediaFile(userId, mediaId, kind, index) {
    const manifest = (await this.client.find(
      'mediaFiles',
      { id: `${mediaId}:${kind}:${index}`, userId: String(userId) },
      { limit: 1 },
    ))[0] || null;
    if (!manifest) return null;
    const count = Number(manifest.parts) || 1;
    const chunks = [];
    for (let part = 0; part < count; part += 1) {
      const doc = (await this.client.find(
        'mediaFiles',
        { id: `${mediaId}:${kind}:${index}:${part}`, userId: String(userId) },
        { limit: 1 },
      ))[0] || null;
      if (!doc) return null;
      chunks.push(Buffer.from(String(doc.bytes || ''), 'base64'));
    }
    return { bytes: Buffer.concat(chunks), mime: manifest.mime || 'application/octet-stream' };
  }

  async deleteMediaFiles(userId, mediaId) {
    await this.client.deleteMany('mediaFiles', { userId: String(userId), mediaId: String(mediaId) });
  }

  async close() {
    await this.client.close();
  }
}

class FileStore {
  constructor(workspace) {
    this.kind = 'file';
    this.workspace = workspace;
    this.files = {
      users: path.join(workspace, 'store', 'users.json'),
      chats: path.join(workspace, 'store', 'chats.json'),
      media: path.join(workspace, 'store', 'media.json'),
      mediaFiles: path.join(workspace, 'store', 'media-files.json'),
    };
    this.error = '';
  }

  async read(name) {
    try {
      const raw = await readFile(this.files[name], 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  async write(name, list) {
    await mkdir(path.dirname(this.files[name]), { recursive: true });
    await writeFile(this.files[name], JSON.stringify(list, null, 2), 'utf8');
  }

  async ping() {
    return true;
  }

  async status() {
    return { kind: this.kind, ok: true, database: path.basename(this.workspace), error: '' };
  }

  async upsertUser(user) {
    const list = await this.read('users');
    const now = nowIso();
    const found = list.find((item) => item.googleId === user.googleId);
    const doc = {
      googleId: String(user.googleId),
      email: String(user.email || ''),
      name: String(user.name || ''),
      picture: String(user.picture || ''),
      settings: user.settings || found?.settings || {},
      createdAt: found?.createdAt || now,
      updatedAt: now,
      lastLoginAt: now,
    };
    const index = list.findIndex((item) => item.googleId === doc.googleId);
    if (index >= 0) list[index] = doc;
    else list.push(doc);
    await this.write('users', list);
    return doc;
  }

  async getUser(googleId) {
    const list = await this.read('users');
    return list.find((item) => item.googleId === String(googleId)) || null;
  }

  async listChats(userId) {
    const list = await this.read('chats');
    return list
      .filter((item) => item.userId === String(userId) && !item.deleted)
      .sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
  }

  async saveChat(userId, chat) {
    const list = await this.read('chats');
    const doc = {
      id: String(chat.id),
      userId: String(userId),
      title: String(chat.title || ''),
      createdAt: Number(chat.createdAt || Date.now()),
      updatedAt: Number(chat.updatedAt || Date.now()),
      messages: Array.isArray(chat.messages) ? chat.messages : [],
      deleted: Boolean(chat.deleted),
    };
    const index = list.findIndex((item) => item.id === doc.id && item.userId === doc.userId);
    if (index >= 0) list[index] = doc;
    else list.push(doc);
    await this.write('chats', list);
    return doc;
  }

  async deleteChat(userId, chatId) {
    const list = await this.read('chats');
    const index = list.findIndex((item) => item.id === String(chatId) && item.userId === String(userId));
    if (index >= 0) {
      list[index] = { ...list[index], deleted: true, updatedAt: Date.now() };
      await this.write('chats', list);
    }
  }

  async listMedia(userId) {
    const list = await this.read('media');
    return list
      .filter((item) => item.userId === String(userId) && !item.deleted)
      .sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
  }

  async saveMedia(userId, item) {
    const list = await this.read('media');
    const doc = {
      id: String(item.id),
      userId: String(userId),
      prompt: String(item.prompt || ''),
      type: String(item.type || 'story'),
      provider: String(item.provider || ''),
      imageProvider: String(item.imageProvider || ''),
      videoProvider: String(item.videoProvider || ''),
      status: String(item.status || ''),
      step: String(item.step || ''),
      output: item.output || null,
      outputUrl: item.outputUrl || null,
      duration: Number(item.duration || 0),
      scenes: Array.isArray(item.scenes) ? item.scenes : [],
      preview: item.preview || null,
      createdAt: Number(item.createdAt || Date.now()),
      updatedAt: Number(item.updatedAt || Date.now()),
      deleted: Boolean(item.deleted),
    };
    const index = list.findIndex((item) => item.id === doc.id && item.userId === doc.userId);
    if (index >= 0) list[index] = doc;
    else list.push(doc);
    await this.write('media', list);
    return doc;
  }

  async deleteMedia(userId, mediaId) {
    const list = await this.read('media');
    const index = list.findIndex((item) => item.id === String(mediaId) && item.userId === String(userId));
    if (index >= 0) {
      list[index] = { ...list[index], deleted: true, updatedAt: Date.now() };
      await this.write('media', list);
    }
    await this.deleteMediaFiles(userId, mediaId);
  }

  /* -------------------- media files (image/video bytes) -------------------- */
  async saveMediaFile(userId, mediaId, kind, index, bytes, mime) {
    const buffer = Buffer.from(bytes || []);
    const dir = path.join(this.workspace, 'store', 'files', String(userId), String(mediaId));
    await mkdir(dir, { recursive: true });
    const file = path.join(dir, `${kind}-${index}.bin`);
    await writeFile(file, buffer);
    const list = await this.read('mediaFiles');
    const id = `${mediaId}:${kind}:${index}`;
    const doc = {
      id,
      userId: String(userId),
      mediaId: String(mediaId),
      kind: String(kind),
      index: Number(index),
      mime: String(mime || 'application/octet-stream'),
      size: buffer.length,
      file: path.relative(this.workspace, file).replace(/\\/g, '/'),
      updatedAt: nowIso(),
    };
    const at = list.findIndex((item) => item.id === id && item.userId === doc.userId);
    if (at >= 0) list[at] = doc;
    else list.push(doc);
    await this.write('mediaFiles', list);
    return doc;
  }

  async getMediaFile(userId, mediaId, kind, index) {
    const list = await this.read('mediaFiles');
    const doc = list.find((item) => item.id === `${mediaId}:${kind}:${index}` && item.userId === String(userId));
    if (!doc?.file) return null;
    try {
      const bytes = await readFile(path.join(this.workspace, doc.file));
      return { bytes, mime: doc.mime || 'application/octet-stream' };
    } catch {
      return null;
    }
  }

  async deleteMediaFiles(userId, mediaId) {
    const list = await this.read('mediaFiles');
    const keep = list.filter((item) => !(item.userId === String(userId) && item.mediaId === String(mediaId)));
    if (keep.length !== list.length) await this.write('mediaFiles', keep);
  }

  async close() {}
}

export async function createStore({ workspace, uri, database } = {}) {
  const mongoUri = String(uri || process.env.MONGODB_URI || '').trim();
  if (mongoUri) {
    try {
      const client = new MongoClient(mongoUri, {
        database: String(database || process.env.MONGODB_DB || 'nova'),
      });
      await client.connect();
      await client.ensureIndexes();
      const store = new MongoStore(client);
      console.log(`  MongoDB store  ->  ${store.client.dbName}`);
      return store;
    } catch (error) {
      console.warn(`  MongoDB connect fail — local file storage use hoga: ${String(error.message || error)}`);
    }
  }
  const store = new FileStore(workspace);
  console.log('  MongoDB URI set nahi — local file storage active (chats/media JSON me)');
  return store;
}
