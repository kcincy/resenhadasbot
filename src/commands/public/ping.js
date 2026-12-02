module.exports = {
    name: 'ping',
    description: 'Verifica se o bot está online e mostra a latência do gateway.',
    async run(client, interaction) {
        await interaction.reply(`Pong! Latência do gateway: ${Math.round(client.ws.ping)} ms.`);
    },
};
