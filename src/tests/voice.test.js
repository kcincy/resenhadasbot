const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { mkdtempSync, unlinkSync, rmdirSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');
const VoiceTracker = require('../services/voiceTracker');
const voiceEvent = require('../events/voiceStateUpdate');
const rankingCommand = require('../commands/public/ranking');
const ready = require('../events/ready');
const guildAvailable = require('../events/guildAvailable');
const load = require('../handler');
const { botName, guildId, notificationChannelId, notificationMessage, gifs } = require('../config');

function trackerFor(t) {
    const tracker = new VoiceTracker(':memory:');
    t.after(() => tracker.database.close());
    return tracker;
}

function state(id, channelId, bot = false, guild = { id: guildId }) {
    return { id, channelId, member: { user: { bot } }, guild };
}

test('soma sessões em canais diferentes sem reiniciar o tempo ao trocar ou silenciar', (t) => {
    const tracker = trackerFor(t);
    assert.equal(tracker.update(state('1', null), state('1', 'a'), 1000), true);
    assert.equal(tracker.update(state('1', 'a'), state('1', 'b'), 2000), false);
    assert.equal(tracker.update(state('1', 'b'), state('1', 'b'), 3000), false);
    assert.deepEqual(tracker.ranking(4000), [{ userId: '1', totalMs: 3000 }]);
    tracker.checkpoint(4000);
    assert.deepEqual(tracker.ranking(5000), [{ userId: '1', totalMs: 4000 }]);
    tracker.update(state('1', 'b'), state('1', null), 6000);
    assert.deepEqual(tracker.ranking(10000), [{ userId: '1', totalMs: 5000 }]);
    assert.equal(tracker.update(state('1', null), state('1', 'c'), 10000), true);
    tracker.update(state('1', 'c'), state('1', null), 12000);
    assert.deepEqual(tracker.ranking(20000), [{ userId: '1', totalMs: 7000 }]);
});

test('avisa apenas na transição de servidor vazio para ocupado e ignora bots no ranking', (t) => {
    const tracker = trackerFor(t);
    assert.equal(tracker.update(state('1', null), state('1', 'a'), 0), true);
    assert.equal(tracker.update(state('2', null), state('2', 'b'), 1000), false);
    tracker.update(state('1', 'a'), state('1', null), 2000);
    assert.equal(tracker.update(state('3', null), state('3', 'c'), 3000), false);
    tracker.update(state('2', 'b'), state('2', null), 4000);
    tracker.update(state('3', 'c'), state('3', null), 5000);
    assert.equal(tracker.update(state('bot', null, true), state('bot', 'a', true), 6000), false);
    assert.equal(tracker.update(state('4', null), state('4', 'b'), 7000), false);
    assert.equal(tracker.ranking(8000).some(({ userId }) => userId === 'bot'), false);
    tracker.update(state('bot', 'a', true), state('bot', null, true), 8000);
    tracker.update(state('4', 'b'), state('4', null), 9000);
    assert.equal(tracker.update(state('5', null), state('5', 'c'), 10000), true);
});

test('sincroniza quem já está em call sem contar o tempo anterior ou disparar aviso', (t) => {
    const tracker = trackerFor(t);
    tracker.sync([state('1', 'a'), state('bot', 'b', true), state('fora', null)], 1000);
    assert.equal(tracker.update(state('2', null), state('2', 'c'), 2000), false);
    assert.deepEqual(tracker.ranking(4000), [
        { userId: '1', totalMs: 3000 },
        { userId: '2', totalMs: 2000 },
    ]);
});

test('preserva horas salvas entre reinícios sem contar o tempo com o bot desligado', (t) => {
    const directory = mkdtempSync(join(tmpdir(), 'resenhadas-'));
    const filename = join(directory, 'voice.sqlite');
    const first = new VoiceTracker(filename);
    first.update(state('1', null), state('1', 'a'), 1000);
    first.checkpoint(4000);
    first.database.close();

    const second = new VoiceTracker(filename);
    t.after(() => {
        second.database.close();
        unlinkSync(filename);
        rmdirSync(directory);
    });
    second.sync([state('1', 'a')], 20000);
    assert.deepEqual(second.ranking(21000), [{ userId: '1', totalMs: 4000 }]);
});

test('uma falha ao gravar preserva o total em memória sem continuar contando após a saída', (t) => {
    const tracker = trackerFor(t);
    tracker.update(state('1', null), state('1', 'a'), 1000);
    const statement = tracker.saveTime;
    tracker.saveTime = { run() { throw new Error('disco indisponível'); } };
    assert.throws(() => tracker.update(state('1', 'a'), state('1', null), 2000), /disco indisponível/);
    assert.equal(tracker.active.has('1'), false);
    assert.equal(tracker.connected.size, 0);
    tracker.saveTime = statement;
    tracker.checkpoint(3000);
    assert.deepEqual(tracker.ranking(4000), [{ userId: '1', totalMs: 1000 }]);
    assert.equal(tracker.database.prepare('SELECT total_ms FROM voice_time WHERE user_id = ?').get('1').total_ms, 1000);
});

test('o encerramento normal salva a sessão em andamento', (t) => {
    const directory = mkdtempSync(join(tmpdir(), 'resenhadas-close-'));
    const filename = join(directory, 'voice.sqlite');
    const first = new VoiceTracker(filename);
    t.mock.method(Date, 'now', () => 5000);
    first.update(state('1', null), state('1', 'a'), 1000);
    first.close();
    const second = new VoiceTracker(filename);
    t.after(() => {
        second.database.close();
        unlinkSync(filename);
        rmdirSync(directory);
    });
    assert.deepEqual(second.ranking(), [{ userId: '1', totalMs: 4000 }]);
});

test('o evento sorteia cada um dos três GIFs e envia a mensagem no canal configurado', async (t) => {
    const tracker = trackerFor(t);
    const send = t.mock.fn(async () => {});
    const fetch = t.mock.fn(async () => ({ isTextBased: () => true, send }));
    const guild = { id: guildId, channels: { fetch } };
    const random = t.mock.method(Math, 'random', () => 0);
    assert.equal(notificationChannelId, '1575540601170960444');
    assert.equal(gifs.length, 3);
    for (let index = 0; index < gifs.length; index++) {
        random.mock.mockImplementation(() => (index + 0.5) / gifs.length);
        const voiceChannelId = `call-${index}`;
        await voiceEvent.run({ voiceTracker: tracker }, state('1', null, false, guild), state('1', voiceChannelId, false, guild));
        const payload = send.mock.calls[index].arguments[0];
        assert.equal(payload.content, notificationMessage);
        assert.equal(payload.embeds[0].image.url, gifs[index]);
        assert.deepEqual(payload.allowedMentions, { parse: [] });
        await voiceEvent.run({ voiceTracker: tracker }, state('1', voiceChannelId, false, guild), state('1', null, false, guild));
    }
    assert.equal(send.mock.calls.length, 3);
    assert.equal(fetch.mock.calls.every((call) => call.arguments[0] === notificationChannelId), true);
});

test('entradas no mesmo instante não duplicam o aviso pelo handler da base', async (t) => {
    const send = t.mock.fn(async () => {});
    const guild = { id: guildId, channels: { fetch: async () => ({ isTextBased: () => true, send }) } };
    const client = new EventEmitter();
    client.slashCommands = new Map();
    client.voiceTracker = trackerFor(t);
    load(client);
    client.emit('voiceStateUpdate', state('1', null, false, guild), state('1', 'a', false, guild));
    client.emit('voiceStateUpdate', state('2', null, false, guild), state('2', 'b', false, guild));
    await new Promise(setImmediate);
    assert.equal(send.mock.calls.length, 1);
    assert.equal(client.voiceTracker.active.size, 2);
});

test('ignora outros servidores e mantém a contagem mesmo quando o canal de aviso falha', async (t) => {
    const tracker = trackerFor(t);
    await voiceEvent.run({ voiceTracker: tracker }, state('1', null), state('1', 'a', false, { id: 'outro' }));
    assert.equal(tracker.active.size, 0);
    const guild = { id: guildId, channels: { fetch: async () => null } };
    await assert.rejects(voiceEvent.run({ voiceTracker: tracker }, state('1', null), state('1', 'a', false, guild)), /inválido/);
    assert.equal(tracker.active.size, 1);
    await voiceEvent.run({ voiceTracker: tracker }, state('2', null), state('2', 'b', false, guild));
    assert.equal(tracker.active.size, 2);
});

test('o ready sincroniza antes de aguardar APIs e ajusta o nome do bot', async (t) => {
    const tracker = trackerFor(t);
    const guild = { id: guildId, voiceStates: { cache: new Map([['1', state('1', 'a')]]) }, commands: { set: async () => {} } };
    const setUsername = t.mock.fn(async (name) => {
        assert.equal(tracker.connected.has('1'), true);
        assert.equal(name, botName);
    });
    const removeAdiciona = t.mock.fn(async () => {});
    const removePrivado = t.mock.fn(async () => {});
    const preserveOther = t.mock.fn(async () => {});
    const globalCommands = new Map([
        ['1', { name: 'adiciona', delete: removeAdiciona }],
        ['2', { name: 'privado', delete: removePrivado }],
        ['3', { name: 'outro', delete: preserveOther }],
    ]);
    t.mock.method(console, 'log', () => {});
    await ready.run({
        user: { tag: 'Teste', id: 'bot', username: 'Anterior', setUsername },
        guilds: { cache: new Map([[guildId, guild]]) },
        slashCommands: new Map(),
        voiceTracker: tracker,
        application: { commands: { fetch: async () => globalCommands } },
    });
    assert.equal(setUsername.mock.calls.length, 1);
    assert.equal(removeAdiciona.mock.calls.length, 1);
    assert.equal(removePrivado.mock.calls.length, 1);
    assert.equal(preserveOther.mock.calls.length, 0);
    guildAvailable.run({ voiceTracker: tracker }, { ...guild, voiceStates: { cache: new Map() } });
    assert.equal(tracker.connected.size, 0);
});

test('o ranking mostra todos os membros sem opções, horas acima de 24h e não dispara menções', async (t) => {
    const reply = t.mock.fn(async () => {});
    const ranking = Array.from({ length: 11 }, (_, index) => ({ userId: String(index), totalMs: (30 - index) * 3_600_000 + 5 * 60_000 }));
    const client = { voiceTracker: { ranking: () => ranking } };
    const interaction = { guildId, reply };
    assert.equal(rankingCommand.options, undefined);
    await rankingCommand.run(client, interaction);
    const first = reply.mock.calls[0].arguments[0];
    assert.equal(first.embeds[0].description.split('\n').length, 11);
    assert.match(first.embeds[0].description, /30h 5min/);
    assert.match(first.embeds[0].footer.text, /11 membro/);
    assert.match(first.embeds[0].description, /\*\*11\.\*\*/);
    assert.deepEqual(first.allowedMentions, { parse: [] });
    client.voiceTracker.ranking = () => [];
    await rankingCommand.run(client, interaction);
    assert.match(reply.mock.calls[1].arguments[0], /Ainda não há horas/);
    await rankingCommand.run({}, { guildId: 'outro', reply });
    assert.deepEqual(reply.mock.calls[2].arguments[0].flags, ['Ephemeral']);
});

test('um ranking maior que o limite do embed é enviado completo em arquivo', async (t) => {
    const ranking = Array.from({ length: 150 }, (_, index) => ({ userId: String(100000000000000000n + BigInt(index)), totalMs: 3_600_000 }));
    const reply = t.mock.fn(async () => {});
    await rankingCommand.run({ voiceTracker: { ranking: () => ranking } }, { guildId, reply });
    const payload = reply.mock.calls[0].arguments[0];
    assert.equal(payload.embeds, undefined);
    assert.equal(payload.files[0].name, 'ranking.txt');
    const text = payload.files[0].attachment.toString('utf8');
    assert.equal(text.split('\n').length, 150);
    assert.match(text, /\*\*150\.\*\*/);
});
