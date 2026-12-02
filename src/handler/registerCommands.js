const { guildId } = require('../config');

module.exports = async (client, guild) => {
    if (guild.id !== guildId) return;
    const commands = Array.from(client.slashCommands.values(), ({ run, private: isPrivate, ...data }) => data);
    await guild.commands.set(commands);
    console.log(`${commands.length} comando(s) registrado(s) em ${guild.name} (${guild.id}).`);
};
