const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { test } = require('node:test');
const load = require('../handler');
const registerCommands = require('../handler/registerCommands');
const interactions = require('../events/interactionCreate');
const { guildId } = require('../config');

function createClient() {
    const client = new EventEmitter();
    client.slashCommands = new Map();
    client.ws = { ping: 42 };
    load(client);
    return client;
}

test('classifica os exemplos pela pasta e registra somente dados da API', async (t) => {
    const client = createClient();
    assert.deepEqual([...client.slashCommands.keys()].sort(), ['ping', 'ranking']);
    assert.equal(client.slashCommands.get('ping').private, false);
    assert.equal(client.slashCommands.get('ranking').private, false);

    t.mock.method(console, 'log', () => {});
    const set = t.mock.fn(async () => {});
    await registerCommands(client, { id: guildId, name: 'Teste', commands: { set } });
    const [commands] = set.mock.calls[0].arguments;
    assert.equal(commands.length, 2);
    assert.equal(commands.find((command) => command.name === 'ranking').options, undefined);
    for (const command of commands) {
        assert.equal(Object.hasOwn(command, 'private'), false);
        assert.equal(Object.hasOwn(command, 'run'), false);
    }
});

test('não registra comandos em outros servidores', async (t) => {
    const set = t.mock.fn(async () => {});
    await registerCommands(createClient(), { id: 'outro', commands: { set } });
    assert.equal(set.mock.calls.length, 0);
});

test('o comando público funciona sem cargo configurado', async (t) => {
    const reply = t.mock.fn(async () => {});
    await interactions.run(createClient(), { commandName: 'ping', isChatInputCommand: () => true, reply });
    assert.equal(reply.mock.calls[0].arguments[0], 'Pong! Latência do gateway: 42 ms.');
});

const roleId = '123456789012345678';
for (const [name, configuredRole, inGuild, roles, allowed] of [
    ['autoriza quem possui o cargo no cache', roleId, true, { cache: new Map([[roleId, {}]]) }, true],
    ['autoriza quem possui o cargo no membro da API', roleId, true, [roleId], true],
    ['bloqueia outro cargo', roleId, true, ['987654321098765432'], false],
    ['bloqueia quando não há cargo configurado', undefined, true, [roleId], false],
    ['bloqueia cargo configurado em branco', '   ', true, [roleId], false],
    ['bloqueia mensagens privadas', roleId, false, [roleId], false],
    ['bloqueia quando o membro não está disponível', roleId, true, undefined, false],
]) {
    test(`o comando privado ${name}`, async (t) => {
        const previous = process.env.PRIVATE_ROLE_ID;
        t.after(() => {
            if (previous === undefined) delete process.env.PRIVATE_ROLE_ID;
            else process.env.PRIVATE_ROLE_ID = previous;
        });
        if (configuredRole === undefined) delete process.env.PRIVATE_ROLE_ID;
        else process.env.PRIVATE_ROLE_ID = configuredRole;

        const client = createClient();
        const run = t.mock.fn(async () => {});
        client.slashCommands.set('restrito', { private: true, run });
        const reply = t.mock.fn(async () => {});
        await interactions.run(client, {
            commandName: 'restrito',
            isChatInputCommand: () => true,
            inGuild: () => inGuild,
            member: roles === undefined ? null : { roles },
            reply,
        });

        assert.equal(run.mock.calls.length, allowed ? 1 : 0);
        assert.equal(reply.mock.calls.length, allowed ? 0 : 1);
        if (!allowed) {
            assert.deepEqual(reply.mock.calls[0].arguments[0].flags, ['Ephemeral']);
        }
    });
}

