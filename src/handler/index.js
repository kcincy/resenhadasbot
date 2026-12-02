const { readdirSync } = require('node:fs');
const { join } = require('node:path');

function filesIn(directory) {
    return readdirSync(directory, { recursive: true, withFileTypes: true })
        .filter((file) => file.isFile() && file.name.endsWith('.js'))
        .map((file) => join(file.parentPath, file.name));
}

module.exports = (client) => {
    for (const visibility of ['public', 'private']) {
        for (const file of filesIn(join(__dirname, '..', 'commands', visibility))) {
            const command = require(file);
            if (typeof command.name !== 'string' || !command.name.trim()
                || typeof command.description !== 'string' || !command.description.trim()
                || typeof command.run !== 'function') {
                throw new Error(`Comando inválido: ${file}. Exporte name, description e run.`);
            }
            if (client.slashCommands.has(command.name)) {
                throw new Error(`Comando duplicado: ${command.name}`);
            }
            client.slashCommands.set(command.name, { ...command, private: visibility === 'private' });
        }
    }

    for (const file of filesIn(join(__dirname, '..', 'events'))) {
        const event = require(file);
        if (typeof event.name !== 'string' || !event.name.trim() || typeof event.run !== 'function') {
            throw new Error(`Evento inválido: ${file}. Exporte name e run.`);
        }

        const listener = async (...args) => {
            try {
                await event.run(client, ...args);
            } catch (error) {
                console.error(`Erro no evento ${event.name}:`, error);
            }
        };
        if (event.once) client.once(event.name, listener);
        else client.on(event.name, listener);
    }
};
