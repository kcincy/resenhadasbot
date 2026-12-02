module.exports = {
    name: 'interactionCreate',
    async run(client, interaction) {
        if (!interaction.isChatInputCommand()) return;

        try {
            const command = client.slashCommands.get(interaction.commandName);
            if (!command) {
                await interaction.reply({ content: 'Este comando não está mais disponível.', flags: ['Ephemeral'] });
                return;
            }
            if (command.private) {
                const roleId = process.env.PRIVATE_ROLE_ID?.trim();
                const roles = interaction.member?.roles;
                const hasRole = roleId && (Array.isArray(roles) ? roles.includes(roleId) : roles?.cache?.has(roleId));

                if (!interaction.inGuild() || !hasRole) {
                    await interaction.reply({ content: 'Você não possui o cargo necessário para usar este comando.', flags: ['Ephemeral'] });
                    return;
                }
            }
            await command.run(client, interaction);
        } catch (error) {
            console.error(`Erro no comando /${interaction.commandName}:`, error);
            const content = 'Ocorreu um erro ao executar este comando.';

            if (interaction.replied) {
                await interaction.followUp({ content, flags: ['Ephemeral'] });
            } else if (interaction.deferred) {
                await interaction.editReply({ content });
            } else {
                await interaction.reply({ content, flags: ['Ephemeral'] });
            }
        }
    },
};
