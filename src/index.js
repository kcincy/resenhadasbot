const { existsSync, mkdirSync } = require('node:fs');
const { join } = require('node:path');
const { Client, Collection, Events, GatewayIntentBits } = require('discord.js');
const VoiceTracker = require('./services/voiceTracker');

const envPath = join(__dirname, '..', '.env');
if (existsSync(envPath)) process.loadEnvFile(envPath);

const token = process.env.DISCORD_TOKEN?.trim();
if (!token) {
    console.error('Defina DISCORD_TOKEN no arquivo .env ou nas variáveis de ambiente.');
    process.exitCode = 1;
} else {
    const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates] });
    client.slashCommands = new Collection();
    const dataPath = join(__dirname, '..', 'data');
    mkdirSync(dataPath, { recursive: true });
    client.voiceTracker = new VoiceTracker(join(dataPath, 'voice-time.sqlite'));

    require('./handler')(client);
    client.on(Events.Error, (error) => console.error('Erro do cliente:', error.message));

    // shortcut: uma queda abrupta pode perder até 30s; reduza o intervalo se isso importar.
    const checkpoint = setInterval(() => {
        try {
            client.voiceTracker.checkpoint();
        } catch (error) {
            console.error('Não foi possível salvar as horas em call:', error);
        }
    }, 30_000);
    checkpoint.unref();

    function stop() {
        clearInterval(checkpoint);
        try {
            client.voiceTracker.close();
        } catch (error) {
            console.error('Não foi possível salvar as horas ao encerrar:', error);
            process.exitCode = 1;
        } finally {
            client.destroy();
        }
    }
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, stop);

    client.login(token).catch((error) => {
        console.error('Não foi possível conectar ao Discord:', error.message);
        stop();
        process.exitCode = 1;
    });
}
