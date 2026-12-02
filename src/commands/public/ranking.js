const { botName, guildId } = require('../../config');

module.exports = {
    name: 'ranking',
    description: 'Mostra quem acumulou mais horas em todos os canais de voz do servidor.',
    async run(client, interaction) {
        if (interaction.guildId !== guildId) {
            await interaction.reply({ content: 'Este comando só está disponível no servidor da resenha.', flags: ['Ephemeral'] });
            return;
        }

        const ranking = client.voiceTracker.ranking();
        if (!ranking.length) {
            await interaction.reply('Ainda não há horas registradas. Entre em uma call para começar!');
            return;
        }
        const lines = ranking.map(({ userId, totalMs }, index) => {
            const minutes = Math.floor(totalMs / 60_000);
            return `**${index + 1}.** <@${userId}> — ${Math.floor(minutes / 60)}h ${minutes % 60}min`;
        });
        const description = lines.join('\n');
        if (description.length > 4096) {
            await interaction.reply({
                content: '🏆 Ranking global completo de horas em call:',
                files: [{ attachment: Buffer.from(description, 'utf8'), name: 'ranking.txt' }],
                allowedMentions: { parse: [] },
            });
            return;
        }
        await interaction.reply({
            embeds: [{
                title: '🏆 Ranking global de horas em call',
                description,
                color: 0x5865F2,
                footer: { text: `${botName} • ${ranking.length} membro(s)` },
            }],
            allowedMentions: { parse: [] },
        });
    },
};
