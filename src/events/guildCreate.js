const registerCommands = require('../handler/registerCommands');
const { guildId } = require('../config');

module.exports = {
    name: 'guildCreate',
    async run(client, guild) {
        if (guild.id === guildId) client.voiceTracker.sync(guild.voiceStates.cache.values());
        await registerCommands(client, guild);
    },
};
