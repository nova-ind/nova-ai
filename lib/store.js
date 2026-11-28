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
      scenes: Array.isArray(item.scenes) ? item.scenes : [],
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
