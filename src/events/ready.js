const registerCommands = require('../handler/registerCommands');
const { botName, guildId } = require('../config');

module.exports = {
    name: 'clientReady',
    once: true,
    async run(client) {
        console.log(`Online como ${client.user.tag} (${client.user.id}).`);

        const targetGuild = client.guilds.cache.get(guildId);
        if (targetGuild) client.voiceTracker.sync(targetGuild.voiceStates.cache.values());
        else console.warn(`Adicione o ${botName} ao servidor ${guildId}.`);

        if (client.user.username !== botName) {
            try {
                await client.user.setUsername(botName);
            } catch (error) {
                console.error('Não foi possível atualizar o nome do bot:', error.message);
            }
        }

        try {
            const commands = await client.application.commands.fetch();
            for (const command of commands.values()) {
                if (['adiciona', 'privado'].includes(command.name)) await command.delete();
            }
        } catch (error) {
            console.error('Não foi possível remover os comandos globais antigos:', error.message);
        }

        for (const guild of client.guilds.cache.values()) {
            try {
                await registerCommands(client, guild);
            } catch (error) {
                console.error(`Não foi possível registrar os comandos em ${guild.id}:`, error.message);
            }
        }
    },
};
