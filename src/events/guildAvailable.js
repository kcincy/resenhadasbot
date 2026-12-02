const { guildId } = require('../config');

module.exports = {
    name: 'guildAvailable',
    run(client, guild) {
        if (guild.id === guildId) client.voiceTracker.sync(guild.voiceStates.cache.values());
    },
};
