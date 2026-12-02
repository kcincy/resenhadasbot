const { guildId, notificationChannelId, notificationMessage, gifs } = require('../config');

module.exports = {
    name: 'voiceStateUpdate',
    async run(client, oldState, newState) {
        if (newState.guild.id !== guildId) return;
        if (!client.voiceTracker.update(oldState, newState)) return;

        const gif = gifs[Math.floor(Math.random() * gifs.length)];
        const channel = await newState.guild.channels.fetch(notificationChannelId);
        if (!channel?.isTextBased() || typeof channel.send !== 'function') {
            throw new Error(`Canal de notificações inválido: ${notificationChannelId}`);
        }
        await channel.send({
            content: notificationMessage,
            embeds: [{ image: { url: gif } }],
            allowedMentions: { parse: [] },
        });
    },
};
