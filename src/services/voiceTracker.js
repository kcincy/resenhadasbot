const { DatabaseSync } = require('node:sqlite');

class VoiceTracker {
    constructor(filename) {
        this.database = new DatabaseSync(filename);
        this.database.exec(`
            CREATE TABLE IF NOT EXISTS voice_time (
                user_id TEXT PRIMARY KEY,
                total_ms INTEGER NOT NULL DEFAULT 0
            )
        `);
        this.saveTime = this.database.prepare(`
            INSERT INTO voice_time (user_id, total_ms) VALUES (?, ?)
            ON CONFLICT(user_id) DO UPDATE SET total_ms = excluded.total_ms
        `);
        const rows = this.database.prepare('SELECT user_id, total_ms FROM voice_time').all();
        this.totals = new Map(rows.map((row) => [row.user_id, row.total_ms]));
        this.connected = new Set();
        this.active = new Map();
    }

    sync(states, now = Date.now()) {
        this.connected.clear();
        this.active.clear();
        for (const state of states) {
            if (!state.channelId) continue;
            this.connected.add(state.id);
            if (state.member && !state.member.user.bot) this.active.set(state.id, now);
        }
    }

    update(oldState, newState, now = Date.now()) {
        if (oldState.channelId === newState.channelId) return false;

        const firstJoin = !oldState.channelId && newState.channelId
            && this.connected.size === 0 && newState.member && !newState.member.user.bot;

        if (newState.channelId) {
            this.connected.add(newState.id);
            if (newState.member && !newState.member.user.bot && !this.active.has(newState.id)) {
                this.active.set(newState.id, now);
            }
        } else {
            this.settleMember(newState.id, now);
            this.active.delete(newState.id);
            this.connected.delete(newState.id);
            if (this.totals.has(newState.id)) this.saveTime.run(newState.id, this.totals.get(newState.id));
        }
        return Boolean(firstJoin);
    }

    settleMember(userId, now) {
        const startedAt = this.active.get(userId);
        if (startedAt === undefined) return;
        const elapsed = Math.max(0, now - startedAt);
        this.totals.set(userId, (this.totals.get(userId) ?? 0) + elapsed);
        this.active.set(userId, now);
    }

    checkpoint(now = Date.now()) {
        for (const userId of this.active.keys()) this.settleMember(userId, now);
        for (const [userId, totalMs] of this.totals) this.saveTime.run(userId, totalMs);
    }

    ranking(now = Date.now()) {
        const totals = new Map(this.totals);
        for (const [userId, startedAt] of this.active) {
            totals.set(userId, (totals.get(userId) ?? 0) + Math.max(0, now - startedAt));
        }
        return [...totals].map(([userId, totalMs]) => ({ userId, totalMs }))
            .sort((a, b) => b.totalMs - a.totalMs || a.userId.localeCompare(b.userId));
    }

    close() {
        try {
            this.checkpoint();
        } finally {
            this.database.close();
        }
    }
}

module.exports = VoiceTracker;
